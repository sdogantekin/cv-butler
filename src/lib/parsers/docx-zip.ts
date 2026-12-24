import JSZip from "jszip";

// A 10MB upload can expand to gigabytes, so decompression is capped.
export const MAX_DOCX_UNZIPPED_BYTES = 50 * 1024 * 1024;
export const MAX_DOCX_XML_BYTES = 10 * 1024 * 1024;
const MAX_DOCX_ENTRIES = 1000;

// Decompresses every entry while counting, without trusting the sizes declared
// in the zip headers, and throws once a cap is passed. Must run before anything
// else inflates the file. Returns the entries matching `keep` as text.
export async function readCappedDocx(buffer: Buffer, keep?: RegExp): Promise<Map<string, string>> {
  const zip = await JSZip.loadAsync(buffer);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_DOCX_ENTRIES) throw new Error("DOCX has too many entries");

  let total = 0;
  let xmlTotal = 0;
  const parts = new Map<string, string>();
  for (const entry of entries) {
    // XML parts are what get parsed into memory, so they have a tighter cap.
    const isXml = /\.(xml|rels)$/i.test(entry.name);
    const wanted = keep?.test(entry.name) ?? false;
    const chunks: Uint8Array[] = [];
    await new Promise<void>((resolve, reject) => {
      const stream = (
        entry as unknown as { internalStream(type: "uint8array"): JSZip.JSZipStreamHelper<Uint8Array> }
      ).internalStream("uint8array");
      stream
        .on("data", (chunk) => {
          total += chunk.length;
          if (isXml) xmlTotal += chunk.length;
          if (total > MAX_DOCX_UNZIPPED_BYTES || xmlTotal > MAX_DOCX_XML_BYTES) {
            stream.pause();
            reject(new Error("DOCX is too large when decompressed"));
          } else if (wanted) {
            chunks.push(chunk);
          }
        })
        .on("error", reject)
        .on("end", () => resolve())
        .resume();
    });
    if (wanted) parts.set(entry.name, Buffer.concat(chunks).toString("utf8"));
  }
  return parts;
}
