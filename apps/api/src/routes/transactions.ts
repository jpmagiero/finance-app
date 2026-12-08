import {
  confirmExpenseShareSchema,
  createTransactionSchema,
  dateStringSchema,
  expenseShareSchema,
} from "@finance/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  dateStringProperty,
  genericObjectResponseSchema,
  idParamSchema,
  moneyCentsProperty,
  noContentResponseSchema,
  nullableStringProperty,
  recordProperties,
  timestampProperties,
} from "../lib/docs";
import { handleRouteError } from "../lib/http";
import {
  cancelExpenseGroup,
  confirmExpenseShare,
  createExpenseShares,
  undoExpenseShare,
} from "../services/expense-shares-service";
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  listTransactionPage,
  listTransactions,
  transactionForViewer,
  transactionsForViewer,
  updateTransaction,
} from "../services/transactions-service";

const listTransactionsQuerySchema = z
  .object({
    householdId: z.string().min(1),
    personId: z.string().min(1).optional(),
    accountId: z.string().min(1).optional(),
    type: z.enum(["income", "expense", "transfer", "adjustment"]).optional(),
    status: z.enum(["pending", "confirmed", "canceled"]).optional(),
    from: dateStringSchema.optional(),
    to: dateStringSchema.optional(),
    page: z.coerce.number().int().min(1).max(1000000).optional(),
    search: z.string().trim().max(180).optional(),
    categoryId: z.string().min(1).optional(),
    tagId: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: "A data inicial deve ser menor ou igual a final.",
    path: ["to"],
  });

const idParamsSchema = z.object({
  id: z.string().min(1),
});

export const transactionBodySchema = {
  type: "object",
  required: ["householdId", "type", "amountCents", "transactionDate", "splits"],
  properties: {
    householdId: { type: "string" },
    personId: nullableStringProperty,
    accountId: nullableStringProperty,
    payeeId: nullableStringProperty,
    type: { type: "string", enum: ["income", "expense", "transfer"] },
    status: {
      type: "string",
      enum: ["pending", "confirmed", "canceled"],
      default: "confirmed",
    },
    amountCents: { ...moneyCentsProperty, minimum: 1 },
    description: nullableStringProperty,
    notes: nullableStringProperty,
    transactionDate: dateStringProperty,
    competenceDate: { ...dateStringProperty, nullable: true },
    transferAccountId: nullableStringProperty,
    splits: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["amountCents"],
        properties: {
          categoryId: nullableStringProperty,
          amountCents: { ...moneyCentsProperty, minimum: 1 },
          description: nullableStringProperty,
        },
      },
    },
    tagIds: {
      type: "array",
      items: { type: "string" },
      default: [],
    },
  },
} as const;

const shareAmount = transactionBodySchema.properties.amountCents;
const createSharesBodySchema = {
  type: "object",
  required: ["householdId", "description", "transactionDate", "amountCents", "shares"],
  properties: {
    householdId: { type: "string" },
    description: { type: "string", minLength: 1, maxLength: 180 },
    transactionDate: dateStringProperty,
    payeeId: nullableStringProperty,
    categoryId: nullableStringProperty,
    amountCents: shareAmount,
    shares: {
      type: "array",
      minItems: 2,
      items: {
        type: "object",
        required: ["personId", "amountCents"],
        properties: { personId: { type: "string" }, amountCents: shareAmount },
      },
    },
  },
} as const;

const {
  splits: _requestSplits,
  tagIds: _requestTagIds,
  ...transactionRecordProperties
} = transactionBodySchema.properties;

const transactionResponseSchema = {
  ...genericObjectResponseSchema,
  properties: {
    ...transactionRecordProperties,
    status: { type: "string", enum: transactionBodySchema.properties.status.enum },
    amountCents: moneyCentsProperty,
    transactionDate: { type: "string", description: "Data do lançamento (AAAA-MM-DD)." },
    competenceDate: {
      ...nullableStringProperty,
      description: "Data de competência informada (AAAA-MM-DD).",
    },
    ...recordProperties,
    type: { type: "string", enum: [...transactionBodySchema.properties.type.enum, "adjustment"] },
    accountId: {
      ...nullableStringProperty,
      description: "Conta de origem, quando acessível à sessão.",
    },
    transferAccountId: {
      ...nullableStringProperty,
      description: "Conta de destino, quando acessível à sessão.",
    },
    currency: {
      ...nullableStringProperty,
      description: "Moeda da operação; quando ausente, vale a moeda da casa.",
    },
    canManage: {
      type: "boolean",
      description: "Permissão sobre as contas vinculadas. Uma parte de rateio usa ações próprias.",
    },
    isRecurring: { type: "boolean" },
    recurringTransactionId: nullableStringProperty,
    occurrenceDate: nullableStringProperty,
    createdByUserId: nullableStringProperty,
    linkedTransactionId: nullableStringProperty,
    deletedAt: nullableStringProperty,
    expenseShareGroupId: {
      ...nullableStringProperty,
      description: "Identificador comum às partes de um rateio.",
    },
    expenseShareCurrency: nullableStringProperty,
  },
} as const;
const transactionDetailSchema = {
  ...transactionResponseSchema,
  properties: {
    ...transactionResponseSchema.properties,
    tagIds: { type: "array", items: { type: "string" } },
    splits: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: true,
        properties: {
          id: { type: "string" },
          transactionId: { type: "string" },
          categoryId: nullableStringProperty,
          amountCents: moneyCentsProperty,
          description: nullableStringProperty,
          ...timestampProperties,
        },
      },
    },
  },
} as const;

const transactionListResponseSchema = {
  type: "array",
  items: transactionResponseSchema,
} as const;

