import { test } from "node:test";
import assert from "node:assert/strict";
import { pick, statementPages } from "../src/core/select.ts";
import type { Chapter } from "../src/core/types.ts";
import { page } from "./helpers.ts";

const rows = (n = 5) => Array.from({ length: n }, (_, i) => `Line ${i}  1,234,${100 + i}  2,345,${200 + i}  3,456,${300 + i}`);
const ch = (key: Chapter["key"], from: number, to: number): Chapter => ({ key, title: key, from, to });

test("the three statements are found however their headings are set", () => {
  const pages = [
    page(1, "APPENDIX I", "consolidated statements of financial position of the Group as at December 31, 2025", ...rows()),
    page(2, "APPENDIX I", "Preparation of Historical Financial Information", "Set out below is the Historical Financial Information.", "a", "b", "c", "d", "e", "CONSOLIDATED STATEMENTS OF PROFIT OR LOSS", ...rows()),
    page(3, "APPENDIX I", "CONSOLIDATED   STATEMENTS   OF   FINANCIAL   POSITION", ...rows()),
    page(4, "APPENDIX I", "STATEMENTS OF FINANCIAL POSITION OF THE COMPANY", ...rows()),
    page(5, "APPENDIX I", "CONSOLIDATED STATEMENTS OF CASH FLOWS", ...rows()),
    page(6, "APPENDIX I", "NOTES TO THE HISTORICAL FINANCIAL INFORMATION", ...rows()),
  ];
  assert.deepEqual(statementPages(pages, [ch("accountants", 1, 6)]).map((p) => p.n), [2, 3, 5]);
});

test("a group and a company printed side by side under one heading count", () => {
  const pages = [page(1, "APPENDIX I", "STATEMENTS OF FINANCIAL POSITION", "The Group  The Company", ...rows()), page(2, "APPENDIX I", "1. General information", ...rows())];
  assert.deepEqual(statementPages(pages, [ch("accountants", 1, 2)]).map((p) => p.n), [1]);
});

test("revenue tables are found in every wording, and each topic keeps its place", () => {
  const total = "Total  2,026,120  100.0  2,561,117  100.0";
  const pages = [
    page(1, "The following table sets forth our revenue breakdown by business line for the periods indicated:", total),
    page(2, "The following table sets forth our revenue by city tier:", total),
    page(3, "The following table sets forth a breakdown of our revenue by geographical region:", total),
    page(4, "Our five largest customers accounted for 36.4%, 35.1% and 33.0% of our total revenue."),
    page(5, "Purchases from our five largest suppliers accounted for 47.5% of our total purchases."),
    page(6, "Our employees enjoy a canteen."),
    ...Array.from({ length: 9 }, (_, i) => page(7 + i, "a breakdown of our revenue by product type", total)),
  ];
  const got = pick("revenue", pages, [ch("business", 1, 15)]).pages.map((p) => p.n);
  for (const n of [1, 2, 3, 4, 5]) assert.ok(got.includes(n), `page ${n}`);
  assert.ok(!got.includes(6));
});

test("over budget, the least relevant pages go and the order stays", () => {
  const filler = Array.from({ length: 60 }, () => "words about the industry in general and nothing else at all ".repeat(2));
  const pages = Array.from({ length: 30 }, (_, i) => page(i + 1, i === 25 ? "Company A ranks first with a market share of 20.1%, ahead of its competitors" : "Overview", ...filler));
  const p = pick("market", pages, [ch("industry", 1, 30)]);
  assert.ok(p.dropped > 0 && p.chars <= 120_000);
  assert.ok(p.pages.some((x) => x.n === 26));
  assert.deepEqual(p.pages.map((x) => x.n), p.pages.map((x) => x.n).sort((a, b) => a - b));
});

const got = (task: Parameters<typeof pick>[0], pages: ReturnType<typeof page>[], ...c: Chapter[]) => pick(task, pages, c).pages.map((p) => p.n);

test("the profile reads the sponsor, the code at home and the size of the company wherever they stand", () => {
  const pages = [
    page(1, "GLOBAL OFFERING"), page(2, "OVERVIEW", "We make phones."), page(3, "OFFERING STATISTICS", "Market capitalization of our Shares  HK$76,531 million"),
    page(4, "In this Prospectus the following expressions have the meanings set out below."), page(5, "A Share(s)", "listed on the Shanghai Stock Exchange (stock code: 688036)"),
    page(6, "DIRECTORS", "Name  Address"), page(7, "PARTIES INVOLVED", "Sole Sponsor", "Some Capital Limited"),
    page(8, "OUR HISTORY"), page(9, "The A Shares and H Shares held by them count towards the public float."), page(10, "OUR BUSINESS"),
  ];
  const c = [ch("cover", 1, 1), ch("summary", 2, 3), ch("definitions", 4, 5), ch("parties", 6, 7), ch("history", 8, 9), ch("business", 10, 10)];
  assert.deepEqual(got("profile", pages, ...c), [1, 2, 3, 5, 7, 8, 9, 10]);
});

