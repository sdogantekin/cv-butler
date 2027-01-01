# CV Butler

[![CI](https://github.com/sdogantekin/cv-butler/actions/workflows/ci.yml/badge.svg)](https://github.com/sdogantekin/cv-butler/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Open-source, AI-powered career assistant: ATS scoring, job-description matching, cover letter generation, and interview preparation, in English, German, and Turkish.

**Live demo: [cv-butler.serkandogantekin.com](https://cv-butler.serkandogantekin.com)** (free, Google sign-in, 3 actions per day)

## What it does

- **ATS Review:** upload a resume and get a 0–100 score with a breakdown of formatting, structure, and keyword issues, and see the text that software reads from your file.
- **Job Matching:** paste a job description and get a six-dimension match score, hard-constraint checks (language, location), and concrete gaps. Optional web research on the company grounds the Culture Fit score.
- **Cover Letters:** general or job-targeted drafts grounded strictly in your resume.
- **Interview Preparation** (testing phase): likely questions with suggested answers drawn from your resume, what to review, questions to ask, and an optional interviewer profile, produced by a small multi-agent workflow. Copy it or save it as a PDF.
- **ATS Learning Hub:** free guides on resume formatting, keyword strategy, and how screeners work.
- **Bring your own model:** Claude by default; Qwen, OpenAI, DeepSeek, and Gemini by changing one env var. Running fully locally with Ollama is supported (see below).

## How it's built

One TypeScript repository with no separate backend: Next.js (App Router), two [LangGraph.js](https://langchain-ai.github.io/langgraphjs/) graphs for the AI workflows, Drizzle ORM (SQLite locally, Postgres in production), and Auth.js. The product spec is in [REQUIREMENTS.md](REQUIREMENTS.md), written collaboratively with an AI assistant, and the rules that assistant works under are in [CLAUDE.md](CLAUDE.md). On every push, CI runs type checking, linting, secret scanning, the Vitest suite (LLM calls mocked, no live API needed), and a production build.

## Status

| Phase | Focus | State |
| --- | --- | --- |
| v1 | ATS scoring, job matching, Google login | Shipped |
| v2 | Cover letters, Postgres on Vercel | Shipped |
| v2.5 | German and Turkish, ATS Learning Hub | Shipped |
| v3 | Local models via Ollama | Shipped |
| v4 | Interview preparation | Shipped, testing phase |
| v5 | Job search agent | Planned |
| v6 | Job application tracking | Planned |

See [REQUIREMENTS.md](REQUIREMENTS.md) for scope and acceptance criteria per phase.

## Stack

Next.js (App Router, TypeScript, Tailwind, shadcn/ui) · LangGraph.js · Drizzle ORM (SQLite by default locally; Postgres in production when `DATABASE_URL` is set) · Auth.js (Google login).

## Architecture: the LangGraph pipeline

The core product logic — turning a resume into an ATS score or a job-description match — runs as a single [LangGraph.js](https://langchain-ai.github.io/langgraphjs/) `StateGraph`, compiled once in `src/lib/graph/graph.ts`. Cover letter generation (`src/lib/graph/nodes/copywriter.ts`) and the resume-comparison diff (`src/lib/graph/nodes/match-diff.ts`) are standalone nodes invoked directly by their own API routes, outside this compiled graph — neither is consumed by another node's output, so routing them through the graph would only add conditional-edge complexity for no benefit. Everything lives in this one Next.js/TypeScript project; there's no separate Python agent service.

**Nodes** (`src/lib/graph/nodes/`):

| Node | Does | LLM call? |
| --- | --- | --- |
| `extract` | Parses raw resume text into structured JSON (contact info, experience, education, skills, languages, location) | Yes — structured output |
| `score` | Computes the ATS score | Partly — see below |
| `match` | Compares the parsed resume against a job description | Yes |
| `recommend` | Turns scoring/matching output into actionable recommendations | Yes |

**Routing is data-driven, not hardcoded per use case.** A no-op `route` node sits after `START` (LangGraph's typings don't allow a conditional edge directly off `START`), and every conditional edge downstream branches on which fields are already populated in state at invoke time:

```mermaid
flowchart LR
  S([Start]) --> route{route}
  route -->|no parsedResume| extract --> score
  route -->|has parsedResume| match
  score -->|has jobDescriptionText| match
  score -->|no jobDescriptionText| recommend
  match --> recommend --> E([End])
```

This lets one compiled graph serve every real invocation pattern in the app:
- **ATS score** (`POST /api/analyze/score`): `graph.invoke({ resumeText })` → extract → score → recommend. The route first runs the layout analyzer and passes its report and text into the graph; the extracted text is returned to the client but never stored or logged.
- **Job match on an already-scored resume** (`POST /api/analyze/match`): `graph.invoke({ parsedResume, jobDescriptionText })` → skips straight to match → recommend (no re-billing the extract/score step).
- **Independent job match, resume uploaded fresh** (`POST /api/analyze/match-upload`): calls the `extract` node directly, *outside* the compiled graph (so no scoring LLM call is wasted), then feeds the result into `graph.invoke({ parsedResume, jobDescriptionText })` the same way as above.

**Scoring is hybrid, not purely LLM-judged.** Only "Keyword & Content Relevance" is an LLM judgment; every other ATS category is a deterministic, unit-tested check (see `src/lib/scoring/ats-checks.ts`). `overallScore` is always a weighted average computed in code (`computeOverallAtsScore`), never a number the LLM invents, so repeated runs on the same resume stay consistent. The weights and penalties are product heuristics, not measurements of any particular ATS.

| Category | Weight | Source |
| --- | --- | --- |
| Keyword & Content Relevance | 30 | LLM |
| Formatting & Parseability | 20 | Layout analyzer (`src/lib/layout`) |
| Quantified Achievements | 15 | Parsed resume |
| Contact Information | 10 | Parsed resume |
| Section Structure | 10 | Parsed resume and headings in the file |
| Resume Length & Content Depth | 10 | Parsed resume |
| Date Formatting | 5 | Date style in the file, plus missing start dates |

The layout analyzer reads the uploaded file itself. A serious problem (columns mixed in the extracted text, unreadable characters, almost no text) also caps the overall score at 84, so such a file is never rated "Strong", and the result says why. Date Formatting is left out, and the other weights rescaled, when dates exist but their style can't be judged. If the analyzer fails on a readable file, the review runs without the formatting category and says so.

**The result screen** shows the score and summary, one verdict on the layout, the findings (problems first, then things to check, each with one fix; checks that found nothing are collapsed), the category breakdown and recommendations. A second panel, "What CV Butler reads from your resume", has two tabs: the extracted text in reading order, and the fields the LLM recognized, with missing ones marked. It sits beside the results from 1280px and follows the findings on narrower screens, where it first shows 12 lines.

- Selecting a finding highlights its lines and moves focus to the first one. A column warning covers whole columns, so it has a "Read the text" button and highlights nothing.
- When headings are stacked apart from their content, a column failure points at those headings.
- The screen never says a file was read correctly, only that no problems were found. A check that could not run shows as "Not checked".
- It is this project's own reader, not any specific ATS. The text stays in the browser's memory: it is rendered as plain text and is never stored, logged or sent to analytics.

Known limits: a year-like number without a thousands separator ("2000 users") is not counted as a metric, technology versions are recognised from a short list, and borderless tables and vector icons in PDFs are not detected.

Column detection works from text positions, so it can be wrong. Known misses:

- A sidebar that shares line spacing with the main text and has no recognised headings can pass even when it is mixed in, if it has at most eight lines, or if it has less text than the main column and reads like labels (three or more date ranges, or mostly dates, places, headings or "Label:" lines).
- In a single column, headings all drawn before their content are not detected.
- A sidebar whose headings are not recognised (another language, "My Toolbox") is only warned about, never failed, when it lines up with the main text.
- Two short headed sections side by side ("Skills | Languages") are only warned about. Columns with fewer than four lines on a side are not seen at all.
- A label and value table without colons or dates, read column by column, can pass.
- A row layout with one or two jobs whose dates are separated is only warned about, as is a label that splits a wrapped sentence unless the continuation starts with a capital letter, which passes.

**Matching is LLM-driven with a deterministic assist.** Semantic fit (a candidate can satisfy a requirement under different wording) is inherently a judgment call, so the `match` node's LLM call scores six dimensions: Skills, Experience, Education, Domain Fit, Seniority Fit, and Culture Fit (weights in `src/lib/scoring/match-weighting.ts`). A deterministic keyword-overlap computation (`src/lib/scoring/keyword-overlap.ts`) is fed into the prompt as grounding evidence, and `overallScore` is again a weighted average computed in code. Language/location requirements stated in the job description are extracted as separate `hardConstraints` (met/not-met) rather than blended into a dimension score — an unmet constraint caps the overall score, since it's typically a dealbreaker regardless of skills fit. Culture Fit can optionally be enriched with a real web search about the target company — see [Company search enrichment](#company-search-enrichment-optional-off-by-default).

**LLM provider is a `.env` switch, not a code change.** `src/lib/llm/provider.ts` exposes one `getChatModel()` factory that every node calls; it switches on `LLM_PROVIDER` across five LangChain provider wrappers — `anthropic` (default), `qwen`, `openai`, `deepseek`, `gemini` (the latter three via `ChatOpenAI`'s OpenAI-compatible client, except `gemini` which uses `ChatGoogleGenerativeAI`). Nodes use `.withStructuredOutput(zodSchema)` so the LLM's response is parsed straight into a validated Zod type — no manual JSON parsing.

**Interview Preparation is its own multi-agent graph** (`src/lib/graph/interview/`, `POST /api/analyze/interview-prep`). It is a separate compiled `StateGraph` rather than more nodes on the score/match graph, because it is a different workflow with its own state. One `analyst` agent reads the resume and job description and writes a shared brief (company, role, requirements, strengths, gaps, and, when interviewer details were given, the interviewer's name/role/company). A code-only `research` step then runs the optional web lookups, and four specialists run in parallel from the brief: `interviewerProfiler`, `prepPlanner` (what to review beforehand, extra tips), `questionCoach` (likely questions with suggested answers), and `askBackAdvisor` (questions for the candidate to ask). A code-only `compile` step merges and validates the result. Only the question coach is required; if another agent fails, its section is left out rather than failing the run. Suggested answers may only draw on facts in the parsed resume, the same never-invent-facts rule as the cover letter. The whole run costs one daily action.

```mermaid
flowchart LR
  S([Start]) --> analyst
  analyst -->|brief| research["research (optional web lookups)"]
  analyst -->|fails| E([End])
  research --> profiler[interviewerProfiler]
  research --> planner[prepPlanner]
  research --> coach[questionCoach]
  research --> askback[askBackAdvisor]
  profiler --> compile
  planner --> compile
  coach --> compile
  askback --> compile
  compile --> E
```

**Tests mock the LLM, not the graph.** `src/lib/graph/graph.test.ts` runs the real compiled graph and real routing logic, with each node's LLM call mocked, so CI exercises the actual wiring (extract → score → match → recommend, conditional branches, schema validation) without live API calls.

## Getting started

```bash
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

- `AUTH_SECRET` — generate with `npx auth secret`
- `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` — create an OAuth 2.0 Client ID in the [Google Cloud Console](https://console.cloud.google.com/apis/credentials), authorized redirect URI `http://localhost:3000/api/auth/callback/google`
- `ANTHROPIC_API_KEY` — your Claude API key (default LLM provider; not needed if you set `LLM_PROVIDER` to another provider, e.g. local Ollama — see below)

That's everything required to run the app. Analytics (below) is a separate, optional feature — leave its two env vars unset and you get a fully working app with zero third-party tracking.

Then:

```bash
npm run dev
```

`npm run dev` automatically pushes the Drizzle schema to a local SQLite file (`./local.db`, gitignored) first — no separate database setup needed.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start the dev server (pushes SQLite schema first) |
| `npm run build` | Production build (plain `next build`, for self-hosting/other platforms) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate Next.js route types, then `tsc --noEmit` |
| `npm test` | Vitest (mocked LLM calls, no live API dependency; DB-touching tests run against real SQLite) |
| `npm run db:generate` | Generate a new SQLite Drizzle migration from schema changes |
| `npm run db:push` | Push the current SQLite schema to the local file |
| `npm run db:generate:pg` | Generate a new Postgres migration from `src/db/schema/pg` |
| `npm run db:migrate:pg` | Apply committed Postgres migrations against `DATABASE_URL` |
| `npm run vercel-build` | Applies Postgres migrations, then `next build` — Vercel runs this automatically in place of `build` when the script is present |
| `npm run secrets:scan` | Run secretlint across the repo |

A Husky pre-commit hook runs `secretlint` and `eslint --fix` on staged files.

## Database: SQLite locally, Postgres in production

The dialect is chosen automatically by whether `DATABASE_URL` is set — not a build-time choice, so the same codebase supports both:

- **Unset (local/self-hosted default):** SQLite via `better-sqlite3`, zero config, exactly the flow above.
- **Set (production):** Postgres via `@neondatabase/serverless` + `drizzle-orm/neon-http`. On Vercel, connect the **Neon** integration from the project's Storage tab — it injects `DATABASE_URL` for you, and the `vercel-build` script applies committed migrations automatically on every deploy.

Two parallel Drizzle schema trees make this possible — `src/db/schema/sqlite/` and `src/db/schema/pg/` — since `sqliteTable`/`pgTable` are incompatible builders and can't share one schema module. Both are kept structurally identical (same table/column names) by construction, checked by `src/db/schema/schema-parity.test.ts`. `src/db/dialect.ts` exposes the single `usingPostgres` flag both `src/db/schema/index.ts` and `src/db/index.ts` key off of, so the active schema tree and the active client can never mismatch.

Deploying Postgres migrations manually (non-Vercel hosts): run `npm run db:migrate:pg` against your `DATABASE_URL` before `npm run build`.

## Analytics (optional, off by default)

Product analytics is opt-in, mirroring the `LLM_PROVIDER` pattern: unset `ANALYTICS_PROVIDER` (the default for local dev and every fresh clone) means the app never loads any third-party script and never fires a single tracking call — nothing to disable, nothing to strip out, self-hosting stays fully private with no configuration.

To enable it, set both in `.env.local` (or your host's env var settings):

```bash
ANALYTICS_PROVIDER=google
NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX  # from GA4 Admin > Data Streams
```

This is a client-visible variable (`NEXT_PUBLIC_` prefix) because gtag.js runs in the browser — it's not a secret, and it's fine for it to appear in the built JavaScript bundle. Once both are set, `src/app/layout.tsx` injects Google Analytics (`src/components/analytics/google-analytics-scripts.tsx`) and tracks, via `trackEvent()`/`trackPageview()` in `src/lib/analytics/provider.ts`:

| Event | Fires when |
| --- | --- |
| `page_view` | Every client-side route change (initial load included) |
| `dashboard_tab_selected` | A dashboard sidebar tab is clicked (`tab` param) — dashboard tabs are client-side state, not routes, so this isn't already covered by `page_view` |
| `ats_review_started` / `ats_review_completed` | A resume is submitted for ATS scoring / scoring finishes successfully (`score` param on completion) |
| `job_match_started` / `job_match_completed` | A resume + job description are submitted for matching / matching finishes successfully (`score` param on completion) |
| `job_match_compare_started` / `job_match_compare_completed` | An updated resume is submitted to compare against an earlier match / the comparison finishes successfully (`scoreDelta` param on completion) |
| `interview_prep_started` / `interview_prep_completed` | A resume + job description are submitted for interview preparation / the plan finishes successfully |
| `interview_prep_exported` | The interview plan is copied or printed/saved as PDF (`method` param — `"copy"` or `"print"`) |
| `cover_letter_started` / `cover_letter_completed` | A resume is submitted for cover letter generation / generation finishes successfully (`variant` param on completion — `"general"` or `"targeted"`) |

No failure/error states are tracked, and no Learning Hub events exist yet (static guides with no real success moment to track).

**No consent/cookie-banner gate is implemented yet.** Enabling this for a real deployment with EU visitors currently means the tracker fires with no consent mechanism in front of it — acceptable for this project's own pre-GA deployment by deliberate choice, but if you enable it for your own production use with real visitors, you're responsible for your own compliance (GDPR/ePrivacy or otherwise) until a consent flow ships.

## Company search enrichment (optional, off by default)

The Job Matching form's "Culture Fit" dimension can optionally be grounded with a real web search about the company name entered on the form (the field itself is optional too). Unset `TAVILY_API_KEY` (the default) means zero calls to Tavily and zero cost — Culture Fit is still scored, just from resume/JD text alone.

To enable it, set in `.env.local` (or your host's env var settings):

```bash
TAVILY_API_KEY=tvly-xxx
```

If the key is set but a lookup fails for any reason (network error, timeout, rate limit), the match still completes normally — it's treated as "no search results available," never a hard failure. See `src/lib/search/company-search.ts`.

**Pluggable via a custom provider.** Company research is behind a `CompanyResearchProvider` interface (`search(companyName): Promise<CompanySearchResult | null>`), so a different source can be swapped in without forking this repo — package it separately, implement the interface (default export, or a named `companyResearchProvider` export), and point `COMPANY_RESEARCH_PROVIDER_MODULE` at its package name; it's dynamically imported at runtime and takes over entirely (Tavily is not also called). This repo ships only the Tavily-backed provider itself.

A minimal package implementing the interface looks like this — it only needs to match the shape below structurally (the dynamic import doesn't require depending on this repo's own types):

```ts
// your-custom-provider-package/index.ts
//
// The shape this needs to satisfy:
//   interface CompanyResearchProvider {
//     search(companyName: string): Promise<{ answer: string | null; snippets: string[] } | null>;
//   }

export const companyResearchProvider = {
  async search(companyName: string) {
    // Look up `companyName` against your own data source, then return
    // either `{ answer, snippets }` (a short summary plus supporting
    // excerpts — either can be omitted/empty) or `null` if nothing was
    // found. Never throw: any failure should resolve to `null`, the same
    // way a Tavily lookup failure degrades gracefully rather than blocking
    // the match.
    return { answer: null, snippets: [`Example insight about ${companyName}.`] };
  },
};
```

Then in `.env.local` (or your host's env var settings): `COMPANY_RESEARCH_PROVIDER_MODULE=your-custom-provider-package`.

## Privacy policy page (optional)

Set `PRIVACY_OPERATOR_NAME`, `PRIVACY_OPERATOR_ADDRESS` and `PRIVACY_CONTACT_EMAIL` to publish a privacy policy at `/privacy`, linked from the landing page footer and the sign-in page. Without all three there is no page and no link, so a fork never shows another operator's details. The list of third parties follows your configuration (LLM provider, Tavily, analytics); `.env.example` lists the optional variables for hosting, database, transfer basis, supervisory authority and minimum age.

The text is a template, not legal advice. Whether it is accurate and sufficient for your deployment is your responsibility as its operator.

## Running locally with Ollama and Qwen

Run the whole pipeline on your own machine with an open-weight Qwen model served by [Ollama](https://ollama.com), so resume text never leaves it (as long as web search is not enabled). No code change is needed: Ollama exposes an OpenAI-compatible API, which the existing `qwen` provider already speaks. This setup has been tested end to end.

1. Install Ollama and pull a model:

   ```bash
   ollama pull qwen3:8b
   ```

2. Give the model enough context. CV Butler sends a resume, the extraction schema, and often a job description in one request, and Ollama's default context window can be small enough to truncate that silently. Start the server with a larger window (the OpenAI-compatible endpoint can't set it per request):

   ```bash
   OLLAMA_CONTEXT_LENGTH=16384 ollama serve
   ```

3. Point CV Butler at it in `.env.local`:

   ```bash
   LLM_PROVIDER=qwen
   QWEN_BASE_URL=http://localhost:11434/v1
   QWEN_MODEL=qwen3:8b
   QWEN_API_KEY=ollama            # ignored by Ollama, but the provider requires a non-empty value
   ```

   `ANTHROPIC_API_KEY` can stay unset in this mode.

Good to know:

- Every node relies on structured output (`.withStructuredOutput(zodSchema)`). Smaller local models can fail schema-conforming output more often than Claude, so you may occasionally see an "analysis failed" error.
- Qwen3 models have a "thinking" mode that can add latency.
- A request stops waiting for the model after 150 seconds. If your machine is slower, set `LLM_TIMEOUT_SECONDS` in `.env.local`.
- Local mode only applies to self-hosted runs; a hosted deployment (e.g. Vercel) can't reach your machine's Ollama.

### Interview preparation lookups

Interview Preparation reuses the same `TAVILY_API_KEY`, with the same opt-in behaviour: unset means no web search at all, and the plan is built from the resume, job description, and interviewer text alone. When it is set, two lookups can run. A **company** lookup, using the company name the analyst reads from the job description, grounds the "review before the interview" list and the questions to ask. An **interviewer** lookup only runs if the user typed interviewer details, and its query is built solely from the name, role, and company the analyst extracted from that text, never the raw pasted text, and only when a name is present. Results are treated as unverified: they may describe a different person with the same name, the agents are told to use professional information only, and the UI notes when search results were used. These lookups use Tavily only; the pluggable `COMPANY_RESEARCH_PROVIDER_MODULE` applies to Culture Fit matching, not here.

## Notes

- Resume files (PDF/`.docx` only — no legacy `.doc`, no scanned/OCR PDFs) are parsed in memory and never persisted; only the extracted structured data is stored.
- The **My Data** tab lists the stored resumes and results and lets the user delete one result, one resume with its results, or the whole account. The dashboard counters come from the usage log, so deleting data doesn't lower them.
- The 3-actions/day limit is a shared pool across ATS scoring, job matching, cover letters, and interview preparation (an interview prep run, despite its several agents, counts as one; each independent match — including one that uploads its own resume via `/api/analyze/match-upload` — still consumes only 1 of the 3), reset at midnight UTC.
- Switching LLM provider (`anthropic` / `qwen` / `openai` / `deepseek` / `gemini`) is a `.env` change (`LLM_PROVIDER`), not a code change — see [Architecture](#architecture-the-langgraph-pipeline).
- Analytics is unset/off by default — see [Analytics](#analytics-optional-off-by-default).
- Company web-search enrichment (`TAVILY_API_KEY`) is unset/off by default — see [Company search enrichment](#company-search-enrichment-optional-off-by-default).
