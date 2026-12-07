/** A safe, readable PDF file name (other apps show it): ASCII letters, digits and dashes only. */
export function pdfFileName(label: string): string {
  const base = label
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "document"}.pdf`;
}
