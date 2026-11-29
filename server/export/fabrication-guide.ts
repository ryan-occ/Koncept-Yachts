/**
 * FABRICATION_GUIDE: how to build this kit, for the fabricator.
 *
 * Rule-based (no AI call): standard composite practice for plug, mould, layup,
 * trim, fit and finish, tailored to the build's yacht (builder, model, year and its
 * verified factory size when the yacht library has one), carbon material,
 * which parts are exposed carbon or painted, and each included part.
 * One page per part carries its drawing, spec, materials, mould split and a
 * tick-box checklist. Every figure comes from the same part specs as the part
 * sheets and bill of materials, so the package agrees with itself.
 * Only WinAnsi characters are used so the PDF's standard font prints them.
 */
import PDFDocument from "pdfkit";
import type { Img } from "../ai";
import { CF_MATERIALS, type CfMaterial } from "../../shared/catalog";
import { PART_LABELS, type BuildConfig, type PartId } from "../../shared/types";
import { fitChecks, type FitCheck, type PartSpec, type VehicleFacts } from "../domain/part-specs";
import { vehicleName } from "../domain/prompts";
import { partDrawingNumber } from "./part-sheet";

export interface GuideSection { heading: string; paragraphs?: string[]; bullets?: string[] }

export interface PartPage {
  partId: PartId;
  title: string;
  drawingNumber: string;
  vehicle: string;
  drawing: Img | null;
  specRows: Array<[string, string]>;
  fit: FitCheck | null;
  materials: string[];
  mouldSplit: string;
  notes: string[];
  checklist: string[];
}

export interface FabricationGuide {
  title: string;
  subtitle: string;
  sections: GuideSection[];
  parts: PartPage[];
}

export interface GuideInput {
  name: string;
  buildId?: number;
  config: BuildConfig;
  specs: PartSpec[];
  specSource: "ai" | "estimate";
  /** The yacht's verified size from the yacht library; null when it has no verified profile. */
  vehicle?: VehicleFacts | null;
  /** The approved close-up line drawing of each part. */
  partDrawings?: Partial<Record<PartId, Img>>;
}

/** How the chosen material is laid up and cured. */
function processFor(cf: CfMaterial): { summary: string; mould: string; steps: string[] } {
  if (cf.pattern === "random") {
    return {
      summary: `${cf.name} is compression moulded: chopped carbon tow (or forged-carbon moulding compound) and resin are pressed between two matched mould halves. It has no woven cloth, so the marbled pattern is different on every part.`,
      mould: "Forged carbon needs a MATCHED two-part mould (male and female) that can take the press load and cure temperature, usually machined aluminium or high-temperature composite tooling. A single open mould is not enough. Allow for the part's wall thickness between the halves.",
      steps: [
        "Weigh the chopped tow and resin charge for each part from a test pressing; under-filling leaves voids, over-filling thickens edges.",
        "Spread the charge evenly in the lower half, leaving more material where the part is deeper or carries a mounting point.",
        "Close the mould in the press and cure at the pressure, temperature and time on the resin datasheet.",
        "Demould, then inspect the visible face for dry spots or pinholes before trimming.",
      ],
    };
  }
  if (cf.id === "dryCarbon") {
    return {
      summary: `${cf.name} is laid up from pre-impregnated (pre-preg) carbon and cured under vacuum in an autoclave or oven, giving the lightest, most even part.`,
      mould: "Use a female mould made with high-temperature tooling resin rated above the pre-preg's cure temperature; standard tooling gelcoat will distort.",
      steps: [
        "Keep pre-preg frozen until use and log its out-time; let it reach room temperature in its bag before opening.",
        "Lay the cosmetic ply first, straight and wrinkle-free, then the structural plies; debulk under vacuum every two or three plies.",
        "Bag with release film, breather and a vacuum bag, check for leaks, then cure to the pre-preg datasheet's pressure and temperature cycle.",
      ],
    };
  }
  return {
    summary: `${cf.name} is a woven carbon cloth. Lay it into a female mould by wet layup or with pre-preg, then cure it under a vacuum bag so the cloth stays tight and void-free.`,
    mould: "A single-piece or split female mould made from tooling gelcoat and tooling laminate works; the visible face of the part forms against the mould surface.",
    steps: [
      "Cut the cosmetic ply so the weave runs straight and symmetrical across the part (align it to the part's centre line); cut darts where it must turn tight curves.",
      "Back the cosmetic ply with structural plies (biaxial or plain carbon is fine behind it); large flat panels such as hardtops need a foam or honeycomb core between skins.",
      "Wet out each ply fully but without pooling, roll out air, then vacuum bag with peel ply and breather and cure to the resin datasheet.",
    ],
  };
}

