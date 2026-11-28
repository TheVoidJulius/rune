# Stadia: 3D seat-picking ticket booking

Pick your exact seat in a 3D stadium, see the view from it, then pay.

## Layout

| Path | What it is |
| --- | --- |
| `blender/build_stadium.py` | Builds the cricket stadium in Blender and exports the model and the seat layout |
| `blender/stadium.blend` | The saved Blender scene ("Stadium" scene) |
| `web/public/models/stadium.glb` | Venue geometry (no seats) |
| `web/public/models/stadium-layout.json` | 40,200 seat positions in 30 blocks across 4 price categories |
| `web/` | Next.js 16 app: React Three Fiber, Tailwind, Framer Motion, Zustand |

## Run

```powershell
cd web
npm run dev
```

Then open http://localhost:3000.

## Change the stadium

Edit the constants at the top of `blender/build_stadium.py` (rows, tiers, roof, blocks, categories). Then in Blender open the Scripting tab and run the file. It rebuilds the scene and rewrites both files in `web/public/models/`.

## Photoreal "view from your seat"

`blender/render_seat_views.py` copies the stadium into a separate "StadiumRender" scene and builds it for Cycles: procedural PBR materials, real geometry for all 40k seats, a seated crowd beyond 30 m, floodlight spotlights and a twilight sky. It then renders a 360° panorama from the middle seat of each block into `web/public/views/<BLOCK>.jpg` and writes `index.json`. In the web app's seat view, the camera flies to your seat and then cuts to that block's panorama.

Render every block from the command line (Blender doesn't need to be open). Run `build_stadium.py` once first:

```powershell
& "D:\PAPAkaPhone\blender.exe" -b blender\stadium.blend --python-expr "exec(open(r'blender\render_seat_views.py').read())"
```

## How the seats work

Seats aren't modelled in Blender. The web app draws all 40k seats as one instanced mesh, coloured per seat by state. Picking uses a ray-vs-sphere test per seat instead of triangle tests, which keeps hover and click fast.

## Booking backend (Supabase)

With `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `web/.env.local` (see `web/.env.example`), bookings go through Supabase:

- **Seats:** each event stores a bitmap of seats sold before launch, plus one `seat_states` row per seat that is held or sold. Browsers follow changes live over Supabase Realtime, and Realtime presence gives the "people choosing seats" count.
- **Holds:** opening checkout calls `hold_seats`, which locks the seats for 10 minutes. The seat's primary key decides who gets it when two buyers race. Closing checkout or letting the timer run out releases them.
- **Payments:** `POST /api/checkout/order` prices your held seats in the database (`quote_hold`) and creates a Razorpay order for that amount. After you pay, `POST /api/checkout/confirm` checks Razorpay's signature, fetches the payment to make sure it's captured, and only then calls `confirm_order`. If confirming fails after the money was taken (say the hold ran out mid-payment), it refunds the payment. Each payment can be used for one order only.
- **Server key:** `confirm_order` and `quote_hold` only run with the server's `CHECKOUT_SERVER_KEY`, which must equal the Supabase Vault secret `checkout_server_key`, so browsers can't confirm seats without paying. Without Razorpay keys, development uses a simulated payment screen instead.
- **Who you are:** each browser keeps a random holder token. The database only stores its sha256, so the public seat feed can't be used to buy someone else's held seats. My tickets reads orders through `my_orders` with that token.

Setup, once per Supabase project: put a random `CHECKOUT_SERVER_KEY` in `web/.env.local` and store the same value in Vault (`select vault.create_secret('<key>', 'checkout_server_key');` in the SQL editor). For payments, add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` from Razorpay's dashboard (API Keys, test mode).

Browsers can only read venues, events and seat states. Every write goes through those functions (`web/supabase/migrations/`). To load a new or changed event, run `node web/scripts/seed-supabase.mjs` and then run `web/supabase/seed.sql` in the Supabase SQL editor.

Without the two env vars, `web/src/lib/booking.ts` keeps everything local: availability is seeded per event, other buyers are simulated, and orders are saved in localStorage.

## Not done yet

- **Accounts:** tickets belong to the browser that bought them. Signing in (Supabase Auth) would let them follow you across devices.
- **Venues:** football and concert-arena models.
