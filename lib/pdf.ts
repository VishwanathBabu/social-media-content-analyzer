/**
 * Browser-side PDF text extraction, with an OCR fallback for scanned /
 * image-only PDFs, powered by pdfjs-dist@6.
 *
 * API notes (verified against the installed pdfjs-dist@6.2.108 type
 * definitions in node_modules/pdfjs-dist/types/src/display/api.d.ts):
 *  - `getDocument({ data }).promise` resolves to a `PDFDocumentProxy`.
 *    `data` accepts an `ArrayBuffer` or `TypedArray`; a `Uint8Array` is
 *    used here per the docs' recommendation ("Use TypedArrays to improve
 *    memory usage").
 *  - Cleanup: `PDFDocumentProxy` itself has NO `destroy()` method in this
 *    version — the loading task returned by `getDocument()` does
 *    (`PDFDocumentLoadingTask.destroy(): Promise<void>`), so the loading
 *    task reference must be retained and destroyed, not the resolved
 *    document proxy.
 *  - `page.getTextContent()` resolves items typed as
 *    `Array<TextItem | TextMarkedContent>`; only `TextItem` has a `str`
 *    field; `TextMarkedContent` (marked-content markers) does not, so
 *    entries are filtered with an `"str" in item` guard.
 *  - `page.render(...)` accepts both `canvas` (recommended) and the
 *    legacy `canvasContext`; both are supplied here for correctness across
 *    the type surface.
 *  - The worker must be configured via
 *    `GlobalWorkerOptions.workerSrc`. See scripts/copy-pdf-worker.js for
 *    why this points at a same-origin static asset path
 *    (`/pdf.worker.min.mjs`) rather than a bundler-resolved node_modules
 *    URL.
 */
import { extractTextFromImage } from "./ocr";

/** Same-origin path the worker script is copied to by the postinstall script. */
const PDF_WORKER_SRC = "/pdf.worker.min.mjs";

/** Below this character count, extracted text is considered unusable. */
const MIN_ACCEPTABLE_LENGTH = 30;

/** Below this ratio of alphanumeric characters, text is considered noise/garbage. */
const MIN_ALPHANUMERIC_RATIO = 0.6;

/**
 * Hard cap on how many pages will be rasterized + OCR'd as a fallback.
 * OCR is comparatively slow and memory-hungry (each page is rendered to a
 * full canvas and run through a WASM recognizer), so extremely large
 * scanned PDFs fail fast with a clear message instead of hanging the tab.
 */
const MAX_OCR_PAGES = 15;

/** Render scale used when rasterizing a PDF page to canvas for OCR. Higher = sharper but slower. */
const OCR_RENDER_SCALE = 2;

let workerConfigured = false;

/** Lazily imports pdfjs-dist and configures its worker exactly once. */
async function loadPdfJs() {
  const pdfjsLib = await import("pdfjs-dist");
  if (!workerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_SRC;
    workerConfigured = true;
  }
  return pdfjsLib;
}

/**
 * Heuristic used to decide whether PDF.js's native text-layer extraction
 * produced usable text, or whether the PDF is likely scanned/image-only
 * and needs an OCR fallback.
 *
 * Considered "poor" when either:
 *  - the trimmed text is shorter than 30 characters, or
 *  - alphanumeric characters make up less than 60% of the trimmed text
 *    (a strong signal of garbled/whitespace-only/symbol-only extraction).
 */
export function isExtractionPoor(text: string): boolean {
  const trimmed = text.trim();

  if (trimmed.length < MIN_ACCEPTABLE_LENGTH) {
    return true;
  }

  const alphanumericCount = (trimmed.match(/[a-zA-Z0-9]/g) ?? []).length;
  const ratio = alphanumericCount / trimmed.length;

  return ratio < MIN_ALPHANUMERIC_RATIO;
}

