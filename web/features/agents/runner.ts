import * as z from "zod/mini";
import { get, readable, writable, type Readable } from "svelte/store";
import type { FetchLike } from "../../app/transport";
import { createAgentLease, agentClock, type AgentClock } from "./lease";
import { RUNNER_TTL } from "./model";
export const LOCAL_RUNNER_ORIGIN = "http://127.0.0.1:47321";
const Ping = z.object({ rooms: z.array(z.string()) });
const Where = z.object({
  folder: z.optional(z.nullable(z.string())),
  home: z.optional(z.nullable(z.string())),
  how: z.optional(z.nullable(z.string())),
  suggestions: z.optional(z.nullable(z.array(z.string()))),
  /** The runner's machine (`m_…`), so the app puts the folder on that machine's agent row. */
  machine: z.optional(z.nullable(z.string())),
  /** The room's Claude Code profile (CLAUDE_CONFIG_DIR; "" = ~/.claude). None: this runner has no profiles. */
  profile: z.optional(z.nullable(z.string())),
});
const FolderSaved = z.object({
  folder: z.optional(z.string()),
  running: z.optional(z.boolean()),
  restarting: z.optional(z.boolean()),
});
const FolderRefused = z.object({
  error: z.string(),
  field: z.optional(z.string()),
});
/** Why the runner refused a folder (cli/roomFolder.ts checkFolder) or a profile (cli/claudeProfile.ts checkProfile), or `failed` (no answer, or one it cannot read). */
export const FOLDER_ERRORS = [
  "absolute",
  "missing",
  "notDir",
  "outside",
  "home",
  "otherRoom",
  "unsafe",
  "failed",
] as const;
export type FolderError = (typeof FOLDER_ERRORS)[number];
export type FolderSave =
  | {
      ok: true;
      folder?: string;
      running: boolean;
      restarting: boolean;
    }
  | { ok: false; error: FolderError; field: "folder" | "profile" };
/** What to save: only what changed. */
export type FolderChange = { path?: string; profile?: string };
/** The emerging permission name is not in every installed DOM declaration.
 * Query the actual browser method with its original receiver, then narrow its
 * result; no permission request, network probe or assertion is substituted. */
