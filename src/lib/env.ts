import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";
import { DEFAULT_LLM_TIMEOUT_SECONDS } from "./llm/timeout-default";

export const env = createEnv({
  server: {
    AUTH_SECRET: z.string().min(1),
    AUTH_GOOGLE_ID: z.string().min(1),
    AUTH_GOOGLE_SECRET: z.string().min(1),

    LLM_PROVIDER: z.enum(["anthropic", "qwen", "openai", "deepseek", "gemini"]).default("anthropic"),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    ANTHROPIC_MODEL: z.string().default("claude-sonnet-4-6"),
    QWEN_API_KEY: z.string().optional(),
    QWEN_BASE_URL: z.string().optional(),
    QWEN_MODEL: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().optional(),
    // DeepSeek has one official OpenAI-compatible API endpoint (unlike Qwen,
    // which is hosted by several different cloud providers with different
    // base URLs), so this one gets a real default.
    DEEPSEEK_API_KEY: z.string().optional(),
    DEEPSEEK_BASE_URL: z.string().default("https://api.deepseek.com"),
    DEEPSEEK_MODEL: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().optional(),

    // How long one request may spend on LLM calls. On Vercel it has to stay below
    // the routes' maxDuration (180); a slow local model may need more.
    LLM_TIMEOUT_SECONDS: z.coerce.number().positive().default(DEFAULT_LLM_TIMEOUT_SECONDS),

    SQLITE_DB_PATH: z.string().default("./local.db"),
    // Unset (local default) -> SQLite via SQLITE_DB_PATH. Set (e.g. injected
    // by Vercel's Neon integration in production) -> Postgres. See
    // src/db/dialect.ts. Deliberately `.min(1)` not `.url()` so it doesn't
    // reject valid Postgres connection strings with query params like
    // `?sslmode=require`.
    DATABASE_URL: z.string().min(1).optional(),

    // Shared daily action pool (ATS score + JD match together). Overridable
    // for local/manual testing so the limit doesn't have to be worked around
    // by clearing DB rows.
    DAILY_ACTION_LIMIT: z.coerce.number().int().positive().default(3),

    // Opt-in, provider-agnostic analytics — unset (the default) means zero
    // third-party script loads and zero tracking calls, for local dev and any
    // self-hosted fork. Mirrors LLM_PROVIDER's enum-switch shape. Server-only:
    // the client-side trackEvent()/trackPageview() switch reads
    // NEXT_PUBLIC_GA_MEASUREMENT_ID below instead — see the two-switch note
    // in src/lib/analytics/provider.ts.
    ANALYTICS_PROVIDER: z.enum(["google"]).optional(),

    // Opt-in web-search enrichment for the Culture Fit match dimension
    // (src/lib/search/company-search.ts). Unset (the default) means that
    // dimension is scored from resume/JD text alone with zero third-party
    // calls — mirrors ANALYTICS_PROVIDER's opt-in shape, not LLM_PROVIDER's
    // required one.
    TAVILY_API_KEY: z.string().optional(),
    // Package name of a custom CompanyResearchProvider implementation to use
    // instead of the built-in Tavily provider (dynamically imported at
    // runtime — see src/lib/search/company-search.ts). Unset (the default)
    // uses Tavily when TAVILY_API_KEY is set, or no research at all
    // otherwise. This repo never ships an implementation here itself.
    COMPANY_RESEARCH_PROVIDER_MODULE: z.string().optional(),

    // Canonical base URL for this deployment — used for metadataBase,
    // robots.txt, and sitemap.xml (src/app/{robots,sitemap}.ts, root
    // layout). Defaults to localhost for local dev and self-hosted forks
    // that haven't set a domain yet; production deployments should set this
    // to their real public URL, no trailing slash.
    SITE_URL: z.string().url().default("http://localhost:3000"),

    // Who runs this deployment, shown on /privacy. The page (and the links to
    // it) exists only when the first three are set, so a fork never publishes
    // someone else's name. The rest fill in facts the code can't know.
    PRIVACY_OPERATOR_NAME: z.string().optional(),
    PRIVACY_OPERATOR_ADDRESS: z.string().optional(),
    PRIVACY_CONTACT_EMAIL: z.string().optional(),
    PRIVACY_HOSTING: z.string().optional(),
    PRIVACY_DATABASE: z.string().optional(),
    PRIVACY_TRANSFER_BASIS: z.string().optional(),
    PRIVACY_SUPERVISORY_AUTHORITY: z.string().optional(),
    PRIVACY_MIN_AGE: z.coerce.number().int().positive().default(16),
  },
  client: {
    // GA4 measurement ID (e.g. "G-XXXXXXXXXX"). Must live here (not in
    // `server`) and keep its NEXT_PUBLIC_ prefix so it's readable from the
    // browser, since gtag.js runs client-side.
    NEXT_PUBLIC_GA_MEASUREMENT_ID: z.string().optional(),

    // Paddle.js (pricing + checkout, src/app/checkout). Opt-in and
    // experimental: /checkout returns 404 unless both are set. There is
    // deliberately no default for the environment — silently defaulting it
    // risks running checkout against the wrong Paddle account. Client token
    // is safe to expose: it can only open checkout and preview prices, not
    // act as an API key.
    NEXT_PUBLIC_PADDLE_ENV: z.enum(["sandbox", "production"]).optional(),
    NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: z.string().min(1).optional(),
  },
  experimental__runtimeEnv: {
    ...process.env,
    // NEXT_PUBLIC_ vars must appear here as an explicit, literal
    // `process.env.NEXT_PUBLIC_X` member-access expression. Next.js's
    // compiler only statically inlines that exact textual pattern into the
    // client bundle at build time — a wholesale `...process.env` spread is
    // invisible to it, so the value would silently come back `undefined` in
    // the browser without this line.
    NEXT_PUBLIC_GA_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
    NEXT_PUBLIC_PADDLE_ENV: process.env.NEXT_PUBLIC_PADDLE_ENV,
    NEXT_PUBLIC_PADDLE_CLIENT_TOKEN: process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN,
  },
});
