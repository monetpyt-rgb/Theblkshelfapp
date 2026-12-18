# The BLK Shelf — Draft Shelf notification update

Production backend on Supabase project `njgprucvnayyiooiftaw` was migrated and deployed on December 18, 2026. The live verification returned: push keys ready = true, scheduler active = true, worker HTTP = 200, queued jobs = 0. No existing subscription was automatically opted into external alerts.

The application production build and local data isolation / notification delivery queue integration tests passed. The GitHub browser navigation failed before the frontend was published. The files in this update are **relative to the root of the existing monetpyt-rgb/Theblkshelfapp repository**. Merge them together into a release branch from current main (compare any changed existing files to current main before replacing), run build/tests, and merge the branch to deploy to Vercel. No need to change DNS or the Resend credentials.

Backend files are included for source control, reproducibility, and review (already applied):
- supabase/draft-notifications.sql
- supabase/functions/draft-notifications/index.ts
- supabase/draft-notifications-cron.sql

Frontend:
- My Shelf > Draft Shelf notifications: in-app messages, verified-account email opt-in, device-specific push opt-in, disable all devices.
- Notify Me on a public/Under Wraps project also exposes channel settings.
- iOS/iPadOS requires a supported installed Home Screen web app and user-granted permission.
- Pending external jobs recheck subscriptions, visibility, approval, sharing flags and consent. Private projects excluded; Under Wraps details redacted; no backfill. Delivery retries are bounded.
- Email/push notifications open My Shelf in the app. Device notification text is intentionally generic for lock-screen privacy.
- Live email/push delivery of a real Draft Shelf event still needs to be tested using a consenting signed-in reader and a public test project after frontend deployment.

Run `node --test tests/draft-notifications-db.test.mjs tests/author-shelf-db.test.mjs` and `npm run build` in the repo.
