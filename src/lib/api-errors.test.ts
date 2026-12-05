import { afterEach, describe, expect, it, vi } from "vitest";
import type { Dictionary } from "@/lib/i18n/get-dictionary";
import { errorResponse, summarizeErrorDetail } from "./api-errors";

const dict = { errors: { analysis_failed: "Something went wrong.", invalid_request: "Bad request." } } as unknown as Dictionary;

const PROVIDER_DETAIL =
  'extract: 404 {"type":"error","error":{"type":"not_found_error","message":"model: x was not found."},"request_id":"req_123"}\n\nTroubleshooting URL: https://example.com';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("errorResponse", () => {
  it("omits raw details from the response in production but logs a summary", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = errorResponse(dict, "analysis_failed", 502, { details: [PROVIDER_DETAIL] });
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body).toEqual({ error: "Something went wrong." });
    expect(JSON.stringify(logSpy.mock.calls)).toContain("not_found_error");
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain("req_123");
  });

  it("includes details outside production, to help local debugging", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const body = await errorResponse(dict, "analysis_failed", 502, { details: ["a"] }).json();

    expect(body.details).toEqual(["a"]);
  });

  it("keeps other extra fields and falls back for unknown codes", async () => {
    const body = await errorResponse(dict, "not-a-code", 400, { remaining: 2 }).json();

    expect(body).toEqual({ error: "Bad request.", remaining: 2 });
  });
});

describe("summarizeErrorDetail", () => {
  it("keeps the stage, status, type, and provider message of a provider error", () => {
    expect(summarizeErrorDetail(PROVIDER_DETAIL)).toBe("extract: 404 not_found_error - model: x was not found.");
  });

  it("reduces anything else to the stage so resume content is never logged", () => {
    expect(summarizeErrorDetail('score: Failed to parse. Text: {"fullName":"Ada Lovelace"}')).toBe(
      "score: (no provider error)",
    );
  });
});
