import test from "node:test";
import assert from "node:assert/strict";
import { Resvg } from "@resvg/resvg-js";
import { createGlyphRegistry, glyphDefs, text } from "../src/type.js";
import { project, order, behind, overlap, type Block } from "../src/iso.js";
import { model, parts } from "../src/model.js";
import { state, starts, sceneOpacity } from "../src/animation.js";
import { scene } from "../src/scene.js";
test("true isometric axes have equal scale and 30° ground edges", () => {
  const a = project(1, 0),
    b = project(0, 1),
    c = project(0, 0, 1);
  for (const p of [a, b, c]) assert(Math.abs(Math.hypot(...p) - 20) < 1e-8);
  assert(Math.abs(a[1] / a[0] - Math.tan(Math.PI / 6)) < 1e-8);
  assert(Math.hypot(...project(2, 2, 2)) < 1e-8);
});
test("occlusion order respects every overlapping pair in the complete model", () => {
  const sorted = order(model),
    pos = new Map(sorted.map((v, i) => [v, i]));
  assert.equal(sorted.length, model.length);
  model.forEach((a, i) =>
    model.forEach((b, j) => {
      if (i !== j && overlap(a, b) && behind(a, b))
        assert(pos.get(i)! < pos.get(j)!, `${a.id} must precede ${b.id}`);
    }),
  );
});
test("intersecting solids fail rather than silently producing a broken drawing", () => {
  const a: Block = {
    id: "a",
    part: "desk",
    x: 0,
    y: 0,
    z: 0,
    w: 1,
    d: 1,
    h: 1,
    tone: "#eeeeee",
  };
  assert.throws(() => order([a, { ...a, id: "b", x: 0.2 }]), /Intersecting/);
});
test("all models grow in the requested order and settle before the hold", () => {
  assert.deepEqual(parts, [
    "desk",
    "pcb",
    "esp32",
    "linux",
    "tinyml",
    "git",
    "signal",
  ]);
  for (const b of model) {
    assert.equal(state(b.id, starts[b.part as keyof typeof starts]).opacity, 0);
    assert.deepEqual(state(b.id, 4), { opacity: 1, drop: 0 });
  }
  assert.equal(sceneOpacity(4.5), 1);
  assert.equal(sceneOpacity(6), 0);
});
test("scene is deterministic, accessible, and static export contains all objects", () => {
  assert.equal(scene(), scene(4.5));
  assert(scene().includes("<title"));
  assert(scene().includes("<desc"));
  assert(scene().includes('aria-label="ESP32-S3"'));
  assert.notEqual(scene(0.8), scene(2));
});

test("state throws on unknown block IDs and matches per-part stagger timing", () => {
  assert.throws(
    () => state("nonexistent-block", 1),
    /Unknown block nonexistent-block/,
  );
  const counts = new Map<string, number>();
  for (const b of model) {
    const idx = counts.get(b.part) ?? 0;
    counts.set(b.part, idx + 1);
    const stagger = b.part === "signal" ? 0.09 : 0.018;
    const start = starts[b.part as keyof typeof starts] + idx * stagger;
    assert.deepEqual(state(b.id, start), { opacity: 0, drop: 18 });
    const mid = state(b.id, start + 0.15);
    assert(Math.abs(mid.opacity - 0.5) < 1e-12, `${b.id} midpoint opacity`);
    assert(Math.abs(mid.drop - 2.25) < 1e-12, `${b.id} midpoint drop`);
    assert.deepEqual(state(b.id, start + 0.31), { opacity: 1, drop: 0 });
  }
});

