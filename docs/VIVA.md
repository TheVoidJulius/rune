# How the Zen backend works

A guide to the code in `server/`, for explaining it out loud. Open each file as you read.

## The folders

| Folder in `server/src` | Job |
| --- | --- |
| `routes/` | Which address runs which function, and who may use it |
| `middleware/` | Checks that run before the controller: login, role, input |
| `controllers/` | Reads the request, calls the logic, sends the answer |
| `services/` | The logic: seats, bookings, payments, email |
| `models/` | What MongoDB stores (Mongoose schemas) |
| `sockets/` | Live updates |

This is MVC: the models, the controllers, and React as the view.

## Trace one request: holding seats

`POST /api/events/derby-day/hold` with `{ "seats": [120, 121] }`

1. `app.js`: Helmet sets security headers, CORS checks the site, `express.json()` reads the body.
2. `routes/index.js` passes `/events` on to `routes/events.routes.js`.
3. `requireAuth` checks the JWT and sets `req.user`. No valid token: **401**.
4. `loadEvent` finds the event and sets `req.event`. Not found: **404**.
5. `requireOnSale` refuses cancelled and past events: **409**.
6. `validate(holdSchema)` checks the seats: **400** if wrong.
7. `events.hold` calls `holdSeats` in `services/seats.js`.
8. `holdSeats` writes to MongoDB, then announces it on the bus, and Socket.IO tells every open browser.
9. Any error thrown on the way ends in `middleware/errors.js`, which turns it into JSON.

## The database

Every field and index, with a diagram, is in [SCHEMA.md](SCHEMA.md).

- **User**: name, email, hashed password, role, GitHub id.
- **Event**: details, prices, and a reference to its organizer.
- **SeatState**: one document per held or sold seat. A free seat has no document, so an empty 50,000-seat stadium stores nothing.
- **Booking**: references to the user and event, and a copy of the seats with the price paid. Copied on purpose: if the organizer changes prices later, old bookings must not change.
- **Notification**: a short message for one user.

## Questions you may get

**How do you stop two people buying the same seat?**
`SeatState` has a unique index on event + seat number. To hold a seat we ask MongoDB to insert it. If two people try at once, MongoDB accepts one and refuses the other with error 11000. See `holdOne` in `services/seats.js`.

**What happens if I close the tab while holding seats?**
Each hold has a `heldUntil` time, 10 minutes ahead. Every query ignores expired holds, and a TTL index makes MongoDB delete them.

**How are passwords stored?**
Only as a bcrypt hash. bcrypt adds a random salt and is slow on purpose, so stolen hashes are hard to crack.

**What is in the JWT?**
The user's id and a version number, signed with `JWT_SECRET`. It isn't encrypted, only signed, so nobody can change it without the secret.

**How does logout work if a JWT can't be deleted?**
The version number. Logout adds 1 to the user's `tokenVersion`, so every older token stops matching.

**Authentication or authorization?**
Authentication is who you are: `requireAuth`. Authorization is what you may do: `requireRole`, and `requireEventOwner`, which stops organizers from touching each other's events.

**How does GitHub login work?**
We send you to GitHub with a random `state`, also kept in a cookie. GitHub sends you back with a one-time code. The server swaps the code for an access token using its secret, reads your profile and gives you our own JWT. Checking the `state` proves the same browser started the login.

**Can I change the price in the browser?**
You can change what you see, not what you pay. The browser only sends seat numbers. `quote` in `services/seats.js` reads the prices from MongoDB.

**Where do you use EventEmitter?**
`services/bus.js`. When a booking is made, the code only says "booking.confirmed". `services/listeners.js` hears it and sends the email and notifications, and `sockets/index.js` updates the browsers. The booking code doesn't need to know about either.

**Why Socket.IO and not just requests?**
With HTTP the browser must ask. With a socket the server can speak first, so a seat turns grey the moment someone else takes it.

**Why isn't the server on Vercel?**
Socket.IO needs a connection that stays open on a server that keeps running. Vercel runs the React site; the Express server runs on Render.

**Where is the token kept, and what's the risk?**
In `localStorage`. It is simple and works across two domains, but a script injected into the page could read it. React escapes text by default, which is the main protection.

## Practise changing the code

- Change the hold time: `HOLD_MINUTES` in `services/seats.js`.
- Add an event field, for example `ageLimit`: the schema and `toClient` in `models/Event.js`, then `eventSchema` in `routes/schemas.js`, then `EventForm.tsx`.
- Add a route: for example, count all bookings for admins in `routes/index.js`.
