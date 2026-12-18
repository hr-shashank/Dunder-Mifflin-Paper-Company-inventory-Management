import Shipment from "../models/Shipment.js";
import Supplier from "../models/Supplier.js";

const MINIMUM_RELIABILITY_SAMPLE = 5;

export function calculateSupplierScorecard(summary = {}) {
  const shipmentCount = Number(summary.shipmentCount || 0);
  const deliveredCount = Number(summary.deliveredCount || 0);
  const onTimeDeliveryCount = Number(summary.onTimeDeliveryCount || 0);
  const onTimeSampleCount = Number(summary.onTimeSampleCount || 0);
  const lateDeliveryCount = Number(summary.lateDeliveryCount || 0);
  const onTimeRate = onTimeSampleCount ? Math.round((onTimeDeliveryCount / onTimeSampleCount) * 100) : null;

  return {
    shipmentCount,
    deliveredCount,
    completionRate: shipmentCount ? Math.round((deliveredCount / shipmentCount) * 100) : null,
    onTimeDeliveryCount,
    onTimeSampleCount,
    onTimeRate,
    reliabilityScore: onTimeRate,
    reliabilitySampleStatus: onTimeSampleCount === 0
      ? "INSUFFICIENT_HISTORY"
      : onTimeSampleCount < MINIMUM_RELIABILITY_SAMPLE
        ? "LIMITED_HISTORY"
        : "ADEQUATE_HISTORY",
    historicalDelayRate: onTimeSampleCount ? Math.round((lateDeliveryCount / onTimeSampleCount) * 100) : null,
    delayEstimateMethod: onTimeSampleCount ? "OBSERVED_DELIVERY_FREQUENCY" : "INSUFFICIENT_HISTORY",
    lateDeliveryCount,
    averageLateHours: summary.averageLateHours == null
      ? null
      : Math.round(Number(summary.averageLateHours) * 10) / 10
  };
}

export async function getSupplierScorecards() {
  const suppliers = await Supplier.find({ operationalStatus: "ACTIVE" }).select("_id").lean();
  if (!suppliers.length) return [];

  const onTime = {
    $and: [
      { $eq: ["$currentStatus", "DELIVERED"] },
      { $ne: ["$actualDeliveryAt", null] },
      { $lte: ["$actualDeliveryAt", "$expectedDeliveryAt"] }
    ]
  };
  const late = {
    $and: [
      { $eq: ["$currentStatus", "DELIVERED"] },
      { $ne: ["$actualDeliveryAt", null] },
      { $gt: ["$actualDeliveryAt", "$expectedDeliveryAt"] }
    ]
  };
  const summaries = await Shipment.aggregate([
    { $match: { supplierId: { $in: suppliers.map(({ _id }) => _id) } } },
    {
      $group: {
        _id: "$supplierId",
        shipmentCount: { $sum: 1 },
        deliveredCount: { $sum: { $cond: [{ $eq: ["$currentStatus", "DELIVERED"] }, 1, 0] } },
        onTimeDeliveryCount: { $sum: { $cond: [onTime, 1, 0] } },
        onTimeSampleCount: { $sum: { $cond: [{ $or: [onTime, late] }, 1, 0] } },
        lateDeliveryCount: { $sum: { $cond: [late, 1, 0] } },
        averageLateHours: {
          $avg: {
            $cond: [
              late,
              { $divide: [{ $subtract: ["$actualDeliveryAt", "$expectedDeliveryAt"] }, 3_600_000] },
              null
            ]
          }
        }
      }
    }
  ]);
  const summaryBySupplier = new Map(summaries.map((summary) => [summary._id.toString(), summary]));

  return suppliers.map(({ _id }) => ({
    supplierId: _id.toString(),
    ...calculateSupplierScorecard(summaryBySupplier.get(_id.toString()))
  }));
}
