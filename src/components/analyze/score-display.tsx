import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { AtsScoreResult, Recommendation } from "@/lib/schemas/analysis";
import type { Dictionary } from "@/lib/i18n/get-dictionary";
import { formatMessage } from "@/lib/i18n/format-message";
import { getAtsVerdict } from "@/lib/scoring/verdict";
import { getScoreTone } from "./score-tone";
import { SeverityBadge, sortBySeverity } from "./severity-badge";

export function ScoreSummary({
  atsScore,
  dict,
}: {
  atsScore: AtsScoreResult;
  dict: Dictionary["dashboard"]["atsReview"];
}) {
  return (
    <div>
      <h2 className="mb-1.5 text-2xl font-extrabold">{dict.resultTitle}</h2>
      <p className="mb-6 text-sm text-muted-foreground">{dict.resultSubtitle}</p>

      <div className="rounded-xl border p-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-lg font-bold">
            {formatMessage(dict.scoreLabel, { score: atsScore.overallScore })}
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${getScoreTone(atsScore.overallScore).pill}`}
          >
            {dict.verdicts[getAtsVerdict(atsScore.overallScore)]}
          </span>
        </div>
        <Progress
          value={atsScore.overallScore}
          className="mt-4"
          indicatorClassName={getScoreTone(atsScore.overallScore).bar}
        />
        {atsScore.scoreCap && (
          <p className="mt-4 text-sm font-medium">
            {formatMessage(dict.scoreCapped, {
              limit: atsScore.scoreCap.limit,
              reasons: atsScore.scoreCap.reasons
                .map((id) => dict.capReasons[id as keyof typeof dict.capReasons] ?? id)
                .join(", "),
            })}
          </p>
        )}
        {atsScore.formattingChecked === false && (
          <p className="mt-4 text-sm text-muted-foreground">{dict.formattingNotChecked}</p>
        )}
        {atsScore.summary && (
          <div className="mt-5 border-t pt-4">
            <h3 className="mb-1.5 text-sm font-bold">{dict.summaryTitle}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{atsScore.summary}</p>
          </div>
        )}
      </div>

    </div>
  );
}

export function ScoreDetails({
  atsScore,
  recommendations,
  dict,
  severity,
}: {
  atsScore: AtsScoreResult;
  recommendations: Recommendation[];
  dict: Dictionary["dashboard"]["atsReview"];
  severity: Dictionary["severity"];
}) {
  return (
    <div>
      <h3 className="mb-4 text-base font-bold">{dict.categoryBreakdown}</h3>
      <div className="flex flex-col gap-4">
        {atsScore.categories.map((category) => (
          <Card key={category.name}>
            <CardContent>
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">
                  {dict.categoryNames[category.name as keyof typeof dict.categoryNames] ?? category.name}
                </span>
                <span className="text-xs font-semibold text-muted-foreground">
                  {category.score}/100
                </span>
              </div>
              <Progress
                value={category.score}
                className="h-1.5"
                indicatorClassName={getScoreTone(category.score).bar}
              />
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                {category.feedback}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {recommendations.length > 0 && (
        <>
          <h3 className="mt-8 mb-4 text-base font-bold">{dict.recommendations}</h3>
          <div className="flex flex-col gap-3">
            {sortBySeverity(recommendations).map((rec, i) => (
              <div key={i} className="flex items-start gap-3 rounded-lg border p-4">
                <SeverityBadge severity={rec.severity} dict={severity} />
                <p className="text-sm leading-relaxed">
                  <span className="font-semibold">{rec.category}</span>{" "}
                  <span className="text-muted-foreground">— {rec.message}</span>
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
