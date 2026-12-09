# Garage depth spec (blueprint Step 1)

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Draft for review** · 6 Dec 2026
From: `docs/blueprint/platform-blueprint.md` §8 Step 1. Battery readings, parts source on lines and the PDF estimate/receipt were already built in the foundations. **This step adds the rest: udharo the customer confirms (with a pay-by date and ageing), and garage reports.**
Pain solved: udharo is the garages' top pain (research score 18). Nepal has no quick court route for private credit; a balance the customer has confirmed gives the garage leverage that courts don't.

## Owner decisions (6 Dec 2026)
1. The customer confirms udharo **with one tap on the receipt link** the garage already shares.
2. When confirming, the customer **picks a pay-by date: 7, 15 or 30 days**. Since 9 Dec 2026 the garage owner sets these choices in Settings ("Udharo: time to pay": 1–3 choices of 1–90 days, default 7/15/30; migration 035).
3. Reports: **one Nepali (BS) month** (default: this month) **or the whole fiscal year** (from Shrawan 1).
4. Reports are seen by **owner, manager and cashier** (the same people who see money on Today) and can be **shared as a PDF**.
5. A receipt link **stays open while the job still has udharo, up to 180 days after delivery**, so older udharo can be confirmed too.

## 1. Udharo the customer confirms
**On the receipt link** (`/e/<token>`, delivered job with balance > 0), below the receipt:
- Text: "I agree I still owe **Rs X** to **<garage>** for job #N (receipt R-n · 2083/84)." Then three buttons: **Pay within 7 / 15 / 30 days**. One tap confirms the balance and sets the date.
- After the tap: "Thank you. Confirmed on <BS date>, pay by <BS date>." The garage name and phone are shown so the customer can call.
- Works without JavaScript (a form POST, then a redirect back), like Approve on estimates today. Link previews in WhatsApp or Viber only read the page and never confirm anything.
- **Amount check:** the form carries the amount shown. If the balance changed in the meantime (for example a payment was recorded), nothing is saved and the page says "The amount changed, please check again".
- **Wording is a record, not a contract.** We never say "legally binding". The lawyer question has been added to `docs/legal/privacy-checklist.md`.
- **Saved:** job, amount, pay-by date, time, receipt number. **Not saved:** IP address, device or location.
- **Confirming again:** a confirmation still counts while the balance is **at most** the confirmed amount, so part-payments keep it valid. If the balance grows (a reopened job was changed), the link asks again. Earlier confirmations are kept (never edited or deleted).
- Confirming is limited (at most 5 per job per day) so the link can't be spammed.

