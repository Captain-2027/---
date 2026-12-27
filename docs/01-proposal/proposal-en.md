# Product Proposal: Prospectus Analysis Assistant

Dec 21, 2026 · @Daniel

## Problem Statement

IPO prospectuses are the single most important source of facts about a company going public, but they are too long to read under real time pressure. A typical Hong Kong or A-share prospectus runs several hundred pages, and annual reports are not much shorter. Investors usually have only days between the prospectus being published and the subscription deadline to decide whether to participate.

Today, reading one well takes an experienced analyst one to three full days. The work is mostly manual: finding the financial tables, copying numbers into a spreadsheet, scanning the risk factors, and checking related-party deals and use of proceeds. Generic chatbots help little, because they cannot reliably handle a 500-page PDF, they mix up numbers across years, and they rarely show where a claim came from.

This matters because the cost of missing something is real money. Retail investors, who are a large share of IPO subscribers in China and Hong Kong, mostly skip the prospectus and rely on news or social media. Junior analysts and students spend most of their time on extraction instead of judgment.

A second, less visible gap is **investor data**. Every Hong Kong prospectus names its cornerstone investors and their commitments, yet no tool tracks them systematically. The same investor appears under different names across filings (a parent group, a subsidiary, a specific fund), and HKEXnews is hard to scrape. As a result, an ECM banker or analyst cannot search one investor and see its full cornerstone history, which is exactly what investor targeting needs.

**Our goal:** an assistant that turns a prospectus or annual report PDF into a structured, source-cited analysis in minutes, and that records every company and investor it reads under a consistent identity, so the data becomes searchable over time.

## Target User

We serve two groups who both need fundamental analysis of Hong Kong and A-share companies. **Finance professionals** come first, because they feel the pain daily and drive the long-term investor database. **Retail investors** doing their own fundamental research are the second group and the larger market.

| User | Context | Goals | Needs from the tool |
| --- | --- | --- | --- |
| Analyst (equity research, buy-side, PE/VC) | Covers several IPOs and results seasons; writes first-pass memos | Cut first-read time from days to hours; never miss a red flag | Accurate financial tables, comparable-company table, cited sources |
| ECM banker / BD | Plans cornerstone and anchor outreach for new HK deals | Know which investors backed similar deals before | Search an investor and see its past disclosed commitments |
| Retail investor | Decides whether to subscribe to an IPO or buy a listed stock; reads Chinese or English | Understand the business, numbers and risks without reading 500 pages | Plain-language summary, price chart and news, Q&A in their language |

All three share one need: **answers they can trust and verify**. Every number and claim in the output must link back to the page it came from.

## Initial Business / Use Case Context

**Setting.** A user downloads a prospectus from HKEXnews and uploads it. Within minutes they get a dashboard with the business model, key financials, risks, competitors and the disclosed investors. They can keep asking follow-up questions, and every answer points to the original page.

**Value for users.**

- **Time saved:** first-pass review drops from an estimated 1 to 3 days to under 1 hour.
- **Fewer misses:** a fixed checklist (business model, financials, risk factors, related-party transactions, customer concentration, use of proceeds, shareholding) is applied to every filing.
- **Trust:** each extracted number and claim carries a page citation, so users can check it in one click.
- **Investor targeting:** every upload adds each disclosed investor and its amount to a growing database, so ECM teams can see who backed which deals.

**Long-term vision: an investor database built in from day one.** From working in equity capital markets, we saw that investment banks need a searchable database of every HK IPO’s disclosed investors, combined with their own order book and roadshow records, to support shareholder analysis and investor targeting. Such efforts tend to stall for two reasons: investor names were never given a consistent identity, and HKEXnews data is hard to collect at scale. We avoid both problems from the start. Each time a prospectus is uploaded, the system extracts the issuer and every named investor and links them to a stable ID, including the group entity and its subsidiaries or funds. Over time this becomes a clean dataset that supports search and filtering, which is hard to build after the fact.

**Business model (initial).** Freemium for individual investors, and a paid professional tier for analysts and ECM teams with the investor database, comparisons and export. Existing terminals (Wind, Bloomberg, Capital IQ) offer structured data but little document-level reasoning and no clean cornerstone history.

**Initial scope.** Hong Kong prospectuses in English first; A-share filings and annual reports follow in phase 2. The product is an analysis aid, not investment advice, and it says so in the UI.

## Planned Features

**MVP (must-have).** The first version covers Hong Kong prospectuses in English.

1. **Prospectus upload and parsing.** Upload a prospectus PDF of several hundred pages; extract text and tables, split by chapter, and index for search.
2. **Business model breakdown.** How the company makes money: products, revenue mix by segment and region, key customers and suppliers, competitive position.
3. **Core financial metrics.** Three-year income statement, balance sheet and cash flow in clean tables, with derived ratios (growth, gross and net margin, ROE, debt ratio).
4. **Risk points.** Summarize the risk factors and flag common issues: customer concentration, related-party transactions, falling margins, high receivables, negative operating cash flow.
5. **Competitors.** List the competitors and peers named in the prospectus's industry chapter.
6. **Cited follow-up Q&A.** Ask questions in Chinese or English; every answer cites page numbers and shows the source passage.
7. **Investor tagging at ingest.** On every upload, extract the issuer and every investor the documents disclose by name, with the amount committed (in practice mostly cornerstone investors), and give each a stable ID. Users confirm or correct a match.

**Stretch (nice-to-have)**

- **Market panel:** price chart and live quote for the listed company.
- **Valuation comparison:** comparable companies with valuation multiples side by side.
- **Investor groups:** link each investor to its parent group, subsidiaries and funds.
- **Investor search:** search one investor and see every past disclosed commitment, with deal size, sector and date.
- **Phase 2:** A-share prospectuses and annual reports; batch backfill of past HK prospectuses; export to a PDF memo.

**Core user flow**

```mermaid
flowchart LR
  A[Upload prospectus PDF] --> B[See page count and estimated cost]
  B --> C[Click Approve]
  C --> D[Dashboard: business, financials, risks, competitors]
  D --> E[Click a number to open its source page]
  D --> F[Ask follow-up questions with citations]
  D --> G[Confirm tagged investors]
```

## AI Tool Usage Plan

We will use AI tools at every stage, and keep a short log of what worked and what did not for the Alpha reflection and final report.

- **Code generation and refactoring:** Claude Code as the main coding agent for the backend (PDF parsing pipeline, extraction prompts, API) and frontend components. We will keep a CLAUDE.md with project conventions so the agent stays consistent, and use it for larger refactors with human review of every diff.
- **Automated testing:** have the agent write unit tests for parsing and ratio calculations, plus an evaluation set of 5 to 10 real prospectuses with hand-checked numbers. The eval set measures extraction accuracy and citation correctness on every change.
- **Code review and quality assurance:** AI review on every pull request (Claude Code review in GitHub) for bugs and security issues, followed by a human review from the other teammate before merge. Linting and type checks run automatically.
- **UI/UX prototyping:** generate quick clickable prototypes of the upload page and dashboard with AI (Claude artifacts or v0), test them with 3 to 5 target users, then build the chosen design.
- **CI/CD and deployment automation:** use AI to write GitHub Actions workflows (lint, test, eval, deploy) and deployment configs. Every merge to main deploys automatically to a staging URL.
