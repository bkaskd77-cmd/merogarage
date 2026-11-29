# Step 4 spec: Receipt, payments and udharo (credit)

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Part A merged; Part B built, in review** (branch `step-4b-receipts`) · 29 Nov 2026
Owner decisions (29 Nov): receipt = the same private link · "Remind" shares from the garage's phone · 2 reviewed parts · payments recorded by owner, manager and cashier; a garage setting **"Mechanics can record payments"** (off by default, owner can switch on). An owner who also works as the mechanic is the owner in the app, so they can always record payments.
Pains solved: credit (udharo) tracked by memory or notebook, so money is lost; the vehicle owner has no clear receipt (see `mvp.md`).

## 1. Goal
- Record a payment in **under 10 seconds** (cash, QR or bank transfer, full or part).
- Every unpaid rupee shows up in one **"Payment due" list**, per customer, oldest first.
- The vehicle owner gets a clear **Receipt** with Nepali (BS) dates.

## 2. Rules that don't change
- **We only record payments. No money moves through MeroGarage** (rule 8). No payment buttons or payment links in the app (rule 9).
- Documents say **"Receipt" (रसिद)**, never "Tax Invoice" (rule 5). The receipt is a record of payment, not a VAT/PAN bill. Garages that must give a VAT/PAN bill keep using their bill book (shown once as a tip in the app).
- Money in paisa; totals calculated on the server.

## 3. Garage app
1. **Job card → "Payment"**: amount (pre-filled with the balance), method (**Cash**, **QR** (eSewa/Khalti/Fonepay etc.), **Bank transfer**), optional note. Part payments allowed. The job shows *Total · Paid · Balance*.
2. **Deliver with balance**: allowed. The unpaid part becomes udharo on the customer.
3. **Customer page**: balance (udharo), list of jobs and payments, "Record payment" for older jobs.
4. **"Payment due" list** (from the Jobs tab): customers with a balance, oldest first, with amount, days overdue, call button and a "Remind" button that opens WhatsApp/Viber/SMS with a polite message in the garage's name (no SMS cost).
5. **Garage setting (owner only):** "Mechanics can record payments", off by default.
6. **Wrong entry**: a payment can't be edited or deleted. Owner/manager can **void** it with a reason; the void is kept in history and the audit trail.
7. **Receipt**: each delivered job gets a receipt number per garage (R-1, R-2…). "Share receipt" sends the same private link; the page now shows **Receipt** with payments, balance and BS dates.

## 4. Nepali calendar (BS)
- A BS ↔ AD converter in `packages/core` with a month-length table, tested against the official calendar for 2080–2086 BS.
- Receipts, payment history and the due list show BS dates (for example "२०८३ मंसिर १४"). Times stay "आज १५:३०" where that's clearer.

## 5. Data (generic core)
- `payments`: org_id, customer_id, job_id (optional), amount_paisa (> 0), method (cash/qr/bank), note, received_at, received_by, voided_at, voided_by, void_reason.
- `jobs`: add paid_paisa and balance_paisa (server-calculated from payments), receipt_no (per garage, set at delivery).
- Customer balance = sum of delivered-job balances; the due list is a paged server query (no unbounded lists).
- Row-level security like Steps 2–3; indexes on every foreign key and on (org_id, balance); every payment and void audited.

## 6. Edge cases
- Pay more than the balance → refused ("Amount is more than the balance").
- Payment before delivery (advance) → allowed, counts toward the job.
- Job reopened after payment → payments stay; balance recalculated.
- Price changes after a payment → balance updates; the estimate "changed since approval" rule from Step 3 still applies.
- Cancelled job with payments → owner/manager must void the payments first.

## 7. Not in Step 4
Automatic SMS reminders for dues (Step 5) · online payments, payment gateways, lending (never in the product, rule 8) · PDF documents · Today's income screen (Step 6) · VAT/PAN bills (need IRD approval).

## 8. Build parts (each reviewed before the next)
- **Part A:** BS calendar, payments, paid/balance, void, due list with Remind, the mechanics setting. **Built:** BS converter verified against the published calendar (14 month starts in 2081–2084 + today = 13 Mangsir 2083); 30 payment tests on dev; due list 63–121 ms with 20,000 unpaid jobs; 34 new unit tests. Advance payments are allowed up to the current job total (a payment can never exceed the balance).
- **Part B:** receipt numbers and the receipt on the link page; Share receipt. **Built:** receipt numbers per garage at first delivery (kept on re-delivery); the link shows "Receipt" with number, BS date, paid, balance and non-voided payments (no notes, no staff names, no customer phone); 14 tests on dev; 3 new web tests; checked end to end on a phone-sized screen with fake data (removed).

## 9. Done when
- [ ] BS converter: tests pass for every month start of 2080–2086 BS against the official calendar.
- [ ] Money tests: paid, balance, part payments, overpayment refused, void, reopen.
- [ ] Security tests: garage B cannot see or add A's payments; only allowed roles record and void; anonymous users see only the receipt fields through a valid link.
- [ ] Record a payment in under 10 seconds on a cheap phone; the due list loads in under 1 second with 20,000 jobs.
- [ ] All strings in Nepali and English; never "Tax Invoice"; typecheck, lint, tests, CI green; no new advisor warnings.
