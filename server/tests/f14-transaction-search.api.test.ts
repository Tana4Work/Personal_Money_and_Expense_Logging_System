import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccountSubtype, AccountType, AllocationType, TransactionFormType, UserRole } from "@prisma/client";
import request from "supertest";
import { app } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { getPrisma } from "../src/prisma.js";

// F-14 Transaction search and filtering: TEST-78 to TEST-85 (docs/sprints/sprint-2/F-14-transaction-search.md)

const prisma = getPrisma();
const password = "F14TestPassword123!";
const emails = { user: "f14.user@test.local", otherUser: "f14.other-user@test.local", admin: "f14.admin@test.local" };

type AccountKey = "bank" | "wallet" | "oldWallet" | "card" | "loanToSom" | "loanFromMom" | "dining" | "groceries" | "salary";
type Spec = {
  day: number;
  form: TransactionFormType;
  source?: AccountKey;
  receiving?: AccountKey;
  lines: Array<[AccountKey, AllocationType, string]>;
  note?: string;
};

const P = TransactionFormType.PAYMENT_OR_CHARGE;
const R = TransactionFormType.RECEIVE_MONEY;
const { EXPENSE, INCOME, TRANSFER, LOAN_GIVEN, REPAYMENT, BORROWING } = AllocationType;

// 25 transactions for user A across 1–25 Nov 2026, covering every form and line type, amounts from 10.00 to
// 2,500.00, notes for text search, and one transaction on an archived wallet. Specs 24 and 25 share a date
// so the id tie-break is tested.
const specs: Spec[] = [
  { day: 1, form: R, receiving: "bank", lines: [["salary", INCOME, "2500.00"]] },
  { day: 2, form: P, source: "bank", lines: [["dining", EXPENSE, "120.00"]], note: "Lunch with team" },
  { day: 3, form: P, source: "card", lines: [["groceries", EXPENSE, "340.50"]] },
  { day: 4, form: P, source: "bank", receiving: "wallet", lines: [["wallet", TRANSFER, "300.00"]], note: "ATM" },
  { day: 5, form: P, source: "wallet", lines: [["dining", EXPENSE, "45.00"]], note: "lunch" },
  { day: 6, form: P, source: "bank", lines: [["loanToSom", LOAN_GIVEN, "1000.00"]] },
  { day: 7, form: R, receiving: "bank", lines: [["loanToSom", REPAYMENT, "400.00"]] },
  { day: 8, form: R, receiving: "wallet", lines: [["loanFromMom", BORROWING, "1500.00"]] },
  { day: 9, form: P, source: "bank", receiving: "card", lines: [["card", REPAYMENT, "340.50"]] },
  { day: 10, form: P, source: "bank", lines: [["groceries", EXPENSE, "210.00"]] },
  { day: 11, form: P, source: "oldWallet", lines: [["dining", EXPENSE, "10.00"]] },
  { day: 12, form: P, source: "card", lines: [["dining", EXPENSE, "88.00"]], note: "Dinner" },
  { day: 13, form: R, receiving: "bank", lines: [["salary", INCOME, "250.00"]], note: "Freelance" },
  { day: 14, form: P, source: "bank", lines: [["dining", EXPENSE, "100.00"], ["loanToSom", LOAN_GIVEN, "200.00"]] },
  { day: 15, form: R, receiving: "bank", lines: [["wallet", TRANSFER, "150.00"]] },
  { day: 16, form: P, source: "wallet", lines: [["groceries", EXPENSE, "75.25"]] },
  { day: 17, form: P, source: "card", lines: [["groceries", EXPENSE, "1200.00"]] },
  { day: 18, form: P, source: "bank", lines: [["loanFromMom", REPAYMENT, "500.00"]] },
  { day: 19, form: P, source: "bank", lines: [["dining", EXPENSE, "60.00"]], note: "ATM fee" },
  { day: 20, form: R, receiving: "bank", lines: [["salary", INCOME, "2500.00"]] },
  { day: 21, form: P, source: "wallet", lines: [["bank", TRANSFER, "50.00"]] },
  { day: 22, form: P, source: "card", lines: [["dining", EXPENSE, "99.99"]] },
  { day: 23, form: P, source: "bank", lines: [["groceries", EXPENSE, "500.00"]], note: "LUNCH supplies" },
  { day: 25, form: R, receiving: "wallet", lines: [["salary", INCOME, "30.00"]] },
  { day: 25, form: P, source: "bank", lines: [["dining", EXPENSE, "15.00"]] },
];

