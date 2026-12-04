import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema(
  {
    ref: { type: String, required: true, unique: true }, // e.g. ZEN-7F3A9C21B4
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true, index: true },
    seats: [
      {
        _id: false,
        index: { type: Number, required: true },
        id: { type: String, required: true }, // e.g. L05-H-27
        label: { type: String, required: true },
        category: { type: String, required: true },
        price: { type: Number, required: true }, // price paid, even if the event's price changes later
        checkedInAt: Date,
      },
    ],
    subtotal: { type: Number, required: true },
    fees: { type: Number, required: true },
    total: { type: Number, required: true },
    buyer: { name: String, email: String, phone: String },
    paymentRef: { type: String, required: true, unique: true }, // one payment, one booking
    // pending: paid, seats not sold yet (lasts milliseconds)
    status: { type: String, enum: ["pending", "confirmed", "cancelled"], default: "pending" },
    refund: { type: String, enum: ["none", "simulated", "refunded", "failed"], default: "none" },
  },
  { timestamps: true },
);

/** Needs `event` to be populated. */
bookingSchema.methods.toClient = function () {
  const event = this.event.toClient();
  return {
    id: this.ref,
    eventId: event.id,
    eventTitle: event.title,
    eventDate: event.date,
    eventBlock: event.block,
    venueId: event.venueId,
    venue: `${event.venue}, ${event.city}`,
    seats: this.seats.map((s) => ({ index: s.index, id: s.id, label: s.label, category: s.category, price: s.price, checkedInAt: s.checkedInAt ?? null })),
    subtotal: this.subtotal,
    fees: this.fees,
    total: this.total,
    ...this.buyer.toObject(),
    paymentRef: this.paymentRef,
    status: this.status,
    refund: this.refund,
    createdAt: this.createdAt.toISOString(),
  };
};

export const Booking = mongoose.model("Booking", bookingSchema);
