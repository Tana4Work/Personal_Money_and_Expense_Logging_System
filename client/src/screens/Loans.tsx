import { useId } from "react";
import { HandCoins } from "lucide-react";
import type { Account, AccountBalances } from "../api.js";
import { toNumber } from "../format.js";
import { Card, EmptyState, Money } from "../components/ui.js";
import { balanceOf } from "./Overview.js";

export type LoanIntent = { tab: "Receive" | "Repay"; accountId: number };

export function Loans({ accounts, balances, onRecord, onAddAccount }: { accounts: Account[]; balances: AccountBalances; onRecord: (intent: LoanIntent) => void; onAddAccount: () => void }) {
  const givenId = useId(); const takenId = useId();
  const active = accounts.filter((account) => !account.archivedAt);
  const given = active.filter((account) => account.type === "LOAN_GIVEN");
  const taken = active.filter((account) => account.type === "LOAN_TAKEN");
  return <section aria-labelledby="loans-heading">
    <div className="page-header"><div><p className="eyebrow">LOANS</p><h1 id="loans-heading">Loans</h1><p className="text-secondary mb-0">What others owe you, and what you owe.</p></div></div>
    <div className="two-column two-column-even">
      <Card title="Loans given" titleId={givenId}>
        {given.length === 0 ? <EmptyState icon={HandCoins} text="No loans given yet." action={<button type="button" className="btn btn-ghost btn-sm" onClick={onAddAccount}>Add a loan account</button>} />
          : <table className="table pm-table align-middle mb-0"><thead><tr><th scope="col">Account</th><th scope="col" className="text-end">Owed to you</th><th scope="col"><span className="visually-hidden">Action</span></th></tr></thead>
            <tbody>{given.map((account) => {
              const owed = Math.max(0, toNumber(balanceOf(balances, account.id)));
              return <tr key={account.id}><td>{account.name}</td><td className="text-end"><Money value={owed} tone={owed > 0 ? "positive" : "plain"} /></td>
                <td className="text-end"><button type="button" className="btn btn-ghost btn-sm" onClick={() => onRecord({ tab: "Receive", accountId: account.id })}>Record repayment<span className="visually-hidden"> for {account.name}</span></button></td></tr>;
            })}</tbody></table>}
      </Card>
      <Card title="Loans taken" titleId={takenId}>
        {taken.length === 0 ? <EmptyState icon={HandCoins} text="No loans taken yet." action={<button type="button" className="btn btn-ghost btn-sm" onClick={onAddAccount}>Add a loan account</button>} />
          : <table className="table pm-table align-middle mb-0"><thead><tr><th scope="col">Account</th><th scope="col" className="text-end">You owe</th><th scope="col"><span className="visually-hidden">Action</span></th></tr></thead>
            <tbody>{taken.map((account) => {
              const balance = toNumber(balanceOf(balances, account.id));
              return <tr key={account.id}><td>{account.name}</td>
                <td className="text-end">{balance > 0 ? <span className="money money-positive">Credit <Money value={balance} tone="positive" /></span> : <Money value={-balance} tone={balance < 0 ? "negative" : "plain"} />}</td>
                <td className="text-end"><button type="button" className="btn btn-ghost btn-sm" onClick={() => onRecord({ tab: "Repay", accountId: account.id })}>Repay<span className="visually-hidden"> {account.name}</span></button></td></tr>;
            })}</tbody></table>}
      </Card>
    </div>
  </section>;
}
