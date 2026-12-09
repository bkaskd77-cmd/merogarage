# Pay before pickup and the delivery step

Status: built 9 Dec 2026 (branch `s6-pay-at-delivery`), waiting for the phone test. Link page **not deployed** (needs the owner's OK).

## Why
A receipt is not udharo by default. When the job is done the customer should be able to pay the garage online before coming, and at delivery the garage must say out loud whether the customer paid or takes it on udharo.

## Who
- **Owner**: saves the garage's own eSewa ID, Khalti ID and/or bank (name, account name, number) and an optional note (Settings → "Where customers can pay").
- **Customer** (link page, no login): sees the details and taps "I paid by eSewa / Khalti / bank transfer".
- **Owner, manager, cashier** (mechanics only if allowed): answer the claim — Received (record) or Not received.

## Steps
1. Job is **ready** or **delivered** with a balance → the link page shows "Pay the garage directly" with the garage's details and a note that MeroGarage never receives the money.
2. Customer pays in their own eSewa/Khalti/bank app, then taps "I paid by …" (amount = the balance). This is only a message.
3. Today shows "Customers say they paid (n)"; the job page shows "The customer says they paid Rs X by eSewa".
4. Garage checks its own account → **Received, record it** (amount prefilled, editable; eSewa/Khalti → QR/wallet, bank → bank) or **Not received** (the link page tells the customer to call). If the balance is already 0: **Received, already recorded**.
5. Delivery with money open → **Paid now** (cash/QR/bank; less than the balance leaves the rest as udharo) or **Deliver on udharo** (then offer to send the receipt for the customer to confirm). A pending claim is shown there too.

## Rules and edge cases
- Claims never change the balance. One open claim per job; at most 5 a day per job.
- Methods the garage did not set cannot be claimed. Amount over the balance → "The amount changed".
- Older app / worker / database: every new field is optional; nothing breaks.
- No QR image yet (Fonepay): later, with storage and size limits.

## Security
- `org_pay_details`: RLS select for members; write only via `set_pay_details` (owner, audited without the numbers).
- `payment_claims`: RLS select for members; no direct writes. `claim_payment` (public key) checks the link like `confirm_balance`. `resolve_payment_claim` checks membership + `can_record_payment`; the payments trigger still checks the balance.
- Tests: `supabase/tests/database/pay_before_pickup.test.sql` (36), link page tests, core `paytopickup.test.ts`.

## Done when
Owner sets details; link page shows them on a ready job; "I paid" shows on Today and the job; Received records it; Not received shows on the link; delivery asks Paid now / udharo.
