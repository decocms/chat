import type { RoomEvent } from "../../../shared/room";

/** A typingStart counts this long. The sender sends it again every TYPING_REFRESH_MS while it types, so a lost
 *  typingEnd (a closed tab, a dropped request) leaves nobody "typing" for more than this. */
export const TYPING_TTL_MS = 5000;
/** After a person's typingEnd or new message, a typingStart of theirs in that thread that comes this soon is dropped. Over the data
 *  flow each command is its own request, so a start sent before the send can arrive after it. The sender waits this
 *  long after its typing.end before its next typing.start (composer/typing.ts). */
export const TYPING_QUIET_MS = 1500;
/** Who types in the open room, with the times: email → the thread and until when. A person who stopped has `until` 0
 *  and a `quiet` time. The session keeps it; the snapshot gets only `TypersShown`. */
export type Typers = ReadonlyMap<
  string,
  { thread: string; until: number; quiet?: number }
>;
/** Who types now: email → thread (view state only, never saved). */
export type TypersShown = ReadonlyMap<string, string>;

/** The typers after one room event. A new message that a person wrote (not their agent's) in the thread where they
 *  type ends their typing, as their typingEnd does. The caller passes only new messages (the data flow sends `msg`
 *  again for an edit or a reaction). */
export function typersAfter(
  typers: Typers,
  event: RoomEvent,
  now: number,
): Typers {
  if (event.t === "typingStart") {
    const typer = typers.get(event.by);
    // A late start of the thread that stopped (a start in another thread is a thread switch: it shows).
    if (typer && (typer.quiet ?? 0) > now && typer.thread === event.thread)
      return typers;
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
  } else if (event.t === "msg" && event.m.kind !== "agent") {
    // Only a typer who still shows: after their typingEnd (it comes first), the message renews no quiet time, so the
    // sender's next start (1.5 s after its typing.end) is not dropped.
    const typer = typers.get(event.m.author);
    if (!typer || typer.until <= now || typer.thread !== event.m.thread)
      return typers;
    gone = { by: event.m.author, thread: event.m.thread };
  } else return typers;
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

/** Who types now, without the times. */
export function shownTypers(typers: Typers, now: number): TypersShown {
  return new Map(
    [...typers]
      .filter(([, typer]) => typer.until > now)
      .map(([email, typer]) => [email, typer.thread]),
  );
}

/** The same people in the same threads: a refresh of a typer already shown changes nothing on screen. */
export function sameTypers(a: TypersShown, b: TypersShown): boolean {
  return a.size === b.size && [...a].every(([email, t]) => b.get(email) === t);
}

/** The people who type in `thread` now, without you. */
export function typingIn(
  typers: TypersShown,
  thread: string,
  me: string,
): string[] {
  return [...typers]
    .filter(([email, at]) => email !== me && at === thread)
    .map(([email]) => email);
}
