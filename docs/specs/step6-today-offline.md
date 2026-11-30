# Step 6 spec: Today screen, offline jobs, speed pass

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Done** (Parts A–D merged, phone-tested on the installed test APK) · 29 Nov 2026
Pains solved: the owner doesn't know today's income or what is waiting; internet in workshops is patchy, so the app must keep working without it (see `mvp.md`, `BUILD-PLAN.md`).

## 1. Goal
- One glance in the morning and evening: **money in today, jobs waiting, udharo, reminders**.
- **No lost work when the internet drops:** job cards keep working offline and sync later, without duplicates.
- The app opens fast on a cheap Android phone and shows the last data at once.

## 2. Today screen
**New first tab "आज"** (tabs: Today, Jobs, Vehicles, Udharo, Settings); the app opens on it. Numbers for today (Nepal calendar day, BS date on top):
1. **Money received today:** total, split cash / QR / bank, plus this BS month so far. Only recorded payments (we never hold money).
2. **Jobs:** new today, delivered today, and open jobs by status (Received / Working / Waiting parts / Ready). "Ready" shows how many are waiting for pickup; tap to open the list.
3. **Udharo:** total due and number of customers (tap → Udharo tab).
4. **Reminders:** due today (tap → Reminders), sent in the last 30 days, and how many came back.
- One server call (`today_summary`), no personal data in it, under 1 second with 20,000 jobs and 50,000 payments.
- Money numbers are shown to **owner, manager and cashier** only (mechanics see jobs and reminders, not income); the server enforces it for the totals. Individual payments on a job page stay visible to staff as before, and the udharo total stays visible to all as it already was on the Jobs tab.
- "This month" = the current BS month: the app sends the BS month's first day; the server accepts only 0–32 days back.

## 3. Offline mode
**Works offline (owner's choice: jobs + new vehicles):** see recent jobs, vehicles and customers; create job cards; add work and parts lines; change status; add a new vehicle and customer.
**Needs internet (button says so):** payments, photos upload (photos wait in a queue), share links/receipts, sending reminders, settings.

How it works:
- The phone keeps a local copy (on-device database, expo-sqlite as planned in BUILD-PLAN) of open jobs, jobs from the last 30 days and recently used vehicles/customers (capped, e.g. 2,000 vehicles).
- Every offline change gets its own random id and waits in a queue. When the internet is back, the queue is sent in order. Sending twice never creates two jobs (the server ignores a repeat of the same id).
- Job numbers come from the server: an offline job shows "नयाँ · सिंक बाँकी" until it syncs, then gets its number.
- The server's rules still win (status order, closed jobs, permissions). If a change is refused at sync, the app shows it in a "couldn't sync" list with the reason; nothing is dropped silently.
- A banner shows "अफलाइन · ३ परिवर्तन बाँकी" while changes wait.
- Same plate added offline on two phones: the server's existing rule opens the one vehicle (no duplicates).
- Privacy: the local copy holds only this garage's data, is wiped at sign-out, and never holds secrets (the login session stays in secure storage).

## 4. Speed pass (cheap phones)
- Open with the cached lists first, then refresh in the background.
- Long lists render only what is on screen; images stay small (already ~300 KB).
- Targets on a 2–3 GB RAM Android phone: cold start to the Jobs list under 3 s, list scroll without stutter, bundle size not growing much.

## 5. Data and server changes (expand only, old app versions keep working)
- `public.today_summary(p_org)` (security invoker, RLS applies): counts and totals for the Nepal day/month; money fields null for roles that may not see them.
- Jobs and job lines accept an app-made id (UUID) so a resent change is ignored instead of duplicated; small sync functions return the server's version of the row.
- No new tables for Today; indexes added where the summary needs them.

## 6. Build parts (4 parts, each reviewed, then merged)
- **A:** Today screen + `today_summary`.
- **B:** Local copy and instant start (read offline). Built as: every screen's data is saved on the phone (expo-sqlite, app-private, max ~600 entries / 30 days); no internet → the saved copy plus a yellow bar "इन्टरनेट छैन · फोनमा सेभ भएको डाटा · N मिनेट अघिको"; Today and Jobs show the saved copy at once; the 20 newest open jobs are saved in full every 15 minutes; offline search looks through saved recent vehicles; the app opens offline even when the login needs refreshing (garages saved on the phone); requests give up after 12 s (photo uploads excluded); signed photo links are never saved; everything is wiped at sign-out or when another user signs in. Not encrypted beyond the phone's own storage encryption. After the owner's phone test: vehicles open offline from the saved list; once offline the app makes no server calls (a stale login would retry for up to 30 s) and shows saved data at once; the phone reports "no connection" instantly (NetInfo), and internet is re-checked against our own server's health page every 5 s offline / 60 s online. Opening the app fresh while offline can only be tested with an installed build (Expo Go loads the app from the computer).
- **C:** Offline changes: queue, sync, "couldn't sync" list, new vehicles offline. Built as: a queue in the phone database (survives closing the app), sent in order when the internet is back (and at app start / on the Jobs tab); server functions `sync_create_job`, `sync_add_line` (ids made on the phone, repeats ignored) and `sync_set_status` (from → to; refused with "status_changed" if someone else moved the job, never moved back); a vehicle added offline is sent first and its phone id is swapped for the server's; a plate already saved on the phone opens that vehicle. Waiting jobs show "नयाँ · पठाउन बाँकी"; payments, photos, links, details/discount edits and editing waiting lines are hidden until the job is sent. Bars: yellow offline (+ "N परिवर्तन पठाउन बाँकी"), blue "पठाउँदै…", red "पठाउन सकिएन" → list with reason, "फेरि पठाउनुहोस्" or "हटाउनुहोस्". Signing out with unsent changes asks first. Rule confirmed with the owner (phone test 29 Nov): first saved wins; an offline status change is refused (red list, on that phone only) when someone else changed the job first; same change = accepted; lines never clash.
- **D:** Speed pass on a cheap phone, with measurements. Built as: signed-in start opens with the garages saved on the phone (fresh list loads behind); the login check starts in parallel with fonts/language; Settings shows the last start time. Test APK via Expo cloud build (team account bkaskds-team, profile "preview", values from the EAS "preview" environment). Found and fixed on the installed app: the internet check used HEAD, which our server answers with 405 → false "no internet"; now GET, and screens reload by themselves when the internet returns. Bundle: 3.8 MB (React Native + router ≈ 50%; zod 11% — not worth a rewrite). **Measured (owner's phone, 30 Nov): 0.3 s from app code start to the first Today screen** (Android's own app launch comes before this).

## 7. Not in Step 6
Payments offline · photos taken offline uploading in the background while the app is closed · web dashboard · reports beyond today/month · multi-phone live updates.

## 8. Done when
- [x] Tests: Nepal day/month boundaries in the summary, role hiding of money, idempotent sync (same change sent twice = one job), conflict refusals reported, cache wiped at sign-out.
- [x] Security tests: garage B gets nothing from A's summary or sync functions.
- [x] Airplane-mode test on a phone: add a vehicle and a job offline, add lines, change status, reconnect → all synced, no loss, no duplicates (including a retry after a lost response).
- [x] Today summary under 1 s with 20,000 jobs / 50,000 payments; Jobs list from cache under 3 s cold start on a cheap phone.
- [x] All strings in Nepali and English; typecheck, lint, tests, CI green; no new advisor warnings.
