import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AccountSubtype, AccountType, UserRole } from "@prisma/client";
import request from "supertest";
import { app } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { getPrisma } from "../src/prisma.js";

// F-13 Transaction corrections: TEST-69 to TEST-77 (docs/sprints/sprint-2/F-13-transaction-corrections.md)

const prisma = getPrisma();
const password = "F13TestPassword123!";
const emails = { user: "f13.user@test.local", otherUser: "f13.other-user@test.local", admin: "f13.admin@test.local" };
const overdraftMessage = "This change would make a cash account balance negative.";

let userId: number;
let bankAccountId: number;
let walletAccountId: number;
let cardAccountId: number;
let diningAccountId: number;
let groceriesAccountId: number;
let salaryAccountId: number;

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
  const user = await prisma.user.create({ data: { name: "F13 User", email: emails.user, passwordHash, role: UserRole.USER } });
  userId = user.id;
  await prisma.user.create({ data: { name: "F13 Other User", email: emails.otherUser, passwordHash, role: UserRole.USER } });
  await prisma.user.create({ data: { name: "F13 Administrator", email: emails.admin, passwordHash, role: UserRole.ADMINISTRATOR } });
  const account = (name: string, type: AccountType, subtype: AccountSubtype) =>
    prisma.account.create({ data: { ownerUserId: user.id, name, type, subtype } }).then(({ id }) => id);
  bankAccountId = await account("Bank", AccountType.CASH, AccountSubtype.BANK);
  walletAccountId = await account("Wallet", AccountType.CASH, AccountSubtype.WALLET);
  cardAccountId = await account("Credit card", AccountType.LOAN_TAKEN, AccountSubtype.CREDIT_CARD);
  diningAccountId = await account("Dining", AccountType.EXPENSE, AccountSubtype.OTHER);
  groceriesAccountId = await account("Groceries", AccountType.EXPENSE, AccountSubtype.OTHER);
  salaryAccountId = await account("Salary", AccountType.INCOME, AccountSubtype.OTHER);
});

beforeEach(async () => {
  await prisma.transaction.deleteMany({ where: { ownerUserId: userId } });
  await prisma.account.deleteMany({ where: { ownerUserId: userId, name: "Archived expense" } });
  await prisma.account.update({ where: { id: bankAccountId }, data: { openingBalance: "1000" } });
  await prisma.account.update({ where: { id: walletAccountId }, data: { openingBalance: "0" } });
  await prisma.account.update({ where: { id: cardAccountId }, data: { openingBalance: "0" } });
});

afterAll(async () => {
  await cleanupFixture();
  await prisma.$disconnect();
});

async function login(email: string) {
  const response = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return response.body.token as string;
}

async function getBalance(token: string, accountId: number) {
  const response = await request(app).get("/api/summaries/balances").set("Authorization", `Bearer ${token}`).expect(200);
  return response.body.accounts.find((account: { accountId: number }) => account.accountId === accountId)?.balance as string;
}

async function getSummary(token: string) {
  return (await request(app).get("/api/summaries").set("Authorization", `Bearer ${token}`).expect(200)).body;
}

async function pay(token: string, body: Record<string, unknown>) {
  return (await request(app).post("/api/transactions/payment").set("Authorization", `Bearer ${token}`).send(body).expect(201)).body;
}

async function receive(token: string, body: Record<string, unknown>) {
  return (await request(app).post("/api/transactions/receive").set("Authorization", `Bearer ${token}`).send(body).expect(201)).body;
}

function patch(token: string | null, transactionId: number, body: Record<string, unknown>) {
  const call = request(app).patch(`/api/transactions/${transactionId}`).send(body);
  return token ? call.set("Authorization", `Bearer ${token}`) : call;
}

function remove(token: string | null, transactionId: number) {
  const call = request(app).delete(`/api/transactions/${transactionId}`);
  return token ? call.set("Authorization", `Bearer ${token}`) : call;
}

async function getTransaction(token: string, transactionId: number) {
  return request(app).get(`/api/transactions/${transactionId}`).set("Authorization", `Bearer ${token}`);
}

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

