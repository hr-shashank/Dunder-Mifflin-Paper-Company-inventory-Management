import InventoryItem from "../models/InventoryItem.js";

const TARGET_COVERAGE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const statusPriority = { CRITICAL: 0, REORDER: 1, HEALTHY: 2 };
const queryStopWords = new Set([
  "a", "an", "the", "and", "or", "to", "of", "for", "in", "at", "on", "from",
  "what", "which", "where", "when", "who", "how", "is", "are", "was", "were",
  "do", "does", "did", "we", "i", "you", "me", "my", "our", "have", "has",
  "can", "could", "would", "should", "will", "may", "might", "please", "tell",
  "show", "list", "give", "get", "find", "me", "all", "every", "everything",
  "item", "items", "product", "products", "inventory", "stock", "stocks",
  "supply", "supplies", "quantity", "quantities", "level", "levels", "current",
  "currently", "available", "remaining", "left", "on", "hand", "status",
  "forecast", "forecasted", "run", "out", "first", "soon", "soonest", "before",
  "lead", "time", "day", "days", "restock", "restocking", "reorder", "order",
  "buy", "purchase", "recommend", "recommended", "recommendation", "recommendations", "suggest",
  "suggestion", "need", "needs", "low", "shortage", "shortages", "risk", "risks",
  "critical", "healthy", "safe", "above", "point", "points", "paper", "copy",
  "today", "now", "urgent", "urgently",
  "warehouse", "warehouses", "branch", "branches", "distribution", "center",
  "supplier", "suppliers", "ream", "reams", "pack", "packs", "unit", "units",
  "inv", "with", "about", "there", "it", "this", "that"
]);
const genericNameTerms = new Set([
  "paper", "copy", "stock", "warehouse", "branch", "distribution", "center",
  "company", "mill", "supply", "works", "partners", "co", "ream", "reams",
  "pack", "packs"
]);
const itemCodePrefixTerms = new Set(["inv"]);

function compareForecastPriority(left, right) {
  return statusPriority[left.status] - statusPriority[right.status]
    || left.daysUntilStockout - right.daysUntilStockout
    || left.productName.localeCompare(right.productName);
}

function words(value) {
  return String(value || "").toLowerCase().match(/[a-z0-9]+/g) || [];
}

function meaningfulTerms(value) {
  return words(value).filter((term) => !genericNameTerms.has(term) && !itemCodePrefixTerms.has(term));
}

function getScopedItems(query, items) {
  const queryTerms = new Set(words(query).filter((term) => !queryStopWords.has(term)));
  const productTerms = new Set(items.flatMap((item) => meaningfulTerms(item.productName)));
  const warehouseTerms = new Set(items.flatMap((item) => meaningfulTerms(item.warehouse)));
  const supplierTerms = new Set(items.flatMap((item) => meaningfulTerms(item.supplier)));
  const codeTerms = new Set(items.flatMap((item) => meaningfulTerms(item.itemCode)));
  const productMatches = new Set([...queryTerms].filter((term) => productTerms.has(term)));
  const warehouseMatches = new Set([...queryTerms].filter((term) => warehouseTerms.has(term)));
  const supplierMatches = new Set([...queryTerms].filter((term) => supplierTerms.has(term)));
  const codeMatches = new Set([...queryTerms].filter((term) => codeTerms.has(term)));
  const hasScope = productMatches.size + warehouseMatches.size + supplierMatches.size + codeMatches.size > 0;
  const matchedItems = hasScope
    ? items.filter((item) => (
      (!productMatches.size || meaningfulTerms(item.productName).some((term) => productMatches.has(term)))
      && (!warehouseMatches.size || meaningfulTerms(item.warehouse).some((term) => warehouseMatches.has(term)))
      && (!supplierMatches.size || meaningfulTerms(item.supplier).some((term) => supplierMatches.has(term)))
      && (!codeMatches.size || meaningfulTerms(item.itemCode).some((term) => codeMatches.has(term)))
    ))
    : [];
  const knownTerms = new Set([...productTerms, ...warehouseTerms, ...supplierTerms, ...codeTerms]);
  const unknownTerms = [...queryTerms].filter((term) => !knownTerms.has(term));

  return { hasScope, matchedItems, unknownTerms };
}