const PART_NOTES: Record<PartId, string[]> = {
  bow: [
    "Keep the anchor, windlass and chain locker working: check the anchor stows and deploys cleanly through the new housing.",
    "Bond the pulpit into the deck structure with backing plates; it takes anchor and mooring loads, not just its own weight.",
    "Keep navigation lights visible over their required arcs.",
  ],
  "hull-windows": [
    "Template each surround on the hull; hull curvature changes along the length, so port and starboard are mirror pairs, not copies.",
    "Do not cut new hull openings without the builder's or a naval architect's approval; the surround must follow the existing glazing cut-outs.",
    "Seal every edge against water ingress with a marine polyurethane or MS-polymer sealant.",
  ],
  superstructure: [
    "Fit to the existing superstructure with bonded studs or structural adhesive; avoid drilling through to the interior where possible.",
    "Keep window frames, door tracks, wipers and drains clear of the new fairing.",
  ],
  hardtop: [
    "Large flat spans need a cored sandwich laminate (foam or honeycomb) and internal ribs; check deflection under standing load and green water.",
    "Mount into the original hardtop or flybridge strong points; confirm the yacht's stability and weight above the waterline with the builder.",
    "Plan routes for wiring to radar, antennas, lights and any solar panels, and drainage off the top.",
  ],
  arch: [
    "Engineer the arch for radar, antennas and lights at sea, including slamming loads, not just their static weight.",
    "Check the air draft afterwards against bridges and lifts the yacht uses.",
    "Keep a clear path for every cable through the arch with drip loops and sealed glands.",
  ],
  transom: [
    "Hydraulic platforms need an engineered mounting to the transom structure and a load rating; follow the platform maker's installation data.",
    "Keep exhaust outlets, trim tabs, underwater lights, boarding ladder and tender garage clear.",
    "Add non-slip surfaces and drainage on every surface people stand on.",
  ],
  rails: [
    "Rub rails take docking impacts: use a flexible insert or replaceable strip over the composite cap.",
    "Fix bulwark caps with bonded inserts and seal every fastener against water ingress into the core.",
  ],
};

/** Where to split each part's mould so it releases. */
const MOULD_SPLIT: Record<PartId, string> = {
  bow: "Two pieces: split along the centre line so the housing releases around the anchor pocket; the pulpit platform can be a separate flat mould.",
  "hull-windows": "One mould per window surround, mirrored port and starboard; split at the return lip if it wraps into the glazing recess.",
  superstructure: "One mould per side (port and starboard mirror each other); long fairings can be split into sections at a window mullion and bonded with a joggle joint.",
  hardtop: "Outer skin and inner liner as two moulds, bonded together over the core and ribs; very large tops may be split fore and aft.",
  arch: "Two halves split along the centre plane of each leg, bonded together; mounting feet are separate moulds.",
  transom: "Transom moulding and swim-platform deck as separate moulds; split the transom at the centre line if it has steps or a garage door recess.",
  rails: "Long open moulds in sections of 2-3 m, joined with scarfed joints on the yacht; the rub-rail insert is an extruded part, not moulded.",
};

const PARTS_IN_ORDER = Object.keys(PART_LABELS) as PartId[];

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Rough quantities for one part, from its spec envelope and target weight.
 * Skin area is taken as 80% of the envelope's three face areas: a shell part
 * covers about one side of its bounding box plus its curvature.
 */
