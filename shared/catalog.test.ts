import { describe, expect, it } from "vitest";
import {
  CATEGORY_REFIT_STYLES, DECK_FINISHES, GLAZING_OPTIONS, UNDERWATER_LIGHTS, YACHT_CATEGORIES, YACHT_DB,
  findRefitStyle, getYachtCategory,
} from "./catalog";
import { defaultConfig, withVehicle } from "./defaults";
import { BuildConfigSchema } from "./schemas";

describe("yacht catalog", () => {
  it("lists builders with models and sorted, unique model years", () => {
    expect(Object.keys(YACHT_DB).length).toBeGreaterThanOrEqual(15);
    for (const [builder, models] of Object.entries(YACHT_DB)) {
      for (const [model, years] of Object.entries(models)) {
        expect(years.length, `${builder} ${model}`).toBeGreaterThan(0);
        expect([...years].sort((a, b) => a - b), `${builder} ${model}`).toEqual(years);
        expect(new Set(years).size, `${builder} ${model}`).toBe(years.length);
      }
    }
  });

  it("gives each built-in model a yacht type, and added models a sensible default", () => {
    expect(getYachtCategory("Viking", "64 Convertible")).toBe("sportfish");
    expect(getYachtCategory("Lagoon", "Lagoon 46")).toBe("catamaran");
    expect(getYachtCategory("Swan", "Swan 65")).toBe("sailing-yacht");
    expect(getYachtCategory("Unknown Yard", "X1")).toBe("flybridge");
  });

  it("offers the signature refit first for every yacht type, with briefs for every style", () => {
    for (const category of YACHT_CATEGORIES) {
      const styles = CATEGORY_REFIT_STYLES[category];
      expect(styles[0]!.id).toBe("koncept-custom");
      expect(styles.length).toBeGreaterThan(2);
      for (const style of styles) expect(findRefitStyle(style.id)?.brief.length).toBeGreaterThan(40);
    }
    expect(CATEGORY_REFIT_STYLES.sportfish.map(s => s.id)).toContain("tournament");
  });
});

describe("build config", () => {
  it("defaults to a valid yacht build", () => {
    const config = defaultConfig();
    expect(BuildConfigSchema.parse(config)).toEqual(config);
    expect(config).toMatchObject({ make: "Azimut", model: "Azimut 68", category: "flybridge", refitStyleId: "koncept-custom" });
  });

  it("re-derives the yacht type and keeps a refit style that type offers", () => {
    const sportfish = withVehicle({ ...defaultConfig(), refitStyleId: "beach-club", refitStyleLabel: "Beach Club" }, "Viking", "54 Convertible", 2024);
    expect(sportfish.category).toBe("sportfish");
    expect(sportfish.refitStyleId).toBe("koncept-custom");
    const stealth = withVehicle({ ...defaultConfig(), refitStyleId: "stealth", refitStyleLabel: "Stealth" }, "Viking", "54 Convertible", 2024);
    expect(stealth.refitStyleId).toBe("stealth");
  });

  it("rejects unknown finish options", () => {
    const config = defaultConfig();
    expect(BuildConfigSchema.safeParse({ ...config, deckFinishId: "marble" }).success).toBe(false);
    expect(BuildConfigSchema.safeParse({ ...config, glazingId: GLAZING_OPTIONS[1]!.id, deckFinishId: DECK_FINISHES[2]!.id, underwaterLightId: UNDERWATER_LIGHTS[0]!.id }).success).toBe(true);
  });
});
