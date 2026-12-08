# Parts desk spec (blueprint Step 4, garage side first)

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Part A done** (merged 8 Dec 2026, owner phone-tested) · Part B next · Part C waits for the lawyer
Evidence: `docs/research/2026-12-07-next-module.md` (and the 30 Nov stakeholder research).
Pain: parts are the garages' second-biggest pain (score 18, daily). Parts are slow (EV parts take weeks to months), sometimes fake, and the customer keeps calling "when is my bike ready?". Today the garage tracks pending parts in its head and in chat threads.

## Why this, and why this way
- **Next module = Parts, before Fleet and Certificates.** The owner account (Step 2) is mostly built already. Certificates need a bank or authorised-centre partner and the lawyer's wording first. Fleets matter less (score 12) and buy slowly. Parts hurt every garage every day.
- **Garage side first; sellers stay off the platform for now.** Under the E-Commerce Act 2081, sellers sending prices through MeroGarage may make us an "intermediary": listing duties, and for some breaches up to 3 years' prison. Until a lawyer answers, the garage sends its asks **from its own phone** (WhatsApp, Viber or SMS, like reminders today), and MeroGarage keeps only the garage's own records. No seller account, no seller page, no seller prices on our servers.
- **Built on the lessons:** start from the job card; use the garage's **own sellers** (platforms that replaced them failed); no open bidding (PartPurja failed); any messenger; never promise fit or "genuine"; money stays between garage and seller.

## Build in 3 reviewed parts
| Part | What | Needs |
|---|---|---|
| **A** | Parts on the job: what to get → asked → ordered → arrived; ask sellers from the phone; expected date; tell the customer; parts list across jobs | Nothing new |
| **B** | Seller book and purchases: what the garage paid each seller, what it still owes them (seller dues), parts margin in reports | Part A |
| **C** | Seller replies by link, then the parts-seller workspace (blueprint Step 4 proper) | **The lawyer's answer** on the E-Commerce Act; then its own spec update |

