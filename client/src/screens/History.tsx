import { useCallback, useEffect, useId, useState, type FormEvent, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, Copy, Eye, Pencil, SearchX, Star, Trash2 } from "lucide-react";
import type { Account, MoneyTransaction, PaymentBody, ReceiveBody, SearchFilters, SearchPage } from "../api.js";
import { calendarDate, formatMoney } from "../format.js";
import { PaymentForm, ReceiveForm, usableAccounts } from "../components/forms.js";
import { ConfirmDialog, Dialog, EmptyState, Money, Notice, lineTypeLabel } from "../components/ui.js";

export type HistoryActions = {
  search: (filters: SearchFilters, page: number) => Promise<SearchPage>;
  update: (transactionId: number, body: PaymentBody | ReceiveBody) => Promise<void>;
  remove: (transactionId: number) => Promise<void>;
  // F-16 favourites: no balance changes, so no workspace refresh is needed.
  favorites: (page: number) => Promise<SearchPage>;
  setFavorite: (transactionId: number, favorite: boolean) => Promise<void>;
};
type HistoryTab = "All" | "Favorites";
const historyTabs: HistoryTab[] = ["All", "Favorites"];

const emptyFilters: SearchFilters = { from: "", to: "", accountId: "", formType: "", allocationType: "", minAmount: "", maxAmount: "", q: "" };
const describe = (transaction: MoneyTransaction) => `${calendarDate(transaction.transactionDate)} ${formatMoney(transaction.totalAmount)}`;
const hasFilters = (filters: SearchFilters) => Object.values(filters).some((value) => (value ?? "").trim() !== "");

// Money flow: a payment goes from its source to its lines; a receipt goes from its lines into the receiving account.
function accountsOf(transaction: MoneyTransaction) {
  const lines = transaction.allocations.map((line) => line.account.name);
  const names = transaction.formType === "RECEIVE_MONEY"
    ? [...lines, transaction.receivingAccount?.name]
    : [transaction.sourceAccount?.name, ...lines];
  return [...new Set(names.filter(Boolean))].join(" → ");
}

