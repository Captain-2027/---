# Technical Spec: Prospectus Analysis Assistant

Dec 21, 2026 · @Daniel

## Business Context Summary

We turn a several-hundred-page Hong Kong or A-share prospectus or annual report into a structured, page-cited analysis in under 10 minutes, and record every issuer and investor under a stable ID.

**Problem.** A careful first read of one prospectus takes an analyst 1 to 3 days, mostly spent copying tables and scanning risk factors. Generic chatbots mix up years and rarely cite pages. Cornerstone and anchor investors appear under inconsistent names across filings, so no one can search an investor’s history.

**Users.** Finance professionals first (equity analysts, buy-side and PE/VC, ECM bankers), retail investors doing fundamental research second.

**Success metrics (MVP targets, measured on a hand-checked eval set of 10 filings).**

| Metric | Target | How we measure |
| --- | --- | --- |
| Time to first full analysis | under 10 min for a 500-page PDF | Server timing from upload to dashboard ready |
| Financial figure accuracy | 98% of extracted figures match the filing | Eval set, about 60 figures per filing |
| Citation correctness | 95% of cited pages contain the claim | Eval set plus spot checks of Q&A answers |
| Investor entity matching | 90% precision, 85% recall on cornerstone names | Hand-labelled investor list per HK filing |
| User time saved | first-pass review cut from 1 to 3 days to under 1 hour | 5 to 8 pilot users, before and after |
| Engagement | 40% of pilot users upload a second filing within 2 weeks | Product analytics |
| Cost per filing | under US$1.50 in model spend | API usage logs |

## Architecture

A web app talks to one API server; heavy work on each filing runs in background workers, and only the steps that need judgment call Claude.

![System architecture: only four steps call Claude; parsing and checks run in code](architecture.png)

Web app (Next.js) · upload · cost estimate + Approve · dashboard · market panel · Q&A · investor review\
REST + SSE\
Market data (free) · Futu: HK real-time; · A-share: delayed\
API server (FastAPI) · auth, uploads, jobs, · dashboard data, caching\
Q&A service · retrieve chunks (pgvector) · Sonnet 5.5, citations on\
queue job (Redis)\
Analysis workers: one run per uploaded filing\
Parse · text, tables, · page numbers · no LLM\
Classify · find chapters · Haiku 5.5\
Extract · JSON per section · with page refs · Sonnet 5.5\
Validate · recompute ratios, · check subtotals · no LLM\
Tag entities · issuer + investor · IDs, group links · rules + Haiku 5.5\
read PDF\
write results\
Object storage (S3 / R2) · uploaded PDFs, page images\
PostgreSQL + pgvector · financials, chunks, entities, investor IDs\
calls Claude (Anthropic API) · external service

Data flow: the user uploads a PDF and the API parses it locally and shows an estimated cost. Only after the user clicks Approve does the job run: workers send the relevant chapters to Claude, check the numbers in code, and save results with page references. The dashboard and Q&A read from PostgreSQL; the market panel reads free HK quotes through the API’s cache. News is not in the MVP.

## API Design

A REST API (JSON over HTTPS) serves the web app; long jobs run asynchronously and report progress by polling or server-sent events (SSE). All routes require a signed-in user; every filing, analysis and private dataset is scoped to that user’s workspace.

| Endpoint | Purpose | Input | Output | LLM / external calls |
| --- | --- | --- | --- | --- |
| `POST /filings` | Upload a prospectus or annual report | PDF (up to 100 MB), market (HK or A), optional stock code | `filing_id`, page count, estimated tokens and cost in US$ | Parses locally; no LLM call yet |
| `POST /filings/{id}/analysis` | Start the analysis after the user clicks Approve | approved cost cap | `job_id` | Queues the LLM pipeline; stops if spend reaches the cap |
| `GET /jobs/{job_id}` (SSE) | Progress of the analysis | none | stage, percent, tokens and cost so far, errors | none |
| `GET /filings/{id}/analysis` | Dashboard data | section filter (business, financials, risks, comps) | JSON per section; every claim and figure carries `page` and `quote` | Reads stored results |
| `GET /filings/{id}/pages/{n}` | Source page for a citation | page number | page image and text with the cited span highlighted | none |
| `POST /filings/{id}/questions` | Follow-up Q&A (streams) | question (Chinese or English), chat id | answer text with citations `[page, quote]` | Retrieval, then Claude Sonnet 5.5 with citations on; counts against the approved cap |
| `GET /companies/{id}/market` | Market panel | range (1M, 6M, 1Y, 5Y) | price series, latest quote | Futu OpenAPI (free HK real-time); A-share from a free delayed source; cached 5 s |
| `GET /companies/{id}/comps` | Comparable companies | optional peer list override | peers with revenue, margins, P/E, EV/EBITDA | LLM proposes peers; market data supplies prices |
| `GET /filings/{id}/entities` | Issuer and investors extracted from this filing | none | entities with proposed ID, group, match confidence | LLM extraction plus entity resolution |
| `PATCH /entities/matches/{id}` | Confirm, correct or split an investor match | target entity id or “new entity” | updated match, audit record | none |
| `GET /investors?q=` (stretch) | Search an investor or group | name, group flag, filters (sector, year) | past cornerstone and anchor commitments | none |

