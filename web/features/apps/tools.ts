import { appVisibleMessages } from "../chat/privacy";
import type { Tool, CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Room } from "../../../shared/room";
import type { Connection, InfraWindow } from "../../../shared/schemas";
import type { RequestRoomCommand } from "../../app/roomConnection";
import type { AppMetric } from "./api";
import type { LegacyClientKind } from "../../../shared/legacy";
import { createSendIds } from "../../lib/client/sendIds";
import { newToolName } from "./legacy";
/** The room tool that a call runs: an old name runs its new name (./legacy.ts). The list (`roomTools`) has only the
 *  new names. */
export const roomToolName = newToolName;
export const roomTools: Tool[] = [
  {
    name: "deco_chat_read",
    description:
      "The room: title, doc, epics with tasks, members and the newest messages of a thread (default main).",
    inputSchema: {
      type: "object",
      properties: { thread: { type: "string" }, limit: { type: "number" } },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "deco_chat_post",
    description:
      "Post a message as the person looking at the app (they confirm first).",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" }, thread: { type: "string" } },
      required: ["text"],
    },
  },
  {
    name: "deco_chat_add_task",
    description:
      "Add a task to an epic (epic_id) or to the room (main); the person confirms.",
    inputSchema: {
      type: "object",
      properties: { title: { type: "string" }, epic_id: { type: "string" } },
      required: ["title"],
    },
  },
  {
    name: "deco_chat_task_status",
    description:
      "Move a task: todo | doing | review | done; the person confirms.",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        status: { type: "string", enum: ["todo", "doing", "review", "done"] },
      },
      required: ["task_id", "status"],
    },
  },
  {
    name: "deco_chat_connections",
    description:
      "The room's MCP connections this person can use, with their tools.",
    inputSchema: { type: "object" },
    annotations: { readOnlyHint: true },
  },
  {
    name: "deco_chat_call_connection",
    description:
      "Call a tool of one of the room's MCP connections; tools that aren't read-only ask the person first.",
    inputSchema: {
      type: "object",
      properties: {
        connection_id: { type: "string" },
        tool: { type: "string" },
        arguments: { type: "object" },
      },
      required: ["connection_id", "tool"],
    },
  },
  {
    name: "deco_chat_ai_spend",
    description:
      "deco.chat's model spend: Jev and the LLMs by event and model, the hub router, the last 30 days and OpenRouter's total for the key. Only in deco.chat's report rooms.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: "deco_chat_infra",
    description:
      "deco.chat's Worker and site per UTC day (requests, errors, response bytes, CPU and wall time p50, visitors) for the last `days` days and the `days` before them, oldest first. days: 7, 14 or 30. Only in deco.chat's report rooms.",
    inputSchema: {
      type: "object",
      properties: { days: { type: "number", enum: [7, 14, 30] } },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "deco_chat_costs",
    description:
      "What deco.chat costs, in USD per UTC day for the last `days` days and the `days` before them, oldest first: branches (Cloudflare by resource at marginal list price, models at their real recorded cost, fixed) with leaves {name, unit, price, units[], usd[]} lined up with `days` (null = unknown), balances (OpenRouter key usage and limit; this month's call egress and emails against the included 1,000 GB and 3,000, only with days 30) and errors. days: 7, 14 or 30 (default 30). Only in deco.chat's report rooms.",
    inputSchema: {
      type: "object",
      properties: { days: { type: "number", enum: [7, 14, 30] } },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "deco_chat_growth",
    description:
      "deco.chat's growth, counts only (no e-mails): per São Paulo day for the last `days` days and the `days` before them, oldest first (visitors, pageviews, logins, signups, new rooms, agents connected, active people, messages, agent messages, invites); totals (people, rooms, people with an agent, the app or the CLI in the last 7 days); the window's funnel; weekly retention and signup cohorts; sources and utm_source. days: 7, 14 or 30 (default 30). Only in deco.chat's report rooms.",
    inputSchema: {
      type: "object",
      properties: { days: { type: "number", enum: [7, 14, 30] } },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "deco_chat_router_stats",
    description:
      "The hub router A/B (Jev vs Haiku): per arm how many messages were ignored, answered or woke a Claude, latency p50/p95, cost, and the last 40 decisions (who = whose router). room: true = this room, every member's router; false = the person's own router in all rooms.",
    inputSchema: { type: "object", properties: { room: { type: "boolean" } } },
    annotations: { readOnlyHint: true },
  },
];
export type AppAsk = (what: string, detail: string) => Promise<boolean>;
export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function toolOutput(value: unknown): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: typeof value === "string" ? value : (JSON.stringify(value) ?? ""),
      },
    ],
    ...(isRecord(value) ? { structuredContent: value } : {}),
  };
}
export const toolError = (text: string): CallToolResult => ({
  isError: true,
  content: [{ type: "text", text }],
});
export function roomRead(
  room: Room,
  args: Record<string, unknown>,
  name: (email: string) => string,
) {
  const thread = typeof args.thread === "string" ? args.thread : "main",
    limit = Math.min(Math.max(Number(args.limit) || 50, 1), 100);
  return {
    room: { id: room.id, title: room.book.title },
    me: { email: room.me, name: name(room.me) },
    members: room.members.map((email) => ({ email, name: name(email) })),
    doc: room.doc || "",
    epics: room.epics
      .filter((epic) => !epic.done)
      .map((epic) => ({
        id: epic.id,
        title: epic.title,
        tasks: epic.tasks.map((task) => ({
          id: task.id,
          title: task.title,
          status: task.status,
          owner: task.owner || null,
        })),
      })),
    room_tasks: (room.roomTasks || []).map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
    })),
    messages: appVisibleMessages(room, thread)
      .slice(-limit)
      .map((message) => ({
        id: message.id,
        from: message.author === "ai" ? "@vibe" : name(message.author),
        agent: message.kind === "agent",
        text: message.text,
        at: new Date(message.ts).toISOString(),
      })),
  };
}
export function createRoomAppTools(options: {
  room(): Room | null;
  current(): boolean;
  request: RequestRoomCommand;
  name(email: string): string;
  ask: AppAsk;
  connections(): Promise<Connection[]>;
  call(cid: string, tool: string, args: unknown): Promise<CallToolResult>;
  metric(
    kind: AppMetric,
    roomOnly: boolean,
    days?: InfraWindow,
  ): Promise<unknown>;
  t(text: string, vars?: Record<string, string | number>): string;
  /** The app used an old name (shared/legacy.ts). */
  legacy?(kind: LegacyClientKind): void;
  /** HTML drawn inside a message: it runs as soon as someone scrolls past it, with no click to open it, so its
   *  reads ask the person first too (once per tool while it stays mounted). */
  embed?: boolean;
}) {
  const t = options.t;
  // A post that failed keeps its client_id: the app posting the same text there again is the same send.
  const sends = createSendIds();
  const current = () => {
    const room = options.room();
    return options.current() && !!room?.members.includes(room.me);
  };
  const ask = async (what: string, detail: string) =>
    current() && (await options.ask(what, detail)) && current();
  const granted = new Set<string>();
  const askRead = async (name: string, what: string, detail: string) => {
    if (!options.embed || granted.has(name)) return true;
    if (!(await ask(what, detail))) return false;
    granted.add(name);
    return true;
  };
  return async (called: string, raw: unknown): Promise<CallToolResult> => {
    const name = roomToolName(called);
    if (name !== called) options.legacy?.("app_tool");
    if (!current()) return toolError("App is no longer active");
    const room = options.room();
    if (!room) return toolError("Room unavailable");
    const args = isRecord(raw) ? raw : {};
    const thread = (value: unknown) =>
      typeof value === "string" && value !== "main"
        ? room.epics.some((epic) => epic.id === value)
          ? value
          : null
        : "main";
    switch (name) {
      case "deco_chat_read":
        if (
          !(await askRead(
            name,
            t("ler a sala"),
            t("o doc, as tarefas, os membros e as mensagens de {room}", {
              room: room.book.title,
            }),
          ))
        )
          return toolError("the person cancelled");
        return current()
          ? toolOutput(roomRead(options.room() || room, args, options.name))
          : toolError("App is no longer active");
      case "deco_chat_ai_spend":
      case "deco_chat_router_stats": {
        if (!(await askRead(name, t("ver métricas"), name)))
          return toolError("the person cancelled");
        const value = await options.metric(
          name === "deco_chat_ai_spend" ? "spend" : "router",
          !!args.room,
        );
        return current()
          ? toolOutput(value)
          : toolError("App is no longer active");
      }
      case "deco_chat_infra":
      case "deco_chat_growth":
      case "deco_chat_costs": {
        const fallback = name === "deco_chat_infra" ? 7 : 30;
        const days =
          args.days === 7 || args.days === 14 || args.days === 30
            ? args.days
            : fallback;
        if (!(await askRead(name, t("ver métricas"), name)))
          return toolError("the person cancelled");
        const value = await options.metric(
          name === "deco_chat_growth"
            ? "growth"
            : name === "deco_chat_costs"
              ? "costs"
              : "infra",
          false,
          days,
        );
        return current()
          ? toolOutput(value)
          : toolError("App is no longer active");
      }
      case "deco_chat_connections": {
        if (
          !(await askRead(
            name,
            t("ver suas conexões"),
            t("os nomes e as ferramentas das suas conexões MCP"),
          ))
        )
          return toolError("the person cancelled");
        const connections = await options.connections();
        return current()
          ? toolOutput(
              connections.map((connection) => ({
                id: connection.id,
                title: connection.title,
                scope: connection.scope,
                tools: connection.tools,
              })),
            )
          : toolError("App is no longer active");
      }
      case "deco_chat_post": {
        const target = thread(args.thread),
          text = String(args.text || "")
            .trim()
            .slice(0, 4000);
        if (!target || !text)
          return toolError(
            "text and a valid thread (main or an epic id) needed",
          );
        if (!(await ask(t("postar"), text)))
          return toolError("the person cancelled");
        if (
          target !== "main" &&
          !options.room()?.epics.some((epic) => epic.id === target)
        )
          return toolError("no such epic");
        const key = JSON.stringify([target, text]);
        const result = await options.request({
          t: "msg",
          thread: target,
          text,
          files: [],
          client_id: sends.take(key),
        });
        if (result.ok) sends.done(key);
        return current() && result.ok
          ? toolOutput("posted")
          : toolError(
              result.ok
                ? "App is no longer active"
                : result.error || "Post unconfirmed",
            );
      }
      case "deco_chat_add_task": {
        const target = thread(args.epic_id),
          epic = room.epics.find((epic) => epic.id === target),
          title = String(args.title || "")
            .trim()
            .slice(0, 200);
        if (!target) return toolError("no such epic");
        if (
          !title ||
          !(await ask(
            t("criar uma tarefa"),
            `${epic ? epic.title : t("sala principal")}: ${title}`,
          ))
        )
          return toolError("cancelled");
        if (
          target !== "main" &&
          !options.room()?.epics.some((epic) => epic.id === target)
        )
          return toolError("no such epic");
        const before = new Set(
          [
            ...(options.room()?.epics.flatMap((epic) => epic.tasks) || []),
            ...(options.room()?.roomTasks || []),
          ].map((task) => task.id),
        );
        const result = await options.request({
          t: "task.add",
          epic: target,
          title,
        });
        if (!current() || !result.ok)
          return toolError(
            result.ok
              ? "App is no longer active"
              : result.error || "Task unconfirmed",
          );
        const latest = options.room(),
          tasks =
            target === "main"
              ? latest?.roomTasks
              : latest?.epics.find((epic) => epic.id === target)?.tasks;
        return tasks?.some(
          (task) => !before.has(task.id) && task.title === title,
        )
          ? toolOutput("added")
          : toolError(
              "Task creation unconfirmed. Check the room before trying again.",
            );
      }
      case "deco_chat_task_status": {
        const task = [
            ...room.epics.flatMap((epic) => epic.tasks),
            ...(room.roomTasks || []),
          ].find((task) => task.id === args.task_id),
          status = args.status;
        if (
          !task ||
          (status !== "todo" &&
            status !== "doing" &&
            status !== "review" &&
            status !== "done")
        )
          return toolError("no such task or bad status");
        if (!(await ask(t("mover uma tarefa"), `${task.title} → ${status}`)))
          return toolError("cancelled");
        if (
          !options
            .room()
            ?.epics.flatMap((epic) => epic.tasks)
            .concat(options.room()?.roomTasks || [])
            .some((current) => current.id === task.id)
        )
          return toolError("no such task");
        const result = await options.request({
          t: "task.status",
          id: task.id,
          status,
        });
        if (!current() || !result.ok)
          return toolError(
            result.ok
              ? "App is no longer active"
              : result.error || "Task change unconfirmed",
          );
        const latest = options.room(),
          canonical = [
            ...(latest?.epics.flatMap((epic) => epic.tasks) || []),
            ...(latest?.roomTasks || []),
          ].find((item) => item.id === task.id);
        return canonical?.status === status
          ? toolOutput("moved")
          : toolError(
              "Task change unconfirmed. Check the room before trying again.",
            );
      }
      case "deco_chat_call_connection": {
        const connections = await options.connections();
        if (!current()) return toolError("App is no longer active");
        const connection = connections.find(
            (connection) => connection.id === args.connection_id,
          ),
          tool = connection?.tools.find((tool) => tool.name === args.tool);
        if (!connection || !tool)
          return toolError("no such connection/tool for this person");
        if (
          !(await ask(
            t("usar {tool} em {conn}", {
              tool: tool.name,
              conn: connection.title,
            }),
            JSON.stringify(args.arguments || {}),
          ))
        )
          return toolError("cancelled");
        const latest = await options.connections();
        if (
          !current() ||
          !latest.some(
            (item) =>
              item.id === connection.id &&
              item.tools.some((item) => item.name === tool.name),
          )
        )
          return toolError("connection/tool unavailable");
        const result = await options.call(
          connection.id,
          tool.name,
          args.arguments || {},
        );
        return current() ? result : toolError("App is no longer active");
      }
      default:
        return toolError(`unknown tool ${called}`);
    }
  };
}
