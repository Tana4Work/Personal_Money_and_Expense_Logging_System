import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccountSubtype, AccountType, AllocationType, TransactionFormType, UserRole } from "@prisma/client";
import request from "supertest";
import { app } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { getPrisma } from "../src/prisma.js";

// F-18 monthly income and expense reports: TEST-114 to TEST-119.
const prisma = getPrisma();
const password = "F18TestPassword123!";
const emails = { user: "f18.user@test.local", other: "f18.other@test.local", admin: "f18.admin@test.local" };
const ids: Record<string, number> = {};
let userId: number;
let otherExpenseId: number;
let incomeId: number;
let expenseId: number;
let bankId: number;
let walletId: number;

async function cleanupFixture() {
  const users = await prisma.user.findMany({ where: { email: { in: Object.values(emails) } }, select: { id: true } });
  const userIds = users.map(({ id }) => id);
  if (!userIds.length) return;
  await prisma.transaction.deleteMany({ where: { ownerUserId: { in: userIds } } });
  await prisma.account.deleteMany({ where: { ownerUserId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

async function addTransaction(ownerUserId: number, date: string, allocationType: AllocationType, amount: string, accountId: number, formType: TransactionFormType = TransactionFormType.PAYMENT_OR_CHARGE) {
  const transaction = await prisma.transaction.create({
    data: {
      ownerUserId, formType, sourceAccountId: formType === TransactionFormType.PAYMENT_OR_CHARGE ? bankId : null,
      receivingAccountId: formType === TransactionFormType.RECEIVE_MONEY ? bankId : null,
      totalAmount: amount, transactionDate: new Date(`${date}T00:00:00.000Z`),
      allocations: { create: [{ accountId, allocationType, amount }] },
    },
  });
  return transaction.id;
}

beforeAll(async () => {
  await cleanupFixture();
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({ data: { name: "F18 User", email: emails.user, passwordHash, role: UserRole.USER } });
  userId = user.id;
  const other = await prisma.user.create({ data: { name: "F18 Other", email: emails.other, passwordHash, role: UserRole.USER } });
  await prisma.user.create({ data: { name: "F18 Administrator", email: emails.admin, passwordHash, role: UserRole.ADMINISTRATOR } });
  const makeAccount = (owner: number, name: string, type: AccountType, subtype: AccountSubtype) =>
    prisma.account.create({ data: { ownerUserId: owner, name, type, subtype } }).then(({ id }) => id);
  bankId = await makeAccount(user.id, "Bank", AccountType.CASH, AccountSubtype.BANK);
  walletId = await makeAccount(user.id, "Wallet", AccountType.CASH, AccountSubtype.WALLET);
  incomeId = await makeAccount(user.id, "Salary", AccountType.INCOME, AccountSubtype.OTHER);
  expenseId = await makeAccount(user.id, "Dining", AccountType.EXPENSE, AccountSubtype.OTHER);
  otherExpenseId = await makeAccount(other.id, "Other expense", AccountType.EXPENSE, AccountSubtype.OTHER);

  await addTransaction(user.id, "2026-10-15", AllocationType.INCOME, "30000.00", incomeId, TransactionFormType.RECEIVE_MONEY);
  await addTransaction(user.id, "2026-10-16", AllocationType.EXPENSE, "12500.00", expenseId);
  await addTransaction(user.id, "2026-11-15", AllocationType.INCOME, "30000.00", incomeId, TransactionFormType.RECEIVE_MONEY);
  await addTransaction(user.id, "2026-11-16", AllocationType.EXPENSE, "2000.00", expenseId);
  ids.moved = await addTransaction(user.id, "2026-10-31", AllocationType.EXPENSE, "500.00", expenseId);
  await addTransaction(user.id, "2026-12-10", AllocationType.INCOME, "200.00", incomeId, TransactionFormType.RECEIVE_MONEY);
  await addTransaction(user.id, "2026-12-11", AllocationType.EXPENSE, "500.00", expenseId);
  await addTransaction(user.id, "2026-10-20", AllocationType.TRANSFER, "800.00", walletId);
  await addTransaction(user.id, "2026-10-21", AllocationType.BORROWING, "800.00", walletId, TransactionFormType.RECEIVE_MONEY);
  await addTransaction(user.id, "2026-10-22", AllocationType.REPAYMENT, "800.00", walletId);
  await addTransaction(user.id, "2026-10-23", AllocationType.LOAN_GIVEN, "800.00", walletId);
  await prisma.account.update({ where: { id: bankId }, data: { openingBalance: "9000.00", openingBalanceDate: new Date("2026-10-01T00:00:00.000Z") } });
  await addTransaction(other.id, "2026-10-16", AllocationType.EXPENSE, "99999.00", otherExpenseId);
});

afterAll(async () => { await cleanupFixture(); await prisma.$disconnect(); });

async function login(email: string) {
  const response = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return response.body.token as string;
}
function report(token: string | null, query: string) {
  const call = request(app).get(`/api/summaries/report${query ? `?${query}` : ""}`);
  return token ? call.set("Authorization", `Bearer ${token}`) : call;
}

describe("F-18 monthly income and expense reports", () => {
  it("TEST-114 returns every month and matching month and range totals", async () => {
    const token = await login(emails.user);
    const response = await report(token, "from=2026-09&to=2026-11").expect(200);
    expect(response.body).toMatchObject({ from: "2026-09", to: "2026-11" });
    expect(response.body.months).toEqual([
      { month: "2026-09", income: "0", expenses: "0", net: "0" },
      { month: "2026-10", income: "30000", expenses: "13000", net: "17000" },
      { month: "2026-11", income: "30000", expenses: "2000", net: "28000" },
    ]);
    expect(response.body.totals).toEqual({ income: "60000", expenses: "15000", net: "45000" });
    expect(response.body.categories).toContainEqual({ accountId: expenseId, name: "Dining", type: "EXPENSE", archived: false, total: "15000" });
  });

  it("TEST-115 allows negative net and TEST-116 excludes non-income/expense lines and opening balances", async () => {
    const token = await login(emails.user);
    const december = await report(token, "from=2026-12&to=2026-12").expect(200);
    expect(december.body.months).toEqual([{ month: "2026-12", income: "200", expenses: "500", net: "-300" }]);
    const october = await report(token, "from=2026-10&to=2026-10").expect(200);
    expect(october.body.months[0]).toMatchObject({ income: "30000", expenses: "13000", net: "17000" });
    expect(october.body.totals.income).not.toContain("9000");
  });

  it("TEST-117 moves a corrected transaction to its new calendar month", async () => {
    const token = await login(emails.user);
    await request(app).patch(`/api/transactions/${ids.moved}`).set("Authorization", `Bearer ${token}`).send({
      totalAmount: "500.00", date: "2026-11-01", sourceAccountId: bankId,
      allocations: [{ accountId: expenseId, allocationType: "EXPENSE", amount: "500.00" }],
    }).expect(200);
    const response = await report(token, "from=2026-10&to=2026-11").expect(200);
    expect(response.body.months.map((month: { expenses: string }) => month.expenses)).toEqual(["12500", "2500"]);
  });

  it("TEST-118 validates parameters and accepts 24 inclusive months but rejects 25", async () => {
    const token = await login(emails.user);
    const cases: Array<[string, string]> = [
      ["to=2026-11", "Invalid report parameter: from."],
      ["from=2026-11", "Invalid report parameter: to."],
      ["from=2026-13&to=2026-11", "Invalid report parameter: from."],
      ["from=2026-11&from=2026-10&to=2026-11", "Invalid report parameter: from."],
      ["from=2026-11&to=2026-10", "The start month must not be after the end month."],
      ["from=2025-01&to=2027-01", "A report can cover at most 24 months."],
    ];
    for (const [query, error] of cases) expect((await report(token, query).expect(400)).body).toEqual({ error });
    expect((await report(token, "from=2025-01&to=2026-12").expect(200)).body.months).toHaveLength(24);
  });

  it("TEST-119 isolates users, denies Administrators and requires a session", async () => {
    const token = await login(emails.user);
    const own = await report(token, "from=2026-10&to=2026-10").expect(200);
    expect(own.body.categories.some((category: { accountId: number }) => category.accountId === otherExpenseId)).toBe(false);
    expect(own.body.totals.expenses).toBe("12500");
    const adminToken = await login(emails.admin);
    await report(adminToken, "from=2026-10&to=2026-10").expect(403);
    await report(null, "from=2026-10&to=2026-10").expect(401);
  });
});
