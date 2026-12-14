import { build, type BuildOptions, type OutputFile } from "esbuild";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIST_DIR = path.join(PACKAGE_ROOT, "dist");
export const DIST_FILES = ["index.js", "style.css", "manifest.json"] as const;
export const CHUNK_INDEX = "ste-phone-chunks.json";

// Only files in this build's namespace are managed alongside the fixed entry points.
export function isPhoneChunk(file: string): boolean {
  return /^ste-phone-[\w.-]+-[A-Z0-9]{8}\.js$/.test(file);
}

function readChunks(file: string): { current: string[]; previous: string[] } {
  const { current, previous } = JSON.parse(readFileSync(file, "utf8"));
  const valid = (list: unknown) =>
    Array.isArray(list) && list.every((name) => typeof name === "string" && isPhoneChunk(name));
  if (!valid(current) || !valid(previous)) {
    throw new Error("构建分块清单无效，请重新构建");
  }
  return { current, previous };
}

export function distributionFiles(directory: string): string[] {
  return [...readChunks(path.join(directory, CHUNK_INDEX)).current, ...DIST_FILES];
}

// A tab running the previous entry can still request a lazy module after an update.
// Track each destination independently, and only retire files we actually managed.
export function recordChunks(directory: string, files: string[]): void {
  const index = path.join(directory, CHUNK_INDEX);
  const old = existsSync(index) ? readChunks(index) : { current: [], previous: [] };
  const current = files.filter(isPhoneChunk).sort();
  if (current.join() === old.current.join() && existsSync(index)) {
    return;
  }
  const keep = new Set([...current, ...old.current]);
  for (const name of old.previous) {
    if (!keep.has(name)) {
      rmSync(path.join(directory, name), { force: true });
      rmSync(path.join(directory, name + ".map"), { force: true });
    }
  }
  writeFileSync(index, JSON.stringify({ current, previous: old.current }) + "\n", "utf8");
}

export function createBuildOptions(dev: boolean): BuildOptions & { write: false } {
  const pkg = JSON.parse(readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8")) as {
    version: string;
  };
  return {
    absWorkingDir: PACKAGE_ROOT,
    entryPoints: {
      index: "src/frontend/index.ts",
      style: "src/frontend/theme.css",
    },
    outdir: DIST_DIR,
    bundle: true,
    splitting: true,
    chunkNames: "ste-phone-[name]-[hash]",
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    minify: !dev,
    sourcemap: dev,
    logLevel: "info",
    define: {
      __STE_PHONE_VERSION__: JSON.stringify(pkg.version),
      "process.env.NODE_ENV": JSON.stringify(dev ? "development" : "production"),
    },
  };
}

export const OBSOLETE_DIST_FILES = [
  "database-worker.js",
  "database-worker.js.map",
  "sqlite3.wasm",
] as const;

export function removeObsoleteAssets(outdir = DIST_DIR): void {
  for (const file of OBSOLETE_DIST_FILES) {
    rmSync(path.join(outdir, file), { force: true });
  }
}

export function finishBuild(files: OutputFile[]): void {
  // Keep filesystem writes in Node. The esbuild subprocess may only have read access on Windows.
  mkdirSync(DIST_DIR, { recursive: true });
  for (const file of files) {
    writeFileSync(file.path, file.contents);
  }
  // Sync must fail on a missing chunk before replacing the installed entry point.
  recordChunks(
    DIST_DIR,
    files.map((file) => path.basename(file.path)),
  );
  removeObsoleteAssets();
  const pkg = JSON.parse(readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8")) as {
    version: string;
  };
  const manifest = JSON.parse(readFileSync(path.join(PACKAGE_ROOT, "manifest.json"), "utf8"));
  writeFileSync(
    path.join(DIST_DIR, "manifest.json"),
    `${JSON.stringify({ ...manifest, version: pkg.version }, null, 2)}\n`,
  );
}

export async function buildExtension(): Promise<void> {
  const result = await build(createBuildOptions(false));
  finishBuild(result.outputFiles);
  for (const file of ["index.js.map", "style.css.map", "database-worker.js.map"]) {
    rmSync(path.join(DIST_DIR, file), { force: true });
  }
}
