import type { AnalysisMetrics } from "@/types";

/**
 * Weighted breakdown for the overall content score:
 *  - hookStrength:   25%
 *  - structure:      20%
 *  - substance:      25%
 *  - callToAction:   15%
 *  - platformFit:    15%
 *
 * The result is rounded to the nearest integer. This is computed locally
 * (rather than trusted from the LLM) so the final score is always
 * deterministic and reproducible from the underlying metrics.
 */
export function calculateOverallScore(metrics: AnalysisMetrics): number {
  return Math.round(
    metrics.hookStrength * 0.25 +
      metrics.structure * 0.2 +
      metrics.substance * 0.25 +
      metrics.callToAction * 0.15 +
      metrics.platformFit * 0.15,
  );
}
