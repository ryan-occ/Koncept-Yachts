import { describe, expect, it } from "vitest";
import { defaultConfig, withVehicle } from "../../shared/defaults";
import { PART_IDS, type BuildConfig, type PartId } from "../../shared/types";
import { estimatePartSpecs, fitChecks, partSpecPrompt, specsKey, type VehicleFacts } from "../domain/part-specs";
import { fabricationGuide, fabricationGuidePdf, fabricationGuideText } from "./fabrication-guide";

/** A verified 21 m flybridge yacht (figures for the test only). */
const Y72: VehicleFacts = {
  generation: "1st series", yearFrom: 2020, yearTo: 2026,
  dimensions: { lengthMm: 22300, widthMm: 5550, heightMm: 6500, draftMm: 1700 },
};

function config(carbonMaterialId: string, finishes: Partial<Record<PartId, "carbon" | "body">> = {}): BuildConfig {
  const base = withVehicle(defaultConfig(), "Princess", "Y72", 2024);
  const parts = Object.fromEntries(PART_IDS.map(id => [id, { included: true, finish: finishes[id] ?? "carbon" }])) as BuildConfig["parts"];
  return { ...base, carbonMaterialId, parts };
}
const guideFor = (c: BuildConfig, vehicle: VehicleFacts | null = Y72) =>
  fabricationGuide({ name: "Test", buildId: 7, config: c, specs: estimatePartSpecs(c, vehicle), specSource: "estimate", vehicle });
const guideText = (c: BuildConfig, vehicle: VehicleFacts | null = Y72) => fabricationGuideText(guideFor(c, vehicle));

describe("fabrication guide", () => {
  it("tells forged carbon builds to compression mould in a matched mould", () => {
    const text = guideText(config("forged"));
    expect(text).toContain("compression moulded");
    expect(text).toContain("MATCHED two-part mould");
    expect(text).toContain("Forged charge: about");
  });

  it("uses woven layup for woven cloth and pre-preg for dry carbon", () => {
    expect(guideText(config("3kPlain"))).toContain("woven carbon cloth");
    expect(guideText(config("3kPlain"))).toContain("about 4 plies");
    expect(guideText(config("dryCarbon"))).toContain("autoclave");
  });

  it("separates painted from carbon parts and gives every included part its own page", () => {
    const c = config("2x2Twill", { transom: "body" });
    const guide = guideFor(c);
    const text = fabricationGuideText(guide);
    expect(text).toMatch(/Painted to match the hull, .*: Transom & swim platform\./);
    expect(text).toMatch(/Exposed carbon \(2×2 Twill Weave\): Bow pulpit & anchor housing/);
    expect(guide.parts.map(p => p.partId)).toEqual([...PART_IDS]);
    const transom = guide.parts.find(p => p.partId === "transom")!;
    expect(transom.notes[0]).toContain("Hydraulic platforms");
    expect(transom.materials.join(" ")).toContain("fibreglass or plain carbon (painted part)");
    expect(transom.checklist).toContain("Primed, painted and clear coated");
    expect(text).toContain("Before the yacht goes to sea");
    expect(text).not.toMatch(/\bcar\b|bumper|wheel/i);
  });

  it("names the exact yacht on every part page and in the checklist", () => {
    for (const page of guideFor(config("3kPlain")).parts) {
      expect(page.vehicle).toBe("2024 Princess Y72");
      expect(page.specRows[0]![1]).toContain("2024 Princess Y72 (1st series, model years 2020-2026)");
      expect(page.checklist[0]).toBe("Templated on the 2024 Princess Y72 and envelope confirmed");
    }
  });

  it("stays short when the build has no refit parts", () => {
    const c = defaultConfig();
    const none = { ...c, parts: Object.fromEntries(PART_IDS.map(id => [id, { ...c.parts[id], included: false }])) } as BuildConfig;
    const guide = fabricationGuide({ name: "Test", config: none, specs: [], specSource: "estimate" });
    expect(guide.sections.map(s => s.heading)).toEqual(["Read first", "The yacht", "The refit"]);
    expect(guide.parts).toEqual([]);
  });

  it("renders a PDF with a page per part", async () => {
    const pdf = await fabricationGuidePdf(guideFor(config("forged")));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect((pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThanOrEqual(PART_IDS.length + 1);
  });
});

describe("consistency with the selected yacht", () => {
  it("sizes the transom, hardtop and rails to the yacht's verified dimensions", () => {
    const c = config("3kPlain");
    const specs = estimatePartSpecs(c, Y72);
    const len = (id: PartId) => specs.find(s => s.partId === id)!.dimensions.length;
    expect(len("transom")).toBe(Math.round(5550 * 0.92));
    expect(len("hardtop")).toBe(Math.round(22300 * 0.3));
    expect(len("rails")).toBe(Math.round(22300 * 0.85));
    expect(fitChecks(c, specs, Y72).every(k => k.ok)).toBe(true);
  });

  it("flags a part that does not fit this yacht", () => {
    const c = config("3kPlain");
    const specs = estimatePartSpecs(c, Y72).map(s => s.partId === "transom" ? { ...s, dimensions: { ...s.dimensions, length: 7000 } } : s);
    const text = fabricationGuideText(fabricationGuide({ name: "Test", buildId: 7, config: c, specs, specSource: "ai", vehicle: Y72 }));
    expect(text).toContain(`CHECK - Transom & swim platform: 7000 mm, but this yacht implies about ${Math.round(5550 * 0.92)} mm`);
  });

  it("says so when the yacht has no verified profile, and keeps generic sizes", () => {
    const c = config("3kPlain");
    expect(guideText(c, null)).toContain("No verified yacht profile for the 2024 Princess Y72");
    expect(estimatePartSpecs(c, null)).toEqual(estimatePartSpecs(c));
    expect(fitChecks(c, estimatePartSpecs(c), null)).toEqual([]);
  });

  it("refreshes specs when the verified size changes and tells the AI the size", () => {
    const c = config("3kPlain");
    expect(specsKey(c, Y72)).not.toBe(specsKey(c, null));
    expect(specsKey(c, Y72)).not.toBe(specsKey(c, { ...Y72, dimensions: { ...Y72.dimensions, widthMm: 5600 } }));
    expect(partSpecPrompt(c, Y72)).toContain("VERIFIED FACTORY SIZE of this yacht (1st series, model years 2020-2026): length overall 22300 mm, beam 5550 mm");
  });
});
