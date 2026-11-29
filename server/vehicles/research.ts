/**
 * AI research for one yacht model: which version or series it is, its build
 * years, size (LOA, beam, air draft, draft), signature design details and
 * changes between model years.
 * The answer is a draft; the user verifies it before drawings use it.
 */
import { z } from "zod";
import type { AiProvider } from "../ai";
import type { VehicleDimensions, VehicleRef, VehicleSource } from "../../shared/vehicles";

export interface ResearchedProfile {
  yearFrom: number;
  yearTo: number;
  generation: string | null;
  dimensions: VehicleDimensions;
  signatureCues: string[];
  faceliftNotes: string | null;
  sources: VehicleSource[];
  webSearch: boolean;
  inputTokens: number;
  outputTokens: number;
}

export function researchPrompt(yacht: VehicleRef): string {
  return [
    `You are a yacht researcher. Find accurate facts about the production ${yacht.year} ${yacht.make} ${yacht.model}, using reliable sources (the builder's site, brochures and press kits, boat-show coverage, reputable yachting magazines and brokerage listings).`,
    `Identify the version or series of this model that was built in ${yacht.year}, and describe that version only.`,
    `Reply with ONLY a JSON object, no prose, with these keys:`,
    `- "generation": the version or series name (e.g. "Mk II", "2nd series", "refreshed 2022 layout"), or null if unknown`,
    `- "yearFrom", "yearTo": first and last years this version was built (integers; use the current year if still in production)`,
    `- "lengthMm": length overall (LOA), "widthMm": maximum beam, "heightMm": air draft (height above the waterline), "draftMm": draft — all in millimetres, or null if not found`,
    `- "signatureCues": 3 to 5 short phrases describing permanent exterior details that make this exact model recognisable (hull window shape and count, sheer line, superstructure profile, hardtop or flybridge, bow and transom shape). No colours, interior or options.`,
    `- "faceliftNotes": one or two sentences on exterior changes between build years of this version, saying which years look which way, or null if there were none`,
    `- "sources": array of { "title", "url" } for the pages you used`,
    `If the yacht does not exist, still reply with JSON and set "generation" to null and "signatureCues" to [].`,
  ].join("\n");
}

const optionalMm = z.preprocess(
  v => (typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : v),
  z.number().finite(),
).transform(n => Math.round(n)).nullable().catch(null);

const Answer = z.object({
  generation: z.string().trim().max(80).nullable().catch(null),
  yearFrom: z.coerce.number().int().nullable().catch(null),
  yearTo: z.coerce.number().int().nullable().catch(null),
  lengthMm: optionalMm, widthMm: optionalMm, heightMm: optionalMm, draftMm: optionalMm,
  signatureCues: z.array(z.unknown()).catch([]),
  faceliftNotes: z.string().trim().max(1000).nullable().catch(null),
  sources: z.array(z.unknown()).catch([]),
}).partial();

const inRange = (n: number | null | undefined, min: number, max: number) => (n != null && n >= min && n <= max ? n : null);

/** Turns a model's JSON answer into safe profile fields; anything implausible is dropped rather than trusted. */
export function normalizeResearch(car: VehicleRef, raw: unknown, citedSources: VehicleSource[] = []): Omit<ResearchedProfile, "webSearch" | "inputTokens" | "outputTokens"> {
  const a = Answer.parse(raw && typeof raw === "object" ? raw : {});
  let yearFrom = inRange(a.yearFrom, 1900, car.year) ?? car.year;
  let yearTo = inRange(a.yearTo, car.year, 2100) ?? car.year;
  if (yearFrom > car.year) yearFrom = car.year;
  if (yearTo < car.year) yearTo = car.year;
  const cues = (a.signatureCues ?? [])
    .filter((c): c is string => typeof c === "string")
    .map(c => c.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 6);
  const sources = new Map<string, string>();
  for (const s of [...citedSources, ...(a.sources ?? [])]) {
    const src = s as { url?: unknown; title?: unknown };
    if (typeof src.url !== "string" || !/^https?:\/\//i.test(src.url)) continue;
    if (!sources.has(src.url)) sources.set(src.url, typeof src.title === "string" && src.title.trim() ? src.title.trim().slice(0, 200) : src.url);
  }
  return {
    yearFrom, yearTo,
    generation: a.generation || null,
    dimensions: {
      lengthMm: inRange(a.lengthMm, 5_000, 150_000),
      widthMm: inRange(a.widthMm, 1_800, 25_000),
      heightMm: inRange(a.heightMm, 1_500, 70_000),
      draftMm: inRange(a.draftMm, 200, 8_000),
    },
    signatureCues: cues,
    faceliftNotes: a.faceliftNotes || null,
    sources: [...sources].slice(0, 10).map(([url, title]) => ({ url, title })),
  };
}

export async function researchVehicle(ai: AiProvider, car: VehicleRef, signal?: AbortSignal): Promise<ResearchedProfile> {
  if (ai.mode === "mock") {
    // No AI spend in mock mode: a clearly empty draft.
    return {
      ...normalizeResearch(car, {}),
      faceliftNotes: "Mock mode: not researched. Set OPENAI_API_KEY to research this yacht, or fill the details in yourself.",
      webSearch: false, inputTokens: 0, outputTokens: 0,
    };
  }
  const prompt = researchPrompt(car);
  if (ai.research) {
    const result = await ai.research(prompt, signal);
    return { ...normalizeResearch(car, result.value, result.sources), webSearch: result.webSearch, inputTokens: result.inputTokens, outputTokens: result.outputTokens };
  }
  const result = await ai.json(prompt, signal);
  return { ...normalizeResearch(car, result.value), webSearch: false, inputTokens: result.inputTokens, outputTokens: result.outputTokens };
}
