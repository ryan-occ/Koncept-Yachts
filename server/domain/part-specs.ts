/**
 * Per-part production specs for the export package. One text-model call
 * (cheap compared to images) estimates dimensions for the included parts; if
 * it fails or returns junk, deterministic category estimates are used and the
 * package is clearly marked as estimated.
 */
import { z } from "zod";
import type { AiProvider } from "../ai";
import { CF_MATERIALS, type CfMaterial } from "../../shared/catalog";
import { PART_LABELS, type BuildConfig, type PartId } from "../../shared/types";
import type { VehicleDimensions } from "../../shared/vehicles";
import { includedParts, vehicleName } from "./prompts";
import { configSignature } from "./signature";

/** Verified facts about the selected yacht (from the yacht library), used to size the parts. */
export interface VehicleFacts {
  generation: string | null;
  yearFrom: number;
  yearTo: number;
  dimensions: VehicleDimensions;
}

/** Specs depend on the config and on the yacht's verified size; either changing makes them stale. */
export function specsKey(config: BuildConfig, vehicle?: VehicleFacts | null): string {
  const d = vehicle?.dimensions;
  return d ? `${configSignature(config)}:${d.lengthMm ?? "-"}x${d.widthMm ?? "-"}x${d.heightMm ?? "-"}/${d.draftMm ?? "-"}` : configSignature(config);
}

/** How the laminate is made, so specs match the fabrication guide. */
export function resinSystemFor(cf: CfMaterial): string {
  if (cf.pattern === "random") return "Epoxy, compression moulded (forged)";
  if (cf.id === "dryCarbon") return "Epoxy pre-preg, autoclave cure";
  return "Epoxy, vacuum-bagged layup";
}

export interface PartSpec {
  partId: PartId;
  name: string;
  dimensions: { length: number; width: number; height: number };
  thickness: number;
  weight: number;
  mountingPoints: number;
  surfaceFinish: string;
  material: { grade: string; layerCount: number; resinSystem: string };
  notes: string;
}

const mm = z.number().finite().positive().max(40_000);
const AiSpec = z.object({
  partId: z.string(),
  length: mm, width: mm, height: mm,
  thickness: z.number().finite().positive().max(80),
  weightKg: z.number().finite().positive().max(5000),
  mountingPoints: z.number().int().min(0).max(200),
  notes: z.string().max(400).default(""),
});
const AiResponse = z.object({ parts: z.array(AiSpec).max(20) });

/** Typical envelope (mm) and mass (kg) by part for a ~20 m flybridge yacht; scaled by yacht type. */
const BASE: Record<PartId, { l: number; w: number; h: number; kg: number; pts: number }> = {
  bow: { l: 2400, w: 1300, h: 900, kg: 38, pts: 16 },
  "hull-windows": { l: 4200, w: 90, h: 650, kg: 14, pts: 18 },
  superstructure: { l: 7500, w: 160, h: 1500, kg: 55, pts: 24 },
  hardtop: { l: 6200, w: 4600, h: 350, kg: 160, pts: 12 },
  arch: { l: 3400, w: 900, h: 1600, kg: 70, pts: 8 },
  transom: { l: 5000, w: 2100, h: 700, kg: 220, pts: 14 },
  rails: { l: 9000, w: 120, h: 90, kg: 18, pts: 30 },
};

const CATEGORY_SCALE: Record<BuildConfig["category"], number> = {
  "sport-yacht": 0.85, flybridge: 1, "motor-yacht": 1.3, superyacht: 2, sportfish: 0.9,
  "center-console": 0.5, catamaran: 0.85, "sailing-yacht": 0.75, explorer: 0.95, dayboat: 0.45,
};

function material(config: BuildConfig, partId: PartId) {
  const cf = CF_MATERIALS.find(m => m.id === config.carbonMaterialId) ?? CF_MATERIALS[0]!;
  const painted = config.parts[partId].finish === "body";
  return {
    surfaceFinish: painted ? `Painted to match the hull — ${config.paint.name}, marine topcoat` : `Exposed ${cf.name}, UV-stable clear gloss`,
    material: { grade: cf.name, layerCount: partId === "hardtop" || partId === "transom" ? 6 : 4, resinSystem: resinSystemFor(cf) },
  };
}

/**
 * The length (as fitted) this yacht's own size implies for a part, or null when the
 * verified profile has no figure for it. The transom and hardtop span most of the
 * beam; bulwark caps and rub rail run most of the length overall.
 */
export function fittedLength(partId: PartId, _config: BuildConfig, vehicle?: VehicleFacts | null): number | null {
  const d = vehicle?.dimensions;
  if (!d) return null;
  if (partId === "transom" && d.widthMm) return Math.round(d.widthMm * 0.92);
  if (partId === "hardtop" && d.lengthMm) return Math.round(d.lengthMm * 0.3);
  if (partId === "rails" && d.lengthMm) return Math.round(d.lengthMm * 0.85);
  return null;
}

