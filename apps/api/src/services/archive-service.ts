import { eq } from "drizzle-orm";
import { db } from "../db";
import { categories, householdPeople } from "../db/schema";
import { notFound } from "../lib/http";
import { now } from "../lib/normalize";

export function restoreResource(resource: "people" | "categories", id: string) {
  if (resource === "people") {
    if (!db.select().from(householdPeople).where(eq(householdPeople.id, id)).get()) notFound();
    db.update(householdPeople)
      .set({ isActive: true, updatedAt: now() })
      .where(eq(householdPeople.id, id))
      .run();
    return;
  }
  if (!db.select().from(categories).where(eq(categories.id, id)).get()) notFound();
  db.update(categories)
    .set({ isArchived: false, updatedAt: now() })
    .where(eq(categories.id, id))
    .run();
}
