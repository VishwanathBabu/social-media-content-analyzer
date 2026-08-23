"use client";

import { useRef, useState } from "react";

import type { AnalysisMetrics, AnalysisResponse, ScoreBreakdown } from "@/types";

interface AnalysisResultsProps {
  result: AnalysisResponse;
  /** Character count of the extracted text as it was submitted for analysis. */
  originalLength: number;
  /** The platform character limit that was in effect when this analysis ran. */
  currentLimit: number;
}

interface MetricRow {
  key: keyof AnalysisMetrics;
  label: string;
}

const METRIC_ROWS: MetricRow[] = [
  { key: "hookStrength", label: "Hook" },
  { key: "structure", label: "Structure" },
  { key: "substance", label: "Substance" },
  { key: "callToAction", label: "Call to Action" },
  { key: "platformFit", label: "Platform Fit" },
];

const PLATFORM_LABELS: Record<AnalysisResponse["platformUsed"], string> = {
  linkedin: "LinkedIn",
  twitter: "Twitter / X",
  instagram: "Instagram",
  threads: "Threads",
  general: "General",
};

type ScoreBand = "good" | "mid" | "low";

function getScoreBand(score: number): ScoreBand {
  if (score >= 75) return "good";
  if (score >= 50) return "mid";
  return "low";
}

const SCORE_BAND_STYLES: Record<
  ScoreBand,
  { ring: string; text: string; badge: string; bar: string; word: string }
> = {
  good: {
    ring: "stroke-emerald-600 dark:stroke-emerald-400",
    text: "text-emerald-700 dark:text-emerald-400",
    badge:
      "border-2 border-emerald-600 bg-emerald-100 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-500/10 dark:text-emerald-300",
    bar: "bg-emerald-600 dark:bg-emerald-400",
    word: "Strong",
  },
  mid: {
    ring: "stroke-amber-600 dark:stroke-amber-400",
    text: "text-amber-700 dark:text-amber-400",
    badge:
      "border-2 border-amber-600 bg-amber-100 text-amber-800 dark:border-amber-400 dark:bg-amber-500/10 dark:text-amber-300",
    bar: "bg-amber-600 dark:bg-amber-400",
    word: "Needs work",
  },
  low: {
    ring: "stroke-rose-600 dark:stroke-rose-400",
    text: "text-rose-700 dark:text-rose-400",
    badge:
      "border-2 border-rose-600 bg-rose-100 text-rose-800 dark:border-rose-400 dark:bg-rose-500/10 dark:text-rose-300",
    bar: "bg-rose-600 dark:bg-rose-400",
    word: "Weak",
  },
};

/** A circular gauge for a single overall score, built with plain SVG (no chart library). */
function ScoreGauge({ score, label }: { score: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, score));
  const band = getScoreBand(clamped);
  const styles = SCORE_BAND_STYLES[band];

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative h-32 w-32">
        <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90">
          <circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            strokeWidth="9"
            className="stroke-slate-200 dark:stroke-slate-700"
          />
          <circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className={`${styles.ring} transition-[stroke-dashoffset] duration-500 ease-out`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`font-display text-3xl font-bold ${styles.text}`}>{clamped}</span>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">/ 100</span>
        </div>
      </div>
      <span className={`rounded-full px-3 py-1 text-xs font-bold ${styles.badge}`}>
        {styles.word}
      </span>
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </span>
    </div>
  );
}

