import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.js";

// Sprint 3 UI acceptance criteria (docs/sprints/sprint-3/). TEST-100 AC-97-UI (F-15 Reports screen),
// TEST-107 AC-104-UI (F-16 favourites in History), TEST-108 to TEST-110 (F-17 duplicate drafts),
// TEST-122 AC-119-UI (F-17 success message after saving a duplicate; final UAT finding FUF-01).

type Json = Record<string, unknown> | unknown[] | null;
type Route = { method: string; path: string | RegExp; reply: (body: any, url: URL) => { status?: number; body?: Json } };
type Call = { method: string; url: URL; body: any };

const user = { id: 1, name: "Demo User", email: "demo.user@money.local", role: "USER" };
const account = (id: number, name: string, type: string, subtype: string) => ({
  id, name, type, subtype, openingBalance: "0", openingBalanceDate: null, archivedAt: null, createdAt: "2026-11-01T00:00:00.000Z",
});
const baseAccounts = () => [
  account(1, "Bank", "CASH", "BANK"),
  account(2, "Wallet", "CASH", "WALLET"),
  account(3, "Credit card", "LOAN_TAKEN", "CREDIT_CARD"),
  account(6, "Dining", "EXPENSE", "OTHER"),
  account(7, "Groceries", "EXPENSE", "OTHER"),
  account(9, "Transport", "EXPENSE", "OTHER"),
  account(8, "Salary", "INCOME", "OTHER"),
];

