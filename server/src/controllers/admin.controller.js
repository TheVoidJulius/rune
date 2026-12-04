import mongoose from "mongoose";
import { User } from "../models/User.js";
import { HttpError } from "../utils/HttpError.js";

export async function listUsers(_req, res) {
  const users = await User.find().sort("-createdAt").limit(200);
  res.json({ users: users.map((u) => ({ ...u.toClient(), createdAt: u.createdAt.toISOString() })) });
}

export async function setRole(req, res) {
  if (req.params.id === req.user.id) throw new HttpError(409, "You can't change your own role");
  const user = mongoose.isValidObjectId(req.params.id) && (await User.findByIdAndUpdate(req.params.id, { role: req.body.role }, { returnDocument: "after" }));
  if (!user) throw new HttpError(404, "This user doesn't exist");
  res.json({ user: user.toClient() });
}
