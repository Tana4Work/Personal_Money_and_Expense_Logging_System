import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccountSubtype, AccountType, AllocationType, TransactionFormType, UserRole } from "@prisma/client";
import request from "supertest";
import { app } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { getPrisma } from "../src/prisma.js";

// F-17 duplicate drafts: TEST-111 to TEST-113 (docs/sprints/sprint-3/F-17-duplicate-draft.md)

const prisma = getPrisma();
const password = "F17TestPassword123!";
const emails = { user: "f17.user@test.local", otherUser: "f17.other-user@test.local" };

let bankId: number;
let diningId: number;
let groceriesId: number;
let otherBankId: number;
let otherDiningId: number;
let originalId: number;
let otherTransactionId: number;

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
  const user = await prisma.user.create({ data: { name: "F17 User", email: emails.user, passwordHash, role: UserRole.USER } });
  const otherUser = await prisma.user.create({ data: { name: "F17 Other User", email: emails.otherUser, passwordHash, role: UserRole.USER } });
  const make = (ownerUserId: number, name: string, type: AccountType, subtype: AccountSubtype, openingBalance = "0") =>
    prisma.account.create({ data: { ownerUserId, name, type, subtype, openingBalance } }).then(({ id }) => id);
  bankId = await make(user.id, "F17 Bank", AccountType.CASH, AccountSubtype.BANK, "1000.00");
  diningId = await make(user.id, "F17 Dining", AccountType.EXPENSE, AccountSubtype.OTHER);
  groceriesId = await make(user.id, "F17 Groceries", AccountType.EXPENSE, AccountSubtype.OTHER);
  otherBankId = await make(otherUser.id, "F17 Other Bank", AccountType.CASH, AccountSubtype.BANK, "1000.00");
  otherDiningId = await make(otherUser.id, "F17 Other Dining", AccountType.EXPENSE, AccountSubtype.OTHER);

  const original = await prisma.transaction.create({
    data: {
      ownerUserId: user.id, formType: TransactionFormType.PAYMENT_OR_CHARGE, sourceAccountId: bankId,
      totalAmount: "50.00", transactionDate: new Date("2026-11-20T00:00:00.000Z"), note: "Original purchase",
      favoritedAt: new Date("2026-11-21T00:00:00.000Z"),
      allocations: { create: [
        { accountId: diningId, allocationType: AllocationType.EXPENSE, amount: "30.00" },
        { accountId: groceriesId, allocationType: AllocationType.EXPENSE, amount: "20.00" },
      ] },
    },
  });
  originalId = original.id;
  const otherTransaction = await prisma.transaction.create({
    data: {
      ownerUserId: otherUser.id, formType: TransactionFormType.PAYMENT_OR_CHARGE, sourceAccountId: otherBankId,
      totalAmount: "25.00", transactionDate: new Date("2026-11-22T00:00:00.000Z"),
      allocations: { create: [{ accountId: otherDiningId, allocationType: AllocationType.EXPENSE, amount: "25.00" }] },
    },
  });
  otherTransactionId = otherTransaction.id;
});

afterAll(async () => {
  await cleanupFixture();
  await prisma.$disconnect();
});

async function login(email: string) {
  const response = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return response.body.token as string;
}

const auth = <T extends { set: (name: string, value: string) => T }>(call: T, token: string | null) => (token ? call.set("Authorization", `Bearer ${token}`) : call);
const detail = (token: string | null, id: number) => auth(request(app).get(`/api/transactions/${id}`), token);
const balance = async (token: string, accountId: number) => {
  const response = await request(app).get("/api/summaries/balances").set("Authorization", `Bearer ${token}`).expect(200);
  return response.body.accounts.find((item: { accountId: number }) => item.accountId === accountId).balance as string;
};

describe("F-17 duplicate transaction API and persistence", () => {
  it("TEST-111 saves a new copy, changes the balance once, and leaves the original unchanged (AC-108)", async () => {
    const token = await login(emails.user);
    const originalBefore = (await detail(token, originalId).expect(200)).body;
    const countsBefore = await prisma.transaction.count({ where: { ownerUserId: originalBefore.ownerUserId ?? (await prisma.user.findUniqueOrThrow({ where: { email: emails.user } })).id } });
    const balanceBefore = await balance(token, bankId);

    const created = await request(app).post("/api/transactions/payment").set("Authorization", `Bearer ${token}`).send({
      totalAmount: "50.00", date: "2026-11-23", sourceAccountId: bankId,
      allocations: [
        { accountId: diningId, allocationType: "EXPENSE", amount: "30.00" },
        { accountId: groceriesId, allocationType: "EXPENSE", amount: "20.00" },
      ], note: "Original purchase",
    }).expect(201);

    expect(created.body.id).not.toBe(originalId);
    expect(created.body).toMatchObject({ totalAmount: "50", note: "Original purchase", isFavorite: false, favoritedAt: null });
    expect(created.body.allocations.map((line: { amount: string }) => line.amount)).toEqual(["30", "20"]);
    const originalAfter = (await detail(token, originalId).expect(200)).body;
    expect(originalAfter).toEqual(originalBefore);
    expect(await prisma.transaction.count({ where: { ownerUserId: (await prisma.user.findUniqueOrThrow({ where: { email: emails.user } })).id } })).toBe(countsBefore + 1);
    expect(Number(balanceBefore) - Number(await balance(token, bankId))).toBe(50);
  });

  it("TEST-112 rejects a duplicate that would overdraw Cash without writing records (AC-109)", async () => {
    const token = await login(emails.user);
    const cash = await prisma.account.create({ data: {
      ownerUserId: (await prisma.user.findUniqueOrThrow({ where: { email: emails.user } })).id,
      name: "F17 Low balance", type: AccountType.CASH, subtype: AccountSubtype.BANK, openingBalance: "10.00",
    } });
    const countBefore = await prisma.transaction.count();
    const response = await request(app).post("/api/transactions/payment").set("Authorization", `Bearer ${token}`).send({
      totalAmount: "11.00", date: "2026-11-24", sourceAccountId: cash.id,
      allocations: [{ accountId: diningId, allocationType: "EXPENSE", amount: "11.00" }],
    }).expect(400);
    expect(response.body).toEqual({ error: "Insufficient balance in the source cash account." });
    expect(await prisma.transaction.count()).toBe(countBefore);
  });

  it("TEST-113 prevents reading or creating a duplicate from another user's transaction and accounts (AC-110)", async () => {
    const token = await login(emails.user);
    const otherToken = await login(emails.otherUser);
    await detail(token, otherTransactionId).expect(403);
    await detail(null, originalId).expect(401);

    const countBefore = await prisma.transaction.count();
    const response = await request(app).post("/api/transactions/payment").set("Authorization", `Bearer ${token}`).send({
      totalAmount: "25.00", date: "2026-11-25", sourceAccountId: otherBankId,
      allocations: [{ accountId: otherDiningId, allocationType: "EXPENSE", amount: "25.00" }],
    }).expect(403);
    expect(response.body).toEqual({ error: "Source account access is not allowed." });
    expect(await prisma.transaction.count()).toBe(countBefore);
    await detail(otherToken, otherTransactionId).expect(200);
  });
});
