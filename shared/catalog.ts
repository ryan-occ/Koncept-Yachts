/**
 * Built-in yacht catalog: builders, models and model years, the yacht type of
 * each model, refit styles, hull paints, deck finishes, glazing tints,
 * underwater lighting and carbon materials.
 *
 * The builder/model list is a starting point, not a register: model years are
 * approximate production spans. Anything missing is added from the app
 * ("Add a yacht not in the list"), and each model's facts are researched and
 * verified in the yacht library before they feed drawings.
 */

const years = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const YACHT_CATEGORIES = [
  "sport-yacht", "flybridge", "motor-yacht", "superyacht", "sportfish",
  "center-console", "catamaran", "sailing-yacht", "explorer", "dayboat",
] as const;
export type YachtCategory = (typeof YACHT_CATEGORIES)[number];

export const YACHT_CATEGORY_LABELS: Record<YachtCategory, string> = {
  "sport-yacht": "Sport yacht / open",
  flybridge: "Flybridge yacht",
  "motor-yacht": "Motor yacht",
  superyacht: "Superyacht",
  sportfish: "Sportfish / convertible",
  "center-console": "Center console",
  catamaran: "Catamaran",
  "sailing-yacht": "Sailing yacht",
  explorer: "Explorer / trawler",
  dayboat: "Dayboat / runabout",
};

/** Builder → model → model years, with each model's yacht type. */
const MODELS: Record<string, Record<string, { years: number[]; category: YachtCategory }>> = {
  Azimut: {
    "Azimut 68": { years: years(2021, 2026), category: "flybridge" },
    "Azimut Fly 60": { years: years(2017, 2023), category: "flybridge" },
    "Azimut S6": { years: years(2017, 2023), category: "sport-yacht" },
    "Azimut Seadeck 6": { years: years(2024, 2026), category: "flybridge" },
    "Grande 27 Metri": { years: years(2018, 2026), category: "motor-yacht" },
  },
  Sunseeker: {
    "Manhattan 68": { years: years(2018, 2024), category: "flybridge" },
    "Predator 65": { years: years(2023, 2026), category: "sport-yacht" },
    "Superhawk 55": { years: years(2023, 2026), category: "sport-yacht" },
    "76 Yacht": { years: years(2017, 2023), category: "motor-yacht" },
    "88 Yacht": { years: years(2021, 2026), category: "motor-yacht" },
    "Ocean 182": { years: years(2021, 2026), category: "superyacht" },
  },
  Princess: {
    F55: { years: years(2019, 2026), category: "flybridge" },
    F65: { years: years(2023, 2026), category: "flybridge" },
    V55: { years: years(2022, 2026), category: "sport-yacht" },
    Y72: { years: years(2020, 2026), category: "motor-yacht" },
    Y85: { years: years(2019, 2026), category: "motor-yacht" },
    X95: { years: years(2019, 2026), category: "superyacht" },
  },
  "Ferretti Yachts": {
    "Ferretti 500": { years: years(2021, 2026), category: "flybridge" },
    "Ferretti 720": { years: years(2019, 2026), category: "flybridge" },
    "Ferretti 860": { years: years(2021, 2026), category: "motor-yacht" },
    "INFYNITO 80": { years: years(2022, 2026), category: "motor-yacht" },
  },
  Riva: {
    Rivamare: { years: years(2017, 2026), category: "dayboat" },
    "Aquariva Super": { years: years(2010, 2024), category: "dayboat" },
    "76' Perseo Super": { years: years(2019, 2026), category: "sport-yacht" },
    "88' Folgore": { years: years(2018, 2026), category: "sport-yacht" },
  },
  Pershing: {
    "Pershing 8X": { years: years(2019, 2026), category: "sport-yacht" },
    "Pershing 9X": { years: years(2018, 2026), category: "sport-yacht" },
    "Pershing GTX80": { years: years(2022, 2026), category: "sport-yacht" },
  },
  Benetti: {
    "Oasis 34M": { years: years(2018, 2026), category: "superyacht" },
    "Motopanfilo 37M": { years: years(2019, 2026), category: "superyacht" },
  },
  Wally: {
    wallypower58: { years: years(2019, 2026), category: "sport-yacht" },
    "WHY200": { years: years(2020, 2026), category: "motor-yacht" },
  },
  Viking: {
    "46 Billfish": { years: years(2018, 2026), category: "sportfish" },
    "54 Convertible": { years: years(2018, 2026), category: "sportfish" },
    "64 Convertible": { years: years(2018, 2026), category: "sportfish" },
    "80 Convertible": { years: years(2018, 2026), category: "sportfish" },
  },
  Hatteras: {
    GT59: { years: years(2017, 2024), category: "sportfish" },
    GT65: { years: years(2018, 2024), category: "sportfish" },
    "M75 Panacera": { years: years(2017, 2024), category: "motor-yacht" },
  },
  Bertram: {
    "Bertram 35": { years: years(2017, 2026), category: "sportfish" },
    "Bertram 61": { years: years(2017, 2024), category: "sportfish" },
  },
  "Sea Ray": {
    "Sundancer 320": { years: years(2019, 2026), category: "sport-yacht" },
    "Sundancer 370": { years: years(2021, 2026), category: "sport-yacht" },
    "SLX 400": { years: years(2018, 2026), category: "dayboat" },
  },
  "Boston Whaler": {
    "405 Conquest": { years: years(2020, 2026), category: "center-console" },
    "420 Outrage": { years: years(2017, 2026), category: "center-console" },
  },
  Hinckley: {
    "Picnic Boat 40": { years: years(2017, 2026), category: "dayboat" },
  },
  Lagoon: {
    "Lagoon 42": { years: years(2016, 2026), category: "catamaran" },
    "Lagoon 46": { years: years(2019, 2026), category: "catamaran" },
    "Lagoon 55": { years: years(2022, 2026), category: "catamaran" },
    "Seventy 7": { years: years(2021, 2026), category: "catamaran" },
  },
  "Sunreef Yachts": {
    "Sunreef 60": { years: years(2017, 2026), category: "catamaran" },
    "Sunreef 80 Eco": { years: years(2023, 2026), category: "catamaran" },
  },
  Beneteau: {
    "Oceanis 46.1": { years: years(2019, 2026), category: "sailing-yacht" },
    "Gran Turismo 41": { years: years(2019, 2026), category: "sport-yacht" },
    "Swift Trawler 48": { years: years(2019, 2026), category: "explorer" },
  },
  Swan: {
    "ClubSwan 50": { years: years(2016, 2026), category: "sailing-yacht" },
    "Swan 65": { years: years(2019, 2026), category: "sailing-yacht" },
  },
  Nordhavn: {
    "Nordhavn 41": { years: years(2021, 2026), category: "explorer" },
    "Nordhavn 51": { years: years(2020, 2026), category: "explorer" },
    "Nordhavn 68": { years: years(2017, 2026), category: "explorer" },
  },
};

