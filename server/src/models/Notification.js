import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true },
    link: { type: String, default: "/tickets" },
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, createdAt: -1 });

notificationSchema.methods.toClient = function () {
  return { id: this.id, text: this.text, link: this.link, read: this.read, createdAt: this.createdAt.toISOString() };
};

export const Notification = mongoose.model("Notification", notificationSchema);
