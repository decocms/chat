// herdr-core can lose its holder: after an update of the deco.chat app on macOS, `hc run` failed with
// {"error":{"kind":"unavailable","message":"no holder: …","hint":"run hc server restart on this machine, then retry"}}.
// The runner logged only its first 160 characters and tried again every 15 s, forever, and no agent opened (Pamela,
// Dec 2026). `hc server restart` fixes it, and the running programs keep running. Now the runner restarts the core
// itself, at most once in HC_RESTART_BACKOFF_MS, and its next reconcile pass opens the agent.

/** The most characters of an hc error that the runner keeps and logs. */
export const HC_ERROR_MAX = 600;
/** The shortest time between two automatic `hc server restart`s of one runner (one machine). */
export const HC_RESTART_BACKOFF_MS = 5 * 60_000;

export type HcError = { kind: string; message: string; hint?: string };

/** The text of an hc call that failed: its stderr (hc writes its JSON error there), else the error's message. Up to
 *  `max` characters, with no line breaks. */
export function hcErrorText(err: unknown, max = HC_ERROR_MAX): string {
  const e = err as { stderr?: unknown; message?: unknown } | null;
  const stderr = e?.stderr == null ? "" : String(e.stderr).trim();
  const text =
    stderr || (typeof e?.message === "string" ? e.message : "") || String(err);
  return text
    .replace(/\s*\n\s*/g, " ")
    .trim()
    .slice(0, max);
}

/** hc's JSON error (`{"error":{kind,message,hint}}`, or the same fields at the top) in a text, else null. */
export function parseHcError(text: string): HcError | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  try {
    const j = JSON.parse(text.slice(start)) as Record<string, unknown>;
    const o = (
      j && typeof j.error === "object" && j.error ? j.error : j
    ) as Record<string, unknown>;
    if (typeof o.kind !== "string" || typeof o.message !== "string")
      return null;
    return {
      kind: o.kind,
      message: o.message,
      ...(typeof o.hint === "string" ? { hint: o.hint } : {}),
    };
  } catch {
    return null;
  }
}

/** The error that `hc server restart` fixes: herdr-core has no holder that it can use. */
export const isNoHolder = (e: HcError | null): boolean =>
  !!e && e.kind === "unavailable" && e.message.startsWith("no holder");

/** Whether the runner restarts the core now. `lastAt`: when it last did (0: never). */
export const shouldRestartHc = (lastAt: number, now: number): boolean =>
  !lastAt || now - lastAt >= HC_RESTART_BACKOFF_MS;
