# Zen web app

The Next.js app behind Zen. For the project overview see the [main README](../README.md); for how booking, seat views and the [API](../server) work see the [developer guide](../docs/DEVELOPMENT.md).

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

## Environment

Copy `.env.example` to `.env.local`:

| Variable | Used for |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Address of the Express API. Empty runs the in-browser demo |

Payment, email, login and database settings belong to the API: see `server/.env.example`.

## Layout

| Path | What it is |
| --- | --- |
| `src/app/` | Routes: home, `event/[id]` booking, `tickets`, `login`, `signup`, `organizer` |
| `src/components/` | Booking UI, 3D stadium, home page, tickets, accounts and the organizer dashboard |
| `src/lib/` | Events, venues, booking store, API, Socket.IO and Razorpay clients |
| `public/models/`, `public/views/` | Stadium models, seat layouts and seat-view panoramas (made in Blender) |
