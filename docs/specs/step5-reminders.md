# Step 5 spec: Reminders (free now, paid later)

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Done** (Parts A and B merged; phone check by the owner pending) · 29 Nov 2026
Pains solved: customers forget service, bluebook and insurance dates, so the garage loses repeat work (see `mvp.md`).
Owner decision (29 Nov): **free for now** (the garage taps Send on its own phone), **paid automatic SMS later**, built so it can be switched on per garage.

## 1. Goal
- The app knows who is due and prepares every message; the garage sends **today's reminders in under a minute**.
- Count how many reminded customers **come back** (for the Today screen in Step 6 and for the pilot results).

## 2. What gets reminded
- **Service due:** when a job is delivered, the next service date is set automatically (default **90 days for two-wheelers, 180 days for cars and other vehicles**; the garage can change the default in Settings and the date on the vehicle page). Kilometre-based estimates come later, once we have enough odometer history.
- **Bluebook renewal** and **insurance expiry:** dates entered on the vehicle page (Nepali BS date picker); the reminder comes a week before.
- **Custom:** a date and a short note the garage sets on a vehicle ("check brakes again").

## 3. Garage app
1. **Jobs tab banner:** "आजका रिमाइन्डर · N" (like the udharo banner), opens the Reminders screen.
2. **Reminders screen:** three groups: **Overdue** (up to 30 days), **Today**, **Next 7 days**. Each row: customer, plate, what is due (with BS date), and buttons:
   - **WhatsApp:** opens that customer's WhatsApp chat with the message already written.
   - **SMS:** opens the SMS app to their number with the message written.
   - **Done** (sent another way, e.g. a phone call), **Later** (snooze 3 days), **Skip**.
   After a tap on WhatsApp/SMS the app asks "Sent?" and marks it.
3. **Message** in the garage's name, Nepali (English if the app is in English), for example:
   "नमस्ते राम जी, गणेश अटो वर्कशप: तपाईंको बा ८६ प ४५६७ को सर्भिस गर्ने समय भयो। आउनुअघि फोन गर्नुहोस्: ९८XXXXXXXX। रिमाइन्डर नचाहिए 'रोक' लेखेर पठाउनुहोस्।"
4. **Customer said stop:** one button on the row or the customer page turns off their reminder consent (already built in Step 2).
5. **Vehicle page:** next service date, bluebook date, insurance date, custom reminder; all editable.

## 4. Rules (CLAUDE.md rule 7)
- Only customers who agreed to reminders (consent from Step 2) appear in the list.
- **No sending at night (21:00–07:00 Nepal time):** the buttons are locked with "बिहान ७ बजेपछि पठाउनुहोस्".
- Opt-out is always honoured: "रोक" / stop turns consent off; that customer disappears from the list at once.
- At most one reminder per vehicle and kind every 7 days (no spam); every send is logged (who, when, channel, kind). Cost is logged too (Rs 0 for the free way).
- Messages are only reminders the customer agreed to, never marketing.

## 5. Paid automatic later (designed in now, not switched on)
- Each garage gets a **sending mode**: *Manual (free)* now; *Automatic SMS (paid)* later.
- Automatic mode sends the same queue from the server at a fixed daytime hour through our own messaging layer (provider chosen later; never Twilio), records the provider reference and cost, and retries failures. It turns on only for garages on a paid plan, after the SMS provider decision.
- Nothing in the free version has to be rebuilt for this.

## 6. Data (generic core)
- `reminder_settings` per garage: service interval days per vehicle type, sending mode (`manual` now).
- `reminders`: org, asset, customer, kind (`service` / `bluebook` / `insurance` / `custom`), due_on (Nepal date), note, status (`scheduled` / `sent` / `skipped`; "Done" = sent with channel `call`), snoozed_until, remind_on (list date, set by the server), source job, sent_at, sent_by, channel (`whatsapp` / `sms` / `call` / `auto_sms` later), cost_paisa.
- "Came back" is counted from jobs, not stored: a job for the same vehicle within 60 days after the reminder was sent.
- The night lock is strict in the app (21:00); the server still records a send confirmed until 21:15 (tap before 21:00, "Sent?" after).
- Vehicle dates live in `assets.attributes` (rule 10): `bluebook_expiry`, `insurance_expiry` (from 2015 up to 3 years ahead). An edit that leaves them out keeps them (older app versions), a null removes them. Their reminders are due 7 days before and always follow the vehicle's date; a date that ended more than about a month ago gets no reminder.
- At most 10 upcoming custom reminders per vehicle.
- Created by the server when a job is delivered or a vehicle date changes; old scheduled reminders of the same kind are replaced, not stacked.
- Row-level security like earlier steps, indexes on (org_id, due_on, status), paged lists, audit trail.

## 7. Build parts (each reviewed, then merged)
- **Part A:** settings, service reminders created at delivery, Reminders screen with WhatsApp/SMS tap-to-send, Done/Later/Skip, night lock, 7-day spacing, opt-out, "came back" counting, Jobs tab banner.
- **Part B:** bluebook, insurance and custom dates on the vehicle page (BS date picker), their reminders in the same list.

## 8. Not in Step 5
Automatic paid SMS or WhatsApp sending (later, per garage) · kilometre-based service estimates · garage-edited message templates · any marketing messages.

## 9. Done when
- [x] Tests for the rules: next service date, night lock in Nepal time, 7-day spacing, consent and opt-out, BS dates, "came back" counting (39 core + 89 database tests).
- [x] Security tests: garage B can't see or change A's reminders; customers without consent never appear.
- [x] Reminders list loads in under 1 second with 20,000 reminders (about 110 ms on dev).
- [ ] On a phone: WhatsApp and SMS open with the right number and message; marking sent works.
- [ ] All strings in Nepali and English; typecheck, lint, tests, CI green; no new advisor warnings.
