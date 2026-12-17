import { ZodError } from "zod";
import { ApiError } from "../utils/ApiError.js";

export function notFoundHandler(_req, _res, next) {
  next(new ApiError(404, "The requested resource was not found", "NOT_FOUND"));
}

export function errorHandler(error, _req, res, _next) {
  if (error instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_FAILED",
        message: "Check the submitted information",
        details: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message
        }))
      }
    });
  }

  if (error?.code === 11000) {
    return res.status(409).json({
      success: false,
      error: { code: "DUPLICATE_VALUE", message: "A record with that value already exists" }
    });
  }

  const status = error instanceof ApiError ? error.status : 500;
  const code = error instanceof ApiError ? error.code : "INTERNAL_ERROR";
  const message = status === 500 ? "An unexpected server error occurred" : error.message;
  if (status === 500) console.error(error);

  res.status(status).json({ success: false, error: { code, message } });
}
