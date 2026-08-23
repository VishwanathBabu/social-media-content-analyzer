"use client";

import { useCallback, useState } from "react";

import AnalysisResults from "@/components/AnalysisResults";
import ThemeToggle from "@/components/ThemeToggle";
import Uploader from "@/components/Uploader";
import { extractTextFromImage } from "@/lib/ocr";
import { extractTextFromPDF } from "@/lib/pdf";
import type { AnalysisResponse, AudiencePersona, ExtractionState, Platform } from "@/types";

const PLATFORM_OPTIONS: { value: Platform; label: string }[] = [
  { value: "general", label: "General" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "twitter", label: "Twitter / X" },
  { value: "instagram", label: "Instagram" },
  { value: "threads", label: "Threads" },
];

/** Platform-specific character limits, used for both the UI counter and the AI prompt's rewrite constraint. */
const PLATFORM_CHAR_LIMITS: Record<Platform, number> = {
  twitter: 280,
  threads: 500,
  instagram: 2200,
  linkedin: 3000,
  general: 7000,
};

const AUDIENCE_OPTIONS: AudiencePersona[] = [
  "General Audience",
  "Recruiters",
  "Developers",
  "Founders",
  "Students",
];

/** Client-side cap on how long an /api/analyze request is allowed to hang before we give up. */
const ANALYZE_TIMEOUT_MS = 60_000;

