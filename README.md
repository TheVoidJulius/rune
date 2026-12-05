<p align="center">
  <img src="docs/screens/home.webp" alt="Zen home page: the view from a seat fills the screen, with Comets vs Hawks, a countdown to the start and a clickable plan of the stadium" width="100%">
</p>

<h1 align="center">Zen</h1>

<p align="center">
  <b>Pick your exact seat in a 3D stadium, see the view from it, then book.</b><br>
  Cricket, football and concerts. Built with Blender, Next.js and Three.js.
</p>

<p align="center">
  <a href="https://zen-thevoidjulius.vercel.app"><b>▶ Try Zen live</b></a>
</p>

---

## What is this?

Buying a stadium ticket usually means guessing from a flat map. Zen shows you the real thing:

- **Fly into a 3D stadium** and look around it like a drone.
- **Pick the exact seat** you want, not just a block.
- **See the view from that seat** before you pay, rendered from the 3D model.
- **Get a ticket** with a gate code you can show on your phone.

Both stadiums, every seat and every seat view were made in Blender.

## How it works

### 1. Pick a match

Point at a block on the stadium plan and the whole screen becomes the view from it. Every fixture has its own colour on the board below.

<img src="docs/screens/fixtures.webp" alt="The fixtures board: one row per match, with the row under the pointer filled pink and its stadium sliding in" width="100%">

### 2. Fly into the stadium

You start above the park. Hover over a stand to see prices and free seats, then click to fly in: stand, then block, then seat.

<img src="docs/screens/booking-stadium.webp" alt="Harbour Park from above, with the price list on the left and a seat finder on the right" width="100%">

### 3. Choose your seat

The camera drops down to your seat and shows it on a ticket: row, seat, gate, price and a picture of your view. If a better seat is free, it offers an upgrade.

<img src="docs/screens/booking-closeup.webp" alt="Close-up of two picked seats lit up, next to a ticket card for Block 107, Row I, Seat 15" width="100%">

### 4. See your view

Every block at Riverside Oval has a 360° view rendered in Blender, and you can see any of them straight from the home page. Drag to look around before you decide.

<img src="docs/screens/seat-view.webp" alt="The home page after pointing at block U9: the screen shows the view from that upper-tier block" width="100%">

### 5. Show your ticket at the gate

Your tickets live in **My tickets**. Slide to show the gate code, or save it to your phone.

<p align="center">
  <img src="docs/screens/ticket-phone.webp" alt="Ticket on a phone: stadium picture, date, time, block, seat, barcode and a Show QR code slider" width="300">
  &nbsp;&nbsp;
  <img src="docs/screens/home-phone.webp" alt="Zen home page on a phone, with the countdown and the button to pick a seat in the chosen block" width="300">
</p>

## Two looks

Zen comes in **blue** and **dark**. Switch with the moon and sun button in the top bar; your choice is remembered.

| Blue | Dark |
| --- | --- |
| <img src="docs/screens/fixtures.webp" alt="The fixtures board in the blue theme" width="420"> | <img src="docs/screens/fixtures-dark.webp" alt="The fixtures board in the dark theme" width="420"> |

## The stadiums

| | Riverside Oval | Harbour Park |
| --- | --- | --- |
| | <img src="web/public/art/riverside-oval.webp" alt="Riverside Oval, a cricket ground" width="360"> | <img src="web/public/art/harbour-park.webp" alt="Harbour Park, a football stadium" width="360"> |
| **Sport** | Cricket and concerts | Football |
| **City** | Pune | Mumbai |
| **Seats** | 40,200 in 30 blocks | 50,682 in 48 blocks, plus 20 VIP skyboxes |
| **Look** | Floodlights at night, sun by day | Glass skyboxes, roof ring, parkland |

Day matches are shown in late-afternoon sun. Evening matches are shown under floodlights.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22 or newer. Open two terminals in the project folder.

**1. Start the API** (Express, with its own MongoDB and demo data):

```bash
cd server
npm install
npm run dev:local
```

The first run downloads MongoDB (about 800 MB), so it takes a few minutes. When it says `Zen API on http://localhost:4000`, it's ready.

**2. Start the website:**

In the `web` folder, make a file called `.env.local` with this one line:

```
NEXT_PUBLIC_API_URL=http://localhost:4000
```

Then:

```bash
cd web
npm install
npm run dev
```

**3. Open http://localhost:3000** and log in:

| Account | Email | Password |
| --- | --- | --- |
| Organizer | `organizer@zen.test` | `zen-demo-123` |
| Admin | `admin@zen.test` | `zen-demo-123` |
| Fan | Sign up with any email | |

These accounts exist only on your computer. Payments are simulated, and emails are saved as files in `server/.mail`.

**Just want to look around?** Skip step 1 and the `.env.local` file. The site then runs as a demo in your browser, with no accounts.

**Prefer not to install anything?** Use the live site: **https://zen-thevoidjulius.vercel.app**. It has real accounts and live seats, and payments are simulated, so no money moves. Its server sleeps when nobody visits, so the first load can take a minute.

To use your own MongoDB, GitHub login or email, see the [developer guide](docs/DEVELOPMENT.md#booking-backend).

## What you can do

- **Fans:** sign up or log in, search events, pick exact seats in 3D, book, get an email, cancel for a refund.
- **Organizers:** add and edit events, see sales and attendees, check tickets in at the gate, call an event off.
- **Admins:** manage every event and change people's roles.
- **Everyone, live:** seats turn grey the moment somebody else takes them.

| Run your events | Check tickets in |
| --- | --- |
| <img src="docs/evidence/organizer-dashboard.webp" alt="Organizer dashboard with sales for each event" width="420"> | <img src="docs/evidence/gate-check-in.webp" alt="Attendee list with a large Let in banner after a ticket was checked in" width="420"> |

The live site has all of this. The simple demo on your computer only covers picking seats and booking.

More screenshots, matched to the capstone brief, are on the **[evidence page](docs/EVIDENCE.md)**.

## What's inside

```
blender/   scripts that build both stadiums and render the seat views
web/       the website (React, Next.js)
server/    the API (Node.js, Express, MongoDB)
docs/      screenshots and the developer guide
```

**Built with:** React and Next.js, React Three Fiber, Tailwind CSS, Node.js, Express, MongoDB with Mongoose, JWT and bcrypt, Socket.IO, Nodemailer, Razorpay (test payments) and Blender.

Want the details, like how the stadiums are generated, how seat views are rendered or how seat holds work? Read the **[developer guide](docs/DEVELOPMENT.md)**, the **[API guide](docs/API.md)**, the **[database schema](docs/SCHEMA.md)**, **[how the backend works](docs/VIVA.md)** and the **[development timeline](docs/TIMELINE.md)**.

## Coming next

- Seat views for every Harbour Park block, day and night (only a few are rendered so far)
- A concert arena
