import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { PieChart } from "lucide-react";
import type { CategorySummary, CategoryTotal, MonthlyReport } from "../api.js";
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

export function lastSixMonthRange(today = new Date()) {
  const first = new Date(today.getFullYear(), today.getMonth() - 5, 1);
  return { from: `${first.getFullYear()}-${pad(first.getMonth() + 1)}`, to: `${today.getFullYear()}-${pad(today.getMonth() + 1)}` };
}

export function shareOf(total: string, of: string) {
  const whole = toNumber(of);
  const part = toNumber(total);
  return whole > 0 && part !== 0 ? `${((part / whole) * 100).toFixed(1)}%` : "—";
}

export function Reports({ loadCategories, loadMonthlyReport }: {
  loadCategories: (from: string, to: string) => Promise<CategorySummary>;
  loadMonthlyReport: (from: string, to: string) => Promise<MonthlyReport>;
}) {
  const formId = useId(); const spendingId = useId(); const incomeId = useId(); const monthlyId = useId(); const monthlyFormId = useId();
  const [range, setRange] = useState(currentMonthRange);
  const [summary, setSummary] = useState<CategorySummary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [monthRange, setMonthRange] = useState(lastSixMonthRange);
  const [monthlyReport, setMonthlyReport] = useState<MonthlyReport | null>(null);
  const [reportError, setReportError] = useState("");
  const [reportLoading, setReportLoading] = useState(false);

  const load = useCallback(async (from: string, to: string) => {
    setLoading(true); setError("");
    try { setSummary(await loadCategories(from, to)); }
    catch (reason) { setSummary(null); setError(reason instanceof Error ? reason.message : "Unable to load the category summary."); }
    finally { setLoading(false); }
  }, [loadCategories]);

  const loadReport = useCallback(async (from: string, to: string) => {
    setReportLoading(true); setReportError("");
    try { setMonthlyReport(await loadMonthlyReport(from, to)); }
    catch (reason) { setMonthlyReport(null); setReportError(reason instanceof Error ? reason.message : "Unable to load the monthly report."); }
    finally { setReportLoading(false); }
  }, [loadMonthlyReport]);

  // First load only: later loads happen when the user selects Apply.
  useEffect(() => { void load(range.from, range.to); }, [load]);
  useEffect(() => { void loadReport(monthRange.from, monthRange.to); }, [loadReport]);

  function apply(event: FormEvent) { event.preventDefault(); void load(range.from, range.to); }
  function applyMonthRange(event: FormEvent) { event.preventDefault(); void loadReport(monthRange.from, monthRange.to); }

  const expenses = summary?.categories.filter((category) => category.type === "EXPENSE") ?? [];
  const income = summary?.categories.filter((category) => category.type === "INCOME") ?? [];
  const isEmpty = summary !== null && toNumber(summary.income) === 0 && toNumber(summary.expenses) === 0;
  const isMonthlyEmpty = monthlyReport !== null && monthlyReport.months.every((month) => toNumber(month.income) === 0 && toNumber(month.expenses) === 0);
  const largestExpense = Math.max(0, ...(monthlyReport?.months.map((month) => toNumber(month.expenses)) ?? []));

  return <section aria-labelledby="reports-heading">
    <div className="page-header"><div><p className="eyebrow">REPORTS</p><h1 id="reports-heading">Reports</h1><p className="text-secondary mb-0">Where your money came from and went.</p></div></div>
    <Card title="Monthly report" titleId={monthlyId} className="mb-4">
      <form className="filter-bar" aria-label="Monthly report period" onSubmit={applyMonthRange}>
        <div><label className="form-label" htmlFor={`${monthlyFormId}-from`}>From month</label>
          <input className="form-control" type="month" id={`${monthlyFormId}-from`} value={monthRange.from} required onChange={(event) => setMonthRange({ ...monthRange, from: event.target.value })} /></div>
        <div><label className="form-label" htmlFor={`${monthlyFormId}-to`}>To month</label>
          <input className="form-control" type="month" id={`${monthlyFormId}-to`} value={monthRange.to} required onChange={(event) => setMonthRange({ ...monthRange, to: event.target.value })} /></div>
        <div className="filter-actions"><button className="btn btn-primary" type="submit" disabled={reportLoading}>Apply</button></div>
      </form>
      <Notice error={reportError} />
      {reportLoading && !monthlyReport && !reportError && <p className="text-secondary" role="status">Loading…</p>}
      {isMonthlyEmpty && <EmptyState icon={PieChart} text="No income or spending in these months." />}
      {monthlyReport && !isMonthlyEmpty && <>
        <div className="table-responsive"><table className="table pm-table align-middle mb-0">
          <thead><tr><th scope="col">Month</th><th scope="col" className="text-end">Income</th><th scope="col" className="text-end">Expenses</th><th scope="col" className="text-end">Net</th></tr></thead>
          <tbody>{monthlyReport.months.map((month) => {
            const barWidth = largestExpense > 0 ? Math.max(0, (toNumber(month.expenses) / largestExpense) * 100) : 0;
            return <tr key={month.month}><th scope="row">{month.month}<div className="monthly-report-bar" aria-hidden="true"><span style={{ width: `${barWidth}%` }} /></div></th>
              <td className="text-end"><Money value={month.income} /></td><td className="text-end"><Money value={month.expenses} /></td>
              <td className="text-end"><Money value={month.net} tone={toNumber(month.net) < 0 ? "negative" : "plain"} /></td></tr>;
          })}</tbody>
          <tfoot><tr><th scope="row">Total</th><td className="text-end"><strong><Money value={monthlyReport.totals.income} /></strong></td>
            <td className="text-end"><strong><Money value={monthlyReport.totals.expenses} /></strong></td>
            <td className="text-end"><strong><Money value={monthlyReport.totals.net} tone={toNumber(monthlyReport.totals.net) < 0 ? "negative" : "plain"} /></strong></td></tr></tfoot>
        </table></div>
        <h3 className="h6 mt-4">Category breakdown</h3>
        <div className="table-responsive"><table className="table pm-table align-middle mb-0">
          <thead><tr><th scope="col">Category</th><th scope="col">Type</th><th scope="col" className="text-end">Amount</th></tr></thead>
          <tbody>{monthlyReport.categories.map((category) => <tr key={category.accountId} className={category.archived ? "row-archived" : undefined}>
            <th scope="row" className="fw-normal">{category.name}{category.archived && <span className="badge-pill badge-warning ms-2">Archived</span>}</th>
            <td>{category.type === "INCOME" ? "Income" : "Expense"}</td><td className="text-end"><Money value={category.total} /></td>
          </tr>)}</tbody>
        </table></div>
      </>}
    </Card>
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
