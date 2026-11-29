/**
 * Prompt assembly for the two-stage pipeline:
 *   1. Drawings — orthographic line art that must still read as the real
 *      production yacht, with the refit parts drawn in.
 *   2. Renders  — photographs made by editing / re-posing the approved
 *      drawings, so geometry follows what the designer signed off.
 */
import type { ConditioningImage, Img } from "../ai";
import type { DrawingProfile } from "../vehicles/library";
import type { VehiclePhotoView } from "../../shared/vehicles";
import {
  CF_MATERIALS, YACHT_CATEGORY_LABELS, findDeckFinish, findGlazing, findRefitStyle, findUnderwaterLight,
  type CfMaterial,
} from "../../shared/catalog";
import {
  DRAWING_VIEW_LABELS,
  PART_IDS,
  PART_LABELS,
  PART_SHEET_VIEWS,
  type BuildConfig,
  type DrawingView,
  type PartId,
  type RenderAngle,
  RENDER_ANGLE_LABELS,
} from "../../shared/types";

export function vehicleName(config: BuildConfig): string {
  return `${config.year} ${config.make} ${config.model}`;
}

function yachtType(config: BuildConfig): string {
  return YACHT_CATEGORY_LABELS[config.category].toLowerCase();
}

export function includedParts(config: BuildConfig) {
  return PART_IDS.filter(id => config.parts[id].included);
}

function refitBrief(config: BuildConfig): string {
  return findRefitStyle(config.refitStyleId)?.brief ?? `the "${config.refitStyleLabel}" exterior refit`;
}

function refitDescription(config: BuildConfig): string {
  const parts = includedParts(config);
  if (parts.length === 0) return "its stock factory exterior with no refit parts";
  const list = parts.map(id => PART_LABELS[id].toLowerCase()).join(", ");
  return `${refitBrief(config)}. Refit parts: ${list}`;
}

const VIEW_DIRECTIVES: Record<DrawingView, string> = {
  side: "true orthographic PROFILE (starboard side elevation), camera perpendicular to the hull, no perspective, the whole yacht from bow to stern including the waterline and the hull below it",
  front: "true orthographic BOW ELEVATION, camera dead-centre ahead of the bow at deck height, perfectly symmetrical, no perspective",
  rear: "true orthographic STERN ELEVATION, camera dead-centre behind the transom, perfectly symmetrical, no perspective",
  top: "true orthographic DECK PLAN looking straight down, bow pointing left, no perspective",
};

/** Line-art drawing of one view. */
export function drawingPrompt(config: BuildConfig, view: DrawingView, notes?: string | null, profile?: DrawingProfile | null): string {
  const lines = [
    `Clean black-and-white naval-architecture line drawing (general-arrangement blueprint style) of a ${vehicleName(config)} ${yachtType(config)}.`,
    `View: ${VIEW_DIRECTIVES[view]}.`,
    `IDENTITY IS MANDATORY: it must be instantly recognisable as the real production ${config.make} ${config.model} — exact factory hull shape and sheer line, deck levels, superstructure and window shapes, hardtop or flybridge, bow and transom. Do not invent a generic boat.`,
    ...profileLines(profile),
    `Fitted with ${refitDescription(config)}. Draw every refit part with clear, accurate outlines in its real position.`,
    `Draw a single thin horizontal waterline. Keep the deck layout and number of decks of the production yacht.`,
    `DRAWING STYLE: pure white background; thin, precise, uniform black ink lines; visible edges solid, hidden edges dashed; no shading, no gradients, no colour, no paint, no reflections, no photo texture, no water, sky or background scenery.`,
    `Only text allowed: a small label "${DRAWING_VIEW_LABELS[view].toUpperCase()}" in the lower-left corner. No logos, no hull names, no watermarks, no dimensions.`,
  ].filter((line): line is string => !!line);
  if (notes?.trim()) {
    lines.push(`REVISIONS REQUESTED BY THE DESIGNER (apply exactly, change nothing else): ${notes.trim()}`);
  }
  return lines.join("\n");
}

