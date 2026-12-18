export function classifyAssistantQuestion(message) {
  const question = String(message || "").toLowerCase();
  if (/\b(scorecard|supplier performance|supplier reliability|reliability|on[- ]time|late deliveries|late delivery)\b/.test(question)) {
    return "SUPPLIERS";
  }
  if (/\b(routes?|routing|fastest|quickest|cheapest|lowest cost|lower cost|efficient route|distribution route)\b/.test(question)) {
    return "ROUTES";
  }
  if (/\b(recover|recovery|disruption)\b/.test(question)
    || (/\binvestigate\b/.test(question) && /\bmissing shipment\b/.test(question))) {
    return "RECOVERY";
  }
  if (/\bstatus\b/.test(question)) return "STATUS";
  if (/\b(risk|delayed|stale tracking|high risk|missing shipments?)\b/.test(question)) return "RISK";
  return "INVENTORY";
}

export function getRouteObjective(message) {
  const question = String(message || "").toLowerCase();
  if (/\b(fastest|quickest|shortest time)\b/.test(question)) return "FASTEST";
  if (/\b(cheaper|cheapest|lowest cost|lower cost|less expensive|most economical)\b/.test(question)) return "LOWEST_COST";
  return "BALANCED";
}
