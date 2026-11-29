# Account setup (owner tasks)

Only you handle passwords, keys and billing. **Never paste secrets into chat.** Turn on 2FA everywhere.

## Now (needed for Step 1)
1. **GitHub:** create a **private** repo named `merogarage`, empty (no README). Tell me when it's done; I'll connect the local code.
2. **Supabase:** create a project named `merogarage-dev`.
   - Region: **Mumbai (ap-south-1)**.
   - Database password: generate a strong one and keep it in your password manager. I don't need it.
   - Tell me when it's created. I'll apply the database setup through the connected Supabase tool (you approve each step).
3. **Supabase → Authentication → Sign In / Providers → Phone:** leave it **off** for now. I'll tell you exactly what to switch on in Step 1c (test phone numbers first, real SMS later).

## Later (I'll tell you when)
- **Expo:** project for Android builds (Step 2–3).
- **Vercel:** for the customer link pages (Step 3).
- **SMS provider** (Sparrow/Aakash): account and sender name (Step 5).
- **merogarage-prod** Supabase project, separate from dev (before the pilot, Step 7).