**In the garage app:**
- **Job page** (delivered, balance > 0): "Customer confirmed Rs X on <date> · pay by <date>", or "Not confirmed yet" with **Share receipt** (the existing share, now with a "Please confirm" line in the message).
- **Udharo list** (existing Payment due list), grouped by **age: 0–30, 31–60, 61–90, 90+ days** since delivery of the oldest unpaid job, with a total per group. Each customer row shows a badge: **Confirmed**, **Pay-by date passed** (red), or **Not confirmed**.
- **Remind** message (shared from the garage's phone, no SMS cost) mentions the pay-by date when there is one: "You agreed to pay by <date>."
- Everyone who sees the udharo list today keeps seeing it. Nothing changes for mechanics.

## 2. Reports
**New "Reports" screen** (from Today → "Reports", and from Settings), owner / manager / cashier only (the server refuses others):
- **Period:** a BS month picker (default this month) or **"Whole fiscal year"** (2083/84 from Shrawan 1). Nepal day boundaries (UTC+5:45), stored in UTC.
- **Money received:** total, split cash / QR / bank, and how much of it paid off older udharo.
- **Work billed** on jobs delivered in the period: total, labour vs parts.
- **Jobs:** delivered, new, and average days from received to delivered.
- **Udharo:** new udharo in the period (unpaid on delivery day), collected in the period, and **udharo now by age** (0–30 / 31–60 / 61–90 / 90+), with how much of it is customer-confirmed.
- **Top 10 services** by count and by amount (from the line descriptions, ignoring capitals and spaces).
- **Share PDF:** the same numbers on one A4 page, titled "Report" (never "invoice"), with the garage name, period and printed date. **No customer names or phones** in the PDF, so it is safe to send to an accountant.
- One server call per period (totals only, so no paging needed); under 1 second with 20,000 jobs and 50,000 payments.

## 3. Technical notes
- New table `balance_confirmations` (org_id, job_id, amount_paisa, pay_by, confirmed_at, document_id): RLS by org, append-only (no update/delete), indexed by (org_id, job_id).
- `public.confirm_balance(p_token, p_amount_paisa, p_days)`: anonymous, SECURITY DEFINER, `search_path=''`; checks that the token is valid, the job is delivered, the balance is > 0 and equals the amount, that days is 7, 15 or 30, and the daily limit. Returns confirmed / already / changed / not_due / too_many.
- `get_job_by_token` gains the latest confirmation (amount, pay_by, confirmed_at) for the receipt view. The field is optional, so old pages keep working.
- Due list function gains age group, confirmed amount and pay_by (added fields only, so older app versions keep working).
- `public.garage_report(p_org, p_from, p_to)`: checks the caller's role first, returns totals only.
- Core (`packages/core/src/udharo.ts`): `PAY_BY_DAYS`, `ageBucket`, `udharoAgeDays` (Nepal calendar days, same as the database), `confirmationCovers`, `payByPassed`, `bsMonthRange` and `fiscalYearRange` (Nepal dates), all with tests. Service names are grouped in the database (spaces and capitals ignored).
- Audit: every confirmation is written to the audit log (no personal data in the diff).

- **Link life (owner decision 5):** a job's link works until 30 days after delivery, **or up to 180 days after delivery while the job still has a balance** (`private.job_link_open`, migration 028). It closes once the job is paid, stopped or cancelled, and never lives longer than 180 days after it was made. Estimate answers keep the old rule.

## 4. Build in 3 reviewed parts
| Part | What | Check |
|---|---|---|
| **A** | Database: confirmations table, `confirm_balance`, link data, due-list fields, report function, plus SQL tests (incl. "garage B can't see A", anonymous only through a valid token) and core rules with tests | SQL tests on dev |
| **B** | Link page: confirm + pay-by buttons (worker, deploy with your OK). App: job page status, Udharo list ageing and badges, Remind text | Phone test: confirm on the link, see it in the app |
| **C** | Reports screen + PDF share | Phone test with fake data; PDF opened on the phone |

**Part A built (6 Dec 2026, branch `g1-garage-depth`):** migrations 026 (`balance_confirmations` append-only with RLS, `confirm_balance`, `get_job_by_token` + receipt/confirmation/pay-by choices, `list_dues` + confirmed/pay-by fields, `dues_ageing`, `garage_report`) and 027 (each confirmation stamped with the exact clock time, so "newest counts" never ties). A confirmation counts only for the job's current receipt and while the balance is at most the confirmed amount. 48 new database tests pass on dev, plus payments 30, receipts 14 and job link 33 again; 9 new core tests (315 in core). Security advisors: only the expected public link functions.

**Part B built (6 Dec 2026):** migration 028 (receipt link open while unpaid, up to 180 days; 7 more database tests, 55 in all, plus job links 33 again). Link page: on a receipt with a balance, "I agree I still owe Rs X to <garage> for job no. N (receipt R-n · 2083/84)" and three buttons **7 / 15 / 30 days** (a form, no JavaScript, carries the amount); notices for confirmed / amount changed / too many tries / nothing due; once confirmed it shows the date, amount and pay-by date (and says when the pay-by date has passed). 10 new worker tests (42). App: job page shows "Customer confirmed Rs X on <date> · pay by <date>" (red once passed) or "Not confirmed yet"; Share receipt asks the customer to confirm while unconfirmed; Udharo list has four age tiles (0–30 / 31–60 / 61–90 / 90+), group headers, a badge per customer (Confirmed / Pay-by date passed / Not confirmed), the pay-by date, and Remind mentions it.

**Part C built (7 Dec 2026):** Reports screen (`/reports`), opened from **Today → money card → "See reports"** and **Settings → Reports** (owner, manager, cashier; others see a short note and the server refuses them). Tabs **Month / Whole fiscal year**, with Earlier / Later (never into the future, never outside the calendar). Cards: money received (cash / QR / bank, old udharo collected), work billed (labour / parts / other / discount), jobs (new, delivered, average days), udharo (new, collected, now by age with confirmed), top 10 services by count or amount. **Share PDF**: one A4 page titled "Report" with garage name, period and printed BS date, built on the phone from the same numbers; no customer names or phones. Core: `currentPeriod`, `periodRange`, `shiftPeriod` (3 tests); PDF: 6 tests. Checked: the sample page fits one A4 page with room to spare. PDFs (reports, estimates, receipts) are written into the app's own cache with a readable name before sharing (Expo Go refused the printer's temp file); owner phone-tested 7 Dec.

## 5. Not in this step
Automatic SMS for late udharo (needs the SMS provider and the customer's consent, Step 7 release work) · online payment or payment links (never, rules 8 and 9) · interest or late fees on udharo · desktop reports · export to Tally/Excel (ask after the pilot) · reports for mechanics.

## 6. Done when
- [x] A customer can confirm a balance and pick 7/15/30 days on a cheap phone without JavaScript; a changed amount is refused.
- [x] The garage sees confirmed / pay-by passed / not confirmed on the job and in the Udharo list, grouped by age.
- [x] Reports for a BS month and a fiscal year match hand-counted fake data; the PDF has no customer names or phones.
- [x] Security tests: garage B can't see A's confirmations or reports; mechanics can't load reports; the anonymous route only works with a valid token and the right amount.
- [x] typecheck, lint, unit, worker and SQL tests pass; older app versions keep working.