## Part A — parts on the job
**Where:** Job page → **"Work and parts"**: each part line can carry its getting status, shown right under the line with its next buttons (changed 8 Dec 2026 after the owner's phone test: one list, not two). Also **Today → "Parts waiting"** (count, late ones in red) → the list of all open parts across jobs.

**Add a part to get** (any staff, open job): add or edit a **part line** and tick **"Need to get this part (not in stock)"**. The price can be 0 until the seller answers. Unticking before ordering makes it "not needed". The status lives in `part_requests` linked to the line, never on the line itself, so it never changes the estimate or the approval.

**Ask sellers** (any staff): builds a short message and opens the phone's share sheet (WhatsApp / Viber / SMS / any app):
> Namaste. Do you have these parts for **Honda Shine 2022 (petrol)**? 1) Clutch plate × 1 (part no. 22201-K…) 2) … Price and when ready? — **<garage name>, <garage phone>**
- Never in the message: customer name, customer phone, plate. **Chassis number only if the garage ticks "Add chassis number"** (off by default; it helps the seller find the exact part).
- Nepali or English (the app's language). The garage can add a photo in the chat itself.
- After sharing, the app asks **"Asked whom?"**: pick from the garage's sellers or type a new name (+ phone, optional). The part shows "Asked: Teku Auto, Shrestha Parts".

**Status per part:** To get → Asked → Ordered → Arrived (or Not needed).
- **Ordered:** from which seller, **expected date** (BS calendar; quick picks Today / Tomorrow / 3 days / 1 week / other), optional quality the seller promised: genuine / local / used.
- **Buttons under the line:** To get / Asked → **Ordered** · **Got it**; Ordered → **Arrived** · **Edit** (date, seller, quality). Arrived shows ✓ with the seller.
- **Line deleted:** a part not yet ordered becomes "not needed"; an ordered part stays (it is coming) and shows under the lines as "not on the bill yet", with Arrived / Not needed.
- **Never lose the money (owner, 8 Dec 2026):** when a part arrives without a line, the app asks **"Add it to the bill?"** and opens the line form filled in (name, qty, part number, seller, source); saving links the part to the new line. Until then it stays under the lines with **Add to bill**. When a part arrives on a line still at **Rs 0**, the app asks **"Add the price?"**. At **delivery**, the existing check also lists parts arrived but not billed, and part lines at Rs 0 (never blocks; "customer brought" parts are skipped).
- **Customer agrees first:** the normal order is ask sellers → put the price on the line → share the estimate → the customer approves on the link (or in person) → order. The order screen shows a reminder while the estimate is not approved (it never blocks: urgent cases and phone approvals happen).
- When a part is ordered and the job is still "Working", the app offers **"Set job to Waiting parts?"** (one tap, never automatic).
- Late = expected date passed and not arrived (red on the card, the list and Today).

**Tell the customer** (when a part is ordered): shares from the garage's phone:
> Your Honda Shine is waiting for a part (clutch plate). Expected by 25 Mangsir. — <garage>
- The **job link page** shows the same line ("Waiting for parts, expected by …") while the job is in Waiting parts. No part prices on the link page.

**Parts list** (from Today, and from the Jobs tab): all open parts of the garage, late first, then by expected date; filter To get / Asked / Ordered; 30 per page.

**Who:** all staff can add, ask, and mark ordered/arrived (mechanics often do this). Removing a part (only before it is ordered): the person who added it, or owner/manager. Each part shows when it was asked, ordered and arrived; every change is in the audit log (who, when, which fields). Parts do not write job timeline events, so older app versions keep showing the timeline correctly.
**Offline:** reading works from the saved copy; adding and changing parts need internet in Part A (like payments and photos). The share sheet itself works offline.
**Data:** `part_requests` (org, job, vehicle, name, qty, part number, note, status, seller, expected date, quality, asked/ordered/arrived times, created by) and `part_asks` (part, seller name/id, asked at). `part_sellers` (garage's private seller book: name, phone, area, notes). RLS by garage; indexes on (org, status, expected date) and (job). Pagination everywhere.

## Part B — seller book and purchases (garage's own bookkeeping)
- **Seller book** (Settings → Sellers, and from "Asked whom?"): name, phone, area, what they sell (bike / car / EV; genuine dealer / local / used), notes. Call or message a seller from here.
- **Purchase** when a part arrives: price paid (cost), paid now (cash / QR / bank) or **on credit**.
- **Seller dues:** what the garage owes each seller, oldest first, with ageing; record a payment to a seller. Only recorded: money goes directly from garage to seller, never through us.
- **Costs are private:** purchase prices and seller dues are seen by owner, manager and cashier only, enforced by the database (mechanics never see costs).
- **Reports** (from Garage depth) gain: parts bought, parts sold, parts margin, seller dues now.

## Part C — seller replies (after the lawyer)
Sellers who join are matched to garages' seller-book entries **by phone number**, so a garage sees "on MeroGarage" next to a seller it already uses and chooses whether to ask through the app. The seller gets a link with the ask (no app, no login) and taps: have it / not, price, ready when, genuine / local / used. Replies are seen only by the garage that asked. Later: the parts-seller workspace (requests from many garages, quotes, garage credit accounts) as in the blueprint. **Not started until the lawyer answers** questions 13–17 in `docs/legal/privacy-checklist.md`.

## Edge cases
- The job is delivered or cancelled while parts are open → parts become "Not needed" unless they were ordered (those stay, marked "job closed", so the garage remembers the order).
- The same part is asked of several sellers → one part, many "asked" entries.
- The vehicle has no make/model → the message names the vehicle type (e.g. "Two-wheeler"), or "a vehicle". It uses make, model and fuel; there is no year field.
- Two people change the same part at once → the last change wins; both are in the audit log.
- Old app versions: they never see parts (new tables only); nothing they use changes.

## Done when
- [x] (Part A) A front-desk user adds two parts to a job and sends one ask to a seller on WhatsApp in under 30 seconds; the message has the vehicle but no customer name, phone or plate.
- [x] (Part A) Ordered parts show the expected date; late parts are red on the job, the parts list and Today; the customer message and the link page show the expected date.
- [x] (Part A) Parts live on their job lines; a part arriving without a line is offered onto the bill with source and seller filled in; Rs 0 and unbilled parts are flagged on arrival and at delivery.
- [ ] Security tests: [x] garage B can't see A's parts, asks or sellers (Part A); [ ] (Part B) mechanics can't read purchase prices or seller dues.
- [x] (Part A) typecheck, lint, unit, worker and SQL tests pass; older app versions keep working (expand-only migrations 029–031).

## Decided by Claude (PM); you may change any of these
1. Garage side first; seller replies wait for the lawyer.
2. Chassis number in the ask: off by default, the garage ticks it.
3. All staff can handle parts; only costs (Part B) are limited to owner, manager and cashier.
4. "Set job to Waiting parts" is offered, never automatic.
5. Parts changes need internet in Part A (offline later if the pilot asks for it).
