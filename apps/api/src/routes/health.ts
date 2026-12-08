import type { FastifyPluginAsync } from "fastify";
import { db } from "../db";
import { sessions } from "../db/schema";

export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/",
    {
      config: { public: true },
      schema: {
        tags: ["Health"],
        summary: "Verifica se a API está online",
        response: {
          200: {
            type: "object",
            properties: {
              status: { type: "string", enum: ["ok"] },
              uptime: { type: "number", description: "Tempo de execução em segundos." },
            },
          },
        },
      },
    },
    async () => ({ status: "ok", uptime: process.uptime() }),
  );
  app.get(
    "/ready",
    {
      config: { public: true },
      schema: {
        tags: ["Health"],
        summary: "Verifica acesso ao banco e à tabela de sessões",
        response: {
          200: { type: "object", properties: { status: { type: "string", enum: ["ready"] } } },
          503: {
            description: "Banco indisponível ou tabela de sessões ausente.",
            type: "object",
            properties: { status: { type: "string", enum: ["unavailable"] } },
          },
        },
      },
    },
    async (_request, reply) => {
      try {
        db.select({ id: sessions.id }).from(sessions).limit(1).all();
        return { status: "ready" };
      } catch {
        return reply.code(503).send({ status: "unavailable" });
      }
    },
  );
};
