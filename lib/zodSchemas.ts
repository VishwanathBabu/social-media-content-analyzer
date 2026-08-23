/**
 * Zod schemas used to validate:
 *  1. Incoming API requests from the client (`AnalysisRequestSchema`).
 *  2. Structured output returned by the Gemini model (`GeminiOutputSchema`),
 *     before it is trusted and combined with the locally-computed overall
 *     score.
 *
 * Built against zod@4.4.3 — chained validators (`.int()`, `.min()`, `.max()`,
 * `.optional()`) and `z.enum` / `z.object` / `z.array` all use the standard
 * zod v4 API surface, so no v3-only or v4-specific-only helpers are relied on.
 */
import { z } from "zod";

/** The five audience personas selectable in the UI's "Target audience" control. */
export const AUDIENCE_PERSONAS = [
  "Recruiters",
  "Developers",
  "Founders",
  "Students",
  "General Audience",
] as const;

/** Platforms selectable in the UI's "Target platform" control. */
const PLATFORMS = ["linkedin", "twitter", "instagram", "threads", "general"] as const;

/** Validates the body of an incoming /api/analyze request. */
export const AnalysisRequestSchema = z.object({
  text: z.string().min(1),
  platform: z.enum(PLATFORMS),
  audiencePersona: z.enum(AUDIENCE_PERSONAS).optional().default("General Audience"),
  // The platform-specific character limit computed client-side (see
  // PLATFORM_CHAR_LIMITS in app/page.tsx), threaded through so the AI
  // prompt can enforce the exact same limit the user sees in the UI.
  // Falls back to the "general" platform's limit if omitted/invalid.
  currentLimit: z.number().int().min(1).max(20000).optional().default(7000),
  includeEmojis: z.boolean().optional().default(true),
});

/** Per-dimension metric scores (0-100 integers) shared by both score sides below. */
const MetricsSchema = z.object({
  hookStrength: z.number().int().min(0).max(100),
  structure: z.number().int().min(0).max(100),
  substance: z.number().int().min(0).max(100),
  callToAction: z.number().int().min(0).max(100),
  platformFit: z.number().int().min(0).max(100),
});

/**
 * Validates the raw structured output produced by the Gemini model.
 * Mirrors `AnalysisResponse` from types/index.ts, EXCLUDING
 * `computedOverallScore` on both `originalScore` and `optimizedScore` —
 * those are never trusted from the model and are instead derived
 * deterministically via `calculateOverallScore` in lib/scoring.ts.
 */
export const GeminiOutputSchema = z.object({
  isValidPost: z.boolean(),
  rejectionReason: z.string().optional(),
  platformUsed: z.enum(PLATFORMS),
  originalScore: z.object({
    metrics: MetricsSchema,
  }),
  optimizedScore: z.object({
    metrics: MetricsSchema,
  }),
  strengths: z.array(z.string()).min(1),
  weaknesses: z.array(z.string()).min(1),
  actionableSuggestions: z.array(z.string()).min(1),
  optimizedRewrite: z.string(),
});

export type AnalysisRequestInput = z.infer<typeof AnalysisRequestSchema>;
export type GeminiOutput = z.infer<typeof GeminiOutputSchema>;
