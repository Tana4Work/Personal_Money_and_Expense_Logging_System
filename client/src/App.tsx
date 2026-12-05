import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, HandCoins, History as HistoryIcon, LayoutDashboard, LogOut, PenLine, PieChart, Wallet } from "lucide-react";
import {
  archiveAccount, createAccount, deleteAccount, deleteTransaction, getAccountBalances, getAccounts, getAdminUsers, getCategorySummary, getCurrentUser, getFavorites, getMonthlyReport, getTransaction, markFavorite, unmarkFavorite,
  getFinancialSummary, getTransactions, login, logout, recordOpeningBalance, recordPayment, recordReceivedMoney, recordRepayment,
  recordTransfer, renameAccount, restoreAccount, searchTransactions, setUserEnabled, updateTransaction,
  type Account, type AccountBalances, type AdminUser, type FinancialSummary, type MoneyTransaction, type SafeUser,
} from "./api.js";
import { Notice } from "./components/ui.js";
import { Accounts, type AccountActions } from "./screens/Accounts.js";
import { Admin } from "./screens/Admin.js";
import { History, type HistoryActions } from "./screens/History.js";
import { Loans, type LoanIntent } from "./screens/Loans.js";
import { Overview } from "./screens/Overview.js";
import { RecordScreen, type RecordActions } from "./screens/Record.js";
import { Reports } from "./screens/Reports.js";
import { SignIn } from "./screens/SignIn.js";
import { ThemeToggle, useThemeMode } from "./themeMode.js";

const SESSION_TOKEN_KEY = "pmels-session-token";
export type ScreenName = "Overview" | "Accounts" | "Record" | "Loans" | "History" | "Reports";
const screens: Array<{ name: ScreenName; icon: typeof Wallet }> = [
  { name: "Overview", icon: LayoutDashboard }, { name: "Accounts", icon: Wallet }, { name: "Record", icon: PenLine },
  { name: "Loans", icon: HandCoins }, { name: "History", icon: HistoryIcon }, { name: "Reports", icon: PieChart },
];