export function materialsFor(spec: PartSpec, cf: CfMaterial, painted: boolean) {
  const { length: l, width: w, height: h } = spec.dimensions;
  const areaM2 = ((l * w + l * h + w * h) / 1e6) * 0.8;
  const plies = spec.material.layerCount;
  // Plug block: the envelope plus 25 mm machining stock on every side.
  const foamLitres = Math.round(((l + 50) * (w + 50) * (h + 50)) / 1e6);
  if (cf.pattern === "random" && !painted) {
    return { areaM2, foamLitres, chargeKg: round1(spec.weight * 1.15), clothM2: 0, prepregM2: 0, resinKg: 0, consumablesM2: 0 };
  }
  const layupM2 = round1(areaM2 * plies * 1.25); // 25% for offcuts and overlaps
  const consumablesM2 = round1(areaM2 * 1.5);
  if (cf.id === "dryCarbon" && !painted) {
    return { areaM2, foamLitres, chargeKg: 0, clothM2: 0, prepregM2: layupM2, resinKg: 0, consumablesM2 };
  }
  // Wet layup: resin is a little under half the laminate's weight, plus 20% for mixing and waste.
  return { areaM2, foamLitres, chargeKg: 0, clothM2: layupM2, prepregM2: 0, resinKg: round1(spec.weight * 0.45 * 1.2), consumablesM2 };
}

function materialLines(m: ReturnType<typeof materialsFor>, cf: CfMaterial, painted: boolean): string[] {
  const lines = [`Plug: about ${m.foamLitres} litres of tooling foam or board if machined from a solid block (envelope plus 25 mm machining stock); less if the plug is built up hollow.`];
  if (m.chargeKg) lines.push(`Forged charge: about ${m.chargeKg} kg of chopped carbon tow and resin (roughly half each by weight; follow the compound supplier), including 15% for flash.`);
  if (m.prepregM2) lines.push(`Pre-preg: about ${m.prepregM2} m2 including 25% for offcuts.`);
  if (m.clothM2) {
    lines.push(painted
      ? `Cloth: about ${m.clothM2} m2 of fibreglass or plain carbon (painted part), including 25% for offcuts.`
      : `Cloth: about ${m.clothM2} m2 of ${cf.name} for the face ply plus structural plies, including 25% for offcuts.`);
  }
  if (m.resinKg) lines.push(`Laminating epoxy: about ${m.resinKg} kg including 20% for mixing and waste.`);
  if (m.consumablesM2) lines.push(`Vacuum consumables: about ${m.consumablesM2} m2 each of peel ply, breather and bagging film.`);
  return lines;
}

function sizeText(v: VehicleFacts): string {
  const d = v.dimensions;
  const size = [
    d.lengthMm && `length overall ${d.lengthMm} mm`, d.widthMm && `beam ${d.widthMm} mm`,
    d.heightMm && `air draft ${d.heightMm} mm`, d.draftMm && `draft ${d.draftMm} mm`,
  ].filter(Boolean).join(", ");
  return `${v.generation ? `${v.generation}, ` : ""}model years ${v.yearFrom}-${v.yearTo}${size ? `: ${size}` : ""}`;
}

