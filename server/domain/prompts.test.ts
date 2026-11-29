import { describe, expect, it } from "vitest";
import { defaultConfig, withVehicle } from "../../shared/defaults";
import type { BuildConfig } from "../../shared/types";
import { drawingPrompt, partDrawingPrompt, renderPrompt, vehicleName } from "./prompts";

const allParts = (finish: "carbon" | "body", base = defaultConfig()): BuildConfig => ({
  ...base,
  parts: Object.fromEntries(Object.keys(base.parts).map(id => [id, { included: true, finish }])) as BuildConfig["parts"],
});

describe("drawing prompts", () => {
  it("names the yacht, its type and the refit, in naval line-drawing style", () => {
    const c = withVehicle(defaultConfig(), "Princess", "Y72", 2024);
    const prompt = drawingPrompt(c, "side");
    expect(vehicleName(c)).toBe("2024 Princess Y72");
    expect(prompt).toContain("2024 Princess Y72 motor yacht");
    expect(prompt).toContain("PROFILE (starboard side elevation)");
    expect(prompt).toContain("real production Princess Y72");
    expect(prompt).toContain("original Koncept exterior refit");
    expect(prompt).toContain('"PROFILE (STARBOARD)"');
    expect(prompt).not.toMatch(/\bcar\b|wheel|bumper/i);
  });

  it("describes a stock exterior when no refit parts are included", () => {
    const c = defaultConfig();
    const none = { ...c, parts: Object.fromEntries(Object.entries(c.parts).map(([id, p]) => [id, { ...p, included: false }])) } as BuildConfig;
    expect(drawingPrompt(none, "front")).toContain("its stock factory exterior with no refit parts");
  });

  it("applies designer revisions and keeps part drawings text-free", () => {
    expect(drawingPrompt(defaultConfig(), "top", "Longer hardtop")).toContain("REVISIONS REQUESTED BY THE DESIGNER (apply exactly, change nothing else): Longer hardtop");
    const part = partDrawingPrompt(defaultConfig(), "hardtop", null, 12);
    expect(part).toContain("the hardtop / flybridge top moulding");
    expect(part).toContain("exactly 12 fixing points");
    expect(part).toContain("ABSOLUTELY NO TEXT");
  });
});

describe("render prompts", () => {
  it("sets a marine scene per angle and states the colours and finishes", () => {
    const prompt = renderPrompt(defaultConfig(), "side-profile");
    expect(prompt).toContain("YACHT: 2026 Azimut Azimut 68, flybridge yacht.");
    expect(prompt).toContain("AT ANCHOR");
    expect(prompt).toContain("hull painted Navy Blue (#13213f)");
    expect(prompt).toContain("superstructure painted Snow White (#f6f6f3)");
    expect(prompt).toContain("natural teak deck planking");
    expect(prompt).toContain("smoked grey tinted glazing");
    expect(prompt).toContain("ice-blue underwater LED lights");
    expect(renderPrompt(defaultConfig(), "front-three-quarter")).toContain("UNDERWAY");
    expect(renderPrompt(defaultConfig(), "front-three-quarter")).not.toContain("underwater LED");
  });

  it("lists painted parts with the hull colour", () => {
    expect(renderPrompt(allParts("body"), "rear-three-quarter")).toContain("transom & swim platform, bulwark caps & rub rail painted to match the hull");
  });
});

describe("carbon material in renders", () => {
  it("renders forged carbon as random marbling, never as a weave", () => {
    const c = { ...allParts("carbon"), carbonMaterialId: "forged" };
    for (const angle of ["front-three-quarter", "side-profile", "rear-three-quarter", "front-elevation"] as const) {
      const prompt = renderPrompt(c, angle);
      expect(prompt).toContain("CARBON MATERIAL — FORGED CARBON");
      expect(prompt).toContain("marbled mosaic");
    }
  });

  it("gives each woven material its own recognisable pattern", () => {
    expect(renderPrompt({ ...allParts("carbon"), carbonMaterialId: "3kPlain" }, "side-profile")).toContain("CHECKERBOARD");
    expect(renderPrompt({ ...allParts("carbon"), carbonMaterialId: "2x2Twill" }, "side-profile")).toContain("DIAGONAL stepped stripes");
  });

  it("leaves the material out when no included part is exposed carbon", () => {
    expect(renderPrompt(allParts("body"), "side-profile")).not.toContain("CARBON MATERIAL —");
  });
});
