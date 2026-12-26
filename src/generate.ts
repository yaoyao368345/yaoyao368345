import { mkdir, writeFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { scene } from "./scene.js";
import { FPS, FRAMES } from "./animation.js";
import {
  ROOT,
  ASSETS_DIR,
  bannerAsset,
  renderSvg,
  runCommand,
} from "./pipeline.js";
const frames = resolve(ROOT, ".build/frames");
await mkdir(ASSETS_DIR, { recursive: true });
await rm(frames, { recursive: true, force: true });
await mkdir(frames, { recursive: true });
const still = scene();
await writeFile(bannerAsset("svg"), still);
await writeFile(bannerAsset("png"), renderSvg(still).asPng());
for (let i = 0; i < FRAMES; i++)
  await writeFile(
    resolve(frames, `frame-${String(i).padStart(3, "0")}.png`),
    renderSvg(scene(i / FPS)).asPng(),
  );
runCommand(
  "ffmpeg",
  [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-threads",
    "1",
    "-framerate",
    String(FPS),
    "-i",
    resolve(frames, "frame-%03d.png"),
    "-filter_complex_threads",
    "1",
    "-filter_complex",
    "[0:v]split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle",
    "-loop",
    "0",
    "-final_delay",
    "7",
    bannerAsset("gif"),
  ],
  { stdio: "inherit" },
);
console.log(
  `Rendered ${FRAMES} frames at ${FPS} FPS; assets/profile-banner.{svg,png,gif}`,
);