export const YACHT_DB: Record<string, Record<string, number[]>> = Object.fromEntries(
  Object.entries(MODELS).map(([builder, models]) => [
    builder,
    Object.fromEntries(Object.entries(models).map(([model, m]) => [model, [...m.years]])),
  ]),
);

/** Other spellings people search for. */
export const YACHT_BUILDER_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "Ferretti Yachts": ["Ferretti"],
  "Sunreef Yachts": ["Sunreef"],
  "Boston Whaler": ["Whaler"],
  Swan: ["Nautor Swan", "Nautor's Swan"],
  Viking: ["Viking Yachts"],
};

/** Yacht type of a built-in model; models added from the app fall back to a flybridge yacht. */
export function getYachtCategory(builder: string, model: string): YachtCategory {
  return MODELS[builder]?.[model]?.category ?? "flybridge";
}

export function isCuratedModel(builder: string, model: string): boolean {
  return !!MODELS[builder]?.[model];
}

// ─── Refit styles ───────────────────────────────────────────────────────────

export interface RefitStyle {
  id: string;
  label: string;
  desc: string;
  /** What the style means for the exterior, used in drawing and render prompts. */
  brief: string;
  signature?: boolean;
}

export const KONCEPT_CUSTOM_REFIT: RefitStyle = {
  id: "koncept-custom",
  label: "✦ Koncept Custom Refit",
  desc: "An original exterior refit designed for this yacht: reworked fairings, hardtop and stern, drawn to suit its lines.",
  brief: "an original Koncept exterior refit designed for this exact yacht: sharper, more sculpted superstructure fairings and window surrounds that follow the hull's sheer line, a lower and more swept hardtop profile, cleaner bow and transom details, and refined proportions, while the hull, deck layout and overall size stay those of the production yacht",
  signature: true,
};