/** Facts from the user-verified yacht profile; empty when there is none. */
function profileLines(profile: DrawingProfile | null | undefined): string[] {
  if (!profile) return [];
  const d = profile.dimensions;
  const size = [
    d.lengthMm && `length overall ${d.lengthMm} mm`, d.widthMm && `beam ${d.widthMm} mm`,
    d.heightMm && `air draft ${d.heightMm} mm`, d.draftMm && `draft ${d.draftMm} mm`,
  ].filter(Boolean);
  const gen = profile.generation ? `${profile.generation}, ` : "";
  return [
    `VERIFIED YACHT PROFILE (${gen}model years ${profile.yearFrom}-${profile.yearTo}).` +
      (size.length ? ` Factory size: ${size.join(", ")}; keep these proportions.` : ""),
    profile.signatureCues.length
      ? `VERIFIED DESIGN DETAILS: ${profile.signatureCues.map((cue, i) => `${i + 1}) ${cue}`).join(" ")}`
      : null,
    profile.faceliftNotes ? `MODEL-YEAR DETAILS: ${profile.faceliftNotes} Draw the version that matches the selected model year.` : null,
  ].filter((line): line is string => !!line);
}

/** Which reference photo best shows a drawing view. */
const PHOTO_PREFERENCE: Record<DrawingView, VehiclePhotoView[]> = {
  side: ["side", "three-quarter", "front", "rear"],
  front: ["front", "three-quarter", "side", "rear"],
  rear: ["rear", "three-quarter", "side", "front"],
  top: ["three-quarter", "side", "front", "rear"],
};

/** The profile drawing is drawn first and anchors the other three views. */
export function drawingConditioning(
  view: DrawingView,
  sideDrawing: Img | null,
  previous: Img | null,
  profile?: DrawingProfile | null,
): ConditioningImage[] {
  const out: ConditioningImage[] = [];
  // One real photo of the stock yacht, when the user added any to a verified profile: the strongest identity anchor.
  const photo = PHOTO_PREFERENCE[view].map(v => profile?.photos.find(p => p.view === v)).find(Boolean);
  if (photo) {
    out.push({
      data: photo.data, mime: photo.mime, role: "reference", label: `photo of the real yacht (${photo.view})`,
      directive: "This is a photograph of the real production yacht. Match its hull shape, sheer line, superstructure, window shapes and proportions. Ignore its colours, water, background, reflections and any aftermarket parts, and keep the line-drawing style.",
    });
  }
  if (previous) {
    out.push({
      ...previous, role: "base", label: `current ${DRAWING_VIEW_LABELS[view].toLowerCase()} drawing`,
      directive: "This is the current drawing. Keep its view, framing and line style and apply only the requested revisions.",
    });
  }
  if (view !== "side" && sideDrawing) {
    out.push({
      ...sideDrawing, role: "reference", label: "approved profile drawing",
      directive: "This is the same yacht and refit seen in profile. Match its hull, superstructure, proportions and every refit part exactly; do not copy its viewing angle.",
    });
  }
  return out;
}

// ─── Close-up part drawings ─────────────────────────────────────────────────

const PART_SHAPE_HINTS: Record<PartId, string> = {
  bow: "the bow pulpit, bow rail and anchor housing assembly",
  "hull-windows": "one hull-side window surround / fairing panel",
  superstructure: "one superstructure side fairing panel with its window openings",
  hardtop: "the hardtop / flybridge top moulding with any sunroof opening",
  arch: "the radar arch or mast structure",
  transom: "the transom moulding and swim platform",
  rails: "one bulwark cap and rub-rail section",
};

/**
 * Close-up line drawing of one refit part. Deliberately text-free: the app draws
 * dimension lines and values on top, because image models garble numbers.
 */
export function partDrawingPrompt(config: BuildConfig, partId: PartId, notes?: string | null, mountingPoints?: number): string {
  const sheet = PART_SHEET_VIEWS[partId];
  const lines = [
    `Clean black-and-white technical line drawing of a single yacht refit part: ${PART_SHAPE_HINTS[partId]}, removed from the yacht, for a ${vehicleName(config)} with ${refitBrief(config)}.`,
    `View: ${VIEW_DIRECTIVES[sheet.view]} — of the PART ONLY, isolated, not attached to the yacht.`,
    `The part must match the shape, proportions and details of this part in the attached approved yacht drawing exactly.`,
    mountingPoints !== undefined && mountingPoints > 0
      ? `MOUNTING POINTS: show exactly ${mountingPoints} fixing points in total (small circles on the bonding flanges or tabs, spread where this part would bolt or bond to the yacht) — no more, no fewer.`
      : null,
    `FRAMING: the part is centred and fills about 80% of the frame width with clear white margins on every side; nothing else in the frame — no hull, no water, no background.`,
    `DRAWING STYLE: pure white background; thin, precise, uniform black ink lines; visible edges solid, hidden edges dashed, fixing points as small circles; no shading, no colour, no texture.`,
    `ABSOLUTELY NO TEXT: no labels, no numbers, no dimension lines, no arrows, no title block, no logos.`,
  ].filter((line): line is string => !!line);
  if (notes?.trim()) lines.push(`REVISIONS REQUESTED BY THE DESIGNER (apply exactly, change nothing else): ${notes.trim()}`);
  return lines.join("\n");
}

