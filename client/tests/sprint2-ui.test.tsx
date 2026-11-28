import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.js";

// Sprint 2 UI acceptance criteria, verified in Issue 06 (UI-specs.md v2.0, "PMELS Charcoal").
// TEST-41 AC-48-UI, TEST-86 AC-53-UI, TEST-87 AC-59-UI, TEST-88 AC-66-UI, TEST-89 AC-74-UI,
// TEST-90 AC-82-UI, TEST-91 AC-89-UI, TEST-92 formatMoney helper.

type Json = Record<string, unknown> | unknown[] | null;
type Route = { method: string; path: string | RegExp; reply: (body: any, url: URL) => { status?: number; body?: Json } };
type Call = { method: string; url: URL; body: any };

const user = { id: 1, name: "Demo User", email: "demo.user@money.local", role: "USER" };
const account = (id: number, name: string, type: string, subtype: string, extra: Record<string, unknown> = {}) => ({
  id, name, type, subtype, openingBalance: "0", openingBalanceDate: null as string | null, archivedAt: null as string | null, createdAt: "2026-11-01T00:00:00.000Z", ...extra,
});
const baseAccounts = () => [
  account(1, "Bank", "CASH", "BANK"),
  account(2, "Wallet", "CASH", "WALLET"),
  account(3, "Credit card", "LOAN_TAKEN", "CREDIT_CARD"),
  account(4, "Loan from Mom", "LOAN_TAKEN", "OTHER"),
  account(5, "Loan to Som", "LOAN_GIVEN", "OTHER"),
  account(6, "Dining", "EXPENSE", "OTHER"),
  account(7, "Groceries", "EXPENSE", "OTHER"),
  account(8, "Salary", "INCOME", "OTHER"),
];
const ref = (a: ReturnType<typeof account>) => ({ id: a.id, name: a.name, type: a.type, subtype: a.subtype });

function transaction(id: number, overrides: Record<string, unknown> = {}) {
  const accounts = baseAccounts();
  return {
    id, formType: "PAYMENT_OR_CHARGE", totalAmount: "200", transactionDate: "2026-11-20T00:00:00.000Z",
    createdAt: "2026-11-20T01:00:00.000Z", updatedAt: "2026-11-20T01:00:00.000Z", note: null,
    sourceAccount: ref(accounts[0]), receivingAccount: null,
    allocations: [{ id: id * 10, allocationType: "EXPENSE", amount: "200", account: ref(accounts[5]) }],
    ...overrides,
  };
}

function mockApi(routes: Route[], balances: Record<number, string> = {}) {
  const calls: Call[] = [];
  const defaults: Route[] = [
    { method: "GET", path: "/api/auth/me", reply: () => ({ body: { user } }) },
    { method: "GET", path: "/api/accounts", reply: () => ({ body: baseAccounts() }) },
    { method: "GET", path: "/api/summaries/balances", reply: () => ({ body: { accounts: baseAccounts().map((a) => ({ accountId: a.id, balance: balances[a.id] ?? "0" })) } }) },
    { method: "GET", path: "/api/summaries", reply: () => ({ body: { income: "0", expenses: "0", loansGivenOutstanding: "0", loansTakenOutstanding: "0" } }) },
    { method: "GET", path: "/api/transactions", reply: () => ({ body: [] }) },
    { method: "GET", path: "/api/transactions/search", reply: () => ({ body: { items: [], page: 1, pageSize: 20, total: 0 } }) },
  ];
  const fetchMock = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), "http://localhost");
    const method = (init.method ?? "GET").toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });
    const match = (route: Route) => route.method === method
      && (typeof route.path === "string" ? route.path === url.pathname : route.path.test(url.pathname));
    const route = routes.find(match) ?? defaults.find(match);
    if (!route) throw new Error(`Unmocked request: ${method} ${url.pathname}`);
    const { status = 200, body: replyBody = null } = route.reply(body, url);
    return Promise.resolve({ ok: status < 400, status, json: async () => replyBody } as Response);
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

async function startSignedIn() {
  sessionStorage.setItem("pmels-session-token", "user-session");
  render(<App />);
  await screen.findByRole("heading", { name: "Welcome, Demo User" });
  return userEvent.setup();
}

async function go(actor: ReturnType<typeof userEvent.setup>, screenName: string) {
  await actor.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("button", { name: screenName }));
  return screen.findByRole("heading", { level: 1, name: screenName === "Overview" ? "Welcome, Demo User" : screenName === "Record" ? "Record a transaction" : screenName });
}

const optionNames = (select: HTMLElement) => within(select).getAllByRole("option").map((option) => option.textContent);

