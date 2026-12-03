import { UserRole, type PrismaClient } from "@prisma/client";
import { seedAccountsForUser } from "./account-seed.js";

export const SMOKE_USER_EMAIL = "smoke.user@money.local";

export async function seedSmokeUser(prisma: Pick<PrismaClient, "user" | "account">, passwordHash: string, email = SMOKE_USER_EMAIL) {
  const existing = await prisma.user.findUnique({ where: { email } });
  const user = existing
    ? await prisma.user.update({
      where: { id: existing.id },
      data: { name: "Smoke Test User", role: UserRole.USER, enabled: true, passwordHash },
    })
    : await prisma.user.create({
      data: { name: "Smoke Test User", email, role: UserRole.USER, enabled: true, passwordHash },
    });
  await seedAccountsForUser(prisma, user.id);
  return user;
}