export function fabricationGuide(input: GuideInput): FabricationGuide {
  const c = input.config;
  const yacht = vehicleName(c);
  const vehicle = input.vehicle ?? null;
  const cf = CF_MATERIALS.find(m => m.id === c.carbonMaterialId) ?? CF_MATERIALS[0]!;
  const process = processFor(cf);
  const parts = PARTS_IN_ORDER.filter(id => c.parts[id].included);
  const carbonParts = parts.filter(id => c.parts[id].finish === "carbon");
  const paintedParts = parts.filter(id => c.parts[id].finish === "body");
  const label = (id: PartId) => PART_LABELS[id];
  const spec = (id: PartId) => input.specs.find(s => s.partId === id);
  const paint = `${c.paint.name} (${c.paint.hex}${c.paint.hex2 ? ` to ${c.paint.hex2}` : ""})${c.paint.finish ? `, ${c.paint.finish}` : ""}`;
  const estimate = input.specSource === "ai" ? "an AI estimate" : "a rule-based estimate";
  const checks = fitChecks(c, input.specs, vehicle);
  const title = `${input.name}: fabrication guide`;
  const subtitle = `${yacht} - ${c.refitStyleLabel}`;

  const sections: GuideSection[] = [
    {
      heading: "Read first",
      bullets: [
        `Every dimension in this package is ${estimate}. Template the actual yacht and test-fit before cutting tooling or parts.`,
        "Hole positions in the part sheets are indicative; the number of fixing points in each part's title block and the bill of materials is the specification.",
        "Work to the resin, cloth and pre-preg manufacturers' datasheets for mixing, cure temperatures and times; this guide gives the order of work, not chemical values.",
        "Wear a respirator suited to resin vapour and fibre dust, nitrile gloves and eye protection, and work in a ventilated area. Carbon dust conducts electricity: keep it away from electronics.",
      ],
    },
    {
      heading: "The yacht",
      bullets: [
        `Yacht: ${yacht} (${c.category}). Build every part for this exact yacht; hull numbers and model years differ in windows, hardtops and fittings.`,
        vehicle
          ? `Verified factory size (${sizeText(vehicle)}). Part lengths in this guide are checked against it.`
          : `No verified yacht profile for the ${yacht}: part sizes are generic for a ${c.category}. Research and verify this yacht in the app's Yacht library, then export again, to size and check the parts against its factory dimensions.`,
        ...checks.map(k => `${k.ok ? "Fit OK" : "CHECK"} - ${label(k.partId)}: ${k.message}`),
      ],
    },
    {
      heading: "The refit",
      bullets: [
        `Refit style: ${c.refitStyleLabel}.`,
        ...(carbonParts.length ? [`Exposed carbon (${cf.name}): ${carbonParts.map(label).join(", ")}.`] : []),
        ...(paintedParts.length ? [`Painted to match the hull, ${paint}: ${paintedParts.map(label).join(", ")}.`] : []),
        ...(parts.length === 0 ? ["No refit parts are included in this build."] : []),
      ],
    },
  ];
  if (parts.length === 0) return { title, subtitle, sections, parts: [] };

  // Materials, from the same specs as the part sheets and bill of materials.
  const perPart = parts.flatMap(id => {
    const s = spec(id);
    return s ? [{ id, s, m: materialsFor(s, cf, c.parts[id].finish === "body") }] : [];
  });
  const total = (key: "foamLitres" | "chargeKg" | "clothM2" | "prepregM2" | "resinKg" | "consumablesM2") =>
    round1(perPart.reduce((sum, p) => sum + p.m[key], 0));
  const totals = [
    `Tooling foam or board for the plugs: about ${total("foamLitres")} litres as solid blocks (less if plugs are built up hollow).`,
    ...(total("chargeKg") ? [`Forged carbon charge (tow and resin): about ${total("chargeKg")} kg.`] : []),
    ...(total("prepregM2") ? [`Pre-preg: about ${total("prepregM2")} m2.`] : []),
    ...(total("clothM2") ? [`Cloth: about ${total("clothM2")} m2 (see each part page for the type).`] : []),
    ...(total("resinKg") ? [`Laminating epoxy: about ${total("resinKg")} kg.`] : []),
    ...(total("consumablesM2") ? [`Vacuum consumables: about ${total("consumablesM2")} m2 each of peel ply, breather and bagging film.`] : []),
    "Also: mould release wax and release agent, tooling gelcoat and laminate for the moulds, core material for large panels, UV-stable 2K clear coat, marine primer and topcoat, bonded inserts, and marine sealant.",
  ];

  sections.push(
    {
      heading: "Materials for quoting",
      paragraphs: [`Rough quantities for the whole refit, from each part's ${estimate.replace(/^an? /, "")} envelope and target weight. Firm them up once the plugs are measured; one set of moulds makes every copy of the refit.`],
      bullets: totals,
    },
    {
      heading: "1. Check the yacht and the drawings",
      bullets: [
        `Compare the approved drawings and renders with the actual ${yacht}: model year, hull number, existing fittings and mounting points.`,
        "Template or measure each part's area on the yacht (length, width, height) and compare with its part page; adjust before making the plug.",
        "Note every existing fixing and strong point each part can reuse, and anything it must clear (hatches, lights, drains, antennas, exhausts).",
      ],
    },
    {
      heading: "2. Make the plug (master shape)",
      bullets: [
        "Best accuracy: 3D-scan the yacht (or the area being refitted), model each part on the scan, and CNC-machine the plug from tooling foam.",
        "Alternatively, take templates and build the plug off the yacht from foam, filler and fairing compound, using the drawings as the guide.",
        "Seal the foam, prime and sand it progressively to a smooth, high-gloss finish: every mark on the plug copies into the mould and then every part.",
        "Build in draft (a slight taper) on deep faces so parts release, and add a flange around the edge beyond the trim line.",
      ],
    },
    {
      heading: "3. Make the mould",
      paragraphs: [process.mould],
      bullets: [
        "Wax and release the plug thoroughly before the first coat.",
        "Split the mould where the part has undercuts or return lips (each part page says where) and bolt the pieces together with registration keys.",
        "Cure fully, demould, then finish the mould surface and seal and release it before the first part.",
      ],
    },
    {
      heading: `4. Make the parts: ${cf.name}`,
      paragraphs: [process.summary],
      bullets: [
        ...process.steps,
        cf.pattern === "random"
          ? "Make the wall locally thicker at every mounting point by adding charge there."
          : "Add extra local plies at every mounting point and along trimmed edges.",
        ...(paintedParts.length
          ? ["Parts that will be painted do not need a cosmetic carbon face; fibreglass or plain carbon is enough, as only shape, strength and fit matter."]
          : []),
      ],
    },
    {
      heading: "5. Trim, drill and fit",
      bullets: [
        "Trim to the line marked on the mould with a fine diamond or carbide tool, supporting the edge to avoid chipping; seal cut edges.",
        `Test-fit every part on the ${yacht} before finishing; check gaps, flushness to neighbouring mouldings and symmetry port to starboard.`,
        "Drill fixing points to the specified count; use bonded inserts for threaded fixings, pot every hole through a cored laminate with epoxy, and bed fittings in marine sealant.",
      ],
    },
    {
      heading: "6. Finish",
      bullets: [
        ...(carbonParts.length
          ? ["Exposed carbon: apply a marine UV-stable 2K clear coat in several coats, flat back and polish; unprotected epoxy yellows quickly in sun and salt."]
          : []),
        ...(paintedParts.length
          ? [`Painted parts: key the surface, prime (epoxy primer, then fairing and high-build primer), block sand, then apply ${paint} in a marine polyurethane topcoat, matched to the hull.`]
          : []),
        "Refit everything, torque the fixings, seal every penetration, and water-test for leaks.",
      ],
    },
    {
      heading: "7. Before the yacht goes to sea",
      bullets: [
        "Have the builder or a naval architect confirm the added weight, especially high up (hardtop, arch), does not reduce stability below the yacht's rating; flag-state or class rules may require approval.",
        "Check navigation-light arcs, visibility from the helm and air draft after the refit.",
        "Sea-trial in moderate conditions first, then re-check every fixing and seal.",
      ],
    },
    {
      heading: "Part pages",
      paragraphs: ["Each following page covers one part: its approved drawing, spec, materials, mould split, notes and a checklist to tick and sign as the part moves through the workshop."],
    },
  );

  const pages: PartPage[] = perPart.map(({ id, s, m }) => {
    const painted = c.parts[id].finish === "body";
    const fit = checks.find(k => k.partId === id) ?? null;
    const woven = cf.pattern !== "random" || painted;
    return {
      partId: id,
      title: label(id),
      drawingNumber: input.buildId !== undefined ? partDrawingNumber(input.buildId, id) : id.toUpperCase(),
      vehicle: yacht,
      drawing: input.partDrawings?.[id] ?? null,
      specRows: [
        ["Fits", `${yacht}${vehicle ? ` (${sizeText(vehicle).split(":")[0]})` : ""}`],
        ["Finish", painted ? `Painted to match the hull - ${paint}` : `Exposed ${cf.name}, clear coat`],
        ["Laminate", `${painted ? "Fibreglass or plain carbon" : cf.name}; ${s.material.resinSystem}${woven ? `; about ${s.material.layerCount} plies` : ""}`],
        ["Envelope", `${s.dimensions.length} x ${s.dimensions.width} x ${s.dimensions.height} mm (length as fitted x depth x height), ${estimate}`],
        ["Wall / weight", `${s.thickness} mm wall, ${s.weight} kg target`],
        ["Fixing points", `${s.mountingPoints} (specification; drawn hole positions are indicative)`],
      ],
      fit,
      materials: materialLines(m, cf, painted),
      mouldSplit: MOULD_SPLIT[id],
      notes: PART_NOTES[id],
      checklist: [
        `Templated on the ${yacht} and envelope confirmed`,
        "Plug made, sealed and finished to high gloss",
        "Mould made, split as noted, released",
        `Part ${cf.pattern === "random" && !painted ? "pressed" : "laid up"} and cured to datasheet`,
        "Demoulded and inspected (no dry spots, voids or pinholes)",
        "Trimmed to line, edges sealed",
        `${s.mountingPoints} fixing points drilled, potted and inserts fitted`,
        `Test-fitted on the ${yacht}: gaps, flushness, clearances`,
        painted ? "Primed, painted and clear coated" : "Clear coated, flatted and polished",
        "Final fit, fixings torqued, sealed and water-tested",
      ],
    };
  });

  return { title, subtitle, sections, parts: pages };
}

