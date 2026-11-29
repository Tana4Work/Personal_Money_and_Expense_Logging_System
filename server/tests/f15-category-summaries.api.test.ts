import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccountSubtype, AccountType, AllocationType, TransactionFormType, UserRole } from "@prisma/client";
import request from "supertest";
import { app } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { getPrisma } from "../src/prisma.js";

// F-15 Category spending summaries: TEST-93 to TEST-99 (docs/sprints/sprint-3/F-15-category-summaries.md)

const prisma = getPrisma();
const password = "F15TestPassword123!";
const emails = { user: "f15.user@test.local", otherUser: "f15.other-user@test.local", admin: "f15.admin@test.local" };

type AccountKey = "bank" | "wallet" | "card" | "loanFromMom" | "loanToSom" | "dining" | "groceries" | "transport" | "oldGym" | "oldClub" | "salary";
type Spec = {
  key: string;
  date: string;
  form: TransactionFormType;
  source?: AccountKey;
  receiving?: AccountKey;
  lines: Array<[AccountKey, AllocationType, string]>;
};

const P = TransactionFormType.PAYMENT_OR_CHARGE;
const R = TransactionFormType.RECEIVE_MONEY;
const { EXPENSE, INCOME, TRANSFER, LOAN_GIVEN, REPAYMENT, BORROWING } = AllocationType;

// The Sprint 1 journey (4–6 Nov) plus every non-income/expense line type (6–9 Nov), an archived category with
// a line (10 Nov), lines on both November edge days, and lines one day outside November on each side.
const specs: Spec[] = [
  { key: "salary", date: "2026-11-04", form: R, receiving: "bank", lines: [["salary", INCOME, "30000.00"]] },
  { key: "purchase", date: "2026-11-05", form: P, source: "card", lines: [["dining", EXPENSE, "800.00"], ["groceries", EXPENSE, "1200.00"]] },
  { key: "repayment", date: "2026-11-06", form: P, source: "bank", receiving: "card", lines: [["card", REPAYMENT, "2000.00"]] },
  { key: "transfer", date: "2026-11-07", form: P, source: "bank", receiving: "wallet", lines: [["wallet", TRANSFER, "300.00"]] },
  { key: "borrowing", date: "2026-11-08", form: R, receiving: "wallet", lines: [["loanFromMom", BORROWING, "1000.00"]] },
  { key: "loanGiven", date: "2026-11-09", form: P, source: "bank", lines: [["loanToSom", LOAN_GIVEN, "500.00"]] },
  { key: "oldGym", date: "2026-11-10", form: P, source: "bank", lines: [["oldGym", EXPENSE, "50.00"]] },
  { key: "firstDay", date: "2026-11-01", form: P, source: "wallet", lines: [["dining", EXPENSE, "100.00"]] },
  { key: "lastDay", date: "2026-11-30", form: P, source: "wallet", lines: [["groceries", EXPENSE, "70.00"]] },
  { key: "dayBefore", date: "2026-10-31", form: P, source: "bank", lines: [["dining", EXPENSE, "999.00"]] },
  { key: "dayAfter", date: "2026-12-01", form: P, source: "bank", lines: [["dining", EXPENSE, "999.00"]] },
];

let accounts: Record<AccountKey, number>;
const ids: Record<string, number> = {};
let otherDiningId: number;

