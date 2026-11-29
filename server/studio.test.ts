import express from "express";
import JSZip from "jszip";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { mockImage, type AiProvider, type ImageRequest } from "./ai";
import { apiRouter } from "./routes";
import { MemoryStore } from "./store";
import { Studio } from "./studio";
import { defaultConfig, withVehicle } from "../shared/defaults";
import { estimatePartSpecs } from "./domain/part-specs";
import { PART_LABELS } from "../shared/types";
import type { BuildDto } from "../shared/types";

/** Mock provider that records every image request so tests can check conditioning. */
function recordingAi(fail?: (req: ImageRequest) => boolean) {
  const calls: ImageRequest[] = [];
  const ai: AiProvider = {
    mode: "mock",
    async image(req) {
      calls.push(req);
      if (fail?.(req)) throw new Error("boom");
      // Real PNG signature so the PDF embed path is exercised.
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
      return req.kind === "drawing" ? { data: png, mime: "image/png", inputTokens: 1, outputTokens: 1 } : { ...mockImage("x", "render"), inputTokens: 1, outputTokens: 1 };
    },
    async json() { return { value: {}, inputTokens: 0, outputTokens: 0 }; },
  };
  return { ai, calls };
}

function setup(options: { limit?: number; fail?: (req: ImageRequest) => boolean } = {}) {
  const { ai, calls } = recordingAi(options.fail);
  const studio = new Studio(new MemoryStore(), ai, { dailyImageLimit: options.limit ?? 100 });
  const app = express().use("/api", apiRouter(studio));
  return { studio, app, calls };
}

async function createBuild(app: express.Express): Promise<BuildDto> {
  const res = await request(app).post("/api/builds").send({ name: "Test build", config: defaultConfig() });
  expect(res.status).toBe(201);
  return res.body;
}

async function drawAndWait(app: express.Express, studio: Studio, id: number) {
  expect((await request(app).post(`/api/builds/${id}/drawings`)).status).toBe(202);
  await studio.waitForJob(id);
}

describe("request body errors", () => {
  it("rejects oversized arrays before validating each item", async () => {
    const { app } = setup();
    const build = await createBuild(app);
    const res = await request(app).post(`/api/builds/${build.id}/renders`).send({ angles: Array.from({ length: 20_000 }, () => "x") });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("angles: At most 4 items.");
  });

  it("accepts favourites backups larger than the default body limit", async () => {
    const { app } = setup();
    const favorite = { make: "Princess", model: "Y72", year: 2024, groupName: "Favorites" };
    const backup = {
      format: "koncept-yachts-favorites", version: 1, exportedAt: "2026-11-22T00:00:00.000Z",
      groups: ["Favorites"], favorites: Array.from({ length: 10_000 }, () => favorite),
    };
    expect(JSON.stringify(backup).length).toBeGreaterThan(256 * 1024);
    const res = await request(app).post("/api/favorites/import").send(backup);
    expect(res.status).not.toBe(413);
    expect(res.status).toBeLessThan(500);
  });

  it("answers malformed and oversized bodies with clear client errors", async () => {
    const { app } = setup();
    const malformed = await request(app).post("/api/builds").set("Content-Type", "application/json").send("{not json");
    expect(malformed.status).toBe(400);
    expect(malformed.body.code).toBe("INVALID_JSON");
    const huge = await request(app).post("/api/builds").send({ name: "x".repeat(300 * 1024) });
    expect(huge.status).toBe(413);
    expect(huge.body.code).toBe("TOO_LARGE");
  });
});