test("the risks read the amounts and the class of connected transactions, not the whole chapter", () => {
  const pages = [
    page(1, "OUR RISKS"), page(2, "CONNECTED TRANSACTIONS", "The table below lists our agreements."), page(3, "Reasons for the transactions, told at length."), page(4, "More reasons."), page(5, "The proposed annual caps are RMB12.0 million and RMB15.0 million."),
    page(6, "Background of the parties."), page(7, "More background."), page(8, "The following transactions are non-exempt continuing connected transactions."), page(9, "Views of the directors."),
  ];
  assert.deepEqual(got("risks", pages, ch("risk", 1, 1), ch("connected", 2, 9)), [1, 2, 5, 8]);
  // without amounts the opening pages stand in
  assert.deepEqual(got("risks", pages.map((p) => (p.n === 5 ? page(5, "No amounts here.") : p)), ch("risk", 1, 1), ch("connected", 2, 9)), [1, 2, 3, 4, 5, 8]);
});

test("the deal reads who owns the company before and after, and what the last investors before the offering paid", () => {
  const holders = Array.from({ length: 8 }, (_, i) => `Holder ${i}  1,000,000  ${10 - i}.00%  1,000,000  ${9 - i}.00%`);
  const pages = [
    page(1, "OUR HISTORY", "We were founded in 2006."), page(2, "Discount to the Offer Price  12.0%  34.5%"), page(3, "The shares are subject to a lock-up of twelve months."), page(4, "A page about awards."),
    page(5, "CAPITALIZATION", "As of the Latest Practicable Date  Immediately following completion of the Global Offering", ...holders), page(6, "USE OF PROCEEDS"), page(7, "A page about the founder, who controls us.", "Our founder"),
  ];
  const c = [ch("history", 1, 5), ch("proceeds", 6, 6), ch("directors", 7, 7)];
  assert.deepEqual(got("deal", pages, ...c), [2, 3, 5, 6, 7]);
});

test("customers and suppliers listed one by one are read up to the latest period, with the notes that follow", () => {
  const list = (who: string) => ["A", "B", "C", "D", "E"].map((x, i) => `${i + 1}  ${who} ${x}  107,${100 + i}  1${i}.6  Panels  2019`);
  const pages = [
    page(1, "OUR BUSINESS"), page(2, "FY2023", ...list("Customer")), page(3, "FY2024", ...list("Customer")), page(4, "FY2025", ...list("Customer")), page(5, "(1) Customer E is owned as to 40% by our founder."),
    page(6, "A page about awards."), page(7, "FY2025", ...list("Supplier")), page(8, "Supplier A is a company that has 5 plants.", "Supplier B is one that has 6.", "Supplier C was founded in 1990."), page(9, "More about awards."),
  ];
  assert.deepEqual(got("revenue", pages, ch("business", 1, 9)), [2, 3, 4, 5, 7, 8]);
});

test("a cause is found although a figure with a point stands before it; leases do not count as breaches", () => {
  const pages = [
    page(1, "OUR RISKS"),
    page(2, "Our net cash used in operating activities was RMB36.5 million, primarily due to an increase in inventories of RMB12.4 million."),
    page(3, "We operated the plant without the required permits, which represented 12.5% of our production capacity."),
    page(4, "We may be fined for leases that are not registered, up to RMB10,000 for each lease."),
    page(5, "We accept payments through third-party payment platforms."), page(6, "Third-party payments made up 38.2% of our revenue."), page(7, "A page about awards."),
  ];
  assert.deepEqual(got("risks", pages, ch("risk", 1, 1), ch("business", 2, 7)), [1, 2, 3, 6]);
});

test("the profile reads the full table in which the company is ranked, not every table of the industry", () => {
  const table = (...names: string[]) => names.map((n, i) => `${i + 1}  ${n}  1,${100 - i}  ${20 - i}.1%`);
  const pages = [
    page(1, "OUR BUSINESS"), page(2, "MARKET SIZE"), page(3, "Global makers", ...table("Company A", "Company B", "Our Company", "Company C")), page(4, "Panel makers", ...table("Company D", "Company E", "Company F")),
  ];
  assert.deepEqual(got("profile", pages, ch("business", 1, 1), ch("industry", 2, 4)), [1, 3]);
});

test("the statements come with the page that says how a ratio is worked out", () => {
  const pages = [
    page(1, "KEY FINANCIAL RATIOS", "Gearing ratio  12.4%  14.0%"), page(2, "A page about tax."), page(3, "Gearing ratio is calculated as total debt divided by total equity."),
    page(4, "CONSOLIDATED STATEMENTS OF PROFIT OR LOSS", ...rows()),
  ];
  assert.deepEqual(got("statements", pages, ch("financial", 1, 3), ch("accountants", 4, 4)), [1, 3, 4]);
});

