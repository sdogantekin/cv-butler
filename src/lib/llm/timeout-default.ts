// Its own file because env.ts is also bundled for the browser, where
// deadline.ts (node:async_hooks) can't go.
export const DEFAULT_LLM_TIMEOUT_SECONDS = 150;