/** Posts the extracted text + platform + audience + emoji preference + char limit to the analyze API and returns a typed result. */
async function postAnalyze(
  text: string,
  platform: Platform,
  audiencePersona: AudiencePersona,
  includeEmojis: boolean,
  currentLimit: number,
): Promise<AnalysisResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ANALYZE_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, platform, audiencePersona, includeEmojis, currentLimit }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Analysis timed out. Please try again.");
    }
    throw new Error("Unable to reach the server. Please check your connection and try again.");
  } finally {
    clearTimeout(timeoutId);
  }

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Analysis failed with status ${response.status}.`;
    throw new Error(message);
  }

  return data as AnalysisResponse;
}

function Spinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin text-current"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
      />
    </svg>
  );
}

export default function Home() {
  const [files, setFiles] = useState<File[]>([]);
  const [extractedText, setExtractedText] = useState("");
  const [extractionState, setExtractionState] = useState<ExtractionState>("IDLE");
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [platform, setPlatform] = useState<Platform>("general");
  const [audience, setAudience] = useState<AudiencePersona>("General Audience");
  const [includeEmojis, setIncludeEmojis] = useState(true);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Snapshots of extractedText.length / currentLimit taken at the moment
  // "Analyze" is clicked, so AnalysisResults always shows the length/limit
  // that were actually sent to the AI — even if the user tweaks the text or
  // platform afterward before re-analyzing.
  const [analyzedTextLength, setAnalyzedTextLength] = useState(0);
  const [analyzedLimit, setAnalyzedLimit] = useState(0);

  const isExtracting = extractionState === "EXTRACTING";
  const isAnalyzing = extractionState === "ANALYZING";
  const isBusy = isExtracting || isAnalyzing;
  const hasText = extractedText.trim().length > 0;
  const currentLimit = PLATFORM_CHAR_LIMITS[platform];

  const handleFilesSelect = useCallback(async (selectedFiles: File[]) => {
    setFiles(selectedFiles);
    setExtractedText("");
    setAnalysisResult(null);
    setError(null);
    setExtractionState("EXTRACTING");
    setProgressMessage("Starting extraction…");

    try {
      // Extracted sequentially (rather than Promise.all) so progress
      // messages can report "File X of N" and so client-side extraction
      // load (OCR/PDF rendering) isn't spiked by running every file at once.
      const extractedParts: string[] = [];

      for (let i = 0; i < selectedFiles.length; i += 1) {
        const currentFile = selectedFiles[i];
        const fileLabel = `File ${i + 1}/${selectedFiles.length} (${currentFile.name})`;

        let text: string;

        if (currentFile.type === "application/pdf") {
          text = await extractTextFromPDF(currentFile, (status) => {
            setProgressMessage(`${fileLabel}: ${status}`);
          });
        } else {
          text = await extractTextFromImage(currentFile, (progress) => {
            setProgressMessage(`${fileLabel}: Running OCR… ${Math.round(progress * 100)}%`);
          });
        }

        extractedParts.push(text);
      }

      const combinedText = extractedParts
        .filter((part) => part.trim().length > 0)
        .join("\n\n")
        .trim();

      if (!combinedText) {
        throw new Error(
          "No text could be extracted from the selected file(s). Try clearer images or text-based PDFs.",
        );
      }

      setExtractedText(combinedText);
      setExtractionState("PREVIEW");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to extract text from the file(s).";
      setError(message);
      setExtractionState("IDLE");
    } finally {
      setProgressMessage(null);
    }
  }, []);

  const handleAnalyze = useCallback(async () => {
    if (!extractedText.trim()) return;

    setError(null);
    setExtractionState("ANALYZING");
    setAnalyzedTextLength(extractedText.length);
    setAnalyzedLimit(currentLimit);

    try {
      const result = await postAnalyze(extractedText, platform, audience, includeEmojis, currentLimit);
      setAnalysisResult(result);
      setExtractionState("RESULTS");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Analysis failed. Please try again.";
      setError(message);
      setExtractionState("PREVIEW");
    }
  }, [extractedText, platform, audience, includeEmojis, currentLimit]);

  const handleReset = useCallback(() => {
    setFiles([]);
    setExtractedText("");
    setAnalysisResult(null);
    setError(null);
    setProgressMessage(null);
    setExtractionState("IDLE");
  }, []);

  const analyzeButtonLabel = isAnalyzing
    ? "Analyzing…"
    : extractionState === "RESULTS"
      ? "Re-analyze"
      : "Analyze";

  const analyzeButtonAriaLabel = isAnalyzing
    ? "Analyzing post"
    : extractionState === "RESULTS"
      ? "Re-analyze post"
      : "Analyze post";

  return (
    <div className="flex flex-1 flex-col items-center bg-white px-4 py-12 transition-colors duration-200 dark:bg-slate-900 sm:py-16">
      <main className="flex w-full max-w-4xl flex-col gap-6">
        <header className="flex items-start justify-between gap-4">
          <div className="flex-1 text-center sm:text-left">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
              Content Analyzer
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold text-slate-900 dark:text-slate-100 sm:text-4xl">
              See your post the way your audience will
            </h1>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
              Upload a screenshot or PDF of a draft post and get a structured, platform-aware
              review — hook, structure, substance, and a ready-to-use rewrite.
            </p>
          </div>
          <div className="shrink-0">
            <ThemeToggle />
          </div>
        </header>

        <fieldset
          disabled={isBusy}
          className="flex flex-col gap-5 rounded-xl border-2 border-slate-900 bg-white p-5 dark:border-slate-100 dark:bg-slate-800"
        >
          <legend className="px-1 font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Control panel
          </legend>

          <div className="flex flex-col items-center gap-2">
            <p className="mb-1 w-full text-center text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Target platform
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {PLATFORM_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className="cursor-pointer rounded-full border-2 border-slate-900 bg-white px-4 py-1.5 text-sm font-semibold text-slate-700 transition-colors has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-600 has-[:checked]:text-white has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 focus-within:outline-none focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 dark:border-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:has-[:checked]:border-indigo-400 dark:has-[:checked]:bg-indigo-500 dark:has-[:checked]:text-white dark:focus-within:ring-offset-slate-800"
                >
                  <input
                    type="radio"
                    name="platform"
                    value={option.value}
                    checked={platform === option.value}
                    onChange={() => setPlatform(option.value)}
                    className="sr-only"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-center gap-2">
            <p className="mb-1 w-full text-center text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Target audience
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {AUDIENCE_OPTIONS.map((option) => (
                <label
                  key={option}
                  className="cursor-pointer rounded-full border-2 border-slate-900 bg-white px-4 py-1.5 text-sm font-semibold text-slate-700 transition-colors has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-600 has-[:checked]:text-white has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 focus-within:outline-none focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 dark:border-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:has-[:checked]:border-indigo-400 dark:has-[:checked]:bg-indigo-500 dark:has-[:checked]:text-white dark:focus-within:ring-offset-slate-800"
                >
                  <input
                    type="radio"
                    name="audience"
                    value={option}
                    checked={audience === option}
                    onChange={() => setAudience(option)}
                    className="sr-only"
                  />
                  {option}
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
            <label className="flex items-center gap-3 rounded-full text-sm font-semibold text-slate-700 focus-within:outline-none focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 dark:text-slate-300 dark:focus-within:ring-offset-slate-800">
              <input
                type="checkbox"
                role="switch"
                aria-checked={includeEmojis}
                aria-label="Toggle emoji allowance"
                checked={includeEmojis}
                onChange={(e) => setIncludeEmojis(e.target.checked)}
                disabled={isBusy}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 transition-colors ${
                  includeEmojis
                    ? "border-indigo-600 bg-indigo-600 dark:border-indigo-400 dark:bg-indigo-500"
                    : "border-slate-900 bg-white dark:border-slate-100 dark:bg-slate-800"
                } ${isBusy ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    includeEmojis
                      ? "translate-x-5 bg-white"
                      : "translate-x-0.5 bg-slate-900 dark:bg-slate-100"
                  }`}
                />
              </span>
              Allow Emojis in Rewrite
            </label>
          </div>
        </fieldset>

        <Uploader onFilesSelect={handleFilesSelect} disabled={isBusy} />

        {files.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Selected: {files.map((f) => f.name).join(", ")}</span>
            <button
              type="button"
              onClick={handleReset}
              disabled={isBusy}
              aria-label="Clear all uploaded files"
              className="shrink-0 rounded font-semibold text-indigo-600 underline underline-offset-2 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:text-indigo-400 dark:hover:text-indigo-300 dark:focus-visible:ring-offset-slate-900"
            >
              Clear files
            </button>
          </div>
        )}

        {isExtracting && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-lg border-2 border-slate-900 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700 dark:border-slate-100 dark:bg-slate-800 dark:text-slate-300"
          >
            <span className="text-indigo-600 dark:text-indigo-400">
              <Spinner />
            </span>
            <span>{progressMessage ?? "Extracting text…"}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border-2 border-rose-600 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 dark:border-rose-500 dark:bg-rose-950/30 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {hasText && (
          <div className="rounded-xl border-2 border-slate-900 bg-white p-5 dark:border-slate-100 dark:bg-slate-800">
            <div className="mb-2 flex items-center justify-between">
              <h2
                id="extracted-text-heading"
                className="font-display text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                Extracted text
              </h2>
              <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                {extractedText.trim().length.toLocaleString()} chars
              </span>
            </div>
            <textarea
              value={extractedText}
              onChange={(e) => setExtractedText(e.target.value)}
              disabled={isBusy}
              rows={6}
              maxLength={10000}
              aria-labelledby="extracted-text-heading"
              className="w-full rounded-md border-2 border-slate-900 bg-white p-4 text-sm leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-offset-slate-800"
            />
            <p
              className={`mt-1 text-right font-mono text-xs font-semibold ${
                extractedText.length > currentLimit
                  ? "text-red-500 dark:text-red-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {extractedText.length.toLocaleString()} / {currentLimit.toLocaleString()}
            </p>
            {extractedText.length > currentLimit && (
              <p role="alert" className="mt-1 text-right text-sm text-red-500 dark:text-red-400">
                ⚠️ Exceeds platform limit. The text will be condensed to fit.
              </p>
            )}
          </div>
        )}

        {hasText && (
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={isBusy || !hasText}
            aria-label={analyzeButtonAriaLabel}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border-2 border-slate-900 bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-400 dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:focus-visible:ring-offset-slate-900"
          >
            {isAnalyzing && <Spinner />}
            {analyzeButtonLabel}
          </button>
        )}

        {analysisResult && extractionState === "RESULTS" && (
          <AnalysisResults
            result={analysisResult}
            originalLength={analyzedTextLength}
            currentLimit={analyzedLimit}
          />
        )}
      </main>
    </div>
  );
}
