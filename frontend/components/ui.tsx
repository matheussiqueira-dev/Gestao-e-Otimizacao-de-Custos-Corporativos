import type { ReactNode } from "react";

import { formatSignedCurrency, formatSignedPercent } from "@/lib/format";

type PageHeaderProps = {
  title: string;
  description: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        <p className="lead">{description}</p>
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

type SectionProps = {
  id?: string;
  title: string;
  /** The answer, in one sentence, before any table or chart. */
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
};

export function Section({ id, title, lead, actions, children }: SectionProps) {
  const headingId = id ? `${id}-titulo` : undefined;
  return (
    <section id={id} className="section" aria-labelledby={headingId}>
      <header className="section-head">
        <div>
          <h2 id={headingId}>{title}</h2>
          {lead && <p className="lead">{lead}</p>}
        </div>
        {actions && <div className="actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

type BlockProps = { title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode };

/** A titled piece of a section (one chart or one table). */
export function Block({ title, note, actions, children }: BlockProps) {
  return (
    <div className="block">
      <div className="block-head">
        <div>
          <h3>{title}</h3>
          {note && <p className="note">{note}</p>}
        </div>
        {actions && <div className="actions">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

type StatProps = {
  label: string;
  value: string;
  note?: ReactNode;
  tone?: "over" | "under";
};

export function Stat({ label, value, note, tone }: StatProps) {
  return (
    <article className="stat" aria-label={`Indicador ${label}`}>
      <p className="stat-label">{label}</p>
      <p className={`metric-value${tone ? ` is-${tone}` : ""}`}>{value}</p>
      {note && <p className="note">{note}</p>}
    </article>
  );
}

export function StatRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="stat-row" role="group" aria-label={label}>
      {children}
    </div>
  );
}

type DeviationProps = {
  value: number;
  unit?: "currency" | "percent";
  /** Neutral when the plan is met within tolerance. */
  neutral?: boolean;
};

/** Signed deviation: red above plan, blue below; the sign carries the meaning without color. */
export function Deviation({ value, unit = "currency", neutral = false }: DeviationProps) {
  const tone = neutral || value === 0 ? "" : value > 0 ? "is-over" : "is-under";
  return <span className={tone}>{unit === "percent" ? formatSignedPercent(value) : formatSignedCurrency(value)}</span>;
}

type NoticeProps = {
  kind?: "info" | "warning" | "error";
  children: ReactNode;
  action?: ReactNode;
};

export function Notice({ kind = "info", children, action }: NoticeProps) {
  return (
    <div className={`notice notice-${kind}`} role={kind === "error" ? "alert" : "status"}>
      <p>{children}</p>
      {action}
    </div>
  );
}

type EmptyStateProps = {
  title: string;
  children: ReactNode;
};

export function EmptyState({ title, children }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

type TableRegionProps = { label: string; children: ReactNode };

/** Scrolls wide tables inside their own area; focusable so the keyboard can scroll it. */
export function TableRegion({ label, children }: TableRegionProps) {
  return (
    <div className="table-region" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

/** Reserves the space of the content that is loading. */
export function Loading({ children, height = 280 }: { children: string; height?: number }) {
  return (
    <div className="loading" role="status" style={{ minHeight: height }}>
      {children}
    </div>
  );
}