test("the profile reads the price at home, the sales channels and the number of customers", () => {
  const total = "Total  2,026,120  100.0  2,561,117  100.0";
  const pages = [
    page(1, "OUR BUSINESS"), page(2, "A page about awards."), page(3, "A page about canteens."), page(4, "A page about offices."),
    page(5, "Number of new customers  198  153  130  4"), page(6, "The following table sets forth our revenue by sales channel:", "Direct sales  1,900,000  93.8  2,400,000  93.7", total), page(7, "We describe our sales channels here, without figures."),
    page(8, "The Offer Price represents a discount of approximately 50.18% to the prevailing market price of the A Shares."), page(9, "The Domestic Shares will continue to be quoted on the NEEQ."),
  ];
  assert.deepEqual(got("profile", pages, ch("business", 1, 7), ch("structure", 8, 8), ch("history", 9, 9)), [1, 2, 3, 5, 6, 8, 9]);
});

test("the statements come with the margin of every period and with an impairment that jumped", () => {
  const pages = [
    page(1, "Gross profit margin", "Total  490,000  100.0  370,000  100.0  447,000  100.0"), page(2, "Gross Profit and Gross Profit Margin", "Software  180,000  60.1  150,000  58.0  190,000  61.2", "Total  256,000  52.3  178,000  48.2  236,000  52.8"),
    page(3, "Our impairment losses on receivables increased from RMB13.2 million in 2024 to RMB43.7 million in 2025."), page(4, "A page about tax."),
  ];
  assert.deepEqual(got("statements", pages, ch("financial", 1, 4)), [2, 3]);
});

test("the risks read the section on breaches to its end, and results after the last audited period", () => {
  const pages = [
    page(1, "OUR RISKS"), page(2, "A page about awards."), page(3, "Insurance", "Non-compliance", "We ran the show without a permit."), page(4, "The authority confirmed that there will be no penalty."), page(5, "A page about canteens."),
    page(6, "Unaudited Pro Forma Financial Information for the period"), page(7, "Summary of Unaudited Financial Statements for the Six Months Ended June 30, 2026"),
  ];
  assert.deepEqual(got("risks", pages, ch("risk", 1, 1), ch("business", 2, 5), ch("financial", 6, 7)), [1, 3, 4, 7]);
});

test("the risks read the tables below the heading of unaudited results, and the page between two chosen ones", () => {
  const pages = [
    page(1, "OUR RISKS"), page(2, "A page about taxes."), page(3, "A page about dividends."),
    page(4, "Summary of Unaudited Financial Statements for the Six Months Ended June 30, 2026"), page(5, "Six months ended June 30, (unaudited)", "Revenue  1,234,567  1,345,678"), page(6, "Net cash used, six months ended June 30, unaudited  155,900"), page(7, "Rule 13.13 of the Listing Rules"),
    page(8, "CONNECTED TRANSACTIONS"), page(9, "Proposed annual caps of RMB12.0 million."), page(10, "The amounts paid so far are told here."), page(11, "Proposed annual caps of RMB15.0 million."), page(12, "Views of the directors."), page(13, "Views of the sponsor."),
  ];
  assert.deepEqual(got("risks", pages, ch("risk", 1, 1), ch("financial", 2, 7), ch("connected", 8, 13)), [1, 4, 5, 6, 8, 9, 10, 11]);
});

test("over budget, the pages of the risk chapter without a figure go first", () => {
  const filler = Array.from({ length: 60 }, () => "words about the economy in general and nothing else at all ".repeat(2));
  const pages = Array.from({ length: 40 }, (_, i) => page(i + 1, "RISK FACTORS", i > 19 && i % 4 === 0 ? "We lost RMB12.0 million, 7.5% of our revenue, against RMB3.0 million, 2.1%, a year before." : "We may lose money.", ...filler));
  const p = pick("risks", pages, [ch("risk", 1, 40)]), n = p.pages.map((x) => x.n);
  assert.ok(p.dropped > 0 && p.chars <= 190_000);
  for (const x of [21, 25, 29, 33, 37]) assert.ok(n.includes(x), `page ${x}`);
  // among the others, what the company puts first stays
  assert.ok(n.includes(1) && !n.includes(40));
});

test("a duty to buy partners out is read where it is agreed and where its amount stands", () => {
  const pages = [
    page(1, "OUR RISKS"), page(2, "A page about awards."), page(3, "We are contractually obliged to acquire the equity interests held by Media Co. before January 31, 2030."), page(4, "A page about offices."),
    page(5, "A page about taxes."), page(6, "Redemption liability arises from a put option.", "Redemption liability, non-current portion  -  25,000  47,620  47,740"), page(7, "A page about canteens."),
  ];
  assert.deepEqual(got("risks", pages, ch("risk", 1, 1), ch("history", 2, 4), ch("financial", 5, 7)), [1, 3, 6]);
});

test("the deal reads who stands behind the funds, the combined stake and the year in which nobody may sell", () => {
  const pages = [
    page(1, "Discount to the Offer Price  12.0%  34.5%"), page(2, "Information about our Pre-IPO Investors", "Fund One is a limited partnership."), page(3, "Its largest partner is a state body."), page(4, "A page about awards."),
    page(5, "Shares issued before the Listing shall not be transferred within one year from the Listing Date."), page(6, "Our Controlling Shareholders will together hold 67.49% of our shares."), page(7, "Our shares may fall in price."),
  ];
  assert.deepEqual(got("deal", pages, ch("history", 1, 4), ch("capital", 5, 5), ch("risk", 6, 7)), [1, 2, 3, 5, 6]);
});
