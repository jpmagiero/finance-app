import {
  type CreateAccountInput,
  createAccountSchema,
  type UpdateAccountInput,
  updateAccountSchema,
} from "@finance/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "../db";
import { accounts, householdPeople, recurringTransactions, transactions } from "../db/schema";
import { badRequest, forbidden, notFound } from "../lib/http";
import { createId } from "../lib/ids";
import { moneyAsBigInt, safeMoneyCents } from "../lib/money";
import { now } from "../lib/normalize";
import type { Identity } from "./auth-service";
import { ensurePersonBelongsToHousehold } from "./common-service";

type Account = typeof accounts.$inferSelect;
type AccountActor = Pick<Identity, "householdId" | "userId" | "role">;

function canUseAccount(account: Pick<Account, "isShared" | "ownerUserId">, userId: string) {
  return account.isShared || account.ownerUserId === userId;
}

function visibleAccountCondition(householdId: string, userId: string) {
  return and(
    eq(accounts.householdId, householdId),
    or(eq(accounts.isShared, true), eq(accounts.ownerUserId, userId)),
  );
}

export function presentAccount(account: Account, actor: AccountActor) {
  if (account.householdId !== actor.householdId || !canUseAccount(account, actor.userId))
    notFound("Conta nao encontrada.");
  const { ownerUserId: _ownerUserId, ...record } = account;
  return { ...record, canUse: true, canManage: !account.isShared || actor.role !== "member" };
}

export function requireUsableAccount(id: string, householdId: string, userId: string) {
  const account = db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, id), visibleAccountCondition(householdId, userId)))
    .get();
  if (!account) notFound("Conta nao encontrada.");
  return account;
}

function requireManagedAccount(id: string, actor: AccountActor) {
  const account = requireUsableAccount(id, actor.householdId, actor.userId);
  if (account.isShared && actor.role === "member")
    forbidden("Somente administradores podem alterar contas compartilhadas.");
  return account;
}

export function accountReferences(householdId: string, userId: string) {
  const rows = db
    .select({
      id: accounts.id,
      currency: accounts.currency,
      isShared: accounts.isShared,
      ownerUserId: accounts.ownerUserId,
    })
    .from(accounts)
    .where(eq(accounts.householdId, householdId))
    .all();
  return new Map(
    rows.map((account) => [
      account.id,
      { currency: account.currency, visible: canUseAccount(account, userId) },
    ]),
  );
}

function findAccountPerson(householdId: string, userId: string) {
  return db
    .select()
    .from(householdPeople)
    .where(and(eq(householdPeople.householdId, householdId), eq(householdPeople.userId, userId)))
    .get();
}

type ListAccountsInput = {
  householdId: string;
  includeArchived?: boolean;
};

export function listAccounts(input: ListAccountsInput, actor: AccountActor) {
  if (input.householdId !== actor.householdId) notFound();
  const conditions = [visibleAccountCondition(input.householdId, actor.userId)];
  if (!input.includeArchived) {
    conditions.push(eq(accounts.isArchived, false));
  }
  return db
    .select()
    .from(accounts)
    .where(and(...conditions))
    .all();
}

function getAccount(id: string) {
  const account = db.select().from(accounts).where(eq(accounts.id, id)).get();
  if (!account) {
    notFound("Conta nao encontrada.");
  }
  return account;
}

export function createAccount(input: CreateAccountInput, actor: AccountActor) {
  input = createAccountSchema.parse(input);
  if (input.householdId !== actor.householdId) notFound();
  if (input.isShared && actor.role === "member")
    forbidden("Somente administradores podem cadastrar contas compartilhadas.");
  const person = input.personId
    ? ensurePersonBelongsToHousehold(input.personId, input.householdId)
    : input.isShared
      ? undefined
      : findAccountPerson(input.householdId, actor.userId);
  if (!input.isShared && input.personId && person?.userId !== actor.userId)
    forbidden("Uma conta pessoal so pode ser vinculada ao login do titular.");
  const id = createId();
  db.insert(accounts)
    .values({
      id,
      householdId: input.householdId,
      personId: person?.id ?? null,
      ownerUserId: input.isShared ? null : actor.userId,
      name: input.name,
      type: input.type,
      institution: input.institution ?? null,
      currency: input.currency,
      initialBalanceCents: input.initialBalanceCents,
      currentBalanceCents: input.initialBalanceCents,
      creditLimitCents: input.creditLimitCents ?? null,
      statementClosingDay: input.statementClosingDay ?? null,
      statementDueDay: input.statementDueDay ?? null,
      isShared: input.isShared,
    })
    .run();
  return getAccount(id);
}

