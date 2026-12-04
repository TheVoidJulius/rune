# Zen developer guide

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
| `server/` | Express API: MongoDB, login, bookings, emails, Socket.IO |

## Run the app

```powershell
cd web
npm install
npm run dev
```

Open http://localhost:3000. Without `NEXT_PUBLIC_API_URL` the site runs as a demo in the browser (see [Booking backend](#booking-backend)).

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

## Booking backend

The API is in `server/`. [API.md](API.md) lists its routes, and [VIVA.md](VIVA.md) explains the code.

Start the API with its own local MongoDB and demo accounts (the first run downloads MongoDB, about 800 MB):

```powershell
cd server
npm install
npm run dev:local
```

Then put `NEXT_PUBLIC_API_URL=http://localhost:4000` in `web/.env.local` and start the site. Without it, the site simulates everything in the browser.

To use your own MongoDB, copy `server/.env.example` to `server/.env`, fill in `MONGODB_URI`, `JWT_SECRET` and `SEED_PASSWORD`, then run `npm run seed` once and `npm run dev`. Without SMTP settings, emails are saved in `server/.mail`.

Tests: `npm test` runs everything against a temporary MongoDB. `npm run test:no-db` runs the part that needs no database.

## Deploy

1. **MongoDB Atlas:** make a free cluster and a database user, and allow access from anywhere (Render's free plan has no fixed address). Copy the connection string.
2. **Render:** New > Blueprint > this repository. It reads `render.yaml` and asks for `MONGODB_URI`.
3. **Demo data:** put the Atlas string and a `SEED_PASSWORD` in `server/.env` on your computer and run `npm run seed`.
4. **GitHub login:** make an OAuth app with the callback `<API address>/api/auth/github/callback`, then add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` under Environment in Render.
5. **Email:** make a free Brevo account and an SMTP key, then add `SMTP_HOST` (`smtp-relay.brevo.com`), `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` in Render. Free Render servers block ports 25, 465 and 587, so `render.yaml` uses 2525.
6. **Vercel:** add `NEXT_PUBLIC_API_URL` with the Render address and redeploy.

Render's free servers sleep when nobody visits, so the first request can take about a minute. Open the site before a demonstration.
