import { bsMonthStartAd, nepalToday } from "@garage/core";
import { supabase } from "./supabase";
import { cached } from "./net";

/** Today screen numbers (one server call). `money` is null for roles that may not see income totals. */
export type TodaySummary = {
  today: string;
  money: { today_paisa: number; cash_paisa: number; qr_paisa: number; bank_paisa: number; month_paisa: number; month_start: string } | null;
  jobs: { new_today: number; delivered_today: number; received: number; working: number; waiting_parts: number; ready: number };
  dues: { customers: number; due_paisa: number };
  reminders: { due_today: number; sent_30d: number; came_back_30d: number };
};

async function getTodaySummaryLive(orgId: string): Promise<TodaySummary> {
  const { data, error } = await supabase.rpc("today_summary", { p_org: orgId, p_month_start: bsMonthStartAd(nepalToday()) });
  if (error) throw error;
  return data as TodaySummary;
}

// Read through the phone's saved copy (offline: last saved answer).
export const getTodaySummary = (orgId: string): Promise<TodaySummary> => cached(`today:${orgId}`, () => getTodaySummaryLive(orgId));
