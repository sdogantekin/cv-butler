import { describe, expect, it } from "vitest";
import { getResumeFileError } from "./resume-file-check";

const file = { name: "cv.pdf", type: "application/pdf", size: 1000 };

describe("getResumeFileError", () => {
  it("accepts PDF and DOCX", () => {
    expect(getResumeFileError(file)).toBeNull();
    expect(
      getResumeFileError({
        ...file,
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    ).toBeNull();
  });

  it("rejects other types, oversized files and empty files", () => {
    expect(getResumeFileError({ ...file, type: "image/png" })).toBe("unsupported_file_type");
    expect(getResumeFileError({ ...file, size: 10 * 1024 * 1024 + 1 })).toBe("file_too_large");
    expect(getResumeFileError({ ...file, size: 0 })).toBe("invalid_resume_file");
  });
});
