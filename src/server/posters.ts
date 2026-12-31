import { and, count, eq, gt, isNull, lt } from "drizzle-orm";
import type { User } from "@/lib/domain";
import { aiEnabled, readPoster } from "./ai";
import type { Db } from "./db";
import { posters, versions } from "./schema";
import { AppError, load } from "./service";

/** The host refuses requests over 4.5 MB, and the browser shrinks images to fit well inside this. */
export const MAX_IMAGE = 4_000_000;
const HOUR = 3_600_000;
/** Each one costs an AI call, and anyone can sign up. */
const PER_HOUR = 20;

/** Goes by the file's first bytes, not by what the sender calls it. */
function typeOf(b: Buffer) {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Saves a poster and reads the text in it. If the AI can't, the poster is kept and the person types the copy. */
export async function addPoster(db: Db, user: User, data: string) {
  const type = typeOf(Buffer.from(data.slice(0, 64), "base64"));
  if (!type) throw new AppError(400, "Use a PNG, JPEG or WebP image.");
  const mine = eq(posters.uploadedBy, user.id);
  await db.delete(posters).where(and(mine, isNull(posters.versionId), lt(posters.createdAt, new Date(Date.now() - 24 * HOUR))));
  const [{ recent }] = await db.select({ recent: count() }).from(posters).where(and(mine, gt(posters.createdAt, new Date(Date.now() - HOUR))));
  if (recent >= PER_HOUR) throw new AppError(429, "You’ve added a lot of posters in the last hour. Wait a while, or paste the copy instead.");
  const [{ id }] = await db.insert(posters).values({ uploadedBy: user.id, type, data }).returning({ id: posters.id });
  if (!aiEnabled()) return { id, text: null, problem: "AI is off, so type or paste the poster’s copy below." };
  try {
    const text = (await readPoster(`data:${type};base64,${data}`)).trim().slice(0, 20_000);
    await db.update(posters).set({ text }).where(eq(posters.id, id));
    return { id, text, problem: text ? null : "AI found no text in this poster. If there is some, type it below." };
  } catch (e) {
    console.error("Reading a poster failed", e);
    return { id, text: null, problem: "AI couldn’t read this poster. Type or paste its copy below, or add it again." };
  }
}

/** A poster is as private as the submission it belongs to. Before it has one, only the uploader can open it. */
export async function openPoster(db: Db, user: User, id: number) {
  const [row] = await db.select({ poster: posters, submissionId: versions.submissionId }).from(posters).leftJoin(versions, eq(versions.id, posters.versionId)).where(eq(posters.id, id));
  if (!row || (!row.submissionId && row.poster.uploadedBy !== user.id)) throw new AppError(404, "Poster not found.");
  if (row.submissionId) await load(db, row.submissionId, user);
  return { type: row.poster.type, bytes: new Uint8Array(Buffer.from(row.poster.data, "base64")) };
}
