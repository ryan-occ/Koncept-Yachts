import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { mockImage, type AiProvider, type ImageRequest, type ResearchResult } from "../ai";
import { apiRouter } from "../routes";
import { MemoryStore } from "../store";
import { Studio } from "../studio";
import { defaultConfig, withVehicle } from "../../shared/defaults";
import { drawingConditioning, drawingPrompt } from "../domain/prompts";
import { VehicleLibrary } from "./library";
import { normalizeResearch } from "./research";
import { MemoryVehicleStore } from "./store";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

function researchingAi(answer: unknown = {
  generation: "Test gen", yearFrom: 2022, yearTo: 2026,
  lengthMm: 26800, widthMm: "6,500 mm", heightMm: 7600, draftMm: 99999,
  signatureCues: ["four large hull windows", "reverse-raked bow", 42],
  faceliftNotes: "2025 boats have a longer hardtop.",
  sources: [{ title: "Builder", url: "https://builder.example/yacht" }, { url: "javascript:alert(1)" }],
}) {
  const prompts: string[] = [];
  const images: ImageRequest[] = [];
  const ai: AiProvider = {
    mode: "live",
    async image(req) { images.push(req); return { ...mockImage("x", req.kind), inputTokens: 1, outputTokens: 1 }; },
    async json() { return { value: {}, inputTokens: 0, outputTokens: 0 }; },
    async research(prompt): Promise<ResearchResult> {
      prompts.push(prompt);
      return { value: answer, sources: [{ title: "Cited", url: "https://cited.example/a" }], webSearch: true, inputTokens: 900, outputTokens: 200 };
    },
  };
  return { ai, prompts, images };
}

function setup(ai: AiProvider = researchingAi().ai) {
  const library = new VehicleLibrary(new MemoryVehicleStore(), ai);
  const studio = new Studio(new MemoryStore(), ai, { dailyImageLimit: 100 }, library);
  const app = express().use("/api", apiRouter(studio, library));
  return { library, studio, app };
}

describe("research answers", () => {
  it("keeps plausible facts and drops the rest", () => {
    const p = normalizeResearch({ make: "Acme", model: "Zed", year: 2024 }, {
      yearFrom: 2030, yearTo: 2010, lengthMm: 26800, widthMm: "6,500 mm", heightMm: 50, draftMm: null,
      signatureCues: ["a", 3, "  b  "], sources: [{ url: "ftp://x" }, { url: "https://ok.example", title: "" }],
    });
    expect(p.yearFrom).toBe(2024);
    expect(p.yearTo).toBe(2024);
    expect(p.dimensions).toEqual({ lengthMm: 26800, widthMm: 6500, heightMm: null, draftMm: null });
    expect(p.signatureCues).toEqual(["a", "b"]);
    expect(p.sources).toEqual([{ url: "https://ok.example", title: "https://ok.example" }]);
  });
});

