import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import path from "node:path";
import { AccountSubtype, AccountType, AllocationType, Prisma, TransactionFormType, UserRole } from "@prisma/client";
import { clearSession, createSession, currentUser, endUserSessions, hashPassword, readBearerToken, safeUser, verifyPassword, type SafeUser } from "./auth.js";
import { seedAccountsForUser } from "./account-seed.js";
import { getPrisma } from "./prisma.js";

export const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json());

function asyncRoute(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => { void handler(req, res).catch(next); };
}

async function requireAdministrator(req: Request, res: Response): Promise<SafeUser | null> {
  const user = await currentUser(req);
  if (!user) { res.status(401).json({ error: "Authentication is required." }); return null; }
  if (user.role !== UserRole.ADMINISTRATOR) { res.status(403).json({ error: "Administrator access is required." }); return null; }
  return user;
}

async function requireUser(req: Request, res: Response): Promise<SafeUser | null> {
  const user = await currentUser(req);
  if (!user) { res.status(401).json({ error: "Authentication is required." }); return null; }
  if (user.role !== UserRole.USER) { res.status(403).json({ error: "User access is required." }); return null; }
  return user;
}

function accountResponse(account: { id: number; name: string; type: string; subtype: string; openingBalance: { toString(): string }; openingBalanceDate: Date | null; archivedAt: Date | null; createdAt: Date }) {
  return {
    id: account.id,
    name: account.name,
    type: account.type,
    subtype: account.subtype,
    openingBalance: account.openingBalance.toString(),
    openingBalanceDate: account.openingBalanceDate?.toISOString() ?? null,
    archivedAt: account.archivedAt?.toISOString() ?? null,
    createdAt: account.createdAt.toISOString(),
  };
}

function isAccountType(value: unknown): value is AccountType {
  return typeof value === "string" && Object.values(AccountType).includes(value as AccountType);
}

function isAllowedAccountSubtype(type: AccountType, subtype: unknown): subtype is AccountSubtype {
  if (type === AccountType.CASH) return subtype === AccountSubtype.BANK || subtype === AccountSubtype.WALLET;
  if (type === AccountType.LOAN_TAKEN) return subtype === AccountSubtype.CREDIT_CARD || subtype === AccountSubtype.OTHER;
  return subtype === AccountSubtype.OTHER;
}

function parseAccountName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 60 ? name : null;
}

function transactionResponse(transaction: {
  id: number;
  formType: string;
  totalAmount: { toString(): string };
  transactionDate: Date;
  createdAt: Date;
  updatedAt: Date;
  note: string | null;
  favoritedAt: Date | null;
  sourceAccount: { id: number; name: string; type: string; subtype: string } | null;
  receivingAccount: { id: number; name: string; type: string; subtype: string } | null;
  allocations: Array<{ id: number; allocationType: string; amount: { toString(): string }; account: { id: number; name: string; type: string; subtype: string } }>;
}) {
  return {
    id: transaction.id,
    formType: transaction.formType,
    totalAmount: transaction.totalAmount.toString(),
    transactionDate: transaction.transactionDate.toISOString(),
    createdAt: transaction.createdAt.toISOString(),
    updatedAt: transaction.updatedAt.toISOString(),
    note: transaction.note,
    isFavorite: transaction.favoritedAt !== null,
    favoritedAt: transaction.favoritedAt ? transaction.favoritedAt.toISOString() : null,
    sourceAccount: transaction.sourceAccount,
    receivingAccount: transaction.receivingAccount,
    allocations: transaction.allocations.map((line) => ({
      id: line.id,
      allocationType: line.allocationType,
      amount: line.amount.toString(),
      account: line.account,
    })),
  };
}

function parsePositiveAmount(rawAmount: unknown): Prisma.Decimal | null {
  if ((typeof rawAmount !== "string" && typeof rawAmount !== "number") || String(rawAmount).trim() === "") return null;
  try {
    const amount = new Prisma.Decimal(rawAmount);
    if (!amount.isFinite() || amount.isNegative() || amount.isZero() || amount.decimalPlaces() > 2 || amount.greaterThanOrEqualTo(new Prisma.Decimal(10).pow(35))) return null;
    return amount;
  } catch { return null; }
}

function parseOptionalNote(rawNote: unknown): { valid: boolean; value: string | null } {
  if (rawNote === undefined || rawNote === null) return { valid: true, value: null };
  if (typeof rawNote !== "string") return { valid: false, value: null };
  const note = rawNote.trim();
  if (note.length > 200) return { valid: false, value: null };
  return { valid: true, value: note || null };
}

