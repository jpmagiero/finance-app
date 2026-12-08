import { nullableStringProperty, recordProperties } from "./docs";

export const categoryRecord = {
  type: "object",
  additionalProperties: true,
  properties: {
    ...recordProperties,
    name: { type: "string" },
    parentId: nullableStringProperty,
    type: { type: "string", enum: ["income", "expense", "transfer"] },
    color: nullableStringProperty,
    icon: nullableStringProperty,
    isSystem: { type: "boolean" },
    isArchived: { type: "boolean" },
  },
} as const;

export const categoryRef = { $ref: "Category#" } as const;
export const personRef = { $ref: "Person#" } as const;
export const payeeRef = { $ref: "Payee#" } as const;
export const tagRef = { $ref: "Tag#" } as const;
export const settingsRef = { $ref: "HouseholdSettings#" } as const;

export const catalogSchemas = [
  { $id: "Category", ...categoryRecord },
  {
    $id: "Person",
    type: "object",
    additionalProperties: true,
    properties: {
      ...recordProperties,
      name: { type: "string" },
      userId: nullableStringProperty,
      color: nullableStringProperty,
      avatarUrl: nullableStringProperty,
      isActive: { type: "boolean" },
    },
  },
  {
    $id: "Payee",
    type: "object",
    additionalProperties: true,
    properties: {
      ...recordProperties,
      name: { type: "string" },
      normalizedName: { type: "string" },
    },
  },
  {
    $id: "Tag",
    type: "object",
    additionalProperties: true,
    properties: {
      ...recordProperties,
      name: { type: "string" },
      color: nullableStringProperty,
    },
  },
  {
    $id: "HouseholdSettings",
    type: "object",
    additionalProperties: true,
    properties: {
      ...recordProperties,
      currency: { type: "string" },
      timezone: { type: "string" },
      locale: { type: "string" },
      monthlyPeriodStartDay: { type: "integer", minimum: 1, maximum: 28 },
      includePendingInReports: { type: "boolean" },
    },
  },
] as const;
