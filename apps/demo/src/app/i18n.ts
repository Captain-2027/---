import type { Lang } from "../core/prompts.ts";
import type { FlagKey, Level, RatioKey } from "../core/metrics.ts";
import type { ChapterKey } from "../core/types.ts";
import type { TaskKey } from "../core/select.ts";

/** Every word the interface itself says. Content from the filing never passes through here. */
export type View = "company" | "earns" | "results" | "watch" | "rivals" | "money";
export const VIEWS: View[] = ["company", "earns", "results", "watch", "rivals", "money"];
/** The task that fills each view; `results` and `company` also use others once they are there. */
export const TASK_OF: Record<View, TaskKey> = { company: "profile", earns: "revenue", results: "statements", watch: "risks", rivals: "market", money: "deal" };

const zh = {
  name: "招股书分析助手",
  other: "EN", otherTitle: "Switch to English",
  views: { company: "这是家什么公司？", earns: "靠什么赚钱？", results: "赚得怎么样？", watch: "要小心什么？", rivals: "和谁竞争？", money: "钱去哪、谁在投？" } as Record<View, string>,
  steps: ["放入一份|招股书", "先看费用，|再点同意", "点任何数字，|看原文", "有问题，|直接问"],
  stepNo: (i: number, t: string) => `第 ${i} 步：${t}`, readingIt: "正在读|这份招股书", opening: "正在打开", tryIt: "点左边的数字试试", start: "开始用",
  next: "下一步", skip: "跳过", again: "再看一遍介绍", pick: "选一份招股书", samples: "示例已提前分析好，点开就能看",
  drop: "放入 PDF", dropHint: "或点这里选文件", dropHere: "放在这里", pages: (n: number) => `${n} 页`,
  legal: "分析辅助工具，不构成投资建议",
  change: "换一份", nextQ: "接着看", page: (n: number | string) => `第 ${n} 页`, printed: (s: string) => `页脚 ${s}`,
  source: "招股书原文", back: (n: number) => `回到第 ${n} 页`, near: "还原", whole: "整页", zoom: "放大", close: "关闭", prev: "上一页", nextPage: "下一页", chapters: "章节", official: "官方 PDF", also: (n: number) => `还用到第 ${n} 页`,
  loadingPage: "正在读这一页", pageFail: "这一页没有打开，原文如下", openFail: "没有打开，请刷新再试",
  year: (y: string) => `${y} 全年`,
  rev: "收入", gm: "毛利率", np: "净利润", loss: "净亏损", ocf: "经营现金流", points: "个百分点",
  pl: { revenue: "收入", cost: "销售成本", gross_profit: "毛利", rnd: "研发费用", selling: "销售费用", admin: "行政费用", operating_profit: "经营利润", finance_costs: "财务成本", profit_before_tax: "税前利润", tax: "所得税", profit: "净利润", profit_owners: "归母净利润" } as Record<string, string>,
  bs: { cash: "现金", receivables: "应收账款", inventories: "存货", current_assets: "流动资产", noncurrent_assets: "非流动资产", total_assets: "总资产", borrowings_current: "短期借款", borrowings_noncurrent: "长期借款", current_liabilities: "流动负债", noncurrent_liabilities: "非流动负债", total_liabilities: "总负债", total_equity: "权益总额" } as Record<string, string>,
  cf: { operating: "经营现金流", investing: "投资现金流", financing: "融资现金流", capex: "资本开支", cash_end: "期末现金" } as Record<string, string>,
  ratio: { growth: "收入增长", gross_margin: "毛利率", net_margin: "净利率", roe: "净资产收益率", liabilities: "资产负债率", receivable_days: "应收周转天数", inventory_days: "存货周转天数", current_ratio: "流动比率", gearing: "资本负债比率" } as Record<RatioKey, string>,
  adjusted: "经调整净利润（非国际准则）",
  tabs: { pl: "利润表", bs: "资产负债表", cf: "现金流量表", ratios: "比率" },
  unit: (cur: string) => `单位：百万${cur}`, unitOf: { RMB: "元人民币", HKD: "港元", USD: "美元" } as Record<string, string>,
  own: "* 按原文数字计算，其余为招股书披露",
  unaudited: "未经审计",
  up: "增", down: "降", narrowed: "收窄", widened: "扩大", turnedLoss: "转亏", turnedProfit: "扭亏", turnedNeg: "转负", turnedPos: "转正",
  offer: { price: "发售价", shares: "发售股数", net_proceeds: "所得款项净额", listing_date: "上市日", soon: "预计上市日", price_date: "定价日", apply_until: "截止认购" } as Record<string, string>,
  per: "股",
  products: "产品", regions: "地区", customers: "客户", suppliers: "供应商", top5: "前五大合计", top1: "最大一家", charge: "怎么收费", ofRevenue: "占收入", ofPurchases: "占采购额",
  flag: { loss: "亏损", cash: "经营现金流", equity: "净资产", margin: "毛利率", receivables: "应收周转天数", customers: "前五大客户占比", related: "关连交易" } as Record<FlagKey, string>,
  level: { high: "警示", watch: "留意", clear: "未见异常", unknown: "没有数据" } as Record<Level, string>,
  rule: {
    loss: "最近一年亏损为警示，最近一期亏损为留意", cash: "最近一年净流出为警示，最近一期净流出为留意", equity: "最近一期为负为警示",
    margin: (a: number, b: number) => `同比降 ${a} 个百分点为留意，${b} 个为警示`,
    receivables: (a: number, b: number) => `${a} 天为留意，${b} 天为警示`,
    customers: (a: number, b: number, c: number) => `前五大 ${a}% 为留意，${b}% 或最大一家 ${c}% 为警示`,
    related: "上市后仍持续为留意",
  },
  more: (n: number) => `还有 ${n} 项`, rules: "规则", hideRules: "收起规则", allOf: (n: number) => `全部 ${n} 位`, less: "收起", alsoN: (n: number) => `另投 ${n} 家`, judged: "判断", latest: "最近一期",
  checks: "七项检查", risks: "招股书提到的主要风险", related: "上市后仍持续的关连交易", noRelated: "没有上市后仍持续的关连交易", noChapter: "招股书没有关连交易章节", recent: "最新情况", special: "一次性项目",
  rank: (n: string) => `第 ${n}`, byRank: "排名", share: "份额", self: "本公司", others: "招股书没有写出同行的名字", size: "市场有多大", edge: "它的位置", noRivals: "招股书没有给出排名",
  net: "所得款项净额", uses: "募资用途", holders: "主要股东", before: "发售前", after: "发售后", investors: "基石投资者", amount: "认购金额", ofOffer: "占发售股份", noInvestors: "招股书没有列出基石投资者",
  basis: "计算口径",
  alsoIn: "也投了", only: "在已收录的招股书里只出现这一次", sameName: "法定名称相同", same: "确认是同一家", notSame: "不是", confirmed: "已确认是同一家", split: "已分开，新编号", undo: "撤销", maybe: "可能同属一个集团", indexed: (n: number) => `对照了 ${n} 份 2026 年的招股书`,
  generic: ["利润为什么变化？", "最大的客户是谁？", "募来的钱怎么花？"], ask: "问这份招股书", send: "提问", stop: "停止", thinking: "正在找相关页", writing: "正在看", fold: "收起", askOff: "在 Claude 里登录后打开，才能问新问题。下面几个可以直接看。", noAnswer: "没有答出来", noProof: "没有核对到原文",
  proof: (n: number, ok: number, all: number) => `${n} 处引用都在原文找到，${ok === all ? `${all} 项加总全部吻合` : `${all} 项加总中有 ${all - ok} 项不吻合`}`,
  dropped: (n: number) => `${n} 条没有找到原文，已去掉`,
  reading: "正在读", read: (n: number, all: number) => `${n} / ${all} 页`, found: (n: number) => `${n} 个章节`,
  company: "公司", pagesN: "页数", chaptersN: "章节", cost: "费用", about: (s: string) => `约 ${s}`, costHint: "按 API 价估算。演示版用你自己的 Claude 额度。", agree: "同意并开始", cancel: "换一份",
  badPdf: "这个文件打不开", noText: "这份 PDF 是扫描件，读不到文字", noChapters: "没有找到章节，不像港股招股书", needClaude: "在 Claude 里登录后打开这个页面，才能分析新的招股书。示例可以直接看。",
  wait: "排队", running: "分析中", failed: "没有成功", retry: "再试一次", denied: "没有得到使用 Claude 的许可", limited: "请求太多，过一会儿再试", empty: "招股书没有披露",
  live: "刚刚分析", kindOf: "公司",
};
export type Words = typeof zh;

