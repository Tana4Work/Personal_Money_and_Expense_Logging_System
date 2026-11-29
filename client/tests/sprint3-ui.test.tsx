import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.js";

// Sprint 3 UI acceptance criteria (docs/sprints/sprint-3/). TEST-100 AC-97-UI (F-15 Reports screen),
// TEST-107 AC-104-UI (F-16 favourites in History).

type Json = Record<string, unknown> | unknown[] | null;
type Route = { method: string; path: string | RegExp; reply: (body: any, url: URL) => { status?: number; body?: Json } };
type Call = { method: string; url: URL; body: any };

const user = { id: 1, name: "Demo User", email: "demo.user@money.local", role: "USER" };
const account = (id: number, name: string, type: string, subtype: string) => ({
  id, name, type, subtype, openingBalance: "0", openingBalanceDate: null, archivedAt: null, createdAt: "2026-11-01T00:00:00.000Z",
});
const baseAccounts = () => [
  account(1, "Bank", "CASH", "BANK"),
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
    await actor.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(categoryCalls()).toHaveLength(2));
    expect(Object.fromEntries(categoryCalls()[1].url.searchParams)).toEqual({ from: "2026-11-01", to: "2026-11-30" });

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-30" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-01" } });
    await actor.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The start date must not be after the end date.");
    expect(screen.queryByRole("region", { name: "Spending by category" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-10-31" } });
    await actor.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("No income or spending in this period.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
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
    expect(screen.queryByRole("button", { name: /2026-11-21 75\.50/ })).not.toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: "Remove 2026-11-20 200.00 from favorites" }));
    expect(await screen.findByText("No favorites yet. Select the star on a transaction to add it.")).toBeInTheDocument();
    expect(calls.filter((call) => call.method === "DELETE" && call.url.pathname === "/api/transactions/1/favorite")).toHaveLength(1);

    await actor.click(screen.getByRole("tab", { name: "All" }));
    expect(await screen.findByText("2 transactions")).toBeInTheDocument();
  });
});
