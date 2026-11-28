import { useEffect, useId, useRef, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { formatMoney, toNumber } from "../format.js";

// Money cell (UI-specs.md v2.0, "Components"): monospace, right-aligned, sign carried in the text; colour only reinforces it.
export function Money({ value, tone = "auto", className = "" }: { value: string | number | null | undefined; tone?: "auto" | "plain" | "positive" | "negative"; className?: string }) {
  const amount = toNumber(value);
  const resolved = tone === "auto" ? (amount < 0 ? "negative" : "plain") : tone;
  return <span className={`money money-${resolved} ${className}`.trim()}>{formatMoney(value)}</span>;
}

export function Notice({ error, message }: { error?: string; message?: string }) {
  return <>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {message && <p className="notice notice-success" role="status">{message}</p>}
  </>;
}

export function EmptyState({ icon: Icon, text, action }: { icon: LucideIcon; text: string; action?: ReactNode }) {
  return <div className="empty-state">
    <Icon aria-hidden="true" size={28} strokeWidth={1.5} />
    <p>{text}</p>
    {action}
  </div>;
}

// Modal dialog: focus moves inside on open, Esc closes, focus returns to the opener on close.
export function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("input, select, button")?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeRef.current(); };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); opener?.focus?.(); };
  }, []);
  return <div className="dialog-backdrop">
    <div ref={panel} className={`dialog-panel${wide ? " dialog-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <h2 className="h5" id={titleId}>{title}</h2>
      {children}
    </div>
  </div>;
}

export function ConfirmDialog({ title, text, confirmLabel, busy, onConfirm, onCancel }: { title: string; text: string; confirmLabel: string; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return <Dialog title={title} onClose={onCancel}>
    <p className="text-secondary">{text}</p>
    <div className="d-flex justify-content-end gap-2 mt-3">
      <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
      <button type="button" className="btn btn-danger-outline" onClick={onConfirm} disabled={busy}>{busy ? "Working…" : confirmLabel}</button>
    </div>
  </Dialog>;
}

export function Card({ title, titleId, actions, children, className = "" }: { title?: string; titleId?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`pm-card ${className}`.trim()} aria-labelledby={title ? titleId : undefined}>
    {(title || actions) && <div className="pm-card-header">
      {title && <h2 className="h5 mb-0" id={titleId}>{title}</h2>}
      {actions && <div className="d-flex gap-2">{actions}</div>}
    </div>}
    {children}
  </section>;
}

export const accountTypeLabel: Record<string, string> = {
  CASH: "Cash", LOAN_GIVEN: "Loan given", LOAN_TAKEN: "Loan taken", INCOME: "Income", EXPENSE: "Expense",
};
export const subtypeLabel: Record<string, string> = { BANK: "Bank", WALLET: "Wallet", CREDIT_CARD: "Credit card", OTHER: "Other" };
export const lineTypeLabel: Record<string, string> = {
  INCOME: "Income", EXPENSE: "Expense", REPAYMENT: "Repayment", LOAN_GIVEN: "Loan given", BORROWING: "Borrowing", TRANSFER: "Transfer",
};