export const transactionRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/expense-shares",
    {
      schema: {
        tags: ["Expense Shares"],
        summary: "Cria as partes pendentes de uma despesa rateada",
        description:
          "Informe duas ou mais pessoas com login ativo. A soma das partes deve ser igual ao total da despesa.",
        body: createSharesBodySchema,
        response: { 201: { type: "array", items: transactionDetailSchema } },
      },
    },
    async (request, reply) => {
      const { householdId, userId } = request.identity;
      const shares = createExpenseShares(expenseShareSchema.parse(request.body), request.identity);
      return reply.code(201).send(transactionsForViewer(shares, householdId, userId));
    },
  );
  app.post(
    "/:id/share-confirmation",
    {
      schema: {
        tags: ["Expense Shares"],
        summary: "Confirma a propria parte e debita a conta escolhida",
        params: idParamSchema,
        body: {
          type: "object",
          required: ["accountId"],
          properties: { accountId: { type: "string" } },
        },
        response: { 200: transactionDetailSchema },
      },
    },
    async (request) =>
      transactionForViewer(
        confirmExpenseShare(
          idParamsSchema.parse(request.params).id,
          confirmExpenseShareSchema.parse(request.body).accountId,
          request.identity,
        ),
        request.identity.userId,
      ),
  );
  app.delete(
    "/:id/share-confirmation",
    {
      schema: {
        tags: ["Expense Shares"],
        summary: "Desfaz a confirmacao da propria parte e reverte o debito",
        params: idParamSchema,
        response: { 200: transactionDetailSchema },
      },
    },
    async (request) =>
      transactionForViewer(
        undoExpenseShare(idParamsSchema.parse(request.params).id, request.identity),
        request.identity.userId,
      ),
  );
  app.delete(
    "/:id/share-group",
    {
      schema: {
        tags: ["Expense Shares"],
        summary: "Cancela um rateio cujas partes ainda estão pendentes",
        description:
          "Apenas quem criou o rateio pode cancelá-lo. Desfaça as confirmações antes de cancelar.",
        params: idParamSchema,
        response: { 204: noContentResponseSchema },
      },
    },
    async (request, reply) => {
      cancelExpenseGroup(idParamsSchema.parse(request.params).id, request.identity);
      return reply.code(204).send();
    },
  );
  app.get(
    "/",
    {
      schema: {
        tags: ["Transactions"],
        summary: "Lista transacoes de uma casa",
        description:
          "Informe page para obter items, total, page e pageSize. Sem page, a resposta é uma lista. O filtro de conta inclui transferências recebidas e respeita o acesso da sessão.",
        querystring: {
          type: "object",
          required: ["householdId"],
          properties: {
            householdId: { type: "string" },
            personId: { type: "string" },
            accountId: { type: "string" },
            type: { type: "string", enum: ["income", "expense", "transfer", "adjustment"] },
            status: { type: "string", enum: ["pending", "confirmed", "canceled"] },
            from: dateStringProperty,
            to: dateStringProperty,
            page: { type: "integer", minimum: 1, maximum: 1000000 },
            search: { type: "string", maxLength: 180 },
            categoryId: { type: "string" },
            tagId: { type: "string" },
            limit: { type: "integer", minimum: 1, maximum: 200, default: 50 },
          },
        },
        response: {
          200: {
            anyOf: [
              transactionListResponseSchema,
              {
                ...genericObjectResponseSchema,
                properties: {
                  items: transactionListResponseSchema,
                  total: { type: "integer", minimum: 0 },
                  page: { type: "integer", minimum: 1 },
                  pageSize: { type: "integer", minimum: 1 },
                },
              },
            ],
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const query = listTransactionsQuerySchema.parse(request.query);

        const { userId } = request.identity;
        return query.page === undefined
          ? listTransactions(query, userId)
          : listTransactionPage(query, userId);
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.get(
    "/:id",
    {
      schema: {
        tags: ["Transactions"],
        summary: "Busca uma transacao com splits e tags",
        params: idParamSchema,
        response: { 200: transactionDetailSchema },
      },
    },
    async (request, reply) => {
      try {
        const params = idParamsSchema.parse(request.params);

        return transactionForViewer(getTransaction(params.id), request.identity.userId);
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.post(
    "/",
    {
      schema: {
        tags: ["Transactions"],
        summary: "Cria uma transacao",
        body: transactionBodySchema,
        response: { 201: transactionDetailSchema },
      },
    },
    async (request, reply) => {
      try {
        const input = createTransactionSchema.parse(request.body);

        const { userId } = request.identity;
        return reply
          .status(201)
          .send(transactionForViewer(createTransaction(input, userId), userId));
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.put(
    "/:id",
    {
      schema: {
        tags: ["Transactions"],
        summary: "Atualiza uma transacao e recalcula impacto no saldo",
        params: idParamSchema,
        body: transactionBodySchema,
        response: { 200: transactionDetailSchema },
      },
    },
    async (request, reply) => {
      try {
        const params = idParamsSchema.parse(request.params);
        const input = createTransactionSchema.parse(request.body);

        const { userId } = request.identity;
        return transactionForViewer(updateTransaction(params.id, input, userId), userId);
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.delete(
    "/:id",
    {
      schema: {
        tags: ["Transactions"],
        summary: "Exclui um lançamento do histórico ativo",
        description: "Preserva o registro no banco e reverte movimentos de saldo confirmados.",
        params: idParamSchema,
        response: { 204: noContentResponseSchema },
      },
    },
    async (request, reply) => {
      try {
        const params = idParamsSchema.parse(request.params);
        deleteTransaction(params.id, request.identity.userId);

        return reply.status(204).send();
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );
};
