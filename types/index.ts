/**
 * Shared type definitions for the Social Media Content Analyzer.
 *
 * These types describe the request/response shapes used across the
 * upload -> extraction -> analysis pipeline, and are consumed by both
 * client components and server (API route) code.
 */

/** The social media platform the post content should be optimized/analyzed for. */
export type Platform = "linkedin" | "twitter" | "instagram" | "threads" | "general";

/** The reader persona the post should be evaluated and rewritten for. */
export type AudiencePersona =
  | "Recruiters"
  | "Developers"
  | "Founders"
  | "Students"
  | "General Audience";

/**
 * Individual scoring dimensions used to evaluate a piece of content.
 * Every value is an integer in the inclusive range [0, 100].
 */
export interface AnalysisMetrics {
  hookStrength: number;
  structure: number;
  substance: number;
  callToAction: number;
  platformFit: number;
}

/**
 * A single score "side" (original draft or optimized rewrite):
 * per-dimension metrics plus the derived overall score.
 * `computedOverallScore` is derived locally (see lib/scoring.ts) from
 * `metrics` rather than trusted directly from the model output.
 */
export interface ScoreBreakdown {
  metrics: AnalysisMetrics;
  computedOverallScore: number;
}

/**
 * The full analysis result returned to the client after a post has been
 * evaluated, comparing the raw draft (`originalScore`) against the AI's
 * rewrite (`optimizedScore`) so the UI can render a before/after view.
 */
export interface AnalysisResponse {
  isValidPost: boolean;
  rejectionReason?: string;
  platformUsed: Platform;
  originalScore: ScoreBreakdown;
  optimizedScore: ScoreBreakdown;
  strengths: string[];
  weaknesses: string[];
  actionableSuggestions: string[];
  optimizedRewrite: string;
}

/**
 * Client-side state machine describing where the user currently is in the
 * upload -> extract -> preview -> analyze -> results flow.
 */
export type ExtractionState =
  | "IDLE"
  | "EXTRACTING"
  | "PREVIEW"
  | "ANALYZING"
  | "RESULTS";
