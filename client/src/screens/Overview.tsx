import { useId } from "react";
import { ArrowRight, Inbox, PenLine } from "lucide-react";
import type { Account, AccountBalances, FinancialSummary, MoneyTransaction, SafeUser } from "../api.js";
import { calendarDate, formatMoney, toNumber } from "../format.js";
import { Card, EmptyState, Money, accountTypeLabel, subtypeLabel } from "../components/ui.js";
import type { ScreenName } from "../App.js";

export function balanceOf(balances: AccountBalances, accountId: number) {
  return balances.accounts.find((entry) => entry.accountId === accountId)?.balance ?? "0";
}

export function describeTransaction(transaction: MoneyTransaction) {
  return transaction.allocations.map((line) => `${line.account.name} ${formatMoney(line.amount)}`).join(", ");
}

export function Overview({ user, accounts, balances, summary, transactions, onNavigate }: {
  user: SafeUser; accounts: Account[]; balances: AccountBalances; summary: FinancialSummary; transactions: MoneyTransaction[]; onNavigate: (screen: ScreenName) => void;
}) {
  const balancesId = useId(); const activityId = useId();
  const sumOf = (type: Account["type"], pick: (balance: number) => number) =>
    accounts.filter((account) => account.type === type).reduce((total, account) => total + pick(toNumber(balanceOf(balances, account.id))), 0);
  const cashTotal = sumOf("CASH", (balance) => balance);
  const owedToYou = sumOf("LOAN_GIVEN", (balance) => Math.max(0, balance));
  const youOwe = sumOf("LOAN_TAKEN", (balance) => Math.max(0, -balance));
  const cashAccounts = accounts.filter((account) => account.type === "CASH" && !account.archivedAt);
  const recent = transactions.slice(0, 5);

  return <section aria-labelledby="welcome-heading">
    <div className="page-header">
      <div><p className="eyebrow">OVERVIEW</p><h1 id="welcome-heading">Welcome, {user.name}</h1><p className="text-secondary mb-0">Your financial workspace is ready.</p></div>
      <button type="button" className="btn btn-primary" onClick={() => onNavigate("Record")}><PenLine aria-hidden="true" size={16} /> Record transaction</button>
    </div>
    <div className="overview-grid">
      <div className="d-flex flex-column gap-4">
        <Card title="Balances" titleId={balancesId}>
          {cashAccounts.length === 0
            ? <EmptyState icon={Inbox} text="No cash accounts yet." action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate("Accounts")}>Add an account</button>} />
            : <div className="table-responsive"><table className="table pm-table align-middle mb-0">
              <thead><tr><th scope="col">Account</th><th scope="col">Type</th><th scope="col" className="text-end">Balance</th></tr></thead>
              <tbody>{cashAccounts.map((account) => <tr key={account.id}><td>{account.name}</td><td>{subtypeLabel[account.subtype] ?? account.subtype}</td><td className="text-end"><Money value={balanceOf(balances, account.id)} /></td></tr>)}</tbody>
            </table></div>}
        </Card>
        <Card title="Recent activity" titleId={activityId} actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate("History")}>View all <ArrowRight aria-hidden="true" size={14} /></button>}>
          {recent.length === 0
            ? <EmptyState icon={Inbox} text="No transactions recorded yet." action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate("Record")}>Record a transaction</button>} />
            : <div className="table-responsive"><table className="table pm-table align-middle mb-0">
              <thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col" className="d-none d-md-table-cell">Details</th><th scope="col" className="text-end">Amount</th></tr></thead>
              <tbody>{recent.map((transaction) => <tr key={transaction.id}>
                <td className="money text-nowrap">{calendarDate(transaction.transactionDate)}</td>
                <td>{transaction.formType === "RECEIVE_MONEY" ? "Received money" : "Payment/charge"}</td>
                <td className="text-secondary d-none d-md-table-cell">{describeTransaction(transaction)}</td>
                <td className="text-end"><Money value={transaction.totalAmount} tone={transaction.formType === "RECEIVE_MONEY" ? "positive" : "plain"} /></td>
              </tr>)}</tbody>
            </table></div>}
        </Card>
      </div>
      <section className="stat-stack" aria-label="Financial overview">
        <Stat label="Cash total" value={cashTotal} />
        <Stat label="Owed to you" value={owedToYou} />
        <Stat label="You owe" value={youOwe} tone={youOwe > 0 ? "negative" : "plain"} />
        <Stat label="Income" value={summary.income} />
        <Stat label="Expenses" value={summary.expenses} />
      </section>
    </div>
  </section>;
}

function Stat({ label, value, tone = "plain" }: { label: string; value: string | number; tone?: "plain" | "negative" }) {
  return <article className="stat-tile"><span className="stat-label">{label}</span><strong><Money value={value} tone={tone} /></strong></article>;
}

export { accountTypeLabel };
