# Technical Spec: Prospectus Analysis Assistant

Dec 21, 2026, first draft by Daniel · revised Dec 27, 2026 by Yunnie after the demo was built

## Business Context Summary

We turn a several-hundred-page Hong Kong prospectus (English first) into a structured, page-cited analysis in under 10 minutes, and record every issuer and investor under a stable ID.

**Problem.** A careful first read of one prospectus takes an analyst 1 to 3 days, mostly spent copying tables and scanning risk factors. Generic chatbots mix up years and rarely cite pages. Cornerstone and other named investors appear under inconsistent names across filings, so no one can search an investor’s history.

**Users.** Finance professionals first (equity analysts, buy-side and PE/VC, ECM bankers), retail investors doing fundamental research second.

**Success metrics (MVP targets, measured on a hand-checked eval set: 5 filings in the Alpha stage, 10 later; Claude pre-labels and a person checks every row).** The last column is what the demo shows so far; those checks were made by a second Claude against the pages, not by a person.

| Metric | Target | How we measure | Demo so far |
| --- | --- | --- | --- |
| Time to first full analysis | under 10 min for a 500-page PDF | From adding the PDF to all six sections ready | Reading the PDF takes 2 to 3 s; the Claude calls are not timed yet |
| Financial figure accuracy | 98% of extracted figures match the filing | Eval set, about 60 figures per filing | 6 wrong figures or facts in about 1,600 items, on 7 filings outside the samples |
| Citation correctness | 95% of cited pages contain the claim | Eval set plus spot checks of Q&A answers | An item whose quote is not on its page is not shown; a figure its pages do not print is marked red |
| Q&A page selection | for 90% of questions, the answer page is among the pages sent to Claude | 30 questions on 2 filings, drafted by Claude and reviewed by a person (half Chinese, half English) | Not measured |
| Investor entity matching | 90% precision, 85% recall on cornerstone names | Hand-labelled investor list per HK filing | 137 investors from 24 filings on record; not measured |
| User time saved | first-pass review cut from 1 to 3 days to under 1 hour | 5 to 8 pilot users, before and after | Not measured |
| Engagement | 40% of pilot users upload a second filing within 2 weeks | Product analytics | Not measured |
| Cost per filing | under US$1.50 in model spend | API usage logs | About US$0.50 at list prices, estimated from the text length of 34 filings |

## Architecture

Code does the reading and the checking. Claude is called for the six questions and for follow-up questions, and nothing it returns is shown before code has found it on the page.

![System architecture: Claude is called in three places; code reads the PDF and proves every answer](architecture.png)

**How one filing is analysed**

1. **Read** (in the browser, 2 to 3 s for 450 to 500 pages). pdf.js gives every word with its position. Tables printed sideways are turned upright. The Definitions chapter gives the Chinese and English names.
2. **Find pages.** The PDF’s bookmarks give the chapters and title rules give each its kind; no model is needed. Rules then pick the pages for each of the six tasks, at most 190,000 characters each. They were measured on 34 filings.
3. **Approve.** The page shows the estimated cost. Nothing is sent before the user clicks Approve.
4. **Ask.** Six tasks: company, revenue, statements, risks, market, deal. Each returns JSON in Chinese and English, where every item carries a page and a word-for-word quote.
5. **Prove.** Code looks for each quote and each table row on its page, by the position of the words. What is not found is dropped. A figure in a sentence that its pages do not print stays and is marked red. Parts must add up to their totals.
6. **Calculate.** Ratios (the printed one first), 11 checks with fixed limits, the headline of each section and the investor IDs come from code. The limits and definitions are working values until Daniel has reviewed them: [`finance-review.md`](../03-demo/finance-review.md).

**A follow-up question** goes to a small model first, which names the chapters and the words to look for; code picks the pages; Claude answers from them with a page and quote for each fact; code proves the quotes the same way.

## Demo and Production

