import { test } from "node:test";
import assert from "node:assert/strict";
import type { Analysis } from "../src/core/assemble.ts";
import { Book, air } from "../src/app/book.ts";
import { adjusted, flagCard, moved, named, offer, say, short as gapLine } from "../src/app/say.ts";
import { amountText, daysText, isoOf, money, labels, period, short, together } from "../src/app/format.ts";
import { nameOf } from "../src/app/keep.ts";
import { text } from "./helpers.ts";

const FY = (y: number) => ({ key: `FY${y}`, end: `${y}-12-31`, months: 12, audited: true });
const HALF = (y: number) => ({ key: `6M${y}`, end: `${y}-06-30`, months: 6, audited: false });
let n = 0;
const lines = (x: Record<string, (string | null)[]>) => Object.entries(x).map(([key, values]) => ({ key, row: key, p: 1, values, c: n++ }));
const S = (pl: object, bs: object = {}, cf: object = {}, more: object = {}) => ({ unit: "RMB'000", currency: "RMB", periods: [FY(2024), FY(2025), HALF(2025), HALF(2026)], dates: [{ key: "FY2024", end: "2024-12-31" }, { key: "FY2025", end: "2025-12-31" }, { key: "6M2026", end: "2026-06-30" }], pl: lines(pl as any), bs: lines(bs as any), cf: lines(cf as any), ratios: [], ...more });
const book = (raw: object, lang: "zh" | "en" = "zh") => new Book({ v: 1, filing: {}, raw, cites: [], checks: [], dropped: [], moved: 0 } as unknown as Analysis, lang);
const both = (view: Parameters<typeof say>[0], raw: object) => [text(say(view, book(raw))), text(say(view, book(raw, "en")))];

test("amounts the way a reader says them", () => {
  assert.equal(amountText("HK$3,118.1 million", "zh"), "31.2 亿港元");
  assert.equal(amountText("HK$76,531.1 million to HK$76,834.4 million", "zh"), "765.3–768.3 亿港元");
  assert.equal(amountText("approximately HK$428.5 million", "en"), "HK$429m");
  assert.equal(amountText("US$9,500,000", "zh"), "950 万美元");
  assert.equal(amountText("HK$1.2 billion", "en"), "HK$1.20bn");
  assert.equal(amountText("between two and three", "zh"), "between two and three", "what is not an amount stays as printed");
  assert.equal(money(-206.885, "RMB", "zh", true), "−2.07 亿元");
  assert.equal(money(65591, "RMB", "zh"), "655.9 亿元");
});

test("amounts read together share a unit, unless the smallest would vanish", () => {
  assert.equal(together([150, 50], "zh"), 150);
  assert.equal(together([150, 4], "zh"), undefined);
  assert.equal(money(50, "RMB", "zh", false, 150), "0.50 亿元");
});

test("periods and dates", () => {
  assert.equal(period({ months: 12, end: "2026-03-31" }, "zh"), "截至 2026 年 3 月的财年");
  assert.equal(period({ months: 4, end: "2026-04-30" }, "zh"), "2026 年前 4 个月");
  assert.equal(short({ months: 6, end: "2026-06-30" }, "zh"), "2026 上半年");
  assert.equal(short({ months: 4, end: "2026-04-30" }, "en"), "4M 2026");
  // a year that ends in March: its first four months are not January to April
  assert.equal(short({ months: 4, end: "2026-07-31" }, "zh"), "2026 4–7 月");
  assert.equal(short({ months: 4, end: "2026-07-31" }, "en"), "Apr–Jul 2026");
  assert.equal(short({ months: 12, end: "2026-03-31" }, "zh"), "2026 财年");
  const spring = [{ key: "4M2026", months: 4, end: "2026-07-31", audited: true }];
  assert.equal(labels(spring, "4M2026", "zh").long, "截至 2026 年 7 月的 4 个月");
  assert.equal(labels(undefined, "4M2026", "zh").short, "2026 前 4 月");
  assert.equal(isoOf("9:00 a.m. on Monday, December 28, 2026"), "2026-12-28");
  assert.equal(isoOf("5 January 2027"), "2027-01-05");
  assert.equal(isoOf("to be announced"), null);
});

