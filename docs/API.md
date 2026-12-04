# Zen API

Base address: `http://localhost:4000/api` locally. Bodies and answers are JSON.

Send the login token on protected routes: `Authorization: Bearer <token>`.

Errors look like `{ "error": "What went wrong" }`. Refused input also has `fields`, with one message per field.

| Status | Meaning |
| --- | --- |
| 400 | The input isn't valid |
| 401 | Not logged in, or the token is no longer valid |
| 403 | Logged in, but this role or person may not do it |
| 404 | It doesn't exist |
| 409 | It clashes with what's already there (seat taken, booking already cancelled) |
| 429 | Too many login tries |

## Accounts

| Route | Who | What it does |
| --- | --- | --- |
| `POST /auth/signup` | anyone | `{ name, email, password, role }`, role is `user` or `organizer`. Returns `{ token, user }` |
| `POST /auth/login` | anyone | `{ email, password }`. Returns `{ token, user }` |
| `GET /auth/me` | logged in | Who am I |
| `POST /auth/logout` | logged in | Ends every session of this account |
| `GET /auth/github` | anyone | Open in a browser to log in with GitHub |
| `GET /auth/github/callback` | GitHub | Sends the browser back to the site with a token |

## Events

| Route | Who | What it does |
| --- | --- | --- |
| `GET /events?kind=cricket&q=final` | anyone | Events on sale. Both filters are optional |
| `GET /events/:slug` | anyone | One event |
| `GET /events/:slug/seats` | anyone | Seats that are held or sold |
| `POST /events` | organizer, admin | Create an event |
| `PUT /events/:slug` | its organizer, admin | Update an event |
| `DELETE /events/:slug` | its organizer, admin | Delete an event that has no bookings |
| `POST /events/:slug/cancel` | its organizer, admin | Call it off: cancels and refunds every booking |
| `GET /events/:slug/attendees` | its organizer, admin | Everyone who booked |
| `POST /events/:slug/check-in` | its organizer, admin | `{ code }` from a ticket's QR code |

Event body for create and update:

```json
{
  "kind": "cricket",
  "title": "Lions vs Tigers",
  "subtitle": "Friendly match",
  "date": "2027-03-01T19:30:00+05:30",
  "venueId": "riverside-oval",
  "prices": { "VIP": 9000, "Premium": 3000, "Gold": 1800, "Silver": 900, "Bronze": 450 },
  "block": "#ffd23f"
}
```

`kind` is `cricket`, `football` or `concert`. `venueId` is `riverside-oval` or `harbour-park`.

## Booking

Call these in order:

| Route | Who | What it does |
| --- | --- | --- |
| `POST /events/:slug/hold` | logged in | `{ "seats": [120, 121] }`. Holds up to 10 seats for 10 minutes. If any is taken you get 409 and `taken` |
| `POST /events/:slug/checkout` | logged in | Prices the held seats and starts a payment |
| `POST /events/:slug/bookings` | logged in | `{ buyer, payment }`. Checks the payment and books the seats |
| `DELETE /events/:slug/hold` | logged in | Lets the held seats go |
| `GET /bookings` | logged in | My bookings |
| `POST /bookings/:ref/cancel` | its buyer | Cancels and refunds a booking before the event starts |

```json
{
  "buyer": { "name": "Asha Rao", "email": "asha@example.com", "phone": "9876543210" },
  "payment": { "mode": "simulated" }
}
```

## Notifications, dashboard and admin

| Route | Who | What it does |
| --- | --- | --- |
| `GET /notifications` | logged in | My latest 20 |
| `POST /notifications/read` | logged in | Mark all as read |
| `GET /organizer/events` | organizer, admin | Events with tickets sold and money taken |
| `GET /admin/users` | admin | Everyone with an account |
| `PATCH /admin/users/:id/role` | admin | `{ "role": "organizer" }` |
| `GET /health` | anyone | Is the server up, and is MongoDB connected |

## Live updates (Socket.IO)

Connect to the server's address. Pass `auth: { token }` to get personal messages too.

| Direction | Event | Data |
| --- | --- | --- |
| browser to server | `event:join` | the event's slug |
| browser to server | `event:leave` | |
| server to browser | `seats:changed` | `{ eventId, seats, status, heldUntil, mine }`, status is `held`, `sold` or `free` |
| server to browser | `viewers` | `{ eventId, count }` |
| server to browser | `notification` | a new notification for this person |
| server to browser | `events:changed` | `{ eventId }`, an event was added, edited or removed |