const en: Words = {
  name: "Prospectus Assistant",
  other: "中文", otherTitle: "切换到中文",
  views: { company: "What is it?", earns: "How does it earn?", results: "How well?", watch: "What to watch?", rivals: "Against whom?", money: "Whose money?" },
  steps: ["Add a prospectus", "See the cost, then agree", "Click any figure to see its page", "Have a question? Just ask"],
  stepNo: (i, t) => `Step ${i}: ${t}`, readingIt: "Reading the prospectus", opening: "Opening", tryIt: "Try the figures on the left", start: "Start",
  next: "Next", skip: "Skip", again: "Show the intro again", pick: "Choose a prospectus", samples: "The samples are already analysed. Open one to look around.",
  drop: "Add a PDF", dropHint: "or click to choose a file", dropHere: "Drop it here", pages: (n) => `${n} pages`,
  legal: "An aid for analysis. Not investment advice.",
  change: "Switch", nextQ: "Next", page: (n) => `Page ${n}`, printed: (s) => `printed ${s}`,
  source: "The filing", back: (n) => `Back to page ${n}`, near: "Reset", whole: "Whole page", zoom: "Zoom in", close: "Close", prev: "Previous page", nextPage: "Next page", chapters: "Chapters", official: "Official PDF", also: (n) => `also uses page ${n}`,
  loadingPage: "Reading this page", pageFail: "This page did not open. The passage reads:", openFail: "This did not open. Please reload.",
  year: (y) => y,
  rev: "Revenue", gm: "Gross margin", np: "Net profit", loss: "Net loss", ocf: "Operating cash flow", points: "pts",
  pl: { revenue: "Revenue", cost: "Cost of sales", gross_profit: "Gross profit", rnd: "R&D", selling: "Selling", admin: "Administrative", operating_profit: "Operating profit", finance_costs: "Finance costs", profit_before_tax: "Profit before tax", tax: "Income tax", profit: "Net profit", profit_owners: "Attributable to owners" },
  bs: { cash: "Cash", receivables: "Receivables", inventories: "Inventories", current_assets: "Current assets", noncurrent_assets: "Non-current assets", total_assets: "Total assets", borrowings_current: "Short-term borrowings", borrowings_noncurrent: "Long-term borrowings", current_liabilities: "Current liabilities", noncurrent_liabilities: "Non-current liabilities", total_liabilities: "Total liabilities", total_equity: "Total equity" },
  cf: { operating: "Operating cash flow", investing: "Investing cash flow", financing: "Financing cash flow", capex: "Capital expenditure", cash_end: "Cash at period end" },
  ratio: { growth: "Revenue growth", gross_margin: "Gross margin", net_margin: "Net margin", roe: "Return on equity", liabilities: "Liabilities to assets", receivable_days: "Receivable days", inventory_days: "Inventory days", current_ratio: "Current ratio", gearing: "Gearing ratio" },
  adjusted: "Adjusted net profit (non-IFRS)",
  tabs: { pl: "Income", bs: "Balance sheet", cf: "Cash flow", ratios: "Ratios" },
  unit: (cur) => `In ${cur} million`, unitOf: { RMB: "RMB", HKD: "HK$", USD: "US$" },
  own: "* Calculated from printed figures. All others are printed in the filing.",
  unaudited: "unaudited",
  up: "up", down: "down", narrowed: "narrower by", widened: "wider by", turnedLoss: "turned to a loss", turnedProfit: "turned to a profit", turnedNeg: "turned negative", turnedPos: "turned positive",
  offer: { price: "Offer price", shares: "Offer shares", net_proceeds: "Net proceeds", listing_date: "Listed", soon: "Expected listing", price_date: "Pricing", apply_until: "Applications close" },
  per: "share",
  products: "By product", regions: "By region", customers: "Customers", suppliers: "Suppliers", top5: "Five largest", top1: "Largest", charge: "How it charges", ofRevenue: "of revenue", ofPurchases: "of purchases",
  flag: { loss: "Losses", cash: "Operating cash flow", equity: "Net assets", margin: "Gross margin", receivables: "Receivable days", customers: "Five largest customers", related: "Connected transactions" },
  level: { high: "Warning", watch: "Watch", clear: "Clear", unknown: "No data" },
  rule: {
    loss: "Warning: loss in the latest year. Watch: loss in the latest period.", cash: "Warning: outflow in the latest year. Watch: outflow in the latest period.", equity: "Warning: negative at the latest date.",
    margin: (a, b) => `Watch: down ${a} pts on the year. Warning: ${b} pts.`,
    receivables: (a, b) => `Watch: ${a} days. Warning: ${b} days.`,
    customers: (a, b, c) => `Watch: ${a}%. Warning: ${b}%, or ${c}% from one customer.`,
    related: "Watch: continues after listing.",
  },
  more: (n) => `${n} more`, rules: "Rules", hideRules: "Hide rules", allOf: (n) => `Show all ${n}`, less: "Show fewer", alsoN: (n) => `in ${n} other${n > 1 ? "s" : ""}`, judged: "Result", latest: "Latest period",
  checks: "Seven checks", risks: "Main risks in the filing", related: "Connected transactions that continue", noRelated: "No connected transactions continue after listing", noChapter: "The filing has no chapter on connected transactions", recent: "Latest news", special: "One-off items",
  rank: (n) => `No. ${n}`, byRank: "Rank", share: "Share", self: "this company", others: "The filing does not name the rivals", size: "How big is the market", edge: "Where it stands", noRivals: "The filing gives no ranking",
  net: "Net proceeds", uses: "Use of proceeds", holders: "Main shareholders", before: "Before", after: "After", investors: "Cornerstone investors", amount: "Amount", ofOffer: "of offer", noInvestors: "The filing lists no cornerstone investors",
  basis: "Basis",
  alsoIn: "Also in", only: "Appears only here among the filings on record", sameName: "same legal name", same: "Same investor", notSame: "Not the same", confirmed: "Confirmed as the same", split: "Separated, new ID", undo: "Undo", maybe: "May belong to one group", indexed: (n) => `Checked against ${n} prospectuses from 2026`,
  generic: ["Why did profit change?", "Who is the largest customer?", "How will the money be spent?"], ask: "Ask this prospectus", send: "Ask", stop: "Stop", thinking: "Finding the pages", writing: "Reading", fold: "Close", askOff: "Open this page signed in to Claude to ask new questions. These are ready to read.", noAnswer: "No answer came back", noProof: "not found in the filing",
  proof: (n, ok, all) => `All ${n} references found in the filing. ${ok === all ? `All ${all} sums agree` : `${all - ok} of ${all} sums do not agree`}`,
  dropped: (n) => `${n} removed for lack of proof`,
  reading: "Reading", read: (n, all) => `${n} of ${all} pages`, found: (n) => `${n} chapters`,
  company: "Company", pagesN: "Pages", chaptersN: "Chapters", cost: "Cost", about: (s) => `about ${s}`, costHint: "Estimated at API prices. This demo runs on your own Claude plan.", agree: "Agree and start", cancel: "Choose another",
  badPdf: "This file does not open", noText: "This PDF is a scan without text", noChapters: "No chapters found. This does not look like a Hong Kong prospectus.", needClaude: "Open this page signed in to Claude to analyse a new prospectus. The samples work without it.",
  wait: "Waiting", running: "Working", failed: "Did not work", retry: "Try again", denied: "Permission to use Claude was not given", limited: "Too many requests. Try again in a while.", empty: "Not disclosed in the filing",
  live: "just analysed", kindOf: "company",
};
export const words: Record<Lang, Words> = { zh, en };

