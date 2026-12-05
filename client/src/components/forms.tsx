import { useId, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import type { Account, AllocationInput, AllocationType, MoneyTransaction, PaymentBody, ReceiveBody, RepaymentBody, TransferBody } from "../api.js";
import { calendarDate, formatMoney, toNumber } from "../format.js";
import { Notice } from "./ui.js";

type FormKind = "payment" | "receive";
export type Line = { key: number; type: AllocationType; accountId: string; amount: string; accountUnavailable?: boolean };
export type TransactionFormDraft = {
  totalAmount: string;
  date: string;
  sourceAccountId: string;
  receivingAccountId: string;
  sourceUnavailable: boolean;
  receivingUnavailable: boolean;
  lines: Line[];
  note: string;
};

// Allocation matrix (docs/sprints/sprint-2/README.md §2). The server enforces it; the UI only offers valid choices.
const lineTypes: Record<FormKind, Array<{ value: AllocationType; label: string }>> = {
  payment: [
    { value: "EXPENSE", label: "Expense" }, { value: "REPAYMENT", label: "Loan repayment" },
    { value: "LOAN_GIVEN", label: "Loan given" }, { value: "TRANSFER", label: "Transfer" },
  ],
  receive: [
    { value: "INCOME", label: "Income" }, { value: "REPAYMENT", label: "Repayment of a loan given" },
    { value: "BORROWING", label: "Borrowing" }, { value: "TRANSFER", label: "Transfer" },
  ],
};

function lineAccounts(kind: FormKind, type: AllocationType, accounts: Account[], ownAccountId: string): Account[] {
  const notOwn = (account: Account) => String(account.id) !== ownAccountId;
  if (type === "EXPENSE") return accounts.filter((a) => a.type === "EXPENSE");
  if (type === "INCOME") return accounts.filter((a) => a.type === "INCOME");
  if (type === "LOAN_GIVEN") return accounts.filter((a) => a.type === "LOAN_GIVEN");
  if (type === "BORROWING") return accounts.filter((a) => a.type === "LOAN_TAKEN");
  if (type === "TRANSFER") return accounts.filter((a) => a.type === "CASH" && notOwn(a));
  return kind === "payment" ? accounts.filter((a) => a.type === "LOAN_TAKEN" && notOwn(a)) : accounts.filter((a) => a.type === "LOAN_GIVEN");
}

// Accounts that may be chosen: active ones, plus archived ones an edited transaction already uses (F-13).
export function usableAccounts(accounts: Account[], keepAccountIds: Set<number> = new Set()) {
  return accounts.filter((account) => !account.archivedAt || keepAccountIds.has(account.id));
}

let lineKey = 0;
const newLine = (type: AllocationType, accountId = "", amount = "", accountUnavailable = false): Line => ({ key: ++lineKey, type, accountId, amount, accountUnavailable });

function AccountOptions({ accounts, unavailable = false }: { accounts: Account[]; unavailable?: boolean }) {
  return <><option value="">{unavailable ? "Choose an account (the original is archived)." : "Select account"}</option>{accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}</>;
}

function AllocationEditor({ kind, lines, setLines, accounts, ownAccountId, total, idPrefix }: {
  kind: FormKind; lines: Line[]; setLines: (lines: Line[]) => void; accounts: Account[]; ownAccountId: string; total: string; idPrefix: string;
}) {
  const allocated = lines.length === 1 && lines[0].amount.trim() === "" ? toNumber(total) : lines.reduce((sum, line) => sum + toNumber(line.amount), 0);
  const balanced = Math.abs(allocated - toNumber(total)) < 0.005 && toNumber(total) > 0;
  const update = (key: number, change: Partial<Line>) => setLines(lines.map((line) => (line.key === key ? { ...line, ...change } : line)));
  return <fieldset className="allocation-editor">
    <legend className="form-label">Allocation lines</legend>
    {lines.map((line, index) => {
      const n = index + 1;
      return <div className="allocation-row" key={line.key}>
        <div><label className="form-label" htmlFor={`${idPrefix}-line-${line.key}-type`}>Line {n} type</label>
          <select className="form-select" id={`${idPrefix}-line-${line.key}-type`} value={line.type} onChange={(event) => update(line.key, { type: event.target.value as AllocationType, accountId: "", accountUnavailable: false })}>
            {lineTypes[kind].map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
          </select></div>
        <div><label className="form-label" htmlFor={`${idPrefix}-line-${line.key}-account`}>Line {n} account</label>
          <select className="form-select" id={`${idPrefix}-line-${line.key}-account`} value={line.accountId} onChange={(event) => update(line.key, { accountId: event.target.value, accountUnavailable: false })} required>
            <AccountOptions accounts={lineAccounts(kind, line.type, accounts, ownAccountId)} unavailable={line.accountUnavailable && !line.accountId} />
          </select></div>
        <div><label className="form-label" htmlFor={`${idPrefix}-line-${line.key}-amount`}>Line {n} amount</label>
          <input className="form-control money-input" id={`${idPrefix}-line-${line.key}-amount`} type="text" inputMode="decimal" value={line.amount}
            placeholder={lines.length === 1 ? "Same as total" : ""} onChange={(event) => update(line.key, { amount: event.target.value })} /></div>
        <div className="allocation-remove">{lines.length > 1 && <button type="button" className="btn btn-icon" aria-label={`Remove line ${n}`} onClick={() => setLines(lines.filter((item) => item.key !== line.key))}><X aria-hidden="true" size={16} /></button>}</div>
      </div>;
    })}
    <div className="allocation-footer">
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLines([...lines, newLine(lineTypes[kind][0].value)])}><Plus aria-hidden="true" size={16} /> Add line</button>
      <span aria-live="polite" className={`money ${balanced ? "money-positive" : "money-warning"}`}>Allocated {formatMoney(allocated)} of {formatMoney(total)}</span>
    </div>
  </fieldset>;
}

function toAllocations(lines: Line[], total: string): AllocationInput[] {
  return lines.map((line) => ({
    accountId: Number(line.accountId),
    allocationType: line.type,
    amount: lines.length === 1 && line.amount.trim() === "" ? total.trim() : line.amount.trim(),
  }));
}

const withNote = <T extends object>(body: T, note: string): T => (note.trim() ? { ...body, note: note.trim() } : body);
const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);

