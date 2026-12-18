import { useEffect, useRef, useState } from "react";
import { Bot, ChevronDown, ChevronUp, LoaderCircle, PackageCheck, Send, Sparkles, Trash2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api, getErrorMessage, unwrap } from "../services/api";

const starterQuestions = [
  "Show all inventory",
  "What needs restocking?",
  "Which item may run out first?",
  "Show healthy items",
  "Investigate the missing shipment and compare recovery options"
];
const welcomeMessage = "Hi, I’m Oscar. I can check stock risk and suggest reorder quantities.";

function StockCards({ items }) {
  if (!items?.length) return null;

  return (
    <div className="assistant-stock-list">
      {items.map((item) => (
        <article className={`assistant-stock-card assistant-stock-${item.status.toLowerCase()}`} key={item.itemCode}>
          <div className="assistant-stock-heading">
            <div>
              <strong>{item.productName}</strong>
              <span>{item.warehouse} · {item.itemCode}</span>
            </div>
            <span className="assistant-stock-status">{item.status === "REORDER" ? "Reorder" : item.status.toLowerCase()}</span>
          </div>
          <div className="assistant-stock-metrics">
            <span><strong>{item.quantityOnHand}</strong> {item.unit} on hand</span>
            <span><strong>{item.daysUntilStockout}</strong> days cover</span>
          </div>
          {item.status !== "HEALTHY" && (
            <div className="assistant-restock">
              <PackageCheck size={14} />
              <span>Order <strong>{item.recommendedOrderQuantity} {item.unit}</strong></span>
              <small>{item.supplierLeadTimeDays}d lead time</small>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

function RecoveryCards({ riskEvidence, recoveryPlan }) {
  if (!recoveryPlan) return null;
  const recommended = recoveryPlan.strategies.find(({ strategyId }) => strategyId === recoveryPlan.recommendedStrategyId);

  return (
    <article className="assistant-recovery-card">
      {riskEvidence && (
        <div className="assistant-recovery-evidence">
          <strong>Live shipment evidence · {riskEvidence.trackingId}</strong>
          {riskEvidence.reasons.map((reason) => <span key={reason.code}>{reason.evidence}</span>)}
        </div>
      )}
      <div className="assistant-recovery-summary">
        <strong>Isolated 1,000-box demo plan · {recoveryPlan.status.replaceAll("_", " ").toLowerCase()}</strong>
        <span>{recommended ? `Recommended: ${recommended.label} · ${recommended.estimatedDeliveryHours}h · $${recommended.estimatedCost.toFixed(2)}` : "No feasible strategy was found."}</span>
      </div>
      <Link className="assistant-recovery-link" to={`/recovery?simulationId=${recoveryPlan.simulationId}`}>
        Review strategies and approval
      </Link>
      <small>This demo plan is separate from live shipment and inventory records.</small>
    </article>
  );
}

function messageId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
}

export default function InventoryAssistant() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingInsights, setLoadingInsights] = useState(true);
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);
  const [messages, setMessages] = useState([{
    id: "welcome",
    role: "assistant",
    text: welcomeMessage
  }]);
  const messageListRef = useRef(null);
  const latestAssistantMessage = [...messages].reverse().find((message) => message.role === "assistant");
  const contextItem = latestAssistantMessage?.items?.[0];
  const suggestedQuestions = [
    ...starterQuestions,
    ...(contextItem ? [
      `How much should I reorder for ${contextItem.productName}?`,
      `Show inventory at ${contextItem.warehouse}`,
      ...(contextItem.supplier ? [`Which items are supplied by ${contextItem.supplier}?`] : [])
    ] : [])
  ].filter((question, index, questions) => questions.indexOf(question) === index);

  useEffect(() => {
    let active = true;
    api.get("/assistant/insights")
      .then((response) => {
        if (!active) return;
        const { summary, items } = unwrap(response);
        const actionable = items.filter((item) => item.status !== "HEALTHY");
        setMessages([{
          id: "welcome",
          role: "assistant",
          text: summary,
          items: actionable.length ? actionable : items.slice(0, 3)
        }]);
      })
      .catch((error) => {
        if (!active) return;
        setMessages([{
          id: "welcome",
          role: "assistant",
          text: `I couldn’t load the inventory forecast: ${getErrorMessage(error)}`
        }]);
      })
      .finally(() => {
        if (active) setLoadingInsights(false);
      });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (messageListRef.current) {
      messageListRef.current.scrollTop = messageListRef.current.scrollHeight;
    }
  }, [messages, sending, open]);

  async function sendMessage(value = draft) {
    const message = value.trim();
    if (!message || sending || loadingInsights) return;

    setDraft("");
    setMessages((current) => [...current, {
      id: messageId(),
      role: "user",
      text: message
    }]);
    setSending(true);

    try {
      const { reply, items, riskEvidence, recoveryPlan } = unwrap(await api.post("/assistant/chat", { message }));
      setMessages((current) => [...current, {
        id: messageId(),
        role: "assistant",
        text: reply,
        items,
        riskEvidence,
        recoveryPlan
      }]);
    } catch (error) {
      setMessages((current) => [...current, {
        id: messageId(),
        role: "assistant",
        text: `I couldn’t answer that right now: ${getErrorMessage(error)}`
      }]);
    } finally {
      setSending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    sendMessage();
  }

  function clearChat() {
    setMessages([{
      id: "welcome",
      role: "assistant",
      text: welcomeMessage
    }]);
    setDraft("");
  }

  return (
    <>
      {!open && (
        <button className="assistant-launcher" onClick={() => setOpen(true)} aria-label="Open Oscar inventory assistant">
          <Bot size={19} />
          <span>Oscar</span>
          <span className="assistant-launcher-sparkle"><Sparkles size={13} /></span>
        </button>
      )}
      {open && (
        <section className="assistant-panel" aria-label="Oscar inventory assistant">
          <header className="assistant-header">
            <div className="assistant-avatar"><Bot size={19} /></div>
            <div className="assistant-title">
              <strong>Oscar</strong>
              <span><i /> Inventory + recovery assistant</span>
            </div>
            <div className="assistant-header-actions">
              <button className="assistant-clear" onClick={clearChat} disabled={loadingInsights || sending} aria-label="Clear chat" title="Clear chat"><Trash2 size={16} /></button>
              <button className="assistant-close" onClick={() => setOpen(false)} aria-label="Close assistant"><X size={18} /></button>
            </div>
          </header>
          <div className="assistant-method"><Sparkles size={12} /> Demand + lead-time forecast · no external AI</div>
          <div className="assistant-messages" ref={messageListRef} aria-live="polite">
            {messages.map((message) => (
              <div className={`assistant-message assistant-message-${message.role}`} key={message.id}>
                {message.role === "assistant" && <div className="assistant-message-avatar"><Bot size={14} /></div>}
                <div className="assistant-message-content">
                  <div className="assistant-bubble">{message.text}</div>
                  <StockCards items={message.items} />
                  <RecoveryCards riskEvidence={message.riskEvidence} recoveryPlan={message.recoveryPlan} />
                </div>
              </div>
            ))}
            {loadingInsights && (
              <div className="assistant-loading"><LoaderCircle size={14} className="spin" /> Checking stock and demand…</div>
            )}
            {sending && (
              <div className="assistant-loading"><LoaderCircle size={14} className="spin" /> Preparing forecast…</div>
            )}
          </div>
          <div className="assistant-suggestions">
            <div className="assistant-suggestions-header">
              <span>Suggested questions</span>
              <button
                type="button"
                className="assistant-suggestions-toggle"
                aria-label={`${suggestionsOpen ? "Hide" : "Show"} suggested questions`}
                aria-expanded={suggestionsOpen}
                title={`${suggestionsOpen ? "Hide" : "Show"} suggested questions`}
                onClick={() => setSuggestionsOpen((current) => !current)}
              >
                {suggestionsOpen ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              </button>
            </div>
            {suggestionsOpen && (
              <div className="assistant-suggestion-list">
                {suggestedQuestions.map((question) => (
                  <button key={question} onClick={() => sendMessage(question)} disabled={sending || loadingInsights}>{question}</button>
                ))}
              </div>
            )}
          </div>
          <form className="assistant-composer" onSubmit={submit}>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask about stock or a shipment…"
              aria-label="Message Oscar"
              maxLength={500}
              disabled={loadingInsights}
            />
            <button type="submit" disabled={!draft.trim() || sending || loadingInsights} aria-label="Send message">
              <Send size={16} />
            </button>
          </form>
          <div className="assistant-disclaimer">Estimates use seeded average demand. Verify counts before ordering.</div>
        </section>
      )}
    </>
  );
}
