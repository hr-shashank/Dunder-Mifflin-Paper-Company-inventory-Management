import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { z } from "zod";
import User from "../models/User.js";
import Customer from "../models/Customer.js";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128)
});

const loginSchema = z.object({
  email: z.string().email().transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128)
});

function publicUser(user) {
  return {
    id: String(user._id),
    fullName: user.fullName,
    email: user.email,
    role: user.role
  };
}

function issueToken(user) {
  return jwt.sign({ sub: String(user._id) }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
}

router.post("/register", asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  const existing = await User.exists({ email: input.email });
  if (existing) throw new ApiError(409, "An account with this email already exists", "EMAIL_IN_USE");

  const passwordHash = await bcrypt.hash(input.password, 12);
  const customerId = new mongoose.Types.ObjectId();
  const customerCode = `CUS-${customerId.toString().toUpperCase()}`;
  const customer = await Customer.create({
    _id: customerId,
    customerCode,
    name: input.fullName,
    email: input.email
  });
  let user;
  try {
    user = await User.create({
      fullName: input.fullName,
      email: input.email,
      passwordHash,
      role: "CUSTOMER",
      customerId: customer._id
    });
  } catch (error) {
    await Customer.deleteOne({ _id: customer._id });
    throw error;
  }

  res.status(201).json({ success: true, data: { user: publicUser(user), token: issueToken(user) } });
}));

router.post("/login", asyncHandler(async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await User.findOne({ email: input.email }).select("+passwordHash");
  if (!user || !user.isActive || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new ApiError(401, "Email or password is incorrect", "INVALID_CREDENTIALS");
  }

  res.json({ success: true, data: { user: publicUser(user), token: issueToken(user) } });
}));

router.get("/me", requireAuth, (req, res) => {
  res.json({ success: true, data: { user: publicUser(req.user) } });
});

export default router;