export function estimatePartSpecs(config: BuildConfig, vehicle?: VehicleFacts | null): PartSpec[] {
  const scale = CATEGORY_SCALE[config.category];
  return includedParts(config).map(partId => {
    const base = BASE[partId];
    const generic = Math.round(base.l * scale);
    // With the yacht's verified size, the part is sized to this yacht; weight follows the length.
    const fitted = fittedLength(partId, config, vehicle);
    const length = fitted ?? generic;
    return {
      partId,
      name: PART_LABELS[partId],
      dimensions: {
        length,
        width: Math.round(base.w * scale),
        height: Math.round(base.h * scale),
      },
      thickness: partId === "hardtop" || partId === "transom" ? 12 : 6,
      weight: Math.round(base.kg * scale * scale * (length / generic) * 10) / 10,
      mountingPoints: base.pts,
      ...material(config, partId),
      notes: fitted
        ? "Rule-based estimate sized to this yacht's verified dimensions — template on the yacht before fabrication."
        : "Rule-based estimate — template on the yacht before fabrication.",
    };
  });
}

export interface FitCheck { partId: PartId; ok: boolean; message: string }

/**
 * Compares each part's length with the size this yacht implies, so the guide can flag
 * a spec that would not fit (an AI estimate for the wrong yacht, or a generic size).
 */
export function fitChecks(config: BuildConfig, specs: PartSpec[], vehicle?: VehicleFacts | null): FitCheck[] {
  const d = vehicle?.dimensions;
  if (!d) return [];
  const out: FitCheck[] = [];
  for (const s of specs) {
    const expected = fittedLength(s.partId, config, vehicle);
    const length = s.dimensions.length;
    if (d.lengthMm && length > d.lengthMm) {
      out.push({ partId: s.partId, ok: false, message: `${length} mm is longer than the whole yacht (${d.lengthMm} mm).` });
    } else if (expected !== null) {
      const off = Math.abs(length - expected) / expected;
      out.push(length === expected
        ? { partId: s.partId, ok: true, message: `${length} mm, sized from this yacht's verified dimensions.` }
        : off <= 0.12
        ? { partId: s.partId, ok: true, message: `${length} mm fits this yacht (about ${expected} mm expected).` }
        : { partId: s.partId, ok: false, message: `${length} mm, but this yacht implies about ${expected} mm. Measure before making the plug.` });
    }
  }
  return out;
}

export function partSpecPrompt(config: BuildConfig, vehicle?: VehicleFacts | null): string {
  const parts = includedParts(config).map(id => `- ${id}: ${PART_LABELS[id]}`).join("\n");
  const d = vehicle?.dimensions;
  const size = d ? [
    d.lengthMm && `length overall ${d.lengthMm} mm`, d.widthMm && `beam ${d.widthMm} mm`,
    d.heightMm && `air draft ${d.heightMm} mm`, d.draftMm && `draft ${d.draftMm} mm`,
  ].filter(Boolean) : [];
  return [
    `You are a marine composites engineer. Estimate production dimensions for exterior refit parts on a ${vehicleName(config)} (${config.category}), refit style "${config.refitStyleLabel}".`,
    ...(size.length ? [`VERIFIED FACTORY SIZE of this yacht (${vehicle!.generation ? `${vehicle!.generation}, ` : ""}model years ${vehicle!.yearFrom}-${vehicle!.yearTo}): ${size.join(", ")}. Every part must fit these dimensions.`] : []),
    `Parts:\n${parts}`,
    `Use the real yacht's published dimensions where you know them (length overall, beam, deck heights). Give each part's bounding envelope in millimetres (length = along or across the yacht as fitted, width = depth, height), laminate thickness in mm, finished weight in kg, number of fixing points, and one short note.`,
    `Reply with JSON only: {"parts":[{"partId":"hardtop","length":0,"width":0,"height":0,"thickness":0,"weightKg":0,"mountingPoints":0,"notes":""}]}`,
  ].join("\n\n");
}

export async function generatePartSpecs(
  ai: AiProvider,
  config: BuildConfig,
  vehicle?: VehicleFacts | null,
): Promise<{ specs: PartSpec[]; source: "ai" | "estimate"; inputTokens: number; outputTokens: number }> {
  const estimates = estimatePartSpecs(config, vehicle);
  if (ai.mode === "mock" || estimates.length === 0) return { specs: estimates, source: "estimate", inputTokens: 0, outputTokens: 0 };
  try {
    const result = await ai.json(partSpecPrompt(config, vehicle));
    const parsed = AiResponse.parse(result.value);
    const byId = new Map(parsed.parts.map(p => [p.partId, p]));
    // Every included part must come back; otherwise fall back wholesale so the package is consistent.
    if (!estimates.every(e => byId.has(e.partId))) throw new Error("incomplete part list");
    const specs = estimates.map(estimate => {
      const ai = byId.get(estimate.partId)!;
      return {
        ...estimate,
        dimensions: { length: Math.round(ai.length), width: Math.round(ai.width), height: Math.round(ai.height) },
        thickness: ai.thickness,
        weight: Math.round(ai.weightKg * 10) / 10,
        mountingPoints: ai.mountingPoints,
        notes: `AI estimate — verify before fabrication. ${ai.notes}`.trim(),
      };
    });
    return { specs, source: "ai", inputTokens: result.inputTokens, outputTokens: result.outputTokens };
  } catch (error) {
    console.warn("[part-specs] falling back to rule-based estimates:", error instanceof Error ? error.message : error);
    return { specs: estimates, source: "estimate", inputTokens: 0, outputTokens: 0 };
  }
}
