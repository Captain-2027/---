# Technical Spec: Prospectus Analysis Assistant

Dec 21, 2026 · @Daniel

## Business Context Summary

We turn a several-hundred-page Hong Kong prospectus (English first) into a structured, page-cited analysis in under 10 minutes, and record every issuer and investor under a stable ID.

**Problem.** A careful first read of one prospectus takes an analyst 1 to 3 days, mostly spent copying tables and scanning risk factors. Generic chatbots mix up years and rarely cite pages. Cornerstone and other named investors appear under inconsistent names across filings, so no one can search an investor’s history.

**Users.** Finance professionals first (equity analysts, buy-side and PE/VC, ECM bankers), retail investors doing fundamental research second.

**Success metrics (MVP targets, measured on a hand-checked eval set: 5 filings in the Alpha stage, 10 later; Claude pre-labels and a person checks every row).**

| Metric | Target | How we measure |
| --- | --- | --- |
| Time to first full analysis | under 10 min for a 500-page PDF | Server timing from upload to dashboard ready |
| Financial figure accuracy | 98% of extracted figures match the filing | Eval set, about 60 figures per filing |
| Citation correctness | 95% of cited pages contain the claim | Eval set plus spot checks of Q&A answers |
| Q&A chapter routing | for 90% of questions, the answer page is inside the chosen chapters | 30 questions on 2 filings, drafted by Claude and reviewed by a person (half Chinese, half English) |
| Investor entity matching | 90% precision, 85% recall on cornerstone names | Hand-labelled investor list per HK filing |
| User time saved | first-pass review cut from 1 to 3 days to under 1 hour | 5 to 8 pilot users, before and after |
| Engagement | 40% of pilot users upload a second filing within 2 weeks | Product analytics |
| Cost per filing | under US$1.50 in model spend | API usage logs |

## Architecture

A web app talks to one API server; heavy work on each filing runs in background workers, and only the steps that need judgment call Claude.

![System architecture: only four steps call Claude; parsing and checks run in code](architecture.png)

Data flow: the user uploads a PDF and the API parses it locally and shows an estimated cost. Only after the user clicks Approve does the job run: workers send the relevant chapters to Claude, check the numbers in code, and save results with page references. The dashboard reads from PostgreSQL; Q&A has Haiku pick the relevant chapters, then Sonnet answers from them with citations on; the market panel (stretch) will read free HK quotes through the API’s cache. News is not in the MVP.

## API Design

A REST API (JSON over HTTPS) serves the web app; long jobs run asynchronously and report progress by polling or server-sent events (SSE). All routes require a signed-in user; every filing, analysis and private dataset is scoped to that user’s workspace.

| Endpoint | Purpose | Input | Output | LLM / external calls |
| --- | --- | --- | --- | --- |
| `POST /filings` | Upload an HK English prospectus (A-shares and annual reports come in phase 2) | PDF (up to 100 MB), optional stock code | `filing_id`, page count, estimated tokens and cost in US$ | Parses locally; no LLM call yet |
| `POST /filings/{id}/analysis` | Start the analysis after the user clicks Approve | approved cost cap | `job_id` | Queues the LLM pipeline; stops if spend reaches the cap |
| `GET /jobs/{job_id}` (SSE) | Progress of the analysis | none | stage, percent, tokens and cost so far, errors | none |
| `GET /filings/{id}/analysis` | Dashboard data | section filter (business, financials, risks, comps) | JSON per section; every claim and figure carries `page` and `quote` | Reads stored results |
| `GET /filings/{id}/pages/{n}` | Source page for a citation | page number | page image and text with the cited span highlighted | none |
| `POST /filings/{id}/questions` | Follow-up Q&A (streams) | question (Chinese or English), chat id | answer text with citations `[page, quote]` | Haiku 5.5 picks chapters, then Claude Sonnet 5.6 answers with citations on; counts against the approved cap |
| `GET /companies/{id}/market` | Market panel (stretch) | range (1M, 6M, 1Y, 5Y) | price series, latest quote | Futu OpenAPI (free HK real-time); cached 5 s |
| `GET /companies/{id}/comps` | Comparable companies (MVP lists competitors named in the filing; valuation multiples are stretch) | none | MVP: competitor names with their page numbers; stretch: peers with revenue, margins, P/E, EV/EBITDA | MVP: LLM extracts them from the industry chapter, no market data; stretch: market data supplies prices |
| `GET /filings/{id}/entities` | Issuer and investors extracted from this filing | none | entities with proposed ID and match confidence (group links are stretch) | LLM extraction plus entity resolution |
| `PATCH /entities/matches/{id}` | Confirm, correct or split an investor match | target entity id or “new entity” | updated match, audit record | none |
| `GET /investors?q=` (stretch) | Search an investor or group | name, group flag, filters (sector, year) | every past disclosed commitment | none |