test("miniature terminal glyphs survive SVG rasterization", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="30"><g transform="translate(8 15) scale(20)">${text("$ idf.py", 0, 0, 0.24, "#ffffff", "mono")}</g></svg>`;
  const pixels = new Resvg(svg, { font: { loadSystemFonts: false } }).render()
    .pixels;
  let visible = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) visible++;
  assert(
    visible > 40,
    "Terminal text must render visible pixels, not vanish in a tiny transform",
  );
});

test("scene deduplicates glyph paths in <defs> with zero pixel diff", () => {
  const svg = scene();
  const defsMatch = svg.match(/<defs>([\s\S]*?)<\/defs>/);
  assert(defsMatch, "scene() must emit a <defs> block for shared glyphs");
  assert(
    !svg.includes("xlink:href") && !svg.includes("xmlns:xlink"),
    "SVG 2 href must be used instead of xlink:href",
  );
  const defsMap = new Map(
    Array.from(
      defsMatch[1].matchAll(/<path id="([^"]+)" d="([^"]+)"\/>/g),
      ([, id, d]) => [id, d],
    ),
  );
  assert(defsMap.size > 0, "<defs> must contain registered glyph paths");
  const dAttrs = Array.from(svg.matchAll(/\bd="([^"]*)"/g), (m) => m[1]);
  assert.equal(
    dAttrs.length,
    new Set(dAttrs).size,
    "scene() must not contain duplicate path d strings",
  );
  assert(
    Buffer.byteLength(svg) < 80_000,
    `Deduplicated SVG should be well below baseline 120,296 bytes (got ${Buffer.byteLength(svg)})`,
  );

  // Expand <use href="#..."/> back to inline <path> and verify identical Resvg pixels.
  const expanded = svg
    .replace(/<defs>[\s\S]*?<\/defs>/, "")
    .replace(
      /<use href="#([^"]+)"(?:\s+x="([^"]+)")?(?:\s+y="([^"]+)")?\/>/g,
      (_, id: string, x?: string, y?: string) => {
        const d = defsMap.get(id);
        assert(d, `Missing glyph definition for ${id}`);
        const transform =
          x || y ? ` transform="translate(${x ?? "0"} ${y ?? "0"})"` : "";
        return `<path${transform} d="${d}"/>`;
      },
    );
  const dedupedPixels = new Resvg(svg, { font: { loadSystemFonts: false } })
    .render()
    .asPng();
  const expandedPixels = new Resvg(expanded, {
    font: { loadSystemFonts: false },
  })
    .render()
    .asPng();
  assert.deepEqual(
    dedupedPixels,
    expandedPixels,
    "Deduplicated <defs>/<use> SVG must render identical Resvg PNG pixels",
  );
});

test("text() with GlyphRegistry matches standalone inline <path> output pixel-for-pixel", () => {
  const reg = createGlyphRegistry();
  const runs = [
    ["Hi, I'm Yaoyao", 12, 48, 36, "#3a3a3c", "bold", 0],
    ["Embedded Systems · Linux", 12, 80, 14, "#3a3a3c", "regular", 0],
    ["YAOYAO / ESP32-S3", 12, 108, 10, "#6c737a", "mono", 1.0],
  ] as const;
  const dedupedBody = runs
    .map(([v, x, y, s, fill, face, sp]) =>
      text(v, x, y, s, fill, face, sp, reg),
    )
    .join("");
  const inlineBody = runs
    .map(([v, x, y, s, fill, face, sp]) => text(v, x, y, s, fill, face, sp))
    .join("");
  assert(
    inlineBody.includes("<path"),
    "Standalone text() must emit inline paths",
  );
  assert(
    !inlineBody.includes("<use"),
    "Standalone text() without registry must not emit <use>",
  );
  const dedupedSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="130">${glyphDefs(reg)}${dedupedBody}</svg>`;
  const inlineSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="130">${inlineBody}</svg>`;
  assert.deepEqual(
    new Resvg(dedupedSvg, { font: { loadSystemFonts: false } })
      .render()
      .asPng(),
    new Resvg(inlineSvg, { font: { loadSystemFonts: false } }).render().asPng(),
    "Registry and standalone inline text() must render identical pixels",
  );
});
