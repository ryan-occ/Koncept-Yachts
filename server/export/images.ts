/**
 * Keeps the production export small. Replit deployments refuse responses larger
 * than their size limit, so the same image must not be stored at full size in
 * several places: line drawings are black-and-white and save as greyscale, and
 * the PDFs embed reduced previews while the full-size files sit in the ZIP.
 */
import { PNG } from "pngjs";
import type { Img } from "../ai";

export interface ShrinkOptions {
  /** Reduce (by a whole-number box filter) until the width is at most this. */
  maxWidth?: number;
  /** Save as 8-bit greyscale; transparent pixels become white. */
  gray?: boolean;
}

/** A smaller PNG of the same picture; anything that is not a readable PNG is returned unchanged. */
export function shrinkPng(image: Img, options: ShrinkOptions = {}): Img {
  if (image.mime !== "image/png") return image;
  let src: PNG;
  try {
    src = PNG.sync.read(image.data);
  } catch {
    return image;
  }
  const factor = options.maxWidth && src.width > options.maxWidth ? Math.ceil(src.width / options.maxWidth) : 1;
  const width = Math.max(1, Math.floor(src.width / factor));
  const height = Math.max(1, Math.floor(src.height / factor));
  const out = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = ((y * factor + dy) * src.width + (x * factor + dx)) * 4;
          // Composite over white so transparent areas stay white, not black.
          const a = src.data[i + 3]! / 255;
          r += src.data[i]! * a + 255 * (1 - a);
          g += src.data[i + 1]! * a + 255 * (1 - a);
          b += src.data[i + 2]! * a + 255 * (1 - a);
          n++;
        }
      }
      const o = (y * width + x) * 4;
      if (options.gray) {
        const l = Math.round((0.299 * r + 0.587 * g + 0.114 * b) / n);
        out.data[o] = out.data[o + 1] = out.data[o + 2] = l;
      } else {
        out.data[o] = Math.round(r / n);
        out.data[o + 1] = Math.round(g / n);
        out.data[o + 2] = Math.round(b / n);
      }
      out.data[o + 3] = 255;
    }
  }
  const data = PNG.sync.write(out, { colorType: options.gray ? 0 : 2, inputColorType: 6, deflateLevel: 9 });
  // Never make a file bigger than it was.
  return data.length < image.data.length ? { data, mime: "image/png" } : image;
}

/** Points an exported part-sheet SVG at its drawing file in the ZIP instead of embedding a copy. */
export function linkSvgImage(svg: string, file: string): string {
  return svg.replace(/(xlink:href|href)="data:image\/[a-z+]+;base64,[^"]*"/g, `$1="${file}"`);
}
