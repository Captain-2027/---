import type { Chapter, Page } from "./types.ts";
import { flows, linesOf } from "./layout.ts";
import { simplified } from "./simplified.ts";

/**
 * Names the filing prints in both languages: "Mr. Zhu Zhaojiang (竺兆江)", "Hisense Finance Co., Ltd. (海信集團財務有限公司)".
 * Read by code and handed to the model with the pages. Without them a model turns "Mr. Zhu" into a guess.
 */
export type Name = { en: string; zh: string; p: number };

const HAN = /\p{Script=Han}/u;
const TITLE = /^(?:Mr|Ms|Mrs|Miss|Dr|Prof|Professor|Sir)\.?$/;
/** "Sum Kwong Yip Derek (岑廣業), aged 63": many Hong Kong companies print their directors without a title. */
const BARE = /^\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){1,4}$/u;
const AGED = /^\s*,?\s*(?:\([^()]{1,60}\)\s*,?\s*)?aged\b/;
const PERSON = /^(?:Mr|Ms|Mrs|Miss|Dr|Prof|Professor|Sir)\.? [A-Z][\p{L}'’-]*(?: [A-Z][\p{L}'’.-]*){1,4}$/u;
// laws, notices and plans are printed the same way, but they are not names of people or companies
const LAW = /[《》]|(?:法|條例|条例|辦法|办法|規定|规定|通知|公告|意見|意见|解釋|解释|指引|細則|细则|規則|规则|準則|准则|目錄|目录|規劃|规划|方案|安排|議定書|决定|決定|清單|清单|標準|标准|公約|公约|決議|决议|制度|第\d+號)$/;
const SMALL = new Set(["of", "and", "the", "for", "de", "la", "&", "-", "–", "—", "in", "on", "to"]);
const ABBR = /^(?:co|ltd|inc|corp|mr|ms|mrs|dr|prof|no|st|llc|l\.p|s\.a|pte|plc|bhd|sdn|[a-z])\.?,?$/i;
// tables in the appendices put cells of different columns next to each other: names there cannot be trusted
const SKIP = new Set(["contents", "accountants", "interim", "proforma", "forecast", "property", "statutory", "documents", "appendix"]);