export async function localNetworkPermission(): Promise<PermissionState | null> {
  if (typeof navigator === "undefined" || !navigator.permissions) return null;
  try {
    const query: unknown = Reflect.get(navigator.permissions, "query");
    if (typeof query !== "function") return null;
    const result: unknown = await Reflect.apply(query, navigator.permissions, [
      { name: "local-network-access" },
    ]);
    if (typeof result !== "object" || result === null || !("state" in result))
      return null;
    return result.state === "granted" ||
      result.state === "denied" ||
      result.state === "prompt"
      ? result.state
      : null;
  } catch {
    return null;
  }
}
export type RunnerWhere = z.infer<typeof Where>;
export type RunnerState = {
  where: RunnerWhere | null;
  /** The ids the server can know this computer by (onThisComputer): `/where`'s machine and its per-person id. */
  machines?: readonly string[];
  available: boolean;
  rooms: readonly string[];
  probing: boolean;
  focusing: boolean;
  focusError: boolean;
  focusBlocked: boolean;
};
const blank = (): RunnerState => ({
  where: null,
  machines: [],
  available: false,
  rooms: [],
  probing: false,
  focusing: false,
  focusError: false,
  focusBlocked: false,
});
/** The runner state of an owner with no runner (the gallery's and the tests' owners): no folder, so nothing shows. */
export const runnerStateOf = (owner: {
  runner?: { state: Readable<RunnerState> };
}): Readable<RunnerState> => owner.runner?.state ?? readable(blank());
/** Focus travels through the authenticated server/CLI relay. Optional local folder hints are read only after an existing permission grant; they never prompt. */
export function createLocalRunner(
  options: {
    /** The signed-in email: a machine id that another person registered first has a per-person id on the server. */
    account?: string;
    fetcher?: FetchLike;
    clock?: AgentClock;
    permission?: () => Promise<PermissionState | null>;
    relayFocus?: (roomId: string, signal: AbortSignal) => Promise<{ ok: true }>;
  } = {},
) {
  const fetcher = options.fetcher ?? fetch,
    clock = options.clock ?? agentClock,
    state = writable<RunnerState>(blank()),
    probeLease = createAgentLease(clock),
    focusLease = createAgentLease(clock);
  let active = true,
    scope = "",
    ticket = 0,
    focusTicket = 0,
    cachedWhere = -Infinity,
    cachedPing = -Infinity,
    probing: Promise<void> | null = null,
    /** An `ask` read reached the runner: the browser let it through, so the later reads go on without a "granted". */
    reached = false,
    lastProbe: [string, string] | null = null;
  async function json<T>(
    path: string,
    schema: { parse(value: unknown): T },
    signal: AbortSignal,
  ): Promise<T | null> {
    try {
      const response = await fetcher(LOCAL_RUNNER_ORIGIN + path, {
        credentials: "omit",
        cache: "no-store",
        signal,
      });
      if (!response.ok) return null;
      const value: unknown = await response.json();
      return schema.parse(value);
    } catch {
      return null;
    }
  }
  const self = {
    state,
    /** `ask`: the person opened the agent dialog. Read /where now even while the browser's local network permission is
     *  "prompt" (or unknown): that request is what makes the browser ask. Only "denied" stops it. Without `ask`, only an
     *  existing grant is read (no prompt on page load). */
    probe(roomId: string, title: string, includePing: boolean, ask = false) {
      if (!active) return Promise.resolve();
      lastProbe = [roomId, title];
      const next = JSON.stringify([roomId, title]);
      if (next === scope && probing && !ask) return probing;
      const needWhere =
          ask || next !== scope || clock.now() - cachedWhere >= RUNNER_TTL,
        needPing = includePing && clock.now() - cachedPing >= RUNNER_TTL;
      if (!needWhere && !needPing) return probing ?? Promise.resolve();
      scope = next;
      const own = ++ticket;
      probeLease.cancel();
      state.update((value) => ({ ...value, probing: true }));
      const job = probeLease
        .run(
          async (signal) => {
            const permission = await (
              options.permission ?? localNetworkPermission
            )();
            if (
              (ask || reached
                ? permission === "denied"
                : permission !== "granted") ||
              !active ||
              own !== ticket ||
              signal.aborted
            )
              return [null, null, []] as const;
            const [where, ping] = await Promise.all([
              needWhere
                ? json(
                    `/where?room=${encodeURIComponent(roomId)}&title=${encodeURIComponent(title)}`,
                    Where,
                    signal,
                  )
                : Promise.resolve(get(state).where),
              needPing ? json("/ping", Ping, signal) : Promise.resolve(null),
            ]);
            return [
              where,
              ping,
              await machineIds(where?.machine, options.account),
            ] as const;
            // With `ask`, the browser's prompt holds the request until the person answers it.
          },
          ask ? 60_000 : 10_000,
        )
        .then(
          ([where, ping, machines]) => {
            if (!active || own !== ticket) return;
            if (ask && where) reached = true;
            if (needWhere) cachedWhere = clock.now();
            if (needPing) cachedPing = clock.now();
            state.update((value) => ({
              ...value,
              where,
              machines,
              ...(needPing
                ? { rooms: ping?.rooms ?? [], available: !!ping }
                : {}),
              probing: false,
            }));
          },
          () => {
            if (active && own === ticket) {
              if (needWhere) cachedWhere = clock.now();
              if (needPing) cachedPing = clock.now();
              state.update((value) => ({
                ...value,
                probing: false,
                ...(needWhere ? { where: null, machines: [] } : {}),
                ...(needPing ? { available: false, rooms: [] } : {}),
              }));
            }
          },
        )
        .finally(() => {
          if (own === ticket) probing = null;
        });
      probing = job;
      return job;
    },
    /** Save the folder of this room's agent, its Claude Code profile, or the two on the runner (POST /folder), then read /where again. Only after a local
     * network permission grant, or after an `ask` read reached the runner, like the hints. `restart`: reopen a running
     * agent of the room with them. */
    async saveFolder(
      roomId: string,
      change: FolderChange,
      restart = false,
    ): Promise<FolderSave> {
      if (!active) return { ok: false, error: "failed", field: "folder" };
      const permission = await (options.permission ?? localNetworkPermission)();
      if (permission === "denied" || (permission !== "granted" && !reached))
        return { ok: false, error: "failed", field: "folder" };
      let result: FolderSave;
      try {
        const response = await fetcher(
          `${LOCAL_RUNNER_ORIGIN}/folder?room=${encodeURIComponent(roomId)}`,
          {
            method: "POST",
            credentials: "omit",
            cache: "no-store",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...change, restart }),
            signal: AbortSignal.timeout(10_000),
          },
        );
        const value: unknown = await response.json();
        if (response.ok) {
          const saved = FolderSaved.parse(value);
          result = {
            ok: true,
            folder: saved.folder,
            running: saved.running === true,
            restarting: saved.restarting === true,
          };
        } else {
          const { error: code, field } = FolderRefused.parse(value);
          result = {
            ok: false,
            error: FOLDER_ERRORS.find((e) => e === code) ?? "failed",
            field: field === "profile" ? "profile" : "folder",
          };
        }
      } catch {
        result = { ok: false, error: "failed", field: "folder" };
      }
      if (result.ok && active && lastProbe?.[0] === roomId) {
        cachedWhere = -Infinity;
        scope = "";
        await self.probe(roomId, lastProbe[1], false);
      }
      return result;
    },
    async focus(roomId: string) {
      if (!active || get(state).focusing) return;
      const own = ++focusTicket;
      state.update((value) => ({
        ...value,
        focusing: true,
        focusError: false,
        focusBlocked: false,
      }));
      // Publication may synchronously cancel/dispose this owner. Do not create
      // a new lease or contact the old room after that invalidation.
      if (!active || own !== focusTicket) return;
      try {
        await focusLease.run(async (signal) => {
          if (!active || own !== focusTicket || !options.relayFocus)
            throw Error("Focus relay unavailable");
          const result = await options.relayFocus(roomId, signal);
          if (result.ok !== true) throw Error("Invalid focus response");
        }, 10_000);
        if (active && own === focusTicket)
          state.update((value) => ({
            ...value,
            focusing: false,
            focusError: false,
            focusBlocked: false,
          }));
      } catch {
        if (active && own === focusTicket)
          state.update((value) => ({
            ...value,
            focusing: false,
            focusError: true,
            focusBlocked: false,
          }));
      }
    },
    cancel() {
      ticket++;
      focusTicket++;
      probeLease.cancel();
      focusLease.cancel();
      probing = null;
      state.update((value) => ({ ...value, probing: false, focusing: false }));
    },
    dispose() {
      active = false;
      ticket++;
      focusTicket++;
      probeLease.cancel();
      focusLease.cancel();
      probing = null;
      scope = "";
      reached = false;
      cachedWhere = cachedPing = -Infinity;
      state.set(blank());
    },
  };
  return self;
}
export type LocalRunner = ReturnType<typeof createLocalRunner>;
/** The id the server gives a machine id that another person registered first (src/ownSession.ts with "m_", used by
 *  ownMachine in src/agent.ts): sha256 of "<id>|<email>", 32 hex. */
