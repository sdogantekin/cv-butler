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
  if (severity === "critical") return <Badge variant="destructive">{dict.critical}</Badge>;
  if (severity === "moderate") return <Badge variant="warning">{dict.moderate}</Badge>;
  return <Badge variant="outline">{dict.minor}</Badge>;
}
