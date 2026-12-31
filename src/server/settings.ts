import { desc, eq } from "drizzle-orm";
import type { User } from "@/lib/domain";
import { MODELS } from "@/lib/models";
import { aiEnabled, aiModel } from "./ai";
import type { Db } from "./db";
import { aiSettings, user as users } from "./schema";
import { AppError } from "./service";

/** Models people can choose, with the server's own default first, listed or not. */
export const models = () => [...new Set([aiModel(), ...MODELS.map((m) => m.id)])];

/** What submissions are screened with: the reviewers' last choice, or the default if they never made one or it's no longer offered. */
export async function screeningModel(db: Db) {
  const [last] = await db.select({ model: aiSettings.model }).from(aiSettings).orderBy(desc(aiSettings.id)).limit(1);
  return last && models().includes(last.model) ? last.model : aiModel();
}

export async function settings(db: Db) {
  const [current, changes] = await Promise.all([
    screeningModel(db),
    db.select({ id: aiSettings.id, model: aiSettings.model, actor: users.name, at: aiSettings.createdAt }).from(aiSettings).leftJoin(users, eq(users.id, aiSettings.actor)).orderBy(desc(aiSettings.id)).limit(10),
  ]);
  return { aiEnabled: aiEnabled(), models: models(), standard: aiModel(), current, changes };
}

/** Applies to the next screening. What was already screened keeps its result. */
export async function setScreeningModel(db: Db, user: User, model: string) {
  if (!models().includes(model)) throw new AppError(400, "Choose a model from the list.");
  if (model !== (await screeningModel(db))) await db.insert(aiSettings).values({ model, actor: user.id });
}
