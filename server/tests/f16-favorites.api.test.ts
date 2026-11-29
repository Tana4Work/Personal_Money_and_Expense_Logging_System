import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccountSubtype, AccountType, AllocationType, TransactionFormType, UserRole } from "@prisma/client";
import request from "supertest";
import { app } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { getPrisma } from "../src/prisma.js";

// F-16 Favorite transactions and favorites list: TEST-101 to TEST-106 (docs/sprints/sprint-3/F-16-favorites.md)

const prisma = getPrisma();
const password = "F16TestPassword123!";
const emails = { user: "f16.user@test.local", otherUser: "f16.other-user@test.local", admin: "f16.admin@test.local" };

let bankId: number;
let diningId: number;
let salaryId: number;
let otherTransactionId: number;
// 32 payments of user A dated 1 Nov to 2 Dec 2026, in ascending id order.
let transactionIds: number[] = [];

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
  const user = await prisma.user.create({ data: { name: "F16 User", email: emails.user, passwordHash, role: UserRole.USER } });
  const otherUser = await prisma.user.create({ data: { name: "F16 Other User", email: emails.otherUser, passwordHash, role: UserRole.USER } });
  await prisma.user.create({ data: { name: "F16 Administrator", email: emails.admin, passwordHash, role: UserRole.ADMINISTRATOR } });

  const make = (ownerUserId: number, name: string, type: AccountType, subtype: AccountSubtype, openingBalance = "0") =>
    prisma.account.create({ data: { ownerUserId, name, type, subtype, openingBalance } }).then(({ id }) => id);
  bankId = await make(user.id, "Bank", AccountType.CASH, AccountSubtype.BANK, "100000.00");
  diningId = await make(user.id, "Dining", AccountType.EXPENSE, AccountSubtype.OTHER);
  salaryId = await make(user.id, "Salary", AccountType.INCOME, AccountSubtype.OTHER);

  transactionIds = [];
  for (let index = 0; index < 32; index += 1) {
    const amount = (10 + index).toFixed(2);
    const row = await prisma.transaction.create({
      data: {
        ownerUserId: user.id, formType: TransactionFormType.PAYMENT_OR_CHARGE, sourceAccountId: bankId, totalAmount: amount,
        transactionDate: new Date(Date.UTC(2026, 10, 1 + index)),
        allocations: { create: [{ accountId: diningId, allocationType: AllocationType.EXPENSE, amount }] },
      },
    });
    transactionIds.push(row.id);
  }

  const otherBank = await make(otherUser.id, "Other bank", AccountType.CASH, AccountSubtype.BANK, "1000.00");
  const otherDining = await make(otherUser.id, "Other dining", AccountType.EXPENSE, AccountSubtype.OTHER);
  otherTransactionId = (await prisma.transaction.create({
    data: {
      ownerUserId: otherUser.id, formType: TransactionFormType.PAYMENT_OR_CHARGE, sourceAccountId: otherBank, totalAmount: "50.00",
      transactionDate: new Date("2026-11-05T00:00:00.000Z"),
      allocations: { create: [{ accountId: otherDining, allocationType: AllocationType.EXPENSE, amount: "50.00" }] },
    },
  })).id;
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
const mark = (token: string | null, id: number | string) => auth(request(app).put(`/api/transactions/${id}/favorite`), token);
const unmark = (token: string | null, id: number | string) => auth(request(app).delete(`/api/transactions/${id}/favorite`), token);
const favorites = (token: string | null, query = "") => auth(request(app).get(`/api/transactions/favorites${query ? `?${query}` : ""}`), token);
const detail = (token: string, id: number) => auth(request(app).get(`/api/transactions/${id}`), token);

