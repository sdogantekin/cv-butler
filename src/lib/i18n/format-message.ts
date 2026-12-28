// Resolves "{key}"-style placeholders in a dictionary string, e.g.
// formatMessage(dict.common.actionsRemainingToday, { count: 3 }).
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

// For strings that depend on a count. en, de and tr only tell "1" apart from the rest.
export function formatCount(
  forms: { one: string; other: string },
  count: number,
  values: Record<string, string | number> = {},
): string {
  return formatMessage(count === 1 ? forms.one : forms.other, { ...values, count });
}
