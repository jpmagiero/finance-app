export const idParamSchema = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string" },
  },
} as const;

export const householdIdQuerySchema = {
  type: "object",
  required: ["householdId"],
  properties: {
    householdId: { type: "string" },
  },
} as const;

export const householdIdParamSchema = {
  type: "object",
  required: ["householdId"],
  properties: {
    householdId: { type: "string" },
  },
} as const;

export const dateStringProperty = {
  type: "string",
  pattern: "^(?!0000)\\d{4}-\\d{2}-\\d{2}$",
  format: "date",
} as const;

export const monthStringProperty = {
  type: "string",
  pattern: "^(?!0000)\\d{4}-(0[1-9]|1[0-2])$",
} as const;

export const nullableStringProperty = {
  type: "string",
  nullable: true,
} as const;

export const optionalNullableStringProperty = nullableStringProperty;

export const nullableIntegerProperty = {
  type: "integer",
  nullable: true,
} as const;

export const noContentResponseSchema = {
  type: "null",
  description: "Operação concluída sem corpo de resposta.",
} as const;

export const timestampProperties = {
  createdAt: { type: "string" },
  updatedAt: { type: "string" },
} as const;

export const recordProperties = {
  id: { type: "string" },
  householdId: { type: "string" },
  ...timestampProperties,
} as const;

export const moneyCentsProperty = {
  type: "integer",
  minimum: Number.MIN_SAFE_INTEGER,
  maximum: Number.MAX_SAFE_INTEGER,
  description: "Valor monetário em centavos.",
} as const;

export const errorResponseSchema = {
  type: "object",
  required: ["error", "message"],
  properties: {
    error: { type: "string", description: "Código do erro." },
    message: { type: "string" },
    issues: { type: "array", items: { type: "object", additionalProperties: true } },
  },
  additionalProperties: true,
} as const;

export const genericObjectResponseSchema = {
  type: "object",
  additionalProperties: true,
} as const;
