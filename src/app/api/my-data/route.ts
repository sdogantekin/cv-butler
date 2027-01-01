import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { deleteAccount, listUserData } from "@/lib/my-data";
import { errorResponse } from "@/lib/api-errors";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { getLocale } from "@/lib/i18n/locale-cookie";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(getDictionary(await getLocale()), "unauthorized", 401);
  }
  return NextResponse.json({ resumes: await listUserData(session.user.id) });
}

// Deletes the signed-in user's account and everything stored with it. The
// client signs out afterwards.
export async function DELETE() {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(getDictionary(await getLocale()), "unauthorized", 401);
  }
  await deleteAccount(session.user.id);
  return new NextResponse(null, { status: 204 });
}
