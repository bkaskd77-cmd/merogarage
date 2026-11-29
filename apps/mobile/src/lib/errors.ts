/** Map backend/auth errors to translation keys. Never show raw server messages to users. */
export function errorKey(err: unknown): string {
  const e = err as { message?: string; code?: string; status?: number } | null;
  const msg = (e?.message ?? "").toLowerCase();
  if (msg.includes("too_many_garages")) return "errors.too_many_garages";
  if (msg.includes("sms_disabled_in_dev")) return "errors.test_numbers_only";
  if (e?.status === 429 || msg.includes("rate limit") || msg.includes("too many")) return "errors.rate_limited";
  if (msg.includes("token has expired") || (msg.includes("invalid") && msg.includes("otp"))) return "errors.code.invalid";
  if (msg.includes("network") || msg.includes("fetch")) return "errors.network";
  return "errors.generic";
}
