import { useId, useState, type FormEvent } from "react";
import { Archive, Pencil, RotateCcw, Trash2 } from "lucide-react";
import type { Account, AccountBalances, AccountSubtype, AccountType } from "../api.js";
import { calendarDate } from "../format.js";
import { Card, ConfirmDialog, Money, Notice, accountTypeLabel, subtypeLabel } from "../components/ui.js";
import { balanceOf } from "./Overview.js";

// F-08 type and subtype pairs (docs/sprints/sprint-2/F-08-account-management.md).
const subtypesFor: Record<AccountType, AccountSubtype[]> = {
  CASH: ["BANK", "WALLET"], LOAN_TAKEN: ["CREDIT_CARD", "OTHER"], LOAN_GIVEN: ["OTHER"], INCOME: ["OTHER"], EXPENSE: ["OTHER"],
};
const typeOrder: AccountType[] = ["CASH", "LOAN_GIVEN", "LOAN_TAKEN", "INCOME", "EXPENSE"];
const isBalanceAccount = (account: Account) => account.type === "CASH" || account.type === "LOAN_GIVEN" || account.type === "LOAN_TAKEN";

export type AccountActions = {
  create: (name: string, type: AccountType, subtype: AccountSubtype) => Promise<void>;
  rename: (accountId: number, name: string) => Promise<void>;
  archive: (accountId: number) => Promise<void>;
  restore: (accountId: number) => Promise<void>;
  remove: (accountId: number) => Promise<void>;
  saveOpeningBalance: (accountId: number, amount: string, date: string) => Promise<void>;
  setShowArchived: (show: boolean) => Promise<void>;
};

export function Accounts({ accounts, balances, showArchived, actions }: { accounts: Account[]; balances: AccountBalances; showArchived: boolean; actions: AccountActions }) {
  const listId = useId(); const addId = useId(); const openingId = useId();
  const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const [renaming, setRenaming] = useState<Account | null>(null); const [newName, setNewName] = useState("");
  const [deleting, setDeleting] = useState<Account | null>(null); const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); setMessage(success); return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update the account."); return false; }
    finally { setBusy(false); }
  }

  const sorted = [...accounts].sort((left, right) => typeOrder.indexOf(left.type) - typeOrder.indexOf(right.type));
  return <section aria-labelledby="accounts-heading">
    <div className="page-header"><div><p className="eyebrow">ACCOUNTS</p><h1 id="accounts-heading">Accounts</h1><p className="text-secondary mb-0">Your cash accounts, loans and categories.</p></div></div>
    <Notice error={error} message={message} />
    <div className="d-flex flex-column gap-4">
      <Card title="Your accounts" titleId={listId} actions={<div className="form-check form-switch mb-0">
        <input className="form-check-input" type="checkbox" role="switch" id={`${listId}-archived`} checked={showArchived} onChange={(event) => void actions.setShowArchived(event.target.checked)} />
        <label className="form-check-label" htmlFor={`${listId}-archived`}>Show archived</label>
      </div>}>
        <div className="table-responsive"><table className="table pm-table align-middle mb-0">
          <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Subtype</th><th scope="col" className="text-end">Opening balance</th><th scope="col" className="text-end">Current balance</th><th scope="col">As of date</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>{sorted.map((account) => <tr key={account.id} className={account.archivedAt ? "row-archived" : undefined}>
            <td>{renaming?.id === account.id
              ? <form className="d-flex gap-2" onSubmit={(event: FormEvent) => { event.preventDefault(); void run(() => actions.rename(account.id, newName), "Account renamed.").then((ok) => { if (ok) setRenaming(null); }); }}>
                <label className="visually-hidden" htmlFor={`rename-${account.id}`}>New name for {account.name}</label>
                <input className="form-control form-control-sm" id={`rename-${account.id}`} value={newName} maxLength={60} onChange={(event) => setNewName(event.target.value)} required />
                <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>Save name</button>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setRenaming(null)}>Cancel</button>
              </form>
              : account.name}</td>
            <td>{accountTypeLabel[account.type]}</td>
            <td>{subtypeLabel[account.subtype]}</td>
            <td className="text-end"><Money value={account.openingBalance} /></td>
            <td className="text-end">{isBalanceAccount(account) ? <Money value={balanceOf(balances, account.id)} /> : <span className="text-secondary">—</span>}</td>
            <td>{account.openingBalanceDate ? <span className="money">{calendarDate(account.openingBalanceDate)}</span> : <span className="text-secondary">Not recorded</span>}</td>
            <td>{account.archivedAt ? <span className="badge-pill badge-warning">Archived</span> : <span className="badge-pill">Active</span>}</td>
            <td className="text-end text-nowrap">
              <button type="button" className="btn btn-icon" aria-label={`Rename ${account.name}`} onClick={() => { setRenaming(account); setNewName(account.name); }}><Pencil aria-hidden="true" size={16} /></button>
              {account.archivedAt
                ? <button type="button" className="btn btn-icon" aria-label={`Restore ${account.name}`} disabled={busy} onClick={() => void run(() => actions.restore(account.id), "Account restored.")}><RotateCcw aria-hidden="true" size={16} /></button>
                : <button type="button" className="btn btn-icon" aria-label={`Archive ${account.name}`} disabled={busy} onClick={() => void run(() => actions.archive(account.id), "Account archived.")}><Archive aria-hidden="true" size={16} /></button>}
              <button type="button" className="btn btn-icon btn-icon-danger" aria-label={`Delete ${account.name}`} onClick={() => setDeleting(account)}><Trash2 aria-hidden="true" size={16} /></button>
            </td>
          </tr>)}</tbody>
        </table></div>
      </Card>
      <div className="two-column">
        <Card title="Add an account" titleId={addId}><NewAccountForm busy={busy} onCreate={(name, type, subtype) => run(() => actions.create(name, type, subtype), "Account added.")} /></Card>
        <Card title="Opening balance" titleId={openingId}><OpeningBalanceForm accounts={accounts.filter((account) => isBalanceAccount(account) && !account.archivedAt)} onSave={actions.saveOpeningBalance} /></Card>
      </div>
    </div>
    {deleting && <ConfirmDialog title="Delete account?" text={`Delete ${deleting.name}? This cannot be undone. Accounts with transactions can only be archived.`} confirmLabel="Delete account" busy={busy}
      onCancel={() => setDeleting(null)}
      onConfirm={() => { const target = deleting; setDeleting(null); void run(() => actions.remove(target.id), "Account deleted."); }} />}
  </section>;
}