/** Side-by-side original vs. optimized overall-score gauges with a delta badge. */
function BeforeAfterScores({
  original,
  optimized,
}: {
  original: ScoreBreakdown;
  optimized: ScoreBreakdown;
}) {
  const delta = optimized.computedOverallScore - original.computedOverallScore;
  const deltaLabel = delta > 0 ? `+${delta} pts` : delta < 0 ? `${delta} pts` : "±0 pts";
  const deltaStyles =
    delta > 0
      ? "border-emerald-600 bg-emerald-100 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-500/10 dark:text-emerald-300"
      : delta < 0
        ? "border-rose-600 bg-rose-100 text-rose-800 dark:border-rose-400 dark:bg-rose-500/10 dark:text-rose-300"
        : "border-slate-900 bg-slate-100 text-slate-700 dark:border-slate-100 dark:bg-slate-700 dark:text-slate-300";

  return (
    <div className="rounded-xl border-2 border-slate-900 bg-white p-6 dark:border-slate-100 dark:bg-slate-800">
      <div className="mb-4 flex flex-wrap items-center justify-center gap-3 text-center">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Before vs. after
        </p>
        <span
          className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ${deltaStyles}`}
        >
          {deltaLabel}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-slate-300 p-4 dark:border-slate-600">
          <ScoreGauge score={original.computedOverallScore} label="Original draft" />
        </div>
        <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-slate-300 p-4 dark:border-slate-600">
          <ScoreGauge score={optimized.computedOverallScore} label="Optimized rewrite" />
        </div>
      </div>
    </div>
  );
}

/** One metric row showing "before → after" values plus a stacked before/after bar pair. */
function ComparisonMetricRow({
  label,
  before,
  after,
}: {
  label: string;
  before: number;
  after: number;
}) {
  const beforeClamped = Math.max(0, Math.min(100, before));
  const afterClamped = Math.max(0, Math.min(100, after));
  const afterBand = getScoreBand(afterClamped);
  const afterStyles = SCORE_BAND_STYLES[afterBand];

  const delta = afterClamped - beforeClamped;
  const deltaText = delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : "±0";
  const deltaColor =
    delta > 0
      ? "text-emerald-600 dark:text-emerald-400"
      : delta < 0
        ? "text-rose-600 dark:text-rose-400"
        : "text-slate-500 dark:text-slate-400";

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
        <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
          {beforeClamped} <span aria-hidden="true">→</span> {afterClamped}{" "}
          <span className={deltaColor}>({deltaText})</span>
        </span>
      </div>
      <div className="space-y-1">
        <div className="h-2 w-full overflow-hidden rounded-full border border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-700">
          <div
            className="h-full rounded-full bg-slate-400 transition-[width] duration-500 ease-out dark:bg-slate-500"
            style={{ width: `${beforeClamped}%` }}
          />
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full border border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-700">
          <div
            className={`h-full rounded-full ${afterStyles.bar} transition-[width] duration-500 ease-out`}
            style={{ width: `${afterClamped}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4 shrink-0">
      <path
        d="M4 10.5l3.5 3.5L16 5.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function FlagIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4 shrink-0">
      <path
        d="M5 3v14M5 4h9l-2 3 2 3H5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BulbIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4 shrink-0">
      <path
        d="M10 2.5a5 5 0 00-2.8 9.13c.42.3.63.79.62 1.29v.33h4.36v-.33c0-.5.2-.99.62-1.3A5 5 0 0010 2.5z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M8 16h4M8.6 17.5h2.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-3.5 w-3.5 shrink-0">
      <rect x="7" y="7" width="10" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M13 7V4.5A1.5 1.5 0 0011.5 3h-7A1.5 1.5 0 003 4.5v7A1.5 1.5 0 004.5 13H7"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Copies `text` to the clipboard, showing "Copied! ✓" for 2 seconds before reverting. */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can fail (permissions, insecure context, etc.) —
      // fail silently rather than surfacing a disruptive error for a
      // non-critical convenience action.
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Copied to clipboard" : "Copy optimized rewrite to clipboard"}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border-2 border-slate-900 bg-white px-3 py-1 text-xs font-bold text-slate-900 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:border-amber-400 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-slate-800 dark:focus-visible:ring-offset-slate-900"
    >
      {copied ? (
        <>
          <CheckIcon /> Copied! ✓
        </>
      ) : (
        <>
          <CopyIcon /> Copy
        </>
      )}
    </button>
  );
}

