import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccountType, UserRole } from "@prisma/client";
import { hashPassword } from "../src/auth.js";
import { getPrisma } from "../src/prisma.js";
import { seedSmokeUser, SMOKE_USER_EMAIL } from "../src/smoke-user-seed.js";

const prisma = getPrisma();

beforeAll(async () => {
  const existing = await prisma.user.findUnique({ where: { email: SMOKE_USER_EMAIL }, select: { id: true } });
  if (existing) {
    await prisma.transaction.deleteMany({ where: { ownerUserId: existing.id } });
    await prisma.account.deleteMany({ where: { ownerUserId: existing.id } });
    await prisma.user.delete({ where: { id: existing.id } });
  }
});

afterAll(async () => {
  const user = await prisma.user.findUnique({ where: { email: SMOKE_USER_EMAIL }, select: { id: true } });
  if (user) {
    await prisma.transaction.deleteMany({ where: { ownerUserId: user.id } });
    await prisma.account.deleteMany({ where: { ownerUserId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
  await prisma.$disconnect();
});

describe("authenticated deployment smoke user seed", () => {
  it("creates an enabled synthetic User with standard accounts and remains safe to rerun", async () => {
    const passwordHash = await hashPassword("SmokeSeedTest123!");
    const first = await seedSmokeUser(prisma, passwordHash);
    const accountsBefore = await prisma.account.findMany({ where: { ownerUserId: first.id } });
    const second = await seedSmokeUser(prisma, passwordHash);
    const accountsAfter = await prisma.account.findMany({ where: { ownerUserId: second.id } });

    expect(first).toMatchObject({ name: "Smoke Test User", email: SMOKE_USER_EMAIL, role: UserRole.USER, enabled: true });
    expect(second.id).toBe(first.id);
    expect(accountsBefore.map(({ type }) => type).sort()).toEqual([
      AccountType.CASH, AccountType.EXPENSE, AccountType.EXPENSE, AccountType.INCOME, AccountType.LOAN_TAKEN,
    ].sort());
    expect(accountsAfter.map(({ id }) => id)).toEqual(accountsBefore.map(({ id }) => id));
  });
});