describe("yacht library", () => {
  it("adds a missing yacht, researches it, and only uses it in drawings once verified", async () => {
    const { ai, prompts, images } = researchingAi();
    const { library, studio, app } = setup(ai);

    const added = await request(app).post("/api/vehicles/catalog").send({ make: "princess", model: "Y95", year: 2026 });
    expect(added.status).toBe(201);
    expect(added.body.car).toEqual({ make: "Princess", model: "Y95", year: 2026 });
    expect(added.body.profile.research.state).toBe("running");
    await library.waitForResearch(added.body.profile.id);
    expect(prompts[0]).toContain("2026 Princess Y95");

    const found = await request(app).get("/api/vehicles/profile").query({ make: "Princess", model: "Y95", year: 2024 });
    expect(found.body).toMatchObject({
      status: "researched", generation: "Test gen", yearFrom: 2022, yearTo: 2026,
      dimensions: { lengthMm: 26800, widthMm: 6500, heightMm: 7600, draftMm: null },
      signatureCues: ["four large hull windows", "reverse-raked bow"],
      research: { state: "idle" },
    });
    expect(found.body.sources.map((s: { url: string }) => s.url)).toEqual(["https://cited.example/a", "https://builder.example/yacht"]);

    // The added car is now a valid favourite.
    const favorite = await request(app).put("/api/favorites").send({ make: "Princess", model: "Y95", year: 2026 });
    expect(favorite.status).toBe(201);

    const car = { make: "Princess", model: "Y95", year: 2026 };
    expect(await library.forDrawing(car)).toBeNull();
    const id = found.body.id;
    const photo = await request(app).post(`/api/vehicles/profiles/${id}/photos?view=front`).set("Content-Type", "image/png").send(PNG);
    expect(photo.status).toBe(201);
    expect(photo.body.photos).toHaveLength(1);
    const served = await request(app).get(photo.body.photos[0].url);
    expect(served.headers["content-type"]).toBe("image/png");

    expect((await request(app).post(`/api/vehicles/profiles/${id}/verify`)).body.status).toBe("verified");
    const profile = await library.forDrawing(car);
    expect(profile?.photos.map(p => p.view)).toEqual(["front"]);

    const config = withVehicle(defaultConfig(), "Princess", "Y95", 2026);
    const prompt = drawingPrompt(config, "front", null, profile);
    expect(prompt).toContain("VERIFIED YACHT PROFILE (Test gen, model years 2022-2026). Factory size: length overall 26800 mm, beam 6500 mm, air draft 7600 mm");
    expect(prompt).toContain("VERIFIED DESIGN DETAILS: 1) four large hull windows 2) reverse-raked bow");
    expect(prompt).toContain("MODEL-YEAR DETAILS: 2025 boats have a longer hardtop.");
    const conditioning = drawingConditioning("side", null, null, profile);
    expect(conditioning[0]).toMatchObject({ role: "reference", label: "photo of the real yacht (front)" });

    // A build of this car sends the verified facts and photo with each car drawing.
    const build = await studio.createBuild("Y95", config);
    await studio.generateDrawings(build.id);
    await studio.waitForJob(build.id);
    const carDrawings = images.filter(i => i.mockLabel?.includes("VIEW"));
    expect(carDrawings).toHaveLength(4);
    for (const req of carDrawings) {
      expect(req.prompt).toContain("VERIFIED YACHT PROFILE");
      expect(req.conditioning?.some(c => c.label === "photo of the real yacht (front)")).toBe(true);
    }
  });

  it("returns edited profiles to draft until verified again", async () => {
    const { library, app } = setup();
    const started = await library.startResearch({ make: "Acme", model: "Zed", year: 2024 });
    await library.waitForResearch(started.id);
    await request(app).post(`/api/vehicles/profiles/${started.id}/verify`);
    const edit = {
      yearFrom: 2022, yearTo: 2026, generation: "Mk2",
      dimensions: { lengthMm: 24400, widthMm: null, heightMm: null, draftMm: null },
      signatureCues: ["round lamps"], faceliftNotes: null,
    };
    const edited = await request(app).put(`/api/vehicles/profiles/${started.id}`).send(edit);
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ status: "researched", origin: "manual", generation: "Mk2" });
    const bad = await request(app).put(`/api/vehicles/profiles/${started.id}`).send({ ...edit, yearFrom: 2030 });
    expect(bad.status).toBe(400);
    expect((await request(app).post(`/api/vehicles/profiles/${started.id}/photos?view=side`).set("Content-Type", "text/plain").send("x")).status).toBe(415);
    expect((await request(app).delete(`/api/vehicles/profiles/${started.id}`)).status).toBe(204);
    expect((await request(app).get("/api/vehicles/profile").query({ make: "Acme", model: "Zed", year: 2024 })).body).toBeNull();
  });

  it("makes a clearly marked draft without AI spend in mock mode", async () => {
    const mock: AiProvider = { mode: "mock", image: async () => { throw new Error("no"); }, json: async () => { throw new Error("no"); } };
    const { library } = setup(mock);
    const started = await library.startResearch({ make: "Princess", model: "Y72", year: 2024 });
    await library.waitForResearch(started.id);
    const profile = await library.findProfile({ make: "Princess", model: "Y72", year: 2024 });
    expect(profile?.signatureCues).toEqual([]);
    expect(profile?.faceliftNotes).toContain("Mock mode");
  });

  it("reports research failures on the profile", async () => {
    const failing: AiProvider = {
      ...researchingAi().ai,
      research: async () => { throw new Error("upstream down"); },
    };
    const { library } = setup(failing);
    const started = await library.startResearch({ make: "Acme", model: "Zed", year: 2024 });
    await library.waitForResearch(started.id);
    expect((await library.findProfile({ make: "Acme", model: "Zed", year: 2024 }))?.research).toEqual({ state: "failed", error: "upstream down" });
  });
});
