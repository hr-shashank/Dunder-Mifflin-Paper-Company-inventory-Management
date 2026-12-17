import { AlertCircle, LoaderCircle } from "lucide-react";
import { formatStatus } from "../utils/format";

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function StatusBadge({ status }) {
  return <span className={`status-badge status-${String(status || "").toLowerCase()}`}>{formatStatus(status)}</span>;
}

export function LoadingState({ label = "Loading shipment data…" }) {
  return <div className="loading-state"><LoaderCircle className="spin" size={20} />{label}</div>;
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="error-state">
      <AlertCircle size={20} />
      <div><strong>We couldn’t load this view</strong><span>{message}</span></div>
      {onRetry && <button className="button button-secondary button-small" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return <div className="empty-state"><div className="empty-icon">—</div><strong>{title}</strong><span>{description}</span>{action}</div>;
}

export function SectionTitle({ title, action }) {
  return <div className="section-title"><h2>{title}</h2>{action}</div>;
}