/** Extracts text for every page via PDF.js's native text layer and joins them. */
async function extractTextViaTextLayer(
  doc: Awaited<ReturnType<typeof import("pdfjs-dist").getDocument>["promise"]>,
): Promise<string> {
  const pageTexts: string[] = [];

  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();

    const pageText = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");

    pageTexts.push(pageText);
  }

  return pageTexts.join("\n\n").trim();
}

/** Renders a single PDF page to an in-memory canvas at OCR_RENDER_SCALE. */
async function renderPageToCanvas(
  page: Awaited<
    ReturnType<
      Awaited<ReturnType<typeof import("pdfjs-dist").getDocument>["promise"]>["getPage"]
    >
  >,
): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale: OCR_RENDER_SCALE });

  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;

  const canvasContext = canvas.getContext("2d");
  if (!canvasContext) {
    throw new Error("Could not acquire a 2D canvas context to render the PDF page.");
  }

  await page.render({ canvas, canvasContext, viewport }).promise;
  return canvas;
}

/** Converts a canvas to a PNG File so it can be handed to `extractTextFromImage`. */
function canvasToPngFile(canvas: HTMLCanvasElement, fileName: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Failed to encode the rendered PDF page as a PNG image."));
        return;
      }
      resolve(new File([blob], fileName, { type: "image/png" }));
    }, "image/png");
  });
}

/**
 * OCR fallback: rasterizes each page to canvas, then runs
 * `extractTextFromImage` on it and joins the results.
 *
 * Refuses to run on PDFs with more than `MAX_OCR_PAGES` pages, since
 * rendering + OCR-ing an unbounded number of pages client-side can hang
 * the tab or exhaust memory.
 */
async function extractTextViaOcr(
  doc: Awaited<ReturnType<typeof import("pdfjs-dist").getDocument>["promise"]>,
  onProgress?: (status: string) => void,
): Promise<string> {
  const pageCount = doc.numPages;

  if (pageCount > MAX_OCR_PAGES) {
    throw new Error(
      `This PDF has ${pageCount} pages, which exceeds the ${MAX_OCR_PAGES}-page limit ` +
        "for OCR fallback. Please split the file into smaller sections and try again.",
    );
  }

  const pageTexts: string[] = [];

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    onProgress?.(`Rendering page ${pageNumber} of ${pageCount} for OCR...`);

    const page = await doc.getPage(pageNumber);
    const canvas = await renderPageToCanvas(page);
    const pageImageFile = await canvasToPngFile(canvas, `page-${pageNumber}.png`);

    const pageText = await extractTextFromImage(pageImageFile, (progress) => {
      onProgress?.(
        `Running OCR on page ${pageNumber} of ${pageCount} (${Math.round(progress * 100)}%)...`,
      );
    });

    pageTexts.push(pageText);
  }

  return pageTexts.join("\n\n").trim();
}

/**
 * Extracts text from a PDF file, using PDF.js's native text layer first
 * and falling back to client-side OCR (via `extractTextFromImage`) only
 * when that extraction is judged poor by `isExtractionPoor`.
 *
 * @param file - The PDF file to extract text from.
 * @param onProgress - Optional callback invoked with human-readable status
 *   strings as extraction proceeds (e.g. "Extracting text...",
 *   "Running OCR on page 2 of 5 (43%)...").
 */
export async function extractTextFromPDF(
  file: File,
  onProgress?: (status: string) => void,
): Promise<string> {
  onProgress?.("Loading PDF...");

  const pdfjsLib = await loadPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });

  try {
    const doc = await loadingTask.promise;

    onProgress?.("Extracting text...");
    const textLayerResult = await extractTextViaTextLayer(doc);

    if (!isExtractionPoor(textLayerResult)) {
      onProgress?.("Text extraction complete.");
      return textLayerResult;
    }

    onProgress?.("Text extraction was poor quality — this looks like a scanned PDF. Falling back to OCR...");
    const ocrResult = await extractTextViaOcr(doc, onProgress);
    onProgress?.("OCR complete.");
    return ocrResult;
  } finally {
    // Cleanup lives on the loading task, not the resolved document proxy,
    // in this version of pdfjs-dist.
    await loadingTask.destroy();
  }
}
