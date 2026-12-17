import { z } from "zod";

const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180)
});

export const eventSchema = z.object({
  eventId: z.string().trim().min(1).max(120),
  trackingId: z.string().trim().min(1).max(80),
  eventType: z.enum(["STATUS_UPDATE", "LOCATION_UPDATE", "DELIVERY_CONFIRMED", "DRIVER_NOTE"]),
  status: z.enum(["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"]).optional(),
  location: locationSchema.optional(),
  source: z.enum(["SIMULATOR", "USER", "CARRIER"]),
  timestamp: z.string().datetime({ offset: true }),
  description: z.string().trim().min(1).max(500),
  metadata: z.record(z.string(), z.unknown()).optional()
}).superRefine((event, context) => {
  if (event.eventType === "LOCATION_UPDATE" && !event.location) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["location"], message: "Location is required for a location update" });
  }
  if (event.eventType === "STATUS_UPDATE" && !event.status) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["status"], message: "Status is required for a status update" });
  }
  if (event.eventType === "DELIVERY_CONFIRMED" && event.status !== "DELIVERED") {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["status"], message: "A delivery confirmation must set DELIVERED status" });
  }
  if (["LOCATION_UPDATE", "DRIVER_NOTE"].includes(event.eventType) && event.status) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["status"], message: "This event type cannot change shipment status" });
  }
  if (new Date(event.timestamp).getTime() > Date.now() + 5 * 60_000) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["timestamp"], message: "Timestamp cannot be more than five minutes in the future" });
  }
});

export const createShipmentSchema = z.object({
  orderReference: z.string().trim().min(2).max(80),
  customerId: z.string().min(1),
  supplierId: z.string().min(1),
  originWarehouseId: z.string().min(1),
  destinationWarehouseId: z.string().min(1),
  productName: z.string().trim().min(2).max(120),
  productCategory: z.string().trim().min(2).max(80).default("Paper"),
  quantity: z.number().int().positive(),
  assignedVehicle: z.string().trim().max(80).optional(),
  assignedDriver: z.string().optional(),
  expectedDeliveryAt: z.string().datetime({ offset: true }),
  route: z.array(locationSchema).min(2).max(100),
  isDemo: z.boolean().default(false)
});