export function fabricationGuideText(guide: FabricationGuide): string {
  const lines = [guide.title.toUpperCase(), guide.subtitle, ""];
  for (const s of guide.sections) {
    lines.push(s.heading, "-".repeat(s.heading.length));
    for (const p of s.paragraphs ?? []) lines.push(p, "");
    for (const b of s.bullets ?? []) lines.push(`- ${b}`);
    lines.push("");
  }
  for (const p of guide.parts) {
    const heading = `${p.drawingNumber}  ${p.title.toUpperCase()}  (${p.vehicle})`;
    lines.push("=".repeat(heading.length), heading, "=".repeat(heading.length));
    for (const [k, v] of p.specRows) lines.push(`${k}: ${v}`);
    if (p.fit) lines.push(`Fit check: ${p.fit.ok ? "OK" : "CHECK"} - ${p.fit.message}`);
    lines.push("", "Materials:", ...p.materials.map(m => `- ${m}`));
    lines.push("", `Mould split: ${p.mouldSplit}`);
    lines.push("", "Notes:", ...p.notes.map(n => `- ${n}`));
    lines.push("", "Checklist:", ...p.checklist.map(item => `[ ] ${item}`));
    lines.push("", "Signed: ____________________   Date: ____________", "");
  }
  return lines.join("\n");
}