The demo (`apps/demo`) runs the whole flow without a server. The production column is decided (Dec 27, Yunnie, STATUS #16) and not built yet. It replaces the Python backend, the workers and Redis of the first draft, because the demo showed that the browser can do their work with the same code.

| Layer | Demo (built) | Production (decided, not built yet) | Why |
| --- | --- | --- | --- |
| Frontend | React 18, one page built with esbuild | Next.js on Vercel, same components | Screens and wording are settled in the demo |
| Reading, page selection, proof, ratios | TypeScript in `src/core`, shared by the page and Node scripts | The same files as a package | One implementation, one set of tests |
| PDF | pdf.js for text, positions and page pictures; no OCR | Same | Exact page numbers and positions; HK English prospectuses are text PDFs |
| Server | None | Next.js route handlers; each task is one request, so no job queue | The longest job is a single Claude call; check it against the plan’s time limit |
| Claude | The viewer’s own Claude account, through claude.ai | Anthropic API with a key from Yunnie’s account: Sonnet 5.6 for tasks and answers (US$2 / US$10 per million input / output tokens), Haiku 5.5 to route questions | Half the price of Opus; the key stays on the server |
| Cost control | Estimate and Approve button | Plus a spend cap for each filing | Nothing is billed without a click |
| Storage | Samples beside the page; the reader’s own filings only in their browser | PostgreSQL and Storage on Supabase | One provider for data, files and login |
| Investor IDs | Rules on the full legal name; the user confirms | Same, saved for the workspace | Stable IDs from day one; group links are stretch |
| Vector model | None | None | See the last section |
| Login, errors, usage | None | Supabase Auth; Sentry; one log line per Claude call (tokens, cost, time) | Free tiers |
| Hosting | A private page on claude.ai, or `npm run dev` | US or Singapore region | Hong Kong is not on Anthropic’s supported regions list, and the policy also depends on where users are |
| Market data (stretch) | None | Futu OpenAPI LV1, free real-time HK quotes for overseas users | A redistribution licence is needed before public launch |

## API Design (production)

JSON over HTTPS. All routes require a signed-in user; every filing belongs to that user’s workspace.

| Endpoint | Purpose | Input | Output | Calls Claude |
| --- | --- | --- | --- | --- |
| `POST /filings` | Register a filing after the browser has read it and the user has approved the cost | PDF, its hash, approved cost cap | `filing_id`; the stored analysis if the hash is known | No |
| `POST /filings/{id}/tasks/{task}` | Run one of the six tasks; stops at the cost cap | none | Items with `page`, `quote` and position, and what was dropped | Sonnet 5.6 |
| `GET /filings/{id}` | Everything stored for one filing | none | Six sections, ratios, checks, state of each task | No |
| `GET /filings/{id}/pdf` | The PDF behind the source pages | none | Signed link; pdf.js draws the page and the marks | No |
| `POST /filings/{id}/questions` | Follow-up question (streams) | question, language, earlier turns | Answer with references `[page, quote]`, each proven | Haiku 5.5, then Sonnet 5.6 |
| `GET /investors` | Investors on record | none; name search is stretch | ID, names, past filings with amount and page | No |
| `PATCH /investors/{id}/filings/{filing}` | Confirm or split a match | same or not | ID in force and who confirmed it | No |
| `GET /companies/{id}/market` (stretch) | Market panel | range | Prices | No; Futu OpenAPI |

**Data model (core tables).** `filings` (hash, name, code, chapters), `answers` (filing, task, items, version), `cites` (page, quote, position), `financial_items` (metric, period, value, unit, page), `investors` (canonical name, Chinese name, aliases), `commitments` (filing, investor, amount, shares, page), `matches` (printed name, investor, confirmed by), `questions`.

**External services.** Anthropic API. HKEXnews and CNINFO only as links where users download filings. No news source and no scraping in the MVP.

## Agent Readiness

The repository is set up so that Claude Code can build, test and review most of the product, with humans approving every merge.

- **Where things are:** `CLAUDE.md` holds the working rules, `docs/STATUS.md` the current state and next steps, `docs/03-demo/README.md` the map of the code. An agent that reads these three can take over.
- **One command each:** `npm test` (104 tests, a few seconds), `npm run typecheck`, `npm run samples` (downloads the sample filings, parses them and proves every stored answer), `npm run dev`.
- **Prompts as code:** every prompt is a file in `apps/demo/prompts/`; the shape of each answer is in `src/core/schema.ts`.
- **Test on new filings:** `data/filings.json` lists 34 public filings. A change to a prompt or to the page rules is tried on filings outside the samples, and only rules that hold for every filing are kept. Results of each round are in `docs/03-demo/checks/`.
- **Eval:** the hand-checked set in `eval/` will score figures, citations and investor matching, so an agent can tell whether a change helped.
- **Secrets and data:** API keys only in environment variables; PDFs are downloaded, never committed. Only public filings are used.
- **GitHub workflow:** one branch and one pull request per piece of work. Still to add: GitHub Actions that run the tests on every pull request.

## MVP Decisions and Feature Priorities

The MVP runs on the smallest budget that proves the core flow; broad user demand comes later. It covers Hong Kong English prospectuses only. Investor tracking covers every investor the documents name, with the amount committed; in practice these are mostly cornerstone investors.

- **Dec 21, Daniel:** estimated cost first, then Approve; market data only from free sources and later moved to stretch; no news; services that call Claude run in a US or Singapore region, and pilot users are recruited in the US.
- **Dec 22, Yunnie:** Sonnet 5.6 instead of 5.5 at the same price; the API key comes from Yunnie’s account; no OCR and no vector model in the MVP; files on Supabase Storage.
- **Dec 26, Yunnie:** takes over the project; the demo comes first and needs no deployment; basic needs first, the rest in phase 2.
- **Dec 27, Yunnie:** production is all TypeScript (Next.js and Supabase), without the Python backend, the workers and Redis of the first draft.

**Feature priorities.** Metrics Mover: lifts a business metric. Customer Request: users asked for it, and it keeps their trust. Delight: users did not know to ask for it.

| Feature | Type | Phase | In the demo |
| --- | --- | --- | --- |
| Upload, parse and core financials with page citations | Metrics Mover | MVP | Yes |
| Business model and risk summary | Metrics Mover | MVP | Yes |
| Cited follow-up Q&A | Metrics Mover | MVP | Yes |
| Cornerstone investor extraction with stable IDs (user confirms merges) | Metrics Mover | MVP | Yes |
| Cost estimate and Approve button | Customer Request | MVP | Yes |
| Click any number to open its source page, highlighted | Delight | MVP | Yes |
| Competitors named in the filing’s industry chapter | Customer Request | MVP | Yes |
| Automatic warning when totals do not add up | Delight | MVP | Yes |
| Comparable-company valuation multiples | Customer Request | Stretch | |
| Market panel (price chart, live HK quote) | Customer Request | Stretch | |
| Investor group, subsidiary and fund links | Metrics Mover | Stretch | |
| Investor search across past cornerstone deals | Metrics Mover | Stretch | |
| A-share prospectuses and annual reports | Metrics Mover | Later | |
| News feed | Customer Request | Later | |

**Data trust rule.** Every investor record carries its source and a trust level. Only verified data enters the main database: public filings, allotment announcements, and a team’s own exported order book or roadshow records. Unverified information (market talk, unconfirmed reports) is stored apart, never merged into investor IDs or search results, and moves over only after it is confirmed against a verified source. Private order-book data stays out of the MVP.

**Later: whether to add vector retrieval.** Q&A now finds pages by chapter and by words. That needs one vendor and one key less, but it can miss answers spread over many chapters or asked in vague words. We decide in the Alpha stage with the 30 questions above. If the answer page is among the pages sent for at least 90% of them, nothing changes. If not, we compare Voyage’s `voyage-4-lite` and `voyage-4` (both multilingual) on the same questions and take the cheapest one that is good enough. Anthropic does not offer its own embedding model; its docs point to Voyage AI.
