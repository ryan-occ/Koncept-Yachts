import type { z } from "zod";
import type { BuildConfigSchema } from "./schemas";

/** Refit part IDs; each is included or not, and finished in exposed carbon or the hull colour. */
export const PART_IDS = ["bow", "hull-windows", "superstructure", "hardtop", "arch", "transom", "rails"] as const;
export type PartId = (typeof PART_IDS)[number];

export const PART_LABELS: Record<PartId, string> = {
  bow: "Bow pulpit & anchor housing",
  "hull-windows": "Hull window surrounds",
  superstructure: "Superstructure side fairings",
  hardtop: "Hardtop / flybridge top",
  arch: "Radar arch / mast",
  transom: "Transom & swim platform",
  rails: "Bulwark caps & rub rail",
};

/** Orthographic line-art views produced in the drawing step (keys kept short: they are storage keys). */
export const DRAWING_VIEWS = ["side", "front", "rear", "top"] as const;
export type DrawingView = (typeof DRAWING_VIEWS)[number];
export const DRAWING_VIEW_LABELS: Record<DrawingView, string> = {
  side: "Profile (starboard)",
  front: "Bow elevation",
  rear: "Stern elevation",
  top: "Deck plan",
};

/**
 * Close-up part sheets: the orthographic view that best shows each part's size,
 * and which spec dimension runs along the sheet's horizontal and vertical axes.
 */
export const PART_SHEET_VIEWS: Record<PartId, {
  view: DrawingView;
  label: string;
  horizontal: "length" | "width" | "height";
  vertical: "length" | "width" | "height";
}> = {
  bow: { view: "side", label: "Profile", horizontal: "length", vertical: "height" },
  "hull-windows": { view: "side", label: "Profile", horizontal: "length", vertical: "height" },
  superstructure: { view: "side", label: "Profile", horizontal: "length", vertical: "height" },
  hardtop: { view: "top", label: "Deck plan", horizontal: "length", vertical: "width" },
  arch: { view: "rear", label: "Stern elevation", horizontal: "length", vertical: "height" },
  transom: { view: "rear", label: "Stern elevation", horizontal: "length", vertical: "height" },
  rails: { view: "side", label: "Profile", horizontal: "length", vertical: "height" },
};

/** Storage key for a part's close-up drawing (yacht views use their DrawingView name). */
export type DrawingKey = DrawingView | `part:${PartId}`;
export const partKey = (id: PartId): DrawingKey => `part:${id}`;

/** Photoreal angles produced from the approved drawings (keys are storage keys). */
export const RENDER_ANGLES = ["front-three-quarter", "side-profile", "rear-three-quarter", "front-elevation"] as const;
export type RenderAngle = (typeof RENDER_ANGLES)[number];
export const RENDER_ANGLE_LABELS: Record<RenderAngle, string> = {
  "front-three-quarter": "Bow 3/4 hero, underway",
  "side-profile": "Profile at anchor",
  "rear-three-quarter": "Stern 3/4",
  "front-elevation": "Bow-on",
};

// The zod schemas live in schemas.ts (server-side validation); importing them only as types
// keeps zod out of the browser bundle.
export type BuildConfig = z.infer<typeof BuildConfigSchema>;

export interface FavoriteVehicle {
  make: string;
  model: string;
  year: number;
  /** Unused for yachts; kept so saved favourites share the storage shape. */
  trim?: string;
  groupName?: string;
}

export interface FavoriteVehicleBackup {
  format: "koncept-yachts-favorites";
  version: 1;
  exportedAt: string;
  groups: string[];
  favorites: FavoriteVehicle[];
}

export interface FavoriteVehicleImportResult {
  importedCount: number;
  groups: string[];
  favorites: FavoriteVehicle[];
}

export function favoriteVehicleKey(favorite: FavoriteVehicle): string {
  return JSON.stringify([favorite.make, favorite.model, favorite.year, favorite.trim ?? ""]);
}

export interface DrawingDto {
  view: DrawingView;
  revision: number;
  url: string;
  updatedAt: string;
}

export interface PartSheetDto {
  partId: PartId;
  revision: number;
  /** The AI close-up line drawing on its own. */
  drawingUrl: string;
  /** The measured production sheet (SVG): drawing + dimension lines + title block. */
  sheetUrl: string;
  dimensions: { length: number; width: number; height: number };
  estimateSource: "ai" | "estimate";
}

export interface DrawingSetDto {
  id: number;
  status: "draft" | "approved";
  configSignature: string;
  /** True when the build config changed after these drawings were made. */
  stale: boolean;
  notes: string | null;
  approvedAt: string | null;
  drawings: DrawingDto[];
  /** Close-up measured sheets, one per included kit part. */
  parts: PartSheetDto[];
}

export interface RenderDto {
  angle: RenderAngle;
  url: string;
  createdAt: string;
  /** False when the render predates the latest drawing approval (made from older drawings). */
  current: boolean;
}

export interface JobDto {
  kind: "drawings" | "redraw" | "renders";
  /** Views or angles still being generated. */
  pending: string[];
  failed: Array<{ item: string; error: string }>;
  startedAt: string;
  done: boolean;
}

export interface BuildSummaryDto {
  id: number;
  name: string;
  updatedAt: string;
  stage: "configure" | "drawings" | "approved" | "rendered";
  thumbnailUrl: string | null;
}

export interface BuildDto {
  id: number;
  name: string;
  config: BuildConfig;
  configSignature: string;
  createdAt: string;
  updatedAt: string;
  drawingSet: DrawingSetDto | null;
  renders: RenderDto[];
  job: JobDto | null;
}

export interface UsageDto {
  aiMode: "live" | "mock";
  imagesToday: number;
  dailyImageLimit: number;
  drawingQuality: string;
  renderQuality: string;
  storage: "postgres" | "memory";
}

/** A paint shared by the Koncept Paint app's library. */
export interface LibraryPaintDto {
  id: number;
  name: string;
  hex: string;
  hex2?: string;
  shiftLabel?: string;
  finish: string;
  updatedAt: string;
}

export interface PaintLibraryDto {
  /** "not-configured": no PAINT_LIBRARY_URL/KEY; "unavailable": Koncept Paint could not be read (paints may be the last list). */
  status: "ok" | "not-configured" | "unavailable";
  paints: LibraryPaintDto[];
  message?: string;
}

export interface ApiError {
  error: string;
  code: string;
}
