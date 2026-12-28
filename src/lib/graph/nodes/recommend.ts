import { z } from "zod";
import { llmCallOptions } from "@/lib/llm/deadline";
import { getChatModel } from "@/lib/llm/provider";
import { RecommendationSchema } from "@/lib/schemas/analysis";
import type { GraphStateType } from "../state";
import { buildOutputLanguageInstruction } from "./output-language";

const RecommendationsOutputSchema = z.object({
  recommendations: z.array(RecommendationSchema),
});

const RecommendationsWithSummarySchema = RecommendationsOutputSchema.extend({
  summary: z.string(),
});

// Recommendation Node (v1). Analyzes ATS-score and/or JD-match output to
// produce actionable, human-readable improvement suggestions.
export async function recommendNode(state: GraphStateType): Promise<Partial<GraphStateType>> {
  if (!state.atsScore && !state.jdMatch) {
    return { errors: ["recommend: at least one of atsScore or jdMatch is required"] };
  }
  try {
    // The ATS summary is only written for a pure ATS review (no job match),
    // in the same call so it stays consistent with the recommendations.
    const withSummary = Boolean(state.atsScore) && !state.jdMatch;
    const model = getChatModel().withStructuredOutput(
      withSummary ? RecommendationsWithSummarySchema : RecommendationsOutputSchema,
    );
    const output = await model.invoke(
      `Based on the following ATS score and/or job-match analysis, generate specific, actionable improvement recommendations.

Each recommendation must reference concrete details from the analysis below (specific category names, specific gaps, specific findings) rather than generic career advice that could apply to any resume. Avoid vague filler phrasing (e.g. "make your resume stand out", "highlight your strengths") — state exactly what to change and why, tied to the actual scores/gaps given.

If the job match analysis includes any hardConstraints entry with met: false, that must be your FIRST recommendation, with severity "critical" — an unmet language or location requirement can be a hard blocker regardless of how good the skills/experience fit is, so it should not be buried among generic suggestions.

Each recommendation also needs a "severity":
- **critical**: addresses a blocking issue — an unmet hard constraint, or a critical gap in the analysis below.
- **moderate**: a real, worthwhile improvement that isn't blocking on its own.
- **minor**: small polish — worth doing, low impact on overall fit.
Ground severity in what the analysis below actually shows, never from assumption.
${
  withSummary
    ? `
Also write a "summary": 2-3 plain sentences giving the overall picture of this resume's ATS readiness, naming the weakest category and the single most important thing to fix first. Use only categories, scores and recommendations that appear in this prompt or in your own recommendations; never invent a fact, number or finding. Do not restate the overall score number (it is shown separately) and avoid filler praise.
`
    : ""
}
ATS score:
${JSON.stringify(state.atsScore)}

Job match:
${JSON.stringify(state.jdMatch)}

${buildOutputLanguageInstruction(state.locale)}`,
      llmCallOptions(),
    );
    const { recommendations } = output;
    const rawSummary = (output as { summary?: unknown }).summary;
    const summary = typeof rawSummary === "string" ? rawSummary.trim() : "";
    return summary ? { recommendations, atsSummary: summary } : { recommendations };
  } catch (err) {
    return { errors: [`recommend: ${err instanceof Error ? err.message : String(err)}`] };
  }
}
