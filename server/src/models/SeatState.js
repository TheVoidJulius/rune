// One document per seat that is held or sold. A free seat has no document.
import mongoose from "mongoose";

const seatStateSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
  seatIndex: { type: Number, required: true },
  status: { type: String, enum: ["held", "sold"], required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  heldUntil: Date, // only while held
  booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking" }, // only once sold
});

// Two people can never own the same seat: the database refuses the second one.
seatStateSchema.index({ event: 1, seatIndex: 1 }, { unique: true });
// MongoDB deletes expired holds by itself (sold seats have no heldUntil).
seatStateSchema.index({ heldUntil: 1 }, { expireAfterSeconds: 0 });
seatStateSchema.index({ booking: 1 });

export const SeatState = mongoose.model("SeatState", seatStateSchema);
