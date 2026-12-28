import { Badge } from "@/components/ui/badge";
import { SEVERITY_LEVELS, type Gap } from "@/lib/schemas/analysis";
import type { Dictionary } from "@/lib/i18n/get-dictionary";

// Critical first; items of the same severity keep their order.
export function sortBySeverity<T extends Pick<Gap, "severity">>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => SEVERITY_LEVELS.indexOf(a.severity) - SEVERITY_LEVELS.indexOf(b.severity),
  );
}

export function SeverityBadge({
  severity,
  dict,
}: {
  severity: Gap["severity"];
  dict: Dictionary["severity"];
}) {
  const variant = severity === "critical" ? "destructive" : severity === "moderate" ? "warning" : "outline";
  // One width for every level and language, so the text next to the badges lines up.
  return (
    <Badge variant={variant} className="w-20">
      {dict[severity]}
    </Badge>
  );
}