export async function personMachineId(machine: string, email: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${machine}|${email}`),
  );
  return `m_${[...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32)}`;
}
async function machineIds(
  machine: string | null | undefined,
  account: string | undefined,
): Promise<string[]> {
  if (!machine) return [];
  if (!account) return [machine];
  try {
    return [machine, await personMachineId(machine, account)];
  } catch {
    return [machine];
  }
}
/** The agent's machine is the computer whose runner answered /where: as its id, or as the per-person id the server
 *  gives that id when another person's account registered this computer first. */
export const onThisComputer = (
  runner: Pick<RunnerState, "where" | "machines">,
  machine: string | null | undefined,
) =>
  !!machine &&
  !!runner.where?.machine &&
  (machine === runner.where.machine ||
    (runner.machines ?? []).includes(machine));
export function runnerPath(where: RunnerWhere | null, folder = where?.folder) {
  if (!folder) return "";
  return where?.home && folder.startsWith(where.home + "/")
    ? "~" + folder.slice(where.home.length)
    : folder;
}
/** The folder has no repo for the agent to read: the runner made it (`slug`) or will make it (`new`). */
export const emptyFolder = (where: RunnerWhere | null) =>
  where?.how === "new" || where?.how === "slug";
/** The runner's suggestions, at most 5. */
export const folderSuggestions = (where: RunnerWhere | null) =>
  (where?.suggestions ?? []).slice(0, 5);
/** The folder to offer when an agent is added: the current one when it holds work, else the first suggestion, else the
 *  current (empty) one. */
export function folderPrefill(where: RunnerWhere | null) {
  const first = folderSuggestions(where)[0];
  return emptyFolder(where) && first
    ? runnerPath(where, first)
    : runnerPath(where);
}
