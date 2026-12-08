import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { appName } from "@finance/shared";
import type { FastifyInstance } from "fastify";
import { env } from "../env";
import { catalogSchemas } from "../lib/catalog-docs";

export async function registerSwagger(app: FastifyInstance) {
  for (const schema of catalogSchemas) app.addSchema(schema);

  await app.register(swagger, {
    refResolver: {
      buildLocalReference(schema, _baseUri, _fragment, index) {
        return typeof schema.$id === "string" ? schema.$id : `Schema${index}`;
      },
    },
    openapi: {
      info: {
        title: `${appName} API`,
        description: [
          "API do Finance App para controle financeiro da casa.",
          "Valores monetários são expressos em **centavos inteiros**. Datas de lançamento usam `AAAA-MM-DD`.",
          "### Testar nesta página",
          "1. Em **Auth**, execute `POST /auth/login` ou abra a documentação no mesmo endereço em que já tem uma sessão.",
          "2. O navegador envia o cookie da sessão. Use `GET /auth/me` para obter `householdId` e `csrfToken`.",
          "3. Para escritas, clique em **Authorize** e informe o valor de `csrfToken` no campo **csrfToken**. O cookie é gerenciado pelo navegador.",
        ].join("\n\n"),
        version: "0.1.0",
      },
      components: {
        securitySchemes: {
          sessionCookie: {
            type: "apiKey",
            in: "cookie",
            name: "finance_session",
            description: "Cookie HttpOnly enviado pelo navegador após o login.",
          },
          csrfToken: {
            type: "apiKey",
            in: "header",
            name: "x-csrf-token",
            description:
              "Token retornado pelo login e por GET /auth/me. Obrigatório nas escritas autenticadas.",
          },
        },
      },
      servers: [
        {
          url: env.OPENAPI_SERVER_URL,
          description: "API deste ambiente",
        },
      ],
      tags: [
        { name: "Auth", description: "Sessão, senha e criação de logins para a casa." },
        { name: "Health", description: "Disponibilidade da API e do banco de dados." },
        { name: "Households", description: "Casa da sessão e seus membros." },
        { name: "Dashboard", description: "Receitas, despesas e totais por período e por pessoa." },
        {
          name: "Transactions",
          description: "Receitas, despesas, transferências e consultas de extrato.",
        },
        {
          name: "Expense Shares",
          description:
            "Criação e cancelamento de rateios, confirmação e reversão da própria parte.",
        },
        { name: "Recurring", description: "Regras de recorrência, prévia e geração de pendentes." },
        { name: "Budgets", description: "Limites por categoria e consumo por período." },
        {
          name: "Accounts",
          description: "Contas pessoais do titular e contas compartilhadas da casa.",
        },
        { name: "People", description: "Pessoas a quem receitas e despesas podem ser atribuídas." },
        { name: "Categories", description: "Categorias de receitas, despesas e transferências." },
        { name: "Payees", description: "Favorecidos e pagadores." },
        { name: "Tags", description: "Marcadores de lançamentos e recorrências." },
        { name: "Settings", description: "Moeda, fuso e preferências dos relatórios da casa." },
      ],
    },
  });

  await app.register(swaggerUi, {
    routePrefix: "/docs",
    uiConfig: {
      docExpansion: "none",
      deepLinking: true,
      filter: true,
      operationsSorter: "alpha",
      validatorUrl: null,
    },
    theme: { title: `${appName} API | Documentação` },
    staticCSP: true,
  });
}
