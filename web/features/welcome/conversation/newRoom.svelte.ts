import { createHomeApi } from "../../home/api";
import { suggestTitle } from "../model";

/** Making a room: one line, what it is about. What you typed stays when its card goes and comes back. */
export function createNewRoom(
  onmade: (room: { id: string; title: string }, about: string) => void,
) {
  const home = createHomeApi();
  let idea = $state.raw(""),
    making = $state.raw<"idle" | "busy" | "failed">("idle");
  return {
    get idea() {
      return idea;
    },
    set idea(next) {
      idea = next;
    },
    get making() {
      return making;
    },
    async make() {
      const text = idea.trim();
      if (!text || making === "busy") return;
      making = "busy";
      try {
        const made = await home.startRoom(text, AbortSignal.timeout(30_000));
        making = "idle";
        onmade({ id: made.id, title: suggestTitle(text) || text }, text);
      } catch {
        making = "failed";
      }
    },
  };
}
export type NewRoom = ReturnType<typeof createNewRoom>;
