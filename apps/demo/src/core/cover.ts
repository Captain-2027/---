import type { Page } from "./types.ts";
import { linesOf } from "./layout.ts";

const COMPANY = /\b(limited|ltd\.?|inc\.?|incorporated|corporation|corp\.?|company|co\.?|plc|n\.v\.|s\.a\.)$/i;
const HAN = /^\p{Script=Han}[\p{Script=Han}（）()A-Za-z]*(公司|集團|集团)$/u;
/** Stock code and company name from the first pages. The name is the largest line that ends like a company name. */
export function cover(pages: Page[]): { code: string | null; name: string | null; zh: string | null } {
  const head = pages.slice(0, 5);
  const text = head.map((p) => linesOf(p).map((l) => l.text).join(" ")).join(" ");
  const code = text.match(/stock code\s*[:：]?\s*(\d{3,5})\b/i)?.[1]?.padStart(5, "0") ?? null;
  let best: { t: string; h: number } | null = null;
  for (const p of head.slice(0, 3)) {
    const lines = linesOf(p);
    lines.forEach((l, i) => {
      if (l.y > p.h * 0.7) return;
      // a long name may run over two lines of the same size
      for (const t of [l.text, lines[i - 1] && Math.abs(lines[i - 1].h - l.h) < 1 ? `${lines[i - 1].text} ${l.text}` : ""]) {
        const s = t.replace(/\s+/g, " ").trim();
        if (s.length < 6 || s.length > 90 || !COMPANY.test(s) || /[,;:]\s|stock exchange|securities|capital|clearing/i.test(s.replace(/,? (inc|ltd|co)\b\.?/gi, "")) || !/^[A-Z]/.test(s)) continue;
        if (!best || l.h > best.h + 0.5 || (Math.abs(l.h - best.h) <= 0.5 && s.length > best.t.length && s.endsWith(best.t))) best = { t: s, h: l.h };
      }
    });
  }
  const zh = head.slice(0, 3).flatMap((p) => linesOf(p)).map((l) => ({ t: l.text.replace(/\s+/g, ""), h: l.h })).filter((l) => HAN.test(l.t)).sort((a, b) => b.h - a.h)[0]?.t ?? null;
  return { code, name: (best as { t: string } | null)?.t ?? null, zh };
}
