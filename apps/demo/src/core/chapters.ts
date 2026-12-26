import type { Chapter, ChapterKey } from "./types.ts";

/**
 * Title rules for Hong Kong prospectuses. Bookmarks give the page; the rule gives the chapter its key.
 * Order matters: the first match wins. Anchored on purpose: "SUMMARY OF THE ARTICLES" is an appendix, not the summary.
 */
const RULES: [ChapterKey, RegExp][] = [
  ["cover", /^(cover|front cover|important|important notice)$/],
  ["timetable", /^expected timetable/],
  ["contents", /^(table of )?contents$/],
  ["accountants", /^(appendix i[abc]?\b.*)?accountants? ?['’]?s? ?['’]? report/],
  ["interim", /interim (condensed|financial)|condensed consolidated (interim )?financial/],
  ["proforma", /pro ?forma financial/],
  ["forecast", /profit (forecast|estimate)|loss estimate/],
  ["property", /property valuation|valuation report/],
  ["statutory", /statutory and general information/],
  ["documents", /documents? (delivered|available)|on display/],
  ["appendix", /^appendix\b/],
  ["summary", /^(summary|summary and highlights|prospectus summary|summary of (this|the) (prospectus|document))$/],
  ["definitions", /^definitions?\b/],
  ["glossary", /^glossary/],
  ["forward", /^forward[- ]looking statements/],
  ["risk", /^risk factors$/],
  ["waivers", /^waivers?\b/],
  ["about", /^information about this (prospectus|document)/],
  ["parties", /^directors.*parties involved|^parties involved/],
  ["corporate", /^corporate information$/],
  ["industry", /^(industry overview|industry)$/],
  ["regulation", /^(regulatory overview|regulations?|regulatory environment|laws and regulations|regulatory framework|applicable laws)/],
  ["history", /^(our )?history\b/],
  ["business", /^(our )?business$/],
  ["controlling", /^relationships? with\b/],
  ["connected", /connected transactions?/],
  ["directors", /^(directors|our directors)\b.*(management|directors|supervisors)/],
  ["shareholders", /^(substantial|our substantial|major) shareholders?/],
  ["capital", /^share capital/],
  ["financial", /^financial information$/],
  ["proceeds", /^(future plans|use of proceeds|reasons for the global offering)/],
  ["cornerstone", /cornerstone (investors?|placing|investments?)/],
  ["underwriting", /^underwriting/],
  ["structure", /^structure (and conditions )?of the (global offering|share offer)/],
  ["apply", /^how to apply/],
];

export const clean = (t: string) =>
  t.replace(/[\u00a0\s]+/g, " ").replace(/[–—]/g, "-").trim().toLowerCase();

export function keyOf(title: string): ChapterKey {
  const t = clean(title);
  const stripped = t.replace(/^appendix [ivx]+[a-c]? ?[-:]? ?/, "");
  for (const [k, re] of RULES) if (re.test(t)) return k;
  if (t !== stripped) {
    for (const [k, re] of RULES) if (["accountants", "interim", "proforma", "forecast", "property", "statutory", "documents"].includes(k) && re.test(stripped)) return k;
    return "appendix";
  }
  return "other";
}

/** `marks` are the top-level bookmarks with their physical pages. */
export function toChapters(marks: { title: string; page: number }[], pages: number): Chapter[] {
  const seen = marks.filter((m) => m.page >= 1 && m.page <= pages && m.title.trim());
  seen.sort((a, b) => a.page - b.page);
  return seen.map((m, i) => ({
    key: keyOf(m.title),
    title: m.title.replace(/[\u00a0\s]+/g, " ").trim(),
    from: m.page,
    to: Math.max(m.page, (seen[i + 1]?.page ?? pages + 1) - 1),
  }));
}

/** The chapters every analysis needs. A filing missing one of these is shown as "not recognised", never guessed. */
export const NEEDED: ChapterKey[] = ["summary", "risk", "industry", "business", "financial", "proceeds", "accountants"];

export function missing(ch: Chapter[]): ChapterKey[] {
  return NEEDED.filter((k) => !ch.some((c) => c.key === k));
}
