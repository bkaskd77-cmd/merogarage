import { describe, expect, it } from "vitest";
import { pdfFileName } from "./pdf-name";

describe("pdf file name", () => {
  it("keeps letters and digits, turns the rest into single dashes", () => {
    expect(pdfFileName("EST-12 · 2083/84")).toBe("EST-12-2083-84.pdf");
    expect(pdfFileName("report 2083-08")).toBe("report-2083-08.pdf");
  });
  it("falls back when nothing is left", () => {
    expect(pdfFileName("मंसिर")).toBe("document.pdf");
    expect(pdfFileName("")).toBe("document.pdf");
  });
});
