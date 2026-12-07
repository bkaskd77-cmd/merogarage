# Privacy: questions for the lawyer (Foundations Part 4)

Owner: Claude (PM) · For: the owner and a Nepali lawyer · Status: **open, to be checked before owner accounts or history sharing go live** · 6 Dec 2026

Plain-language list of what MeroGarage does with personal data now that vehicle owners have accounts and can share a vehicle's history. These are **questions, not legal advice**. Background: research summary of the Individual Privacy Act, 2075 (`docs/research/2026-11-30-stakeholder-research.md`, "Regulation" table).

## What we built (Part 4A, database only)
- **Owner account:** a person signs in with their own phone (one-time code). They add a vehicle by typing its plate; it is added only if a garage already has that plate under the same phone number. At most 10 wrong tries a day.
- **What the owner sees:** their own jobs at any garage where they were the customer (same phone). Never a previous owner's jobs.
- **History sharing:** only the owner can share, in the app, and only with a garage that already has the vehicle under the owner's phone. Each share has a purpose (service, sale, loan, insurance, other), ends by itself after 90 days (at most 1 year), and can be withdrawn at any time. Every time a garage reads the shared history it is logged, and the owner can see how often. Shared history shows what was done, where, when, at what kilometres, parts and their source, and battery health. It does **not** show prices.
- **Reminder consent:** still recorded by the garage in person (as today). The owner can now see it and stop it from the app.
- **Audit:** giving and withdrawing a share is written to the receiving garage's audit trail, without personal data.

## Questions
1. **Consent form:** is a tap in the app (with purpose, recipient and end date shown) enough consent for sharing a vehicle's service history with another garage? Do we need the owner's name or a signature, or wording in Nepali?
2. **Section 23 and private firms:** how does section 23 of the Privacy Act apply to MeroGarage and to the garages using it? Who is responsible for what (the garage as the collector, MeroGarage as the platform)?
3. **Vehicles as property:** the research notes that the Act treats vehicles as property, and property details must not be shared without consent. Does a vehicle's service record count? Is our "owner consent per share" model enough?
4. **Garage-recorded reminder consent:** is a garage ticking "customer agreed" in person still enough for reminders, or should the customer confirm by SMS or in the app?
5. **Recycled phone numbers:** operators reissue old numbers. We require the plate as well as the phone. Is that a reasonable safeguard, or must we do more (for example, ask the garage to confirm)?
6. **Previous owners:** after a sale, the new owner never sees the old owner's jobs, and the old owner no longer sees the vehicle. Is that correct, or does the old owner keep a right to see their own past records?
7. **Retention:** how long may we and the garages keep job records, documents and the consent log after an account is closed? (The locked receipts may also have to be kept for tax.)
8. **Access, correction, deletion:** what must we offer an owner who asks to see, correct or delete their data? How fast?
9. **Data abroad:** our database is a cloud service outside Nepal. May a private firm keep customer data abroad (the 2081 Directive question in the research)?
10. **Breaches:** whom must we tell, and how fast, if data leaks?
11. **Privacy notice:** what must the app and the link page say (who we are, what we collect, why, rights, contact)?

12. **Udharo confirmation (Garage depth):** the customer taps "I agree I still owe Rs X … pay within 7/15/30 days" on the receipt link (no IP or device saved). What weight does this have as evidence (Electronic Transactions Act 2063, Muluki Civil Code)? Is our wording safe, and should we store anything more (or less)?

13. **E-Commerce Act 2081, parts quotes:** if parts sellers reply inside MeroGarage with price, availability and ready time, but the order and payment happen offline between garage and seller, is that "facilitating the sale … through an electronic platform" (s.2(g)) or only "providing information" (proviso to s.2(l))? Would an in-app "accept quote" button change the answer?
14. **B2B scope:** buyers include institutions. Are garage–seller purchases in scope? Would each seller who answers need its own s.5 listing?
15. **If we list under s.5:** which duties apply to a tool with no checkout and no payment (s.6 details, s.14, and the E-Commerce Directive 2082 rules on gateways, e-invoices, cyber audit)? Please supply the official Directive text.
16. **Seller stock lists:** would a seller's private "usually in stock" list, with or without prices, count as listing goods for sale (s.14(e) seller agreements, s.6 details)?
17. **Penalty route:** if we were found unlisted, is it s.22 (fine) or s.23 (prison possible)? Does a written legal opinion reduce that risk?
18. **Garage estimates and receipts by link:** a garage sends its own estimate by our link and the customer approves it there (built). Is that e-commerce for the garage or for us under the 2081 Act? (Today: the garage is the only seller and pays nothing through us.)

## After the lawyer answers
Record each answer in `docs/decisions.md`, change the app where needed, then mark this file "checked" with the date.
