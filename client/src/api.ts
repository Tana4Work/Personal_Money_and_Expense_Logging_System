export type Role = "USER" | "ADMINISTRATOR";
export type SafeUser = { id: number; name: string; email: string; role: Role };
export type AdminUser = { id: number; name: string; email: string; role: Role; enabled: boolean; createdAt: string };
export type AccountType = "CASH" | "LOAN_GIVEN" | "LOAN_TAKEN" | "INCOME" | "EXPENSE";
export type AccountSubtype = "BANK" | "WALLET" | "CREDIT_CARD" | "OTHER";
export type Account = {
  id: number; name: string; type: AccountType; subtype: AccountSubtype; openingBalance: string;
  openingBalanceDate: string | null; archivedAt?: string | null; createdAt: string;
};
export type AccountRef = Pick<Account, "id" | "name" | "type" | "subtype">;
export type AllocationType = "INCOME" | "EXPENSE" | "REPAYMENT" | "LOAN_GIVEN" | "BORROWING" | "TRANSFER";
export type TransactionAllocation = { id: number; allocationType: AllocationType; amount: string; account: AccountRef };
export type FormType = "PAYMENT_OR_CHARGE" | "RECEIVE_MONEY";
export type MoneyTransaction = {
  id: number; formType: FormType; totalAmount: string; transactionDate: string; createdAt: string;
  updatedAt?: string; note?: string | null; isFavorite?: boolean; favoritedAt?: string | null;
  sourceAccount: AccountRef | null; receivingAccount: AccountRef | null;
  allocations: TransactionAllocation[];
};
export type FinancialSummary = { income: string; expenses: string; loansGivenOutstanding?: string; loansTakenOutstanding?: string };
export type AccountBalances = { accounts: Array<{ accountId: number; balance: string }> };
export type CategoryTotal = { accountId: number; name: string; type: "INCOME" | "EXPENSE"; archived: boolean; total: string };
export type CategorySummary = { from: string; to: string; income: string; expenses: string; categories: CategoryTotal[] };
export type MonthlyReport = {
  from: string; to: string;
  months: Array<{ month: string; income: string; expenses: string; net: string }>;
  totals: { income: string; expenses: string; net: string };
  categories: CategoryTotal[];
};
export type AllocationInput = { accountId: number; allocationType: AllocationType; amount: string };
export type PaymentBody = { totalAmount: string; date: string; sourceAccountId: number; allocations: AllocationInput[]; note?: string };
export type ReceiveBody = { totalAmount: string; date: string; receivingAccountId: number; allocations: AllocationInput[]; note?: string };
export type TransferBody = { totalAmount: string; date: string; sourceAccountId: number; receivingAccountId: number; note?: string };
export type RepaymentBody = TransferBody;
export type SearchFilters = {
  from?: string; to?: string; accountId?: string; formType?: string; allocationType?: string;
  minAmount?: string; maxAmount?: string; q?: string;
};
export type SearchPage = { items: MoneyTransaction[]; page: number; pageSize: number; total: number };

const API_URL = import.meta.env.VITE_API_URL ?? "";

async function request<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? "The request could not be completed.");
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

const send = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export function login(email: string, password: string) {
  return request<{ token: string; expiresAt: string; user: SafeUser }>("/api/auth/login", undefined, send("POST", { email, password }));
}
export function register(name: string, email: string, password: string) {
  return request<{ user: SafeUser }>("/api/auth/register", undefined, send("POST", { name, email, password }));
}
export function logout(token: string) { return request<void>("/api/auth/logout", token, send("POST")); }
export function getCurrentUser(token: string) { return request<{ user: SafeUser }>("/api/auth/me", token); }