**How the LLM pipeline runs per filing.** (1) Parse: extract text, tables and page numbers locally, no LLM. (2) Estimate: count the tokens of the chapters to be sent and show the cost; nothing is billed until the user clicks Approve. (3) Classify chapters (Business, Financial Information, Risk Factors, Cornerstone Investors, Use of Proceeds) with Haiku 5.5. (4) Extract each section with Sonnet 5.6 into a fixed JSON schema, passing only that section’s pages. (5) Validate: recompute ratios and check that subtotals add up in code; flag mismatches instead of hiding them. (6) Q&A uses no embeddings: Haiku 5.5 picks the relevant chapters from the chapter index, then Sonnet 5.6 answers from those chapters with citations on, so each answer cites real page numbers.

**External services.** Anthropic API (Claude Sonnet 5.6 and Haiku 5.5, on an API key from Yunnie’s account) for extraction and Q\&A; no embedding model in the MVP; Futu OpenAPI for free real-time HK quotes once the market panel is built (stretch); HKEXnews and CNINFO only as links where users download filings (no scraping in the MVP). No news source in the MVP.

## Technical Stack

Python on the backend, because the best PDF and table tools are Python; TypeScript on the frontend. Daniel decides the stack, model and hosting region; Yunnie has reviewed them.

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | Next.js (React, TypeScript), Tailwind CSS, shadcn/ui | Fast to build dashboards; strong AI code generation support |
| Charts and PDF viewer | TradingView Lightweight Charts for prices; Recharts for financials; PDF.js for the source-page viewer | Free, handles candlesticks and highlights |
| Backend API | Python 3.12, FastAPI, Pydantic | Typed request and response schemas shared with LLM output schemas |
| Background jobs | Redis with a task queue (ARQ) | Parsing and analysis of a 500-page file takes minutes |
| PDF parsing | PyMuPDF for text and page layout; pdfplumber for tables; no OCR in the MVP | Keeps page numbers exact for citations; HK English prospectuses are almost always text PDFs, so OCR for scanned pages can come later |
| Database | PostgreSQL (Supabase) | One store for filings, chapters, financials and entities; turn on the pgvector extension if vector retrieval is added later |
| File storage | Supabase Storage | PDFs and page images; same provider as the database and login, so one less vendor |
| LLM | Anthropic Claude on an API key from Yunnie’s account: Sonnet 5.6 for section extraction and Q&A (US$2 / US$10 per million input / output tokens); Haiku 5.5 for chapter classification and name normalisation | Half the price of Opus with page-level citation support; estimated US$0.50 to 1.50 per 500-page filing, to be measured on 2 sample filings |
| Cost control | Token count before each run, an Approve button, and a per-filing spend cap | Nothing is billed without a click |
| Embeddings | None in the MVP; Q&A routes to chapters, see “Later: whether to add vector retrieval” at the end | One less vendor and key |
| Entity resolution | Rules plus fuzzy matching (RapidFuzz) on normalised names, Claude for hard cases, human confirmation in the UI | Stable investor IDs from day one; group links are stretch |
| Market data | Stretch, not in the MVP. HK: Futu OpenAPI LV1, free real-time for overseas users (needs a Futu account and the OpenD gateway; 100 subscriptions on a small account). A-share quotes move to phase 2 with A-share filings | Free; a redistribution licence is needed before public launch |
| Auth | Supabase Auth | Free tier, email and Google sign-in |
| Hosting | Vercel for the frontend; Railway or Render for API and workers; Supabase Postgres; all in a US or Singapore region | Free or low-cost tiers; Hong Kong is not on Anthropic’s supported regions list, and the policy also depends on where users are |
| Observability | Sentry for errors; a log table of every LLM call (tokens, cost, latency) | Track cost per filing |

**Data model (core tables).** `filings`, `pages`, `sections`, `financial_items` (metric, period, value, unit, page), `companies`, `entities` (investor or group, canonical name, aliases in Chinese and English), `entity_relations` (parent and subsidiary or fund; stretch), `cornerstone_commitments` (filing, entity, amount, shares, lock-up, page), `entity_matches` (raw name, entity, confidence, confirmed by). A `chunks` table with embeddings comes only if vector retrieval is added later.

## Agent Readiness

The repository is set up so that Claude Code can build, test and review most of the product, with humans approving every merge.

