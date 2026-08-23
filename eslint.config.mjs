import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Standalone Node CommonJS utility scripts (run via `node <script>.js`),
    // not part of the Next.js/TypeScript application bundle.
    "package-zip.js",
    "scripts/**",
    // Minified third-party vendor file copied from node_modules/pdfjs-dist
    // at install time (see scripts/copy-pdf-worker.js) — not authored code.
    "public/pdf.worker.min.mjs",
  ]),
]);

export default eslintConfig;
