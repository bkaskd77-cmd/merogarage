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

## Step 7 Part B: Cloudflare for the customer link page (free plan, business use allowed) — DONE 30 Nov
Live at **https://merogarage-link.merogarage.workers.dev** (Worker `merogarage-link`, subdomain `merogarage`). The app reads it from `EXPO_PUBLIC_LINK_BASE_URL` (local `.env.local` + EAS "preview" environment).

1. Create a free account at **dash.cloudflare.com** (your email), and turn on **2FA**.
2. In **Workers & Pages**, choose your free **workers.dev subdomain** (for example `merogarage`). The page will live at `https://merogarage-link.<subdomain>.workers.dev`.
3. Claude starts `wrangler login` in a terminal tab: a browser window opens, you sign in and click **Allow**.
4. Claude deploys the page and sets its two public values as Wrangler secrets (never shown or committed), then puts the address into the app so the Share button works.
Note: Cloudflare recommends a custom domain for business-critical sites; the workers.dev address is fine for the pilot, a real domain later.

## Step 6 Part D: test APK (installed app, for real speed numbers)
1. **Sign in to Expo** in the terminal (Claude starts `npx.cmd eas-cli@latest login` in a terminal tab; you type your Expo email/username and password there). Turn on **2FA** for your Expo account.
2. Claude runs `eas init`: it creates the project "nepal-garage-platform" in your Expo account and writes its id into `app.json`.
3. **Add 2 values** at expo.dev → your project → **Environment variables** → environment **preview**, visibility *Plain text*, copied from `apps/mobile/.env.local`:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public key, not a secret)
   (`.env.local` is never uploaded, so the cloud build needs these.)
4. Claude starts the build (`eas build -p android --profile preview`). The first time it asks to **generate a keystore**: answer **Yes** (Expo keeps it safe).
5. After 10–30 minutes you get a link/QR: open it on your phone, download the APK, allow "install unknown apps" once, install. It talks to the **dev** database (test data only).

## Later (I'll tell you when)
- **Expo:** project for Android builds (Step 2–3).
- **SMS channel:** open decision (bulk SMS or not, which provider; not Twilio). Decide before Step 5.
- **merogarage-prod** Supabase project in **Mumbai**, separate from dev, with the chosen SMS channel and **no** test numbers or block hook (before the pilot, Step 7).
