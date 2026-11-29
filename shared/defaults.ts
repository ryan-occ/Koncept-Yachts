import {
  CATEGORY_REFIT_STYLES, CF_MATERIALS, DECK_FINISHES, GLAZING_OPTIONS, PAINTS, UNDERWATER_LIGHTS, YACHT_DB,
  getYachtCategory,
} from "./catalog";
import { PART_IDS, type BuildConfig, type PartId } from "./types";

export type VehicleNameParts = Pick<BuildConfig, "make" | "model">;

export function defaultBuildName({ make, model }: VehicleNameParts): string {
  return `${make} ${model} refit`;
}

const generatedBuildNames = new Set(
  Object.entries(YACHT_DB).flatMap(([make, models]) =>
    Object.keys(models).map(model => defaultBuildName({ make, model })),
  ),
);

/** Rename catalog-generated defaults on yacht edits, but preserve custom titles. */
export function syncBuildNameWithVehicle(
  name: string,
  currentVehicle: VehicleNameParts,
  nextVehicle: VehicleNameParts,
): string {
  if (currentVehicle.make === nextVehicle.make && currentVehicle.model === nextVehicle.model) return name;
  if (!generatedBuildNames.has(name) && name !== defaultBuildName(currentVehicle)) return name;
  return defaultBuildName(nextVehicle);
}

/** Re-derives the fields that depend on the chosen yacht, keeping the user's other choices. */
export function withVehicle(base: BuildConfig, make: string, model: string, year: number): BuildConfig {
  const category = getYachtCategory(make, model);
  const styles = CATEGORY_REFIT_STYLES[category];
  const style = styles.find(s => s.id === base.refitStyleId) ?? styles[0]!;
  return {
    ...base,
    make, model, year, category,
    refitStyleId: style.id,
    refitStyleLabel: style.label.replace(/^✦\s*/, ""),
  };
}

const DEFAULT_PARTS: PartId[] = ["hull-windows", "superstructure", "hardtop", "transom"];

export function defaultConfig(): BuildConfig {
  const make = "Azimut";
  const model = "Azimut 68";
  const years = YACHT_DB[make]![model]!;
  const hull = PAINTS.find(p => p.name === "Navy Blue")!;
  const white = PAINTS[0]!;
  const base: BuildConfig = {
    year: years[years.length - 1]!,
    make, model,
    category: "flybridge",
    refitStyleId: "koncept-custom",
    refitStyleLabel: "Koncept Custom Refit",
    parts: Object.fromEntries(PART_IDS.map(id => [id, {
      included: DEFAULT_PARTS.includes(id),
      finish: id === "hardtop" ? "carbon" : "body",
    }])) as BuildConfig["parts"],
    carbonMaterialId: CF_MATERIALS[0]!.id,
    paint: { name: hull.name, hex: hull.hex },
    superstructurePaint: { name: white.name, hex: white.hex },
    deckFinishId: DECK_FINISHES[0]!.id,
    glazingId: GLAZING_OPTIONS[0]!.id,
    underwaterLightId: UNDERWATER_LIGHTS[1]!.id,
  };
  return withVehicle(base, make, model, base.year);
}