/** Chapter names for the source header. */
const CH: Record<ChapterKey, [string, string]> = {
  cover: ["封面", "Cover"], timetable: ["预期时间表", "Expected timetable"], contents: ["目录", "Contents"], summary: ["概要", "Summary"], definitions: ["释义", "Definitions"], glossary: ["技术词汇", "Glossary"],
  forward: ["前瞻性陈述", "Forward-looking statements"], risk: ["风险因素", "Risk factors"], waivers: ["豁免", "Waivers"], about: ["关于本招股书", "About this prospectus"], parties: ["参与各方", "Parties"], corporate: ["公司资料", "Corporate information"],
  industry: ["行业概览", "Industry overview"], regulation: ["监管概览", "Regulatory overview"], history: ["历史及公司架构", "History and structure"], business: ["业务", "Business"], controlling: ["与控股股东的关系", "Controlling shareholders"],
  connected: ["关连交易", "Connected transactions"], directors: ["董事及高管", "Directors and management"], shareholders: ["主要股东", "Substantial shareholders"], capital: ["股本", "Share capital"], financial: ["财务资料", "Financial information"],
  proceeds: ["未来计划及募资用途", "Use of proceeds"], cornerstone: ["基石投资者", "Cornerstone investors"], underwriting: ["承销", "Underwriting"], structure: ["全球发售架构", "Structure of the offering"], apply: ["如何申请", "How to apply"],
  accountants: ["会计师报告", "Accountants' report"], interim: ["中期财务资料", "Interim financial information"], proforma: ["备考财务资料", "Pro forma information"], forecast: ["盈利预测", "Profit forecast"], property: ["物业估值", "Property valuation"],
  statutory: ["法定及一般资料", "Statutory information"], documents: ["送呈文件", "Documents delivered"], appendix: ["附录", "Appendix"], other: ["其他", "Other"],
};
const MORE: [RegExp, string, string][] = [
  [/back cover/i, "封底", "Back cover"], [/articles of association|constitution/i, "公司章程概要", "Articles of association"], [/taxation/i, "税项及外汇", "Tax and foreign exchange"],
  [/(legal|laws?) and regulat/i, "主要法律及监管规定", "Laws and regulations"], [/usm regime/i, "无纸化证券安排", "Uncertificated securities"],
];
/** The name of a chapter in the reader's language. Titles without a rule stay as printed, in sentence case. */
export const chapterTitle = (c: { key: ChapterKey; title: string }, lang: Lang) => {
  if (c.key !== "other" && c.key !== "appendix") return CH[c.key][lang === "zh" ? 0 : 1];
  const m = MORE.find(([re]) => re.test(c.title));
  return m ? m[lang === "zh" ? 1 : 2] : /[a-z]/.test(c.title) ? c.title : c.title[0] + c.title.slice(1).toLowerCase().replace(/(?<=^ppendix )[ivx]+[a-c]?\b/, (x) => x.toUpperCase());
};
