/** Map backend/auth errors to translation keys. Never show raw server messages to users. */
export function errorKey(err: unknown): string {
  const e = err as { message?: string; code?: string; status?: number } | null;
  const msg = (e?.message ?? "").toLowerCase();
  if (msg.includes("too_many_garages")) return "errors.too_many_garages";
  if (msg.includes("sms_disabled_in_dev")) return "errors.test_numbers_only";
  if (msg.includes("plate_invalid")) return "errors.plate.invalid";
  if (msg.includes("attributes_invalid")) return "errors.vehicle.invalid";
  if (msg.includes("customers_org_phone_uq")) return "errors.phone_exists";
  if (msg.includes("assets_org_ident_uq")) return "errors.plate_exists";
  if (msg.includes("part_purchases_part_uq")) return "errors.purchase_exists";
  for (const k of ["job_closed", "status_not_allowed", "approval_version_mismatch", "assignee_not_member", "too_many_photos", "photo_too_big", "amount_over_balance", "void_reason_required", "already_voided", "void_payments_first", "no_consent", "too_soon", "quiet_hours", "reminder_closed", "settings_invalid", "due_invalid", "channel_invalid", "too_many_reminders", "status_changed", "sync_depends", "id_required", "pan_required", "no_drive_battery", "too_many_readings", "no_lines", "receipt_follows_job", "already_cancelled", "reason_required", "document_locked", "calendar_out_of_range", "not_your_vehicle", "not_your_garage", "days_invalid", "too_many_parts", "expected_invalid", "seller_invalid", "too_many_sellers", "parts_invalid", "too_many_asks", "seller_exists", "purchase_date_invalid", "amount_over_due", "pay_details_invalid", "claim_resolved"]) {
    if (msg.includes(k)) return `errors.${k}`;
  }
  if (e?.code === "42501" || msg.includes("forbidden") || msg.includes("permission denied")) return "errors.forbidden";
  if (e?.code === "P0002" || msg.includes("not_found")) return "errors.notFound";
  if (e?.status === 429 || msg.includes("rate limit") || msg.includes("too many")) return "errors.rate_limited";
  if (msg.includes("token has expired") || (msg.includes("invalid") && msg.includes("otp"))) return "errors.code.invalid";
  if (msg.includes("network") || msg.includes("fetch")) return "errors.network";
  return "errors.generic";
}