/** The run of name words that ends right before the bracket. */
function before(text: string): string {
  // the short name may stand between the two: Shenzhen Capital Group Co., Ltd. (“SCGC”) (深圳市創新投資集團有限公司)
  const words = text.trimEnd().split("\n").at(-1)!.replace(/\s*\((?:the )?(?:[“"]|‘‘|'')[^()]{1,60}(?:[”"]|’’|'')\)$/, "").split(" ");
  const out: string[] = [];
  let depth = 0;
  for (let i = words.length - 1; i >= 0 && out.length < 14; i--) {
    const w = words[i];
    // some filings set quotation marks as two single ones: ‘‘Media Co.’’
    if (/(?:[”"“;:!?。，]|’’|'')\)?$/.test(w) || HAN.test(w)) break;
    // "A Co. and B Center": the first name is complete before the "and"
    if (/^(and|&)$/.test(w) && /^(?:Co|Ltd|Limited|Inc|LLC|Corp|L\.?P)\.?$/i.test(words[i - 1] ?? "")) break;
    if (/[.,]$/.test(w) && out.length && !ABBR.test(w) && !/^(?:Ltd|Limited|Inc|LLC|L\.?P|Corp|S\.A|Co)\b/i.test(out[0])) break;
    depth += (w.match(/[)]/g)?.length ?? 0) - (w.match(/[(]/g)?.length ?? 0);
    const bare = w.replace(/^[(“"‘']+/, "");
    if (/^\(?\d+\)$/.test(w) || (!/^[A-Z0-9]/.test(bare) && !SMALL.has(bare.toLowerCase()) && depth <= 0)) break;
    out.unshift(w);
    if (TITLE.test(w) || /^(?:[“"]|‘‘|'')/.test(w)) break;
  }
  while (out.length && (SMALL.has(out[0].toLowerCase()) || /^[)&-]/.test(out[0]))) out.shift();
  return out.join(" ").replace(/^[“"‘'(]+/, "").replace(/^(?:Refers? to|Our) /, "").replace(/[*,]+$/, "").trim();
}

export function readNames(pages: Page[], chapters: Chapter[]): Name[] {
  const off = chapters.filter((c) => SKIP.has(c.key));
  const seen = new Map<string, Name>();
  for (const p of pages) {
    if (off.some((c) => p.n >= c.from && p.n <= c.to)) continue;
    const lines = linesOf(p);
    // one level of brackets may stand inside: 北京傳佳力企業管理合夥企業(有限合夥)
    if (lines.some((l) => HAN.test(l.text))) for (const text of flows(lines)) for (const m of text.matchAll(/[(（]((?:[^()（）]|[(（][^()（）]*[)）])*)[)）]/gu)) {
      const zh = m[1].replace(/\s+/g, "").replace(/[(（]\d+[)）]/g, "").replace(/[,，;；].*$/, "");
      if (!HAN.test(zh[0] ?? "") || /[a-z]{3,}|\d{3,}/.test(zh) || LAW.test(zh) || zh.length < 2 || zh.length > 40) continue;
      const en = before(text.slice(Math.max(0, m.index! - 160), m.index!));
      const titled = TITLE.test(en.split(" ")[0]), person = titled || AGED.test(text.slice(m.index! + m[0].length));
      if (person ? !(titled ? PERSON : BARE).test(en) || [...zh].length > 5 : /^\d|%/.test(en) || en.split(" ").length < 2 || [...zh].length < 4) continue;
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
    // a person printed without a title is "Mr. Sum" further on
    if ([...n.zh].length < 4) return ["mr", "ms", "mrs", "miss", "dr", "prof"].some((t) => text.includes(` ${t} ${w[0]} `));
    const two = w.slice(0, 2).join(" "), three = w.slice(0, 3).join(" ");
    return PLACE.test(two) ? w.length > 3 && text.includes(` ${three} `) : w.length > 2 && text.includes(` ${two} `);
  });
}

const PLACES = "北京|上海|天津|重庆|河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|内蒙古|广西|西藏|宁夏|新疆|香港|深圳|广州|珠海|汕头|佛山|东莞|中山|惠州|江门|湛江|肇庆|苏州|南京|无锡|常州|镇江|扬州|泰州|南通|盐城|淮安|徐州|连云港|昆山|杭州|宁波|温州|嘉兴|湖州|绍兴|金华|台州|衢州|合肥|芜湖|蚌埠|马鞍山|安庆|滁州|福州|厦门|泉州|漳州|宁德|南昌|赣州|九江|宜春|上饶|景德镇|济南|青岛|烟台|潍坊|淄博|威海|临沂|郑州|洛阳|武汉|宜昌|襄阳|长沙|株洲|湘潭|成都|绵阳|宜宾|贵阳|遵义|昆明|西安|兰州|南宁|柳州|桂林|海口|沈阳|大连|长春|哈尔滨|石家庄|唐山|保定|太原|大同";
/** What may follow a place without being a name of its own: 青岛啤酒 is not 啤酒. */
const COMMON = /^(银行|农村|农商|证券|保险|信托|医药|药业|生物|啤酒|酒业|汽车|机场|港|地铁|轨道|高速|电力|电气|电子|能源|燃气|水务|环境|环保|石化|化工|钢铁|有色|矿业|建工|建设|建筑|城建|控股|集团|实业|投资|科技|信息|通信|软件|国际|文化|旅游|食品|新材料|材料|大学|市)/;
/** The name people use: 深圳传音控股股份有限公司 is 传音控股, 星环信息科技（上海）股份有限公司 is 星环信息科技. */
export function shortZh(name: string): string {
  const s = name.replace(/[（(][^（）()]*[）)]/g, "").replace(/(股份)?有限(责任)?公司$|公司$/, "").trim();
  const rest = s.replace(new RegExp(`^(?:${PLACES})(?:省|市)?`), "");
  return [...rest].length >= 3 && !COMMON.test(rest) ? rest : s || name;
}

/** Put the printed Chinese names beside those of the shareholders and investors. */
export function addZh(deal: { holders: { name: string; zh?: string }[]; investors: { name: string; zh?: string }[] } | undefined, names: Name[]): void {
  for (const x of [...(deal?.holders ?? []), ...(deal?.investors ?? [])]) { const zh = zhName(names, x.name.replace(/\s*\([^)]*\)\s*$/, "")) ?? zhName(names, x.name); if (zh) x.zh = simplified(zh); }
}

/** The printed Chinese name of a person or legal entity, or null. A heading may have run into the name before it. */
export function zhName(names: Name[], en: string): string | null {
  const k = key(en.replace(/\s[–—]\s.*$/, "")), bare = k.replace(/^(?:mr|ms|mrs|miss|dr|prof|professor|sir) /, "");
  if (!k) return null;
  return (names.find((n) => key(n.en) === k) ?? names.find((n) => key(n.en) === bare) ?? names.find((n) => k.split(" ").length > 2 && key(n.en).endsWith(` ${k}`)))?.zh ?? null;
}
