import bcrypt from "bcryptjs";
import mongoose from "mongoose";

export const ROLES = ["user", "organizer", "admin"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Missing for people who only use GitHub. select:false keeps it out of normal queries.
    passwordHash: { type: String, select: false },
    githubId: { type: String, unique: true, sparse: true },
    role: { type: String, enum: ROLES, default: "user" },
    // Stored inside each JWT. Raising it on logout makes all older tokens invalid.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

userSchema.methods.setPassword = async function (password) {
  this.passwordHash = await bcrypt.hash(password, 10);
};

userSchema.methods.checkPassword = async function (password) {
  return Boolean(this.passwordHash) && bcrypt.compare(password, this.passwordHash);
};

userSchema.methods.toClient = function () {
  return { id: this.id, name: this.name, email: this.email, role: this.role };
};

export const User = mongoose.model("User", userSchema);
