# API atual

Contrato-base `5bbbb44` (2026-10-20), atualizado em 2026-10-26 para
confiabilidade financeira: saldo somente leitura, casa imutavel, datas reais,
limites numericos e restricoes de ajuste/moeda.
Base local padrao: `http://localhost:3333`. Nao existe prefixo `/api` ou versao
no caminho. Os plugins de recursos registram a raiz em `/`; Swagger pode mostrar
`/accounts/`, por exemplo. Os exemplos usam a forma com barra final.

## Acesso (2026-10-26)

Rotas financeiras exigem sessao HttpOnly e membership na casa. Escritas exigem
x-csrf-token obtido em login ou GET /auth/me. Autoria de novas transacoes vem
do login; o cliente nao a escolhe. As permissoes, provisionamento e configuracao
LAN/VPN estao em [acesso e interface](acesso-e-interface.md).

| Metodo | Caminho | Contrato |
| --- | --- | --- |
| POST | /auth/login | email/password; retorna user, householdId, role, csrfToken e cookie; 200 |
| GET | /auth/me | Identidade da sessao; 200 ou 401 |
| POST | /auth/logout | Revoga sessao e limpa cookie; 204 |
| POST | /auth/password | currentPassword/newPassword; minimo 12 na nova; revoga todas as sessoes; 204 |
| GET | /auth/users | Logins da propria casa, sem hashes; administradores recebem lista |
| POST | /auth/users | name/email/password e personId opcional; cria membro na casa; 201 |

Login tem limite de 10 tentativas/IP/minuto; troca de senha 5. Nao ha signup
publico, convites, reset por e-mail ou selecao de outra casa na interface.

## Swagger e validação

