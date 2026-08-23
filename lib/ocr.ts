/**
 * Browser-side OCR extraction, powered by tesseract.js@7.
 *
 * API notes (verified against the installed tesseract.js@7.0.0 source in
 * node_modules/tesseract.js/src/createWorker.js and src/index.d.ts):
 *  - `createWorker(langs, oem, options)` returns a Promise that only
 *    resolves once the worker has been spawned AND the language data has
 *    been loaded AND the engine has been initialized — there is no
 *    separate `worker.load()` / `worker.loadLanguage()` / `worker.initialize()`
 *    step required (those are legacy/no-op methods kept for backwards
 *    compatibility in this version).
 *  - Progress is reported via the `logger` callback passed in the options
 *    object (3rd arg to `createWorker`). Each invocation receives a
 *    `{ status: string, progress: number (0-1), ... }` object. The
 *    `recognizing text` status is the one that corresponds to OCR progress
 *    for a `recognize()` call.
 *  - `worker.recognize(image)` resolves to `{ data: { text, ... } }`.
 *  - `tesseract.js`'s `package.json` "browser" field swaps in the
 *    browser-specific worker spawn/message implementation automatically
 *    when bundled for the client, so no manual worker-path wiring is
 *    needed the way pdfjs-dist requires (see lib/pdf.ts).
 */

/** Tesseract.js logger payload shape (mirrors `Tesseract.LoggerMessage`). */
interface TesseractLoggerMessage {
  status: string;
  progress: number;
}

/**
 * Runs OCR on an image file entirely in the browser and returns the
 * recognized text.
 *
 * Tesseract.js is dynamically imported so its (sizeable) worker/wasm
 * payload is only fetched when OCR is actually needed, not as part of the
 * initial page bundle.
 *
 * @param file - The image file to run OCR on.
 * @param onProgress - Optional callback invoked with a 0-1 progress value
 *   while text recognition is in progress.
 */
export async function extractTextFromImage(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<string> {
  const { createWorker, OEM } = await import("tesseract.js");

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;

  try {
    worker = await createWorker("eng", OEM.LSTM_ONLY, {
      logger: (message: TesseractLoggerMessage) => {
        if (
          onProgress &&
          message.status === "recognizing text" &&
          typeof message.progress === "number"
        ) {
          onProgress(message.progress);
        }
      },
    });

    const {
      data: { text },
    } = await worker.recognize(file);

    return text.trim();
  } finally {
    // Always terminate the worker to free the underlying WASM instance and
    // its dedicated web worker thread, even if recognition throws.
    if (worker) {
      await worker.terminate();
    }
  }
}
