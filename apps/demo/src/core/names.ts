import type { Chapter, Page } from "./types.ts";
import { linesOf } from "./layout.ts";

/**
 * Names the filing prints in both languages: "Mr. Zhu Zhaojiang (竺兆江)", "Hisense Finance Co., Ltd. (海信集團財務有限公司)".
 * Read by code and handed to the model with the pages. Without them a model turns "Mr. Zhu" into a guess.
 */
export type Name = { en: string; zh: string; p: number };

const HAN = /\p{Script=Han}/u;
const TITLE = /^(?:Mr|Ms|Mrs|Miss|Dr|Prof|Professor|Sir)\.?$/;
const PERSON = /^(?:Mr|Ms|Mrs|Miss|Dr|Prof|Professor|Sir)\.? [A-Z][\p{L}'’-]*(?: [A-Z][\p{L}'’.-]*){1,4}$/u;
// laws, notices and plans are printed the same way, but they are not names of people or companies
const LAW = /[《》]|(?:法|條例|条例|辦法|办法|規定|规定|通知|公告|意見|意见|解釋|解释|指引|細則|细则|規則|规则|準則|准则|目錄|目录|規劃|规划|方案|安排|議定書|决定|決定|清單|清单|標準|标准|公約|公约|決議|决议|制度|第\d+號)$/;
const SMALL = new Set(["of", "and", "the", "for", "de", "la", "&", "-", "–", "—", "in", "on", "to"]);
const ABBR = /^(?:co|ltd|inc|corp|mr|ms|mrs|dr|prof|no|st|llc|l\.p|s\.a|pte|plc|bhd|sdn|[a-z])\.?,?$/i;
// tables in the appendices put cells of different columns next to each other: names there cannot be trusted
const SKIP = new Set(["contents", "accountants", "interim", "proforma", "forecast", "property", "statutory", "documents", "appendix"]);

/** The run of name words that ends right before the bracket. */
function before(text: string): string {
  const words = text.trimEnd().split(" ");
  const out: string[] = [];
  let depth = 0;
  for (let i = words.length - 1; i >= 0 && out.length < 14; i--) {
    const w = words[i];
    if (/[”"“;:!?。，]$/.test(w) || HAN.test(w)) break;
    if (/[.,]$/.test(w) && out.length && !ABBR.test(w) && !/^(?:Ltd|Limited|Inc|LLC|L\.?P|Corp|S\.A|Co)\b/i.test(out[0])) break;
    depth += (w.match(/[)]/g)?.length ?? 0) - (w.match(/[(]/g)?.length ?? 0);
    const bare = w.replace(/^[(“"]+/, "");
    if (/^\(?\d+\)$/.test(w) || (!/^[A-Z0-9]/.test(bare) && !SMALL.has(bare.toLowerCase()) && depth <= 0)) break;
    out.unshift(w);
    if (TITLE.test(w) || /^[“"]/.test(w)) break;
  }
  while (out.length && (SMALL.has(out[0].toLowerCase()) || /^[)&-]/.test(out[0]))) out.shift();
  return out.join(" ").replace(/^[“"(]+/, "").replace(/[*,]+$/, "").trim();
}

export function readNames(pages: Page[], chapters: Chapter[]): Name[] {
  const off = chapters.filter((c) => SKIP.has(c.key));
  const seen = new Map<string, Name>();
  for (const p of pages) {
    if (off.some((c) => p.n >= c.from && p.n <= c.to)) continue;
    const text = linesOf(p).map((l) => l.text).join(" ").replace(/\s+/g, " ");
    if (!HAN.test(text)) continue;
    // one level of brackets may stand inside: 北京傳佳力企業管理合夥企業(有限合夥)
    for (const m of text.matchAll(/[(（]((?:[^()（）]|[(（][^()（）]*[)）])*)[)）]/gu)) {
      const zh = m[1].replace(/\s+/g, "").replace(/[,，;；].*$/, "");
      if (!HAN.test(zh[0] ?? "") || /[a-z]{3,}|\d{3,}/.test(zh) || LAW.test(zh) || zh.length < 2 || zh.length > 40) continue;
      const en = before(text.slice(Math.max(0, m.index! - 160), m.index!));
      const person = TITLE.test(en.split(" ")[0]);
      if (person ? !PERSON.test(en) || [...zh].length > 5 : /^\d|%/.test(en) || en.split(" ").length < 2 || [...zh].length < 4) continue;
      const k = en.toLowerCase();
      if (!seen.has(k)) seen.set(k, { en, zh, p: p.n });
    }
  }
  return [...seen.values()];
}

const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const PLACE = /^(?:china|chinese|hong kong|the|people|shenzhen|beijing|shanghai|guangdong|guangzhou|hangzhou|state|bank|ministry|university|xi an|hefei|ningbo|qingdao|xinyu|suzhou|wuhan|chengdu|chongqing)\b/;

/** The names that occur on the given pages, also in their usual short forms: "Mr. Zhu", "Hisense Finance". */
export function namesOn(names: Name[], pages: Page[]): Name[] {
  const text = ` ${key(pages.map((p) => linesOf(p).map((l) => l.text).join(" ")).join(" "))} `;
  return names.filter((n) => {
    const k = key(n.en), w = k.split(" ");
    if (text.includes(` ${k} `)) return true;
    if (TITLE.test(n.en.split(" ")[0])) return text.includes(` ${w[0]} ${w[1]} `);
    const two = w.slice(0, 2).join(" "), three = w.slice(0, 3).join(" ");
    return PLACE.test(two) ? w.length > 3 && text.includes(` ${three} `) : w.length > 2 && text.includes(` ${two} `);
  });
}

/** The printed Chinese name of a person or legal entity, or null. A heading may have run into the name before it. */
export function zhName(names: Name[], en: string): string | null {
  const k = key(en.replace(/\s[–—]\s.*$/, ""));
  if (!k) return null;
  return (names.find((n) => key(n.en) === k) ?? names.find((n) => k.split(" ").length > 2 && key(n.en).endsWith(` ${k}`)))?.zh ?? null;
}