- **One monorepo:** `apps/web` (Next.js), `apps/api` (FastAPI), `workers/` (parsing and LLM pipeline), `packages/schemas` (JSON schemas shared by API, prompts and frontend), `docs/` (proposal, spec, decisions).
- **CLAUDE.md at the root and in each app:** how to run, test and lint; code conventions; the citation rule (no figure without a page); what agents must not touch (secrets, migrations on production).
- **One-command setup:** `docker compose up` starts Postgres, Redis and the API; a `Makefile` exposes `make dev`, `make test`, `make eval`, `make lint`. A dev container lets cloud agents run the same environment.
- **Fast feedback an agent can read:** pytest and Vitest unit tests, Ruff and mypy, ESLint and TypeScript strict mode, all runnable in under 2 minutes.
- **Eval harness:** `make eval` runs the pipeline on the sample filings (5 to start, 10 later) and scores figure accuracy, citation correctness and entity matching against hand-checked answers, so an agent can tell whether a prompt change helped.
- **Prompts as code:** every prompt and output schema lives in `workers/prompts/` with a version number, reviewed like code.
- **Secrets and data:** API keys in environment variables, `.env.example` checked in, real keys never in the repo. Sample filings are public documents.
- **GitHub workflow:** issues with clear acceptance criteria that an agent can pick up; branch per task; GitHub Actions run lint, tests and the eval on every pull request; AI code review plus one human review before merge; merge to `main` deploys to staging.

## MVP Decisions and Feature Priorities

The MVP runs on the smallest budget that proves the core flow and passes the tests; broad user demand comes later. The MVP covers Hong Kong English prospectuses only; A-share filings and annual reports move to phase 2. Investor tracking covers every investor the documents name, with the amount committed; in practice these are mostly cornerstone investors. Daniel decided the following on Dec 21, 2026:

- **Stack:** Python backend and Next.js frontend.
- **Model:** Claude Sonnet 5.6 for extraction and Q&A, Haiku 5.5 for simple steps, on an API key from Yunnie’s account kept in environment variables.
- **Cost approval:** every analysis shows its estimated cost first and runs only after the user clicks Approve.
- **Market data:** moved to stretch. When built, it uses free sources only, with HK real-time quotes from Futu OpenAPI.
- **News:** not in the MVP.
- **Hosting:** services that call Claude run in a US or Singapore region. Anthropic’s supported regions policy also depends on where users are, so MVP pilot users are recruited in the US.

Adjusted after Yunnie’s review on Dec 22, 2026: the model moves from Sonnet 5.5 to Sonnet 5.6 at the same price; the API key comes from Yunnie’s account; no OCR and no embedding model in the MVP; file storage uses Supabase Storage.

**Feature priorities.** Each feature is tagged as a Metrics Mover (lifts a business metric such as retention or conversion), a Customer Request (something users asked for that keeps their trust), or a Delight feature (something users did not know to ask for).

| Feature | Type | Phase |
| --- | --- | --- |
| Upload, parse and core financials with page citations | Metrics Mover | MVP |
| Business model and risk summary | Metrics Mover | MVP |
| Cited follow-up Q&A | Metrics Mover | MVP |
| Cornerstone investor extraction with stable IDs (user confirms merges) | Metrics Mover | MVP |
| Cost estimate and Approve button | Customer Request | MVP |
| Click any number to open its source page, highlighted | Delight | MVP |
| Competitors named in the filing’s industry chapter | Customer Request | MVP |
| Comparable-company valuation multiples | Customer Request | Stretch |
| Market panel (price chart, live HK quote) | Customer Request | Stretch |
| Investor group, subsidiary and fund links | Metrics Mover | Stretch |
| Automatic red flags when subtotals or ratios do not reconcile | Delight | Stretch |
| Investor search across past cornerstone deals | Metrics Mover | Stretch |
| A-share prospectuses and annual reports | Metrics Mover | Later |
| News feed | Customer Request | Later |

**Primary user:** finance professionals first; retail comes after the professional flow works end to end.

**Data trust rule.** Every investor record carries its source and a trust level. Only verified data enters the main database: public filings, allotment announcements, and a team’s own exported order book or roadshow records. Unverified information (market talk, unconfirmed reports) is stored in a separate quarantine store, never merged into entity IDs or search results, and can be promoted only after it is confirmed against a verified source. Private order-book data stays out of the MVP.

**Later: whether to add vector retrieval.** In the MVP, Q&A routes questions to chapters instead of using an embedding model; whether to add one is decided in the Alpha stage from eval results.

| | Chapter routing (MVP) | Vector retrieval (later) |
| --- | --- | --- |
| How it works | Haiku picks the relevant chapters from the chapter index; Sonnet answers from the full chapters with citations on | Pages are split into chunks, embedded and stored in pgvector; the closest chunks for each question go to Sonnet |
| Pros | One less vendor and key; the model sees whole chapters, so context is complete | Finds answers spread across chapters, or asked in vague wording, more reliably; sends less text, so it is cheaper and faster |
| Cons | Sends more text per question, so it costs more and is slower; may miss answers spread across many chapters | Adds a vendor (Voyage AI) and a key; chunk size needs tuning; chunks lose context and can mislead the answer |

**How we decide:** run the 30 questions from the success metrics. If the answer page falls inside the chosen chapters for at least 90% of them, keep chapter routing. If not, compare Voyage's `voyage-4-lite` and `voyage-4` (both multilingual) on the same questions by whether the answer page is in the top 5 results, and pick the cheapest one that is good enough. Anthropic does not offer its own embedding model; its docs point to Voyage AI.
