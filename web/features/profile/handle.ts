import { HandleTaken, SetHandleResult } from "../../../shared/schemas";
import { client } from "../../lib/client/api";

/** What the line under the @ field says after a save (a `profileText` key). */
export type HandleNote =
  | "handleTaken"
  | "handleReserved"
  | "handleInvalid"
  | "handleFailed"
  | "handleSaved";
/** The notes that say the save did not happen. */
export const isRefusal = (note: HandleNote | "") =>
  note !== "" && note !== "handleSaved";

/** Saves your @: the note to show and, when it is saved, the @ as the server wrote it. */
export async function saveHandle(
  draft: string,
): Promise<{ note: HandleNote; handle?: string }> {
  try {
    const r = await client("/").api.me.handle.$post({
      json: { handle: draft },
    });
    const body: unknown = await r.json().catch(() => null);
    const v = SetHandleResult.safeParse(body);
    if (r.ok && v.success)
      return { note: "handleSaved", handle: v.data.handle };
    // A bad handle is a 400; anything else (a 5xx, a rate limit) is a failed save, not the person's input.
    if (r.status !== 409)
      return { note: r.status === 400 ? "handleInvalid" : "handleFailed" };
    // 409 handle_taken: a person or a bot has it, or deco.chat reserves it (shared/mention.ts RESERVED_HANDLES).
    const taken = HandleTaken.safeParse(body);
    return {
      note:
        taken.success && taken.data.taken_by === "reserved"
          ? "handleReserved"
          : "handleTaken",
    };
  } catch {
    return { note: "handleFailed" };
  }
}
/** The @ a person typed, as the server reads it. */
export const typedHandle = (draft: string) =>
  draft.trim().replace(/^@/, "").toLowerCase();
