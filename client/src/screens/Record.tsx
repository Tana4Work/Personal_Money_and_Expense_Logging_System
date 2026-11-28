import { useId, useState, type KeyboardEvent } from "react";
import type { Account, PaymentBody, ReceiveBody, RepaymentBody, TransferBody } from "../api.js";
import { PaymentForm, ReceiveForm, RepayForm, TransferForm, repaymentLine, usableAccounts } from "../components/forms.js";
import type { LoanIntent } from "./Loans.js";

export type RecordActions = {
  payment: (body: PaymentBody) => Promise<void>;
  receive: (body: ReceiveBody) => Promise<void>;
  transfer: (body: TransferBody) => Promise<void>;
  repay: (body: RepaymentBody) => Promise<void>;
};

const tabs = ["Payment", "Receive", "Transfer", "Repay"] as const;
type Tab = (typeof tabs)[number];
const descriptions: Record<Tab, string> = {
  Payment: "Pay or charge from a bank, wallet or loan-taken account, split across one or more lines.",
  Receive: "Record money received into a bank or wallet: income, a loan repayment, borrowing or a transfer.",
  Transfer: "Move money between two of your own cash accounts.",
  Repay: "Repay a credit card or other loan from a bank or wallet.",
};

export function RecordScreen({ accounts, actions, intent }: { accounts: Account[]; actions: RecordActions; intent?: LoanIntent | null }) {
  const id = useId();
  const [tab, setTab] = useState<Tab>(intent?.tab ?? "Payment");
  const usable = usableAccounts(accounts);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const next = tabs[(tabs.indexOf(tab) + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    setTab(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };
  return <section aria-labelledby="record-heading">
    <div className="page-header"><div><p className="eyebrow">RECORD</p><h1 id="record-heading">Record a transaction</h1><p className="text-secondary mb-0">{descriptions[tab]}</p></div></div>
    <div className="pm-card">
      <div className="segmented" role="tablist" aria-label="Transaction type">
        {tabs.map((name) => <button key={name} type="button" role="tab" id={`${id}-tab-${name}`} aria-selected={tab === name} aria-controls={`${id}-panel`}
          tabIndex={tab === name ? 0 : -1} className={tab === name ? "active" : undefined} onClick={() => setTab(name)} onKeyDown={onKeyDown}>{name}</button>)}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
        {tab === "Payment" && <PaymentForm accounts={usable} onSubmit={actions.payment} />}
        {tab === "Receive" && <ReceiveForm accounts={usable} onSubmit={actions.receive} initialLines={intent?.tab === "Receive" ? repaymentLine(intent.accountId) : undefined} />}
        {tab === "Transfer" && <TransferForm accounts={usable} onSubmit={actions.transfer} />}
        {tab === "Repay" && <RepayForm accounts={usable} onSubmit={actions.repay} initialDestinationId={intent?.tab === "Repay" ? String(intent.accountId) : ""} />}
      </div>
    </div>
  </section>;
}
