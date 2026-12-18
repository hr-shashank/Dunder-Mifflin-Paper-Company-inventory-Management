import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";

dotenv.config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const isProduction = process.env.NODE_ENV === "production";
const optionalWhatsAppNumber = z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? undefined : value,
  z.string().regex(/^\d{8,15}$/, "WhatsApp numbers must include country code and digits only").optional()
);

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_URL: z.string().url().default("http://localhost:5173"),
  MONGODB_URI: z.string().min(1).default(isProduction ? "" : "mongodb://127.0.0.1:27017/dunder_mifflin_tracker"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters")
    .default(isProduction ? "" : "local-development-secret-change-before-deploy"),
  JWT_EXPIRES_IN: z.string().default("8h"),
  SIMULATOR_API_KEY: z.string().min(16, "SIMULATOR_API_KEY must be at least 16 characters")
    .default(isProduction ? "" : "local-simulator-key-change-me"),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  STALE_AFTER_MINUTES: z.coerce.number().positive().default(5),
  MONITOR_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
  PYTHON_EXECUTABLE: z.string().default("python"),
  OSRM_BASE_URL: z.preprocess(
    (value) => typeof value === "string" && !value.trim() ? undefined : value,
    z.string().url().optional()
  ),
  ROUTE_COST_PER_KM: z.preprocess(
    (value) => typeof value === "string" && !value.trim() ? undefined : value,
    z.coerce.number().positive().optional()
  ),
  OSCAR_WHATSAPP_NUMBER: optionalWhatsAppNumber,
  MICHAEL_SCOTT_WHATSAPP: optionalWhatsAppNumber,
  WHATSAPP_DAILY_CRON: z.string().default("0 9 * * *"),
  WHATSAPP_TIMEZONE: z.string().default("Asia/Kolkata"),
  WHATSAPP_ALERT_COOLDOWN_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  SEED_ADMIN_EMAIL: z.string().email().default("admin@dundermifflin.local"),
  SEED_ADMIN_PASSWORD: z.string().min(12).default("ChangeMe123!")
});

const result = schema.safeParse(process.env);

if (!result.success) {
  const messages = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment configuration:\n${messages.join("\n")}`);
}

export const env = result.data;
