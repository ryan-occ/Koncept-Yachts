import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { linkSvgImage, shrinkPng } from "./images";

function noisyPng(width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    const v = (i * 7919) % 251;
    png.data[i] = v; png.data[i + 1] = (v * 3) % 256; png.data[i + 2] = (v * 5) % 256; png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

describe("export image shrinking", () => {
  it("saves line drawings as greyscale at full size", () => {
    const out = shrinkPng({ data: noisyPng(300, 200), mime: "image/png" }, { gray: true });
    const png = PNG.sync.read(out.data);
    expect([png.width, png.height]).toEqual([300, 200]);
    expect(out.data[25]).toBe(0); // IHDR colour type 0 = greyscale
  });

  it("reduces previews to the requested width", () => {
    const out = shrinkPng({ data: noisyPng(1536, 1024), mime: "image/png" }, { maxWidth: 800 });
    expect(PNG.sync.read(out.data).width).toBeLessThanOrEqual(800);
    expect(out.data.length).toBeLessThan(noisyPng(1536, 1024).length);
  });

  it("leaves other images alone", () => {
    const jpeg = { data: Buffer.from([0xff, 0xd8, 0xff]), mime: "image/jpeg" };
    expect(shrinkPng(jpeg, { gray: true })).toBe(jpeg);
    const broken = { data: Buffer.from("not a png"), mime: "image/png" };
    expect(shrinkPng(broken, { gray: true })).toBe(broken);
  });

  it("links an SVG's embedded image to a file", () => {
    const svg = `<image href="data:image/png;base64,AAAA" xlink:href="data:image/png;base64,AAAA"/>`;
    expect(linkSvgImage(svg, "front-drawing.png")).toBe(`<image href="front-drawing.png" xlink:href="front-drawing.png"/>`);
  });
});
