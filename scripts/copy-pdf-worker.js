#!/usr/bin/env node
/**
 * scripts/copy-pdf-worker.js
 *
 * pdfjs-dist requires its worker script to be reachable at a URL the
 * browser can fetch. Rather than relying on bundler-specific asset
 * resolution (e.g. `new URL("pdfjs-dist/build/pdf.worker.min.mjs",
 * import.meta.url)`, which behaves slightly differently between Next.js's
 * webpack production build and its Turbopack dev server), this script
 * copies the worker file straight from node_modules into /public at
 * install time, so it can be referenced with a single stable path:
 *
 *   GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
 *
 * This runs automatically via the `postinstall` npm lifecycle script, so
 * the file is always kept in sync with whatever `pdfjs-dist` version is
 * actually installed (rather than being hand-committed and risking
 * drifting out of sync with package.json).
 */
const fs = require("fs");
const path = require("path");

const SRC = path.join(
  __dirname,
  "..",
  "node_modules",
  "pdfjs-dist",
  "build",
  "pdf.worker.min.mjs",
);
const DEST_DIR = path.join(__dirname, "..", "public");
const DEST = path.join(DEST_DIR, "pdf.worker.min.mjs");

function main() {
  if (!fs.existsSync(SRC)) {
    console.warn(
      `[copy-pdf-worker] Expected worker file not found at:\n  ${SRC}\n` +
        "Skipping copy. PDF OCR/text extraction will not work until this " +
        "file exists at public/pdf.worker.min.mjs. Verify the `pdfjs-dist` " +
        "package installed correctly.",
    );
    return;
  }

  if (!fs.existsSync(DEST_DIR)) {
    fs.mkdirSync(DEST_DIR, { recursive: true });
  }

  fs.copyFileSync(SRC, DEST);
  console.log("[copy-pdf-worker] Copied pdf.worker.min.mjs -> public/pdf.worker.min.mjs");
}

main();
