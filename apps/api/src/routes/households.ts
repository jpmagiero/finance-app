import { memberRoles } from "@finance/shared";
import type { FastifyPluginAsync } from "fastify";
import { personRef, settingsRef } from "../lib/catalog-docs";
import { timestampProperties } from "../lib/docs";
import { currentHousehold } from "../services/households-service";
export const householdRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/current",
    {
      schema: {
        tags: ["Households"],
        summary: "Retorna a casa autorizada da sessao",
        response: {
          200: {
            type: "object",
            additionalProperties: true,
            properties: {
              household: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                  ...timestampProperties,
                },
              },
              settings: settingsRef,
              people: { type: "array", items: personRef },
              members: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    userId: { type: "string" },
                    role: { type: "string", enum: memberRoles },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request) => currentHousehold(request.identity.householdId, request.identity.userId),
  );
};