export function partConditioning(partId: PartId, yachtView: Img | null, previous: Img | null): ConditioningImage[] {
  const sheet = PART_SHEET_VIEWS[partId];
  const out: ConditioningImage[] = [];
  if (previous) {
    out.push({
      ...previous, role: "base", label: `current ${PART_LABELS[partId].toLowerCase()} drawing`,
      directive: "This is the current part drawing. Keep its view, framing and line style and apply only the requested revisions.",
    });
  }
  if (yachtView) {
    out.push({
      ...yachtView, role: "reference", label: `approved ${DRAWING_VIEW_LABELS[sheet.view].toLowerCase()} of the whole yacht`,
      directive: `Find the ${PART_LABELS[partId].toLowerCase()} in this drawing and draw only that part, matching its exact shape and details.`,
    });
  }
  return out;
}

// ─── Renders ────────────────────────────────────────────────────────────────

/** Which drawing becomes the edit base for each render angle (others are references). */
export const RENDER_BASE_VIEW: Record<RenderAngle, DrawingView | null> = {
  "front-elevation": "front",
  "side-profile": "side",
  "front-three-quarter": null,
  "rear-three-quarter": null,
};

const RENDER_REFERENCE_VIEWS: Record<RenderAngle, DrawingView[]> = {
  "front-elevation": ["side"],
  "side-profile": ["front", "rear"],
  "front-three-quarter": ["side", "front", "top"],
  "rear-three-quarter": ["side", "rear", "top"],
};

const ANGLE_SCENES: Record<RenderAngle, string> = {
  "front-three-quarter": "Dramatic three-quarter view from ahead of the bow on the starboard side, low camera just above the water, the yacht UNDERWAY at cruising speed with a clean white bow wave and wake, open sea, late-afternoon golden light.",
  "side-profile": "Exact starboard profile, camera level with the deck, the yacht AT ANCHOR on calm turquoise water in a sheltered bay, soft reflections, bright midday light.",
  "rear-three-quarter": "Three-quarter view from behind the stern on the port side, camera slightly above deck height looking at the transom and swim platform, the yacht at anchor on calm water at dusk.",
  "front-elevation": "Bow-on view, camera dead-centre ahead of the bow at deck height, the yacht at anchor on calm water, symmetrical framing.",
};

export function renderPrompt(config: BuildConfig, angle: RenderAngle): string {
  const cf = carbonMaterial(config);
  const carbon = carbonMaterialBlock(config, cf);
  const painted = includedParts(config).filter(id => config.parts[id].finish === "body");
  const deck = findDeckFinish(config.deckFinishId);
  const glazing = findGlazing(config.glazingId);
  const lights = findUnderwaterLight(config.underwaterLightId);
  const hull = config.paint.hex2
    ? `${config.paint.name} (${config.paint.hex} shifting to ${config.paint.hex2}${config.paint.shiftLabel ? `, ${config.paint.shiftLabel}` : ""})`
    : `${config.paint.name} (${config.paint.hex})`;
  return [
    `GEOMETRY SOURCE OF TRUTH: the attached technical line drawings were approved by the designer. ` +
      `The yacht's hull, decks, superstructure, proportions and every refit part's shape, size and position must match those drawings exactly. ` +
      `Do not add, remove or restyle any part that is not in the drawings.` +
      `\nYACHT: ${vehicleName(config)}, ${yachtType(config)}.`,
    `Photorealistic professional yacht photography of the ${vehicleName(config)} with ${refitDescription(config)}.`,
    `SCENE: ${ANGLE_SCENES[angle]}`,
    `COLOURS AND FINISHES: hull painted ${hull} down to the boot stripe, gloss finish; superstructure painted ${config.superstructurePaint.name} (${config.superstructurePaint.hex}); ` +
      (painted.length ? `${painted.map(id => PART_LABELS[id].toLowerCase()).join(", ")} painted to match the hull; ` : "") +
      `${deck.prompt}; ${glazing.prompt}; polished stainless fittings.` +
      (lights.prompt && angle !== "front-three-quarter" ? ` ${lights.prompt}.` : ""),
    ...(carbon ? [carbon] : []),
    ...(config.paint.finish ? [paintFinishBlock(config)] : []),
    `No people, no text, no hull name or logos, no watermarks. Real marine photography: accurate water, reflections and scale.`,
  ].join("\n\n");
}

