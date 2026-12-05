# Capstone evidence

How Zen covers each phase of the "Book My Show" capstone brief.

- **Live site:** https://zen-thevoidjulius.vercel.app
- **Live API:** https://zen-api-2i7q.onrender.com/api/health
- **Code:** https://github.com/TheVoidJulius/rune

The API runs on a free server that sleeps when nobody visits. The first request can take about a minute.

The screenshots were taken on a local copy of the same code, with made-up people.

## Phase 1: Backend and database

| Asked for | Where |
| --- | --- |
| Express server, MVC, modular routes | [`server/src`](../server/src): `routes`, `middleware`, `controllers`, `services`, `models` |
| Schema design | [SCHEMA.md](SCHEMA.md): every collection, field, link and index, with a diagram |
| Mongoose schemas | [`server/src/models`](../server/src/models): User, Event, SeatState, Booking, Notification |
| API route list | [API.md](API.md) |
| How it fits together | [VIVA.md](VIVA.md) |

## Phase 2: Authentication and access control

Passwords are hashed with bcrypt, sessions use JWT, and GitHub login uses OAuth. Roles are fan, organizer and admin.

| Login with password or GitHub | Input is checked in the browser and again on the server |
| --- | --- |
| <img src="evidence/login.webp" alt="Login page with email, password and Continue with GitHub" width="420"> | <img src="evidence/signup-validation.webp" alt="Signup page with a message under each wrong field" width="420"> |

Admins see everyone and can change roles:

<img src="evidence/admin-roles.webp" alt="Admin page listing people with a role menu for each" width="100%">

## Phase 3: CRUD, booking and email

| Create an event | Manage events and see sales |
| --- | --- |
| <img src="evidence/create-event.webp" alt="New event form, with a live preview of how the event will look on the fixtures board" width="420"> | <img src="evidence/organizer-dashboard.webp" alt="Organizer dashboard: events as a board, each with a bar of seats sold and the money taken" width="420"> |

| Seats are held for 10 minutes at checkout | Booking confirmed |
| --- | --- |
| <img src="evidence/checkout.webp" alt="Checkout with two held seats and a countdown" width="420"> | <img src="evidence/booking-confirmed.webp" alt="Confirmed booking with tickets" width="420"> |

The confirmation email, sent with Nodemailer:

<img src="evidence/confirmation-email.webp" alt="Confirmation email with seats, prices and booking number" width="520">

### Postman

Import [`zen.postman_collection.json`](zen.postman_collection.json) into Postman. It has 41 requests with 50 checks, and it needs to run from top to bottom. It covers the working cases and the refusals: wrong password, wrong role, taken seat, reused ticket.

1. Start the API: `npm run dev:local` in `server/`.
2. In Postman, choose **Import** and pick the file.
3. Click **Run** on the collection.

It creates a fan, an event and bookings, so run it on the local API, not the live one.

## Phase 4: Real time

Socket.IO tells every open browser when a seat is held, sold or freed. Here another fan took the seat next to the white one while this person was still choosing:

<img src="evidence/seat-taken-live.webp" alt="Close-up of seats with the message: A seat you picked was just taken by another fan" width="100%">

Booking updates arrive as live notifications too:

<img src="evidence/tickets-and-notifications.webp" alt="My tickets page with the notification list open" width="100%">

EventEmitter connects the parts: [`bus.js`](../server/src/services/bus.js) announces what happened, [`listeners.js`](../server/src/services/listeners.js) sends emails and notifications, and [`sockets/index.js`](../server/src/sockets/index.js) updates the browsers.

## Phase 5: Deployment and documentation

| Part | Where it runs |
| --- | --- |
| Website | Vercel |
| API and Socket.IO | Render |
| Database | MongoDB Atlas |
| Email | Brevo |

Documentation: [README](../README.md), [API guide](API.md), [how the backend works](VIVA.md), [setup and deployment](DEVELOPMENT.md).

How the project was built, day by day: [development timeline](TIMELINE.md).

Automated tests: `npm test` in `server/` runs 22 tests, 17 of them against a real MongoDB. One has two fans ask for the same seat at the same moment, 15 times over, and checks that exactly one gets it.

## Extra features

- Pick the exact seat in a 3D stadium, and see a 360° view from its block where one has been rendered
- Check tickets in at the gate, with each ticket working only once
- Cancel a booking for a refund, or call off an event and refund everyone