describe("F-13 transaction corrections", () => {
  it("TEST-69 edits a payment's amount, lines and note and persists the change (AC-75)", async () => {
    const token = await login(emails.user);
    const created = await pay(token, {
      totalAmount: "200.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "200.00" }],
    });
    await wait(20);

    const response = await patch(token, created.id, {
      totalAmount: "300.00", date: "2026-11-21", sourceAccountId: bankAccountId, note: "fixed",
      allocations: [
        { accountId: diningAccountId, allocationType: "EXPENSE", amount: "100.00" },
        { accountId: groceriesAccountId, allocationType: "EXPENSE", amount: "200.00" },
      ],
    }).expect(200);

    expect(response.body).toMatchObject({ id: created.id, formType: "PAYMENT_OR_CHARGE", totalAmount: "300", note: "fixed", createdAt: created.createdAt });
    const fetched = (await getTransaction(token, created.id)).body;
    expect(fetched).toMatchObject({ totalAmount: "300", note: "fixed", transactionDate: "2026-11-21T00:00:00.000Z", createdAt: created.createdAt });
    expect(new Date(fetched.updatedAt).getTime()).toBeGreaterThan(new Date(fetched.createdAt).getTime());
    expect(fetched.allocations.map((line: { account: { id: number }; amount: string }) => [line.account.id, line.amount]))
      .toEqual([[diningAccountId, "100"], [groceriesAccountId, "200"]]);
    expect(await getBalance(token, bankAccountId)).toBe("700");
    expect((await getSummary(token)).expenses).toBe("300");
  });

  it("TEST-70 moves a payment's effect when its source account changes (AC-76)", async () => {
    const token = await login(emails.user);
    await prisma.account.update({ where: { id: walletAccountId }, data: { openingBalance: "500" } });
    const created = await pay(token, {
      totalAmount: "300.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "300.00" }],
    });
    expect(await getBalance(token, bankAccountId)).toBe("700");

    await patch(token, created.id, {
      totalAmount: "300.00", date: "2026-11-20", sourceAccountId: walletAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "300.00" }],
    }).expect(200);

    expect(await getBalance(token, bankAccountId)).toBe("1000");
    expect(await getBalance(token, walletAccountId)).toBe("200");
  });

  it("TEST-71 deletes a transaction with its lines and restores balances (AC-77)", async () => {
    const token = await login(emails.user);
    const created = await pay(token, {
      totalAmount: "250.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "250.00" }],
    });
    expect(await getBalance(token, bankAccountId)).toBe("750");

    await remove(token, created.id).expect(204);

    expect((await getTransaction(token, created.id)).status).toBe(404);
    expect(await prisma.allocationLine.count({ where: { transactionId: created.id } })).toBe(0);
    expect(await getBalance(token, bankAccountId)).toBe("1000");
    expect((await getSummary(token)).expenses).toBe("0");
    await remove(token, created.id).expect(404);
  });

  it("TEST-72 rejects an edit or delete that would leave a Cash account negative (AC-78)", async () => {
    const token = await login(emails.user);
    await prisma.account.update({ where: { id: bankAccountId }, data: { openingBalance: "0" } });
    const salary = await receive(token, {
      totalAmount: "1000.00", date: "2026-11-20", receivingAccountId: bankAccountId,
      allocations: [{ accountId: salaryAccountId, allocationType: "INCOME", amount: "1000.00" }],
    });
    const payment = await pay(token, {
      totalAmount: "800.00", date: "2026-11-21", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "800.00" }],
    });

    const deleteResponse = await remove(token, salary.id).expect(400);
    expect(deleteResponse.body).toEqual({ error: overdraftMessage });
    const editResponse = await patch(token, payment.id, {
      totalAmount: "1000.01", date: "2026-11-21", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "1000.01" }],
    }).expect(400);
    expect(editResponse.body).toEqual({ error: overdraftMessage });

    expect((await getTransaction(token, salary.id)).status).toBe(200);
    expect((await getTransaction(token, payment.id)).body.totalAmount).toBe("800");
    expect(await getBalance(token, bankAccountId)).toBe("200");
  });

  it("TEST-73 rejects invalid edits and leaves the transaction unchanged (AC-79)", async () => {
    const token = await login(emails.user);
    const created = await pay(token, {
      totalAmount: "200.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "200.00" }],
    });
    const original = (await getTransaction(token, created.id)).body;
    const archivedAccount = await prisma.account.create({
      data: { ownerUserId: userId, name: "Archived expense", type: AccountType.EXPENSE, subtype: AccountSubtype.OTHER, archivedAt: new Date() },
    });
    const base = { totalAmount: "200.00", date: "2026-11-20", sourceAccountId: bankAccountId };

    const mismatched = await patch(token, created.id, { ...base, allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "150.00" }] }).expect(400);
    expect(mismatched.body).toEqual({ error: "Allocation total must equal the transaction total." });
    await patch(token, created.id, { ...base, allocations: [{ accountId: salaryAccountId, allocationType: "INCOME", amount: "200.00" }] }).expect(400);
    const formChange = await patch(token, created.id, {
      ...base, receivingAccountId: walletAccountId, allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "200.00" }],
    }).expect(400);
    expect(formChange.body).toEqual({ error: "The transaction form type cannot be changed." });
    const archived = await patch(token, created.id, { ...base, allocations: [{ accountId: archivedAccount.id, allocationType: "EXPENSE", amount: "200.00" }] }).expect(400);
    expect(archived.body).toEqual({ error: "This account is archived." });

    expect((await getTransaction(token, created.id)).body).toEqual(original);
  });

  it("TEST-74 accepts an edit that leaves a Cash account at exactly zero (AC-80)", async () => {
    const token = await login(emails.user);
    await prisma.account.update({ where: { id: bankAccountId }, data: { openingBalance: "500" } });
    const created = await pay(token, {
      totalAmount: "100.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "100.00" }],
    });

    await patch(token, created.id, {
      totalAmount: "500.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "500.00" }],
    }).expect(200);

    expect(await getBalance(token, bankAccountId)).toBe("0");
  });

  it("TEST-75 enforces ownership, the USER role and authentication on PATCH and DELETE (AC-81)", async () => {
    const token = await login(emails.user);
    const created = await pay(token, {
      totalAmount: "120.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "120.00" }],
    });
    const original = (await getTransaction(token, created.id)).body;
    const otherToken = await login(emails.otherUser);
    const adminToken = await login(emails.admin);
    const body = {
      totalAmount: "1.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "1.00" }],
    };

    const otherPatch = await patch(otherToken, created.id, body).expect(403);
    expect(otherPatch.body).toEqual({ error: "Transaction access is not allowed." });
    await remove(otherToken, created.id).expect(403);
    await patch(adminToken, created.id, body).expect(403);
    await remove(adminToken, created.id).expect(403);
    await patch(null, created.id, body).expect(401);
    await remove(null, created.id).expect(401);

    expect((await getTransaction(token, created.id)).body).toEqual(original);
  });

  it("TEST-76 edits and deletes Sprint 1 journey transactions with correct balances (AC-82)", async () => {
    const token = await login(emails.user);
    await prisma.account.update({ where: { id: bankAccountId }, data: { openingBalance: "2000" } });
    await receive(token, {
      totalAmount: "30000.00", date: "2026-11-01", receivingAccountId: bankAccountId,
      allocations: [{ accountId: salaryAccountId, allocationType: "INCOME", amount: "30000.00" }],
    });
    const purchase = await pay(token, {
      totalAmount: "2000.00", date: "2026-11-02", sourceAccountId: cardAccountId,
      allocations: [
        { accountId: diningAccountId, allocationType: "EXPENSE", amount: "500.00" },
        { accountId: groceriesAccountId, allocationType: "EXPENSE", amount: "1500.00" },
      ],
    });
    const repayment = (await request(app).post("/api/transactions/repayment").set("Authorization", `Bearer ${token}`).send({
      totalAmount: "1000.00", date: "2026-11-03", sourceAccountId: bankAccountId, receivingAccountId: cardAccountId,
    }).expect(201)).body;
    expect(await getBalance(token, bankAccountId)).toBe("31000");
    expect(await getBalance(token, cardAccountId)).toBe("-1000");

    await patch(token, repayment.id, {
      totalAmount: "1500.00", date: "2026-11-03", sourceAccountId: bankAccountId,
      allocations: [{ accountId: cardAccountId, allocationType: "REPAYMENT", amount: "1500.00" }],
    }).expect(200);
    expect(await getBalance(token, bankAccountId)).toBe("30500");
    expect(await getBalance(token, cardAccountId)).toBe("-500");

    await remove(token, purchase.id).expect(204);
    expect(await getBalance(token, bankAccountId)).toBe("30500");
    expect(await getBalance(token, cardAccountId)).toBe("1500");
    expect((await getSummary(token)).expenses).toBe("0");
  });

  it("TEST-77 serializes a correction against a concurrent transfer so Cash never goes negative (AC-78)", async () => {
    const token = await login(emails.user);
    await prisma.account.update({ where: { id: bankAccountId }, data: { openingBalance: "600" } });
    const payment = await pay(token, {
      totalAmount: "100.00", date: "2026-11-20", sourceAccountId: bankAccountId,
      allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "100.00" }],
    });
    expect(await getBalance(token, bankAccountId)).toBe("500");

    const [edit, transfer] = await Promise.all([
      patch(token, payment.id, {
        totalAmount: "400.00", date: "2026-11-20", sourceAccountId: bankAccountId,
        allocations: [{ accountId: diningAccountId, allocationType: "EXPENSE", amount: "400.00" }],
      }),
      request(app).post("/api/transactions/transfer").set("Authorization", `Bearer ${token}`).send({
        totalAmount: "300.00", date: "2026-11-20", sourceAccountId: bankAccountId, receivingAccountId: walletAccountId,
      }),
    ]);

    const statuses = [edit.status, transfer.status];
    expect(statuses.filter((status) => status === 400)).toHaveLength(1);
    expect(edit.status === 200 || transfer.status === 201).toBe(true);
    expect(await getBalance(token, bankAccountId)).toBe("200");
  });
});