function NewAccountForm({ busy, onCreate }: { busy: boolean; onCreate: (name: string, type: AccountType, subtype: AccountSubtype) => Promise<boolean> }) {
  const id = useId();
  const [name, setName] = useState(""); const [type, setType] = useState<AccountType>("CASH"); const [subtype, setSubtype] = useState<AccountSubtype>("BANK");
  return <form className="pm-form" onSubmit={(event) => { event.preventDefault(); void onCreate(name.trim(), type, subtype).then((ok) => { if (ok) setName(""); }); }}>
    <div><label className="form-label" htmlFor={`${id}-name`}>Account name</label><input className="form-control" id={`${id}-name`} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} required /></div>
    <div className="form-grid">
      <div><label className="form-label" htmlFor={`${id}-type`}>Account type</label><select className="form-select" id={`${id}-type`} value={type} onChange={(event) => { const next = event.target.value as AccountType; setType(next); setSubtype(subtypesFor[next][0]); }}>
        {typeOrder.map((value) => <option value={value} key={value}>{accountTypeLabel[value]}</option>)}</select></div>
      <div><label className="form-label" htmlFor={`${id}-subtype`}>Account subtype</label><select className="form-select" id={`${id}-subtype`} value={subtype} onChange={(event) => setSubtype(event.target.value as AccountSubtype)}>
        {subtypesFor[type].map((value) => <option value={value} key={value}>{subtypeLabel[value]}</option>)}</select></div>
    </div>
    <div className="d-flex justify-content-end"><button className="btn btn-primary" type="submit" disabled={busy}>Add account</button></div>
  </form>;
}

function OpeningBalanceForm({ accounts, onSave }: { accounts: Account[]; onSave: (accountId: number, amount: string, date: string) => Promise<void> }) {
  const id = useId();
  const [accountId, setAccountId] = useState(accounts[0] ? String(accounts[0].id) : "");
  const selected = accounts.find((account) => String(account.id) === accountId) ?? accounts[0];
  const initialAmount = (account?: Account) => (account?.openingBalanceDate ? String(Math.abs(Number(account.openingBalance))) : "");
  const [amount, setAmount] = useState(initialAmount(selected)); const [date, setDate] = useState(calendarDate(selected?.openingBalanceDate));
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [message, setMessage] = useState("");
  if (!selected) return <p className="text-secondary mb-0">Add a cash or loan account to record its opening balance.</p>;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try { await onSave(selected.id, amount.trim(), date); setMessage("Opening balance saved."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save the opening balance."); }
    finally { setBusy(false); }
  }
  return <form className="pm-form" onSubmit={(event) => void submit(event)}>
    <Notice error={error} message={message} />
    {accounts.length > 1 && <div><label className="form-label" htmlFor={`${id}-account`}>Opening balance account</label>
      <select className="form-select" id={`${id}-account`} value={String(selected.id)} onChange={(event) => { const next = accounts.find((account) => String(account.id) === event.target.value); setAccountId(event.target.value); setAmount(initialAmount(next)); setDate(calendarDate(next?.openingBalanceDate)); }}>
        {accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}</select></div>}
    <div className="form-grid">
      <div><label className="form-label" htmlFor={`${id}-amount`}>Opening balance amount</label><input className="form-control money-input" id={`${id}-amount`} type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required aria-describedby={`${id}-hint`} /></div>
      <div><label className="form-label" htmlFor={`${id}-date`}>Opening balance date</label><input className="form-control" id={`${id}-date`} type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></div>
    </div>
    <small className="text-secondary" id={`${id}-hint`}>{selected.type === "LOAN_TAKEN" ? "Enter the amount you owed at the start." : selected.type === "LOAN_GIVEN" ? "Enter the amount owed to you at the start." : `Money held in ${selected.name} at the start.`}</small>
    <div className="d-flex justify-content-end"><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save balance"}</button></div>
  </form>;
}
