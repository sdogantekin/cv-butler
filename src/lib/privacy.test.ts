import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({}) as Record<string, string | number | undefined>);
vi.mock("@/lib/env", () => ({ env }));

import { getPrivacyInfo } from "./privacy";

const OPERATOR = {
  PRIVACY_OPERATOR_NAME: "Jane Example",
  PRIVACY_OPERATOR_ADDRESS: "Example Street 1",
  PRIVACY_CONTACT_EMAIL: "privacy@example.com",
};

beforeEach(() => {
  for (const key of Object.keys(env)) delete env[key];
  Object.assign(env, { LLM_PROVIDER: "anthropic", PRIVACY_MIN_AGE: 16 });
});

describe("getPrivacyInfo", () => {
  it.each(Object.keys(OPERATOR))("has no page without %s", (missing) => {
    Object.assign(env, OPERATOR, { [missing]: "  " });
    expect(getPrivacyInfo()).toBeNull();
  });

  it("lists only what the deployment uses", () => {
    Object.assign(env, OPERATOR);
    expect(getPrivacyInfo()?.recipients).toEqual([{ kind: "ai", name: "Anthropic" }, { kind: "signIn" }]);
  });

  it("adds search, hosting, database and analytics when configured", () => {
    Object.assign(env, OPERATOR, {
      TAVILY_API_KEY: "k", PRIVACY_HOSTING: "Host", PRIVACY_DATABASE: "Data", ANALYTICS_PROVIDER: "google",
    });
    expect(getPrivacyInfo()?.recipients.map((r) => r.kind)).toEqual(["ai", "search", "hosting", "database", "signIn", "analytics"]);
  });

  it.each([
    ["http://localhost:11434/v1", null],
    ["https://llm.example.com/v1", "Qwen (llm.example.com)"],
  ])("names the host behind QWEN_BASE_URL %s", (url, name) => {
    Object.assign(env, OPERATOR, { LLM_PROVIDER: "qwen", QWEN_BASE_URL: url });
    const info = getPrivacyInfo();
    expect(info?.localAi).toBe(name === null);
    expect(info?.recipients.find((r) => r.kind === "ai")).toEqual(name ? { kind: "ai", name } : undefined);
  });
});