export function getAccounts(token: string, includeArchived = false) {
  return request<Account[]>(includeArchived ? "/api/accounts?includeArchived=true" : "/api/accounts", token);
}
export function createAccount(token: string, name: string, type: AccountType, subtype: AccountSubtype) {
  return request<Account>("/api/accounts", token, send("POST", { name, type, subtype }));
}
export function renameAccount(token: string, accountId: number, name: string) {
  return request<Account>(`/api/accounts/${accountId}`, token, send("PATCH", { name }));
}
export function archiveAccount(token: string, accountId: number) { return request<Account>(`/api/accounts/${accountId}/archive`, token, send("POST")); }
export function restoreAccount(token: string, accountId: number) { return request<Account>(`/api/accounts/${accountId}/restore`, token, send("POST")); }
export function deleteAccount(token: string, accountId: number) { return request<void>(`/api/accounts/${accountId}`, token, send("DELETE")); }
export function recordOpeningBalance(token: string, accountId: number, amount: string, date: string) {
  return request<Account>(`/api/accounts/${accountId}/opening-balance`, token, send("POST", { amount, date }));
}

export function recordPayment(token: string, body: PaymentBody) { return request<MoneyTransaction>("/api/transactions/payment", token, send("POST", body)); }
export function recordReceivedMoney(token: string, body: ReceiveBody) { return request<MoneyTransaction>("/api/transactions/receive", token, send("POST", body)); }
export function recordTransfer(token: string, body: TransferBody) { return request<MoneyTransaction>("/api/transactions/transfer", token, send("POST", body)); }
export function recordRepayment(token: string, body: RepaymentBody) { return request<MoneyTransaction>("/api/transactions/repayment", token, send("POST", body)); }
export function updateTransaction(token: string, transactionId: number, body: PaymentBody | ReceiveBody) {
  return request<MoneyTransaction>(`/api/transactions/${transactionId}`, token, send("PATCH", body));
}
export function deleteTransaction(token: string, transactionId: number) { return request<void>(`/api/transactions/${transactionId}`, token, send("DELETE")); }

export function getTransactions(token: string) { return request<MoneyTransaction[]>("/api/transactions", token); }
export function getTransaction(token: string, transactionId: number) {
  return request<MoneyTransaction>(`/api/transactions/${transactionId}`, token);
}
export function searchTransactions(token: string, filters: SearchFilters, page: number, pageSize = 20) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    const text = (value ?? "").trim();
    if (!text) continue;
    // F-14 review note: the API rejects a zero minimum, so an empty or zero amount bound means "no bound".
    if ((name === "minAmount" || name === "maxAmount") && Number(text) === 0) continue;
    params.set(name, text);
  }
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  return request<SearchPage>(`/api/transactions/search?${params.toString()}`, token);
}
// F-16 favourites (docs/sprints/sprint-3/F-16-favorites.md).
export function markFavorite(token: string, transactionId: number) {
  return request<MoneyTransaction>(`/api/transactions/${transactionId}/favorite`, token, { method: "PUT" });
}
export function unmarkFavorite(token: string, transactionId: number) {
  return request<null>(`/api/transactions/${transactionId}/favorite`, token, { method: "DELETE" });
}
export function getFavorites(token: string, page = 1, pageSize = 20) {
  return request<SearchPage>(`/api/transactions/favorites?${new URLSearchParams({ page: String(page), pageSize: String(pageSize) }).toString()}`, token);
}
export function getFinancialSummary(token: string) { return request<FinancialSummary>("/api/summaries", token); }
export function getAccountBalances(token: string) { return request<AccountBalances>("/api/summaries/balances", token); }
export function getCategorySummary(token: string, from: string, to: string) {
  return request<CategorySummary>(`/api/summaries/categories?${new URLSearchParams({ from, to }).toString()}`, token);
}
export function getMonthlyReport(token: string, from: string, to: string) {
  return request<MonthlyReport>(`/api/summaries/report?${new URLSearchParams({ from, to }).toString()}`, token);
}
export function getAdminUsers(token: string) { return request<AdminUser[]>("/api/admin/users", token); }
export function setUserEnabled(token: string, userId: number, enabled: boolean) {
  return request<AdminUser>(`/api/admin/users/${userId}/status`, token, send("PATCH", { enabled }));
}
