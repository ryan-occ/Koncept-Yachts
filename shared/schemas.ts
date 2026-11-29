/**
 * Request validation (zod) for builds and yachts. Server-side only: the browser imports
 * these files' types, never this module, so zod stays out of the client bundle.
 */
import { z } from "zod";
import { DECK_FINISHES, GLAZING_OPTIONS, UNDERWATER_LIGHTS, YACHT_CATEGORIES } from "./catalog";
import { PART_IDS, type PartId } from "./types";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const ids = <T extends { id: string }>(options: readonly T[]) => z.enum(options.map(o => o.id) as [string, ...string[]]);

export const PartConfigSchema = z.object({
  included: z.boolean(),
  finish: z.enum(["carbon", "body"]),
}).strict();

export const BuildConfigSchema = z.object({
  year: z.number().int().min(1900).max(2100),
  /** Builder (shipyard). Called make internally, shared with the yacht library. */
  make: z.string().min(1).max(60),
  model: z.string().min(1).max(80),
  category: z.enum(YACHT_CATEGORIES),
  refitStyleId: z.string().min(1).max(60),
  refitStyleLabel: z.string().min(1).max(80),
  parts: z.object(Object.fromEntries(PART_IDS.map(id => [id, PartConfigSchema])) as Record<PartId, typeof PartConfigSchema>).strict(),
  carbonMaterialId: z.string().min(1).max(40),
  /** Hull colour; parts finished "body" are painted in it too. */
  paint: z.object({
    name: z.string().min(1).max(80),
    hex,
    hex2: hex.optional(),
    shiftLabel: z.string().max(40).optional(),
    /** Finish from the Koncept Paint library, e.g. "gloss clear, fine metallic flake (85%)". */
    finish: z.string().trim().min(1).max(300).optional(),
  }).strict(),
  /** Superstructure colour, separate from the hull. */
  superstructurePaint: z.object({ name: z.string().min(1).max(80), hex }).strict(),
  deckFinishId: ids(DECK_FINISHES),
  glazingId: ids(GLAZING_OPTIONS),
  underwaterLightId: ids(UNDERWATER_LIGHTS),
}).strict();

const name = (max: number) => z.string().trim().min(1).max(max);
const year = z.number().int().min(1900).max(2100);
const mm = z.number().int().min(100).max(200_000).nullable();

export const VehicleRefSchema = z.object({ make: name(60), model: name(80), year }).strict();

export const VehicleProfileEditSchema = z.object({
  yearFrom: year,
  yearTo: year,
  generation: z.string().trim().max(80).nullable(),
  dimensions: z.object({ lengthMm: mm, widthMm: mm, heightMm: mm, draftMm: mm }).strict(),
  signatureCues: z.array(z.string().trim().min(1).max(200)).max(8),
  faceliftNotes: z.string().trim().max(1000).nullable(),
}).strict().refine(p => p.yearFrom <= p.yearTo, { message: "Year from must not be after year to.", path: ["yearTo"] });
