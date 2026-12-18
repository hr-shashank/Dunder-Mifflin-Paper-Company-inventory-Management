import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import {
  getRecentWhatsAppLogs,
  getWhatsAppStatus,
  sendMessageToMichael
} from "../services/whatsappService.js";

const router = Router();
const messageSchema = z.object({
  message: z.string().trim().min(1).max(1000)
});

router.use(requireAuth, requireRoles("ADMIN"));

router.get("/status", asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    data: {
      ...getWhatsAppStatus(),
      recentMessages: await getRecentWhatsAppLogs(25)
    }
  });
}));

router.post("/test", asyncHandler(async (_req, res) => {
  const result = await sendMessageToMichael(
    "Oscar WhatsApp test: the Dunder Mifflin operations alert channel is connected."
  );
  res.json({ success: true, data: { sent: true, message: result.log } });
}));

router.post("/send", asyncHandler(async (req, res) => {
  const { message } = messageSchema.parse(req.body);
  const result = await sendMessageToMichael(message);
  res.json({ success: true, data: { sent: true, message: result.log } });
}));

export default router;