function calculateAccountBalance(id: string, initialBalanceCents: number) {
  const rows = db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.status, "confirmed"),
        isNull(transactions.deletedAt),
        or(eq(transactions.accountId, id), eq(transactions.transferAccountId, id)),
      ),
    )
    .all();
  // Accumulate exactly, even if intermediate sums exceed the number range.
  const balance = rows.reduce((sum, transaction) => {
    const amount = moneyAsBigInt(transaction.amountCents);
    if (transaction.type === "income" && transaction.accountId === id) return sum + amount;
    if (transaction.type === "expense" && transaction.accountId === id) return sum - amount;
    if (transaction.type === "transfer") {
      if (transaction.accountId === id) return sum - amount;
      if (transaction.transferAccountId === id) return sum + amount;
    }
    return sum;
  }, moneyAsBigInt(initialBalanceCents));
  return safeMoneyCents(balance);
}

export function updateAccount(id: string, input: UpdateAccountInput, actor: AccountActor) {
  input = updateAccountSchema.parse(input);
  return db.transaction(
    () => {
      const account = requireManagedAccount(id, actor);
      const isShared = input.isShared ?? account.isShared;
      if (isShared && actor.role === "member")
        forbidden("Somente administradores podem compartilhar contas.");
      let personId = account.personId;
      if (input.personId) {
        const person = ensurePersonBelongsToHousehold(input.personId, account.householdId);
        if (!isShared && person.userId !== actor.userId)
          forbidden("Uma conta pessoal so pode ser vinculada ao login do titular.");
        personId = person.id;
      } else if (isShared && input.personId === null) {
        personId = null;
      } else if (!isShared && (account.isShared || input.personId === null || !personId)) {
        personId = findAccountPerson(account.householdId, actor.userId)?.id ?? null;
      }
      const ownerUserId = isShared ? null : actor.userId;
      if (input.currency !== undefined && input.currency !== account.currency) {
        const usage = db
          .select({ id: transactions.id })
          .from(transactions)
          .where(or(eq(transactions.accountId, id), eq(transactions.transferAccountId, id)))
          .get();
        if (
          usage ||
          db
            .select()
            .from(recurringTransactions)
            .where(eq(recurringTransactions.accountId, id))
            .get()
        ) {
          badRequest("A moeda de uma conta com historico ou recorrencia nao pode ser alterada.");
        }
      }
      const initialBalanceCents = input.initialBalanceCents ?? account.initialBalanceCents;
      const currentBalanceCents =
        input.initialBalanceCents === undefined
          ? account.currentBalanceCents
          : calculateAccountBalance(id, initialBalanceCents);
      db.update(accounts)
        .set({
          personId,
          ownerUserId,
          name: input.name ?? account.name,
          type: input.type ?? account.type,
          institution: input.institution === undefined ? account.institution : input.institution,
          currency: input.currency ?? account.currency,
          initialBalanceCents,
          currentBalanceCents,
          creditLimitCents:
            input.creditLimitCents === undefined
              ? account.creditLimitCents
              : input.creditLimitCents,
          statementClosingDay:
            input.statementClosingDay === undefined
              ? account.statementClosingDay
              : input.statementClosingDay,
          statementDueDay:
            input.statementDueDay === undefined ? account.statementDueDay : input.statementDueDay,
          isShared,
          updatedAt: now(),
        })
        .where(eq(accounts.id, id))
        .run();
      return getAccount(id);
    },
    { behavior: "immediate" },
  );
}

export function setAccountArchived(id: string, isArchived: boolean, actor: AccountActor) {
  db.transaction(
    () => {
      requireManagedAccount(id, actor);
      db.update(accounts).set({ isArchived, updatedAt: now() }).where(eq(accounts.id, id)).run();
    },
    { behavior: "immediate" },
  );
}

export function recalculateAccountBalance(id: string, actor: AccountActor) {
  return db.transaction(
    () => {
      const account = requireManagedAccount(id, actor);
      const currentBalanceCents = calculateAccountBalance(id, account.initialBalanceCents);
      db.update(accounts)
        .set({ currentBalanceCents, updatedAt: now() })
        .where(eq(accounts.id, id))
        .run();
      return getAccount(id);
    },
    { behavior: "immediate" },
  );
}
