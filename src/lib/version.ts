// Injected at build time by next.config.ts.
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "unknown";
export const COMMIT_SHA = process.env.NEXT_PUBLIC_COMMIT_SHA ?? "dev";
export const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? "unknown";