describe("drawing-first workflow", () => {
  it("exports and restores favorites while rejecting invalid backup entries before saving", async () => {
    const { app } = setup();
    const existing = { make: "Princess", model: "F55", year: 2024, groupName: "Favorites" };
    await request(app).put("/api/favorites").send(existing);
    const backup = {
      format: "koncept-yachts-favorites",
      version: 1,
      exportedAt: "2026-11-22T00:00:00.000Z",
      groups: ["Favorites", "Yacht club"],
      favorites: [{ make: "Princess", model: "Y72", year: 2024, groupName: "Yacht club" }],
    };

    const imported = await request(app).post("/api/favorites/import").send(backup);
    expect(imported.status).toBe(200);
    expect(imported.body.importedCount).toBe(1);
    expect(imported.body.groups).toEqual(["Favorites", "Yacht club"]);
    expect(imported.body.favorites).toEqual([existing, ...backup.favorites]);

    const exported = await request(app).get("/api/favorites/export");
    expect(exported.status).toBe(200);
    expect(exported.body).toMatchObject({
      format: "koncept-yachts-favorites",
      version: 1,
      groups: ["Favorites", "Yacht club"],
      favorites: [existing, ...backup.favorites],
    });
    expect(new Date(exported.body.exportedAt).toString()).not.toBe("Invalid Date");

    const invalidBackup = {
      ...backup,
      version: 2,
      groups: ["Favorites", "Uncommitted group"],
      favorites: [
        { make: "Princess", model: "Not a model", year: 2024, groupName: "Uncommitted group" },
        { make: "Princess", model: "Y72", year: 1700, groupName: "Uncommitted group" },
        { make: "Princess", model: "F55", year: 2024, groupName: "Missing group" },
      ],
    };
    const rejected = await request(app).post("/api/favorites/import").send(invalidBackup);
    expect(rejected.status).toBe(400);
    expect(rejected.body.details).toEqual(expect.arrayContaining([
      expect.stringContaining("favorites[0].year"),
      expect.stringContaining("favorites[1].year"),
      expect.stringContaining("favorites[2].groupName"),
      expect.stringContaining("version"),
    ]));
    expect((await request(app).get("/api/favorite-groups")).body).toEqual(["Favorites", "Yacht club"]);
    expect((await request(app).get("/api/favorites")).body).toEqual([existing, ...backup.favorites]);
  });

  it("creates favorite groups and moves a vehicle without duplicating it", async () => {
    const { app } = setup();
    const favorite = { make: "Princess", model: "Y72", year: 2024 };

    expect((await request(app).get("/api/favorite-groups")).body).toEqual(["Favorites"]);
    const created = await request(app).post("/api/favorite-groups").send({ name: "Yacht club" });
    expect(created.status).toBe(201);
    expect(created.body).toBe("Yacht club");
    expect((await request(app).post("/api/favorite-groups").send({ name: "yacht CLUB" })).body).toBe("Yacht club");
    expect((await request(app).get("/api/favorite-groups")).body).toEqual(["Favorites", "Yacht club"]);

    expect((await request(app).put("/api/favorites").send({ ...favorite, groupName: "Missing group" })).status).toBe(400);
    expect((await request(app).put("/api/favorites").send(favorite)).body).toEqual({ ...favorite, groupName: "Favorites" });
    const moved = await request(app).put("/api/favorites").send({ ...favorite, groupName: "Yacht club" });
    expect(moved.body).toEqual({ ...favorite, groupName: "Yacht club" });
    expect((await request(app).get("/api/favorites")).body).toEqual([{ ...favorite, groupName: "Yacht club" }]);

    expect((await request(app).delete("/api/favorites").send(favorite)).status).toBe(204);
    expect((await request(app).get("/api/favorites")).body).toHaveLength(1);
    expect((await request(app).delete("/api/favorites").send(moved.body)).status).toBe(204);
    expect((await request(app).get("/api/favorites")).body).toEqual([]);
  });

  it("saves, reloads, and removes favorite catalog vehicles", async () => {
    const { app } = setup();
    const favorite = { make: "Princess", model: "Y72", year: 2024 };
    const otherFavorite = { make: "Princess", model: "F55", year: 2024 };

    expect((await request(app).get("/api/favorites")).body).toEqual([]);
    const saved = await request(app).put("/api/favorites").send(favorite);
    expect(saved.status).toBe(201);
    expect(saved.body).toEqual({ ...favorite, groupName: "Favorites" });
    expect((await request(app).put("/api/favorites").send(favorite)).status).toBe(201);
    expect((await request(app).put("/api/favorites").send({ ...favorite, trim: "anything" })).status).toBe(400);
    expect((await request(app).put("/api/favorites").send(otherFavorite)).status).toBe(201);
    expect((await request(app).get("/api/favorites")).body).toEqual([
      { ...otherFavorite, groupName: "Favorites" },
      { ...favorite, groupName: "Favorites" },
    ]);

    expect((await request(app).put("/api/favorites").send({ ...favorite, year: 1800 })).status).toBe(400);
    expect((await request(app).delete("/api/favorites").send(favorite)).status).toBe(204);
    expect((await request(app).get("/api/favorites")).body).toEqual([{ ...otherFavorite, groupName: "Favorites" }]);
    expect((await request(app).delete("/api/favorites").send(otherFavorite)).status).toBe(204);
    expect((await request(app).get("/api/favorites")).body).toEqual([]);
  });

  it("stores a vehicle name and config together in the build and list", async () => {
    const { app } = setup();
    const build = await createBuild(app);
    const config = withVehicle(build.config, "Princess", "Y72", 2026);

    const updated = await request(app)
      .patch(`/api/builds/${build.id}`)
      .send({ name: "Princess Y72 refit", config });
    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe("Princess Y72 refit");
    expect(updated.body.config).toMatchObject({ make: "Princess", model: "Y72", year: 2026 });

    const detail = await request(app).get(`/api/builds/${build.id}`);
    expect(detail.body.name).toBe("Princess Y72 refit");
    const list = await request(app).get("/api/builds");
    expect(list.body.find((entry: { id: number }) => entry.id === build.id).name).toBe("Princess Y72 refit");
  });

  it("draws the side view first and anchors the other views to it", async () => {
    const { app, studio, calls } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);

    // 4 whole-yacht views, then one close-up per included part (default refit: 4 parts).
    expect(calls.map(c => c.kind)).toEqual(Array(8).fill("drawing"));
    expect(calls[0]!.prompt).toContain("PROFILE (starboard side elevation)");
    expect(calls[0]!.conditioning).toEqual([]);
    for (const call of calls.slice(1, 4)) {
      expect(call.conditioning?.map(c => [c.role, c.label])).toEqual([["reference", "approved profile drawing"]]);
      expect(call.quality).toBe("high");
    }
    const body = (await request(app).get(`/api/builds/${build.id}`)).body as BuildDto;
    expect(body.drawingSet?.drawings).toHaveLength(4);
    expect(body.drawingSet?.status).toBe("draft");
  });

  it("draws each included part close-up from the yacht view it is measured in, without any text", async () => {
    const { app, studio, calls } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);

    const partCalls = calls.slice(4);
    expect(partCalls.map(c => c.mockLabel)).toEqual(expect.arrayContaining([
      "HULL WINDOW SURROUNDS — CLOSE-UP", "HARDTOP / FLYBRIDGE TOP — CLOSE-UP", "TRANSOM & SWIM PLATFORM — CLOSE-UP",
    ]));
    for (const call of partCalls) {
      expect(call.quality).toBe("high");
      expect(call.prompt).toContain("ABSOLUTELY NO TEXT");
      expect(call.conditioning?.map(c => c.role)).toEqual(["reference"]);
    }
    const hood = partCalls.find(c => c.mockLabel?.startsWith("HARDTOP / FLYBRIDGE TOP"))!;
    expect(hood.conditioning?.[0]?.label).toBe("approved deck plan of the whole yacht");

    const body = (await request(app).get(`/api/builds/${build.id}`)).body as BuildDto;
    expect(body.drawingSet?.parts.map(p => p.partId)).toEqual(["hull-windows", "superstructure", "hardtop", "transom"]);
    const front = body.drawingSet!.parts[0]!;
    expect(front.estimateSource).toBe("estimate");

    const sheet = await request(app).get(front.sheetUrl);
    expect(sheet.status).toBe(200);
    expect(sheet.headers["content-type"]).toContain("image/svg+xml");
    const svg = String(sheet.body);
    expect(svg).toContain(`${front.dimensions.length.toLocaleString("en-GB")} mm`);
    expect(svg).toContain(`${front.dimensions.height.toLocaleString("en-GB")} mm`);
    expect(svg).toContain("NOT TO SCALE");
    expect(svg).toContain("data:image/png;base64,");
  });

  it("asks each part drawing for exactly the mounting-hole count printed on its sheet", async () => {
    const { app, studio, calls } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);

    const specs = estimatePartSpecs(build.config);
    for (const spec of specs) {
      const call = calls.find(c => c.mockLabel === `${PART_LABELS[spec.partId].toUpperCase()} — CLOSE-UP`)!;
      expect(call.prompt, spec.partId).toContain(`show exactly ${spec.mountingPoints} fixing points in total`);
      const svg = await studio.partSheet(build.id, spec.partId);
      expect(svg, spec.partId).toContain(`>${spec.mountingPoints}</text>`);
      expect(svg, spec.partId).toContain("MOUNTING POINTS (SPEC)");
      expect(svg, spec.partId).toContain("Hole positions and count in the drawing are indicative only");
    }

    // Redraws keep the same count.
    calls.length = 0;
    await request(app).post(`/api/builds/${build.id}/drawings/redraw`).send({ views: ["part:hull-windows"], notes: "Slimmer end fin" });
    await studio.waitForJob(build.id);
    const sides = specs.find(s => s.partId === "hull-windows")!;
    expect(calls[0]!.prompt).toContain(`show exactly ${sides.mountingPoints} fixing points in total`);
  });

  it("redraws a single part close-up with notes, using its current drawing as the base", async () => {
    const { app, studio, calls } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    calls.length = 0;

    const res = await request(app).post(`/api/builds/${build.id}/drawings/redraw`).send({ views: ["part:hardtop"], notes: "Four vents" });
    expect(res.status).toBe(202);
    await studio.waitForJob(build.id);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.prompt).toContain("Four vents");
    expect(calls[0]!.conditioning?.map(c => c.role)).toEqual(["base", "reference"]);
    const body = (await request(app).get(`/api/builds/${build.id}`)).body as BuildDto;
    expect(body.drawingSet?.parts.find(p => p.partId === "hardtop")?.revision).toBe(2);
  });

  it("blocks approval until every part close-up is drawn", async () => {
    const { app, studio } = setup({ fail: req => req.mockLabel?.startsWith("HARDTOP / FLYBRIDGE TOP") ?? false });
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    const res = await request(app).post(`/api/builds/${build.id}/drawings/approve`);
    expect(res.status).toBe(409);
    expect(res.body.error).toContain("hardtop / flybridge top close-up");
  });

  it("keeps paint and materials consistent across render angles", async () => {
    const { app, studio, calls } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    expect((await request(app).post(`/api/builds/${build.id}/drawings/approve`)).status).toBe(200);

    calls.length = 0;
    await request(app).post(`/api/builds/${build.id}/renders`).send({ angles: ["front-three-quarter", "side-profile", "rear-three-quarter", "front-elevation"] });
    await studio.waitForJob(build.id);
    const order = calls.map(c => c.mockLabel!.split("— ")[1]);
    // Straight-on views first, then the 3/4 angles.
    expect(order.slice(0, 2).sort()).toEqual(["FRONT-ELEVATION", "SIDE-PROFILE"]);
    expect(order.slice(2).sort()).toEqual(["FRONT-THREE-QUARTER", "REAR-THREE-QUARTER"]);
    const finishRefs = (label: string) => calls.find(c => c.mockLabel!.endsWith(label))!.conditioning!
      .filter(c => c.label.endsWith("render of this same build")).map(c => c.label);
    expect(finishRefs("SIDE-PROFILE")).toEqual([]);
    expect(finishRefs("FRONT-THREE-QUARTER").sort()).toEqual([
      "approved bow-on render of this same build", "approved profile at anchor render of this same build",
    ]);

    // Re-rendering some angles: the renders that were kept set the look, and come first.
    calls.length = 0;
    await request(app).post(`/api/builds/${build.id}/renders`).send({ angles: ["side-profile", "rear-three-quarter"] });
    await studio.waitForJob(build.id);
    expect(finishRefs("SIDE-PROFILE").sort()).toEqual([
      "approved bow 3/4 hero, underway render of this same build", "approved bow-on render of this same build",
    ]);
    const rear = finishRefs("REAR-THREE-QUARTER");
    expect(rear).toHaveLength(2);
    expect(rear).not.toContain("approved rear 3/4 render of this same build");
  });

  it("refuses renders and export until the drawings are approved", async () => {
    const { app, studio } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);

    const render = await request(app).post(`/api/builds/${build.id}/renders`).send({ angles: ["side-profile"] });
    expect(render.status).toBe(409);
    expect(render.body.code).toBe("DRAWINGS_NOT_APPROVED");
    expect((await request(app).get(`/api/builds/${build.id}/export`)).status).toBe(409);
  });

  it("renders from the approved drawings, editing the matching view in place", async () => {
    const { app, studio, calls } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    expect((await request(app).post(`/api/builds/${build.id}/drawings/approve`)).status).toBe(200);

    calls.length = 0;
    const res = await request(app).post(`/api/builds/${build.id}/renders`).send({ angles: ["side-profile", "rear-three-quarter"] });
    expect(res.status).toBe(202);
    await studio.waitForJob(build.id);

    const side = calls.find(c => c.mockLabel?.includes("SIDE-PROFILE"))!;
    expect(side.quality).toBe("high");
    expect(side.conditioning?.[0]).toMatchObject({ role: "base", label: "approved profile (starboard) drawing" });
    expect(side.prompt).toContain("GEOMETRY SOURCE OF TRUTH");
    const rear = calls.find(c => c.mockLabel?.includes("REAR-THREE-QUARTER"))!;
    expect(rear.conditioning?.every(c => c.role === "reference")).toBe(true);
    expect(rear.conditioning?.map(c => c.label)).toEqual([
      "approved profile (starboard) drawing", "approved stern elevation drawing", "approved deck plan drawing",
      // The side view rendered first; the 3/4 angle matches its paint and materials.
      "approved profile at anchor render of this same build",
    ]);

    const body = (await request(app).get(`/api/builds/${build.id}`)).body as BuildDto;
    expect(body.renders.map(r => [r.angle, r.current])).toEqual([["side-profile", true], ["rear-three-quarter", true]]);
  });

  it("marks drawings stale when the build changes and blocks approval and renders", async () => {
    const { app, studio } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    await request(app).post(`/api/builds/${build.id}/drawings/approve`);

    const changed = { ...build.config, paint: { name: "Imola Red", hex: "#c01018" } };
    const patched = await request(app).patch(`/api/builds/${build.id}`).send({ config: changed });
    expect(patched.body.drawingSet.stale).toBe(true);

    const render = await request(app).post(`/api/builds/${build.id}/renders`).send({ angles: ["side-profile"] });
    expect(render.body.code).toBe("DRAWINGS_STALE");
    await request(app).post(`/api/builds/${build.id}/drawings/reopen`);
    expect((await request(app).post(`/api/builds/${build.id}/drawings/approve`)).body.code).toBe("DRAWINGS_STALE");
  });

  it("redraws only the selected views, using the current drawing as the base and the notes in the prompt", async () => {
    const { app, studio, calls } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    calls.length = 0;

    const res = await request(app).post(`/api/builds/${build.id}/drawings/redraw`).send({ views: ["front"], notes: "Sharper bow" });
    expect(res.status).toBe(202);
    await studio.waitForJob(build.id);

    expect(calls).toHaveLength(1);
    expect(calls[0]!.prompt).toContain("REVISIONS REQUESTED BY THE DESIGNER (apply exactly, change nothing else): Sharper bow");
    expect(calls[0]!.conditioning?.map(c => c.role)).toEqual(["base", "reference"]);
    const body = (await request(app).get(`/api/builds/${build.id}`)).body as BuildDto;
    expect(body.drawingSet?.drawings.find(d => d.view === "front")?.revision).toBe(2);
    expect(body.drawingSet?.drawings.find(d => d.view === "side")?.revision).toBe(1);
  });

  it("skips the other views when the side anchor fails, so approval stays blocked", async () => {
    const { app, studio } = setup({ fail: req => req.prompt.includes("PROFILE (starboard side elevation)") });
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);

    const body = (await request(app).get(`/api/builds/${build.id}`)).body as BuildDto;
    expect(body.drawingSet?.drawings).toHaveLength(0);
    expect(body.job?.failed.map(f => f.item).sort()).toEqual([
      "front", "part:hardtop", "part:hull-windows", "part:superstructure", "part:transom", "rear", "side", "top",
    ]);
    expect((await request(app).post(`/api/builds/${build.id}/drawings/approve`)).body.code).toBe("DRAWINGS_INCOMPLETE");
  });

  it("enforces the daily image limit before spending anything", async () => {
    const { app, calls } = setup({ limit: 3 });
    const build = await createBuild(app);
    const res = await request(app).post(`/api/builds/${build.id}/drawings`);
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("DAILY_LIMIT");
    expect(calls).toHaveLength(0);
  });

  it("exports a production ZIP with drawings, renders, specs and part sheets", async () => {
    const { app, studio } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    await request(app).post(`/api/builds/${build.id}/drawings/approve`);
    await request(app).post(`/api/builds/${build.id}/renders`).send({ angles: ["front-three-quarter"] });
    await studio.waitForJob(build.id);

    const res = await request(app).get(`/api/builds/${build.id}/export`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("test-build-production.zip");
    const zip = await JSZip.loadAsync(res.body as Buffer);
    const names = Object.keys(zip.files);
    for (const expected of [
      "README.txt", "BUILD_CONFIG.json", "PART_SPECS.json", "BILL_OF_MATERIALS.csv", "SPEC_SHEET.pdf",
      "FABRICATION_GUIDE.pdf", "FABRICATION_GUIDE.txt",
      "drawings/side-r1.png", "drawings/top-r1.png", "renders/front-three-quarter.svg",
      "parts/REFIT_PART_SHEETS.pdf", "parts/hardtop-sheet.svg", "parts/hardtop-drawing.png", "parts/transom-sheet.svg",
    ]) expect(names).toContain(expected);
    // Part sheets link to the drawing beside them instead of embedding a second copy.
    const sheet = await zip.file("parts/hardtop-sheet.svg")!.async("string");
    expect(sheet).toContain('href="hardtop-drawing.png"');
    expect(sheet).not.toContain("data:image");
    const specs = JSON.parse(await zip.file("PART_SPECS.json")!.async("string"));
    expect(specs.source).toBe("estimate");
    expect(specs.parts.map((p: { partId: string }) => p.partId)).toEqual(["hull-windows", "superstructure", "hardtop", "transom"]);
  });

  it("rejects invalid configs", async () => {
    const { app } = setup();
    const res = await request(app).post("/api/builds").send({ name: "x", config: { ...defaultConfig(), year: 1 } });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID");
  });
});