async function cleanupFixture() {
  const users = await prisma.user.findMany({ where: { email: { in: Object.values(emails) } }, select: { id: true } });
  const userIds = users.map(({ id }) => id);
  if (userIds.length === 0) return;
  await prisma.transaction.deleteMany({ where: { ownerUserId: { in: userIds } } });
  await prisma.account.deleteMany({ where: { ownerUserId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

beforeAll(async () => {
  await cleanupFixture();
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({ data: { name: "F15 User", email: emails.user, passwordHash, role: UserRole.USER } });
  const otherUser = await prisma.user.create({ data: { name: "F15 Other User", email: emails.otherUser, passwordHash, role: UserRole.USER } });
  await prisma.user.create({ data: { name: "F15 Administrator", email: emails.admin, passwordHash, role: UserRole.ADMINISTRATOR } });

  const make = (ownerUserId: number, name: string, type: AccountType, subtype: AccountSubtype, extra: { openingBalance?: string } = {}) =>
    prisma.account.create({ data: { ownerUserId, name, type, subtype, ...extra } }).then(({ id }) => id);
  accounts = {
    bank: await make(user.id, "Bank", AccountType.CASH, AccountSubtype.BANK, { openingBalance: "50000.00" }),
    wallet: await make(user.id, "Wallet", AccountType.CASH, AccountSubtype.WALLET),
    card: await make(user.id, "Credit card", AccountType.LOAN_TAKEN, AccountSubtype.CREDIT_CARD),
    loanFromMom: await make(user.id, "Loan from Mom", AccountType.LOAN_TAKEN, AccountSubtype.OTHER),
    loanToSom: await make(user.id, "Loan to Som", AccountType.LOAN_GIVEN, AccountSubtype.OTHER),
    dining: await make(user.id, "Dining", AccountType.EXPENSE, AccountSubtype.OTHER),
    groceries: await make(user.id, "Groceries", AccountType.EXPENSE, AccountSubtype.OTHER),
    transport: await make(user.id, "Transport", AccountType.EXPENSE, AccountSubtype.OTHER),
    oldGym: await make(user.id, "Old Gym", AccountType.EXPENSE, AccountSubtype.OTHER),
    oldClub: await make(user.id, "Old Club", AccountType.EXPENSE, AccountSubtype.OTHER),
    salary: await make(user.id, "Salary", AccountType.INCOME, AccountSubtype.OTHER),
  };

  // Summaries only read stored rows, so the fixture is inserted directly; the categories are archived afterwards.
  for (const spec of specs) {
    const total = spec.lines.reduce((sum, [, , amount]) => sum + Number(amount), 0);
    const row = await prisma.transaction.create({
      data: {
        ownerUserId: user.id,
        formType: spec.form,
        sourceAccountId: spec.source ? accounts[spec.source] : null,
        receivingAccountId: spec.receiving ? accounts[spec.receiving] : null,
        totalAmount: total.toFixed(2),
        transactionDate: new Date(`${spec.date}T00:00:00.000Z`),
        allocations: { create: spec.lines.map(([key, allocationType, amount]) => ({ accountId: accounts[key], allocationType, amount })) },
      },
    });
    ids[spec.key] = row.id;
  }
  await prisma.account.updateMany({ where: { id: { in: [accounts.oldGym, accounts.oldClub] } }, data: { archivedAt: new Date("2026-11-20T00:00:00.000Z") } });

  const otherBank = await make(otherUser.id, "Other bank", AccountType.CASH, AccountSubtype.BANK);
  otherDiningId = await make(otherUser.id, "Other dining", AccountType.EXPENSE, AccountSubtype.OTHER);
  await prisma.transaction.create({
    data: {
      ownerUserId: otherUser.id, formType: P, sourceAccountId: otherBank, totalAmount: "5000.00",
      transactionDate: new Date("2026-11-05T00:00:00.000Z"),
      allocations: { create: [{ accountId: otherDiningId, allocationType: EXPENSE, amount: "5000.00" }] },
    },
  });
});

afterAll(async () => {
  await cleanupFixture();
  await prisma.$disconnect();
});

async function login(email: string) {
  const response = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return response.body.token as string;
}

function categories(token: string | null, query: string) {
  const call = request(app).get(`/api/summaries/categories${query ? `?${query}` : ""}`);
  return token ? call.set("Authorization", `Bearer ${token}`) : call;
}

type Category = { accountId: number; name: string; type: string; archived: boolean; total: string };
const totalsByName = (list: Category[]) => Object.fromEntries(list.map((category) => [category.name, category.total]));

describe("F-15 category spending summaries", () => {
  it("TEST-93 totals each category for the Sprint 1 journey (AC-90)", async () => {
    const token = await login(emails.user);
    const response = await categories(token, "from=2026-11-04&to=2026-11-05").expect(200);

    expect(response.body).toMatchObject({ from: "2026-11-04", to: "2026-11-05", income: "30000", expenses: "2000" });
    expect(totalsByName(response.body.categories)).toMatchObject({ Groceries: "1200", Dining: "800", Salary: "30000" });
    expect(response.body.categories[0]).toEqual({ accountId: accounts.groceries, name: "Groceries", type: "EXPENSE", archived: false, total: "1200" });
  });

  it("TEST-94 includes lines on both edge days and excludes lines one day outside (AC-91)", async () => {
    const token = await login(emails.user);
    const november = await categories(token, "from=2026-11-01&to=2026-11-30").expect(200);
    expect(totalsByName(november.body.categories)).toMatchObject({ Dining: "900", Groceries: "1270" });
    expect(november.body.expenses).toBe("2220");

    const inner = await categories(token, "from=2026-11-02&to=2026-11-29").expect(200);
    expect(totalsByName(inner.body.categories)).toMatchObject({ Dining: "800", Groceries: "1200" });
  });

  it("TEST-95 never counts transfers, borrowing, loans, repayments or opening balances (AC-92)", async () => {
    const token = await login(emails.user);
    await request(app).post(`/api/accounts/${accounts.bank}/opening-balance`).set("Authorization", `Bearer ${token}`)
      .send({ amount: "60000.00", date: "2026-11-07" }).expect(200);

    const response = await categories(token, "from=2026-11-06&to=2026-11-09").expect(200);
    expect(response.body.income).toBe("0");
    expect(response.body.expenses).toBe("0");
    for (const category of response.body.categories as Category[]) expect(category.total).toBe("0");
  });

  it("TEST-96 lists every active category, archived ones only with a total, in the specified order (AC-93)", async () => {
    const token = await login(emails.user);
    const response = await categories(token, "from=2026-11-01&to=2026-11-30").expect(200);
    const list = response.body.categories as Category[];

    expect(list.map((category) => [category.name, category.type, category.archived, category.total])).toEqual([
      ["Groceries", "EXPENSE", false, "1270"],
      ["Dining", "EXPENSE", false, "900"],
      ["Old Gym", "EXPENSE", true, "50"],
      ["Transport", "EXPENSE", false, "0"],
      ["Salary", "INCOME", false, "30000"],
    ]);
    expect(list.some((category) => category.name === "Old Club")).toBe(false);
    const sum = (type: string) => list.filter((category) => category.type === type).reduce((total, category) => total + Number(category.total), 0);
    expect(Number(response.body.expenses)).toBe(sum("EXPENSE"));
    expect(Number(response.body.income)).toBe(sum("INCOME"));
  });

  it("TEST-97 reflects a correction and a delete on the next request (AC-94)", async () => {
    const token = await login(emails.user);
    await request(app).patch(`/api/transactions/${ids.purchase}`).set("Authorization", `Bearer ${token}`).send({
      totalAmount: "2000.00", date: "2026-11-05", sourceAccountId: accounts.card,
      allocations: [{ accountId: accounts.dining, allocationType: "EXPENSE", amount: "2000.00" }],
    }).expect(200);
    const afterEdit = await categories(token, "from=2026-11-01&to=2026-11-30").expect(200);
    expect(totalsByName(afterEdit.body.categories)).toMatchObject({ Dining: "2100", Groceries: "70" });

    await request(app).delete(`/api/transactions/${ids.firstDay}`).set("Authorization", `Bearer ${token}`).expect(204);
    const afterDelete = await categories(token, "from=2026-11-01&to=2026-11-30").expect(200);
    expect(totalsByName(afterDelete.body.categories)).toMatchObject({ Dining: "2000", Groceries: "70" });
    expect(afterDelete.body.expenses).toBe("2120");
  });

  it("TEST-98 rejects missing, invalid, repeated and reversed dates (AC-95)", async () => {
    const token = await login(emails.user);
    const cases: Array<[string, string]> = [
      ["to=2026-11-30", "Invalid summary parameter: from."],
      ["from=2026-11-01", "Invalid summary parameter: to."],
      ["from=2026-02-30&to=2026-11-30", "Invalid summary parameter: from."],
      ["from=2026-11-01&to=abc", "Invalid summary parameter: to."],
      ["from=2026-11-01&from=2026-11-02&to=2026-11-30", "Invalid summary parameter: from."],
      ["from=2026-11-30&to=2026-11-01", "The start date must not be after the end date."],
    ];
    for (const [query, error] of cases) {
      const response = await categories(token, query).expect(400);
      expect(response.body).toEqual({ error });
    }
  });

  it("TEST-99 keeps data private, denies Administrators and requires a session (AC-96)", async () => {
    const token = await login(emails.user);
    const own = await categories(token, "from=2026-11-01&to=2026-11-30").expect(200);
    expect((own.body.categories as Category[]).some((category) => category.accountId === otherDiningId)).toBe(false);
    expect(Number(own.body.expenses)).toBeLessThan(5000);

    const otherToken = await login(emails.otherUser);
    const other = await categories(otherToken, "from=2026-11-01&to=2026-11-30").expect(200);
    expect(other.body.categories).toEqual([{ accountId: otherDiningId, name: "Other dining", type: "EXPENSE", archived: false, total: "5000" }]);

    const adminToken = await login(emails.admin);
    await categories(adminToken, "from=2026-11-01&to=2026-11-30").expect(403);
    await categories(null, "from=2026-11-01&to=2026-11-30").expect(401);
  });
});
