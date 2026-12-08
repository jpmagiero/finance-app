import { monthStringSchema } from "@finance/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { categoryRecord } from "../lib/catalog-docs";
import {
  dateStringProperty,
  moneyCentsProperty,
  monthStringProperty,
  nullableStringProperty,
} from "../lib/docs";
import { monthlyDashboard } from "../services/dashboard-service";

const querySchema = z.object({
  householdId: z.string().min(1),
  month: monthStringSchema,
  personId: z.string().min(1).optional(),
});
const financialTotals = {
  incomeCents: moneyCentsProperty,
  expenseCents: moneyCentsProperty,
} as const;
const dashboardResponseSchema = {
  type: "object",
  additionalProperties: true,
  properties: {
    ...financialTotals,
    month: monthStringProperty,
    from: dateStringProperty,
    to: dateStringProperty,
    currency: { type: "string" },
    balanceCents: { ...moneyCentsProperty, description: "Receitas menos despesas no período." },
    transactionCount: { type: "integer", minimum: 0 },
    confirmedIncomeCents: moneyCentsProperty,
    confirmedExpenseCents: moneyCentsProperty,
    pendingIncomeCents: moneyCentsProperty,
    pendingExpenseCents: moneyCentsProperty,
    hasMixedCurrencies: {
      type: "boolean",
      description: "Sinaliza movimentos em moeda diferente da moeda da casa.",
    },
    byPerson: {
      type: "array",
      items: {
        type: "object",
        required: ["personId", "incomeCents", "expenseCents"],
        properties: { personId: nullableStringProperty, ...financialTotals },
      },
    },
    categories: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: { ...categoryRecord, nullable: true },
          amountCents: moneyCentsProperty,
        },
      },
    },
    flow: {
      type: "array",
      items: {
        type: "object",
        properties: { date: dateStringProperty, ...financialTotals },
      },
    },
  },
} as const;

export const dashboardRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/monthly",
    {
      schema: {
        tags: ["Dashboard"],
        summary: "Resumo do periodo financeiro por casa/pessoa",
        description:
          "Usa a data do lançamento e o início do mês financeiro configurado pela casa. Categorias abrangem despesas. personId=unassigned limita a consulta aos lançamentos sem atribuição individual.",
        querystring: {
          type: "object",
          required: ["householdId", "month"],
          properties: {
            householdId: { type: "string" },
            month: monthStringProperty,
            personId: { type: "string" },
          },
        },
        response: { 200: dashboardResponseSchema },
      },
    },
    async (request) => monthlyDashboard(querySchema.parse(request.query)),
  );
};