describe("build list and copies", () => {
  it("duplicates a build's settings into a new build without its drawings", async () => {
    const { app, studio } = setup();
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    const res = await request(app).post(`/api/builds/${build.id}/duplicate`);
    expect(res.status).toBe(201);
    expect(res.body.id).not.toBe(build.id);
    expect(res.body.name).toBe(`${build.name} (copy)`);
    expect(res.body.config).toEqual(build.config);
    expect(res.body.drawingSet).toBeNull();
    expect((await request(app).post("/api/builds/9999/duplicate")).status).toBe(404);
  });

  it("serves small thumbnails for the build list", async () => {
    const { PNG } = await import("pngjs");
    const big = new PNG({ width: 1536, height: 1024 });
    for (let i = 0; i < big.data.length; i += 4) { big.data[i] = (i * 13) % 256; big.data[i + 1] = (i * 7) % 256; big.data[i + 2] = 90; big.data[i + 3] = 255; }
    const png = PNG.sync.write(big);
    const ai: AiProvider = {
      mode: "mock",
      async image() { return { data: png, mime: "image/png", inputTokens: 1, outputTokens: 1 }; },
      async json() { return { value: {}, inputTokens: 0, outputTokens: 0 }; },
    };
    const studio = new Studio(new MemoryStore(), ai, { dailyImageLimit: 100 });
    const app = express().use("/api", apiRouter(studio));
    const build = await createBuild(app);
    await drawAndWait(app, studio, build.id);
    const [summary] = (await request(app).get("/api/builds")).body as Array<{ thumbnailUrl: string }>;
    expect(summary!.thumbnailUrl).toContain("thumb=1");
    const thumb = await request(app).get(summary!.thumbnailUrl).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []; r.on("data", (c: Buffer) => chunks.push(c)); r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(thumb.headers["content-type"]).toBe("image/png");
    expect(PNG.sync.read(thumb.body as Buffer).width).toBeLessThanOrEqual(192);
    expect((thumb.body as Buffer).length).toBeLessThan(png.length / 10);
  });
});