function parseCalendarDate(rawDate: unknown): Date | null {
  if (typeof rawDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(rawDate) || Number(rawDate.slice(0, 4)) < 1) return null;
  const date = new Date(`${rawDate}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === rawDate ? date : null;
}

const transactionInclude = {
  sourceAccount: { select: { id: true, name: true, type: true, subtype: true } },
  receivingAccount: { select: { id: true, name: true, type: true, subtype: true } },
  allocations: { orderBy: { id: "asc" as const }, select: { id: true, allocationType: true, amount: true, account: { select: { id: true, name: true, type: true, subtype: true } } } },
};

type BalanceQueryClient = Pick<Prisma.TransactionClient, "account" | "transaction">;

export async function calculateAccountBalances(prisma: BalanceQueryClient, ownerUserId: number) {
  const accounts = await prisma.account.findMany({ where: { ownerUserId }, orderBy: [{ name: "asc" }, { id: "asc" }] });
  const transactions = await prisma.transaction.findMany({
    where: { ownerUserId },
    select: {
      formType: true,
      sourceAccountId: true,
      receivingAccountId: true,
      totalAmount: true,
      allocations: { select: { accountId: true, allocationType: true, amount: true } },
    },
  });
  const balances = new Map(accounts.map((account) => [account.id, new Prisma.Decimal(account.openingBalance)]));
  const changeBalance = (accountId: number, amount: Prisma.Decimal, add: boolean) => {
    const balance = balances.get(accountId);
    if (balance) balances.set(accountId, add ? balance.add(amount) : balance.sub(amount));
  };

  for (const transaction of transactions) {
    if (transaction.formType === TransactionFormType.RECEIVE_MONEY && transaction.receivingAccountId !== null) {
      changeBalance(transaction.receivingAccountId, transaction.totalAmount, true);
    }
    if (transaction.formType === TransactionFormType.PAYMENT_OR_CHARGE && transaction.sourceAccountId !== null) {
      changeBalance(transaction.sourceAccountId, transaction.totalAmount, false);
    }
    for (const line of transaction.allocations) {
      const addsBalance = transaction.formType === TransactionFormType.PAYMENT_OR_CHARGE
        && (line.allocationType === AllocationType.REPAYMENT || line.allocationType === AllocationType.LOAN_GIVEN || line.allocationType === AllocationType.TRANSFER);
      const subtractsBalance = transaction.formType === TransactionFormType.RECEIVE_MONEY
        && (line.allocationType === AllocationType.REPAYMENT || line.allocationType === AllocationType.BORROWING || line.allocationType === AllocationType.TRANSFER);
      if (addsBalance) changeBalance(line.accountId, line.amount, true);
      if (subtractsBalance) changeBalance(line.accountId, line.amount, false);
    }
  }

  return accounts.map((account) => ({
    accountId: account.id,
    balance: account.type === AccountType.INCOME || account.type === AccountType.EXPENSE
      ? "0"
      : balances.get(account.id)?.toString() ?? "0",
  }));
}

class CashOverdraftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CashOverdraftError";
  }
}

async function assertCashBalancesNotNegative<T>(
  transaction: Prisma.TransactionClient,
  ownerUserId: number,
  cashAccountIds: number[],
  errorMessage: string,
  write: () => Promise<T>,
): Promise<T> {
  const accountIds = [...new Set(cashAccountIds)].sort((left, right) => left - right);
  if (accountIds.length > 0) {
    await transaction.$queryRaw<Array<{ id: number }>>(Prisma.sql`
      SELECT "id" FROM "Account"
      WHERE "ownerUserId" = ${ownerUserId}
        AND "type" = 'CASH'::"AccountType"
        AND "id" IN (${Prisma.join(accountIds)})
      ORDER BY "id" FOR UPDATE
    `);
  }

  const result = await write();
  const balances = await calculateAccountBalances(transaction, ownerUserId);
  const balanceById = new Map(balances.map((account) => [account.accountId, new Prisma.Decimal(account.balance)]));
  if (accountIds.some((accountId) => (balanceById.get(accountId)?.isNegative() ?? false))) {
    throw new CashOverdraftError(errorMessage);
  }
  return result;
}

class LoanGivenOverpaymentError extends Error {
  constructor() {
    super("The repayment is more than the amount owed on this loan.");
    this.name = "LoanGivenOverpaymentError";
  }
}

async function assertLoanGivenRepaymentsNotOverBalance(
  transaction: Prisma.TransactionClient,
  ownerUserId: number,
  repayments: Array<{ accountId: number; amount: Prisma.Decimal }>,
): Promise<void> {
  const accountIds = [...new Set(repayments.map(({ accountId }) => accountId))].sort((left, right) => left - right);
  if (accountIds.length === 0) return;
  await transaction.$queryRaw<Array<{ id: number }>>(Prisma.sql`
    SELECT "id" FROM "Account"
    WHERE "ownerUserId" = ${ownerUserId}
      AND "type" = 'LOAN_GIVEN'::"AccountType"
      AND "id" IN (${Prisma.join(accountIds)})
    ORDER BY "id" FOR UPDATE
  `);
  const balances = await calculateAccountBalances(transaction, ownerUserId);
  const balanceById = new Map(balances.map(({ accountId, balance }) => [accountId, new Prisma.Decimal(balance)]));
  const repaymentById = new Map<number, Prisma.Decimal>();
  for (const repayment of repayments) {
    repaymentById.set(repayment.accountId, (repaymentById.get(repayment.accountId) ?? new Prisma.Decimal(0)).add(repayment.amount));
  }
  for (const [accountId, amount] of repaymentById) {
    const outstanding = balanceById.get(accountId);
    if (!outstanding || amount.greaterThan(outstanding)) throw new LoanGivenOverpaymentError();
  }
}

app.get("/api/health", (_req, res) => res.status(200).json({ status: "ok", service: "Personal Money API" }));

app.get("/api/ready", async (_req, res) => {
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    res.status(200).json({ status: "ready", db: "connected" });
  } catch {
    res.status(503).json({ status: "not_ready" });
  }
});

app.post("/api/auth/register", asyncRoute(async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!name) { res.status(400).json({ error: "Name is required." }); return; }
  if (!email) { res.status(400).json({ error: "Email is required." }); return; }
  if (password.length < 8 || !/[A-Z]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    res.status(400).json({ error: "Password must be at least 8 characters and include a capital letter and special character." }); return;
  }

  try {
    const user = await getPrisma().$transaction(async (transaction) => {
      const created = await transaction.user.create({ data: { name, email, passwordHash: await hashPassword(password), role: UserRole.USER, enabled: true } });
      await seedAccountsForUser(transaction, created.id);
      return created;
    });
    res.status(201).json({ user: safeUser(user) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      res.status(409).json({ error: "An account with that email already exists." }); return;
    }
    throw error;
  }
}));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || !password) { res.status(400).json({ error: "Email and password are required." }); return; }
  const user = await getPrisma().user.findUnique({ where: { email } });
  if (!user || !user.enabled || !(await verifyPassword(password, user.passwordHash))) {
    res.status(401).json({ error: "Invalid email or password." }); return;
  }
  const session = await createSession(user.id);
  res.status(200).json({ token: session.token, expiresAt: session.expiresAt.toISOString(), user: safeUser(user) });
}));

app.post("/api/auth/logout", asyncRoute(async (req, res) => {
  await clearSession(readBearerToken(req));
  res.status(204).send();
}));

app.get("/api/auth/me", asyncRoute(async (req, res) => {
  const user = await currentUser(req);
  if (!user) { res.status(401).json({ error: "Authentication is required." }); return; }
  res.status(200).json({ user });
}));

app.get("/api/accounts", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const includeArchived = req.query.includeArchived === "true";
  const accounts = await getPrisma().account.findMany({
    where: { ownerUserId: user.id, ...(includeArchived ? {} : { archivedAt: null }) },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  res.status(200).json(accounts.map(accountResponse));
}));

app.post("/api/accounts", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const name = parseAccountName(req.body?.name);
  if (!name) { res.status(400).json({ error: "Account name must be 1 to 60 characters." }); return; }
  if (!isAccountType(req.body?.type)) { res.status(400).json({ error: "A valid account type is required." }); return; }
  const type = req.body.type;
  if (!isAllowedAccountSubtype(type, req.body?.subtype)) { res.status(400).json({ error: "This subtype is not allowed for this account type." }); return; }
  const subtype = req.body.subtype;
  const created = await getPrisma().$transaction(async (transaction) => {
    const duplicate = await transaction.account.findFirst({
      where: { ownerUserId: user.id, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) return null;
    return transaction.account.create({ data: { ownerUserId: user.id, name, type, subtype } });
  });
  if (!created) { res.status(409).json({ error: "An account with this name already exists." }); return; }
  res.status(201).json(accountResponse(created));
}));

app.get("/api/accounts/:accountId", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const accountId = Number(req.params.accountId);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    res.status(400).json({ error: "A valid account ID is required." }); return;
  }
  const account = await getPrisma().account.findUnique({ where: { id: accountId } });
  if (!account) { res.status(404).json({ error: "Account not found." }); return; }
  if (account.ownerUserId !== user.id) { res.status(403).json({ error: "Account access is not allowed." }); return; }
  res.status(200).json(accountResponse(account));
}));

app.patch("/api/accounts/:accountId", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const accountId = Number(req.params.accountId);
  if (!Number.isInteger(accountId) || accountId <= 0) { res.status(400).json({ error: "A valid account ID is required." }); return; }
  if (req.body && (Object.hasOwn(req.body, "type") || Object.hasOwn(req.body, "subtype"))) {
    res.status(400).json({ error: "Account type and subtype cannot be changed." }); return;
  }
  const name = parseAccountName(req.body?.name);
  if (!name) { res.status(400).json({ error: "Account name must be 1 to 60 characters." }); return; }
  const prisma = getPrisma();
  const account = await prisma.account.findUnique({ where: { id: accountId } });
  if (!account) { res.status(404).json({ error: "Account not found." }); return; }
  if (account.ownerUserId !== user.id) { res.status(403).json({ error: "Account access is not allowed." }); return; }
  const updated = await prisma.$transaction(async (transaction) => {
    const duplicate = await transaction.account.findFirst({
      where: { ownerUserId: user.id, id: { not: accountId }, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) return null;
    return transaction.account.update({ where: { id: accountId }, data: { name } });
  });
  if (!updated) { res.status(409).json({ error: "An account with this name already exists." }); return; }
  res.status(200).json(accountResponse(updated));
}));

app.post("/api/accounts/:accountId/archive", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const accountId = Number(req.params.accountId);
  if (!Number.isInteger(accountId) || accountId <= 0) { res.status(400).json({ error: "A valid account ID is required." }); return; }
  const prisma = getPrisma();
  const result = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw<Array<{ id: number }>>(Prisma.sql`SELECT "id" FROM "Account" WHERE "id" = ${accountId} FOR UPDATE`);
    const account = await transaction.account.findUnique({ where: { id: accountId } });
    if (!account) return { error: "missing" as const };
    if (account.ownerUserId !== user.id) return { error: "forbidden" as const };
    if (account.archivedAt) return { error: "archived" as const };
    if (([AccountType.CASH, AccountType.LOAN_GIVEN, AccountType.LOAN_TAKEN] as AccountType[]).includes(account.type)) {
      const balance = (await calculateAccountBalances(transaction, user.id)).find((entry) => entry.accountId === accountId);
      if (balance && !new Prisma.Decimal(balance.balance).isZero()) return { error: "nonzero" as const };
    }
    return { account: await transaction.account.update({ where: { id: accountId }, data: { archivedAt: new Date() } }) };
  });
  if ("error" in result) {
    if (result.error === "missing") { res.status(404).json({ error: "Account not found." }); return; }
    if (result.error === "forbidden") { res.status(403).json({ error: "Account access is not allowed." }); return; }
    if (result.error === "archived") { res.status(409).json({ error: "Account is already archived." }); return; }
    res.status(409).json({ error: "Only an account with a zero balance can be archived." }); return;
  }
  res.status(200).json(accountResponse(result.account));
}));

app.post("/api/accounts/:accountId/restore", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const accountId = Number(req.params.accountId);
  if (!Number.isInteger(accountId) || accountId <= 0) { res.status(400).json({ error: "A valid account ID is required." }); return; }
  const account = await getPrisma().account.findUnique({ where: { id: accountId } });
  if (!account) { res.status(404).json({ error: "Account not found." }); return; }
  if (account.ownerUserId !== user.id) { res.status(403).json({ error: "Account access is not allowed." }); return; }
  if (!account.archivedAt) { res.status(409).json({ error: "Account is not archived." }); return; }
  const updated = await getPrisma().account.update({ where: { id: accountId }, data: { archivedAt: null } });
  res.status(200).json(accountResponse(updated));
}));

app.delete("/api/accounts/:accountId", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const accountId = Number(req.params.accountId);
  if (!Number.isInteger(accountId) || accountId <= 0) { res.status(400).json({ error: "A valid account ID is required." }); return; }
  const prisma = getPrisma();
  const account = await prisma.account.findUnique({ where: { id: accountId } });
  if (!account) { res.status(404).json({ error: "Account not found." }); return; }
  if (account.ownerUserId !== user.id) { res.status(403).json({ error: "Account access is not allowed." }); return; }
  const [transactions, allocations] = await Promise.all([
    prisma.transaction.count({ where: { OR: [{ sourceAccountId: accountId }, { receivingAccountId: accountId }] } }),
    prisma.allocationLine.count({ where: { accountId } }),
  ]);
  if (transactions > 0 || allocations > 0 || !new Prisma.Decimal(account.openingBalance).isZero()) {
    res.status(409).json({ error: "This account has transactions. Archive it instead." }); return;
  }
  await prisma.account.delete({ where: { id: accountId } });
  res.status(204).send();
}));

app.post("/api/accounts/:accountId/opening-balance", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const accountId = Number(req.params.accountId);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    res.status(400).json({ error: "A valid account ID is required." }); return;
  }
  const prisma = getPrisma();
  const rawAmount = req.body?.amount;
  if ((typeof rawAmount !== "string" && typeof rawAmount !== "number") || String(rawAmount).trim() === "") {
    res.status(400).json({ error: "A valid non-negative amount is required." }); return;
  }
  let amount: Prisma.Decimal;
  try { amount = new Prisma.Decimal(rawAmount); }
  catch { res.status(400).json({ error: "A valid non-negative amount is required." }); return; }
  if (!amount.isFinite() || amount.isNegative() || amount.decimalPlaces() > 2 || amount.greaterThanOrEqualTo(new Prisma.Decimal(10).pow(35))) {
    res.status(400).json({ error: "A valid non-negative amount is required." }); return;
  }

  const rawDate = req.body?.date;
  if (typeof rawDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(rawDate) || Number(rawDate.slice(0, 4)) < 1) {
    res.status(400).json({ error: "A valid calendar date in YYYY-MM-DD form is required." }); return;
  }
  const openingBalanceDate = new Date(`${rawDate}T00:00:00.000Z`);
  if (!Number.isFinite(openingBalanceDate.getTime()) || openingBalanceDate.toISOString().slice(0, 10) !== rawDate) {
    res.status(400).json({ error: "A valid calendar date in YYYY-MM-DD form is required." }); return;
  }

  let result;
  try {
    result = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ id: number }>>(Prisma.sql`SELECT "id" FROM "Account" WHERE "id" = ${accountId} FOR UPDATE`);
      const account = await transaction.account.findUnique({ where: { id: accountId } });
      if (!account) return { error: "missing" as const };
      if (account.ownerUserId !== user.id) return { error: "forbidden" as const };
      if (account.archivedAt) return { error: "archived" as const };
      if (!( [AccountType.CASH, AccountType.LOAN_GIVEN, AccountType.LOAN_TAKEN] as AccountType[]).includes(account.type)) return { error: "wrongType" as const };
      const openingBalance = account.type === AccountType.LOAN_TAKEN ? amount.negated() : amount;
      const write = () => transaction.account.update({ where: { id: account.id }, data: { openingBalance, openingBalanceDate } });
      if (account.type === AccountType.CASH) {
        return { account: await assertCashBalancesNotNegative(transaction, user.id, [account.id], "This change would make a cash account balance negative.", write) };
      }
      return { account: await write() };
    });
  } catch (error) {
    if (error instanceof CashOverdraftError) { res.status(400).json({ error: error.message }); return; }
    throw error;
  }
  if ("error" in result) {
    if (result.error === "missing") { res.status(404).json({ error: "Account not found." }); return; }
    if (result.error === "forbidden") { res.status(403).json({ error: "Account access is not allowed." }); return; }
    if (result.error === "archived") { res.status(400).json({ error: "This account is archived." }); return; }
    res.status(400).json({ error: "Opening balances can only be recorded for cash and loan accounts." }); return;
  }
  const updated = result.account;
  res.status(200).json(accountResponse(updated));
}));

type ValidationFailure = { ok: false; status: number; error: string };
type AllocationInput = { accountId: number; allocationType: AllocationType; amount: Prisma.Decimal };
type ReceiveInput = {
  ok: true; amount: Prisma.Decimal; transactionDate: Date; note: string | null; receivingAccountId: number;
  allocationData: AllocationInput[]; transferAccountIds: number[];
};
type PaymentInput = {
  ok: true; amount: Prisma.Decimal; transactionDate: Date; note: string | null; sourceAccountId: number;
  allocationData: AllocationInput[]; transferAccountIds: number[]; cashSource: boolean;
};

const fail = (status: number, error: string): ValidationFailure => ({ ok: false, status, error });

// Shared by POST /api/transactions/receive and PATCH /api/transactions/:id (F-13).
// `keptArchivedAccountIds` lists archived accounts a correction may keep because the original already used them.
async function validateReceiveInput(body: any, ownerUserId: number, keptArchivedAccountIds: Set<number> = new Set()): Promise<ReceiveInput | ValidationFailure> {
  const amount = parsePositiveAmount(body?.totalAmount);
  if (!amount) return fail(400, "A valid positive amount is required.");
  const transactionDate = parseCalendarDate(body?.date);
  if (!transactionDate) return fail(400, "A valid calendar date in YYYY-MM-DD form is required.");
  const note = parseOptionalNote(body?.note);
  if (!note.valid) return fail(400, "The note must be 200 characters or fewer.");
  const receivingAccountId = Number(body?.receivingAccountId);
  if (!Number.isInteger(receivingAccountId) || receivingAccountId <= 0) return fail(400, "A valid receiving account is required.");
  const allocations = body?.allocations;
  if (!Array.isArray(allocations) || allocations.length === 0) return fail(400, "At least one allocation is required.");

  let allocationTotal = new Prisma.Decimal(0);
  const allocationData: AllocationInput[] = [];
  for (const item of allocations) {
    const accountId = Number(item?.accountId);
    const lineAmount = parsePositiveAmount(item?.amount);
    if (!Number.isInteger(accountId) || accountId <= 0 || !lineAmount || ![AllocationType.INCOME, AllocationType.TRANSFER, AllocationType.REPAYMENT, AllocationType.BORROWING].includes(item?.allocationType)) {
      return fail(400, "Each allocation must have a valid type and positive amount.");
    }
    allocationTotal = allocationTotal.add(lineAmount);
    allocationData.push({ accountId, allocationType: item.allocationType, amount: lineAmount });
  }
  if (!allocationTotal.equals(amount)) return fail(400, "Allocation total must equal the transaction total.");

  const prisma = getPrisma();
  const isArchived = (account: { id: number; archivedAt: Date | null }) => account.archivedAt !== null && !keptArchivedAccountIds.has(account.id);
  const receivingAccount = await prisma.account.findUnique({ where: { id: receivingAccountId } });
  if (!receivingAccount) return fail(404, "Receiving account not found.");
  if (receivingAccount.ownerUserId !== ownerUserId) return fail(403, "Receiving account access is not allowed.");
  if (isArchived(receivingAccount)) return fail(400, "This account is archived.");
  if (receivingAccount.type !== AccountType.CASH || (receivingAccount.subtype !== AccountSubtype.BANK && receivingAccount.subtype !== AccountSubtype.WALLET)) {
    return fail(400, "Money can only be received into a cash or bank account.");
  }

  const transferAccountIds: number[] = [];
  for (const line of allocationData) {
    const account = await prisma.account.findUnique({ where: { id: line.accountId } });
    if (!account) return fail(404, line.allocationType === AllocationType.INCOME ? "Income account not found." : "Allocation account not found.");
    if (account.ownerUserId !== ownerUserId) return fail(403, "Allocation account access is not allowed.");
    if (isArchived(account)) return fail(400, "This account is archived.");
    if (line.allocationType === AllocationType.INCOME && account.type !== AccountType.INCOME) return fail(400, "Income allocations must use an income account.");
    if (line.allocationType === AllocationType.REPAYMENT && account.type !== AccountType.LOAN_GIVEN) return fail(400, "Loan repayments must use a loan-given account.");
    if (line.allocationType === AllocationType.BORROWING && account.type !== AccountType.LOAN_TAKEN) return fail(400, "Borrowing allocations must use a loan-taken account.");
    if (line.allocationType === AllocationType.TRANSFER) {
      if (account.type !== AccountType.CASH || (account.subtype !== AccountSubtype.BANK && account.subtype !== AccountSubtype.WALLET)) return fail(400, "Transfers must use cash accounts.");
      if (account.id === receivingAccountId) return fail(400, "Transfer accounts must be different.");
      transferAccountIds.push(account.id);
    }
  }
  return { ok: true, amount, transactionDate, note: note.value, receivingAccountId, allocationData, transferAccountIds };
}

// Shared by POST /api/transactions/payment and PATCH /api/transactions/:id (F-13).
async function validatePaymentInput(body: any, ownerUserId: number, keptArchivedAccountIds: Set<number> = new Set()): Promise<PaymentInput | ValidationFailure> {
  const amount = parsePositiveAmount(body?.totalAmount);
  if (!amount) return fail(400, "A valid positive amount is required.");
  const transactionDate = parseCalendarDate(body?.date);
  if (!transactionDate) return fail(400, "A valid calendar date in YYYY-MM-DD form is required.");
  const note = parseOptionalNote(body?.note);
  if (!note.valid) return fail(400, "The note must be 200 characters or fewer.");
  const sourceAccountId = Number(body?.sourceAccountId);
  if (!Number.isInteger(sourceAccountId) || sourceAccountId <= 0) return fail(400, "A valid source account is required.");
  const allocations = body?.allocations;
  if (!Array.isArray(allocations) || allocations.length === 0) return fail(400, "At least one allocation is required.");

  let allocationTotal = new Prisma.Decimal(0);
  const allocationData: AllocationInput[] = [];
  for (const item of allocations) {
    const accountId = Number(item?.accountId);
    const lineAmount = parsePositiveAmount(item?.amount);
    if (!Number.isInteger(accountId) || accountId <= 0 || !lineAmount || ![AllocationType.EXPENSE, AllocationType.TRANSFER, AllocationType.REPAYMENT, AllocationType.LOAN_GIVEN].includes(item?.allocationType)) {
      return fail(400, "Each allocation must have a valid type and positive amount.");
    }
    allocationTotal = allocationTotal.add(lineAmount);
    allocationData.push({ accountId, allocationType: item.allocationType, amount: lineAmount });
  }
  if (!allocationTotal.equals(amount)) return fail(400, "Allocation total must equal the transaction total.");

  const prisma = getPrisma();
  const isArchived = (account: { id: number; archivedAt: Date | null }) => account.archivedAt !== null && !keptArchivedAccountIds.has(account.id);
  const sourceAccount = await prisma.account.findUnique({ where: { id: sourceAccountId } });
  if (!sourceAccount) return fail(404, "Source account not found.");
  if (sourceAccount.ownerUserId !== ownerUserId) return fail(403, "Source account access is not allowed.");
  if (isArchived(sourceAccount)) return fail(400, "This account is archived.");
  const cashSource = sourceAccount.type === AccountType.CASH
    && (sourceAccount.subtype === AccountSubtype.BANK || sourceAccount.subtype === AccountSubtype.WALLET);
  const loanSource = sourceAccount.type === AccountType.LOAN_TAKEN
    && (sourceAccount.subtype === AccountSubtype.CREDIT_CARD || sourceAccount.subtype === AccountSubtype.OTHER);
  if (!cashSource && !loanSource) return fail(400, "Payments must use a cash or loan-taken account.");
  if (loanSource && allocationData.some((line) => line.allocationType !== AllocationType.EXPENSE)) {
    return fail(400, "Loan-taken accounts can only be used for expense allocations.");
  }

  const transferAccountIds: number[] = [];
  for (const line of allocationData) {
    if (line.allocationType === AllocationType.TRANSFER && !cashSource) return fail(400, "Transfers must use cash accounts.");
    const account = await prisma.account.findUnique({ where: { id: line.accountId } });
    if (!account) return fail(404, line.allocationType === AllocationType.EXPENSE ? "Expense account not found." : "Allocation account not found.");
    if (account.ownerUserId !== ownerUserId) return fail(403, "Allocation account access is not allowed.");
    if (isArchived(account)) return fail(400, "This account is archived.");
    if (line.allocationType === AllocationType.EXPENSE && account.type !== AccountType.EXPENSE) return fail(400, "Payment allocations must use expense accounts.");
    if (line.allocationType === AllocationType.LOAN_GIVEN && (!cashSource || account.type !== AccountType.LOAN_GIVEN)) {
      return fail(400, "Loan-given allocations require a Cash source and a loan-given account.");
    }
    if (line.allocationType === AllocationType.REPAYMENT && (!cashSource || account.type !== AccountType.LOAN_TAKEN)) {
      return fail(400, "Repayment allocations require a Cash source and a loan-taken account.");
    }
    if (line.allocationType === AllocationType.TRANSFER) {
      if (account.type !== AccountType.CASH || (account.subtype !== AccountSubtype.BANK && account.subtype !== AccountSubtype.WALLET)) return fail(400, "Transfers must use cash accounts.");
      if (account.id === sourceAccountId) return fail(400, "Transfer accounts must be different.");
      transferAccountIds.push(account.id);
    }
  }
  return { ok: true, amount, transactionDate, note: note.value, sourceAccountId, allocationData, transferAccountIds, cashSource };
}

app.post("/api/transactions/receive", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const input = await validateReceiveInput(req.body, user.id);
  if (!input.ok) { res.status(input.status).json({ error: input.error }); return; }
  const { amount, transactionDate, receivingAccountId, allocationData, transferAccountIds } = input;
  const note = { value: input.note };
  const prisma = getPrisma();

  const loanGivenRepayments = allocationData.filter((line) => line.allocationType === AllocationType.REPAYMENT);
  const createTransaction = (databaseTransaction?: Prisma.TransactionClient) => (databaseTransaction ?? prisma).transaction.create({
    data: {
      ownerUserId: user.id,
      formType: TransactionFormType.RECEIVE_MONEY,
      receivingAccountId,
      totalAmount: amount,
      transactionDate,
      note: note.value,
      allocations: { create: allocationData },
    },
    include: transactionInclude,
  });
  const createWithLoanGivenCheck = async (databaseTransaction: Prisma.TransactionClient) => {
    await assertLoanGivenRepaymentsNotOverBalance(databaseTransaction, user.id, loanGivenRepayments);
    return createTransaction(databaseTransaction);
  };
  let transaction;
  try {
    transaction = transferAccountIds.length > 0
      ? await prisma.$transaction((databaseTransaction) => assertCashBalancesNotNegative(
        databaseTransaction, user.id, [receivingAccountId, ...transferAccountIds], "Insufficient balance in the source cash account.",
        () => createWithLoanGivenCheck(databaseTransaction),
      ))
      : loanGivenRepayments.length > 0
        ? await prisma.$transaction(createWithLoanGivenCheck)
        : await createTransaction();
  } catch (error) {
    if (error instanceof CashOverdraftError) { res.status(400).json({ error: error.message }); return; }
    if (error instanceof LoanGivenOverpaymentError) { res.status(400).json({ error: error.message }); return; }
    throw error;
  }
  res.status(201).json(transactionResponse(transaction));
}));

app.post("/api/transactions/payment", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const input = await validatePaymentInput(req.body, user.id);
  if (!input.ok) { res.status(input.status).json({ error: input.error }); return; }
  const { amount, transactionDate, sourceAccountId, allocationData, transferAccountIds, cashSource } = input;
  const note = { value: input.note };
  const prisma = getPrisma();

  const createTransaction = () => prisma.transaction.create({
    data: {
      ownerUserId: user.id,
      formType: TransactionFormType.PAYMENT_OR_CHARGE,
      sourceAccountId,
      totalAmount: amount,
      transactionDate,
      note: note.value,
      allocations: { create: allocationData },
    },
    include: transactionInclude,
  });
  let transaction;
  try {
    transaction = cashSource
      ? await prisma.$transaction((databaseTransaction) => assertCashBalancesNotNegative(
        databaseTransaction, user.id, [sourceAccountId, ...transferAccountIds], "Insufficient balance in the source cash account.",
        () => databaseTransaction.transaction.create({
          data: {
            ownerUserId: user.id,
            formType: TransactionFormType.PAYMENT_OR_CHARGE,
            sourceAccountId,
            totalAmount: amount,
            transactionDate,
            note: note.value,
            allocations: { create: allocationData },
          },
          include: transactionInclude,
        }),
      ))
      : await createTransaction();
  } catch (error) {
    if (error instanceof CashOverdraftError) { res.status(400).json({ error: error.message }); return; }
    throw error;
  }
  res.status(201).json(transactionResponse(transaction));
}));

app.post("/api/transactions/transfer", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const amount = parsePositiveAmount(req.body?.totalAmount);
  if (!amount) { res.status(400).json({ error: "A valid positive amount is required." }); return; }
  const transactionDate = parseCalendarDate(req.body?.date);
  if (!transactionDate) { res.status(400).json({ error: "A valid calendar date in YYYY-MM-DD form is required." }); return; }
  const note = parseOptionalNote(req.body?.note);
  if (!note.valid) { res.status(400).json({ error: "The note must be 200 characters or fewer." }); return; }
  const sourceAccountId = Number(req.body?.sourceAccountId);
  const receivingAccountId = Number(req.body?.receivingAccountId);
  if (!Number.isInteger(sourceAccountId) || sourceAccountId <= 0) { res.status(400).json({ error: "A valid source account is required." }); return; }
  if (!Number.isInteger(receivingAccountId) || receivingAccountId <= 0) { res.status(400).json({ error: "A valid receiving account is required." }); return; }

  const prisma = getPrisma();
  const sourceAccount = await prisma.account.findUnique({ where: { id: sourceAccountId } });
  if (!sourceAccount) { res.status(404).json({ error: "Source account not found." }); return; }
  if (sourceAccount.ownerUserId !== user.id) { res.status(403).json({ error: "Transfer account access is not allowed." }); return; }
  if (sourceAccount.archivedAt) { res.status(400).json({ error: "This account is archived." }); return; }
  const receivingAccount = await prisma.account.findUnique({ where: { id: receivingAccountId } });
  if (!receivingAccount) { res.status(404).json({ error: "Receiving account not found." }); return; }
  if (receivingAccount.ownerUserId !== user.id) { res.status(403).json({ error: "Transfer account access is not allowed." }); return; }
  if (receivingAccount.archivedAt) { res.status(400).json({ error: "This account is archived." }); return; }
  if (sourceAccountId === receivingAccountId) { res.status(400).json({ error: "Transfer accounts must be different." }); return; }
  const isCashAccount = (account: typeof sourceAccount) => account.type === AccountType.CASH
    && (account.subtype === AccountSubtype.BANK || account.subtype === AccountSubtype.WALLET);
  if (!isCashAccount(sourceAccount) || !isCashAccount(receivingAccount)) {
    res.status(400).json({ error: "Transfers must use cash accounts." }); return;
  }

  let transaction;
  try {
    transaction = await prisma.$transaction((databaseTransaction) => assertCashBalancesNotNegative(
      databaseTransaction, user.id, [sourceAccountId, receivingAccountId], "Insufficient balance in the source cash account.",
      () => databaseTransaction.transaction.create({
        data: {
          ownerUserId: user.id,
          formType: TransactionFormType.PAYMENT_OR_CHARGE,
          sourceAccountId,
          receivingAccountId,
          totalAmount: amount,
          transactionDate,
          note: note.value,
          allocations: { create: [{ accountId: receivingAccountId, allocationType: AllocationType.TRANSFER, amount }] },
        },
        include: transactionInclude,
      }),
    ));
  } catch (error) {
    if (error instanceof CashOverdraftError) { res.status(400).json({ error: error.message }); return; }
    throw error;
  }
  res.status(201).json(transactionResponse(transaction));
}));

app.post("/api/transactions/repayment", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const amount = parsePositiveAmount(req.body?.totalAmount);
  if (!amount) { res.status(400).json({ error: "A valid positive amount is required." }); return; }
  const transactionDate = parseCalendarDate(req.body?.date);
  if (!transactionDate) { res.status(400).json({ error: "A valid calendar date in YYYY-MM-DD form is required." }); return; }
  const note = parseOptionalNote(req.body?.note);
  if (!note.valid) { res.status(400).json({ error: "The note must be 200 characters or fewer." }); return; }
  const sourceAccountId = Number(req.body?.sourceAccountId);
  const receivingAccountId = Number(req.body?.receivingAccountId);
  if (!Number.isInteger(sourceAccountId) || sourceAccountId <= 0) { res.status(400).json({ error: "A valid source account is required." }); return; }
  if (!Number.isInteger(receivingAccountId) || receivingAccountId <= 0) { res.status(400).json({ error: "A valid loan-taken destination is required." }); return; }

  const prisma = getPrisma();
  const sourceAccount = await prisma.account.findUnique({ where: { id: sourceAccountId } });
  if (!sourceAccount) { res.status(404).json({ error: "Source account not found." }); return; }
  if (sourceAccount.ownerUserId !== user.id) { res.status(403).json({ error: "Source account access is not allowed." }); return; }
  if (sourceAccount.archivedAt) { res.status(400).json({ error: "This account is archived." }); return; }
  if (sourceAccount.type !== AccountType.CASH || (sourceAccount.subtype !== AccountSubtype.BANK && sourceAccount.subtype !== AccountSubtype.WALLET)) {
    res.status(400).json({ error: "Repayments must use a bank or wallet account." }); return;
  }

  const receivingAccount = await prisma.account.findUnique({ where: { id: receivingAccountId } });
  if (!receivingAccount) { res.status(404).json({ error: "Loan-taken account not found." }); return; }
  if (receivingAccount.ownerUserId !== user.id) { res.status(403).json({ error: "Loan-taken account access is not allowed." }); return; }
  if (receivingAccount.archivedAt) { res.status(400).json({ error: "This account is archived." }); return; }
  if (receivingAccount.type !== AccountType.LOAN_TAKEN || (receivingAccount.subtype !== AccountSubtype.CREDIT_CARD && receivingAccount.subtype !== AccountSubtype.OTHER)) {
    res.status(400).json({ error: "Repayments must use a loan-taken account." }); return;
  }

  let transaction;
  try {
    transaction = await prisma.$transaction((databaseTransaction) => assertCashBalancesNotNegative(
      databaseTransaction, user.id, [sourceAccountId], "Insufficient bank balance for this repayment.",
      () => databaseTransaction.transaction.create({
        data: {
          ownerUserId: user.id,
          formType: TransactionFormType.PAYMENT_OR_CHARGE,
          sourceAccountId,
          receivingAccountId,
          totalAmount: amount,
          transactionDate,
          note: note.value,
          allocations: { create: [{ accountId: receivingAccountId, allocationType: AllocationType.REPAYMENT, amount }] },
        },
        include: transactionInclude,
      }),
    ));
  } catch (error) {
    if (error instanceof CashOverdraftError) { res.status(400).json({ error: error.message }); return; }
    throw error;
  }
  res.status(201).json(transactionResponse(transaction));
}));

app.get("/api/transactions", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const transactions = await getPrisma().transaction.findMany({ where: { ownerUserId: user.id }, orderBy: [{ transactionDate: "desc" }, { id: "desc" }], include: transactionInclude });
  res.status(200).json(transactions.map(transactionResponse));
}));

// F-14 Transaction search and filtering (docs/sprints/sprint-2/F-14-transaction-search.md, decision D-9).
// Registered before /api/transactions/:transactionId so "search" is not read as a transaction ID.
const searchParameterNames = ["from", "to", "accountId", "formType", "allocationType", "minAmount", "maxAmount", "q", "favorite", "page", "pageSize"] as const;

function parsePositiveInteger(raw: string, maximum = Number.MAX_SAFE_INTEGER): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 && value <= maximum ? value : null;
}

app.get("/api/transactions/search", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const invalid = (name: string) => { res.status(400).json({ error: `Invalid search parameter: ${name}.` }); };
  const raw: Partial<Record<(typeof searchParameterNames)[number], string>> = {};
  for (const name of searchParameterNames) {
    const value = req.query[name];
    if (value === undefined) continue;
    if (typeof value !== "string") { invalid(name); return; }
    raw[name] = value;
  }

  const where: Prisma.TransactionWhereInput = { ownerUserId: user.id };
  const conditions: Prisma.TransactionWhereInput[] = [];

  const from = raw.from === undefined ? null : parseCalendarDate(raw.from);
  if (raw.from !== undefined && !from) { invalid("from"); return; }
  const to = raw.to === undefined ? null : parseCalendarDate(raw.to);
  if (raw.to !== undefined && !to) { invalid("to"); return; }
  if (from && to && from > to) { res.status(400).json({ error: "The start date must not be after the end date." }); return; }
  if (from || to) {
    // Inclusive range on calendar dates: up to the start of the day after `to`.
    where.transactionDate = { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 24 * 60 * 60 * 1000) } : {}) };
  }

  if (raw.accountId !== undefined) {
    const accountId = parsePositiveInteger(raw.accountId);
    if (!accountId) { invalid("accountId"); return; }
    // Owner scope stays on `where`, so another user's account ID simply matches nothing (no existence disclosure).
    conditions.push({ OR: [{ sourceAccountId: accountId }, { receivingAccountId: accountId }, { allocations: { some: { accountId } } }] });
  }

  if (raw.formType !== undefined) {
    if (!Object.values(TransactionFormType).includes(raw.formType as TransactionFormType)) { invalid("formType"); return; }
    where.formType = raw.formType as TransactionFormType;
  }

  if (raw.allocationType !== undefined) {
    if (!Object.values(AllocationType).includes(raw.allocationType as AllocationType)) { invalid("allocationType"); return; }
    conditions.push({ allocations: { some: { allocationType: raw.allocationType as AllocationType } } });
  }

  const minAmount = raw.minAmount === undefined ? null : parsePositiveAmount(raw.minAmount);
  if (raw.minAmount !== undefined && !minAmount) { invalid("minAmount"); return; }
  const maxAmount = raw.maxAmount === undefined ? null : parsePositiveAmount(raw.maxAmount);
  if (raw.maxAmount !== undefined && !maxAmount) { invalid("maxAmount"); return; }
  if (minAmount && maxAmount && minAmount.greaterThan(maxAmount)) {
    res.status(400).json({ error: "The minimum amount must not be above the maximum amount." }); return;
  }
  if (minAmount || maxAmount) where.totalAmount = { ...(minAmount ? { gte: minAmount } : {}), ...(maxAmount ? { lte: maxAmount } : {}) };

  if (raw.q !== undefined) {
    const text = raw.q.trim();
    if (text.length < 1 || text.length > 100) { invalid("q"); return; }
    where.note = { contains: text, mode: "insensitive" };
  }

  if (raw.favorite !== undefined) {
    // F-16: only "true" is accepted; it limits the result to favourites.
    if (raw.favorite !== "true") { invalid("favorite"); return; }
    where.favoritedAt = { not: null };
  }

  const page = raw.page === undefined ? 1 : parsePositiveInteger(raw.page);
  if (!page) { invalid("page"); return; }
  const pageSize = raw.pageSize === undefined ? 20 : parsePositiveInteger(raw.pageSize, 100);
  if (!pageSize) { invalid("pageSize"); return; }

  if (conditions.length > 0) where.AND = conditions;
  const prisma = getPrisma();
  const [total, transactions] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      orderBy: [{ transactionDate: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: transactionInclude,
    }),
  ]);
  res.status(200).json({ items: transactions.map(transactionResponse), page, pageSize, total });
}));

// F-16 favourites (docs/sprints/sprint-3/F-16-favorites.md, decision D-15). Registered before /:transactionId.
app.get("/api/transactions/favorites", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const readPositive = (name: "page" | "pageSize", fallback: number, maximum?: number) => {
    const value = req.query[name];
    if (value === undefined) return fallback;
    return typeof value === "string" ? parsePositiveInteger(value, maximum) : null;
  };
  const page = readPositive("page", 1);
  if (!page) { res.status(400).json({ error: "Invalid search parameter: page." }); return; }
  const pageSize = readPositive("pageSize", 20, 100);
  if (!pageSize) { res.status(400).json({ error: "Invalid search parameter: pageSize." }); return; }
  const where: Prisma.TransactionWhereInput = { ownerUserId: user.id, favoritedAt: { not: null } };
  const [total, transactions] = await Promise.all([
    getPrisma().transaction.count({ where }),
    getPrisma().transaction.findMany({
      where, orderBy: [{ favoritedAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize, include: transactionInclude,
    }),
  ]);
  res.status(200).json({ items: transactions.map(transactionResponse), page, pageSize, total });
}));

async function loadOwnTransaction(req: Request, res: Response) {
  const user = await requireUser(req, res);
  if (!user) return null;
  const transactionId = Number(req.params.transactionId);
  if (!Number.isInteger(transactionId) || transactionId <= 0) { res.status(400).json({ error: "A valid transaction ID is required." }); return null; }
  const transaction = await getPrisma().transaction.findUnique({ where: { id: transactionId }, include: transactionInclude });
  if (!transaction) { res.status(404).json({ error: "Transaction not found." }); return null; }
  if (transaction.ownerUserId !== user.id) { res.status(403).json({ error: "Transaction access is not allowed." }); return null; }
  return transaction;
}

// Marking is idempotent and keeps the first favoritedAt. Neither call changes updatedAt: the financial record is unchanged.
app.put("/api/transactions/:transactionId/favorite", asyncRoute(async (req, res) => {
  const transaction = await loadOwnTransaction(req, res);
  if (!transaction) return;
  if (transaction.favoritedAt) { res.status(200).json(transactionResponse(transaction)); return; }
  const updated = await getPrisma().transaction.update({
    where: { id: transaction.id }, data: { favoritedAt: new Date(), updatedAt: transaction.updatedAt }, include: transactionInclude,
  });
  res.status(200).json(transactionResponse(updated));
}));

app.delete("/api/transactions/:transactionId/favorite", asyncRoute(async (req, res) => {
  const transaction = await loadOwnTransaction(req, res);
  if (!transaction) return;
  if (transaction.favoritedAt) {
    await getPrisma().transaction.update({ where: { id: transaction.id }, data: { favoritedAt: null, updatedAt: transaction.updatedAt } });
  }
  res.status(204).end();
}));

app.get("/api/transactions/:transactionId", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const transactionId = Number(req.params.transactionId);
  if (!Number.isInteger(transactionId) || transactionId <= 0) { res.status(400).json({ error: "A valid transaction ID is required." }); return; }
  const transaction = await getPrisma().transaction.findUnique({ where: { id: transactionId }, include: transactionInclude });
  if (!transaction) { res.status(404).json({ error: "Transaction not found." }); return; }
  if (transaction.ownerUserId !== user.id) { res.status(403).json({ error: "Transaction access is not allowed." }); return; }
  res.status(200).json(transactionResponse(transaction));
}));

// F-13 Transaction corrections (docs/sprints/sprint-2/F-13-transaction-corrections.md, decision D-6).
const correctionOverdraftMessage = "This change would make a cash account balance negative.";

type CorrectableTransaction = {
  id: number;
  ownerUserId: number;
  formType: TransactionFormType;
  sourceAccountId: number | null;
  receivingAccountId: number | null;
  allocations: Array<{ accountId: number }>;
};

function referencedAccountIds(transaction: Pick<CorrectableTransaction, "sourceAccountId" | "receivingAccountId" | "allocations">): number[] {
  return [transaction.sourceAccountId, transaction.receivingAccountId, ...transaction.allocations.map((line) => line.accountId)]
    .filter((accountId): accountId is number => accountId !== null);
}

async function loadCorrectableTransaction(req: Request, res: Response): Promise<{ user: SafeUser; transaction: CorrectableTransaction } | null> {
  const user = await requireUser(req, res);
  if (!user) return null;
  const transactionId = Number(req.params.transactionId);
  if (!Number.isInteger(transactionId) || transactionId <= 0) { res.status(400).json({ error: "A valid transaction ID is required." }); return null; }
  const transaction = await getPrisma().transaction.findUnique({
    where: { id: transactionId },
    select: { id: true, ownerUserId: true, formType: true, sourceAccountId: true, receivingAccountId: true, allocations: { select: { accountId: true } } },
  });
  if (!transaction) { res.status(404).json({ error: "Transaction not found." }); return null; }
  if (transaction.ownerUserId !== user.id) { res.status(403).json({ error: "Transaction access is not allowed." }); return null; }
  return { user, transaction };
}

// Locks every affected Cash and Loan Given account (ascending ID), runs the write, then rejects it with a
// rollback if any affected Cash balance (BR-12) or Loan Given balance (BR-14) would be below 0.00.
async function correctWithBalanceChecks<T>(
  databaseTransaction: Prisma.TransactionClient,
  ownerUserId: number,
  affectedAccountIds: number[],
  write: () => Promise<T>,
): Promise<T> {
  const accounts = await databaseTransaction.account.findMany({
    where: { ownerUserId, id: { in: [...new Set(affectedAccountIds)] }, type: { in: [AccountType.CASH, AccountType.LOAN_GIVEN] } },
    select: { id: true, type: true },
  });
  const loanGivenIds = accounts.filter((account) => account.type === AccountType.LOAN_GIVEN).map((account) => account.id).sort((left, right) => left - right);
  if (loanGivenIds.length > 0) {
    await databaseTransaction.$queryRaw<Array<{ id: number }>>(Prisma.sql`
      SELECT "id" FROM "Account" WHERE "ownerUserId" = ${ownerUserId} AND "id" IN (${Prisma.join(loanGivenIds)}) ORDER BY "id" FOR UPDATE
    `);
  }
  const cashIds = accounts.filter((account) => account.type === AccountType.CASH).map((account) => account.id);
  return assertCashBalancesNotNegative(databaseTransaction, ownerUserId, cashIds, correctionOverdraftMessage, async () => {
    const result = await write();
    if (loanGivenIds.length > 0) {
      const balances = await calculateAccountBalances(databaseTransaction, ownerUserId);
      const balanceById = new Map(balances.map(({ accountId, balance }) => [accountId, new Prisma.Decimal(balance)]));
      if (loanGivenIds.some((accountId) => balanceById.get(accountId)?.isNegative() ?? false)) throw new LoanGivenOverpaymentError();
    }
    return result;
  });
}

app.patch("/api/transactions/:transactionId", asyncRoute(async (req, res) => {
  const loaded = await loadCorrectableTransaction(req, res);
  if (!loaded) return;
  const { user, transaction: original } = loaded;
  const isPayment = original.formType === TransactionFormType.PAYMENT_OR_CHARGE;
  if ((isPayment && req.body?.receivingAccountId !== undefined) || (!isPayment && req.body?.sourceAccountId !== undefined)) {
    res.status(400).json({ error: "The transaction form type cannot be changed." }); return;
  }

  const keptArchivedAccountIds = new Set(referencedAccountIds(original));
  const input = isPayment
    ? await validatePaymentInput(req.body, user.id, keptArchivedAccountIds)
    : await validateReceiveInput(req.body, user.id, keptArchivedAccountIds);
  if (!input.ok) { res.status(input.status).json({ error: input.error }); return; }

  let sourceAccountId: number | null = null;
  let receivingAccountId: number | null = null;
  if ("sourceAccountId" in input) {
    sourceAccountId = input.sourceAccountId;
    // A payment-form receivingAccountId is informational only (D-10). Keep it for a transfer or repayment that is still a single line.
    const onlyLine = input.allocationData.length === 1 ? input.allocationData[0] : null;
    receivingAccountId = original.receivingAccountId !== null && onlyLine
      && (onlyLine.allocationType === AllocationType.TRANSFER || onlyLine.allocationType === AllocationType.REPAYMENT)
      ? onlyLine.accountId : null;
  } else {
    receivingAccountId = input.receivingAccountId;
  }
  const affectedAccountIds = [
    ...referencedAccountIds(original),
    ...referencedAccountIds({ sourceAccountId, receivingAccountId, allocations: input.allocationData }),
  ];

  const prisma = getPrisma();
  let updated;
  try {
    updated = await prisma.$transaction((databaseTransaction) => correctWithBalanceChecks(databaseTransaction, user.id, affectedAccountIds, async () => {
      await databaseTransaction.allocationLine.deleteMany({ where: { transactionId: original.id } });
      return databaseTransaction.transaction.update({
        where: { id: original.id },
        data: {
          sourceAccountId,
          receivingAccountId,
          totalAmount: input.amount,
          transactionDate: input.transactionDate,
          note: input.note,
          allocations: { create: input.allocationData },
        },
        include: transactionInclude,
      });
    }));
  } catch (error) {
    if (error instanceof CashOverdraftError || error instanceof LoanGivenOverpaymentError) { res.status(400).json({ error: error.message }); return; }
    throw error;
  }
  res.status(200).json(transactionResponse(updated));
}));

app.delete("/api/transactions/:transactionId", asyncRoute(async (req, res) => {
  const loaded = await loadCorrectableTransaction(req, res);
  if (!loaded) return;
  const { user, transaction } = loaded;
  try {
    await getPrisma().$transaction((databaseTransaction) => correctWithBalanceChecks(
      databaseTransaction, user.id, referencedAccountIds(transaction),
      () => databaseTransaction.transaction.delete({ where: { id: transaction.id } }),
    ));
  } catch (error) {
    if (error instanceof CashOverdraftError || error instanceof LoanGivenOverpaymentError) { res.status(400).json({ error: error.message }); return; }
    throw error;
  }
  res.status(204).end();
}));

app.get("/api/summaries", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const lines = await getPrisma().allocationLine.groupBy({ by: ["allocationType"], where: { transaction: { ownerUserId: user.id } }, _sum: { amount: true } });
  const sumFor = (type: AllocationType) => lines.find((line) => line.allocationType === type)?._sum.amount?.toString() ?? "0";
  const prisma = getPrisma();
  const [balances, accounts] = await Promise.all([
    calculateAccountBalances(prisma, user.id),
    prisma.account.findMany({ where: { ownerUserId: user.id }, select: { id: true, type: true } }),
  ]);
  const balanceById = new Map(balances.map((account) => [account.accountId, new Prisma.Decimal(account.balance)]));
  let loansGivenOutstanding = new Prisma.Decimal(0);
  let loansTakenOutstanding = new Prisma.Decimal(0);
  for (const account of accounts) {
    const balance = balanceById.get(account.id);
    if (!balance) continue;
    if (account.type === AccountType.LOAN_GIVEN && balance.isPositive()) loansGivenOutstanding = loansGivenOutstanding.add(balance);
    if (account.type === AccountType.LOAN_TAKEN && balance.isNegative()) loansTakenOutstanding = loansTakenOutstanding.sub(balance);
  }
  res.status(200).json({
    income: sumFor(AllocationType.INCOME),
    expenses: sumFor(AllocationType.EXPENSE),
    loansGivenOutstanding: loansGivenOutstanding.toString(),
    loansTakenOutstanding: loansTakenOutstanding.toString(),
  });
}));

app.get("/api/summaries/balances", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const balances = await calculateAccountBalances(getPrisma(), user.id);
  res.status(200).json({ accounts: balances });
}));

// F-15 and F-18 share this owner-filtered category aggregation (BR-03).
async function getCategorySummaryData(ownerUserId: number, fromDate: Date, toExclusive: Date) {
  const prisma = getPrisma();
  const categoryTypes = [AccountType.INCOME, AccountType.EXPENSE];
  const [categoryAccounts, lineSums] = await Promise.all([
    prisma.account.findMany({ where: { ownerUserId, type: { in: categoryTypes } }, select: { id: true, name: true, type: true, archivedAt: true } }),
    prisma.allocationLine.groupBy({
      by: ["accountId", "allocationType"],
      where: {
        allocationType: { in: [AllocationType.INCOME, AllocationType.EXPENSE] },
        // Inclusive calendar range: up to the start of the day after `to` (same rule as F-14).
        transaction: { ownerUserId, transactionDate: { gte: fromDate, lt: toExclusive } },
      },
      _sum: { amount: true },
    }),
  ]);

  const totalFor = (account: { id: number; type: AccountType }) => lineSums
    .filter((line) => line.accountId === account.id && String(line.allocationType) === String(account.type))
    .reduce((sum, line) => sum.add(line._sum.amount ?? 0), new Prisma.Decimal(0));
  const categories = categoryAccounts
    .map((account) => ({ account, total: totalFor(account) }))
    .filter(({ account, total }) => account.archivedAt === null || !total.isZero())
    .sort((left, right) => {
      if (left.account.type !== right.account.type) return left.account.type === AccountType.EXPENSE ? -1 : 1;
      const byTotal = right.total.comparedTo(left.total);
      if (byTotal !== 0) return byTotal;
      if (left.account.name !== right.account.name) return left.account.name < right.account.name ? -1 : 1;
      return left.account.id - right.account.id;
    });
  const sumOf = (type: AccountType) => categories
    .filter(({ account }) => account.type === type)
    .reduce((sum, { total }) => sum.add(total), new Prisma.Decimal(0));

  return {
    income: sumOf(AccountType.INCOME).toString(),
    expenses: sumOf(AccountType.EXPENSE).toString(),
    categories: categories.map(({ account, total }) => ({
      accountId: account.id, name: account.name, type: account.type, archived: account.archivedAt !== null, total: total.toString(),
    })),
  };
}

function parseReportMonth(raw: unknown) {
  if (typeof raw !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw) || Number(raw.slice(0, 4)) < 1) return null;
  const date = new Date(`${raw}-01T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 7) !== raw) return null;
  return { text: raw, year: Number(raw.slice(0, 4)), month: Number(raw.slice(5, 7)), date };
}

