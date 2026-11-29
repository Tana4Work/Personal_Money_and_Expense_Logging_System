import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { PieChart } from "lucide-react";
import type { CategorySummary, CategoryTotal } from "../api.js";
import { toNumber } from "../format.js";
import { Card, EmptyState, Money, Notice } from "../components/ui.js";

// F-15 category spending summaries (docs/sprints/sprint-3/F-15-category-summaries.md, UI-specs.md "Reports").
// Data loads only when this screen opens (D-13); the default range is the current month on this device (D-14).

const pad = (value: number) => String(value).padStart(2, "0");
export function currentMonthRange(today = new Date()) {
  const month = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${pad(lastDay)}` };
}

export function shareOf(total: string, of: string) {
  const whole = toNumber(of);
  const part = toNumber(total);
  return whole > 0 && part !== 0 ? `${((part / whole) * 100).toFixed(1)}%` : "—";
}

export function Reports({ loadCategories }: { loadCategories: (from: string, to: string) => Promise<CategorySummary> }) {
  const formId = useId(); const spendingId = useId(); const incomeId = useId();
  const [range, setRange] = useState(currentMonthRange);
  const [summary, setSummary] = useState<CategorySummary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (from: string, to: string) => {
    setLoading(true); setError("");
    try { setSummary(await loadCategories(from, to)); }
    catch (reason) { setSummary(null); setError(reason instanceof Error ? reason.message : "Unable to load the category summary."); }
    finally { setLoading(false); }
  }, [loadCategories]);

  // First load only: later loads happen when the user selects Apply.
  useEffect(() => { void load(range.from, range.to); }, [load]);

  function apply(event: FormEvent) { event.preventDefault(); void load(range.from, range.to); }

  const expenses = summary?.categories.filter((category) => category.type === "EXPENSE") ?? [];
  const income = summary?.categories.filter((category) => category.type === "INCOME") ?? [];
  const isEmpty = summary !== null && toNumber(summary.income) === 0 && toNumber(summary.expenses) === 0;

  return <section aria-labelledby="reports-heading">
    <div className="page-header"><div><p className="eyebrow">REPORTS</p><h1 id="reports-heading">Reports</h1><p className="text-secondary mb-0">Where your money came from and went.</p></div></div>
    <form className="filter-bar" aria-label="Report period" onSubmit={apply}>
      <div><label className="form-label" htmlFor={`${formId}-from`}>From</label>
        <input className="form-control" type="date" id={`${formId}-from`} value={range.from} required onChange={(event) => setRange({ ...range, from: event.target.value })} /></div>
      <div><label className="form-label" htmlFor={`${formId}-to`}>To</label>
        <input className="form-control" type="date" id={`${formId}-to`} value={range.to} required onChange={(event) => setRange({ ...range, to: event.target.value })} /></div>
      <div className="filter-actions"><button className="btn btn-primary" type="submit" disabled={loading}>Apply</button></div>
    </form>
    <Notice error={error} />
    {loading && !summary && !error && <p className="text-secondary" role="status">Loading…</p>}
    {isEmpty && <Card><EmptyState icon={PieChart} text="No income or spending in this period." /></Card>}
    {summary && !isEmpty && <div className="two-column two-column-even">
      <Card title="Spending by category" titleId={spendingId}>
        <CategoryTable rows={expenses} total={summary.expenses} totalLabel="Total spending" withShare />
      </Card>
      <Card title="Income by category" titleId={incomeId}>
        <CategoryTable rows={income} total={summary.income} totalLabel="Total income" />
      </Card>
    </div>}
  </section>;
}

function CategoryTable({ rows, total, totalLabel, withShare = false }: { rows: CategoryTotal[]; total: string; totalLabel: string; withShare?: boolean }) {
  return <div className="table-responsive"><table className="table pm-table align-middle mb-0">
    <thead><tr><th scope="col">Category</th><th scope="col" className="text-end">Amount</th>{withShare && <th scope="col" className="text-end">Share</th>}</tr></thead>
    <tbody>
      {rows.map((row) => <tr key={row.accountId} className={row.archived ? "row-archived" : undefined}>
        <th scope="row" className="fw-normal">{row.name}{row.archived && <span className="badge-pill badge-warning ms-2">Archived</span>}</th>
        <td className="text-end"><Money value={row.total} /></td>
        {withShare && <td className="text-end money">{shareOf(row.total, total)}</td>}
      </tr>)}
    </tbody>
    <tfoot><tr>
      <th scope="row">{totalLabel}</th>
      <td className="text-end"><strong><Money value={total} /></strong></td>
      {withShare && <td />}
    </tr></tfoot>
  </table></div>;
}