export function forecastInventoryItem(item, now = new Date()) {
  const quantityOnHand = Number(item.quantityOnHand);
  const averageDailyDemand = Number(item.averageDailyDemand);
  const supplierLeadTimeDays = Number(item.supplierLeadTimeDays);
  const safetyStock = Number(item.safetyStock);
  const daysUntilStockout = Math.floor(quantityOnHand / averageDailyDemand);
  const reorderPoint = Math.ceil(averageDailyDemand * supplierLeadTimeDays + safetyStock);
  const status = daysUntilStockout <= supplierLeadTimeDays
    ? "CRITICAL"
    : quantityOnHand <= reorderPoint
      ? "REORDER"
      : "HEALTHY";
  const recommendedOrderQuantity = status === "HEALTHY"
    ? 0
    : Math.max(
      0,
      Math.ceil(averageDailyDemand * (supplierLeadTimeDays + TARGET_COVERAGE_DAYS) + safetyStock - quantityOnHand)
    );

  return {
    itemCode: item.itemCode,
    productName: item.productName,
    warehouse: item.warehouseId?.name || "Unknown warehouse",
    supplier: item.supplierId?.name || "Unknown supplier",
    unit: item.unit,
    quantityOnHand,
    averageDailyDemand,
    supplierLeadTimeDays,
    safetyStock,
    reorderPoint,
    daysUntilStockout,
    estimatedStockoutDate: new Date(now.getTime() + daysUntilStockout * DAY_MS).toISOString(),
    recommendedOrderQuantity,
    status
  };
}

export async function getInventoryForecast() {
  const items = await InventoryItem.find()
    .populate("warehouseId", "name warehouseCode")
    .populate("supplierId", "name supplierCode")
    .sort({ productName: 1, itemCode: 1 })
    .lean();

  return items
    .map((item) => forecastInventoryItem(item))
    .sort(compareForecastPriority);
}

export function summarizeInventory(items) {
  if (!items.length) {
    return "I don’t have inventory records yet. Run the demo seed command to load stock and demand data.";
  }

  const critical = items.filter((item) => item.status === "CRITICAL").length;
  const reorder = items.filter((item) => item.status === "REORDER").length;
  if (!critical && !reorder) {
    return `All ${items.length} tracked items are above their reorder points. I’ll flag items if projected demand approaches supplier lead time.`;
  }

  return `Inventory check: ${critical} critical and ${reorder} at the reorder point across ${items.length} items. Forecasts use average daily demand, supplier lead time, and safety stock.`;
}

