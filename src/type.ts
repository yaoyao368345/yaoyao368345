import { createRequire } from "node:module";
import { openSync, type Font } from "fontkit";
import { num } from "./iso.js";
const require = createRequire(import.meta.url);
const fonts = {
  regular: openSync(
    require.resolve("@fontsource/inter/files/inter-latin-400-normal.woff2"),
  ) as Font,
  bold: openSync(
    require.resolve("@fontsource/inter/files/inter-latin-600-normal.woff2"),
  ) as Font,
  mono: openSync(
    require.resolve(
      "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
    ),
  ) as Font,
};
export type Face = keyof typeof fonts;
export type GlyphRegistry = Map<string, string>;
export function createGlyphRegistry(): GlyphRegistry {
  return new Map();
}
export function glyphDefs(registry: GlyphRegistry): string {
  if (registry.size === 0) return "";
  const paths = Array.from(
    registry,
    ([id, d]) => `<path id="${id}" d="${d}"/>`,
  ).join("");
  return `<defs>${paths}</defs>`;
}
export const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
/** Outline bundled fonts so SVG, PNG and GIF render identically offline. */
export function text(
  value: string,
  x: number,
  y: number,
  size: number,
  fill = "#3a3a3c",
  face: Face = "regular",
  spacing = 0,
  registry?: GlyphRegistry,
): string {
  const font = fonts[face],
    run = font.layout(value),
    scale = size / font.unitsPerEm,
    unitScale = scale * 100;
  let cursor = 0;
  const glyphs = run.glyphs
    .map((g, i) => {
      const p = run.positions[i];
      // Normalize glyph coordinates first: extremely small transform determinants
      // can be treated as singular by SVG renderers on miniature screen labels.
      const gx = num((cursor + p.xOffset * scale) / unitScale),
        gy = num(p.yOffset * 0.01);
      cursor += p.xAdvance * scale + spacing;
      if (registry) {
        const id = `g-${face}-${g.id}`;
        let d = registry.get(id);
        if (d === undefined) {
          d = g.path.scale(0.01).toSVG();
          if (!d) return "";
          registry.set(id, d);
        }
        const xAttr = gx ? ` x="${gx}"` : "",
          yAttr = gy ? ` y="${gy}"` : "";
        return `<use href="#${id}"${xAttr}${yAttr}/>`;
      }
      const d = g.path.scale(0.01).toSVG();
      if (!d) return "";
      const transform = gx || gy ? ` transform="translate(${gx} ${gy})"` : "";
      return `<path${transform} d="${d}"/>`;
    })
    .join("");
  return `<g aria-label="${escape(value)}" fill="${fill}" transform="translate(${num(x)} ${num(y)}) scale(${unitScale.toFixed(8)} ${(-unitScale).toFixed(8)})">${glyphs}</g>`;
}
