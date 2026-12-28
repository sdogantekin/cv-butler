import { llmCallOptions } from "@/lib/llm/deadline";
import { getChatModel } from "@/lib/llm/provider";
import { ResumeExtractionSchema } from "@/lib/schemas/resume";
import type { GraphStateType } from "../state";

// Data Extraction Node (v1). Structures raw resume text into ParsedResume.
// Parameter type is narrowed to just the field this node reads (rather than
// the full GraphStateType) so it can also be called standalone, outside the
// compiled graph, wherever only extraction (no scoring) is needed — see
// /api/analyze/match-upload.
export async function extractNode(
  state: Pick<GraphStateType, "resumeText">,
): Promise<Partial<GraphStateType>> {
  if (!state.resumeText) {
    return { errors: ["extract: resumeText is required"] };
  }
  try {
    const model = getChatModel().withStructuredOutput(ResumeExtractionSchema);
    const parsedResume = await model.invoke(
      `Extract structured resume data (name, contact info, summary, experience, education, skills, languages, location, certifications, and any other sections) from the following resume text.

Date normalization: normalize every startDate and endDate to the granularity actually present in the source text — use YYYY-MM-DD if the source gives a full date, YYYY-MM if it gives a month and year, or YYYY if it gives only a year. Never invent a month or day that is not stated in the source text. If a position or program is current/ongoing (e.g. the resume says "Present" or "Current"), set endDate to null rather than using that word literally. Use null for a date field only when it is genuinely absent from the resume text — never as a placeholder for a date you're unsure how to format.

Languages: list any languages and proficiency levels explicitly stated on the resume (e.g. a "Languages" section or line) into the languages field. Leave it as an empty array if none are stated — do not guess a candidate's languages from their name, nationality, or any other proxy.

Location: extract a current city/country into the location field only if explicitly stated (e.g. in the header or contact info). Use null otherwise — do not infer it from a phone number's country code, a company's location, or any other proxy.

Certifications: list each certification or licence into the certifications field, with its issuer and date only if stated (same date rules as above). Leave it as an empty array if there are none.

Other sections: every section of the resume must end up somewhere. Anything that does not belong in one of the other fields (for example publications, projects, awards, volunteering, courses or interests) goes into otherSections: one entry per section, with the heading exactly as written on the resume (do not translate or rename it) and each item of that section as one string, keeping its wording. experience is for work experience only, so a separate volunteering section belongs here. Only use a heading that is written on the resume. The name and contact block at the top is not a section, so never make up a heading for it or for anything in it, such as profile links. Never repeat content that you already put into another field. Leave it as an empty array if there is nothing left over.

Do not fabricate any information (company names, titles, dates, degrees, skills, languages, location, certifications, section items, or descriptions) that is not present in the resume text. If a field cannot be determined from the text, use null (or an empty array for list fields) rather than guessing.

Resume text:

${state.resumeText}`,
      llmCallOptions(),
    );
    return { parsedResume };
  } catch (err) {
    return { errors: [`extract: ${err instanceof Error ? err.message : String(err)}`] };
  }
}