export function createInventoryReply(message, items) {
  if (!items.length) {
    return { reply: summarizeInventory(items), items: [], recommendations: [] };
  }

  const query = message.toLowerCase();
  const { hasScope, matchedItems, unknownTerms } = getScopedItems(query, items);
  const asksFirst = /\b(first|soonest|run(?:s|ning)?\s+out|which.*run out)\b/.test(query);
  const asksActionable = /\b(restock(?:ing|ed)?|reorder(?:ing|ed)?|orders?|purchases?|buys?|shortages?|short|critical|low stock|out of stock|stockout|below reorder|risks?)\b/.test(query);
  const asksHealthy = /\b(healthy|safe|no risk|above reorder)\b/.test(query);
  const asksRecommendation = /\b(recommend|recommended|recommendation|recommendations|suggest|how much should|how many should|how much to (?:we )?(?:re)?order|how many to (?:we )?(?:re)?order|(?:re)?order quantity|quantity to (?:re)?order)\b/.test(query);
  const asksQuantity = /\b(how many|how much|quantity|on hand|available|stock level|stock levels)\b/.test(query);
  const asksInventory = /\b(stock|inventory|quantity|available|supply|supplies|item|items|product|products|warehouse|supplier|restock(?:ing|ed)?|reorder(?:ing|ed)?)\b/.test(query);
  const actionableItems = items
    .filter((item) => item.status !== "HEALTHY")
    .sort(compareForecastPriority);
  const inventoryOverview = (/\b(all|every|everything|list|show)\b/.test(query)
    && /\b(stock|inventory|items?)\b/.test(query))
    || /\b(what|how much|how many).*\b(stock|inventory|items?)\b/.test(query);

  if (/^\s*(hi|hello|hey)\b/.test(query)) {
    return {
      reply: "Hi! I can look up stock by product or warehouse, list items needing a reorder, or find what is projected to run out first.",
      items: [],
      recommendations: []
    };
  }

  if (!hasScope && unknownTerms.length && (asksInventory || inventoryOverview || asksActionable || asksHealthy || asksFirst)) {
    return {
      reply: `I couldn’t match “${unknownTerms.join(" ")}” to a tracked product, warehouse, or supplier. Try a product name, item code, or location.`,
      items: [],
      recommendations: []
    };
  }

  if (asksFirst) {
    const candidates = (hasScope ? matchedItems : items)
      .slice()
      .sort((left, right) => left.daysUntilStockout - right.daysUntilStockout);
    if (!candidates.length) {
      return {
        reply: "I couldn’t find a tracked item matching that product or location.",
        items: [],
        recommendations: []
      };
    }

    const first = candidates[0];
    return {
      reply: `${first.productName} at ${first.warehouse} is projected to run out first, in about ${first.daysUntilStockout} days. There are ${first.quantityOnHand} ${first.unit} on hand, and the supplier lead time is ${first.supplierLeadTimeDays} days.`,
      items: [first],
      recommendations: first.status === "HEALTHY" ? [] : [first]
    };
  }

  if (hasScope) {
    if (!matchedItems.length) {
      return {
        reply: "I couldn’t find a tracked item matching that product, warehouse, or supplier. Check the name and try again.",
        items: [],
        recommendations: []
      };
    }

    let selectedItems = matchedItems;
    if (asksActionable) {
      selectedItems = selectedItems.filter((item) => item.status !== "HEALTHY");
      if (!selectedItems.length) {
        return {
          reply: "The matching stock is currently healthy, so no reorder is recommended.",
          items: matchedItems.slice(0, 6),
          recommendations: []
        };
      }
    } else if (asksHealthy) {
      selectedItems = selectedItems.filter((item) => item.status === "HEALTHY");
      if (!selectedItems.length) {
        return {
          reply: "None of the matching items are above their reorder point right now.",
          items: matchedItems.slice(0, 6),
          recommendations: matchedItems.filter((item) => item.status !== "HEALTHY").slice(0, 6)
        };
      }
    }

    selectedItems = selectedItems.slice(0, 6);
    const reply = selectedItems.map((item) => {
      if (asksRecommendation) {
        return item.status === "HEALTHY"
          ? `No reorder is currently needed for ${item.productName} at ${item.warehouse}; it has ${item.quantityOnHand} ${item.unit} on hand.`
          : `For ${item.productName} at ${item.warehouse}, I recommend ordering ${item.recommendedOrderQuantity} ${item.unit}. It has ${item.quantityOnHand} ${item.unit} on hand, about ${item.daysUntilStockout} days of cover, and the supplier lead time is ${item.supplierLeadTimeDays} days.`;
      }
      if (asksQuantity) {
        return `${item.productName} at ${item.warehouse} has ${item.quantityOnHand} ${item.unit} on hand, about ${item.daysUntilStockout} days of cover, and a reorder point of ${item.reorderPoint} ${item.unit}.`;
      }
      return `${item.productName} at ${item.warehouse} is ${item.status.toLowerCase()}: ${item.quantityOnHand} ${item.unit} on hand and about ${item.daysUntilStockout} days of cover. The reorder point is ${item.reorderPoint} ${item.unit}; recommended order: ${item.recommendedOrderQuantity} ${item.unit}.`;
    }).join(" ");

    return {
      reply,
      items: selectedItems,
      recommendations: selectedItems.filter((item) => item.status !== "HEALTHY")
    };
  }

  if (asksActionable) {
    if (!actionableItems.length) {
      return {
        reply: "No items currently need a reorder; all tracked stock is above its reorder point.",
        items: items.slice(0, 6),
        recommendations: []
      };
    }
    const selectedItems = actionableItems.slice(0, 6);
    return {
      reply: `${actionableItems.length} ${actionableItems.length === 1 ? "item needs" : "items need"} attention. Here are the highest-priority stock risks and their suggested order quantities.`,
      items: selectedItems,
      recommendations: selectedItems
    };
  }

  if (asksHealthy) {
    const healthyItems = items.filter((item) => item.status === "HEALTHY").slice(0, 6);
    return {
      reply: healthyItems.length
        ? `${items.filter((item) => item.status === "HEALTHY").length} tracked items are currently healthy and above their reorder points.`
        : "No tracked items are currently above their reorder points.",
      items: healthyItems,
      recommendations: []
    };
  }

  if (inventoryOverview || (asksInventory && !unknownTerms.length)) {
    return {
      reply: `Here is the stock overview for ${items.length} tracked items, including on-hand quantity, days of cover, and reorder guidance.`,
      items,
      recommendations: items.filter((item) => item.status !== "HEALTHY")
    };
  }

  if (unknownTerms.length) {
    return {
      reply: `I couldn’t match “${unknownTerms.join(" ")}” to a tracked product, warehouse, or supplier. Try a product name, item code, or location.`,
      items: [],
      recommendations: []
    };
  }

  return {
    reply: "I can help with inventory questions. Ask for stock levels, a product or warehouse, reorder recommendations, healthy items, or what is projected to run out first.",
    items: [],
    recommendations: []
  };
}