test("Chinese text keeps one space beside Latin, and numbers hold on to their units", () => {
  assert.equal(air("收入354.314亿元"), "收入 354.3\u00a0亿元");
  assert.equal(air("第3名，份额1.7%的公司"), "第\u00a03\u00a0名，份额 1.7% 的公司");
  assert.equal(air("用AI做手机"), "用 AI 做手机");
  assert.equal(air("ahead of Company B at 8.2%"), "ahead of Company\u00a0B at 8.2%", "a name without a name stays on one line");
});

test("the money headline: what it raises, the largest use, the cornerstone investors", () => {
  const inv = (pct: string) => ({ short: "A", name: "A", group: null, amount: "US$10 million", currency: "USD", hkd_million: null, shares: "1,000", pct_offer: pct, p: 1, who: {}, who_p: 1, who_q: "", c: 3 });
  const raw = {
    profile: { offer: [{ key: "net_proceeds", value: "HK$3,118.1 million", p: 1, q: "", c: 0 }] },
    deal: { net: null, uses: [{ what: { zh: "偿还贷款", en: "Repaying loans" }, pct: "10.0%", p: 1, q: "", c: 1 }, { what: { zh: "研发", en: "Research" }, pct: "40.0%", p: 1, q: "", c: 2 }], investors: [inv("9.7%"), inv("19.9%")], total: { amount: "US$20.0 million", currency: "USD", p: 1, q: "", c: 4 } },
  };
  assert.deepEqual(both("money", raw), [
    "所得款项净额 31.2 亿港元，40.0% 用于研发。基石投资者认购 2,000 万美元，占发售股份 29.6%。",
    "It raises HK$3.12bn net, 40.0% for research. Cornerstone investors take US$20.0m, or 29.6% of the offer.",
  ]);
  assert.equal(text(say("money", book({ ...raw, deal: { ...raw.deal, investors: [], total: null } }))), "所得款项净额 31.2 亿港元，40.0% 用于研发。");
});

test("the rivals headline names the nearest rival, and says when it is behind", () => {
  const row = (rank: string, name: string, share: string, self = false) => ({ rank, name, share, self, who: null, c: n++ });
  const market = (...rows: object[]) => ({ market: { size: null, rivals: [], ranking: [{ product: { zh: "光模块", en: "Optical modules" }, region: { zh: "全球市场", en: "global" }, measure: { zh: "收入", en: "Revenue" }, year: "2025", p: 1, rows }] } });
  assert.deepEqual(both("rivals", market(row("1", "Company A", "20.1%"), row("5", "The Company", "2.9%", true))), [
    "全球光模块按收入第五，份额 2.9%，第一是 Company A 20.1%。", "Optical modules worldwide: No. 5 by revenue with 2.9%, behind Company A at 20.1%.",
  ]);
  assert.match(text(say("rivals", book(market(row("2", "Company B", "18.0%"), row("1", "The Company", "20.0%", true))))), /第一，份额 20\.0%，其后是 Company B 18\.0%。$/);
});

test("the watch headline joins what happened in the same period and says the time once", () => {
  const s = S({ revenue: ["1,000,000", "1,000,000", "500,000", "500,000"], gross_profit: ["300,000", "240,000", "150,000", "150,000"], profit: ["10,000", "(50,000)", "5,000", "5,000"] }, {}, { operating: ["10,000", "(20,000)", "1,000", "1,000"] });
  assert.deepEqual(both("watch", { statements: s }), [
    "2025 年亏损 5,000 万元，经营现金净流出 2,000 万元，毛利率降 6.0 个百分点。",
    "A loss of RMB50.0m, an operating cash outflow of RMB20.0m and gross margin down 6.0 pts in 2025.",
  ]);
  assert.equal(text(say("watch", book({ statements: S({ profit: ["1", "1", "1", "1"] }, {}, { operating: ["1", "1", "1", "1"] }) }))), "六项检查都没有异常。");
});