type FormProps<B> = { accounts: Account[]; editing?: MoneyTransaction; onSubmit: (body: B) => Promise<void>; onCancel?: () => void };

function linesFrom(transaction: MoneyTransaction | undefined, fallback: AllocationType): Line[] {
  if (!transaction) return [newLine(fallback)];
  return transaction.allocations.map((line) => newLine(line.allocationType, String(line.account.id), line.amount));
}

export function duplicateLinesFrom(transaction: MoneyTransaction, activeAccountIds: Set<number>): Line[] {
  return transaction.allocations.map((line) => {
    const active = activeAccountIds.has(line.account.id);
    return newLine(line.allocationType, active ? String(line.account.id) : "", line.amount, !active);
  });
}

// Success texts, shared with the Record screen so a saved duplicate (which remounts the
// screen) can show the same message as a normal save (F-17 AC-119-UI, UAT finding FUF-01).
export const successMessages = {
  payment: "Payment recorded successfully.",
  receive: "Money received successfully.",
  transfer: "Transfer recorded successfully.",
  repay: "Repayment recorded successfully.",
} as const;

function useFormState(savedMessage = "") {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(savedMessage);
  return { busy, setBusy, error, setError, message, setMessage };
}

function SubmitRow({ busy, label, editing, onCancel }: { busy: boolean; label: string; editing: boolean; onCancel?: () => void }) {
  return <div className="d-flex gap-2 justify-content-end mt-2">
    {editing && <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>}
    <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : label}</button>
  </div>;
}

export function PaymentForm({ accounts, editing, onSubmit, onCancel, initialLines, draft, savedMessage }: FormProps<PaymentBody> & { initialLines?: Line[]; draft?: TransactionFormDraft; savedMessage?: string }) {
  const id = useId();
  const state = useFormState(savedMessage);
  const [amount, setAmount] = useState(draft?.totalAmount ?? editing?.totalAmount ?? "");
  const [date, setDate] = useState(draft?.date ?? calendarDate(editing?.transactionDate));
  const [sourceAccountId, setSourceAccountId] = useState(draft?.sourceAccountId ?? (editing?.sourceAccount ? String(editing.sourceAccount.id) : ""));
  const [lines, setLines] = useState<Line[]>(() => initialLines ?? draft?.lines ?? linesFrom(editing, "EXPENSE"));
  const [note, setNote] = useState(draft?.note ?? editing?.note ?? "");
  const sources = accounts.filter((account) => account.type === "CASH" || account.type === "LOAN_TAKEN");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); state.setBusy(true); state.setError(""); state.setMessage("");
    try {
      await onSubmit(withNote({ totalAmount: amount.trim(), date, sourceAccountId: Number(sourceAccountId), allocations: toAllocations(lines, amount) }, note));
      if (!editing) { state.setMessage(successMessages.payment); setAmount(""); setDate(""); setNote(""); setLines([newLine("EXPENSE")]); }
    } catch (reason) { state.setError(errorText(reason, "Unable to record payment.")); }
    finally { state.setBusy(false); }
  }
  return <form className="pm-form" onSubmit={(event) => void submit(event)}>
    <Notice error={state.error} message={state.message} />
    <div className="form-grid">
      <div><label className="form-label" htmlFor={`${id}-amount`}>Payment total amount</label><input className="form-control money-input" id={`${id}-amount`} type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required /></div>
      <div><label className="form-label" htmlFor={`${id}-date`}>Payment date</label><input className="form-control" id={`${id}-date`} type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></div>
      <div><label className="form-label" htmlFor={`${id}-source`}>Source account</label><select className="form-select" id={`${id}-source`} value={sourceAccountId} onChange={(event) => setSourceAccountId(event.target.value)} required><AccountOptions accounts={sources} unavailable={draft?.sourceUnavailable && !sourceAccountId} /></select></div>
    </div>
    <AllocationEditor kind="payment" lines={lines} setLines={setLines} accounts={accounts} ownAccountId={sourceAccountId} total={amount} idPrefix={id} />
    <div><label className="form-label" htmlFor={`${id}-note`}>Note (optional)</label><input className="form-control" id={`${id}-note`} type="text" maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} /></div>
    <SubmitRow busy={state.busy} label="Record payment" editing={Boolean(editing)} onCancel={onCancel} />
  </form>;
}

