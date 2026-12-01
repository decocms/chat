import * as z from "zod/mini";
export const PushPayload = z.object({
  title: z.optional(z.string()),
  body: z.optional(z.string()),
  tag: z.optional(z.string()),
  url: z.optional(z.string()),
  /** An agent's or @vibe's line for you: it shows without sound (src/book.ts notify). */
  silent: z.optional(z.boolean()),
});
/** A push sounds only when nobody looks at the app (a focused window shows it as a toast, with the app's own chime)
 *  and it is not marked silent: one event, one sound. */
export const pushSilent = (
  silent: boolean | undefined,
  windows: readonly { focused: boolean }[],
) => !!silent || windows.some((client) => client.focused);
export function notificationTarget(value: unknown, origin: string) {
  let target: URL;
  try {
    target = new URL(typeof value === "string" ? value : "/", origin);
  } catch {
    target = new URL("/", origin);
  }
  if (
    target.origin !== origin ||
    !/^\/(?:(?:archived|b\/[a-z0-9]+)\/?)?$/.test(target.pathname)
  )
    target = new URL("/", origin);
  return target.href;
}