// F-15 category spending summaries (docs/sprints/sprint-3/F-15-category-summaries.md). Both dates are required (D-14),
// so the result never depends on the server clock. Only INCOME and EXPENSE lines count (BR-03).
app.get("/api/summaries/categories", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const readDate = (name: "from" | "to") => {
    const value = req.query[name];
    return typeof value === "string" ? { text: value, date: parseCalendarDate(value) } : null;
  };
  const from = readDate("from");
  if (!from?.date) { res.status(400).json({ error: "Invalid summary parameter: from." }); return; }
  const to = readDate("to");
  if (!to?.date) { res.status(400).json({ error: "Invalid summary parameter: to." }); return; }
  if (from.date > to.date) { res.status(400).json({ error: "The start date must not be after the end date." }); return; }

  const summary = await getCategorySummaryData(user.id, from.date, new Date(to.date.getTime() + 24 * 60 * 60 * 1000));
  res.status(200).json({ from: from.text, to: to.text, ...summary });
}));

// F-18 monthly report (docs/sprints/sprint-3/F-18-reports.md).
app.get("/api/summaries/report", asyncRoute(async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const from = parseReportMonth(req.query.from);
  if (!from) { res.status(400).json({ error: "Invalid report parameter: from." }); return; }
  const to = parseReportMonth(req.query.to);
  if (!to) { res.status(400).json({ error: "Invalid report parameter: to." }); return; }
  if (from.year * 12 + from.month > to.year * 12 + to.month) {
    res.status(400).json({ error: "The start month must not be after the end month." }); return;
  }
  const monthCount = (to.year - from.year) * 12 + to.month - from.month + 1;
  if (monthCount > 24) { res.status(400).json({ error: "A report can cover at most 24 months." }); return; }

  const endExclusive = new Date(to.date);
  endExclusive.setUTCMonth(endExclusive.getUTCMonth() + 1);
  const prisma = getPrisma();
  const [categorySummary, lines] = await Promise.all([
    getCategorySummaryData(user.id, from.date, endExclusive),
    prisma.allocationLine.findMany({
      where: {
        allocationType: { in: [AllocationType.INCOME, AllocationType.EXPENSE] },
        transaction: { ownerUserId: user.id, transactionDate: { gte: from.date, lt: endExclusive } },
      },
      select: { allocationType: true, amount: true, transaction: { select: { transactionDate: true } } },
    }),
  ]);
  const monthly = new Map<string, { income: Prisma.Decimal; expenses: Prisma.Decimal }>();
  for (let offset = 0; offset < monthCount; offset += 1) {
    const index = from.year * 12 + from.month - 1 + offset;
    const month = `${String(Math.floor(index / 12)).padStart(4, "0")}-${String(index % 12 + 1).padStart(2, "0")}`;
    monthly.set(month, { income: new Prisma.Decimal(0), expenses: new Prisma.Decimal(0) });
  }
  for (const line of lines) {
    const bucket = monthly.get(line.transaction.transactionDate.toISOString().slice(0, 7));
    if (!bucket) continue;
    if (line.allocationType === AllocationType.INCOME) bucket.income = bucket.income.add(line.amount);
    else if (line.allocationType === AllocationType.EXPENSE) bucket.expenses = bucket.expenses.add(line.amount);
  }
  const months = [...monthly].map(([month, values]) => ({
    month, income: values.income.toString(), expenses: values.expenses.toString(), net: values.income.sub(values.expenses).toString(),
  }));
  const totals = months.reduce((sum, month) => ({
    income: sum.income.add(month.income), expenses: sum.expenses.add(month.expenses),
  }), { income: new Prisma.Decimal(0), expenses: new Prisma.Decimal(0) });
  res.status(200).json({
    from: from.text, to: to.text, months,
    totals: { income: totals.income.toString(), expenses: totals.expenses.toString(), net: totals.income.sub(totals.expenses).toString() },
    categories: categorySummary.categories,
  });
}));

