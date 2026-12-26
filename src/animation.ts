import { model, type Part } from "./model.js";
export const FPS = 14;
export const DURATION = 6;
export const FRAMES = FPS * DURATION;
// Beat-spaced groups, tightly staggered blocks; inspired by ElyOffice beat.ts.
export const starts: Record<Part, number> = {
  desk: 0,
  pcb: 0.45,
  esp32: 0.85,
  linux: 1.45,
  tinyml: 2.05,
  git: 2.4,
  signal: 2.95,
};
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const smooth = (t: number) => {
  const p = clamp(t);
  return p * p * (3 - 2 * p);
};
const blockStarts = new Map<string, number>();
const partCounts: Partial<Record<Part, number>> = {};
for (const b of model) {
  const part = b.part as Part;
  const i = partCounts[part] ?? 0;
  partCounts[part] = i + 1;
  const stagger = part === "signal" ? 0.09 : 0.018;
  blockStarts.set(b.id, starts[part] + i * stagger);
}
export function state(id: string, t: number) {
  const start = blockStarts.get(id);
  if (start === undefined) throw new Error(`Unknown block ${id}`);
  const p = clamp((t - start) / 0.3);
  return { opacity: smooth(p), drop: 18 * (1 - p) ** 3 };
}
// A quiet full-scene hold, then a soft reset. Text stays visible throughout.
export const sceneOpacity = (t: number) => 1 - smooth((t - 5.35) / 0.58);
