import { recurrenceRangeSchema, recurringInputSchema } from "@finance/shared";
import type { FastifyPluginAsync } from "fastify";
import { dateStringProperty, idParamSchema, nullableStringProperty } from "../lib/docs";
import {
  createRecurring,
  generateRecurring,
  getRecurring,
  listRecurring,
  previewRecurring,
  recurringForViewer,
  setRecurringActive,
  updateRecurring,
} from "../services/recurring-service";
import { transactionBodySchema } from "./transactions";

const {
  transactionDate: _date,
  competenceDate: _competence,
  status: _status,
  transferAccountId: _destination,
  ...templateProperties
} = transactionBodySchema.properties;
const properties = {
  ...templateProperties,
  type: { type: "string", enum: ["income", "expense"] },
  frequency: { type: "string", enum: ["daily", "weekly", "monthly", "yearly"] },
  interval: { type: "integer", minimum: 1, maximum: 120, default: 1 },
  startsAt: dateStringProperty,
  endsAt: { ...dateStringProperty, nullable: true },
  isActive: { type: "boolean", default: true },
} as const;
const bodySchema = {
  type: "object",
  required: ["householdId", "type", "amountCents", "splits", "frequency", "startsAt"],
  properties,
} as const;
const responseSchema = {
  type: "object",
  properties: {
    ...properties,
    type: { type: "string", enum: ["income", "expense", "transfer", "adjustment"] },
    id: { type: "string" },
    description: nullableStringProperty,
    currency: nullableStringProperty,
    canManage: { type: "boolean" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" },
  },
} as const;
const rangeSchema = {
  type: "object",
  required: ["from", "to"],
  properties: { from: dateStringProperty, to: dateStringProperty },
} as const;
const previewSchema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      date: dateStringProperty,
      transactionId: nullableStringProperty,
      deleted: { type: "boolean" },
    },
  },
} as const;
export const recurringRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/",
    {
      schema: {
        tags: ["Recurring"],
        summary: "Lista recorrencias da casa autenticada",
        response: { 200: { type: "array", items: responseSchema } },
      },
    },
    async (request) => listRecurring(request.identity.householdId, request.identity.userId),
  );
  app.get(
    "/:id",
    {
      schema: {
        tags: ["Recurring"],
        summary: "Mostra uma regra de recorrência",
        params: idParamSchema,
        response: { 200: responseSchema },
      },
    },
    async (request) =>
      recurringForViewer(
        getRecurring((request.params as { id: string }).id),
        request.identity.userId,
      ),
  );
  app.post(
    "/",
    {
      schema: {
        tags: ["Recurring"],
        summary: "Cria uma regra de recorrência",
        body: bodySchema,
        response: { 201: responseSchema },
      },
    },
    async (request, reply) => {
      const { userId } = request.identity;
      const rule = createRecurring(recurringInputSchema.parse(request.body), userId);
      return reply.code(201).send(recurringForViewer(rule, userId));
    },
  );
  app.put(
    "/:id",
    {
      schema: {
        tags: ["Recurring"],
        summary: "Atualiza a regra para ocorrências futuras",
        params: idParamSchema,
        body: bodySchema,
        response: { 200: responseSchema },
      },
    },
    async (request) => {
      const { userId } = request.identity;
      const rule = updateRecurring(
        (request.params as { id: string }).id,
        recurringInputSchema.parse(request.body),
        userId,
      );
      return recurringForViewer(rule, userId);
    },
  );
  app.patch(
    "/:id/active",
    {
      schema: {
        tags: ["Recurring"],
        summary: "Pausa ou retoma uma regra",
        params: idParamSchema,
        body: {
          type: "object",
          required: ["isActive"],
          additionalProperties: false,
          properties: { isActive: { type: "boolean" } },
        },
        response: { 200: responseSchema },
      },
    },
    async (request) => {
      const { userId } = request.identity;
      const rule = setRecurringActive(
        (request.params as { id: string }).id,
        (request.body as { isActive: boolean }).isActive,
        userId,
      );
      return recurringForViewer(rule, userId);
    },
  );
  app.post(
    "/:id/preview",
    {
      schema: {
        tags: ["Recurring"],
        summary: "Consulta a prévia das ocorrências por intervalo",
        params: idParamSchema,
        body: rangeSchema,
        response: { 200: previewSchema },
      },
    },
    async (request) =>
      previewRecurring(
        (request.params as { id: string }).id,
        recurrenceRangeSchema.parse(request.body),
      ),
  );
  app.post(
    "/:id/generate",
    {
      schema: {
        tags: ["Recurring"],
        params: idParamSchema,
        body: rangeSchema,
        summary: "Gera pendentes sem duplicar; inclui exclusoes no controle de ocorrencias",
        response: {
          200: {
            type: "object",
            properties: {
              created: { type: "integer" },
              skipped: { type: "integer" },
              transactionIds: { type: "array", items: { type: "string" } },
            },
          },
        },
      },
    },
    async (request) =>
      generateRecurring(
        (request.params as { id: string }).id,
        recurrenceRangeSchema.parse(request.body),
        request.identity.userId,
      ),
  );
};
