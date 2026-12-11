import { client } from "../../lib/client/api";
import type { FetchLike } from "../../app/transport";
import {
  UNAUTHENTICATED,
  MeResult,
  AgentGrantsResult,
  AgentsResult,
  ClaudeToggleResult,
  ConnectedResult,
  DeliveryResult,
  CreateSandboxResult,
  ErrorBody,
  OkResult,
  RoomAgentResult,
  RevokeAgentsResult,
  SandboxesResult,
  SandboxSetupResult,
  SandboxTerminalResult,
  StudioProjectsResult,
} from "../../../shared/schemas";
export class AgentsFailure extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}
export const agentsUnauthenticated = (error: unknown) =>
  error instanceof AgentsFailure &&
  error.status === 401 &&
  error.message === UNAUTHENTICATED.error;
type Answer = { ok: boolean; status: number; json(): Promise<unknown> };
async function read<T>(
  response: Answer,
  schema: { parse(value: unknown): T },
): Promise<T> {
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = ErrorBody.safeParse(value);
    throw new AgentsFailure(
      error.success ? error.data.error : `HTTP ${response.status}`,
      response.status,
    );
  }
  try {
    return schema.parse(value);
  } catch {
    throw new AgentsFailure("Invalid agent response");
  }
}
/** Inferred authorized Hono routes; credentials remain request bodies, never query strings or persisted client state. */
export function createAgentsApi(fetcher?: FetchLike) {
  const api = client("/", fetcher).api,
    room = api.books[":id"],
    sandbox = api.sandboxes[":sid"];
  const roomParam = (id: string) => ({ id: encodeURIComponent(id) });
  const sandboxParam = (sid: string) => ({ sid: encodeURIComponent(sid) });
  return {
    identity: (signal?: AbortSignal) =>
      api.me
        .$get({ query: {} }, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, MeResult))
        .then((me) => me.email),
    grants: (signal?: AbortSignal) =>
      api.agents
        .$get({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, AgentGrantsResult)),
    revoke: (ids: readonly string[], signal?: AbortSignal) =>
      api.agents.revoke
        .$post(
          { json: { ids: [...ids] } },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, RevokeAgentsResult)),
    room: (id: string, signal?: AbortSignal) =>
      room.agents
        .$get({ param: roomParam(id) }, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, AgentsResult)),
    focus: (id: string, signal?: AbortSignal) =>
      room.focus
        .$post(
          { param: roomParam(id) },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, OkResult)),
    toggle: (id: string, on: boolean, signal?: AbortSignal) =>
      room.claude
        .$post(
          { param: roomParam(id), json: { on } },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, ClaudeToggleResult)),
    delivery: (
      id: string,
      json: {
        on: boolean;
        machine?: string;
        agent?: string;
        all?: boolean;
      },
      signal?: AbortSignal,
    ) =>
      room.delivery
        .$post(
          { param: roomParam(id), json },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, DeliveryResult)),
    /** Your agents in a room (src/agentAdmin.ts): add one, rename it, remove it. */
    addAgent: (
      id: string,
      json: { machine: string; kind: string; name?: string },
      signal?: AbortSignal,
    ) =>
      room["room-agents"]
        .$post(
          { param: roomParam(id), json },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, RoomAgentResult)),
    renameAgent: (
      id: string,
      aid: string,
      name: string,
      signal?: AbortSignal,
    ) =>
      room["room-agents"][":aid"]
        .$patch(
          {
            param: { ...roomParam(id), aid: encodeURIComponent(aid) },
            json: { name },
          },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, RoomAgentResult)),
    /** The picture of one of your agents, as raw bytes with their own content-type; null clears it. */
    setAgentAvatar: (id: string, aid: string, file: Blob | null) => {
      const param = { ...roomParam(id), aid: encodeURIComponent(aid) };
      return (
        file
          ? room["room-agents"][":aid"].avatar.$put(
              { param },
              {
                init: {
                  body: file,
                  headers: { "content-type": file.type },
                  cache: "no-store",
                },
              },
            )
          : room["room-agents"][":aid"].avatar.$delete(
              { param },
              { init: { cache: "no-store" } },
            )
      ).then((response) => read(response, RoomAgentResult));
    },
    removeAgent: (id: string, aid: string, signal?: AbortSignal) =>
      room["room-agents"][":aid"]
        .$delete(
          { param: { ...roomParam(id), aid: encodeURIComponent(aid) } },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, RoomAgentResult)),
    sandboxes: (id: string, signal?: AbortSignal) =>
      room.sandboxes
        .$get({ param: roomParam(id) }, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, SandboxesResult)),
    create: (
      id: string,
      name: string,
      signal?: AbortSignal,
      studio?: { org: string; project?: string },
    ) =>
      room.sandboxes
        .$post(
          { param: roomParam(id), json: studio ? { name, studio } : { name } },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, CreateSandboxResult)),
    power: (id: string, action: "start" | "pause", signal?: AbortSignal) =>
      (action === "start"
        ? sandbox.start.$post(
            { param: sandboxParam(id) },
            { init: { signal, cache: "no-store" } },
          )
        : sandbox.pause.$post(
            { param: sandboxParam(id) },
            { init: { signal, cache: "no-store" } },
          )
      ).then((response) => read(response, OkResult)),
    setup: (id: string, signal?: AbortSignal) =>
      sandbox.setup
        .$post(
          { param: sandboxParam(id) },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, SandboxSetupResult)),
    remove: (id: string, signal?: AbortSignal) =>
      sandbox
        .$delete(
          { param: sandboxParam(id) },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, OkResult)),
    terminal: (id: string, signal?: AbortSignal) =>
      sandbox.terminal
        .$post(
          { param: sandboxParam(id) },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, SandboxTerminalResult)),
    connected: (signal?: AbortSignal) =>
      api.freestyle
        .$get({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, ConnectedResult)),
    saveKey: (key: string, signal?: AbortSignal) =>
      api.freestyle
        .$post({ json: { key } }, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, OkResult)),
    removeKey: (signal?: AbortSignal) =>
      api.freestyle
        .$delete({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, OkResult)),
    /** The projects of one of your deco Studio organizations (the project picker of a Studio agent). */
    studioProjects: (org: string, signal?: AbortSignal) =>
      api.studio.orgs[":org"].projects
        .$get(
          { param: { org: encodeURIComponent(org) } },
          { init: { signal, cache: "no-store" } },
        )
        .then((response) => read(response, StudioProjectsResult)),
    removeStudio: (signal?: AbortSignal) =>
      api.studio
        .$delete({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, OkResult)),
    saveToken: (token: string, signal?: AbortSignal) =>
      api["claude-token"]
        .$post({ json: { token } }, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, OkResult)),
    removeToken: (signal?: AbortSignal) =>
      api["claude-token"]
        .$delete({}, { init: { signal, cache: "no-store" } })
        .then((response) => read(response, OkResult)),
  };
}
export type AgentsApi = ReturnType<typeof createAgentsApi>;