describe("Sprint 2 UI (PMELS Charcoal)", () => {
  beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

  it("TEST-92 formats money with two decimals, thousands separators and a true minus sign", async () => {
    const formatModule = "../src/format.js";
    const { formatMoney } = await import(/* @vite-ignore */ formatModule);
    expect(formatMoney("30000")).toBe("30,000.00");
    expect(formatMoney("1250.5")).toBe("1,250.50");
    expect(formatMoney("-1000")).toBe("−1,000.00");
    expect(formatMoney("0")).toBe("0.00");
    expect(formatMoney(undefined)).toBe("0.00");
  });

  it("shows the main navigation for a USER and switches screens without extra requests", async () => {
    const calls = mockApi([]);
    const actor = await startSignedIn();
    const before = calls.length;
    for (const name of ["Accounts", "Record", "Loans", "Overview"]) await go(actor, name);
    expect(calls.length).toBe(before);
    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  });

  it("TEST-41 creates, renames, archives and deletes accounts and shows the server's 409 message (AC-48-UI)", async () => {
    let accounts = baseAccounts();
    const calls = mockApi([
      { method: "GET", path: "/api/accounts", reply: () => ({ body: accounts }) },
      { method: "POST", path: "/api/accounts", reply: (body) => { const created = account(9, body.name, body.type, body.subtype); accounts = [...accounts, created]; return { status: 201, body: created }; } },
      { method: "PATCH", path: "/api/accounts/9", reply: (body) => { accounts = accounts.map((a) => (a.id === 9 ? { ...a, name: body.name } : a)); return { body: accounts.find((a) => a.id === 9)! }; } },
      { method: "POST", path: "/api/accounts/9/archive", reply: () => { accounts = accounts.map((a) => (a.id === 9 ? { ...a, archivedAt: "2026-11-28T00:00:00.000Z" } : a)); return { body: accounts.find((a) => a.id === 9)! }; } },
      { method: "DELETE", path: "/api/accounts/1", reply: () => ({ status: 409, body: { error: "This account has transactions. Archive it instead." } }) },
    ]);
    const actor = await startSignedIn();
    await go(actor, "Accounts");

    await actor.type(screen.getByLabelText("Account name"), "Travel wallet");
    await actor.selectOptions(screen.getByLabelText("Account type"), "CASH");
    await actor.selectOptions(screen.getByLabelText("Account subtype"), "WALLET");
    await actor.click(screen.getByRole("button", { name: "Add account" }));
    expect(await screen.findByRole("cell", { name: "Travel wallet" })).toBeInTheDocument();
    expect(calls.find((c) => c.method === "POST" && c.url.pathname === "/api/accounts")?.body).toEqual({ name: "Travel wallet", type: "CASH", subtype: "WALLET" });

    await actor.click(screen.getByRole("button", { name: "Rename Travel wallet" }));
    const nameInput = screen.getByLabelText("New name for Travel wallet");
    await actor.clear(nameInput);
    await actor.type(nameInput, "Trip wallet");
    await actor.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByRole("cell", { name: "Trip wallet" })).toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: "Archive Trip wallet" }));
    await waitFor(() => expect(calls.some((c) => c.url.pathname === "/api/accounts/9/archive")).toBe(true));

    await actor.click(screen.getByRole("button", { name: "Delete Bank" }));
    await actor.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This account has transactions. Archive it instead.");
    // The Bank row is still listed (its subtype cell also reads "Bank", so check the row's own action).
    expect(screen.getByRole("button", { name: "Delete Bank" })).toBeInTheDocument();
  });

  it("TEST-86 shows the server's BR-12 message when an opening balance would overdraw Cash (AC-53-UI)", async () => {
    mockApi([
      { method: "GET", path: "/api/accounts", reply: () => ({ body: [account(1, "Bank", "CASH", "BANK")] }) },
      { method: "POST", path: "/api/accounts/1/opening-balance", reply: () => ({ status: 400, body: { error: "This change would make a cash account balance negative." } }) },
    ]);
    const actor = await startSignedIn();
    await go(actor, "Accounts");
    await actor.type(screen.getByLabelText("Opening balance amount"), "10");
    fireEvent.change(screen.getByLabelText("Opening balance date"), { target: { value: "2026-11-01" } });
    await actor.click(screen.getByRole("button", { name: "Save balance" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This change would make a cash account balance negative.");
  });

  it("TEST-87 lists loans given with what is owed and shows the server's BR-14 message on a repayment (AC-59-UI)", async () => {
    const calls = mockApi([
      { method: "POST", path: "/api/transactions/receive", reply: () => ({ status: 400, body: { error: "The repayment is more than the amount owed on this loan." } }) },
    ], { 5: "1000", 4: "-5000" });
    const actor = await startSignedIn();
    await go(actor, "Loans");
    const given = screen.getByRole("region", { name: "Loans given" });
    const somRow = within(given).getByRole("cell", { name: "Loan to Som" }).closest("tr") as HTMLElement;
    expect(within(somRow).getByText("1,000.00")).toBeInTheDocument();

    await go(actor, "Record");
    await actor.click(screen.getByRole("tab", { name: "Receive" }));
    await actor.type(screen.getByLabelText("Amount"), "1000.01");
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-11-28" } });
    await actor.selectOptions(screen.getByLabelText("Receiving account"), "1");
    await actor.selectOptions(screen.getByLabelText("Line 1 type"), "REPAYMENT");
    expect(optionNames(screen.getByLabelText("Line 1 account"))).toEqual(["Select account", "Loan to Som"]);
    await actor.selectOptions(screen.getByLabelText("Line 1 account"), "5");
    await actor.click(screen.getByRole("button", { name: "Record received money" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The repayment is more than the amount owed on this loan.");
    expect(calls.find((c) => c.url.pathname === "/api/transactions/receive")?.body).toEqual({
      totalAmount: "1000.01", date: "2026-11-28", receivingAccountId: 1,
      allocations: [{ accountId: 5, allocationType: "REPAYMENT", amount: "1000.01" }],
    });
  });

  it("TEST-88 lists loans taken with what is owed and offers wallets and every loan-taken account for repayment (AC-66-UI)", async () => {
    const calls = mockApi([
      { method: "POST", path: "/api/transactions/repayment", reply: (body) => ({ status: 201, body: transaction(30, { totalAmount: body.totalAmount }) }) },
    ], { 3: "-1200", 4: "-5000" });
    const actor = await startSignedIn();
    await go(actor, "Loans");
    const taken = screen.getByRole("region", { name: "Loans taken" });
    expect(within(within(taken).getByRole("cell", { name: "Loan from Mom" }).closest("tr") as HTMLElement).getByText("5,000.00")).toBeInTheDocument();
    expect(within(within(taken).getByRole("cell", { name: "Credit card" }).closest("tr") as HTMLElement).getByText("1,200.00")).toBeInTheDocument();

    await go(actor, "Record");
    await actor.click(screen.getByRole("tab", { name: "Repay" }));
    expect(optionNames(screen.getByLabelText("Source cash account"))).toEqual(["Select account", "Bank", "Wallet"]);
    expect(optionNames(screen.getByLabelText("Loan-taken destination"))).toEqual(["Select account", "Credit card", "Loan from Mom"]);
    await actor.type(screen.getByLabelText("Repayment amount"), "1000");
    fireEvent.change(screen.getByLabelText("Repayment date"), { target: { value: "2026-11-28" } });
    await actor.selectOptions(screen.getByLabelText("Source cash account"), "2");
    await actor.selectOptions(screen.getByLabelText("Loan-taken destination"), "4");
    await actor.click(screen.getByRole("button", { name: "Record repayment" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Repayment recorded successfully.");
    expect(calls.find((c) => c.url.pathname === "/api/transactions/repayment")?.body)
      .toEqual({ totalAmount: "1000", date: "2026-11-28", sourceAccountId: 2, receivingAccountId: 4 });
  });

  it("TEST-89 records a transfer between Cash accounts and shows the server's BR-12 message (AC-74-UI)", async () => {
    let attempts = 0;
    const calls = mockApi([
      { method: "POST", path: "/api/transactions/transfer", reply: (body) => (++attempts === 1
        ? { status: 201, body: transaction(40, { totalAmount: body.totalAmount }) }
        : { status: 400, body: { error: "Insufficient balance in the source cash account." } }) },
    ]);
    const actor = await startSignedIn();
    await go(actor, "Record");
    await actor.click(screen.getByRole("tab", { name: "Transfer" }));
    await actor.selectOptions(screen.getByLabelText("From account"), "1");
    expect(optionNames(screen.getByLabelText("To account"))).toEqual(["Select account", "Wallet"]);
    await actor.type(screen.getByLabelText("Transfer amount"), "250");
    fireEvent.change(screen.getByLabelText("Transfer date"), { target: { value: "2026-11-28" } });
    await actor.selectOptions(screen.getByLabelText("To account"), "2");
    await actor.type(screen.getByLabelText("Note (optional)"), "ATM");
    await actor.click(screen.getByRole("button", { name: "Record transfer" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Transfer recorded successfully.");
    expect(calls.find((c) => c.url.pathname === "/api/transactions/transfer")?.body)
      .toEqual({ totalAmount: "250", date: "2026-11-28", sourceAccountId: 1, receivingAccountId: 2, note: "ATM" });

    await actor.type(screen.getByLabelText("Transfer amount"), "999999");
    fireEvent.change(screen.getByLabelText("Transfer date"), { target: { value: "2026-11-28" } });
    await actor.selectOptions(screen.getByLabelText("From account"), "1");
    await actor.selectOptions(screen.getByLabelText("To account"), "2");
    await actor.click(screen.getByRole("button", { name: "Record transfer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Insufficient balance in the source cash account.");
  });

  it("TEST-90 edits a transaction from History, confirms deletes, and shows server rejections (AC-82-UI)", async () => {
    let items = [transaction(11), transaction(12, { totalAmount: "50", allocations: [{ id: 120, allocationType: "EXPENSE", amount: "50", account: ref(baseAccounts()[6]) }] })];
    const calls = mockApi([
      { method: "GET", path: "/api/transactions/search", reply: () => ({ body: { items, page: 1, pageSize: 20, total: items.length } }) },
      { method: "PATCH", path: "/api/transactions/11", reply: (body) => { items = items.map((t) => (t.id === 11 ? transaction(11, { totalAmount: body.totalAmount }) : t)); return { body: items[0] }; } },
      { method: "DELETE", path: "/api/transactions/12", reply: () => ({ status: 400, body: { error: "This change would make a cash account balance negative." } }) },
    ]);
    const actor = await startSignedIn();
    await go(actor, "History");
    expect(await screen.findByText("2 transactions")).toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: "Edit transaction 11" }));
    const editor = screen.getByRole("dialog", { name: "Edit transaction" });
    expect(within(editor).getByLabelText("Payment total amount")).toHaveValue("200");
    expect(within(editor).getByLabelText("Source account")).toHaveValue("1");
    await actor.clear(within(editor).getByLabelText("Payment total amount"));
    await actor.type(within(editor).getByLabelText("Payment total amount"), "300");
    await actor.clear(within(editor).getByLabelText("Line 1 amount"));
    await actor.type(within(editor).getByLabelText("Line 1 amount"), "300");
    await actor.click(within(editor).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit transaction" })).not.toBeInTheDocument());
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({
      totalAmount: "300", date: "2026-11-20", sourceAccountId: 1,
      allocations: [{ accountId: 6, allocationType: "EXPENSE", amount: "300" }],
    });
    expect(await screen.findByText("300.00")).toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: "Delete transaction 12" }));
    const confirm = screen.getByRole("dialog", { name: "Delete transaction?" });
    expect(confirm).toHaveTextContent("Delete this transaction? Balances will be recalculated.");
    await actor.click(within(confirm).getByRole("button", { name: "Delete transaction" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This change would make a cash account balance negative.");
    expect(screen.getByRole("button", { name: "Delete transaction 12" })).toBeInTheDocument();
  });

  it("TEST-91 builds search filters, pages results and shows the empty state (AC-89-UI)", async () => {
    const calls = mockApi([
      { method: "GET", path: "/api/transactions/search", reply: (_body, url) => {
        const page = Number(url.searchParams.get("page"));
        if (url.searchParams.get("q") === "nothing") return { body: { items: [], page: 1, pageSize: 20, total: 0 } };
        const items = Array.from({ length: page === 1 ? 20 : 5 }, (_, index) => transaction(page * 100 + index));
        return { body: { items, page, pageSize: 20, total: 25 } };
      } },
    ]);
    const actor = await startSignedIn();
    await go(actor, "History");
    expect(await screen.findByText("25 transactions")).toBeInTheDocument();
    await actor.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => expect(calls.at(-1)!.url.searchParams.get("page")).toBe("2"));
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    await actor.selectOptions(screen.getByLabelText("Account"), "2");
    await actor.selectOptions(screen.getByLabelText("Line type"), "TRANSFER");
    await actor.type(screen.getByLabelText("Min amount"), "0");
    await actor.type(screen.getByLabelText("Max amount"), "500");
    await actor.type(screen.getByLabelText("Note contains"), "ATM");
    await actor.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() => expect(calls.at(-1)!.url.searchParams.get("q")).toBe("ATM"));
    const params = Object.fromEntries(calls.at(-1)!.url.searchParams);
    expect(params).toEqual({ from: "2026-11-01", to: "2026-11-30", accountId: "2", allocationType: "TRANSFER", maxAmount: "500", q: "ATM", page: "1", pageSize: "20" });

    await actor.clear(screen.getByLabelText("Note contains"));
    await actor.type(screen.getByLabelText("Note contains"), "nothing");
    await actor.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByText("No transactions match these filters.")).toBeInTheDocument();
    await actor.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(Object.fromEntries(calls.at(-1)!.url.searchParams)).toEqual({ page: "1", pageSize: "20" }));
  });
});