function ListSection({
  title,
  items,
  icon,
  tone,
}: {
  title: string;
  items: string[];
  icon: React.ReactNode;
  tone: "good" | "low" | "accent";
}) {
  const toneText =
    tone === "good"
      ? "text-emerald-600 dark:text-emerald-400"
      : tone === "low"
        ? "text-rose-600 dark:text-rose-400"
        : "text-indigo-600 dark:text-indigo-400";

  return (
    <div>
      <h3 className="mb-3 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
        {title}
      </h3>
      <ul className="space-y-2.5">
        {items.map((item, index) => (
          <li
            key={index}
            className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
          >
            <span className={`mt-0.5 ${toneText}`}>{icon}</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AnalysisResults({
  result,
  originalLength,
  currentLimit,
}: AnalysisResultsProps) {
  if (!result.isValidPost) {
    return (
      <section className="rounded-xl border-4 border-rose-600 bg-rose-50 p-6 dark:border-rose-500 dark:bg-rose-950/30">
        <h2 className="font-display text-xl font-bold text-rose-800 dark:text-rose-300">
          This doesn&apos;t look like a postable draft
        </h2>
        <p className="mt-2 text-sm text-rose-900 dark:text-rose-200">
          {result.rejectionReason ??
            "The extracted text couldn't be evaluated as a social media post."}
        </p>
        <p className="mt-4 text-xs text-rose-700 dark:text-rose-400">
          Double-check the extracted text preview above, then try again — or upload a
          different file.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-8">
      <div className="text-center">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {PLATFORM_LABELS[result.platformUsed]}
        </p>
      </div>

      <BeforeAfterScores original={result.originalScore} optimized={result.optimizedScore} />

      <div className="rounded-xl border-2 border-slate-900 bg-white p-6 dark:border-slate-100 dark:bg-slate-800">
        <h3 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
          Metrics: original → optimized
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {METRIC_ROWS.map((row) => (
            <ComparisonMetricRow
              key={row.key}
              label={row.label}
              before={result.originalScore.metrics[row.key]}
              after={result.optimizedScore.metrics[row.key]}
            />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border-2 border-slate-900 bg-white p-6 dark:border-slate-100 dark:bg-slate-800">
          <ListSection
            title="Strengths"
            items={result.strengths}
            icon={<CheckIcon />}
            tone="good"
          />
        </div>
        <div className="rounded-xl border-2 border-slate-900 bg-white p-6 dark:border-slate-100 dark:bg-slate-800">
          <ListSection
            title="Weaknesses"
            items={result.weaknesses}
            icon={<FlagIcon />}
            tone="low"
          />
        </div>
      </div>

      <div className="rounded-xl border-2 border-slate-900 bg-white p-6 dark:border-slate-100 dark:bg-slate-800">
        <ListSection
          title="Suggestions"
          items={result.actionableSuggestions}
          icon={<BulbIcon />}
          tone="accent"
        />
      </div>

      <div className="rounded-xl border-4 border-slate-900 bg-amber-100 p-6 dark:border-amber-400 dark:bg-slate-900">
        <div className="mb-1 flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-amber-300">
            Optimized rewrite
          </h3>
          <CopyButton text={result.optimizedRewrite} />
        </div>
        <p className="mb-3 font-mono text-xs font-semibold text-slate-600 dark:text-amber-200/80">
          Length: {originalLength.toLocaleString()} chars{" "}
          <span aria-hidden="true">➔</span>{" "}
          <span
            className={
              result.optimizedRewrite.length <= currentLimit
                ? "font-bold text-emerald-700 dark:text-emerald-400"
                : ""
            }
          >
            {result.optimizedRewrite.length.toLocaleString()} chars
          </span>
        </p>
        <div className="rounded-lg border-2 border-slate-900/10 bg-amber-200/60 p-4 dark:border-amber-400/30 dark:bg-amber-500/10">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-amber-100">
            {result.optimizedRewrite.split(/\\n|\n/).map((line, i) => (
              <span key={i}>
                {line}
                <br />
              </span>
            ))}
          </p>
        </div>
      </div>
    </section>
  );
}
