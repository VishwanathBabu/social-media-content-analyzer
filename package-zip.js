#!/usr/bin/env node
/**
 * package-zip.js
 *
 * Packages the project source (excluding node_modules, build output, env
 * files, logs, and editor/IDE folders) into a single downloadable
 * `social-media-content-analyzer.zip` archive at the project root.
 *
 * Usage:
 *   node package-zip.js
 *
 * The resulting archive can be extracted anywhere and run locally with:
 *   npm install && npm run dev
 *
 * Implementation notes:
 *  - Uses only Node's built-in `fs`, `path`, and `child_process` modules —
 *    no extra npm dependency (e.g. `archiver`) is introduced, per the
 *    "minimal dependencies" constraint for this project.
 *  - Shells out to the system `zip` binary (present on macOS/Linux; on
 *    Windows, use WSL/Git Bash, or install `zip` via a package manager).
 *    If `zip` is unavailable, a clear error is printed with an
 *    alternative (`git archive`) suggested.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT_DIR = __dirname;
const ARCHIVE_NAME = "social-media-content-analyzer.zip";
const ARCHIVE_PATH = path.join(ROOT_DIR, ARCHIVE_NAME);

// Top-level entries (relative to ROOT_DIR) that must never be included in
// the distributed archive.
const EXCLUDED_TOP_LEVEL = new Set([
  "node_modules",
  ".next",
  "out",
  "dist",
  "build",
  ".git",
  ".vscode",
  ".idea",
  ".vercel",
  "coverage",
  ARCHIVE_NAME,
]);

// Patterns (glob-ish, matched via simple suffix/prefix checks) excluded
// wherever they appear in the tree.
function isExcludedPath(relativePath) {
  const segments = relativePath.split(path.sep);
  const [first] = segments;

  if (EXCLUDED_TOP_LEVEL.has(first)) return true;

  const base = segments[segments.length - 1];
  if (base.startsWith(".env")) return true;
  if (base.endsWith(".log")) return true;
  if (base === ".DS_Store") return true;
  if (base.endsWith(".tsbuildinfo")) return true;

  // Generated static asset copied from node_modules/pdfjs-dist by the
  // `postinstall` script (scripts/copy-pdf-worker.js) — regenerated fresh
  // on every `npm install`, so it should not be bundled into the archive.
  if (relativePath === path.join("public", "pdf.worker.min.mjs")) return true;

  return false;
}

/** Recursively collects every file path (relative to ROOT_DIR) to include. */
function collectFiles(dir, acc) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relativePath = path.relative(ROOT_DIR, fullPath);

    if (isExcludedPath(relativePath)) continue;

    if (entry.isDirectory()) {
      collectFiles(fullPath, acc);
    } else if (entry.isFile()) {
      acc.push(relativePath);
    }
  }
  return acc;
}

function main() {
  if (fs.existsSync(ARCHIVE_PATH)) {
    fs.rmSync(ARCHIVE_PATH);
    console.log(`Removed existing ${ARCHIVE_NAME}`);
  }

  const files = collectFiles(ROOT_DIR, []);
  if (files.length === 0) {
    console.error("No files found to package. Aborting.");
    process.exit(1);
  }

  console.log(`Packaging ${files.length} files into ${ARCHIVE_NAME} ...`);

  // Prefer the system `zip` binary for a genuine, widely-compatible .zip
  // archive without adding an npm dependency.
  const zipCheck = spawnSync("zip", ["-v"], { stdio: "ignore" });

  if (zipCheck.error) {
    console.error(
      "The system `zip` command was not found. Install it (e.g. `apt-get install zip`, " +
        "`brew install zip`) or run this script from an environment where `zip` is " +
        "available (WSL/Git Bash on Windows). Alternatively, run:\n" +
        "  git archive -o social-media-content-analyzer.zip HEAD",
    );
    process.exit(1);
  }

  // `zip` appends files relative to CWD, so run from ROOT_DIR and pass the
  // pre-filtered relative file list explicitly (avoids re-implementing
  // .gitignore-style matching inside `zip` itself).
  const result = spawnSync("zip", ["-X", ARCHIVE_NAME, ...files], {
    cwd: ROOT_DIR,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    console.error("zip command failed.");
    process.exit(result.status ?? 1);
  }

  const stats = fs.statSync(ARCHIVE_PATH);
  console.log(
    `\nCreated ${ARCHIVE_NAME} (${(stats.size / 1024).toFixed(1)} KB) at:\n  ${ARCHIVE_PATH}`,
  );
  console.log("\nTo run locally:");
  console.log(`  unzip ${ARCHIVE_NAME} -d social-media-content-analyzer`);
  console.log("  cd social-media-content-analyzer");
  console.log("  npm install");
  console.log("  npm run dev");
}

main();
