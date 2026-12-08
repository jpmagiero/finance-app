import { type ExpenseShareInput, expenseShareSchema } from "@finance/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../db";
import { householdMembers, householdPeople, settings, transactions, users } from "../db/schema";
import { badRequest, forbidden, notFound } from "../lib/http";
import { createId } from "../lib/ids";
import { now } from "../lib/normalize";
import { requireUsableAccount } from "./accounts-service";
import type { Identity } from "./auth-service";
import { createTransaction, getTransaction, setExpenseShareAccount } from "./transactions-service";

type ShareActor = Pick<Identity, "userId" | "householdId">;

export function createExpenseShares(input: ExpenseShareInput, actor: ShareActor) {
  const value = expenseShareSchema.parse(input);
  if (value.householdId !== actor.householdId) notFound();
  return db.transaction(
    () => {
      const participants = db
        .select({ id: householdPeople.id })
        .from(householdPeople)
        .innerJoin(users, and(eq(users.id, householdPeople.userId), eq(users.isActive, true)))
        .innerJoin(
          householdMembers,
          and(
            eq(householdMembers.userId, users.id),
            eq(householdMembers.householdId, actor.householdId),
          ),
        )
        .where(
          and(
            eq(householdPeople.householdId, actor.householdId),
            eq(householdPeople.isActive, true),
            inArray(
              householdPeople.id,
              value.shares.map((share) => share.personId),
            ),
          ),
        )
        .all();
      if (participants.length !== value.shares.length)
        badRequest("Cada participante precisa ser uma pessoa ativa com login nesta casa.");

      const groupId = createId();
      const currency =
        db
          .select({ currency: settings.currency })
          .from(settings)
          .where(eq(settings.householdId, actor.householdId))
          .get()?.currency ?? "BRL";
      return value.shares.map((share) =>
        createTransaction(
          {
            householdId: actor.householdId,
            type: "expense",
            status: "pending",
            description: value.description,
            transactionDate: value.transactionDate,
            payeeId: value.payeeId,
            personId: share.personId,
            amountCents: share.amountCents,
            splits: [{ categoryId: value.categoryId, amountCents: share.amountCents }],
            tagIds: [],
          },
          actor.userId,
          { expenseShareGroupId: groupId, expenseShareCurrency: currency },
        ),
      );
    },
    { behavior: "immediate" },
  );
}

function getShare(id: string, actor: ShareActor) {
  const share = getTransaction(id);
  if (!share.expenseShareGroupId || share.householdId !== actor.householdId) notFound();
  return { ...share, expenseShareGroupId: share.expenseShareGroupId };
}

function ownShare(id: string, actor: ShareActor) {
  const share = getShare(id, actor);
  const person =
    share.personId &&
    db
      .select({ id: householdPeople.id })
      .from(householdPeople)
      .where(
        and(
          eq(householdPeople.id, share.personId),
          eq(householdPeople.householdId, actor.householdId),
          eq(householdPeople.userId, actor.userId),
        ),
      )
      .get();
  if (!person) forbidden("Cada participante confirma ou desfaz somente a propria parte.");
  return share;
}

export function confirmExpenseShare(id: string, accountId: string, actor: ShareActor) {
  return db.transaction(
    () => {
      const share = ownShare(id, actor);
      const account = requireUsableAccount(accountId, actor.householdId, actor.userId);
      if (share.status === "confirmed" && share.accountId === accountId) return share;
      if (share.status !== "pending")
        badRequest("A parte ja foi confirmada. Desfaca antes de trocar a conta.");
      if (account.isArchived) badRequest("Escolha uma conta ativa.");
      if (account.currency !== share.expenseShareCurrency)
        badRequest("A conta precisa ter a mesma moeda do rateio.");
      return setExpenseShareAccount(share, account.id);
    },
    { behavior: "immediate" },
  );
}

export function undoExpenseShare(id: string, actor: ShareActor) {
  return db.transaction(
    () => {
      const share = ownShare(id, actor);
      if (share.status === "pending") return share;
      if (share.status !== "confirmed" || !share.accountId)
        badRequest("A parte nao esta confirmada.");
      requireUsableAccount(share.accountId, actor.householdId, actor.userId);
      return setExpenseShareAccount(share, null);
    },
    { behavior: "immediate" },
  );
}

export function cancelExpenseGroup(id: string, actor: ShareActor) {
  return db.transaction(
    () => {
      const share = getShare(id, actor);
      if (share.createdByUserId !== actor.userId)
        forbidden("Somente quem criou pode cancelar o rateio.");
      const scope = and(
        eq(transactions.householdId, actor.householdId),
        eq(transactions.expenseShareGroupId, share.expenseShareGroupId),
        isNull(transactions.deletedAt),
      );
      const confirmed = db
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(scope, eq(transactions.status, "confirmed")))
        .get();
      if (confirmed) badRequest("As partes confirmadas precisam ser desfeitas antes de cancelar.");
      const timestamp = now();
      db.update(transactions)
        .set({ deletedAt: timestamp, updatedAt: timestamp })
        .where(scope)
        .run();
    },
    { behavior: "immediate" },
  );
}