export default function App() {
  const { theme, toggle: toggleTheme } = useThemeMode();
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(SESSION_TOKEN_KEY));
  const [user, setUser] = useState<SafeUser | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [restoringSession, setRestoringSession] = useState(() => Boolean(sessionStorage.getItem(SESSION_TOKEN_KEY)));
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [balances, setBalances] = useState<AccountBalances>({ accounts: [] });
  const [summary, setSummary] = useState<FinancialSummary>({ income: "0", expenses: "0" });
  const [transactions, setTransactions] = useState<MoneyTransaction[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [screen, setScreen] = useState<ScreenName>("Overview");
  const [loanIntent, setLoanIntent] = useState<LoanIntent | null>(null);
  const [duplicateTransaction, setDuplicateTransaction] = useState<MoneyTransaction | null>(null);
  // Success text of a saved duplicate, shown by the fresh Record form (F-17 AC-119-UI, FUF-01).
  const [recordMessage, setRecordMessage] = useState("");
  const [showArchived, setShowArchivedState] = useState(false);
  const showArchivedRef = useRef(false);

  useEffect(() => {
    if (!token || user) {
      if (!token) setRestoringSession(false);
      return;
    }
    let active = true;
    void getCurrentUser(token)
      .then((identity) => {
        if (!active) return;
        setUser(identity.user);
        setRestoringSession(false);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        if (reason instanceof Error && reason.message === "Authentication is required.") {
          sessionStorage.removeItem(SESSION_TOKEN_KEY);
          setToken(null);
        } else setError(reason instanceof Error ? reason.message : "Unable to restore your session.");
        setRestoringSession(false);
      });
    return () => { active = false; };
  }, [token, user]);

  // One refresh path for every change, in the same request order as Sprint 1: accounts, balances, summary, history.
  const reloadAll = useCallback(async () => {
    if (!token) return;
    const [loadedAccounts, loadedBalances, loadedSummary, loadedTransactions] = await Promise.all([
      getAccounts(token, showArchivedRef.current), getAccountBalances(token), getFinancialSummary(token), getTransactions(token),
    ]);
    setAccounts(loadedAccounts); setBalances(loadedBalances); setSummary(loadedSummary); setTransactions(loadedTransactions);
  }, [token]);

  useEffect(() => {
    if (!token || !user) return;
    setError("");
    if (user.role === "ADMINISTRATOR") void getAdminUsers(token).then(setUsers).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load your workspace."));
    else void reloadAll().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load your financial workspace."));
  }, [token, user, reloadAll]);

  async function signIn(email: string, password: string) {
    setBusy(true); setError("");
    try { const result = await login(email, password); const identity = await getCurrentUser(result.token); sessionStorage.setItem(SESSION_TOKEN_KEY, result.token); setToken(result.token); setUser(identity.user); setScreen("Overview"); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to sign in."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    const currentToken = token;
    setBusy(true);
    try { if (currentToken) await logout(currentToken); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to sign out."); }
    finally {
      sessionStorage.removeItem(SESSION_TOKEN_KEY); setToken(null); setUser(null); setAccounts([]); setBalances({ accounts: [] });
      setSummary({ income: "0", expenses: "0" }); setTransactions([]); setUsers([]); setScreen("Overview"); setLoanIntent(null);
      showArchivedRef.current = false; setShowArchivedState(false); setDuplicateTransaction(null); setRecordMessage(""); setBusy(false);
    }
  }

  async function changeEnabled(target: AdminUser) {
    if (!token) return;
    const updated = await setUserEnabled(token, target.id, !target.enabled);
    setUsers((current) => current.map((candidate) => candidate.id === updated.id ? updated : candidate));
  }

  // Each action calls the API and then refreshes everything. Server errors propagate to the form that shows them.
  const after = useCallback(<T,>(call: () => Promise<T>) => async () => { await call(); await reloadAll(); }, [reloadAll]);
  const accountActions = useMemo<AccountActions>(() => ({
    create: (name, type, subtype) => after(() => createAccount(token!, name, type, subtype))(),
    rename: (accountId, name) => after(() => renameAccount(token!, accountId, name))(),
    archive: (accountId) => after(() => archiveAccount(token!, accountId))(),
    restore: (accountId) => after(() => restoreAccount(token!, accountId))(),
    remove: (accountId) => after(() => deleteAccount(token!, accountId))(),
    saveOpeningBalance: (accountId, amount, date) => after(() => recordOpeningBalance(token!, accountId, amount, date))(),
    setShowArchived: async (show) => { showArchivedRef.current = show; setShowArchivedState(show); await reloadAll(); },
  }), [after, reloadAll, token]);
  const recordActions = useMemo<RecordActions>(() => ({
    payment: (body) => after(() => recordPayment(token!, body))(),
    receive: (body) => after(() => recordReceivedMoney(token!, body))(),
    transfer: (body) => after(() => recordTransfer(token!, body))(),
    repay: (body) => after(() => recordRepayment(token!, body))(),
  }), [after, token]);
  const historyActions = useMemo<HistoryActions>(() => ({
    search: (filters, page) => searchTransactions(token!, filters, page),
    update: (transactionId, body) => after(() => updateTransaction(token!, transactionId, body))(),
    remove: (transactionId) => after(() => deleteTransaction(token!, transactionId))(),
    favorites: (page) => getFavorites(token!, page),
    setFavorite: async (transactionId, favorite) => { if (favorite) await markFavorite(token!, transactionId); else await unmarkFavorite(token!, transactionId); },
  }), [after, token]);

  // F-15 and F-18: the Reports screen loads its data only when opened (D-13), so sign-in request order is unchanged.
  const loadCategories = useCallback((from: string, to: string) => getCategorySummary(token!, from, to), [token]);
  const loadMonthlyReport = useCallback((from: string, to: string) => getMonthlyReport(token!, from, to), [token]);

  async function beginDuplicate(transactionId: number) {
    if (!token) return;
    const original = await getTransaction(token, transactionId);
    setError(""); setLoanIntent(null); setRecordMessage(""); setDuplicateTransaction(original); setScreen("Record");
  }

  function navigate(next: ScreenName) { setLoanIntent(null); setDuplicateTransaction(null); setRecordMessage(""); setScreen(next); }

  if (restoringSession) return <main className="container py-4"><p role="status">Restoring your session…</p></main>;
  if (!user || !token) return <SignIn busy={busy} error={error} onSubmit={signIn} themeToggle={<ThemeToggle theme={theme} onToggle={toggleTheme} className="login-theme-toggle" />} />;
  return <div className="app-shell">
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="#main"><ArrowLeftRight aria-hidden="true" size={18} /> Personal Money</a>
        {user.role === "USER" && <nav aria-label="Main" className="main-nav">
          {screens.map(({ name, icon: Icon }) => <button key={name} type="button" className="nav-item" aria-current={screen === name ? "page" : undefined} onClick={() => navigate(name)}>
            <Icon aria-hidden="true" size={16} />{name}
          </button>)}
        </nav>}
        <div className="user-area">
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          <span className="user-label">{user.name} <span className="role-pill">{user.role}</span></span>
          <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => void signOut()}><LogOut aria-hidden="true" size={16} /> Log out</button>
        </div>
      </div>
    </header>
    <main className="page" id="main">
      <Notice error={error} />
      {user.role === "ADMINISTRATOR" ? <Admin users={users} onChange={changeEnabled} />
        : screen === "Overview" ? <Overview user={user} accounts={accounts} balances={balances} summary={summary} transactions={transactions} onNavigate={navigate} />
        : screen === "Accounts" ? <Accounts accounts={accounts} balances={balances} showArchived={showArchived} actions={accountActions} />
        : screen === "Record" ? <RecordScreen key={duplicateTransaction ? `duplicate-${duplicateTransaction.id}` : loanIntent ? `${loanIntent.tab}-${loanIntent.accountId}` : "record"}
          accounts={accounts} actions={recordActions} intent={loanIntent} duplicate={duplicateTransaction}
          savedMessage={recordMessage}
          onDuplicateCancel={() => setDuplicateTransaction(null)} onDuplicateComplete={(message) => { setRecordMessage(message); setDuplicateTransaction(null); }} />
        : screen === "Loans" ? <Loans accounts={accounts} balances={balances} onAddAccount={() => navigate("Accounts")} onRecord={(intent) => { setLoanIntent(intent); setRecordMessage(""); setScreen("Record"); }} />
        : screen === "Reports" ? <Reports loadCategories={loadCategories} loadMonthlyReport={loadMonthlyReport} />
        : <History accounts={accounts} actions={historyActions} onRecord={() => navigate("Record")} onDuplicate={beginDuplicate} />}
    </main>
  </div>;
}