**How the LLM pipeline runs per filing.** (1) Parse: extract text, tables and page numbers locally, no LLM. (2) Estimate: count the tokens of the chapters to be sent and show the cost; nothing is billed until the user clicks Approve. (3) Classify chapters (Business, Financial Information, Risk Factors, Cornerstone Investors, Use of Proceeds) with Haiku 5.5. (4) Extract each section with Sonnet 5.5 into a fixed JSON schema, passing only that section’s pages. (5) Validate: recompute ratios and check that subtotals add up in code; flag mismatches instead of hiding them. (6) Q&A retrieves the top chunks and calls the model with document citations on, so each answer cites real page numbers.

**External services.** Anthropic API (Claude Sonnet 5.5 and Haiku 5.5, on Daniel’s API key) for extraction and Q\&A; an embeddings model for retrieval; Futu OpenAPI for free real-time HK quotes; a free A-share source (Longbridge or AKShare, delayed outside mainland China); HKEXnews and CNINFO only as links where users download filings (no scraping in the MVP). No news source in the MVP.

## Technical Stack

Python on the backend, because the best PDF and table tools are Python; TypeScript on the frontend. All choices below are proposals pending Daniel’s confirmation.

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | Next.js (React, TypeScript), Tailwind CSS, shadcn/ui | Fast to build dashboards; strong AI code generation support |
| Charts and PDF viewer | TradingView Lightweight Charts for prices; Recharts for financials; PDF.js for the source-page viewer | Free, handles candlesticks and highlights |
| Backend API | Python 3.12, FastAPI, Pydantic | Typed request and response schemas shared with LLM output schemas |
| Background jobs | Redis with a task queue (ARQ) | Parsing and analysis of a 500-page file takes minutes |
| PDF parsing | PyMuPDF for text and page layout; pdfplumber for tables; OCR fallback (PaddleOCR) for scanned pages | Keeps page numbers exact for citations |
| Database | PostgreSQL with pgvector | One store for filings, financials, entities and embeddings |
| File storage | S3-compatible object storage (Cloudflare R2 free tier) | PDFs and page images |
| LLM | Anthropic Claude on Daniel’s API key: Sonnet 5.5 for section extraction and Q&A (US$2 / US$10 per million input / output tokens); Haiku 5.5 for chapter classification and name normalisation | Half the price of Opus with page-level citation support; estimated US$0.50 to 1.50 per 500-page filing, to be measured on 2 sample filings |
| Cost control | Token count before each run, an Approve button, and a per-filing spend cap | Nothing is billed without a click |
| Embeddings | A multilingual embedding model (Chinese and English), to be chosen after a small test | Retrieval for Q&A |
| Entity resolution | Rules plus fuzzy matching (RapidFuzz) on normalised names, Claude for hard cases, human confirmation in the UI | Stable investor and group IDs from day one |
| Market data | HK: Futu OpenAPI LV1, free real-time for overseas users (needs a Futu account and the OpenD gateway; 100 subscriptions on a small account). A-share: Longbridge or AKShare, free with about a 15-minute delay outside mainland China | Free; a redistribution licence is needed before public launch |
| Auth | Supabase Auth | Free tier, email and Google sign-in |
| Hosting | Vercel for the frontend; Railway or Render for API and workers; Supabase Postgres; all in a US or Singapore region | Free or low-cost tiers; Hong Kong is not on Anthropic’s supported regions list |
| Observability | Sentry for errors; a log table of every LLM call (tokens, cost, latency) | Track cost per filing |

