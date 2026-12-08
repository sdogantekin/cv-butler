import { NextResponse } from "next/server";
import { APP_VERSION, BUILD_TIME, COMMIT_SHA } from "@/lib/version";

// Public, no auth: lets us confirm which build is live after a deploy.
export const dynamic = "force-static";

export function GET() {
  return NextResponse.json({ version: APP_VERSION, commit: COMMIT_SHA, builtAt: BUILD_TIME });
}
