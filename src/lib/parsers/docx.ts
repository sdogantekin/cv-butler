import mammoth from "mammoth";
import { readCappedDocx } from "./docx-zip";

// Modern Office Open XML .docx only — mammoth cannot read legacy binary .doc.
export async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  // mammoth inflates the whole archive with no limit of its own.
  await readCappedDocx(buffer);
  const { value } = await mammoth.extractRawText({ buffer });
  return value.trim();
}