describe("F-16 favorite transactions and favorites list", () => {
  it("TEST-101 marks a transaction as a favourite and stores it (AC-98)", async () => {
    const token = await login(emails.user);
    const id = transactionIds[0];
    const marked = await mark(token, id).expect(200);
    expect(marked.body).toMatchObject({ id, isFavorite: true });
    expect(typeof marked.body.favoritedAt).toBe("string");

    const reread = await detail(token, id).expect(200);
    expect(reread.body).toMatchObject({ id, isFavorite: true, favoritedAt: marked.body.favoritedAt });
    const list = await favorites(token).expect(200);
    expect(list.body.items.map((item: { id: number }) => item.id)).toEqual([id]);
    const [row] = await prisma.$queryRaw<Array<{ favoritedAt: Date | null }>>`SELECT "favoritedAt" FROM "Transaction" WHERE id = ${id}`;
    expect(row.favoritedAt).not.toBeNull();

    await unmark(token, id).expect(204);
  });

  it("TEST-102 marking and unmarking are idempotent and leave updatedAt unchanged (AC-99)", async () => {
    const token = await login(emails.user);
    const id = transactionIds[1];
    const before = (await detail(token, id).expect(200)).body;
    expect(before).toMatchObject({ isFavorite: false, favoritedAt: null });

    const first = await mark(token, id).expect(200);
    const second = await mark(token, id).expect(200);
    expect(second.body.favoritedAt).toBe(first.body.favoritedAt);
    expect(second.body.updatedAt).toBe(before.updatedAt);

    await unmark(token, id).expect(204);
    await unmark(token, id).expect(204);
    const after = (await detail(token, id).expect(200)).body;
    expect(after).toMatchObject({ isFavorite: false, favoritedAt: null, updatedAt: before.updatedAt });
    expect((await favorites(token).expect(200)).body.total).toBe(0);
  });

  it("TEST-103 lists favourites newest first with paging, and search can filter favourites (AC-100)", async () => {
    const token = await login(emails.user);
    const chosen = transactionIds.slice(2, 27);
    for (const id of chosen) await mark(token, id).expect(200);
    const expected = [...chosen].reverse();

    const pages = [];
    for (const page of [1, 2, 3, 4]) {
      const response = await favorites(token, `page=${page}&pageSize=10`).expect(200);
      expect(response.body).toMatchObject({ page, pageSize: 10, total: 25 });
      pages.push(response.body.items.map((item: { id: number; isFavorite: boolean }) => { expect(item.isFavorite).toBe(true); return item.id; }));
    }
    expect(pages.map((ids) => ids.length)).toEqual([10, 10, 5, 0]);
    expect(pages.flat()).toEqual(expected);
    expect((await favorites(token).expect(200)).body).toMatchObject({ page: 1, pageSize: 20, total: 25 });

    const search = await auth(request(app).get("/api/transactions/search?favorite=true&pageSize=100"), token).expect(200);
    expect(search.body.total).toBe(25);
    expect(search.body.items.map((item: { id: number }) => item.id).sort((a: number, b: number) => a - b)).toEqual(chosen);
    const notFavourite = await auth(request(app).get("/api/transactions/search?pageSize=100"), token).expect(200);
    expect(notFavourite.body.total).toBe(32);
    expect((await auth(request(app).get("/api/transactions/search?favorite=yes"), token).expect(400)).body)
      .toEqual({ error: "Invalid search parameter: favorite." });
    expect((await favorites(token, "pageSize=101").expect(400)).body).toEqual({ error: "Invalid search parameter: pageSize." });

    for (const id of chosen) await unmark(token, id).expect(204);
  });

  it("TEST-104 deleting a favourite removes it from the list; editing keeps it (AC-101)", async () => {
    const token = await login(emails.user);
    const [deletedId, editedId] = [transactionIds[27], transactionIds[28]];
    await mark(token, deletedId).expect(200);
    await mark(token, editedId).expect(200);

    await auth(request(app).delete(`/api/transactions/${deletedId}`), token).expect(204);
    await auth(request(app).patch(`/api/transactions/${editedId}`), token).send({
      totalAmount: "99.00", date: "2026-11-29", sourceAccountId: bankId, note: "Edited favourite",
      allocations: [{ accountId: diningId, allocationType: "EXPENSE", amount: "99.00" }],
    }).expect(200);

    const list = await favorites(token).expect(200);
    expect(list.body.items.map((item: { id: number }) => item.id)).toEqual([editedId]);
    expect(list.body.items[0]).toMatchObject({ totalAmount: "99", note: "Edited favourite", isFavorite: true });
    await unmark(token, editedId).expect(204);
  });

  it("TEST-105 favouriting changes no balance, summary or category total (AC-102)", async () => {
    const token = await login(emails.user);
    const snapshot = async () => ({
      balances: (await auth(request(app).get("/api/summaries/balances"), token).expect(200)).body,
      summary: (await auth(request(app).get("/api/summaries"), token).expect(200)).body,
      categories: (await auth(request(app).get("/api/summaries/categories?from=2026-11-01&to=2026-12-31"), token).expect(200)).body,
    });
    const before = await snapshot();
    await mark(token, transactionIds[29]).expect(200);
    expect(await snapshot()).toEqual(before);
    await unmark(token, transactionIds[29]).expect(204);
    expect(await snapshot()).toEqual(before);
    expect(salaryId).toBeGreaterThan(0);
  });

  it("TEST-106 protects favourites by owner, role and session; unknown IDs give 404 (AC-103)", async () => {
    const userToken = await login(emails.user);
    const otherToken = await login(emails.otherUser);
    const adminToken = await login(emails.admin);
    const id = transactionIds[30];

    expect((await mark(otherToken, id).expect(403)).body).toEqual({ error: "Transaction access is not allowed." });
    await unmark(otherToken, id).expect(403);
    await mark(userToken, otherTransactionId).expect(403);
    await mark(otherToken, otherTransactionId).expect(200);
    const userList = await favorites(userToken).expect(200);
    expect(userList.body.items.some((item: { id: number }) => item.id === otherTransactionId)).toBe(false);
    expect((await favorites(otherToken).expect(200)).body.items.map((item: { id: number }) => item.id)).toEqual([otherTransactionId]);

    await mark(adminToken, id).expect(403);
    await unmark(adminToken, id).expect(403);
    await favorites(adminToken).expect(403);
    await mark(null, id).expect(401);
    await unmark(null, id).expect(401);
    await favorites(null).expect(401);
    expect((await mark(userToken, 999999999).expect(404)).body).toEqual({ error: "Transaction not found." });
    expect((await mark(userToken, "abc").expect(400)).body).toEqual({ error: "A valid transaction ID is required." });
    expect((await detail(userToken, id).expect(200)).body.isFavorite).toBe(false);
  });
});