const STYLES: Record<string, RefitStyle> = {
  stealth: {
    id: "stealth", label: "Stealth", desc: "Dark glazing, blacked-out details and graphite accents for a low, menacing look.",
    brief: "a STEALTH refit: blacked-out window bands and frames, dark graphite or black accents on the superstructure, hardtop and arch, black-anodised fittings, minimal brightwork",
  },
  "riviera-classic": {
    id: "riviera-classic", label: "Riviera Classic", desc: "Heritage looks: varnished accents, polished stainless and crisp two-tone paint.",
    brief: "a RIVIERA CLASSIC refit: elegant heritage details, varnished wood cap rails and accents, polished stainless rails and fittings, a crisp contrasting boot stripe, classic proportions",
  },
  "performance-carbon": {
    id: "performance-carbon", label: "Performance Carbon", desc: "Exposed carbon hardtop and arch, sharp spray rails and a sporty, raked stance.",
    brief: "a PERFORMANCE CARBON refit: exposed carbon hardtop, arch and trim, sharp hull strakes and spray rails, raked windscreen and sportier, more aggressive lines",
  },
  "beach-club": {
    id: "beach-club", label: "Beach Club", desc: "Opens the stern to the water: wide hydraulic swim platform, fold-down sides and sunpads.",
    brief: "a BEACH CLUB refit: a widened hydraulic swim platform at the transom, fold-down hull-side terraces where the hull allows, integrated sunpads on the bow and stern, steps down to the water",
  },
  tournament: {
    id: "tournament", label: "Tournament", desc: "Sportfish rig: tuna tower, outriggers, fighting cockpit and rocket launchers.",
    brief: "a TOURNAMENT sportfish refit: a tuna tower or tall hardtop with outriggers, rod holders and rocket launchers, an open fighting cockpit with a transom door, flared bow",
  },
  expedition: {
    id: "expedition", label: "Expedition", desc: "Go-anywhere kit: reinforced bow, tender crane, extra tankage look and rugged fittings.",
    brief: "an EXPEDITION refit: a reinforced, high bow with heavy anchor gear, a tender crane and tender on the upper deck, a stout mast with searchlights and antennas, rugged rails and fittings",
  },
  "sail-performance": {
    id: "sail-performance", label: "Sail Performance", desc: "Carbon rig, flush deck and clean cockpit for a race-ready look.",
    brief: "a SAIL PERFORMANCE refit: a carbon rig and boom, flush clean deck with recessed hardware, low coachroof, open cockpit with twin wheels",
  },
};

const CATEGORY_STYLE_IDS: Record<YachtCategory, string[]> = {
  "sport-yacht": ["stealth", "performance-carbon", "beach-club", "riviera-classic"],
  flybridge: ["stealth", "beach-club", "performance-carbon", "riviera-classic"],
  "motor-yacht": ["stealth", "beach-club", "riviera-classic", "expedition"],
  superyacht: ["stealth", "beach-club", "riviera-classic", "expedition"],
  sportfish: ["tournament", "stealth", "performance-carbon"],
  "center-console": ["tournament", "stealth", "performance-carbon"],
  catamaran: ["beach-club", "stealth", "performance-carbon"],
  "sailing-yacht": ["sail-performance", "riviera-classic", "stealth"],
  explorer: ["expedition", "stealth", "riviera-classic"],
  dayboat: ["riviera-classic", "stealth", "performance-carbon"],
};

export const CATEGORY_REFIT_STYLES: Record<YachtCategory, RefitStyle[]> = Object.fromEntries(
  YACHT_CATEGORIES.map(category => [category, [KONCEPT_CUSTOM_REFIT, ...CATEGORY_STYLE_IDS[category].map(id => STYLES[id]!)]]),
) as Record<YachtCategory, RefitStyle[]>;

export function findRefitStyle(id: string): RefitStyle | undefined {
  return id === KONCEPT_CUSTOM_REFIT.id ? KONCEPT_CUSTOM_REFIT : STYLES[id];
}

// ─── Paint and finishes ─────────────────────────────────────────────────────

export interface Paint {
  name: string;
  hex: string;
  type: string;
  hex2?: string;
  shiftLabel?: string;
}

/** Hull colours. */
export const PAINTS: Paint[] = [
  { name: "Snow White", hex: "#f6f6f3", type: "Gloss" },
  { name: "Pearl White", hex: "#eeeae0", type: "Pearl" },
  { name: "Navy Blue", hex: "#13213f", type: "Gloss" },
  { name: "Deep Ocean Blue", hex: "#0d3a5c", type: "Metallic" },
  { name: "Ocean Teal", hex: "#1f6a6e", type: "Gloss" },
  { name: "Gunmetal Grey", hex: "#4a4f55", type: "Metallic" },
  { name: "Silver Metallic", hex: "#b9bdc1", type: "Metallic" },
  { name: "Champagne Gold", hex: "#c9b48a", type: "Metallic" },
  { name: "Sand Beige", hex: "#d8ccb4", type: "Gloss" },
  { name: "Jet Black", hex: "#0b0b0c", type: "Gloss" },
  { name: "Matte Graphite", hex: "#2c2e31", type: "Matte" },
  { name: "Racing Red", hex: "#b3121b", type: "Gloss" },
];

export interface FinishOption { id: string; name: string; prompt: string }

