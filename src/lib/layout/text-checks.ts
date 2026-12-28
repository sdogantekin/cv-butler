// Checks that only need text, shared by the PDF and DOCX inspectors.
import type { LayoutFinding, LayoutLocation } from "./schema";

export type TextLine = { text: string; location?: LayoutLocation };

export function finding(
  id: LayoutFinding["id"],
  status: LayoutFinding["status"],
  evidence: string,
  locations: LayoutLocation[] = [],
): LayoutFinding {
  const page = locations[0]?.page;
  return {
    id,
    status,
    evidence,
    ...(page !== undefined && { page }),
    ...(locations.length > 0 && { locations }),
  };
}

// --- glyphs -----------------------------------------------------------------

const BULLETS = new Set([..."•▪●◦‣‧■□◆◇➢➤►▸▶✓✔✦❖\uF0B7\uF0A7\uF0D8\uF0FC\uF076"]);
const ICON = /[\uE000-\uF8FF]|(?![©®™])\p{Extended_Pictographic}/gu;
const GARBLED = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/g;
// Zero-width characters inside a Latin word: it looks normal on screen but no
// longer matches a keyword search. Elsewhere they can be legitimate.
const SPLIT_WORD = /(?<=\p{Script=Latin})[\u200B-\u200D\u2060\uFEFF]+(?=\p{Script=Latin})/gu;

export function checkGlyphs(lines: TextLine[]): LayoutFinding[] {
  // A glyph that starts several lines is a bullet, not a contact icon.
  const starts = new Map<string, number>();
  for (const { text } of lines) {
    const first = [...text.trimStart()][0];
    if (first) starts.set(first, (starts.get(first) ?? 0) + 1);
  }

  let icons = 0;
  let garbled = 0;
  const iconAt: LayoutLocation[] = [];
  const garbledAt: LayoutLocation[] = [];
  let splitWords = 0;
  const splitAt: LayoutLocation[] = [];
  for (const { text, location } of lines) {
    const trimmed = text.trimStart();
    const first = [...trimmed][0] ?? "";
    const isBullet = BULLETS.has(first) || (starts.get(first) ?? 0) >= 2;
    const body = isBullet ? trimmed.slice(first.length) : trimmed;

    const lineIcons = [...body.matchAll(ICON)].filter((m) => !BULLETS.has(m[0])).length;
    const lineGarbled = [...text.matchAll(GARBLED)].length;
    icons += lineIcons;
    garbled += lineGarbled;
    if (lineIcons && location) iconAt.push(location);
    if (lineGarbled && location) garbledAt.push(location);
    // Counted per word, however many hidden characters one holds.
    const lineSplit = text.split(/\s+/).filter((word) => word.search(SPLIT_WORD) >= 0).length;
    splitWords += lineSplit;
    if (lineSplit && location) splitAt.push(location);
  }

  return [
    icons
      ? finding("icon_glyphs", "warn", `${icons} icon or symbol glyph(s).`, iconAt)
      : finding("icon_glyphs", "pass", "No icon glyphs."),
    garbled || splitWords
      ? // A stray one can be a single odd ligature; several mean real damage.
        finding(
          "garbled_characters",
          garbled >= 3 || splitWords >= 3 ? "fail" : "warn",
          [
            garbled && `${garbled} unreadable character(s).`,
            splitWords && `${splitWords} word(s) split by invisible characters.`,
          ]
            .filter(Boolean)
            .join(" "),
          [...garbledAt, ...splitAt],
        )
      : finding("garbled_characters", "pass", "No unreadable characters."),
  ];
}

// --- section headings ---------------------------------------------------------

const HEADINGS = {
  experience: [
    "experience", "work experience", "professional experience", "employment", "employment history",
    "work history", "career history",
    "berufserfahrung", "berufliche erfahrung", "praxiserfahrung", "erfahrung", "beruflicher werdegang",
    "werdegang",
    "deneyim", "deneyimler", "iş deneyimi", "iş deneyimleri", "iş tecrübesi", "tecrübe",
    "profesyonel deneyim",
  ],
  education: [
    "education", "education and training", "academic background", "academic history",
    "ausbildung", "bildung", "studium", "bildungsweg", "akademische ausbildung", "ausbildung und studium",
    "eğitim", "eğitim bilgileri", "öğrenim", "öğrenim durumu",
  ],
  skills: [
    "skills", "technical skills", "core skills", "key skills", "core competencies", "competencies",
    "technologies", "top skills", "capabilities", "core capabilities",
    "kenntnisse", "fähigkeiten", "kompetenzen", "it-kenntnisse", "technische kenntnisse", "fachkenntnisse",
    "beceriler", "yetenekler", "teknik beceriler", "yetkinlikler",
  ],
} as const;

const STOPWORDS = new Set([
  "the", "and", "of", "with", "for", "in",
  "und", "der", "die", "mit", "für", "von",
  "ve", "ile", "için", "bir", "olarak",
]);

export const LETTER_SPACED = /^\s*(?:\p{L}\s+){4,}\p{L}\s*:?\s*$/u;

// Both casings, because Turkish I/İ and English I/i lowercase differently.
function lowerForms(value: string): string[] {
  const text = value.normalize("NFC");
  return [text.toLocaleLowerCase("en"), text.toLocaleLowerCase("tr")];
}

export function headingKey(line: string): keyof typeof HEADINGS | null {
  const spaced = LETTER_SPACED.test(line);
  for (const form of lowerForms(line)) {
    const head = form.split(":")[0].split(/\s*(?:&|\/|\band\b|\bund\b|\bve\b)\s*/)[0].trim();
    const whole = form.replace(/:\s*$/, "").trim();
    for (const [key, names] of Object.entries(HEADINGS)) {
      const match = (names as readonly string[]).some((name) =>
        spaced
          ? whole.replace(/\s+/g, "") === name.replace(/\s+/g, "")
          : whole === name || head === name,
      );
      if (match) return key as keyof typeof HEADINGS;
    }
  }
  return null;
}

