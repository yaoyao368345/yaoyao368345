import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { text } from "../src/type.js";
import { project, order, behind, overlap, type Block } from "../src/iso.js";
import { model, parts } from "../src/model.js";
import { state, starts, sceneOpacity } from "../src/animation.js";
import { scene } from "../src/scene.js";
import {
  ROOT,
  ASSETS_DIR,
  bannerAsset,
  renderSvg,
  runCommand,
} from "../src/pipeline.js";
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
  const pixels = renderSvg(svg).pixels;
  let visible = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) visible++;
  assert(
    visible > 40,
    "Terminal text must render visible pixels, not vanish in a tiny transform",
  );
});

test("bannerAsset resolves profile-banner paths under ASSETS_DIR", () => {
  assert.equal(ASSETS_DIR, resolve(ROOT, "assets"));
  assert.equal(bannerAsset("svg"), resolve(ASSETS_DIR, "profile-banner.svg"));
  assert.equal(bannerAsset("png"), resolve(ASSETS_DIR, "profile-banner.png"));
  assert.equal(bannerAsset("gif"), resolve(ASSETS_DIR, "profile-banner.gif"));
});

test("renderSvg rasterizes SVG with expected dimensions and PNG bytes", () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="12"><rect width="16" height="12" fill="#3d7fe5"/></svg>';
  const rendered = renderSvg(svg);
  assert.equal(rendered.width, 16);
  assert.equal(rendered.height, 12);
  const png = rendered.asPng();
  assert(png.length > 0);
  assert.deepEqual(
    png.subarray(0, 8),
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );
});

test("runCommand returns stdout on success and throws on spawn error, non-zero exit, or signal", () => {
  assert.equal(
    runCommand(process.execPath, ["-e", "process.stdout.write('hello')"]),
    "hello",
  );
  assert.equal(
    runCommand(process.execPath, ["-e", ""], { stdio: "inherit" }),
    "",
  );
  assert.throws(
    () => runCommand("__nonexistent_command_for_pipeline_test__", []),
    (err: NodeJS.ErrnoException) => err.code === "ENOENT",
  );
  assert.throws(
    () =>
      runCommand(process.execPath, [
        "-e",
        "process.stderr.write('bad input'); process.exit(3)",
      ]),
    /exited with status 3: bad input/,
  );
  assert.throws(
    () =>
      runCommand(process.execPath, [
        "-e",
        "process.kill(process.pid, 'SIGTERM')",
      ]),
    /terminated by signal SIGTERM/,
  );
});
