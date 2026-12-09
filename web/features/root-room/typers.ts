import type { RoomEvent } from "../../../shared/room";

/** A typingStart counts this long. The sender sends it again every TYPING_REFRESH_MS while it types, so a lost
 *  typingEnd (a closed tab, a dropped request) leaves nobody "typing" for more than this. */
export const TYPING_TTL_MS = 5000;
/** Who types in the open room now: email → the thread and until when (view state only, never saved). */
export type Typers = ReadonlyMap<string, { thread: string; until: number }>;

/** The typers after one room event. A message by a person ends their typing, as their typingEnd does. */
export function typersAfter(
  typers: Typers,
  event: RoomEvent,
  now: number,
): Typers {
  if (event.t === "typingStart")
    return new Map(typers).set(event.by, {
      thread: event.thread,
      until: now + TYPING_TTL_MS,
    });
  const gone =
    event.t === "typingEnd"
      ? event.by
      : event.t === "msg"
        ? event.m.author
        : "";
  if (!gone || !typers.has(gone)) return typers;
  const next = new Map(typers);
  next.delete(gone);
  return next;
}

/** Without the ones whose time is up (the same map when none is). */
export function pruneTypers(typers: Typers, now: number): Typers {
  const kept = [...typers].filter(([, typer]) => typer.until > now);
  return kept.length === typers.size ? typers : new Map(kept);
}

/** The people who type in `thread` now, without you. */
export function typingIn(
  typers: Typers,
  thread: string,
  me: string,
  now: number,
): string[] {
  return [...typers]
    .filter(
      ([email, typer]) =>
        email !== me && typer.thread === thread && typer.until > now,
    )
    .map(([email]) => email);
}
