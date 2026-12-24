import { Annotation } from "@langchain/langgraph";
import type { LayoutReport } from "@/lib/layout/schema";
import type { ParsedResume } from "@/lib/schemas/resume";
import type { AtsScoreResult, JdMatchResult, Recommendation } from "@/lib/schemas/analysis";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";

// Shared state for the v1 pipeline: Extract -> Score -> Match -> Recommend.
// Routing between nodes (see graph.ts) is driven by which of these fields are
// already populated when the graph is invoked.
// Nullable fields use an explicit `null` default (rather than the bare
// `Annotation<T>` shorthand) so every key is always present in state/output,
// instead of relying on LangGraph's empty-channel omission behavior.
function overwritable<T>() {
  return Annotation<T>({
    reducer: (_current: T, update: T) => update,
    default: () => null as T,
  });
}

export const GraphState = Annotation.Root({
  locale: Annotation<Locale>({
    reducer: (_current: Locale, update: Locale) => update,
    default: () => DEFAULT_LOCALE,
  }),
  resumeText: overwritable<string | null>(),
  // ATS review only; null when the layout analyzer couldn't inspect the file.
  layoutReport: overwritable<LayoutReport | null>(),
  jobDescriptionText: overwritable<string | null>(),
  companyName: overwritable<string | null>(),
  parsedResume: overwritable<ParsedResume | null>(),
  atsScore: overwritable<AtsScoreResult | null>(),
  jdMatch: overwritable<JdMatchResult | null>(),
  recommendations: Annotation<Recommendation[]>({
    reducer: (existing, update) => existing.concat(update),
    default: () => [],
  }),
  atsSummary: overwritable<string | null>(),
  errors: Annotation<string[]>({
    reducer: (existing, update) => existing.concat(update),
    default: () => [],
  }),
});

export type GraphStateType = typeof GraphState.State;
