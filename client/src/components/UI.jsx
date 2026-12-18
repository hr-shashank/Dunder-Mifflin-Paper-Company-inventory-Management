import { AlertCircle, LoaderCircle } from "lucide-react";
import { motion } from "framer-motion";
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
  return (
    <div className="loading-state" role="status" aria-live="polite" aria-busy="true">
      <LoaderCircle className="spin" size={20} aria-hidden="true" />
      <div className="loading-skeleton" aria-hidden="true"><i /><i /><i /></div>
      <span className="loading-label">{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="error-state" role="alert" aria-live="assertive">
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

export function OverviewMetrics({ items, className = "" }) {
  return (
    <motion.div className={`overview-metrics ${className}`.trim()} initial="hidden" animate="show">
      {items.map(({ label, value, detail, icon: Icon, tone = "blue" }, index) => (
        <motion.article
          className={`overview-metric-card overview-metric-${tone}`}
          key={label}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: "easeOut", delay: Math.min(index, 4) * 0.04 }}
        >
          <div className="overview-metric-top">
            <span>{label}</span>
            {Icon && <span className="overview-metric-icon"><Icon size={17} /></span>}
          </div>
          <strong>{value ?? "—"}</strong>
          {detail && <span className="overview-metric-detail">{detail}</span>}
        </motion.article>
      ))}
    </motion.div>
  );
}