test("a condition that holds for both ranks is said once, for both", () => {
  const row = (rank: string, share: string) => ({ rank, name: "The Company", share, self: true, who: null, c: n++ });
  const at = (zh: string, en: string, measure: string, rank: string, share: string) => ({ product: { zh: "光模块", en: "Optical modules" }, region: { zh, en }, measure: { zh: `收入${measure && `（${measure}）`}`, en: `Revenue${measure && " (specialised makers only)"}` }, year: "2025", p: 1, rows: [row(rank, share)] });
  const raw = (second: string) => ({ market: { size: null, rivals: [], ranking: [at("全球", "global", "仅限专业厂商", "5", "4.0%"), at("中国", "China", second, "3", "10.1%")] } });
  assert.deepEqual(both("rivals", raw("仅限专业厂商")), ["全球光模块按收入第五，份额 4.0%；中国第三，份额 10.1%（均仅限专业厂商）。", "Optical modules worldwide: No. 5 by revenue with 4.0%; No. 3 in China with 10.1% (both: specialised makers only)."]);
  assert.match(text(say("rivals", book(raw("")))), /第五（仅限专业厂商），份额 4\.0%；/, "a condition of one rank stays with that rank");
});

test("days of a part year are set against the last full year, and the year is named", () => {
  const ratios = [{ key: "inventory_days", row: "Inventory turnover days", p: 1, periods: ["FY2024", "FY2025", "6M2026"], values: ["65.8", "62.1", "84.0"], how: null, c: 7 }];
  const b = book({ statements: S({ revenue: ["1", "1", "1", "1"] }, {}, {}, { ratios }) }), f = b.F.find((x) => x.key === "inventories")!;
  assert.equal(text(say("watch", b)), "2026 年上半年存货周转放慢至 84 天。");
  assert.equal(text(say("watch", book(b.A.raw, "en"))), "Inventory turnover slowing to 84 days in the first half of 2026.");
  assert.equal(air(moved(f, b, b.h)!).replaceAll("\u00a0", " "), "较 2025 年 +35%");
});

test("a figure without its sign keeps the signed value for the caption, and a statement has one number of decimals", () => {
  const b = book({ statements: S({ revenue: ["2,000,000", "1,500,000", "1", "1"], tax: ["(48,900)", "(300)", "1", "1"] }) });
  assert.deepEqual([b.rate("pl", "revenue", 1)!.fig.t, b.rate("pl", "revenue", 1)!.fig.eq], ["25.0%", "−25.0%"]);
  assert.deepEqual([0, 1].map((i) => b.cell("pl", "tax", i)!.t), ["(49)", "(0.3)"]);
  assert.equal(b.cell("pl", "tax", 0)!.eq, "−4,890 万元");
  assert.equal(book({ statements: S({ revenue: ["339,685", "1", "1", "1"], tax: ["(215,549)", "1", "1", "1"] }) }).cell("pl", "tax", 0)!.t, "(215.5)");
});

test("a check with one-off gains says so on its card", () => {
  const special = [{ periods: ["FY2025"], amount: "RMB60.0 million", gain: true, said: { p: 1, q: "", c: 9 } }];
  const b = book({ statements: S({ profit_before_tax: ["100,000", "100,000", "1", "1"], profit: ["100,000", "100,000", "1", "1"] }, {}, {}, { special }) });
  const card = flagCard(b.F.find((f) => f.key === "oneoff")!, b);
  assert.deepEqual([card.title, text(card.why)], ["利润含一次性收益", "2025 年占税前利润 60.0%"]);
});

