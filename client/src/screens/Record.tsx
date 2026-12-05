import { useId, useState, type KeyboardEvent } from "react";
import type { Account, MoneyTransaction, PaymentBody, ReceiveBody, RepaymentBody, TransferBody } from "../api.js";
import { duplicateLinesFrom, PaymentForm, ReceiveForm, RepayForm, TransferForm, repaymentLine, successMessages, usableAccounts, type TransactionFormDraft } from "../components/forms.js";
import { calendarDate } from "../format.js";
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

function duplicateTab(transaction: MoneyTransaction): Tab {
  if (transaction.formType === "RECEIVE_MONEY") return "Receive";
  if (transaction.allocations.some((line) => line.allocationType === "TRANSFER")) return "Transfer";
  if (transaction.allocations.length === 1 && transaction.allocations[0].allocationType === "REPAYMENT"
    && transaction.allocations[0].account.type === "LOAN_TAKEN") return "Repay";
  return "Payment";
}

function todayDate() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

export function RecordScreen({ accounts, actions, intent, duplicate, onDuplicateCancel, onDuplicateComplete, savedMessage }: {
  accounts: Account[]; actions: RecordActions; intent?: LoanIntent | null; duplicate?: MoneyTransaction | null;
  onDuplicateCancel: () => void;
  // Called after a duplicate is saved, with the success text. Closing the draft remounts this screen,
  // so App passes the text back as savedMessage and the new, empty form shows it (AC-119-UI).
  onDuplicateComplete: (message: string) => void;
  savedMessage?: string;
}) {
  const id = useId();
  const [tab, setTabState] = useState<Tab>(() => duplicate ? duplicateTab(duplicate) : intent?.tab ?? "Payment");
  // The saved-duplicate message belongs to the tab that was just saved; switching tabs drops it.
  const [carriedMessage, setCarriedMessage] = useState(savedMessage ?? "");
  const setTab = (next: Tab) => { if (next !== tab) setCarriedMessage(""); setTabState(next); };
  const usable = usableAccounts(accounts);
  const activeAccountIds = new Set(accounts.filter((account) => !account.archivedAt).map((account) => account.id));
  const activeId = (account: MoneyTransaction["sourceAccount"]) => account && activeAccountIds.has(account.id) ? String(account.id) : "";
  const missing = (account: MoneyTransaction["sourceAccount"]) => Boolean(account && !activeAccountIds.has(account.id));
  const duplicateDestination = duplicate?.formType === "RECEIVE_MONEY" ? duplicate.receivingAccount
    : duplicate?.allocations.find((line) => line.allocationType === "TRANSFER" || line.allocationType === "REPAYMENT")?.account;
  const draft: TransactionFormDraft | undefined = duplicate ? {
    totalAmount: duplicate.totalAmount,
    date: todayDate(),
    sourceAccountId: activeId(duplicate.sourceAccount),
    receivingAccountId: activeId(duplicateDestination ?? null),
    sourceUnavailable: missing(duplicate.sourceAccount),
    receivingUnavailable: missing(duplicateDestination ?? null),
    lines: duplicateLinesFrom(duplicate, activeAccountIds),
    note: duplicate.note ?? "",
  } : undefined;
  const transferNeedsAllocationEditor = duplicate && tab === "Transfer" && duplicate.allocations.length !== 1;
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const next = tabs[(tabs.indexOf(tab) + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    setTab(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };
  return <section aria-labelledby="record-heading">
    <div className="page-header"><div><p className="eyebrow">RECORD</p><h1 id="record-heading">Record a transaction</h1><p className="text-secondary mb-0">{transferNeedsAllocationEditor ? "Review and edit the transfer allocation lines before saving." : descriptions[tab]}</p></div></div>
    {duplicate && <div className="notice notice-info d-flex justify-content-between align-items-center gap-3" role="status">
      <span>Duplicating a transaction from {calendarDate(duplicate.transactionDate)}. Nothing is saved until you select Save.</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onDuplicateCancel}>Cancel duplicate</button>
    </div>}
    <div className="pm-card">
      <div className="segmented" role="tablist" aria-label="Transaction type">
        {tabs.map((name) => <button key={name} type="button" role="tab" id={`${id}-tab-${name}`} aria-selected={tab === name} aria-controls={`${id}-panel`}
          tabIndex={tab === name ? 0 : -1} className={tab === name ? "active" : undefined} onClick={() => setTab(name)} onKeyDown={onKeyDown}>{name}</button>)}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
        {tab === "Payment" && <PaymentForm accounts={usable} draft={draft} savedMessage={carriedMessage} onSubmit={async (body) => { await actions.payment(body); if (duplicate) onDuplicateComplete(successMessages.payment); }} />}
        {tab === "Receive" && <ReceiveForm accounts={usable} draft={draft} savedMessage={carriedMessage} onSubmit={async (body) => { await actions.receive(body); if (duplicate) onDuplicateComplete(successMessages.receive); }} initialLines={intent?.tab === "Receive" ? repaymentLine(intent.accountId) : undefined} />}
        {tab === "Transfer" && (transferNeedsAllocationEditor
          ? <PaymentForm accounts={usable} draft={draft} savedMessage={carriedMessage} onSubmit={async (body) => { await actions.payment(body); if (duplicate) onDuplicateComplete(successMessages.payment); }} />
          : <TransferForm accounts={usable} draft={draft} savedMessage={carriedMessage} onSubmit={async (body) => { await actions.transfer(body); if (duplicate) onDuplicateComplete(successMessages.transfer); }} />)}
        {tab === "Repay" && <RepayForm accounts={usable} draft={draft} savedMessage={carriedMessage} onSubmit={async (body) => { await actions.repay(body); if (duplicate) onDuplicateComplete(successMessages.repay); }} initialDestinationId={intent?.tab === "Repay" ? String(intent.accountId) : ""} />}
      </div>
    </div>
  </section>;
}