app.get("/api/admin/users", asyncRoute(async (req, res) => {
  if (!(await requireAdministrator(req, res))) return;
  const users = await getPrisma().user.findMany({
    select: { id: true, name: true, email: true, role: true, enabled: true, createdAt: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  res.status(200).json(users);
}));

app.patch("/api/admin/users/:userId/status", asyncRoute(async (req, res) => {
  if (!(await requireAdministrator(req, res))) return;
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0 || typeof req.body?.enabled !== "boolean") {
    res.status(400).json({ error: "A valid user ID and enabled status are required." }); return;
  }
  const user = await getPrisma().user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, role: true, enabled: true, createdAt: true } });
  if (!user) { res.status(404).json({ error: "User not found." }); return; }
  const updated = await getPrisma().user.update({ where: { id: userId }, data: { enabled: req.body.enabled }, select: { id: true, name: true, email: true, role: true, enabled: true, createdAt: true } });
  if (!updated.enabled) await endUserSessions(userId);
  res.status(200).json(updated);
}));

// Serve the built React app when STATIC_DIR is set (in the Docker image).
// Unset in tests and local `npm run dev`, so they are unaffected.
const staticDir = process.env.STATIC_DIR;
if (staticDir) {
  app.use(express.static(staticDir));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(staticDir, "index.html")));
}

app.use((_error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  res.status(500).json({ error: "Unable to complete the request." });
});