export function History({ accounts, actions, onRecord, onDuplicate }: { accounts: Account[]; actions: HistoryActions; onRecord: () => void; onDuplicate: (transactionId: number) => Promise<void> }) {
  const id = useId();
  const [draft, setDraft] = useState<SearchFilters>(emptyFilters);
  const [applied, setApplied] = useState<SearchFilters>(emptyFilters);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<SearchPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<MoneyTransaction | null>(null);
  const [deleting, setDeleting] = useState<MoneyTransaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<HistoryTab>("All");
  const [starring, setStarring] = useState<number | null>(null);
  const [details, setDetails] = useState<MoneyTransaction | null>(null);
  const [duplicating, setDuplicating] = useState<number | null>(null);

  const load = useCallback(async (filters: SearchFilters, pageNumber: number, view: HistoryTab = "All") => {
    setLoading(true); setError("");
    try { setResult(view === "Favorites" ? await actions.favorites(pageNumber) : await actions.search(filters, pageNumber)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to search transactions."); }
    finally { setLoading(false); }
  }, [actions]);

  useEffect(() => { void load(applied, page, tab); }, [load, applied, page, tab]);

  function switchTab(next: HistoryTab) { if (next === tab) return; setMessage(""); setResult(null); setTab(next); setPage(1); }
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const next = historyTabs[(historyTabs.indexOf(tab) + 1) % historyTabs.length];
    switchTab(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  async function toggleFavorite(transaction: MoneyTransaction) {
    const favorite = !transaction.isFavorite;
    setStarring(transaction.id); setError(""); setMessage("");
    try {
      await actions.setFavorite(transaction.id, favorite);
      if (tab === "Favorites") await load(applied, page, tab);
      else setResult((current) => current && { ...current, items: current.items.map((item) => item.id === transaction.id ? { ...item, isFavorite: favorite } : item) });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update favorites."); }
    finally { setStarring(null); }
  }

  async function duplicate(transaction: MoneyTransaction) {
    setDuplicating(transaction.id); setError(""); setMessage(""); setDetails(null);
    try { await onDuplicate(transaction.id); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load the transaction to duplicate."); }
    finally { setDuplicating(null); }
  }

  function apply(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setMessage(""); setApplied({ ...draft }); setPage(1); }
  function clear() { setDraft(emptyFilters); setApplied(emptyFilters); setPage(1); setMessage(""); }
  const set = (name: keyof SearchFilters) => (event: { target: { value: string } }) => setDraft((current) => ({ ...current, [name]: event.target.value }));

  async function saveEdit(transaction: MoneyTransaction, body: PaymentBody | ReceiveBody) {
    await actions.update(transaction.id, body);
    setEditing(null); setMessage("Transaction updated.");
    await load(applied, page, tab);
  }
  async function confirmDelete(transaction: MoneyTransaction) {
    setBusy(true); setError(""); setMessage("");
    try { await actions.remove(transaction.id); setMessage("Transaction deleted."); await load(applied, page, tab); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to delete the transaction."); }
    finally { setBusy(false); setDeleting(null); }
  }

  const total = result?.total ?? 0;
  const pageSize = result?.pageSize ?? 20;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  // Edited transactions may keep archived accounts they already use (F-13), so offer those too.
  const editAccounts = (transaction: MoneyTransaction) => {
    const keep = new Set([transaction.sourceAccount?.id, transaction.receivingAccount?.id, ...transaction.allocations.map((line) => line.account.id)].filter((value): value is number => value !== undefined));
    const known = new Set(accounts.map((account) => account.id));
    const missing = [transaction.sourceAccount, transaction.receivingAccount, ...transaction.allocations.map((line) => line.account)]
      .filter((ref): ref is NonNullable<typeof ref> => Boolean(ref) && !known.has(ref!.id))
      .map((ref) => ({ ...ref, openingBalance: "0", openingBalanceDate: null, archivedAt: "archived", createdAt: "" } as Account));
    return usableAccounts([...accounts, ...missing.filter((ref, index, all) => all.findIndex((item) => item.id === ref.id) === index)], keep);
  };

  return <section aria-labelledby="history-heading">
    <div className="page-header"><div><p className="eyebrow">HISTORY</p><h1 id="history-heading">History</h1><p className="text-secondary mb-0">Search, correct or delete your transactions.</p></div></div>
    <div className="segmented mb-3" role="tablist" aria-label="History view">
      {historyTabs.map((name) => <button key={name} type="button" role="tab" id={`${id}-tab-${name}`} aria-selected={tab === name} aria-controls={`${id}-panel`}
        tabIndex={tab === name ? 0 : -1} className={tab === name ? "active" : undefined} onClick={() => switchTab(name)} onKeyDown={onTabKey}>{name}</button>)}
    </div>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
    {tab === "All" && <form className="pm-card filter-bar" aria-label="Search filters" onSubmit={apply}>
      <div><label className="form-label" htmlFor={`${id}-from`}>From</label><input className="form-control" id={`${id}-from`} type="date" value={draft.from} onChange={set("from")} /></div>
      <div><label className="form-label" htmlFor={`${id}-to`}>To</label><input className="form-control" id={`${id}-to`} type="date" value={draft.to} onChange={set("to")} /></div>
      <div><label className="form-label" htmlFor={`${id}-account`}>Account</label><select className="form-select" id={`${id}-account`} value={draft.accountId} onChange={set("accountId")}>
        <option value="">Any account</option>{accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}</select></div>
      <div><label className="form-label" htmlFor={`${id}-form`}>Form type</label><select className="form-select" id={`${id}-form`} value={draft.formType} onChange={set("formType")}>
        <option value="">Any form</option><option value="PAYMENT_OR_CHARGE">Payment or charge</option><option value="RECEIVE_MONEY">Receive money</option></select></div>
      <div><label className="form-label" htmlFor={`${id}-line`}>Line type</label><select className="form-select" id={`${id}-line`} value={draft.allocationType} onChange={set("allocationType")}>
        <option value="">Any line</option>{Object.entries(lineTypeLabel).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></div>
      <div><label className="form-label" htmlFor={`${id}-min`}>Min amount</label><input className="form-control money-input" id={`${id}-min`} type="text" inputMode="decimal" value={draft.minAmount} onChange={set("minAmount")} /></div>
      <div><label className="form-label" htmlFor={`${id}-max`}>Max amount</label><input className="form-control money-input" id={`${id}-max`} type="text" inputMode="decimal" value={draft.maxAmount} onChange={set("maxAmount")} /></div>
      <div><label className="form-label" htmlFor={`${id}-q`}>Note contains</label><input className="form-control" id={`${id}-q`} type="text" maxLength={100} value={draft.q} onChange={set("q")} /></div>
      <div className="filter-actions"><button className="btn btn-primary" type="submit">Apply filters</button><button className="btn btn-ghost" type="button" onClick={clear}>Clear</button></div>
    </form>}
    <Notice error={error} message={message} />
    <div className="pm-card">
      <div className="pm-card-header"><p className="mb-0 text-secondary" aria-live="polite">{loading && !result ? "Loading…" : `${total} ${total === 1 ? "transaction" : "transactions"}`}</p></div>
      {loading && !result ? <div className="skeleton-block" aria-hidden="true" />
        : total === 0 ? (tab === "Favorites"
          ? <EmptyState icon={Star} text="No favorites yet. Select the star on a transaction to add it." />
          : hasFilters(applied)
          ? <EmptyState icon={SearchX} text="No transactions match these filters." action={<button type="button" className="btn btn-ghost btn-sm" onClick={clear}>Clear filters</button>} />
          : <EmptyState icon={SearchX} text="No transactions yet." action={<button type="button" className="btn btn-ghost btn-sm" onClick={onRecord}>Record a transaction</button>} />)
          : <>
            <div className="table-responsive"><table className="table pm-table align-middle mb-0">
              <thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Accounts</th><th scope="col">Note</th><th scope="col" className="text-end">Amount</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>{result!.items.map((transaction) => <tr key={transaction.id}>
                <td className="money text-nowrap">{calendarDate(transaction.transactionDate)}</td>
                <td>{transaction.formType === "RECEIVE_MONEY" ? "Received money" : "Payment/charge"}<div className="small text-secondary">{[...new Set(transaction.allocations.map((line) => lineTypeLabel[line.allocationType]))].join(", ")}</div></td>
                <td>{accountsOf(transaction)}</td>
                <td className="text-secondary">{transaction.note ?? ""}</td>
                <td className="text-end"><Money value={transaction.totalAmount} tone={transaction.formType === "RECEIVE_MONEY" ? "positive" : "plain"} /></td>
                <td className="text-end text-nowrap">
                  <button type="button" className="btn btn-icon" aria-label={`Details for ${describe(transaction)}`} onClick={() => setDetails(transaction)}><Eye aria-hidden="true" size={16} /></button>
                  <button type="button" className="btn btn-icon" aria-label={`Duplicate ${describe(transaction)}`} disabled={duplicating === transaction.id} onClick={() => void duplicate(transaction)}><Copy aria-hidden="true" size={16} /></button>
                  <button type="button" className={`btn btn-icon btn-star${transaction.isFavorite ? " is-favorite" : ""}`} aria-pressed={Boolean(transaction.isFavorite)} disabled={starring === transaction.id}
                    aria-label={transaction.isFavorite ? `Remove ${describe(transaction)} from favorites` : `Add ${describe(transaction)} to favorites`} onClick={() => void toggleFavorite(transaction)}>
                    <Star aria-hidden="true" size={16} fill={transaction.isFavorite ? "currentColor" : "none"} />
                  </button>
                  <button type="button" className="btn btn-icon" aria-label={`Edit transaction ${transaction.id}`} onClick={() => setEditing(transaction)}><Pencil aria-hidden="true" size={16} /></button>
                  <button type="button" className="btn btn-icon btn-icon-danger" aria-label={`Delete transaction ${transaction.id}`} onClick={() => setDeleting(transaction)}><Trash2 aria-hidden="true" size={16} /></button>
                </td>
              </tr>)}</tbody>
            </table></div>
            <div className="pager">
              <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft aria-hidden="true" size={16} /> Previous page</button>
              <span className="text-secondary small">Page {page} of {lastPage}</span>
              <button type="button" className="btn btn-ghost btn-sm" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next page <ChevronRight aria-hidden="true" size={16} /></button>
            </div>
          </>}
    </div>
    </div>
    {editing && <Dialog title="Edit transaction" onClose={() => setEditing(null)} wide>
      {editing.formType === "PAYMENT_OR_CHARGE"
        ? <PaymentForm accounts={editAccounts(editing)} editing={editing} onSubmit={(body) => saveEdit(editing, body)} onCancel={() => setEditing(null)} />
        : <ReceiveForm accounts={editAccounts(editing)} editing={editing} onSubmit={(body) => saveEdit(editing, body)} onCancel={() => setEditing(null)} />}
    </Dialog>}
    {details && <Dialog title="Transaction details" onClose={() => setDetails(null)}>
      <dl className="mb-3">
        <dt>Date</dt><dd>{calendarDate(details.transactionDate)}</dd>
        <dt>Type</dt><dd>{details.formType === "RECEIVE_MONEY" ? "Received money" : "Payment or charge"}</dd>
        <dt>Amount</dt><dd><Money value={details.totalAmount} /></dd>
        <dt>Accounts</dt><dd>{accountsOf(details) || "—"}</dd>
        <dt>Allocations</dt><dd><ul className="mb-0">{details.allocations.map((line) => <li key={line.id}>{lineTypeLabel[line.allocationType]} · {line.account.name} · <Money value={line.amount} /></li>)}</ul></dd>
        <dt>Note</dt><dd>{details.note || "—"}</dd>
      </dl>
      <div className="d-flex justify-content-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => setDetails(null)}>Close</button>
        <button type="button" className="btn btn-primary" disabled={duplicating === details.id} onClick={() => void duplicate(details)}>Duplicate {describe(details)}</button>
      </div>
    </Dialog>}
    {deleting && <ConfirmDialog title="Delete transaction?" text="Delete this transaction? Balances will be recalculated." confirmLabel="Delete transaction" busy={busy}
      onCancel={() => setDeleting(null)} onConfirm={() => void confirmDelete(deleting)} />}
  </section>;
}
