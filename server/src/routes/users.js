import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { z } from "zod";
import User from "../models/User.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();
router.use(requireAuth, requireRoles("ADMIN"));

router.get("/", asyncHandler(async (_req, res) => {
  const users = await User.find().sort({ createdAt: -1 }).select("-passwordHash");
  res.json({ success: true, data: { users } });
}));

router.patch("/:id", asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "User not found", "USER_NOT_FOUND");
  const input = z.object({
    role: z.enum(["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER", "DRIVER", "CUSTOMER"]).optional(),
    isActive: z.boolean().optional()
  }).refine((value) => Object.keys(value).length > 0, "Provide a role or active-state change").parse(req.body);
  const user = await User.findByIdAndUpdate(req.params.id, { $set: input }, { new: true, runValidators: true });
  if (!user) throw new ApiError(404, "User not found", "USER_NOT_FOUND");
  res.json({ success: true, data: { user } });
}));

export default router;