export async function fabricationGuidePdf(guide: FabricationGuide): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 50, info: { Title: guide.title, Author: "Koncept Yachts" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => { doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  doc.fontSize(18).fillColor("#0f172a").text(guide.title);
  doc.moveDown(0.2).fontSize(10).fillColor("#475569").text(guide.subtitle);
  for (const s of guide.sections) {
    doc.moveDown(0.9).fontSize(13).fillColor("#0f172a").text(s.heading);
    doc.moveDown(0.3).fontSize(10).fillColor("#1e293b");
    for (const p of s.paragraphs ?? []) doc.text(p).moveDown(0.4);
    for (const b of s.bullets ?? []) {
      doc.fillColor(b.startsWith("CHECK") ? "#b91c1c" : "#1e293b").text(`•  ${b}`, { paragraphGap: 3 });
    }
  }

  for (const p of guide.parts) {
    doc.addPage();
    doc.fontSize(9).fillColor("#64748b").text(`${p.drawingNumber}  |  ${p.vehicle}`);
    doc.moveDown(0.2).fontSize(16).fillColor("#0f172a").text(p.title);
    doc.moveDown(0.4);
    if (p.drawing && (p.drawing.mime === "image/png" || p.drawing.mime === "image/jpeg")) {
      doc.image(p.drawing.data, left, doc.y, { fit: [width, 190], align: "center" });
      doc.y += 196;
    }
    doc.fontSize(9.5);
    for (const [k, v] of p.specRows) doc.fillColor("#64748b").text(`${k}: `, { continued: true }).fillColor("#0f172a").text(v);
    if (p.fit) doc.fillColor(p.fit.ok ? "#15803d" : "#b91c1c").text(`Fit check: ${p.fit.ok ? "OK" : "CHECK"} - ${p.fit.message}`);
    const list = (heading: string, items: string[]) => {
      doc.moveDown(0.5).fontSize(11).fillColor("#0f172a").text(heading);
      doc.moveDown(0.15).fontSize(9.5).fillColor("#1e293b");
      for (const item of items) doc.text(`•  ${item}`, { paragraphGap: 1.5 });
    };
    list("Materials", p.materials);
    list("Mould split", [p.mouldSplit]);
    list("Notes", p.notes);
    doc.moveDown(0.5).fontSize(11).fillColor("#0f172a").text("Checklist");
    doc.moveDown(0.2).fontSize(9.5).fillColor("#1e293b");
    for (const item of p.checklist) {
      const y = doc.y;
      doc.rect(left, y + 0.5, 8, 8).lineWidth(0.8).strokeColor("#334155").stroke();
      doc.text(item, left + 14, y, { width: width - 14, paragraphGap: 2.5 });
    }
    doc.moveDown(0.8).fontSize(9.5).fillColor("#334155")
      .text("Signed: ____________________________     Date: ________________", left);
  }
  doc.end();
  return done;
}
