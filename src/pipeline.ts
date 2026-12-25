import {
  spawnSync,
  type SpawnSyncOptionsWithStringEncoding,
} from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const ASSETS_DIR = resolve(ROOT, "assets");
export const bannerAsset = (ext: string) =>
  resolve(ASSETS_DIR, `profile-banner.${ext}`);

export function renderSvg(svg: string) {
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render();
}

export type RunCommandOptions = Omit<
  SpawnSyncOptionsWithStringEncoding,
  "encoding"
> & {
  encoding?: BufferEncoding;
};

export function runCommand(
  command: string,
  args: string[],
  options: RunCommandOptions = {},
): string {
  const { encoding = "utf8", ...rest } = options;
  const result = spawnSync(command, args, {
    maxBuffer: 16 * 1024 * 1024,
    ...rest,
    encoding,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = result.stderr?.trim();
    const reason =
      result.status === null
        ? `terminated by signal ${result.signal ?? "unknown"}`
        : `exited with status ${result.status}`;
    throw new Error(
      detail ? `${command} ${reason}: ${detail}` : `${command} ${reason}`,
    );
  }
  return result.stdout ?? "";
}
