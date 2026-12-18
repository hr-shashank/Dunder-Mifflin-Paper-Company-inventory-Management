import { useEffect, useState } from "react";
import { MessageCircle, RefreshCw, Send } from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { useLive } from "../context/LiveContext";

function maskPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits ? `•••${digits.slice(-4)}` : "not configured";
}

function timeLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

export default function WhatsAppBotPanel() {
  const { socket } = useLive();
  const [status, setStatus] = useState(null);
  const [logs, setLogs] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadStatus() {
    try {
      const data = unwrap(await api.get("/whatsapp/status"));
      setStatus(data);
      setLogs(data.recentMessages || []);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const handleStatus = (nextStatus) => setStatus((current) => ({ ...current, ...nextStatus }));
    const handleMessage = (message) => setLogs((current) => [
      message,
      ...current.filter((item) => item._id !== message._id)
    ].slice(0, 25));
    socket.on("whatsapp:status", handleStatus);
    socket.on("whatsapp:qr", handleStatus);
    socket.on("whatsapp:message", handleMessage);
    return () => {
      socket.off("whatsapp:status", handleStatus);
      socket.off("whatsapp:qr", handleStatus);
      socket.off("whatsapp:message", handleMessage);
    };
  }, [socket]);

  async function sendTest() {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const data = unwrap(await api.post("/whatsapp/test"));
      if (data.message) setLogs((current) => [data.message, ...current].slice(0, 25));
      setNotice("Test update sent to the configured admin number.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function sendManualMessage(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const data = unwrap(await api.post("/whatsapp/send", { message }));
      if (data.message) setLogs((current) => [data.message, ...current].slice(0, 25));
      setDraft("");
      setNotice("Message sent to the configured admin number.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  const connectionState = status?.connectionState || "INITIALIZING";
  return (
    <section className="panel whatsapp-bot-panel">
      <div className="whatsapp-panel-heading">
        <div>
          <span className="eyebrow">OSCAR · WHATSAPP ADMIN CHANNEL</span>
          <h2><MessageCircle size={18} /> WhatsApp status & live log</h2>
        </div>
        <button className="button button-secondary button-small" onClick={loadStatus} disabled={busy}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      <div className="whatsapp-status-line">
        <span className={`whatsapp-state whatsapp-state-${connectionState.toLowerCase()}`}>{connectionState.replaceAll("_", " ")}</span>
        <span>Oscar {maskPhone(status?.oscarNumber)}</span>
        <span>Michael {maskPhone(status?.michaelNumber)}</span>
      </div>
      {connectionState === "CONNECTED" && status?.connectedAs && (
        <p className="whatsapp-connection-copy">Connected as {status.connectedAs}</p>
      )}
      {status?.qrDataUrl && (
        <div className="whatsapp-qr-wrap">
          <img src={status.qrDataUrl} alt="Scan this QR code with Oscar's WhatsApp account" />
          <span>On the sender phone: WhatsApp → Linked devices → Link a device.</span>
        </div>
      )}
      {status?.error && <p className="whatsapp-error">{status.error}</p>}
      {error && <p className="whatsapp-error">{error}</p>}
      {notice && <p className="whatsapp-notice">{notice}</p>}
      <div className="whatsapp-actions">
        <button className="button button-primary button-small" onClick={sendTest} disabled={busy || connectionState !== "CONNECTED"}>
          <Send size={14} /> Send test update to Michael ({maskPhone(status?.michaelNumber)})
        </button>
        <form onSubmit={sendManualMessage}>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Optional admin message"
            aria-label="WhatsApp admin message"
            maxLength={1000}
          />
          <button className="button button-secondary button-small" type="submit" disabled={busy || !draft.trim() || connectionState !== "CONNECTED"}>
            Send
          </button>
        </form>
      </div>
      <div className="whatsapp-log-list" aria-live="polite">
        {logs.length ? logs.slice(0, 8).map((log) => (
          <article className="whatsapp-log-item" key={log._id || `${log.direction}-${log.createdAt}`}>
            <div>
              <strong>{log.direction === "INBOUND" ? "Michael → Oscar" : "Oscar → Michael"}</strong>
              <span>{log.status} · {timeLabel(log.createdAt)}</span>
            </div>
            <p>{log.message}</p>
          </article>
        )) : <p className="whatsapp-empty">No WhatsApp messages logged yet.</p>}
      </div>
    </section>
  );
}
