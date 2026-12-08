import { createAccountSchema, updateAccountSchema } from "@finance/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  householdIdQuerySchema,
  idParamSchema,
  moneyCentsProperty,
  noContentResponseSchema,
  nullableIntegerProperty,
  nullableStringProperty,
  recordProperties,
} from "../lib/docs";
import { handleRouteError } from "../lib/http";
import {
  createAccount,
  listAccounts,
  presentAccount,
  recalculateAccountBalance,
  requireUsableAccount,
  setAccountArchived,
  updateAccount,
} from "../services/accounts-service";

const listAccountsQuerySchema = z.object({
  householdId: z.string().min(1),
  includeArchived: z.enum(["true", "false"]).optional(),
});

const idParamsSchema = z.object({
  id: z.string().min(1),
});

const accountBodySchema = {
  type: "object",
  not: { required: ["currentBalanceCents"] },
  required: ["householdId", "name", "type"],
  properties: {
    householdId: { type: "string" },
    personId: nullableStringProperty,
    name: { type: "string", minLength: 1, maxLength: 120 },
    type: {
      type: "string",
      enum: ["checking", "savings", "cash", "credit_card", "investment", "loan", "other"],
    },
    institution: nullableStringProperty,
    currency: { type: "string", minLength: 3, maxLength: 3, default: "BRL" },
    initialBalanceCents: {
      type: "integer",
      minimum: Number.MIN_SAFE_INTEGER,
      maximum: Number.MAX_SAFE_INTEGER,
      default: 0,
    },
    creditLimitCents: {
      type: "integer",
      nullable: true,
      minimum: 0,
      maximum: Number.MAX_SAFE_INTEGER,
    },
    statementClosingDay: nullableIntegerProperty,
    statementDueDay: nullableIntegerProperty,
    isShared: { type: "boolean", default: false },
  },
} as const;

const updateAccountBodySchema = {
  type: "object",
  not: { required: ["currentBalanceCents"] },
  properties: {
    personId: nullableStringProperty,
    name: { type: "string", minLength: 1, maxLength: 120 },
    type: {
      type: "string",
      enum: ["checking", "savings", "cash", "credit_card", "investment", "loan", "other"],
    },
    institution: nullableStringProperty,
    currency: { type: "string", minLength: 3, maxLength: 3 },
    initialBalanceCents: {
      type: "integer",
      minimum: Number.MIN_SAFE_INTEGER,
      maximum: Number.MAX_SAFE_INTEGER,
    },
    creditLimitCents: {
      type: "integer",
      nullable: true,
      minimum: 0,
      maximum: Number.MAX_SAFE_INTEGER,
    },
    statementClosingDay: nullableIntegerProperty,
    statementDueDay: nullableIntegerProperty,
    isShared: { type: "boolean" },
  },
} as const;

const accountResponseSchema = {
  type: "object",
  additionalProperties: true,
  properties: {
    ...accountBodySchema.properties,
    ...recordProperties,
    initialBalanceCents: moneyCentsProperty,
    currentBalanceCents: {
      ...moneyCentsProperty,
      readOnly: true,
      description: "Saldo atual após movimentos confirmados.",
    },
    isArchived: { type: "boolean" },
    canUse: { type: "boolean" },
    canManage: { type: "boolean" },
  },
} as const;

export const accountRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/:id/restore",
    {
      schema: {
        tags: ["Accounts"],
        summary: "Restaura uma conta arquivada",
        params: idParamSchema,
        response: { 204: noContentResponseSchema },
      },
    },
    async (request, reply) => {
      const params = idParamsSchema.parse(request.params);
      setAccountArchived(params.id, false, request.identity);
      return reply.status(204).send();
    },
  );

  app.get(
    "/",
    {
      schema: {
        tags: ["Accounts"],
        summary: "Lista contas pessoais do titular e contas compartilhadas na casa",
        querystring: {
          ...householdIdQuerySchema,
          properties: {
            ...householdIdQuerySchema.properties,
            includeArchived: { type: "string", enum: ["true", "false"] },
          },
        },
        response: { 200: { type: "array", items: accountResponseSchema } },
      },
    },
    async (request, reply) => {
      try {
        const query = listAccountsQuerySchema.parse(request.query);

        return listAccounts(
          { householdId: query.householdId, includeArchived: query.includeArchived === "true" },
          request.identity,
        ).map((account) => presentAccount(account, request.identity));
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.get(
    "/:id",
    {
      schema: {
        tags: ["Accounts"],
        summary: "Busca uma conta",
        params: idParamSchema,
        response: { 200: accountResponseSchema },
      },
    },
    async (request, reply) => {
      try {
        const params = idParamsSchema.parse(request.params);

        const { householdId, userId } = request.identity;
        return presentAccount(
          requireUsableAccount(params.id, householdId, userId),
          request.identity,
        );
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.post(
    "/",
    {
      schema: {
        tags: ["Accounts"],
        summary: "Cria uma conta, cartao ou carteira",
        description: "Saldo atual e calculado pelo servidor a partir do saldo inicial.",
        body: accountBodySchema,
        response: { 201: accountResponseSchema },
      },
    },
    async (request, reply) => {
      try {
        const input = createAccountSchema.parse(request.body);

        return reply
          .status(201)
          .send(presentAccount(createAccount(input, request.identity), request.identity));
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.put(
    "/:id",
    {
      schema: {
        tags: ["Accounts"],
        summary: "Atualiza uma conta",
        description:
          "Saldo atual e somente leitura. Alterar saldo inicial recalcula o atual atomicamente. Moeda nao pode mudar quando ha historico.",
        params: idParamSchema,
        body: updateAccountBodySchema,
        response: { 200: accountResponseSchema },
      },
    },
    async (request, reply) => {
      try {
        const params = idParamsSchema.parse(request.params);
        const input = updateAccountSchema.parse(request.body);

        return presentAccount(updateAccount(params.id, input, request.identity), request.identity);
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.post(
    "/:id/recalculate-balance",
    {
      schema: {
        tags: ["Accounts"],
        summary: "Recalcula saldo da conta a partir das transacoes confirmadas",
        params: idParamSchema,
        response: { 200: accountResponseSchema },
      },
    },
    async (request, reply) => {
      try {
        const params = idParamsSchema.parse(request.params);

        return presentAccount(
          recalculateAccountBalance(params.id, request.identity),
          request.identity,
        );
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );

  app.delete(
    "/:id",
    {
      schema: {
        tags: ["Accounts"],
        summary: "Arquiva uma conta",
        params: idParamSchema,
        response: { 204: noContentResponseSchema },
      },
    },
    async (request, reply) => {
      try {
        const params = idParamsSchema.parse(request.params);
        setAccountArchived(params.id, true, request.identity);

        return reply.status(204).send();
      } catch (error) {
        return handleRouteError(reply, error);
      }
    },
  );
};