export function ReceiveForm({ accounts, editing, onSubmit, onCancel, initialLines, draft, savedMessage }: FormProps<ReceiveBody> & { initialLines?: Line[]; draft?: TransactionFormDraft; savedMessage?: string }) {
  const id = useId();
  const state = useFormState(savedMessage);
  const [amount, setAmount] = useState(draft?.totalAmount ?? editing?.totalAmount ?? "");
  const [date, setDate] = useState(draft?.date ?? calendarDate(editing?.transactionDate));
  const [receivingAccountId, setReceivingAccountId] = useState(draft?.receivingAccountId ?? (editing?.receivingAccount ? String(editing.receivingAccount.id) : ""));
  const [lines, setLines] = useState<Line[]>(() => initialLines ?? draft?.lines ?? linesFrom(editing, "INCOME"));
  const [note, setNote] = useState(draft?.note ?? editing?.note ?? "");
  const receivers = accounts.filter((account) => account.type === "CASH");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); state.setBusy(true); state.setError(""); state.setMessage("");
    try {
      await onSubmit(withNote({ totalAmount: amount.trim(), date, receivingAccountId: Number(receivingAccountId), allocations: toAllocations(lines, amount) }, note));
      if (!editing) { state.setMessage(successMessages.receive); setAmount(""); setDate(""); setNote(""); setLines([newLine("INCOME")]); }
    } catch (reason) { state.setError(errorText(reason, "Unable to record received money.")); }
    finally { state.setBusy(false); }
  }
  return <form className="pm-form" onSubmit={(event) => void submit(event)}>
    <Notice error={state.error} message={state.message} />
    <div className="form-grid">
      <div><label className="form-label" htmlFor={`${id}-amount`}>Amount</label><input className="form-control money-input" id={`${id}-amount`} type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required /></div>
      <div><label className="form-label" htmlFor={`${id}-date`}>Date</label><input className="form-control" id={`${id}-date`} type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></div>
      <div><label className="form-label" htmlFor={`${id}-receiving`}>Receiving account</label><select className="form-select" id={`${id}-receiving`} value={receivingAccountId} onChange={(event) => setReceivingAccountId(event.target.value)} required><AccountOptions accounts={receivers} unavailable={draft?.receivingUnavailable && !receivingAccountId} /></select></div>
    </div>
    <AllocationEditor kind="receive" lines={lines} setLines={setLines} accounts={accounts} ownAccountId={receivingAccountId} total={amount} idPrefix={id} />
    <div><label className="form-label" htmlFor={`${id}-note`}>Note (optional)</label><input className="form-control" id={`${id}-note`} type="text" maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} /></div>
    <SubmitRow busy={state.busy} label="Record received money" editing={Boolean(editing)} onCancel={onCancel} />
  </form>;
}

