import type { RoomEvent } from "../../../shared/room";

/** A typingStart counts this long. The sender sends it again every TYPING_REFRESH_MS while it types, so a lost
 *  typingEnd (a closed tab, a dropped request) leaves nobody "typing" for more than this. */
export const TYPING_TTL_MS = 5000;
/** After a person's typingEnd or new message, a typingStart of theirs that comes this soon is dropped. Over the data
 *  flow each command is its own request, so a start sent before the send can arrive after it. */
export const TYPING_QUIET_MS = 1500;
/** Who types in the open room now: email → the thread and until when (view state only, never saved). A person who
 *  stopped has `until` 0 and a `quiet` time. */
export type Typers = ReadonlyMap<
  string,
  { thread: string; until: number; quiet?: number }
>;

/** The typers after one room event. A new message by a person ends their typing, as their typingEnd does. `fresh`:
 *  a `msg` event is a message the room did not have (the data flow sends `msg` again for an edit or a reaction). */
export function typersAfter(
  typers: Typers,
  event: RoomEvent,
  now: number,
  fresh = true,
): Typers {
  if (event.t === "typingStart") {
    if ((typers.get(event.by)?.quiet ?? 0) > now) return typers;
    return new Map(pruneTypers(typers, now)).set(event.by, {
      thread: event.thread,
      until: now + TYPING_TTL_MS,
    });
  }
  let gone: { by: string; thread: string };
  if (event.t === "typingEnd") {
    const typer = typers.get(event.by);
    // Another tab of that person stopped in another thread: this one still types.
    if (typer && typer.until > now && typer.thread !== event.thread)
      return typers;
    gone = event;
  } else if (event.t === "msg" && fresh && typers.has(event.m.author))
    gone = { by: event.m.author, thread: event.m.thread };
  else return typers;
  return new Map(pruneTypers(typers, now)).set(gone.by, {
    thread: gone.thread,
    until: 0,
    quiet: now + TYPING_QUIET_MS,
  });
}

/** Without the ones whose time is up (the same map when none is). */
export function pruneTypers(typers: Typers, now: number): Typers {
  const kept = [...typers].filter(
    ([, typer]) => typer.until > now || (typer.quiet ?? 0) > now,
  );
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
