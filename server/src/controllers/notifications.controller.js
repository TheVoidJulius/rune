import { Notification } from "../models/Notification.js";

export async function listNotifications(req, res) {
  const list = await Notification.find({ user: req.user._id }).sort("-createdAt").limit(20);
  res.json({ notifications: list.map((n) => n.toClient()) });
}

export async function markAllRead(req, res) {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.status(204).end();
}