function mockApi(routes: Route[]) {
  const calls: Call[] = [];
  const defaults: Route[] = [
    { method: "GET", path: "/api/auth/me", reply: () => ({ body: { user } }) },
    { method: "GET", path: "/api/accounts", reply: () => ({ body: baseAccounts() }) },
    { method: "GET", path: "/api/summaries/balances", reply: () => ({ body: { accounts: baseAccounts().map((a) => ({ accountId: a.id, balance: "0" })) } }) },
    { method: "GET", path: "/api/summaries", reply: () => ({ body: { income: "0", expenses: "0", loansGivenOutstanding: "0", loansTakenOutstanding: "0" } }) },
    { method: "GET", path: "/api/summaries/report", reply: (_body, url) => ({ body: { from: url.searchParams.get("from"), to: url.searchParams.get("to"), months: [], totals: { income: "0", expenses: "0", net: "0" }, categories: [] } }) },
    { method: "GET", path: "/api/transactions", reply: () => ({ body: [] }) },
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
  return screen.findByRole("heading", { level: 1, name: screenName });
}

const pad = (value: number) => String(value).padStart(2, "0");
function currentMonthRange() {
  const today = new Date();
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const month = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
  return { from: `${month}-01`, to: `${month}-${pad(last)}` };
}

const novemberReply = {
  from: "2026-11-01", to: "2026-11-30", income: "30000", expenses: "2000",
  categories: [
    { accountId: 7, name: "Groceries", type: "EXPENSE", archived: false, total: "1200" },
    { accountId: 6, name: "Dining", type: "EXPENSE", archived: false, total: "800" },
    { accountId: 9, name: "Transport", type: "EXPENSE", archived: false, total: "0" },
    { accountId: 8, name: "Salary", type: "INCOME", archived: false, total: "30000" },
  ],
};
const emptyReply = {
  from: "2026-10-01", to: "2026-10-31", income: "0", expenses: "0",
  categories: [
    { accountId: 6, name: "Dining", type: "EXPENSE", archived: false, total: "0" },
    { accountId: 8, name: "Salary", type: "INCOME", archived: false, total: "0" },
  ],
};

describe("Sprint 3 UI", () => {
  beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

  it("TEST-100 shows category spending and income for the chosen range on the Reports screen (AC-97-UI)", async () => {
    const replies: Array<{ status?: number; body: Json }> = [
      { body: novemberReply },
      { body: novemberReply },
      { status: 400, body: { error: "The start date must not be after the end date." } },
      { body: emptyReply },
    ];
    const calls = mockApi([{ method: "GET", path: "/api/summaries/categories", reply: () => replies.shift()! }]);
    const actor = await startSignedIn();
    const signInCalls = calls.map((call) => call.url.pathname);
    expect(signInCalls).not.toContain("/api/summaries/categories");

    await go(actor, "Reports");
    const categoryCalls = () => calls.filter((call) => call.url.pathname === "/api/summaries/categories");
    await waitFor(() => expect(categoryCalls()).toHaveLength(1));
    const { from, to } = currentMonthRange();
    expect(Object.fromEntries(categoryCalls()[0].url.searchParams)).toEqual({ from, to });
    expect(screen.getByLabelText("From")).toHaveValue(from);
    expect(screen.getByLabelText("To")).toHaveValue(to);

    const spending = within(await screen.findByRole("region", { name: "Spending by category" }));
    const groceries = within(spending.getByRole("row", { name: /Groceries/ }));
    expect(groceries.getByText("1,200.00")).toBeInTheDocument();
    expect(groceries.getByText("60.0%")).toBeInTheDocument();
    expect(within(spending.getByRole("row", { name: /Dining/ })).getByText("40.0%")).toBeInTheDocument();
    expect(within(spending.getByRole("row", { name: /Transport/ })).getByText("—")).toBeInTheDocument();
    expect(within(spending.getByRole("row", { name: /Total spending/ })).getByText("2,000.00")).toBeInTheDocument();
    const rows = spending.getAllByRole("row").map((row) => row.textContent ?? "");
    expect(rows.findIndex((text) => text.includes("Groceries"))).toBeLessThan(rows.findIndex((text) => text.includes("Transport")));

    const income = within(screen.getByRole("region", { name: "Income by category" }));
    expect(within(income.getByRole("row", { name: /Salary/ })).getByText("30,000.00")).toBeInTheDocument();
    expect(within(income.getByRole("row", { name: /Total income/ })).getByText("30,000.00")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    await actor.click(within(screen.getByRole("form", { name: "Report period" })).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(categoryCalls()).toHaveLength(2));
    expect(Object.fromEntries(categoryCalls()[1].url.searchParams)).toEqual({ from: "2026-11-01", to: "2026-11-30" });

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-30" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-01" } });
    await actor.click(within(screen.getByRole("form", { name: "Report period" })).getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The start date must not be after the end date.");
    expect(screen.queryByRole("region", { name: "Spending by category" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-10-31" } });
    await actor.click(within(screen.getByRole("form", { name: "Report period" })).getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("No income or spending in this period.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("TEST-120 shows monthly totals, negative net, empty state and report errors (AC-117-UI)", async () => {
    const responses: Array<{ status?: number; body: Json }> = [
      { body: { from: "2026-09", to: "2026-11", months: [
        { month: "2026-09", income: "0", expenses: "0", net: "0" },
        { month: "2026-10", income: "200", expenses: "500", net: "-300" },
        { month: "2026-11", income: "1000", expenses: "250", net: "750" },
      ], totals: { income: "1200", expenses: "750", net: "450" }, categories: [
        { accountId: 8, name: "Salary", type: "INCOME", archived: false, total: "1200" },
      ] } },
      { body: { from: "2026-10", to: "2026-10", months: [{ month: "2026-10", income: "0", expenses: "0", net: "0" }], totals: { income: "0", expenses: "0", net: "0" }, categories: [] } },
      { status: 400, body: { error: "A report can cover at most 24 months." } },
    ];
    const calls = mockApi([
      { method: "GET", path: "/api/summaries/categories", reply: () => ({ body: emptyReply }) },
      { method: "GET", path: "/api/summaries/report", reply: () => responses.shift()! },
    ]);
    const actor = await startSignedIn();
    await go(actor, "Reports");
    const monthly = within(await screen.findByRole("region", { name: "Monthly report" }));
    const today = new Date();
    const firstMonth = new Date(today.getFullYear(), today.getMonth() - 5, 1);
    const expectedFrom = `${firstMonth.getFullYear()}-${pad(firstMonth.getMonth() + 1)}`;
    const expectedTo = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
    expect(screen.getByLabelText("From month")).toHaveValue(expectedFrom);
    expect(screen.getByLabelText("To month")).toHaveValue(expectedTo);
    const initialReportCall = calls.find((call) => call.url.pathname === "/api/summaries/report")!;
    expect(Object.fromEntries(initialReportCall.url.searchParams)).toEqual({ from: expectedFrom, to: expectedTo });
    expect(monthly.getByRole("row", { name: /2026-09/ })).toBeInTheDocument();
    expect(within(monthly.getByRole("row", { name: /2026-10/ })).getByText("−300.00")).toBeInTheDocument();
    expect(within(monthly.getByRole("row", { name: /Total/ })).getByText("450.00")).toBeInTheDocument();
    expect(monthly.getAllByRole("table")).toHaveLength(2);
    expect(within(monthly.getByRole("row", { name: /Salary/ })).getByText("1,200.00")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("From month"), { target: { value: "2026-10" } });
    fireEvent.change(screen.getByLabelText("To month"), { target: { value: "2026-10" } });
    await actor.click(monthly.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("No income or spending in these months.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("From month"), { target: { value: "2025-01" } });
    fireEvent.change(screen.getByLabelText("To month"), { target: { value: "2027-01" } });
    await actor.click(monthly.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A report can cover at most 24 months.");
    expect(calls.filter((call) => call.url.pathname === "/api/summaries/report")).toHaveLength(3);
  });

  it("TEST-107 toggles favourites in History, lists them on the Favorites tab and reverts on a server error (AC-104-UI)", async () => {
    const ref = (id: number, name: string, type: string, subtype: string) => ({ id, name, type, subtype });
    const tx = (id: number, day: number, amount: string, isFavorite = false) => ({
      id, formType: "PAYMENT_OR_CHARGE", totalAmount: amount, transactionDate: `2026-11-${day}T00:00:00.000Z`,
      createdAt: "2026-11-20T01:00:00.000Z", updatedAt: "2026-11-20T01:00:00.000Z", note: null,
      isFavorite, favoritedAt: isFavorite ? "2026-11-29T01:00:00.000Z" : null,
      sourceAccount: ref(1, "Bank", "CASH", "BANK"), receivingAccount: null,
      allocations: [{ id: id * 10, allocationType: "EXPENSE", amount, account: ref(6, "Dining", "EXPENSE", "OTHER") }],
    });
    let rent = tx(1, 20, "200", false);
    const lunch = tx(2, 21, "75.5", false);
    let favouriteReplies: Array<{ status?: number; body: Json }> = [];
    const calls = mockApi([
      { method: "GET", path: "/api/transactions/search", reply: () => ({ body: { items: [lunch, rent], page: 1, pageSize: 20, total: 2 } }) },
      { method: "PUT", path: "/api/transactions/1/favorite", reply: () => { rent = { ...rent, isFavorite: true, favoritedAt: "2026-11-29T01:00:00.000Z" }; return { body: rent }; } },
      { method: "DELETE", path: "/api/transactions/1/favorite", reply: () => { rent = { ...rent, isFavorite: false, favoritedAt: null }; return { status: 204, body: null }; } },
      { method: "PUT", path: "/api/transactions/2/favorite", reply: () => ({ status: 403, body: { error: "Transaction access is not allowed." } }) },
      { method: "GET", path: "/api/transactions/favorites", reply: () => favouriteReplies.shift()! },
    ]);
    const actor = await startSignedIn();
    await go(actor, "History");

    const addRent = await screen.findByRole("button", { name: "Add 2026-11-20 200.00 to favorites" });
    expect(addRent).toHaveAttribute("aria-pressed", "false");
    await actor.click(addRent);
    const removeRent = await screen.findByRole("button", { name: "Remove 2026-11-20 200.00 from favorites" });
    expect(removeRent).toHaveAttribute("aria-pressed", "true");
    expect(calls.filter((call) => call.method === "PUT" && call.url.pathname === "/api/transactions/1/favorite")).toHaveLength(1);

    await actor.click(screen.getByRole("button", { name: "Add 2026-11-21 75.50 to favorites" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Transaction access is not allowed.");
    expect(screen.getByRole("button", { name: "Add 2026-11-21 75.50 to favorites" })).toHaveAttribute("aria-pressed", "false");

    favouriteReplies = [{ body: { items: [rent], page: 1, pageSize: 20, total: 1 } }, { body: { items: [], page: 1, pageSize: 20, total: 0 } }];
    await actor.click(screen.getByRole("tab", { name: "Favorites" }));
    expect(screen.getByRole("tab", { name: "Favorites" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(calls.some((call) => call.url.pathname === "/api/transactions/favorites")).toBe(true));
    const favouritesCall = calls.find((call) => call.url.pathname === "/api/transactions/favorites")!;
    expect(Object.fromEntries(favouritesCall.url.searchParams)).toEqual({ page: "1", pageSize: "20" });
    expect(await screen.findByText("1 transaction")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Duplicate 2026-11-20 200.00" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /2026-11-21 75\.50/ })).not.toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: "Remove 2026-11-20 200.00 from favorites" }));
    expect(await screen.findByText("No favorites yet. Select the star on a transaction to add it.")).toBeInTheDocument();
    expect(calls.filter((call) => call.method === "DELETE" && call.url.pathname === "/api/transactions/1/favorite")).toHaveLength(1);

    await actor.click(screen.getByRole("tab", { name: "All" }));
    expect(await screen.findByText("2 transactions")).toBeInTheDocument();
  });

  it("TEST-108/109 duplicates a transaction as an editable draft, supports details and cancel, then saves once (AC-105-UI/106-UI)", async () => {
    const ref = (id: number, name: string, type: string, subtype: string) => ({ id, name, type, subtype });
    const original = {
      id: 41, formType: "PAYMENT_OR_CHARGE", totalAmount: "200", transactionDate: "2026-11-20T00:00:00.000Z",
      createdAt: "2026-11-20T01:00:00.000Z", updatedAt: "2026-11-20T01:00:00.000Z", note: "Weekly groceries",
      isFavorite: true, favoritedAt: "2026-11-21T01:00:00.000Z",
      sourceAccount: ref(1, "Bank", "CASH", "BANK"), receivingAccount: null,
      allocations: [
        { id: 411, allocationType: "EXPENSE", amount: "120", account: ref(6, "Dining", "EXPENSE", "OTHER") },
        { id: 412, allocationType: "EXPENSE", amount: "80", account: ref(7, "Groceries", "EXPENSE", "OTHER") },
      ],
    };
    const calls = mockApi([
      { method: "GET", path: "/api/transactions/search", reply: () => ({ body: { items: [original], page: 1, pageSize: 20, total: 1 } }) },
      { method: "GET", path: "/api/transactions/favorites", reply: () => ({ body: { items: [original], page: 1, pageSize: 20, total: 1 } }) },
      { method: "GET", path: "/api/transactions/41", reply: () => ({ body: original }) },
      { method: "POST", path: "/api/transactions/payment", reply: (body) => ({ status: 201, body: { ...original, id: 42, totalAmount: body.totalAmount } }) },
    ]);
    const actor = await startSignedIn();
    await go(actor, "History");

    await actor.click(await screen.findByRole("button", { name: "Details for 2026-11-20 200.00" }));
    const details = within(screen.getByRole("dialog", { name: "Transaction details" }));
    expect(details.getByText("Weekly groceries")).toBeInTheDocument();
    await actor.click(details.getByRole("button", { name: "Duplicate 2026-11-20 200.00" }));

    const today = new Date();
    const expectedToday = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    expect(await screen.findByRole("heading", { level: 1, name: "Record a transaction" })).toBeInTheDocument();
    expect(screen.getByText("Duplicating a transaction from 2026-11-20. Nothing is saved until you select Save.")).toBeInTheDocument();
    expect(screen.getByLabelText("Payment total amount")).toHaveValue("200");
    expect(screen.getByLabelText("Payment date")).toHaveValue(expectedToday);
    expect(screen.getByLabelText("Source account")).toHaveValue("1");
    expect(screen.getByLabelText("Line 1 account")).toHaveValue("6");
    expect(screen.getByLabelText("Line 1 amount")).toHaveValue("120");
    expect(screen.getByLabelText("Line 2 account")).toHaveValue("7");
    expect(screen.getByLabelText("Line 2 amount")).toHaveValue("80");
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Weekly groceries");
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await actor.click(screen.getByRole("button", { name: "Cancel duplicate" }));
    expect(screen.getByLabelText("Payment total amount")).toHaveValue("");
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await go(actor, "History");
    await actor.click(await screen.findByRole("button", { name: "Duplicate 2026-11-20 200.00" }));
    fireEvent.change(await screen.findByLabelText("Payment total amount"), { target: { value: "250" } });
    fireEvent.change(screen.getByLabelText("Line 1 amount"), { target: { value: "150" } });
    fireEvent.change(screen.getByLabelText("Line 2 amount"), { target: { value: "100" } });
    await actor.click(screen.getByRole("button", { name: "Record payment" }));
    await waitFor(() => expect(calls.filter((call) => call.method === "POST" && call.url.pathname === "/api/transactions/payment")).toHaveLength(1));
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      totalAmount: "250", date: expectedToday, sourceAccountId: 1, note: "Weekly groceries",
      allocations: [
        { accountId: 6, allocationType: "EXPENSE", amount: "150" },
        { accountId: 7, allocationType: "EXPENSE", amount: "100" },
      ],
    });
  });

  it("TEST-108 maps transfers and repayments to their matching Record tabs", async () => {
    const ref = (id: number, name: string, type: string, subtype: string) => ({ id, name, type, subtype });
    const transfer = {
      id: 51, formType: "PAYMENT_OR_CHARGE", totalAmount: "75", transactionDate: "2026-11-21T00:00:00.000Z",
      createdAt: "2026-11-21T01:00:00.000Z", note: "Move funds", sourceAccount: ref(1, "Bank", "CASH", "BANK"), receivingAccount: null,
      allocations: [{ id: 511, allocationType: "TRANSFER", amount: "75", account: ref(2, "Wallet", "CASH", "WALLET") }],
    };
    const mixedTransfer = {
      ...transfer, id: 52, totalAmount: "100", note: "Move and spend",
      allocations: [
        { id: 521, allocationType: "TRANSFER", amount: "60", account: ref(2, "Wallet", "CASH", "WALLET") },
        { id: 522, allocationType: "EXPENSE", amount: "40", account: ref(6, "Dining", "EXPENSE", "OTHER") },
      ],
    };
    const repayment = {
      ...transfer, id: 53, totalAmount: "25", note: "Card payment",
      allocations: [{ id: 521, allocationType: "REPAYMENT", amount: "25", account: ref(3, "Credit card", "LOAN_TAKEN", "CREDIT_CARD") }],
    };
    const calls = mockApi([
      { method: "GET", path: "/api/transactions/search", reply: () => ({ body: { items: [transfer, mixedTransfer, repayment], page: 1, pageSize: 20, total: 3 } }) },
      { method: "GET", path: "/api/transactions/51", reply: () => ({ body: transfer }) },
      { method: "GET", path: "/api/transactions/52", reply: () => ({ body: mixedTransfer }) },
      { method: "GET", path: "/api/transactions/53", reply: () => ({ body: repayment }) },
      { method: "POST", path: "/api/transactions/payment", reply: (body) => ({ status: 201, body: { ...mixedTransfer, id: 54, totalAmount: body.totalAmount } }) },
    ]);
    const actor = await startSignedIn();
    await go(actor, "History");

    await actor.click(await screen.findByRole("button", { name: "Duplicate 2026-11-21 75.00" }));
    expect(await screen.findByRole("tab", { name: "Transfer" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("From account")).toHaveValue("1");
    expect(screen.getByLabelText("To account")).toHaveValue("2");
    await actor.click(screen.getByRole("button", { name: "Cancel duplicate" }));

    await go(actor, "History");
    await actor.click(await screen.findByRole("button", { name: "Duplicate 2026-11-21 100.00" }));
    expect(await screen.findByRole("tab", { name: "Transfer" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Line 1 type")).toHaveValue("TRANSFER");
    expect(screen.getByLabelText("Line 1 account")).toHaveValue("2");
    expect(screen.getByLabelText("Line 2 type")).toHaveValue("EXPENSE");
    expect(screen.getByLabelText("Line 2 account")).toHaveValue("6");
    await actor.click(screen.getByRole("button", { name: "Record payment" }));
    await waitFor(() => expect(calls.filter((call) => call.method === "POST" && call.url.pathname === "/api/transactions/payment")).toHaveLength(1));
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      totalAmount: "100", date: expect.any(String), sourceAccountId: 1,
      allocations: [
        { accountId: 2, allocationType: "TRANSFER", amount: "60" },
        { accountId: 6, allocationType: "EXPENSE", amount: "40" },
      ],
    });

    await go(actor, "History");
    await actor.click(await screen.findByRole("button", { name: "Duplicate 2026-11-21 25.00" }));
    expect(await screen.findByRole("tab", { name: "Repay" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Repayment amount")).toHaveValue("25");
    expect(screen.getByLabelText("Loan-taken destination")).toHaveValue("3");
    expect(calls.filter((call) => call.method === "GET" && /^\/api\/transactions\/\d+$/.test(call.url.pathname))).toHaveLength(3);
  });

  it("TEST-108 duplicates a receive transaction into its matching form with the receiving account, line, and note", async () => {
    const ref = (id: number, name: string, type: string, subtype: string) => ({ id, name, type, subtype });
    const received = {
      id: 71, formType: "RECEIVE_MONEY", totalAmount: "300", transactionDate: "2026-11-23T00:00:00.000Z",
      createdAt: "2026-11-23T01:00:00.000Z", note: "Monthly salary", sourceAccount: null,
      receivingAccount: ref(1, "Bank", "CASH", "BANK"),
      allocations: [{ id: 711, allocationType: "INCOME", amount: "300", account: ref(8, "Salary", "INCOME", "OTHER") }],
    };
    const calls = mockApi([
      { method: "GET", path: "/api/transactions/search", reply: () => ({ body: { items: [received], page: 1, pageSize: 20, total: 1 } }) },
      { method: "GET", path: "/api/transactions/71", reply: () => ({ body: received }) },
      { method: "POST", path: "/api/transactions/receive", reply: (body) => ({ status: 201, body: { ...received, id: 72, totalAmount: body.totalAmount } }) },
    ]);
    const actor = await startSignedIn();
    await go(actor, "History");
    await actor.click(await screen.findByRole("button", { name: "Duplicate 2026-11-23 300.00" }));
    expect(await screen.findByRole("tab", { name: "Receive" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Amount")).toHaveValue("300");
    expect(screen.getByLabelText("Receiving account")).toHaveValue("1");
    expect(screen.getByLabelText("Line 1 account")).toHaveValue("8");
    expect(screen.getByLabelText("Line 1 amount")).toHaveValue("300");
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Monthly salary");
    await actor.click(screen.getByRole("button", { name: "Record received money" }));
    await waitFor(() => expect(calls.filter((call) => call.method === "POST" && call.url.pathname === "/api/transactions/receive")).toHaveLength(1));
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      totalAmount: "300", date: expect.any(String), receivingAccountId: 1, note: "Monthly salary",
      allocations: [{ accountId: 8, allocationType: "INCOME", amount: "300" }],
    });
  });

  it("TEST-110 clears an archived account from the duplicate draft and shows the required hint (AC-107-UI)", async () => {
    const ref = (id: number, name: string, type: string, subtype: string) => ({ id, name, type, subtype });
    const original = {
      id: 61, formType: "PAYMENT_OR_CHARGE", totalAmount: "50", transactionDate: "2026-11-22T00:00:00.000Z",
      createdAt: "2026-11-22T01:00:00.000Z", note: null, sourceAccount: ref(1, "Bank", "CASH", "BANK"), receivingAccount: null,
      allocations: [{ id: 611, allocationType: "EXPENSE", amount: "50", account: ref(66, "Archived dining", "EXPENSE", "OTHER") }],
    };
    mockApi([
      { method: "GET", path: "/api/transactions/search", reply: () => ({ body: { items: [original], page: 1, pageSize: 20, total: 1 } }) },
      { method: "GET", path: "/api/transactions/61", reply: () => ({ body: original }) },
    ]);
    const actor = await startSignedIn();
    await go(actor, "History");
    await actor.click(await screen.findByRole("button", { name: "Duplicate 2026-11-22 50.00" }));

    const lineAccount = await screen.findByLabelText("Line 1 account");
    expect(lineAccount).toHaveValue("");
    expect(within(lineAccount).getByRole("option", { name: "Choose an account (the original is archived)." })).toBeInTheDocument();
  });

  it("TEST-122 shows the success message after a duplicate is saved and clears it on leaving Record (AC-119-UI, FUF-01)", async () => {
    const ref = (id: number, name: string, type: string, subtype: string) => ({ id, name, type, subtype });
    const payment = {
      id: 87, formType: "PAYMENT_OR_CHARGE", totalAmount: "120", transactionDate: "2026-12-02T00:00:00.000Z",
      createdAt: "2026-12-02T01:00:00.000Z", updatedAt: "2026-12-02T01:00:00.000Z", note: "Morning coffee",
      isFavorite: true, favoritedAt: "2026-12-02T02:00:00.000Z",
      sourceAccount: ref(1, "Bank", "CASH", "BANK"), receivingAccount: null,
      allocations: [{ id: 871, allocationType: "EXPENSE", amount: "120", account: ref(6, "Dining", "EXPENSE", "OTHER") }],
    };
    const transfer = {
      id: 88, formType: "PAYMENT_OR_CHARGE", totalAmount: "300", transactionDate: "2026-12-03T00:00:00.000Z",
      createdAt: "2026-12-03T01:00:00.000Z", updatedAt: "2026-12-03T01:00:00.000Z", note: null,
      isFavorite: false, favoritedAt: null,
      sourceAccount: ref(1, "Bank", "CASH", "BANK"), receivingAccount: null,
      allocations: [{ id: 881, allocationType: "TRANSFER", amount: "300", account: ref(2, "Wallet", "CASH", "WALLET") }],
    };
    const calls = mockApi([
      { method: "GET", path: "/api/transactions/search", reply: () => ({ body: { items: [transfer, payment], page: 1, pageSize: 20, total: 2 } }) },
      { method: "GET", path: "/api/transactions/87", reply: () => ({ body: payment }) },
      { method: "GET", path: "/api/transactions/88", reply: () => ({ body: transfer }) },
      { method: "POST", path: "/api/transactions/payment", reply: (body) => ({ status: 201, body: { ...payment, id: 91, totalAmount: body.totalAmount, isFavorite: false } }) },
      { method: "POST", path: "/api/transactions/transfer", reply: (body) => ({ status: 201, body: { ...transfer, id: 92, totalAmount: body.totalAmount } }) },
    ]);
    const actor = await startSignedIn();

    await go(actor, "History");
    await actor.click(await screen.findByRole("button", { name: "Duplicate 2026-12-02 120.00" }));
    fireEvent.change(await screen.findByLabelText("Payment total amount"), { target: { value: "130" } });
    fireEvent.change(screen.getByLabelText("Line 1 amount"), { target: { value: "130" } });
    await actor.click(screen.getByRole("button", { name: "Record payment" }));
    await waitFor(() => expect(calls.filter((call) => call.method === "POST" && call.url.pathname === "/api/transactions/payment")).toHaveLength(1));
    expect(await screen.findByText("Payment recorded successfully.")).toBeInTheDocument();
    expect(screen.queryByText(/^Duplicating a transaction from/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Payment total amount")).toHaveValue("");

    await go(actor, "History");
    await actor.click(await screen.findByRole("button", { name: "Duplicate 2026-12-03 300.00" }));
    expect(await screen.findByRole("tab", { name: "Transfer", selected: true })).toBeInTheDocument();
    expect(screen.queryByText("Payment recorded successfully.")).not.toBeInTheDocument();
    await actor.click(screen.getByRole("button", { name: "Record transfer" }));
    await waitFor(() => expect(calls.filter((call) => call.method === "POST" && call.url.pathname === "/api/transactions/transfer")).toHaveLength(1));
    expect(await screen.findByText("Transfer recorded successfully.")).toBeInTheDocument();
    expect(screen.queryByText(/^Duplicating a transaction from/)).not.toBeInTheDocument();
    await actor.click(screen.getByRole("tab", { name: "Payment" }));
    await actor.click(screen.getByRole("tab", { name: "Transfer" }));
    expect(screen.queryByText("Transfer recorded successfully.")).not.toBeInTheDocument();

    const nav = within(screen.getByRole("navigation", { name: "Main" }));
    await actor.click(nav.getByRole("button", { name: "Overview" }));
    await screen.findByRole("heading", { level: 1, name: "Welcome, Demo User" });
    await actor.click(nav.getByRole("button", { name: "Record" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Record a transaction" })).toBeInTheDocument();
    expect(screen.queryByText("Transfer recorded successfully.")).not.toBeInTheDocument();
    expect(screen.queryByText("Payment recorded successfully.")).not.toBeInTheDocument();
  });
});
