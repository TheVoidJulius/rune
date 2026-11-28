# Stadia developer guide

Everything behind the scenes: how the stadiums are made, how the seat views are rendered, and how booking works. For the overview, see the [README](../README.md).

## Project map

| Path | What it is |
| --- | --- |
| `blender/build_stadium.py` | Riverside Oval (cricket): builds the stadium in Blender, exports the model and seat layout |
| `blender/build_football.py` | Harbour Park (football): closed bowl, VIP skyboxes, roof ring, parkland with paths and trees |
| `blender/render_seat_views.py` | Cycles 360° seat views for Riverside Oval (`LIGHTING` day or night) |
| `blender/render_football_views.py` | Cycles 360° seat views for Harbour Park, including from inside each skybox (`LIGHTING` day or night) |
| `blender/*.blend` | The saved Blender scenes ("Stadium", "Football") |
| `web/public/models/` | Venue geometry (`.glb`, no seats), seat layouts (`*-layout.json`), park trees |
| `web/public/views/` | Seat-view panoramas: cricket night in `views/`, cricket day in `views/day/`, football in `views/harbour-park/<day or night>/` |
| `web/public/art/` | Stadium cut-outs (rendered in Cycles) used on the home page and tickets |
| `web/` | Next.js 16 app: React Three Fiber, Tailwind, Framer Motion, Zustand |
| `web/supabase/` | Database migrations and seed data |
| `.claude/skills/` | 94 Blender skills (MIT, from arjun988/blender-skills) |

## Run the app

```powershell
cd web
npm install
npm run dev
```

Open http://localhost:3000. Without Supabase settings the app runs fully offline (see [Booking backend](#booking-backend-supabase)).

`/dev/tickets` shows sample tickets for design review. It only exists in development.

## Change a stadium

Edit the constants at the top of `blender/build_stadium.py` or `blender/build_football.py` (rows, tiers, roof, blocks, categories). Then in Blender open the Scripting tab and run the file. It rebuilds the scene and rewrites the files in `web/public/models/`.

## Seats

Seats aren't modelled in Blender. The web app draws all 50k+ seats as one instanced mesh, coloured per seat by state. Picking uses a ray-vs-sphere test per seat instead of triangle tests, which keeps hover and click fast. Near the camera, in the seat close-up, seats swap to a detailed, clear-coated model.

## The booking dive

The booking page follows the camera down: an aerial over the park where hovering lights up a whole stand, then the stand from above the pitch, then a block square-on, then a close-up of the seat you picked with a paper ticket (your view, row, seat, gate, price and an upgrade offer). "See the view" opens the block's panorama. Breadcrumbs or Esc step back up.

Day games (before 6 pm) are lit by a late-afternoon sun, evening games by floodlights. The web app and the Cycles renders use the same sun direction.

## Photoreal "view from your seat"

The render scripts copy the stadium into a separate render scene and build it for Cycles: procedural PBR materials, real geometry for every seat, and either a golden-hour sun or floodlights. They then render a 360° panorama from the middle seat of each block (and each skybox) and write `index.json`. In the web app's seat view, the camera flies to your seat and then cuts to that block's panorama.

Render from the command line (Blender doesn't need to be open). Run the matching build script once first. Each script skips blocks that already have a panorama, so a run that gets cut off continues where it stopped:

```powershell
& "D:\PAPAkaPhone\blender.exe" -b blender\stadium.blend --python-expr "LIGHTING='night'; exec(open(r'blender\render_seat_views.py').read())"
```

```powershell
& "D:\PAPAkaPhone\blender.exe" -b blender\stadium.blend --python-expr "LIGHTING='day'; exec(open(r'blender\render_seat_views.py').read())"
```

```powershell
& "D:\PAPAkaPhone\blender.exe" -b blender\football.blend --python-expr "LIGHTING='day'; exec(open(r'blender\render_football_views.py').read())"
```

```powershell
& "D:\PAPAkaPhone\blender.exe" -b blender\football.blend --python-expr "LIGHTING='night'; exec(open(r'blender\render_football_views.py').read())"
```

Add `RES=(3072, 1536); SAMPLES=64;` before `exec` for a faster, lighter set. On a GTX 1650 a full-quality panorama takes about 6 minutes.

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
