# Account setup (owner tasks)

Only you handle passwords, keys, codes and billing. **Never paste secrets into chat.** Turn on 2FA everywhere.

## Done
- GitHub private repo `merogarage`, connected.
- Supabase project `merogarage` (Seoul), used as **dev**. Database set up and tested by Claude.

## Step 1c: phone login for testing (now)
Dev uses **fixed test numbers only**. No real SMS is sent and there's no cost. Any other number is refused, so dev can never text a real person.

**A. Hook (do this first)**
Supabase → your project → **Authentication → Hooks** → **Add hook** → **Send SMS hook**:
- Type: **Postgres**
- Schema: **private**, Function: **dev_block_sms**
- Save, and make sure it's **enabled**.

**B. Phone provider**
**Authentication → Sign In / Providers → Phone**:
1. Turn **Enable Phone provider** on.
2. If it insists on an SMS provider, Twilio is OK **for testing only**. Test numbers never send an SMS.
3. **SMS OTP Expiry:** `300` (5 minutes). **OTP length:** `6`.
4. **Test Phone Numbers and OTPs:** add three lines in this format (choose your own 6-digit code; keep it in your password manager and don't send it to me):
   - `9779800000001=<your code>` (garage owner A)
   - `9779800000002=<your code>` (garage owner B, for cross-garage tests)
   - `9779800000003=<your code>` (mechanic)
5. **Test OTPs valid until:** `2027-03-31`.
6. Save.

**C. Try it on your phone**
1. Install **Expo Go** from the Play Store.
2. On the PC (phone and PC on the same Wi-Fi), run:
   ```powershell
   cd C:\Users\bkask\Desktop\Nepal-Garage-Platform\apps\mobile
   ```
   ```powershell
   npx expo start
   ```
   If the phone can't connect, use `npx expo start --tunnel` instead.
3. Scan the QR code with Expo Go. Log in with `9800000001` and your code, then create a test garage.

## Later (I'll tell you when)
- **Expo:** project for Android builds (Step 2–3).
- **Vercel:** for the customer link pages (Step 3).
- **SMS channel:** open decision (bulk SMS or not, which provider; not Twilio). Decide before Step 5.
- **merogarage-prod** Supabase project in **Mumbai**, separate from dev, with the chosen SMS channel and **no** test numbers or block hook (before the pilot, Step 7).