**Data model (core tables).** `filings`, `pages`, `chunks` (text, page, embedding), `sections`, `financial_items` (metric, period, value, unit, page), `companies`, `entities` (investor or group, canonical name, aliases in Chinese and English), `entity_relations` (parent and subsidiary or fund), `cornerstone_commitments` (filing, entity, amount, shares, lock-up, page), `entity_matches` (raw name, entity, confidence, confirmed by).

## Agent Readiness

The repository is set up so that Claude Code can build, test and review most of the product, with humans approving every merge.

- **One monorepo:** `apps/web` (Next.js), `apps/api` (FastAPI), `workers/` (parsing and LLM pipeline), `packages/schemas` (JSON schemas shared by API, prompts and frontend), `docs/` (proposal, spec, decisions).
- **CLAUDE.md at the root and in each app:** how to run, test and lint; code conventions; the citation rule (no figure without a page); what agents must not touch (secrets, migrations on production).
- **One-command setup:** `docker compose up` starts Postgres, Redis and the API; a `Makefile` exposes `make dev`, `make test`, `make eval`, `make lint`. A dev container lets cloud agents run the same environment.
- **Fast feedback an agent can read:** pytest and Vitest unit tests, Ruff and mypy, ESLint and TypeScript strict mode, all runnable in under 2 minutes.
- **Eval harness:** `make eval` runs the pipeline on 10 sample filings and scores figure accuracy, citation correctness and entity matching against hand-checked answers, so an agent can tell whether a prompt change helped.
- **Prompts as code:** every prompt and output schema lives in `workers/prompts/` with a version number, reviewed like code.
- **Secrets and data:** API keys in environment variables, `.env.example` checked in, real keys never in the repo. Sample filings are public documents.
- **GitHub workflow:** issues with clear acceptance criteria that an agent can pick up; branch per task; GitHub Actions run lint, tests and the eval on every pull request; AI code review plus one human review before merge; merge to `main` deploys to staging.

## MVP Decisions and Feature Priorities

The MVP runs on the smallest budget that proves the core flow and passes the tests; broad user demand comes later. Daniel decided the following on Dec 21, 2026:

- **Stack:** Python backend and Next.js frontend.
- **Model:** Claude Sonnet 5.5 for extraction and Q&A, Haiku 5.5 for simple steps, on Daniel’s own API key kept in environment variables.
- **Cost approval:** every analysis shows its estimated cost first and runs only after the user clicks Approve.
- **Market data:** free sources only. HK is real-time through Futu OpenAPI; A-share is as close to real time as a free source allows.
- **News:** not in the MVP.
- **Hosting:** services that call Claude run in a US or Singapore region.

**Feature priorities.** Each feature is tagged as a Metrics Mover (lifts a business metric such as retention or conversion), a Customer Request (something users asked for that keeps their trust), or a Delight feature (something users did not know to ask for).

| Feature | Type | Phase |
| --- | --- | --- |
| Upload, parse and core financials with page citations | Metrics Mover | MVP |
| Business model and risk summary | Metrics Mover | MVP |
| Cited follow-up Q&A | Metrics Mover | MVP |
| Investor and issuer tagging with stable IDs | Metrics Mover | MVP |
| Cost estimate and Approve button | Customer Request | MVP |
| Comparable-company table | Customer Request | MVP |
| Market panel (price chart, live HK quote) | Customer Request | MVP |
| Click any number to open its source page, highlighted | Delight | MVP |
| Automatic red flags when subtotals or ratios do not reconcile | Delight | Stretch |
| Investor search across past cornerstone deals | Metrics Mover | Stretch |
| News feed | Customer Request | Later |

**Primary user:** finance professionals first; retail comes after the professional flow works end to end.

**Data trust rule.** Every investor record carries its source and a trust level. Only verified data enters the main database: public filings, allotment announcements, and a team’s own exported order book or roadshow records. Unverified information (market talk, unconfirmed reports) is stored in a separate quarantine store, never merged into entity IDs or search results, and can be promoted only after it is confirmed against a verified source. Private order-book data stays out of the MVP.