// Headings hung in the left margin belong to the text beside them.
const MARGIN_HEADINGS = new Set([
  "summary", "profile", "languages", "projects", "certifications", "certificates", "interests", "contact",
  "profil", "sprachen", "projekte", "zertifikate", "interessen", "kontakt",
  "özet", "profil", "diller", "projeler", "sertifikalar", "ilgi alanları", "iletişim",
]);

export function isSectionHeading(line: string): boolean {
  return headingKey(line) !== null || lowerForms(line).some((f) => MARGIN_HEADINGS.has(f.replace(/:\s*$/, "").trim()));
}

// `extraLines` are candidate headings that extractedText may have merged with
// another column, so a merged heading isn't reported as missing.
export function checkHeadings(lines: TextLine[], extraLines: string[] = []): LayoutFinding[] {
  const found = new Set<string>();
  for (const text of [...lines.map((l) => l.text), ...extraLines]) {
    const key = headingKey(text);
    if (key) found.add(key);
  }
  const spacedAt = lines.flatMap((l) => (LETTER_SPACED.test(l.text) && l.location ? [l.location] : []));

  const words = lines.flatMap((l) => lowerForms(l.text)[0].split(/[^\p{L}]+/u));
  const knownLanguage = found.size > 0 || words.filter((w) => STOPWORDS.has(w)).length >= 5;
  const missing = Object.keys(HEADINGS).filter((key) => !found.has(key));

  const headings = !missing.length
    ? finding("section_headings", "pass", "Experience, education and skills headings found.")
    : knownLanguage
      ? {
          ...finding("section_headings", "warn", `No standard heading for: ${missing.join(", ")}.`),
          missing: missing as (keyof typeof HEADINGS)[],
        }
      : finding("section_headings", "unknown", "Language not recognised as English, German or Turkish.");

  const spaced = spacedAt.length
    ? finding("letter_spaced_headings", "warn", `${spacedAt.length} letter-spaced line(s).`, spacedAt)
    : finding("letter_spaced_headings", "pass", "No letter-spaced headings.");

  return [headings, spaced];
}

// --- dates --------------------------------------------------------------------

// Full and abbreviated names are one style: parsers read "Mar" and "March"
// alike, and "May" is both.
export const MONTH =
  "(?:january|february|march|april|may|june|july|august|september|october|november|december" +
  "|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec" +
  "|januar|jänner|februar|märz|mär|mai|juni|juli|oktober|okt|dezember|dez" +
  "|ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık" +
  "|oca|şub|nis|haz|tem|ağu|eyl|eki|kas|ara)";

const STYLES: [string, string][] = [
  ["month name and year", `${MONTH}\\.?\\s+(?:19|20)\\d{2}`],
  ["DD.MM.YYYY", "\\d{1,2}\\.\\d{1,2}\\.(?:19|20)\\d{2}"],
  ["MM/YYYY", "(?:0?[1-9]|1[0-2])/(?:19|20)\\d{2}"],
  ["MM.YYYY", "(?:0?[1-9]|1[0-2])\\.(?:19|20)\\d{2}"],
  ["MM-YYYY", "(?:0?[1-9]|1[0-2])-(?:19|20)\\d{2}"],
  ["YYYY-MM", "(?:19|20)\\d{2}-(?:0[1-9]|1[0-2])"],
  ["year only", "(?:19|20)\\d{2}"],
];

const DATE = `(?:${STYLES.map(([, p]) => p).join("|")})`;
const NOW = "(?:present|current|today|now|heute|aktuell|günümüz|halen|devam(?: ediyor)?)";
// Only dates inside a range count, so birth dates and certificate years don't.
const RANGE = new RegExp(
  `(?<![\\p{L}\\d])(${DATE})\\s*(?:-|–|—|\\bto\\b|\\bbis\\b|\\buntil\\b)\\s*(${DATE}|${NOW})(?![\\p{L}\\d])`,
  "giu",
);

export const DATE_LIKE = new RegExp(
  `^\\s*(?:(?:seit|since)\\s+)?${DATE}(?:\\s*(?:-|–|—|to|bis)\\s*(?:${DATE}|${NOW})?)?\\s*$`,
  "iu",
);

function styleOf(date: string): string | null {
  return STYLES.find(([, p]) => new RegExp(`^(?:${p})$`, "iu").test(date))?.[0] ?? null;
}

export function checkDates(lines: TextLine[]): LayoutFinding {
  const styles = new Map<string, LayoutLocation[]>();
  let ranges = 0;
  for (const { text, location } of lines) {
    for (const match of text.replace(/İ/g, "i").matchAll(RANGE)) {
      ranges++;
      for (const date of [match[1], match[2]]) {
        const style = styleOf(date);
        // Year-only next to "Mar 2020" is normal in education entries.
        if (!style || style === "year only") continue;
        const at = styles.get(style) ?? [];
        if (location) at.push(location);
        styles.set(style, at);
      }
    }
  }
  if (!ranges) return finding("date_formats", "unknown", "No date ranges found.");
  if (styles.size < 2) return finding("date_formats", "pass", "Date ranges use one style.");
  // Point at the minority styles: those are the ones to change.
  const byUse = [...styles.entries()].sort((a, b) => b[1].length - a[1].length);
  return finding(
    "date_formats",
    "warn",
    `Mixed date styles: ${byUse.map(([name]) => name).join(", ")}.`,
    byUse.slice(1).flatMap(([, at]) => at),
  );
}