test("adjusted profit stands beside the reported one, with its own direction", () => {
  const s = S({ profit: ["(90,000)", "(120,000)", "(60,000)", "(70,000)"] }, {}, {}, { adjusted: { row: "Adjusted net loss", p: 1, periods: ["FY2024", "FY2025"], values: ["(80,000)", "(60,000)"], c: 5 } });
  assert.equal(text(adjusted(book({ statements: s }))), "2025 年亏损 6,000 万元，收窄 25.0%");
  assert.deepEqual(adjusted(book({ statements: S({ profit: ["1", "1", "1", "1"] }) })), []);
});

test("offer terms: dates still to come are said to come, and the Hong Kong part is worked out", () => {
  const raw = { profile: { offer: [["price", "HK$12.50 to HK$14.80"], ["shares", "20,000,000"], ["hk_shares", "2,000,000"], ["listing_date", "Monday, December 28, 2026"], ["apply_until", "December 22, 2026"], ["sponsor", "China Securities (International) Corporate Finance Company Limited"]].map(([key, value], c) => ({ key, value, p: 1, q: "", c })) } };
  const at = (day: string) => Object.fromEntries(offer(book(raw), new Date(`${day}T12:00:00`)).map((t) => [t.key, t]));
  const before = at("2026-12-20"), after = at("2026-12-30");
  assert.equal(before.price.fig.t, "12.50–14.80 港元");
  assert.equal(before.shares.fig.t, "20,000,000 股");
  assert.match(text(before.shares.note as any), /10\.0%$/);
  assert.equal(before.listing_date.fig.t, "2026 年 12 月 28 日");
  assert.notEqual(before.listing_date.label, after.listing_date.label);
  assert.ok(before.listing_date.note && !after.listing_date.note, "the closing date goes once it has passed");
  assert.match(before.sponsor.full!, /Limited$/);
  assert.doesNotMatch(before.sponsor.fig.t, /Limited$/);
});

test("a file's name depends on its content alone and fits the address", () => {
  const of = (s: string) => nameOf(new TextEncoder().encode(s).buffer as ArrayBuffer);
  assert.equal(of("one filing"), of("one filing"));
  assert.notEqual(of("one filing"), of("one filinh"));
  for (const s of ["", "a", "one filing"]) assert.match(of(s), /^u[0-9a-f]{14}$/);
});

test("marks between Chinese characters are full width; figures and English keep theirs", () => {
  assert.equal(air("亏损扩大主要由于赎回负债变动2.85亿元(人民币,非现金)"), "亏损扩大主要由于赎回负债变动 2.85\u00a0亿元（人民币，非现金）");
  assert.equal(air("仅收回28.1%,公司称多数未到期;另有1,234台"), "仅收回 28.1%，公司称多数未到期；另有 1,234\u00a0台");
  assert.equal(air("本末动力(北京)科技股份有限公司"), "本末动力（北京）科技股份有限公司");
  assert.equal(air("Sales rose 15.0% (2024: 14.0%), to 1,234 units"), "Sales rose 15.0% (2024: 14.0%), to 1,234 units");
  assert.equal(air("Ms. Zhang Ning (張寧), our founder"), "Ms. Zhang Ning (張寧), our founder");
});

test("a part of a product is named with the product, unless its own name says it", () => {
  const row = (zh: string, en: string) => ({ name: { zh, en } }) as any;
  assert.equal(named({ row: row("消费应用", "Consumer applications"), of: row("直驱执行器模组", "Direct drive actuator modules") }, "zh"), "直驱执行器模组（消费应用）");
  assert.equal(named({ row: row("消费应用", "Consumer applications"), of: row("直驱执行器模组", "Direct drive actuator modules") }, "en"), "Direct drive actuator modules (consumer applications)");
  assert.equal(named({ row: row("智能手机", "Smartphones"), of: row("手机", "Mobile phones") }, "zh"), "智能手机");
  assert.equal(named({ row: row("智能手机", "Smartphones"), of: row("手机", "Mobile phones") }, "en"), "Smartphones");
  assert.equal(named({ row: row("树脂", "Resins") }, "zh"), "树脂");
});

