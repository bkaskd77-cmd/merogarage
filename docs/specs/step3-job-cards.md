# Step 3 spec: Job cards + estimate approval link

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Part A built, in review** (branch `step-3a-job-cards`) · 29 Nov 2026
Owner decisions (29 Nov): garage shares the link from its own phone (Share button) · built in 3 reviewed parts · prices suggested from past jobs · all staff may set prices (audited).
Pains solved: the vehicle owner doesn't trust the bill (no estimate) and keeps asking "is it ready?"; the garage has no record of what was done (see `mvp.md`).

## 1. Goal
- A mechanic opens a job card with 3 lines of work/parts in **under 60 seconds** on a cheap Android phone.
- The vehicle owner gets **one link** that shows the estimate and live status, and can **approve it on their phone** without installing anything.

## 2. Users
- **Garage staff** (all roles have `job.write`): create jobs, add lines, move status, share the link.
- **Vehicle owner** (no account): opens the link, sees the estimate and status, taps Approve or "Please call me".
- Another garage can never see a job. A link shows only the fields listed in §5.

## 3. Garage app screens
1. **Two tabs:** **Jobs** (default) and **Vehicles** (today's Step 2 search).
2. **Jobs tab:** open jobs grouped by status (Received, Working, Waiting parts, Ready), newest first; "+ New job".
3. **New job** (from the Jobs tab or a vehicle page):
   - Pick the vehicle (search, or "+ New vehicle" from Step 2).
   - Complaint: quick chips (Servicing, Engine oil, Brakes, Chain/sprocket, Tyre/puncture, Battery, Electrical, Clutch, Noise, Other) plus free text.
   - Odometer (km, optional), promised time (Today / Tomorrow / pick), mechanic (optional).
   - Save → the job card opens. Job numbers count up per garage (#1, #2…).
4. **Job card:**
   - Status bar: tap to move Received → Working → Waiting parts → Ready → Delivered. Cancel is separate (owner/manager).
   - Lines: labour / part / other, description, quantity, price (NPR). Descriptions and last prices are suggested from this garage's past jobs.
   - Discount (optional), total. All money in paisa; totals calculated on the server.
   - **Share estimate**: opens Android's share sheet (WhatsApp, Viber, SMS…) with a short message in the garage's name and the link.
   - Approval badge: Waiting / Approved / "Please call" / **Changed since approval** (any price change after approval asks for approval again).
   - "Approved in person" button (staff records a verbal OK).
   - Notes, status history (who, when).

## 4. Customer link page (web, no login)
- Garage name and call button, plate, job number, status timeline ("Received 10:05 · Ready 15:30").
- Estimate lines and total, clearly titled **"Estimate"** (इस्टिमेट), never "Tax Invoice" (rule 5).
- Buttons: **Approve** / **Please call me**. After approving: "Approved, thank you."
- Nepali first, English toggle. Small and fast: under 100 KB, opens in under 2 seconds on a weak 3G/4G connection.
- Hosted on Vercel (Next.js, `apps/web`). Owner task: create the Vercel project when we reach this part.

## 5. Link security and privacy
- Each job gets a long random link token (256-bit), stored server-side, **revocable** by staff ("Stop sharing") and **expiring 30 days after delivery**.
- The page reads data only through one server function that checks the token. It shows garage name/phone, plate, job number, status, lines, totals and the customer's **first name only**. No phone numbers, no other jobs, no history from other garages.
- Approve / "Please call" are recorded with time and version; repeated taps change nothing.

## 6. Data (generic core, rule 10)
- `jobs`: org_id, number (per garage), asset_id, customer_id, status, odometer_km, complaint, notes, assigned_to, promised_at, delivered_at, cancelled_at, discount_paisa, total_paisa (server-calculated), estimate_version, approved_version, approved_at, approval_method (link / in_person), created_by.
- `job_lines`: job_id, org_id, kind (labour/part/other), description, qty (up to 2 decimals), unit_price_paisa, line_total_paisa, position.
- `job_events`: status changes and approvals (who/when) for the timeline and, later, the Today screen.
- `job_links`: job_id, token, expires_at, revoked_at.
- `job_photos` (Part C): storage path, kind (before/after/damage), taken_at. Private storage bucket, photos compressed to about 300 KB on the phone, shown only through short-lived signed links.
- Row-level security like Step 2 (`private.my_org_ids()`), indexes on every foreign key and on (org_id, status), paged lists, audit trail.

## 7. Edge cases
- Price changed after approval → status "Changed since approval", the link asks again, the old approval stays in history.
- Vehicle sold mid-job → the job keeps the customer who brought it.
- Job delivered → the link still shows the final estimate (receipt and payment come in Step 4), then expires after 30 days.
- Two staff editing the same job → last save wins per line; everything is in the audit trail.
- No internet → Step 6 (offline). In Step 3 the app shows a clear "no internet" message and keeps what was typed.

## 8. Not in Step 3
Payments, receipt, udharo (Step 4) · automatic SMS (Step 5, SMS channel still open) · PDF documents · stock/inventory · offline mode (Step 6).

## 9. Build parts (each reviewed before the next)
- **Part A:** jobs, lines, status, events, Jobs tab, job card, price suggestions, money tests, security tests. **Built:** 47 unit tests (money, status rules, schemas) + 41 database tests pass on dev; no new advisor warnings. Dates in the job card are shown as relative ("Today 15:30", "2 days ago"); BS calendar dates arrive with receipts (Step 4).
- **Part B:** link tokens, the public read/approve functions, the Vercel link page (`apps/web`), Share button, approval badges. **Built:** 33 link tests on dev; page checked end to end on a phone-sized screen (Nepali and English, approve, headers, fake link → 404); 12 web tests. Waits for the owner's Vercel project for the live address.
- **Part C:** photos (private bucket, compression, signed links). **Built:** private `job-photos` bucket (JPEG only, 500 KB max), files at garage/job/photo.jpg, storage rules so only that garage's staff can upload, view or delete; photos shrunk on the phone to about 300 KB (location data dropped); viewed through 10-minute signed links; max 20 per job; 18 database tests (16 run on dev, bucket settings checked directly), 15 unit tests. Photos are staff-only for now (not on the customer link page).

## 10. Done when
- [ ] Job with 3 lines in under 60 seconds on a cheap Android phone.
- [ ] Money tests: line totals, discount, rounding, server total equals app total.
- [ ] Security tests: garage B cannot see A's jobs, lines, events, links or photos; anonymous users see a job **only** with a valid, unexpired, unrevoked token and only the §5 fields; approving with an expired or revoked token fails.
- [ ] Link page under 100 KB, opens in under 2 seconds on a throttled 3G connection, Nepali and English.
- [ ] All strings in Nepali and English; never "Tax Invoice"; typecheck, lint, tests, CI green; no new advisor warnings.
