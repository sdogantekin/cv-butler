import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { deleteAnalysis } from "@/lib/my-data";
import { errorResponse } from "@/lib/api-errors";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { getLocale } from "@/lib/i18n/locale-cookie";
import { RecordIdSchema } from "@/lib/schemas/upload";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const dict = getDictionary(await getLocale());
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(dict, "unauthorized", 401);
  }
  const id = RecordIdSchema.safeParse((await params).id);
  if (!id.success) {
    return errorResponse(dict, "invalid_request", 400);
  }
  if (!(await deleteAnalysis(session.user.id, id.data))) {
    return errorResponse(dict, "record_not_found", 404);
  }
  return new NextResponse(null, { status: 204 });
}
