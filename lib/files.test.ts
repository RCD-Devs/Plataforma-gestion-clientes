import { describe, expect, it } from "vitest";
import { sniffFile } from "./files";

const zip = (...parts: string[]) => Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), Buffer.from(parts.join("\0"))]);

describe("sniffFile: Word", () => {
  it("acepta .docx y rechaza otros ZIP, .xlsx y Word con macros", () => {
    expect(sniffFile(zip("[Content_Types].xml", "word/document.xml"))?.ext).toBe(".docx");
    expect(sniffFile(zip("fotos/a.png"))).toBeNull();
    expect(sniffFile(zip("[Content_Types].xml", "xl/workbook.xml"))).toBeNull();
    expect(sniffFile(zip("[Content_Types].xml", "word/document.xml", "word/vbaProject.bin"))).toBeNull();
    expect(sniffFile(Buffer.from("word/document.xml [Content_Types].xml"))).toBeNull();
  });
});
