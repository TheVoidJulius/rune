# Zen web app

The Next.js app behind Zen. For the project overview see the [main README](../README.md); for how booking, seat views and the Supabase backend work see the [developer guide](../docs/DEVELOPMENT.md).

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000. With no environment variables set, seats, other buyers and payments are simulated in the browser.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build (also type-checks) |
| `npm run start` | Serve the production build |
| `node scripts/seed-supabase.mjs` | Regenerate `supabase/seed.sql` from `src/lib/events.ts` (imports `.ts` files directly, so it needs Node 22.18 or newer) |

## Environment

Copy `.env.example` to `.env.local` and fill in only what you need:

| Variable | Used for |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Live seats and orders through Supabase |
| `CHECKOUT_SERVER_KEY` | Server-only key for confirming orders; must equal the Vault secret `checkout_server_key` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay test-mode payments |
| `ALLOW_SIMULATED_PAYMENTS` | `true` allows the simulated payment screen in a production build |

## Layout

| Path | What it is |
| --- | --- |
| `src/app/` | Routes: home, `event/[id]` booking, `tickets`, checkout API routes |
| `src/components/` | Booking UI, 3D stadium, home page and ticket components |
| `src/lib/` | Events, venues, booking store, Supabase and Razorpay clients |
| `public/models/`, `public/views/` | Stadium models, seat layouts and seat-view panoramas (made in Blender) |
| `supabase/` | Database migrations and seed data |