/** Custom paints from the Koncept Paint library carry a finish the paint name alone doesn't say. */
export function paintFinishBlock(config: BuildConfig): string {
  return `PAINT FINISH — ${config.paint.name}: ${config.paint.finish}. ` +
    `Reproduce this finish on the hull and every part painted to match it: the clear-coat sheen, any metallic flake, pearl or effect pigment, and candy depth.`;
}

export function carbonMaterial(config: BuildConfig): CfMaterial {
  return CF_MATERIALS.find(m => m.id === config.carbonMaterialId) ?? CF_MATERIALS[0]!;
}

/** Stated on its own so the material is unmistakable; empty when no included part is exposed carbon. */
export function carbonMaterialBlock(config: BuildConfig, cf = carbonMaterial(config)): string | null {
  const parts = includedParts(config).filter(id => config.parts[id].finish === "carbon");
  if (parts.length === 0) return null;
  const list = parts.map(id => PART_LABELS[id].toLowerCase()).join(", ");
  return `CARBON MATERIAL — ${cf.name.toUpperCase()}: every exposed-carbon part (${list}) is ${cf.render}. ` +
    `Use this one material on all of them, and do not substitute any other carbon pattern.`;
}

/** A finished render of another angle of the same build, used to keep paint and materials consistent. */
export interface FinishReference extends Img { angle: RenderAngle }

/** At most this many finished renders go with each render, to keep input cost down. */
export const MAX_FINISH_REFERENCES = 2;

/**
 * Line drawings carry no colour or finish, so on their own every angle guesses which
 * parts are carbon. Renders already made for this build are sent along so the new
 * angle matches them.
 */
export function renderConditioning(
  angle: RenderAngle,
  drawings: Partial<Record<DrawingView, Img>>,
  finishReferences: FinishReference[] = [],
): ConditioningImage[] {
  const out: ConditioningImage[] = [];
  const baseView = RENDER_BASE_VIEW[angle];
  if (baseView && drawings[baseView]) {
    out.push({
      ...drawings[baseView]!, role: "base", label: `approved ${DRAWING_VIEW_LABELS[baseView].toLowerCase()} drawing`,
      directive: "Turn this line drawing into a photograph from exactly this viewpoint. Keep the silhouette, proportions, framing and every refit outline; add paint, materials, water, lighting and setting.",
    });
  }
  for (const view of RENDER_REFERENCE_VIEWS[angle]) {
    const drawing = drawings[view];
    if (!drawing) continue;
    out.push({
      ...drawing, role: "reference", label: `approved ${DRAWING_VIEW_LABELS[view].toLowerCase()} drawing`,
      directive: "Geometry reference for the same yacht and refit. Match its shapes exactly; do not copy its viewing angle or line-art style.",
    });
  }
  for (const ref of finishReferences.filter(r => r.angle !== angle).slice(0, MAX_FINISH_REFERENCES)) {
    out.push({
      data: ref.data, mime: ref.mime, role: "reference",
      label: `approved ${RENDER_ANGLE_LABELS[ref.angle].toLowerCase()} render of this same build`,
      directive: "FINISH REFERENCE — this is the same yacht already photographed from another angle. Match it exactly: " +
        "the hull and superstructure colours and finish, which refit parts are exposed carbon and which are painted, the carbon pattern, " +
        "the deck, glazing and fittings. Take shapes from the approved drawings, not from this photo, and do not copy its viewing angle.",
    });
  }
  return out;
}
