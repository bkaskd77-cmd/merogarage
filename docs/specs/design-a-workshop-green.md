# Design: Direction A "Workshop Green"

Owner: Claude (PM/architect) · Reviewer/approver: you · Status: **Chosen 29 Nov 2026 · D1–D3 merged · D4 built, in review** (branch `design-d4-link-page`)
Mockups: the private canvas "MeroGarage design directions" (Direction A row: Jobs and Job card).

## 1. Feel
Calm and trustworthy. White cards on a soft green-grey background, one green brand colour, clear status pills, big touch targets. Easy to read on a cheap phone in a workshop.

## 2. Foundations
- **Colours:** background `#F4F7F5`; cards `#FFFFFF` with border `#E1E8E4`; brand green `#0B6E4F` (pressed `#08573F`); text `#17201C`; muted text `#55625C`; success pill `#E3F2EA` / `#0B6E4F`; waiting/warning pill `#FFF3D6` / `#6B4600`; "ready" blue `#1F6FB2`; money due `#8A3B00`. All text meets 4.5:1 contrast.
- **Type:** Mukta (Nepali + English in one font): 13 small, 15 body, 17 section, 19–22 titles; weights 400/600/700.
- **Shape:** card radius 14, buttons 12, pills fully round; spacing on a 4-px grid (8/12/14/16/20).
- **Touch:** everything tappable at least 44 px; main buttons 52–56 px.

## 3. Components
Top bar (date in BS, garage name, search) · bottom tab bar with 4 tabs: **काम, गाडी, उधारो, सेटिङ** · round "+ नयाँ काम" button above the tab bar · job card (plate, customer and complaint, status pill, total, time) · status stepper (आएको → काम हुँदै → तयार → दिइसकियो) with one big "next" button · line list with totals (total, paid, balance) · outline buttons for secondary actions · photo tiles · due banner (उधारो) on the Jobs tab.

## 4. Build steps (each reviewed before the next)
- **D1 Look and navigation:** theme file, Mukta font, restyled base components (screen, card, pill, buttons, fields), bottom tab bar (Jobs, Vehicles, Udharo, Settings), "+ New job" button. **Built:** `src/ui/theme.ts`, `src/ui/icons.tsx` (own line icons via react-native-svg, no icon font), restyled `src/ui/kit.tsx` (top bar with back arrow, Card, Pill, Fab, outline buttons), tab group `src/app/(tabs)`; Settings tab now holds role, language and sign out.
- **D2 Jobs list and job card:** cards as in the mockup, status stepper, lines and totals, approval and payment blocks, photos. **Built:** udharo banner and status-grouped job cards with one status pill each (call request, approved, price changed, awaiting approval, no estimate); job card with plate and call button in the top bar, stepper + one "next" button (other statuses behind "Pick another status"), details, work and parts with totals, payments card, approval note, photo tiles with a camera tile, history; forms close with the back arrow.
- **D3 Forms and other screens:** new vehicle, new job, vehicle and customer pages, due list, settings, login and create garage. **Built:** forms grouped into cards (vehicle / customer; problem / details), plate check shown as a pill, vehicle and customer pages with call button in the top bar and cards for owner, history, udharo, vehicles and SMS reminders; sign-in screens with the app mark and a short line about the app; old "Cancel" links removed where the back arrow does the same.
- **D4 Customer link page:** estimate and receipt page in the same look. **Built:** same colours, cards, status pill and progress steps; tinted boxes for approval and delivery; short "फोन" call button; no web font (the phone's own Devanagari font, so nothing extra loads and no visitor data goes to a font service); still no scripts, about 6 KB; 3 new tests; checked on a phone-sized screen with fake data (removed).

## 5. Rules kept
Nepali first with English switch; never "Tax Invoice"; no emoji as icons (simple line icons); works on cheap Android phones; no change to how data is stored or checked.
