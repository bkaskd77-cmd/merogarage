/** Public app settings from .env.local (EXPO_PUBLIC_* values are public by design; never put secrets here). */
const base = (process.env.EXPO_PUBLIC_LINK_BASE_URL ?? "").trim().replace(/\/+$/, "");

/** True once the owner has set the web address of the estimate link page. */
export const linkPageReady = /^https:\/\/[^\s/]+/.test(base);

export const estimateLink = (token: string) => `${base}/e/${token}`;

/** The QR check page of a locked estimate/receipt (Foundations Part 3). */
export const docCheckLink = (code: string) => `${base}/d/${code}`;