export const DECK_FINISHES: FinishOption[] = [
  { id: "teak", name: "Natural teak", prompt: "natural teak deck planking with black caulking seams" },
  { id: "synthetic-grey", name: "Synthetic teak — grey", prompt: "light grey synthetic teak decking with fine dark seams" },
  { id: "synthetic-dark", name: "Synthetic teak — dark", prompt: "dark brown synthetic teak decking with white seams" },
  { id: "cork", name: "Cork", prompt: "warm tan cork decking" },
  { id: "white-nonskid", name: "White non-skid", prompt: "white moulded non-skid deck surfaces" },
];

export const GLAZING_OPTIONS: FinishOption[] = [
  { id: "smoked", name: "Smoked grey", prompt: "smoked grey tinted glazing" },
  { id: "black", name: "Mirrored black", prompt: "mirrored black glazing that reads as one dark band" },
  { id: "bronze", name: "Bronze tint", prompt: "warm bronze-tinted glazing" },
  { id: "blue", name: "Blue mirror", prompt: "blue mirrored glazing" },
  { id: "clear", name: "Light tint", prompt: "lightly tinted glazing" },
];

export interface UnderwaterLight extends FinishOption { hex: string | null }

export const UNDERWATER_LIGHTS: UnderwaterLight[] = [
  { id: "none", name: "None", hex: null, prompt: "" },
  { id: "ice-blue", name: "Ice blue", hex: "#5ec8ff", prompt: "ice-blue underwater LED lights glowing in the water around the stern" },
  { id: "white", name: "White", hex: "#f2f6ff", prompt: "bright white underwater LED lights glowing in the water around the stern" },
  { id: "aqua", name: "Aqua green", hex: "#3fe0b0", prompt: "aqua-green underwater LED lights glowing in the water around the stern" },
  { id: "violet", name: "Violet", hex: "#9b6bff", prompt: "violet underwater LED lights glowing in the water around the stern" },
];

export const findDeckFinish = (id: string) => DECK_FINISHES.find(d => d.id === id) ?? DECK_FINISHES[0]!;
export const findGlazing = (id: string) => GLAZING_OPTIONS.find(g => g.id === id) ?? GLAZING_OPTIONS[0]!;
export const findUnderwaterLight = (id: string) => UNDERWATER_LIGHTS.find(u => u.id === id) ?? UNDERWATER_LIGHTS[0]!;

// ─── Carbon ─────────────────────────────────────────────────────────────────

export interface CfMaterial {
  id: string; name: string; w: string; finish: string; look: string;
  /** Woven cloth, or chopped fibre with no weave at all (forged). */
  pattern: "woven" | "random";
  /** What the material must look like in a photoreal render, specific enough that each one is recognisable. */
  render: string;
}
export const CF_MATERIALS: CfMaterial[] = [
  {
    id: "2x2Twill", name: "2×2 Twill Weave", w: "1.78 kg/m²", finish: "Gloss/Satin", look: "diagonal 45-degree twill carbon fiber weave, high-sheen finish", pattern: "woven",
    render: "a 2×2 TWILL: each narrow tow passes over two and under two, forming continuous DIAGONAL stepped stripes running at 45° across the surface, not a checkerboard; the diagonal bands shimmer as the viewing angle changes; deep glossy clear coat",
  },
  {
    id: "3kPlain", name: "3K Plain Weave", w: "1.62 kg/m²", finish: "Gloss/Matte/Satin", look: "classic carbon fiber cross-hatch woven pattern, glossy finish", pattern: "woven",
    render: "a tight, even CHECKERBOARD of small square cells: each narrow tow passes over one and under one at 0°/90°, in straight rows aligned with the part's edges; neighbouring squares alternate light and dark with the light; deep glossy clear coat",
  },
  {
    id: "12kHeavy", name: "12K Heavy Weave", w: "2.44 kg/m²", finish: "Gloss", look: "large bold-tow carbon fiber weave pattern", pattern: "woven",
    render: "a HEAVY 12K weave: wide, flat fibre bundles three to four times wider than standard 3K, so the woven blocks are large, bold and readable from a distance; glossy clear coat",
  },
  {
    id: "forged", name: "Forged Carbon", w: "1.52 kg/m²", finish: "Gloss (random)", look: "random chopped strand forged carbon composite", pattern: "random",
    render: "FORGED carbon (chopped fibre, compression moulded) with NO weave and NO repeating pattern: a random marbled mosaic of irregular fibre flakes in deep black, charcoal and silvery grey, like dark marble; under the gloss clear coat individual flakes catch the light on their own. Never woven cloth, a checkerboard or twill",
  },
  {
    id: "dryCarbon", name: "Dry Pre-preg Carbon", w: "1.18 kg/m²", finish: "Gloss/Matte", look: "ultra-fine uniform carbon fiber weave, race-grade surface", pattern: "woven",
    render: "DRY PRE-PREG carbon (autoclave cured): a very fine, tight twill with perfectly straight, uniform tows even over curves; SATIN finish with soft, diffuse highlights instead of a wet shine",
  },
];
