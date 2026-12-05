# Development timeline

How Zen was built, in order. The dates below are commit dates, so you can check every one in the [commit history](https://github.com/TheVoidJulius/rune/commits/main).

Some work was done before it was committed. The first ten commits all have the same time, 27 November at 22:00, because work from earlier was committed together that evening.

## Before the first commit

<!-- TODO before submitting: describe the work you did before 27 November in your own words: what you tried, built and changed, and roughly when. Delete this comment when done. -->

## 27 November: the first version

The first commits were the work up to this point:

- A procedural cricket stadium, **Riverside Oval**, built with a Python script in Blender
- The Next.js website, with the stadium in 3D: 40,200 instanced seats, a crowd and night lighting
- Booking in the browser: choosing a stand, finding seats together, a cart and checkout
- The home page with fixtures, and a My tickets page
- Photoreal 360° views from the seats, rendered with Blender Cycles

## 28 November: live seats, a second stadium and a redesign

- A first online backend, using Supabase, with live seats and seats held on the server
- Test payments with Razorpay, checked on the server
- The 360° views for all 30 Riverside blocks
- A second stadium, **Harbour Park** (football), with VIP skyboxes, a roof ring and parkland
- Day and night lighting to match each match's start time
- The camera "dive" from above the stadium down to a single seat, with a ticket card
- A full redesign: cobalt and lime colours, colour-block fixture cards, paper-style tickets with QR codes
- The name **Zen**, a dark theme, and an illustrated README

## 29 November: deployment and repository housekeeping

- First deployment of the website on Vercel
- Four pull requests: setup notes, a GitHub Actions build check, the MIT license, and notes on simulated payments

## 5 December: the capstone backend

The capstone brief asks for Node.js, Express and MongoDB, so the Supabase backend was replaced:

- **Express API** in an MVC structure, with **Mongoose** models for users, events, seats, bookings and notifications
- **Login:** signup, login and logout with bcrypt and JWT, GitHub login (OAuth), and fan, organizer and admin roles
- **Events and bookings:** create, edit, cancel and delete events; hold, book and cancel seats, with refunds
- **Emails** on booking and cancellation, with Nodemailer
- **Live updates** with Socket.IO and EventEmitter: seats, viewer counts and notifications
- An **organizer dashboard** with sales, attendees and gate check-in, and an **admin page** for roles
- 22 automated tests, including two people trying for the same seat at once
- **Deployment:** API on Render, database on MongoDB Atlas, email through Brevo
- **Evidence:** a Postman collection, screenshots, the API guide, the database schema, and a guide to the code

Fixes found while testing that day:

- Organizers couldn't call off an event whose only bookings had been cancelled
- A line break pasted into a setting broke GitHub login
- The site's second web address wasn't allowed to use the API
- A message about a taken seat covered the bar above it

## Still to do

- 22 of the 30 daytime views for Riverside Oval
- Better views from the Harbour Park skyboxes, where a rail and a ledge hide most of the pitch
