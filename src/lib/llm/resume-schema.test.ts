import { afterEach, describe, expect, it, vi } from "vitest";
import { ResumeExtractionSchema } from "@/lib/schemas/resume";

// No API calls: each provider's client gets a fake fetch, and the schema it was
// about to send is checked. Whether the provider accepts it is not covered.
const env = vi.hoisted(() => ({}) as Record<string, string>);
vi.mock("@/lib/env", () => ({ env }));

import { getChatModel } from "./provider";

type Schema = { properties: Record<string, unknown>; required: string[] };
type Body = {
  tools?: [{ input_schema: Schema }];
  response_format?: { json_schema: { schema: Schema } };
  generationConfig?: { responseSchema: Schema };
};

const PROVIDERS = [
  ["anthropic", { ANTHROPIC_API_KEY: "k", ANTHROPIC_MODEL: "claude-sonnet-4-6" }],
  ["openai", { OPENAI_API_KEY: "k", OPENAI_MODEL: "gpt-5" }],
  ["qwen", { QWEN_API_KEY: "k", QWEN_MODEL: "qwen-plus", QWEN_BASE_URL: "http://qwen.test/v1" }],
  ["deepseek", { DEEPSEEK_API_KEY: "k", DEEPSEEK_MODEL: "deepseek-chat", DEEPSEEK_BASE_URL: "http://deepseek.test" }],
  ["gemini", { GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-2.5-flash" }],
] as const;

afterEach(() => vi.unstubAllGlobals());

describe("resume extraction schema", () => {
  it.each(PROVIDERS)("reaches %s with every field required", async (provider, vars) => {
    Object.assign(env, { LLM_PROVIDER: provider }, vars);
    let body: Body | undefined;
    vi.stubGlobal("fetch", async (_url: unknown, init: { body: string }) => {
      body = JSON.parse(init.body);
      return new Response('{"error":{"message":"stop"}}', { status: 400, headers: { "content-type": "application/json" } });
    });

    await getChatModel().withStructuredOutput(ResumeExtractionSchema).invoke("resume").catch(() => {});

    const schema =
      body?.tools?.[0].input_schema ??
      body?.response_format?.json_schema.schema ??
      body?.generationConfig?.responseSchema;
    const fields = Object.keys(ResumeExtractionSchema.shape);
    expect(fields).toContain("certifications");
    expect(fields).toContain("otherSections");
    expect(Object.keys(schema?.properties ?? {})).toEqual(fields);
    expect(schema?.required).toEqual(fields);
  });
});
