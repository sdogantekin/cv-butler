import { AsyncLocalStorage } from "node:async_hooks";
import { DEFAULT_LLM_TIMEOUT_SECONDS } from "./timeout-default";

// One time limit shared by all LLM calls of a request, since a request makes
// several in a row. It has to end before the route's maxDuration: otherwise the
// platform kills the function and neither our error message nor the refund runs.
const deadline = new AsyncLocalStorage<AbortSignal>();

export function withLlmDeadline(
  handler: (request: Request) => Promise<Response>,
  seconds = DEFAULT_LLM_TIMEOUT_SECONDS,
) {
  return (request: Request) =>
    deadline.run(AbortSignal.timeout(seconds * 1000), () => handler(request));
}

// Passed to every model.invoke(). Outside a request (tests) there is no limit.
export function llmCallOptions(): { signal?: AbortSignal } {
  return { signal: deadline.getStore() };
}

export function llmTimedOut(): boolean {
  return deadline.getStore()?.aborted ?? false;
}