export function TransferForm({ accounts, onSubmit, draft, savedMessage }: { accounts: Account[]; onSubmit: (body: TransferBody) => Promise<void>; draft?: TransactionFormDraft; savedMessage?: string }) {
  const id = useId();
  const state = useFormState(savedMessage);
  const [amount, setAmount] = useState(draft?.totalAmount ?? ""); const [date, setDate] = useState(draft?.date ?? ""); const [note, setNote] = useState(draft?.note ?? "");
  const [sourceAccountId, setSourceAccountId] = useState(draft?.sourceAccountId ?? ""); const [receivingAccountId, setReceivingAccountId] = useState(draft?.receivingAccountId ?? "");
  const cash = accounts.filter((account) => account.type === "CASH");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); state.setBusy(true); state.setError(""); state.setMessage("");
    try {
      await onSubmit(withNote({ totalAmount: amount.trim(), date, sourceAccountId: Number(sourceAccountId), receivingAccountId: Number(receivingAccountId) }, note));
      state.setMessage(successMessages.transfer); setAmount(""); setDate(""); setNote(""); setSourceAccountId(""); setReceivingAccountId("");
    } catch (reason) { state.setError(errorText(reason, "Unable to record transfer.")); }
    finally { state.setBusy(false); }
  }
  return <form className="pm-form" onSubmit={(event) => void submit(event)}>
    <Notice error={state.error} message={state.message} />
    <div className="form-grid">
      <div><label className="form-label" htmlFor={`${id}-from`}>From account</label><select className="form-select" id={`${id}-from`} value={sourceAccountId} onChange={(event) => { setSourceAccountId(event.target.value); if (event.target.value === receivingAccountId) setReceivingAccountId(""); }} required><AccountOptions accounts={cash} unavailable={draft?.sourceUnavailable && !sourceAccountId} /></select></div>
      <div><label className="form-label" htmlFor={`${id}-to`}>To account</label><select className="form-select" id={`${id}-to`} value={receivingAccountId} onChange={(event) => setReceivingAccountId(event.target.value)} required><AccountOptions accounts={cash.filter((account) => String(account.id) !== sourceAccountId)} unavailable={draft?.receivingUnavailable && !receivingAccountId} /></select></div>
      <div><label className="form-label" htmlFor={`${id}-amount`}>Transfer amount</label><input className="form-control money-input" id={`${id}-amount`} type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required /></div>
      <div><label className="form-label" htmlFor={`${id}-date`}>Transfer date</label><input className="form-control" id={`${id}-date`} type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></div>
    </div>
    <div><label className="form-label" htmlFor={`${id}-note`}>Note (optional)</label><input className="form-control" id={`${id}-note`} type="text" maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} /></div>
    <SubmitRow busy={state.busy} label="Record transfer" editing={false} />
  </form>;
}

export function RepayForm({ accounts, onSubmit, initialDestinationId = "", draft, savedMessage }: { accounts: Account[]; onSubmit: (body: RepaymentBody) => Promise<void>; initialDestinationId?: string; draft?: TransactionFormDraft; savedMessage?: string }) {
  const id = useId();
  const state = useFormState(savedMessage);
  const [amount, setAmount] = useState(draft?.totalAmount ?? ""); const [date, setDate] = useState(draft?.date ?? ""); const [note, setNote] = useState(draft?.note ?? "");
  const [sourceAccountId, setSourceAccountId] = useState(draft?.sourceAccountId ?? ""); const [receivingAccountId, setReceivingAccountId] = useState(draft?.receivingAccountId ?? initialDestinationId);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); state.setBusy(true); state.setError(""); state.setMessage("");
    try {
      await onSubmit(withNote({ totalAmount: amount.trim(), date, sourceAccountId: Number(sourceAccountId), receivingAccountId: Number(receivingAccountId) }, note));
      state.setMessage(successMessages.repay); setAmount(""); setDate(""); setNote("");
    } catch (reason) { state.setError(errorText(reason, "Unable to record repayment.")); }
    finally { state.setBusy(false); }
  }
  return <form className="pm-form" onSubmit={(event) => void submit(event)}>
    <Notice error={state.error} message={state.message} />
    <div className="form-grid">
      <div><label className="form-label" htmlFor={`${id}-amount`}>Repayment amount</label><input className="form-control money-input" id={`${id}-amount`} type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required /></div>
      <div><label className="form-label" htmlFor={`${id}-date`}>Repayment date</label><input className="form-control" id={`${id}-date`} type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></div>
      <div><label className="form-label" htmlFor={`${id}-source`}>Source cash account</label><select className="form-select" id={`${id}-source`} value={sourceAccountId} onChange={(event) => setSourceAccountId(event.target.value)} required><AccountOptions accounts={accounts.filter((account) => account.type === "CASH")} unavailable={draft?.sourceUnavailable && !sourceAccountId} /></select></div>
      <div><label className="form-label" htmlFor={`${id}-destination`}>Loan-taken destination</label><select className="form-select" id={`${id}-destination`} value={receivingAccountId} onChange={(event) => setReceivingAccountId(event.target.value)} required><AccountOptions accounts={accounts.filter((account) => account.type === "LOAN_TAKEN")} unavailable={draft?.receivingUnavailable && !receivingAccountId} /></select></div>
    </div>
    <div><label className="form-label" htmlFor={`${id}-note`}>Note (optional)</label><input className="form-control" id={`${id}-note`} type="text" maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} /></div>
    <SubmitRow busy={state.busy} label="Record repayment" editing={false} />
  </form>;
}

export function repaymentLine(loanGivenAccountId: number): Line[] {
  return [newLine("REPAYMENT", String(loanGivenAccountId))];
}
