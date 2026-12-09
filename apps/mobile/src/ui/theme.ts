/**
 * Design direction A "Workshop Green" (docs/specs/design-a-workshop-green.md).
 * One place for colours, fonts and shapes. All text colours meet 4.5:1 contrast on their background.
 */
export const colors = {
  bg: "#F4F7F5",
  card: "#FFFFFF",
  border: "#E1E8E4",
  line: "#EEF2F0",
  primary: "#0B6E4F",
  primaryPressed: "#08573F",
  text: "#17201C",
  muted: "#55625C",
  okBg: "#E3F2EA",
  ok: "#0B6E4F",
  warnBg: "#FFF3D6",
  warn: "#6B4600",
  infoBg: "#E6F0FA",
  info: "#1F5F99",
  due: "#8A3B00",
  danger: "#B42318",
  dangerBg: "#FDECEA",
  white: "#FFFFFF",
} as const;

/** Mukta covers Nepali and English. On Android the weight must be chosen by font name, not fontWeight. */
export const fonts = {
  regular: "Mukta_400Regular",
  semibold: "Mukta_600SemiBold",
  bold: "Mukta_700Bold",
} as const;

/**
 * Line height for Mukta text. Mukta's letters need 1.66 × the font size (measured from the font file); with less,
 * Android cuts the tops and bottoms of Nepali letters (ि ँ on top, ु ू ्र below). Never set a smaller lineHeight.
 */
export const lh = (fontSize: number) => Math.ceil(fontSize * 1.66);

export const radius = { card: 14, button: 12, pill: 999 } as const;

/** 4-px spacing grid. */
export const space = (n: number) => n * 4;
