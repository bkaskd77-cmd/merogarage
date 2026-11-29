/** Convert Devanagari digits (०-९) to ASCII digits (0-9). Other characters are kept. */
export function toAsciiDigits(input: string): string {
  return input.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
}

/** Convert ASCII digits (0-9) to Devanagari digits (०-९). Other characters are kept. */
export function toNepaliDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => String.fromCharCode(0x0966 + Number(d)));
}