let accounts: Record<AccountKey, number>;
let otherBankAccountId: number;
let created: Array<Spec & { id: number; total: number; date: string }> = [];

async function cleanupFixture() {
  const users = await prisma.user.findMany({ where: { email: { in: Object.values(emails) } }, select: { id: true } });
  const userIds = users.map(({ id }) => id);
  if (userIds.length === 0) return;
  await prisma.transaction.deleteMany({ where: { ownerUserId: { in: userIds } } });
  await prisma.account.deleteMany({ where: { ownerUserId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

const isoDay = (day: number) => `2026-11-${String(day).padStart(2, "0")}`;

beforeAll(async () => {
  await cleanupFixture();
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({ data: { name: "F14 User", email: emails.user, passwordHash, role: UserRole.USER } });
  const otherUser = await prisma.user.create({ data: { name: "F14 Other User", email: emails.otherUser, passwordHash, role: UserRole.USER } });
  await prisma.user.create({ data: { name: "F14 Administrator", email: emails.admin, passwordHash, role: UserRole.ADMINISTRATOR } });

  const make = (ownerUserId: number, name: string, type: AccountType, subtype: AccountSubtype, archivedAt: Date | null = null) =>
    prisma.account.create({ data: { ownerUserId, name, type, subtype, archivedAt } }).then(({ id }) => id);
  accounts = {
    bank: await make(user.id, "Bank", AccountType.CASH, AccountSubtype.BANK),
    wallet: await make(user.id, "Wallet", AccountType.CASH, AccountSubtype.WALLET),
    oldWallet: await make(user.id, "Old wallet", AccountType.CASH, AccountSubtype.WALLET, new Date("2026-11-27T00:00:00.000Z")),
    card: await make(user.id, "Credit card", AccountType.LOAN_TAKEN, AccountSubtype.CREDIT_CARD),
    loanToSom: await make(user.id, "Loan to Som", AccountType.LOAN_GIVEN, AccountSubtype.OTHER),
    loanFromMom: await make(user.id, "Loan from Mom", AccountType.LOAN_TAKEN, AccountSubtype.OTHER),
    dining: await make(user.id, "Dining", AccountType.EXPENSE, AccountSubtype.OTHER),
    groceries: await make(user.id, "Groceries", AccountType.EXPENSE, AccountSubtype.OTHER),
    salary: await make(user.id, "Salary", AccountType.INCOME, AccountSubtype.OTHER),
  };

  // Search only reads stored rows, so the fixture is inserted directly (no balance rules involved).
  created = [];
  for (const spec of specs) {
    const total = spec.lines.reduce((sum, [, , amount]) => sum + Number(amount), 0);
    const row = await prisma.transaction.create({
      data: {
        ownerUserId: user.id,
        formType: spec.form,
        sourceAccountId: spec.source ? accounts[spec.source] : null,
        receivingAccountId: spec.receiving ? accounts[spec.receiving] : null,
        totalAmount: total.toFixed(2),
        transactionDate: new Date(`${isoDay(spec.day)}T00:00:00.000Z`),
        note: spec.note ?? null,
        allocations: { create: spec.lines.map(([key, allocationType, amount]) => ({ accountId: accounts[key], allocationType, amount })) },
      },
    });
    created.push({ ...spec, id: row.id, total, date: isoDay(spec.day) });
  }

  otherBankAccountId = await make(otherUser.id, "Other bank", AccountType.CASH, AccountSubtype.BANK);
  const otherDining = await make(otherUser.id, "Other dining", AccountType.EXPENSE, AccountSubtype.OTHER);
  for (const [day, note] of [[2, "Lunch"], [3, null], [4, "ATM"], [5, null], [6, null]] as const) {
    await prisma.transaction.create({
      data: {
        ownerUserId: otherUser.id, formType: P, sourceAccountId: otherBankAccountId, totalAmount: "100.00",
        transactionDate: new Date(`${isoDay(day)}T00:00:00.000Z`), note,
        allocations: { create: [{ accountId: otherDining, allocationType: EXPENSE, amount: "100.00" }] },
      },
    });
  }
});

afterAll(async () => {
  await cleanupFixture();
  await prisma.$disconnect();
});

async function login(email: string) {
  const response = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return response.body.token as string;
}

function search(token: string | null, query: string) {
  const call = request(app).get(`/api/transactions/search${query ? `?${query}` : ""}`);
  return token ? call.set("Authorization", `Bearer ${token}`) : call;
}

// Oracle: the expected order is transaction date descending, then id descending.
function expectedIds(filter: (row: (typeof created)[number]) => boolean) {
  return created
    .filter(filter)
    .sort((left, right) => (left.date === right.date ? right.id - left.id : right.date.localeCompare(left.date)))
    .map((row) => row.id);
}

const touches = (row: (typeof created)[number], key: AccountKey) =>
  row.source === key || row.receiving === key || row.lines.some(([lineKey]) => lineKey === key);

async function idsFor(token: string, query: string) {
  const response = await search(token, `${query}&pageSize=100`).expect(200);
  return response.body.items.map((item: { id: number }) => item.id);
}

describe("F-14 transaction search and filtering", () => {
  it("TEST-78 returns the user's transactions newest first in pages of 20 (AC-83)", async () => {
    const token = await login(emails.user);
    const response = await search(token, "").expect(200);

    expect(response.body).toMatchObject({ page: 1, pageSize: 20, total: 25 });
    expect(response.body.items).toHaveLength(20);
    expect(response.body.items.map((item: { id: number }) => item.id)).toEqual(expectedIds(() => true).slice(0, 20));
    expect(response.body.items[0]).toMatchObject({ formType: P, totalAmount: "15", note: null });
    expect(response.body.items[0]).toHaveProperty("allocations");
    expect(response.body.items[0]).toHaveProperty("updatedAt");
  });

  it("TEST-79 applies each filter with inclusive date and amount edges and case-insensitive note text (AC-84)", async () => {
    const token = await login(emails.user);
    expect(await idsFor(token, "from=2026-11-10&to=2026-11-10")).toEqual(expectedIds((row) => row.day === 10));
    expect(await idsFor(token, "from=2026-11-20")).toEqual(expectedIds((row) => row.day >= 20));
    expect(await idsFor(token, "to=2026-11-03")).toEqual(expectedIds((row) => row.day <= 3));
    expect(await idsFor(token, "formType=RECEIVE_MONEY")).toEqual(expectedIds((row) => row.form === R));
    expect(await idsFor(token, "allocationType=LOAN_GIVEN")).toEqual(expectedIds((row) => row.lines.some(([, type]) => type === LOAN_GIVEN)));
    expect(await idsFor(token, "allocationType=BORROWING")).toEqual(expectedIds((row) => row.lines.some(([, type]) => type === BORROWING)));
    expect(await idsFor(token, "minAmount=2500.00")).toEqual(expectedIds((row) => row.total >= 2500));
    expect(await idsFor(token, "maxAmount=10.00")).toEqual(expectedIds((row) => row.total <= 10));
    expect(await idsFor(token, "minAmount=99.99&maxAmount=120")).toEqual(expectedIds((row) => row.total >= 99.99 && row.total <= 120));
    expect(await idsFor(token, "q=lunch")).toEqual(expectedIds((row) => (row.note ?? "").toLowerCase().includes("lunch")));
    expect(await idsFor(token, "q=ATM")).toEqual(expectedIds((row) => (row.note ?? "").toLowerCase().includes("atm")));
    expect(await idsFor(token, "q=lunch")).toHaveLength(3);
  });

  it("TEST-80 matches an account as source, receiving account or allocation line, including archived accounts (AC-84)", async () => {
    const token = await login(emails.user);
    const walletIds = await idsFor(token, `accountId=${accounts.wallet}`);
    expect(walletIds).toEqual(expectedIds((row) => touches(row, "wallet")));
    const asSource = created.find((row) => row.source === "wallet")!.id;
    const asReceiving = created.find((row) => row.form === R && row.receiving === "wallet")!.id;
    const asLineOnly = created.find((row) => row.source !== "wallet" && row.receiving !== "wallet" && touches(row, "wallet"))!.id;
    expect(walletIds).toEqual(expect.arrayContaining([asSource, asReceiving, asLineOnly]));
    expect(await idsFor(token, `accountId=${accounts.oldWallet}`)).toEqual(expectedIds((row) => touches(row, "oldWallet")));
  });

  it("TEST-81 combines filters with AND (AC-85)", async () => {
    const token = await login(emails.user);
    const ids = await idsFor(token, "formType=PAYMENT_OR_CHARGE&allocationType=EXPENSE&minAmount=100&q=lunch");
    expect(ids).toEqual(expectedIds((row) => row.form === P && row.lines.some(([, type]) => type === EXPENSE)
      && row.total >= 100 && (row.note ?? "").toLowerCase().includes("lunch")));
    expect(ids).toHaveLength(2);
  });

  it("TEST-82 returns disjoint ordered pages that cover the result, and an empty page past the end (AC-86)", async () => {
    const token = await login(emails.user);
    const pages = [];
    for (const page of [1, 2, 3, 4]) {
      const response = await search(token, `pageSize=10&page=${page}`).expect(200);
      expect(response.body).toMatchObject({ page, pageSize: 10, total: 25 });
      pages.push(response.body.items.map((item: { id: number }) => item.id));
    }
    expect(pages.map((ids) => ids.length)).toEqual([10, 10, 5, 0]);
    expect(pages.flat()).toEqual(expectedIds(() => true));
  });

  it("TEST-83 rejects invalid parameters and inverted ranges (AC-87)", async () => {
    const token = await login(emails.user);
    const invalid: Array<[string, string]> = [
      ["from=2026-13-01", "from"], ["to=26-11-01", "to"], ["pageSize=0", "pageSize"], ["pageSize=101", "pageSize"],
      ["page=0", "page"], ["minAmount=abc", "minAmount"], ["maxAmount=1.234", "maxAmount"], ["accountId=abc", "accountId"],
      ["formType=TRANSFER", "formType"], ["allocationType=GIFT", "allocationType"], [`q=${"x".repeat(101)}`, "q"], ["q=%20%20", "q"],
    ];
    for (const [query, name] of invalid) {
      const response = await search(token, query).expect(400);
      expect(response.body).toEqual({ error: `Invalid search parameter: ${name}.` });
    }
    expect((await search(token, "from=2026-11-20&to=2026-11-10").expect(400)).body)
      .toEqual({ error: "The start date must not be after the end date." });
    expect((await search(token, "minAmount=500&maxAmount=100").expect(400)).body)
      .toEqual({ error: "The minimum amount must not be above the maximum amount." });
  });

  it("TEST-84 never returns another user's transactions and enforces role and authentication (AC-88)", async () => {
    const token = await login(emails.user);
    const foreign = await search(token, `accountId=${otherBankAccountId}`).expect(200);
    expect(foreign.body).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
    const ownIds = new Set(created.map((row) => row.id));
    const all = await search(token, "pageSize=100").expect(200);
    expect(all.body.items.every((item: { id: number }) => ownIds.has(item.id))).toBe(true);

    const adminToken = await login(emails.admin);
    await search(adminToken, "").expect(403);
    await search(null, "").expect(401);
  });

  it("TEST-85 leaves the Sprint 1 transaction list unchanged (AC-89)", async () => {
    const token = await login(emails.user);
    const response = await request(app).get("/api/transactions").set("Authorization", `Bearer ${token}`).expect(200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body.map((item: { id: number }) => item.id)).toEqual(expectedIds(() => true));
  });
});
