import mongoose from "mongoose";

export async function connectDb(uri) {
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  // Booking safety depends on the unique seat index, so wait until indexes exist.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}
