import { changePasswordSchema, loginSchema, memberRoles, newLoginSchema } from "@finance/shared";
import { and, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { db } from "../db";
import { householdMembers, users } from "../db/schema";
import { env } from "../env";
import { noContentResponseSchema } from "../lib/docs";
import {
  changePassword,
  createHouseholdLogin,
  login,
  logout,
  publicIdentity,
  sessionLifetime,
} from "../services/auth-service";

const loginBody = {
  type: "object",
  required: ["email", "password"],
  properties: {
    email: { type: "string", minLength: 3, maxLength: 254 },
    password: { type: "string", minLength: 1, maxLength: 128 },
  },
} as const;
const roleProperty = { type: "string", enum: memberRoles } as const;
const userSchema = {
  type: "object",
  required: ["id", "name", "email"],
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    email: { type: "string" },
  },
} as const;
const sessionSchema = {
  type: "object",
  required: ["user", "householdId", "role", "csrfToken"],
  properties: {
    user: userSchema,
    householdId: { type: "string", description: "Casa autorizada para esta sessão." },
    role: roleProperty,
    csrfToken: {
      type: "string",
      description: "Envie este valor no cabeçalho x-csrf-token nas escritas autenticadas.",
    },
  },
} as const;

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/password",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        tags: ["Auth"],
        summary: "Altera a senha e revoga as sessões do login",
        response: { 204: noContentResponseSchema },
        body: {
          type: "object",
          required: ["currentPassword", "newPassword"],
          properties: {
            currentPassword: { type: "string", minLength: 1, maxLength: 128 },
            newPassword: { type: "string", minLength: 12, maxLength: 128 },
          },
        },
      },
    },
    async (request, reply) => {
      const input = changePasswordSchema.parse(request.body);
      await changePassword(request.identity, input.currentPassword, input.newPassword);
      return reply
        .clearCookie("finance_session", {
          path: "/",
          httpOnly: true,
          sameSite: "strict",
          secure: env.COOKIE_SECURE,
        })
        .status(204)
        .send();
    },
  );

  app.post(
    "/login",
    {
      config: { public: true, rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["Auth"],
        summary: "Inicia uma sessão",
        description: "Define o cookie HttpOnly da sessão e retorna o token CSRF.",
        body: loginBody,
        response: { 200: sessionSchema },
      },
    },
    async (request, reply) => {
      const input = loginSchema.parse(request.body);
      const result = await login(input.email, input.password);
      reply.header("cache-control", "no-store").setCookie("finance_session", result.token, {
        path: "/",
        httpOnly: true,
        sameSite: "strict",
        secure: env.COOKIE_SECURE,
        maxAge: sessionLifetime,
      });
      return publicIdentity(result.identity);
    },
  );
  app.get(
    "/me",
    {
      schema: {
        tags: ["Auth"],
        summary: "Mostra a sessão atual",
        response: { 200: sessionSchema },
      },
    },
    async (request) => publicIdentity(request.identity),
  );
  app.post(
    "/logout",
    {
      schema: {
        tags: ["Auth"],
        summary: "Encerra a sessão atual",
        response: { 204: noContentResponseSchema },
      },
    },
    async (request, reply) => {
      logout(request.identity);
      return reply
        .clearCookie("finance_session", {
          path: "/",
          httpOnly: true,
          sameSite: "strict",
          secure: env.COOKIE_SECURE,
        })
        .status(204)
        .send();
    },
  );
  app.get(
    "/users",
    {
      schema: {
        tags: ["Auth"],
        summary: "Lista os logins ativos da casa",
        description: "Para membros sem perfil de administração, retorna uma lista vazia.",
        response: {
          200: {
            type: "array",
            items: { ...userSchema, properties: { ...userSchema.properties, role: roleProperty } },
          },
        },
      },
    },
    async (request) => {
      if (request.identity.role === "member") return [];
      return db
        .select({ id: users.id, name: users.name, email: users.email, role: householdMembers.role })
        .from(users)
        .innerJoin(householdMembers, eq(householdMembers.userId, users.id))
        .where(
          and(
            eq(householdMembers.householdId, request.identity.householdId),
            eq(users.isActive, true),
          ),
        )
        .all();
    },
  );
  app.post(
    "/users",
    {
      schema: {
        tags: ["Auth"],
        summary: "Cria um login de membro",
        description:
          "Disponível a administradores. O membro pode ser vinculado a uma pessoa existente.",
        body: {
          type: "object",
          required: ["email", "name", "password"],
          properties: {
            ...loginBody.properties,
            password: { type: "string", minLength: 12, maxLength: 128 },
            name: { type: "string", minLength: 1, maxLength: 120 },
            personId: { type: "string" },
          },
        },
        response: { 201: userSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await createHouseholdLogin(request.identity, newLoginSchema.parse(request.body))),
  );
};
