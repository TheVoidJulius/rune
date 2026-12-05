# Database schema

Zen stores its data in MongoDB through Mongoose. There are five collections. The definitions are in [`server/src/models`](../server/src/models).

## How they connect

```mermaid
erDiagram
    USER ||--o{ EVENT : "organizes"
    USER ||--o{ BOOKING : "makes"
    USER ||--o{ SEATSTATE : "holds or owns"
    USER ||--o{ NOTIFICATION : "receives"
    EVENT ||--o{ BOOKING : "has"
    EVENT ||--o{ SEATSTATE : "has"
    BOOKING ||--o{ SEATSTATE : "sells"

    USER {
        ObjectId _id
        string name
        string email "unique"
        string passwordHash "hidden"
        string githubId "unique, optional"
        string role "user, organizer or admin"
        number tokenVersion
    }
    EVENT {
        ObjectId _id
        string slug "unique"
        string kind
        string title
        date date
        string venueId
        object prices
        string status
        ObjectId organizer "User"
    }
    SEATSTATE {
        ObjectId event "Event"
        number seatIndex
        string status "held or sold"
        ObjectId user "User"
        date heldUntil
        ObjectId booking "Booking"
    }
    BOOKING {
        ObjectId _id
        string ref "unique"
        ObjectId user "User"
        ObjectId event "Event"
        array seats
        number total
        string paymentRef "unique"
        string status
    }
    NOTIFICATION {
        ObjectId _id
        ObjectId user "User"
        string text
        boolean read
    }
```

The stadiums aren't stored in MongoDB. Their blocks and rows come from the Blender models and never change, so they live in [`server/data/venues.json`](../server/data/venues.json). A seat is known by its number in that layout, `seatIndex`.

## User

Everyone with an account: fans, organizers and admins.

| Field | Type | Rules |
| --- | --- | --- |
| `name` | String | Required, up to 80 characters |
| `email` | String | Required, unique, stored in lowercase |
| `passwordHash` | String | bcrypt hash. Left out of queries unless asked for. Empty for GitHub-only accounts |
| `githubId` | String | Unique when present |
| `role` | String | `user`, `organizer` or `admin`. Default `user` |
| `tokenVersion` | Number | Goes up by 1 on logout, which cancels every older login token |
| `createdAt`, `updatedAt` | Date | Added by Mongoose |

**Indexes:** `email` (unique), `githubId` (unique, sparse, so many accounts can have none).

## Event

A match or concert that is on sale.

| Field | Type | Rules |
| --- | --- | --- |
| `slug` | String | Required, unique. Used in links, such as `/event/derby-day` |
| `kind` | String | `cricket`, `football` or `concert` |
| `title`, `subtitle` | String | Title required |
| `date` | Date | Required. Must be in the future when created |
| `venueId` | String | `riverside-oval` or `harbour-park` |
| `prices` | Object | `VIP`, `Premium`, `Gold`, `Silver`, `Bronze`: whole rupees, at least 1 |
| `demand` | Number | 0 to 0.95. Seats shown as sold before launch, for the demo events only |
| `block`, `headline` | String, [String] | The card's colour and its title split over two lines |
| `status` | String | `published` or `cancelled` |
| `organizer` | ObjectId → User | Required. Who may edit it |

**Indexes:** `slug` (unique), `organizer` (for the dashboard), `status` + `date` (for the list of events on sale).

## SeatState

One document for each seat that is held or sold. A free seat has no document, so an empty 50,000-seat stadium stores nothing.

| Field | Type | Rules |
| --- | --- | --- |
| `event` | ObjectId → Event | Required |
| `seatIndex` | Number | Required. The seat's number in the venue layout |
| `status` | String | `held` (in someone's checkout) or `sold` |
| `user` | ObjectId → User | Who holds or owns it |
| `heldUntil` | Date | Only while held: 10 minutes after the hold |
| `booking` | ObjectId → Booking | Only once sold |

**Indexes:**
- `event` + `seatIndex`, **unique.** This is what stops two people getting the same seat: MongoDB refuses the second document.
- `heldUntil`, **TTL** (expires after 0 seconds). MongoDB deletes holds that have run out. Sold seats have no `heldUntil`, so they stay.
- `booking`, to free a booking's seats when it is cancelled.

## Booking

One checkout: one or more seats, paid together.

| Field | Type | Rules |
| --- | --- | --- |
| `ref` | String | Unique, such as `ZEN-7F3A9C21B4`. Shown on tickets |
| `user` | ObjectId → User | Required |
| `event` | ObjectId → Event | Required |
| `seats` | Array | Each: `index`, `id` (such as `L05-H-27`), `label`, `category`, `price`, `checkedInAt` |
| `subtotal`, `fees`, `total` | Number | Rupees, worked out by the server |
| `buyer` | Object | `name`, `email`, `phone` entered at checkout |
| `paymentRef` | String | Unique: one payment can only ever pay for one booking |
| `status` | String | `pending` (for milliseconds, while seats are sold), `confirmed` or `cancelled` |
| `refund` | String | `none`, `simulated`, `refunded` or `failed` |
| `createdAt`, `updatedAt` | Date | Added by Mongoose |

**Indexes:** `ref` (unique), `paymentRef` (unique), `user` (for My tickets), `event` (for attendees and the dashboard).

The seats and their prices are **copied into the booking on purpose**. If the organizer changes prices later, bookings already paid for keep the price that was paid. `checkedInAt` lives on each seat, because each ticket is checked in at the gate on its own.

## Notification

A short message for one person, shown under the bell and pushed live over Socket.IO.

| Field | Type | Rules |
| --- | --- | --- |
| `user` | ObjectId → User | Required |
| `text` | String | Required |
| `link` | String | Where it leads. Default `/tickets` |
| `read` | Boolean | Default `false` |
| `createdAt` | Date | Added by Mongoose |

**Index:** `user` + `createdAt` (newest first), for the bell.

## Why it is shaped like this

- **References, not embedding, for users and events.** They change on their own and are shared by many bookings.
- **Embedding for a booking's seats.** They belong to that booking alone and are always read with it.
- **Seat states in their own collection.** They change constantly while people shop, and the unique index makes taking a seat a single, safe step.
- **Nothing is deleted when a booking is cancelled.** It is marked `cancelled`, so the history and refund status stay visible.