test("more than fourfold is told as a multiple", () => {
  const b = book({ statements: S({ revenue: ["100,000", "353,000", "1", "1"], profit: ["(93,735)", "(880,977)", "(32,566)", "(390,700)"] }) }), e = book(b.A.raw, "en");
  assert.equal(b.change("pl", "revenue", 1)!.t, "+253.0%");
  assert.deepEqual([b.change("pl", "profit", 1)!.t, b.change("pl", "profit", 3)!.t, e.change("pl", "profit", 1)!.t], ["扩至 9.4 倍", "扩至 12.0 倍", "9.4 times"]);
  assert.equal(b.change("pl", "profit", 1)!.how, "(880,977) ÷ (93,735)");
});

test("turnover under ten days keeps its decimal", () => {
  assert.deepEqual([0.5, 3, 9.4, 87.3].map((n) => daysText(n, "zh")), ["0.5 天", "3 天", "9.4 天", "87 天"]);
  assert.equal(daysText(6.2, "en"), "6.2 days");
});

test("commitments given in US dollars are added up in Hong Kong dollars, to stand beside the net proceeds", () => {
  const inv = (hkd: string | null, c: number) => ({ short: "A", name: "A", group: null, amount: "US$10 million", currency: "USD", hkd_million: hkd, shares: null, pct_offer: "5.0%", p: 1, who: {}, who_p: 1, who_q: "", c });
  const raw = (second: string | null) => ({ profile: { offer: [] }, deal: { net: null, uses: [], investors: [inv("156.8", 1), inv(second, 2)], total: { amount: "US$20.0 million", currency: "USD", p: 1, q: "", c: 4 } } });
  assert.equal(text(say("money", book(raw("78.4")))), "基石投资者认购 2.35 亿港元，占发售股份 10.0%。");
  const fig = say("money", book(raw("78.4"))).find((x) => typeof x === "object") as any;
  assert.deepEqual([fig.how, fig.at], ["156.8 + 78.4", [{ c: 1 }, { c: 2 }]]);
  assert.match(text(say("money", book(raw(null)))), /2,000 万美元/, "one amount missing: the printed total stays");
});

test("a rough share reads as about, and the gap behind a raised check is told", () => {
  const row = (rank: string, name: string, share: string, self = false) => ({ rank, name, share, self, who: null, c: n++ });
  const raw = { market: { size: null, rivals: [], ranking: [{ product: { zh: "树脂", en: "Resins" }, region: { zh: "全球", en: "global" }, measure: { zh: "收入", en: "Revenue" }, year: "2025", p: 1, rows: [row("1", "The issuer", "41.4%", true), row("2", "Company P", "~23.7%")] }] } };
  assert.deepEqual(both("rivals", raw), ["全球树脂按收入第一，份额 41.4%，其后是 Company P 约 23.7%。", "Resins worldwide: No. 1 by revenue with 41.4%, ahead of Company P at about 23.7%."]);
  const s = S({}, { cash: ["100", "100", "100,000"], borrowings_current: ["10", "10", "10,000"], current_assets: ["900,000", "900,000", "500,000"], current_liabilities: ["1", "1", "955,000"] });
  assert.equal(text(gapLine(book({ statements: s }))), "2026 年 6 月末流动负债超过流动资产 4.55 亿元");
  assert.equal(text(gapLine(book({ statements: s }, "en"))), "Current liabilities exceed current assets by RMB455m at the end of June 2026");
  assert.deepEqual(gapLine(book({ statements: S({}, { current_assets: ["1", "1", "2"], current_liabilities: ["1", "1", "1"] }) })), []);
});