- [Swagger UI](http://localhost:3333/docs/) para explorar as operações e testar a API.
- [OpenAPI JSON](http://localhost:3333/docs/json) e [OpenAPI YAML](http://localhost:3333/docs/yaml) para importar o contrato.
- A interface organiza as rotas por área e permite filtrar pelo nome do grupo.
  Lançamentos, rateios, recorrências e orçamentos têm grupos próprios.

### Testar uma operação autenticada

1. Use **Try it out** em `POST /auth/login`, no grupo **Auth**. Se já houver uma
   sessão no mesmo host, consulte diretamente `GET /auth/me`.
2. O navegador envia o cookie HttpOnly. Use `householdId` da sessão nas
   operações que solicitam o identificador da casa.
3. Para escritas, copie `csrfToken` da resposta do login ou de `GET /auth/me`.
   Clique em **Authorize** e preencha **csrfToken**. O Swagger enviará o
   cabeçalho `x-csrf-token`.

### Manter o contrato

O plugin `apps/api/src/plugins/swagger.ts` gera o OpenAPI a partir das rotas
Fastify. As rotas mantêm os JSON Schemas HTTP e usam Zod para validar os
payloads e suas regras adicionais. Atualize ambos ao mudar entradas da API.
Use os modelos compartilhados de `apps/api/src/lib/catalog-docs.ts` nas
respostas de cadastros e valide também o boot ao alterar schemas.

`OPENAPI_SERVER_URL` define a URL usada em **Try it out**. O padrão `/` aponta
para a origem da página. A configuração com Caddy usa `/api` para encaminhar
as chamadas pelo proxy.

## Endpoints existentes

| Metodo | Caminho | Comportamento |
| --- | --- | --- |
| GET | `/` | Nome e status da API |
| GET | `/health/` | Status e uptime do processo |
| GET | `/health/ready` | Consulta a tabela de sessões; 200 quando pronta, 503 quando indisponível |
| GET | `/households/current` | Casa autorizada da sessao, settings, people e members |
| GET | `/people/` | Lista por householdId; includeInactive=true inclui inativos |
| POST | `/people/` | Cria pessoa financeira |
| GET | `/people/:id` | Busca pessoa |
| PUT | `/people/:id` | Atualiza parcialmente pessoa |
| DELETE | `/people/:id` | Arquiva pessoa; 204 |
| GET | `/categories/` | Lista por householdId; filtros type e includeArchived |
| POST | `/categories/` | Cria categoria |
| GET | `/categories/:id` | Busca categoria |
| PUT | `/categories/:id` | Atualiza parcialmente categoria |
| DELETE | `/categories/:id` | Arquiva categoria; 204 |
| GET | `/accounts/` | Lista contas do titular e contas compartilhadas por householdId; filtro includeArchived |
| POST | `/accounts/` | Cria conta |
| GET | `/accounts/:id` | Busca conta acessível ao login; conta inacessível retorna 404 |
| PUT | `/accounts/:id` | Atualiza parcialmente conta |
| DELETE | `/accounts/:id` | Arquiva conta; 204 |
| POST | `/accounts/:id/recalculate-balance` | Reconstroi saldo com transacoes confirmadas |
| GET | `/payees/` | Lista por householdId |
| POST | `/payees/` | Cria favorecido/pagador |
| GET | `/payees/:id` | Busca favorecido/pagador |
| PUT | `/payees/:id` | Atualiza parcialmente favorecido/pagador |
| DELETE | `/payees/:id` | Exclui se nao utilizado; 204 |
| GET | `/tags/` | Lista por householdId |
| POST | `/tags/` | Cria tag |
| GET | `/tags/:id` | Busca tag |
| PUT | `/tags/:id` | Atualiza parcialmente tag |
| DELETE | `/tags/:id` | Exclui se nao utilizada; 204 |
| GET | `/settings/:householdId` | Busca settings; 404 se inexistentes |
| PUT | `/settings/:householdId` | Atualiza parcialmente ou cria settings da casa existente |
| GET | `/transactions/` | Lista com filtros; sem splits/tags expandidos |
| POST | `/transactions/` | Cria transacao com splits e tags; 201 |
| POST | `/transactions/expense-shares` | Cria partes de despesa pendentes por pessoa; 201 |
| POST | `/transactions/:id/share-confirmation` | Confirma a própria parte com accountId; 200 |
| DELETE | `/transactions/:id/share-confirmation` | Reverte o débito da própria parte e retorna a pendente; 200 |
| DELETE | `/transactions/:id/share-group` | Autor cancela todas as partes se estiverem pendentes; 204 |
| GET | `/transactions/:id` | Busca transacao com splits e tagIds |
| PUT | `/transactions/:id` | Substitui dados editaveis, splits e tags; ajusta saldo |
| DELETE | `/transactions/:id` | Soft delete e reversao de saldo; 204 |
| GET | `/dashboard/monthly` | Resumo por householdId e month |

Criações retornam 201, e leituras e atualizações retornam 200. As rotas de
restauração de pessoas, contas e categorias retornam 204. Consulte também os
contratos de [recorrências](recorrencias.md) e [orçamentos](orcamentos.md).

A casa atual vem da sessao e membership, nunca de limit(1) global. Listas,
operacoes por ID, settings, restore e recalculo verificam a casa autorizada.
Recursos de outra casa retornam 404. Member opera lancamentos; owner/admin
tambem administram cadastros, preferencias e novos logins.

## Parametros de consulta

Listas de cadastros exigem `householdId`. Accounts/categories aceitam
`includeArchived=true` ou `false` como texto; ausente significa false.
Categories aceita `type=income|expense|transfer`.

| GET /transactions | Regras atuais |
| --- | --- |
| householdId | Obrigatorio |
| personId | Filtro individual opcional |
| accountId | Filtra origem ou destino, incluindo transferencias recebidas |
| type | income, expense, transfer, adjustment |
| status | pending, confirmed, canceled |
| from / to | Datas YYYY-MM-DD, limites inclusivos |
| limit | Inteiro de 1 a 200, default 50 |
| page | Opcional; ativa envelope items/total/page/pageSize |
| search | Substring de descricao/notes, ate 180 caracteres |
| categoryId / tagId | Filtram por vinculos de splits/tags |

A lista ordena por transactionDate, createdAt e id descendentes. Sem page,
retorna array; com page, retorna {items,total,page,pageSize}. personId=unassigned
filtra registros sem pessoa. Filtros de data sao inclusivos; nao ha cursor.

`GET /dashboard/monthly` exige `householdId` e `month=YYYY-MM`.
Retorna `month`, `incomeCents`, `expenseCents`, `balanceCents`,
`transactionCount` e `categories`. A configuracao includePendingInReports
influencia status e monthlyPeriodStartDay define os limites do periodo.
Aceita personId (incluindo unassigned) e retorna from/to, flow e totais
confirmados/pendentes separados. Categorias incluem apenas despesas, com
category=null para sem categoria. `byPerson` inclui personId, incomeCents e
expenseCents para pessoas com movimentos no período. personId é null para
lançamentos sem atribuição. hasMixedCurrencies sinaliza movimentos relevantes
em moeda diferente da moeda da casa.

Respostas de contas incluem `canUse` e `canManage` para o login atual. Contas
pessoais pertencem ao login que as cadastrou. Listar, consultar, filtrar extratos
ou movimentar uma conta pessoal exige o titular. Contas pessoais inacessíveis
recebem a mesma resposta 404 de um cadastro ausente.

Lançamentos e recorrências da casa incluem `currency` e `canManage`. IDs de
contas pessoais ficam nulos para os demais logins. A moeda do movimento permanece
disponível para exibir o valor corretamente. O corpo de criação de rateio inclui
householdId, description, transactionDate, amountCents, categoryId/payeeId
opcionais e shares com personId e amountCents por pessoa.

## Campos de criacao e edicao

Campos opcionais de IDs podem ser nulos; ID informado precisa existir.
Nao enviar campos calculados ou de auditoria como se fossem controlados pelo
cliente. Enviar `currentBalanceCents` em POST/PUT de conta retorna 400.

| Recurso | Obrigatorios no POST | Outros campos aceitos |
| --- | --- | --- |
| people | householdId, name | userId, color, avatarUrl |
| categories | householdId, name, type | parentId, color, icon |
| accounts | householdId, name, type | personId, institution, currency, initialBalanceCents, creditLimitCents, statementClosingDay, statementDueDay, isShared |
| payees | householdId, name | Nenhum |
| tags | householdId, name | color |
| transactions | householdId, type, amountCents, transactionDate, splits | personId, accountId, payeeId, status, description, notes, competenceDate, transferAccountId, tagIds |

Limites atuais: nome de pessoa/categoria/conta 120 caracteres; payee 160; tag 80;
descricao de transacao/split 180; notes 2000; color 32; icon 80.
Moeda exige tres caracteres; limite de credito nao negativo; dias de cartao 1 a 31.
Dinheiro exige inteiros seguros JavaScript (+/- 9007199254740991 centavos), com
transacoes/splits positivos. Datas e meses precisam existir no calendario, com
anos 0001 a 9999, e filtros exigem from <= to. Overflow de saldo/agregacao
retorna 400. Transferencias exigem contas de mesma moeda.

Editar saldo inicial recalcula saldo atual atomicamente; saldo atual e somente
leitura. Moeda de conta com historico (inclusive excluido) nao pode mudar.
As demais regras de moedas e conversao continuam pendentes.

PUT de cadastros permite omitir campos e preserva os existentes. Household nao
e editavel nesses recursos. PUT de transacao reutiliza o schema de criacao:
exige os campos obrigatorios e substitui splits/tags. Omitir status retorna ao
default confirmed e omitir tagIds remove as tags, pois o default e array vazio.
PUT de transacao exige a mesma householdId do registro existente; mudanca
retorna 400 sem gravacoes. POST/PUT aceitam apenas income, expense e transfer;
adjustment continua consultavel como historico, mas sua escrita retorna 400.

## Exemplo sem pessoa, conta ou favorecido conhecidos

Use um banco de desenvolvimento com dados sinteticos. Obtenha householdId
em `/households/current`; os IDs abaixo sao placeholders para substituir.

```json
{
  "householdId": "ID_DA_CASA",
  "type": "expense",
  "amountCents": 12050,
  "transactionDate": "2026-10-20",
  "description": "Compra no mercado",
  "splits": [
    { "amountCents": 12050 }
  ],
  "tagIds": []
}
```

Para atribuir a outra pessoa, adicionar `personId` da mesma casa. Para
categorizar, informar categoryId em cada split. Para transferencia, usar
`type=transfer`, origem e destino distintos; splits continuam obrigatorios,
podendo ter categoria nula.

## Exemplo de settings

```http
PUT /settings/ID_DA_CASA
Content-Type: application/json
```

```json
{
  "currency": "BRL",
  "timezone": "America/Sao_Paulo",
  "locale": "pt-BR",
  "monthlyPeriodStartDay": 1,
  "includePendingInReports": true
}
```

## Erros atuais

lib/http.ts e o error handler central traduzem validacao Zod/Ajv para 400,
ausencia/expiracao de sessao para 401, permissao/CSRF/origin para 403,
recurso inexistente ou de outra casa para 404, duplicidade para 409 e limite
de tentativas para 429. Falhas inesperadas retornam 500 generico, sem SQL.

Formato error/message e issues quando aplicavel. OpenAPI inclui esses erros
e esquemas de cookie/CSRF. Algumas respostas antigas ainda sao genericas.
Health verifica o processo, nao readiness de migrations ou persistencia.

## Saude para operacao

GET /health/ e liveness publico. GET /health/ready e readiness publico: 200
quando a tabela de sessoes pode ser consultada, 503 caso contrario. Nao substitui
validacao de integridade do banco. OPENAPI_SERVER_URL define o prefixo anunciado
(default /; /api no Compose). Veja [producao](producao.md).

## Recorrencias

API/interface implementadas em /recurring; CRUD sem exclusao fisica, pausa/retomada,
previa e geracao explicita de receitas/despesas pending. Templates com splits/tags.
Sessao e CSRF exigidos; member opera as regras da propria casa. Os schemas Zod
e OpenAPI foram adicionados juntos, com respostas tipadas para as novas rotas.
Veja [endpoints, payloads e regras de idempotencia](recorrencias.md).

## Orcamentos

Rotas /budgets implementadas: lista/detalhe, summary por splits, criacao,
substituicao atomica de itens, arquivamento e restore. Sessao/CSRF e isolamento
por casa; member tambem opera planos. Zod e OpenAPI incluem contratos novos,
com moeda, datas salvas e valores seguros. Veja [payloads e endpoints](orcamentos.md).
