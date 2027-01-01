import { env } from "@/lib/env";

// The date the policy template (dictionaries, `privacy`) last changed.
export const PRIVACY_UPDATED = "2027-01-01";

export type Recipient =
  | { kind: "ai" | "hosting" | "database"; name: string }
  | { kind: "search" | "research" | "signIn" | "analytics" };

// Everything on /privacy that depends on the deployment. null means the
// operator hasn't said who they are, so there is no page to show.
export function getPrivacyInfo() {
  const name = env.PRIVACY_OPERATOR_NAME?.trim();
  const address = env.PRIVACY_OPERATOR_ADDRESS?.trim();
  const email = env.PRIVACY_CONTACT_EMAIL?.trim();
  if (!name || !address || !email) return null;

  const ai = aiProviderName();
  const analytics = env.ANALYTICS_PROVIDER === "google";
  const recipients: Recipient[] = [];
  if (ai) recipients.push({ kind: "ai", name: ai });
  if (env.TAVILY_API_KEY) recipients.push({ kind: "search" });
  if (env.COMPANY_RESEARCH_PROVIDER_MODULE) recipients.push({ kind: "research" });
  const hosting = env.PRIVACY_HOSTING?.trim();
  if (hosting) recipients.push({ kind: "hosting", name: hosting });
  const database = env.PRIVACY_DATABASE?.trim();
  if (database) recipients.push({ kind: "database", name: database });
  recipients.push({ kind: "signIn" });
  if (analytics) recipients.push({ kind: "analytics" });

  return {
    name,
    address,
    email,
    recipients,
    analytics,
    localAi: !ai,
    transferBasis: env.PRIVACY_TRANSFER_BASIS?.trim() || null,
    authority: env.PRIVACY_SUPERVISORY_AUTHORITY?.trim() || null,
    minAge: env.PRIVACY_MIN_AGE,
  };
}

// Who receives resume text. null when the model runs on the operator's machine.
function aiProviderName(): string | null {
  switch (env.LLM_PROVIDER) {
    case "anthropic":
      return "Anthropic";
    case "openai":
      return "OpenAI";
    case "gemini":
      return "Google (Gemini)";
    case "deepseek":
      return hostedAt("DeepSeek", env.DEEPSEEK_BASE_URL, "api.deepseek.com");
    case "qwen":
      return hostedAt("Qwen", env.QWEN_BASE_URL);
  }
}

// These two can be served by other companies, so name the host they point at.
function hostedAt(model: string, baseUrl: string | undefined, ownHost?: string): string | null {
  const host = baseUrl ? URL.parse(baseUrl)?.hostname : undefined;
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return null;
  return !host || host === ownHost ? model : `${model} (${host})`;
}
