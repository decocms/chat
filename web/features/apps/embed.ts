import { MOBILE_QUERY } from "../../lib/breakpoints";
import type { Room, Attachment } from "../../../shared/room";
import type { ChatEmbedControls } from "../../app/chatTypes";
import type { RequestRoomCommand } from "../../app/roomConnection";
import type { RoomAppBridge } from "./bridge";
import {
  appMembershipFailure,
  appSessionFailure,
  type AppsAuthority,
} from "./authority";
import {
  APP_FILE_TIMEOUT,
  createAppsApi,
  createAppMetrics,
  type AppsApi,
} from "./api";
import { createAppRequests } from "./requests";
import { appDocumentAction } from "./documentAction";
import { createRoomAppTools, roomTools } from "./tools";
export function mountChatApp(options: {
  frame: HTMLIFrameElement;
  file: Attachment;
  controls: ChatEmbedControls;
  authority: AppsAuthority | null;
  room(): Room | null;
  current(): boolean;
  request: RequestRoomCommand;
  name(email: string): string;
  t(text: string, vars?: Record<string, string | number>): string;
  locale: string;
  open(url: string): void;
  api?: AppsApi;
  metrics?: ReturnType<typeof createAppMetrics>;
}) {
  const candidate = options.room(),
    candidateAuthority = options.authority;
  if (!candidate || !candidateAuthority) return () => {};
  const initial: Room = candidate,
    authority: AppsAuthority = candidateAuthority;
  const roomId = initial.id,
    account = initial.me,
    frame = options.frame,
    requests = createAppRequests(),
    api = options.api ?? createAppsApi(roomId),
    metrics = options.metrics ?? createAppMetrics();
  let active = true,
    bridge: RoomAppBridge | null = null;
  const current = () => {
    const room = options.room();
    return (
      active &&
      authority.current() &&
      options.current() &&
      frame.isConnected &&
      room?.id === roomId &&
      room.me === account &&
      room.members.includes(account) &&
      [
        ...(room.files || []),
        ...room.messages.flatMap((message) => message.files || []),
      ].some(
        (file) =>
          file.embed === true &&
          file.id === options.file.id &&
          file.name === options.file.name &&
          file.type === options.file.type &&
          file.ts === options.file.ts &&
          file.size === options.file.size &&
          file.author === options.file.author,
      )
    );
  };
  const documentCurrent = () => current() && !!bridge?.active();
  const unlisten = authority.listen(() => {
    requests.dispose();
    bridge?.dispose();
    options.controls.deny?.();
    options.controls.cancel?.();
  });
  const membershipError = (error: unknown): never =>
    appMembershipFailure(authority, error);
  async function start() {
    const protocol = await requests.run(() => import("./bridge"));
    if (!current()) return;
    const tools = createRoomAppTools({
      room: options.room,
      current: documentCurrent,
      request: async (command) => {
        const result = await appDocumentAction(
          current,
          () => bridge,
          () => options.request(command),
        );
        return result.ok ? result.value : { ok: false, error: "disconnected" };
      },
      name: options.name,
      ask: options.controls.ask,
      connections: async () => {
        const result = await requests
          .run((signal) => api.list(signal))
          .catch(membershipError);
        return current() ? result.connections : [];
      },
      file: (fileId) =>
        requests
          .run((signal) => api.file(fileId, signal), APP_FILE_TIMEOUT)
          .catch(membershipError),
      call: async (cid, tool, args, studio) => {
        const result = await appDocumentAction(
          current,
          () => bridge,
          () =>
            requests
              .run((signal) => api.call(cid, tool, args, signal, studio))
              .catch(membershipError),
        );
        if (!result.ok || !documentCurrent())
          throw Error("App is no longer active");
        return protocol.remoteToolResult(result.value.result);
      },
      metric: (kind, roomOnly, days, filter) =>
        requests
          .run((signal) =>
            metrics(kind, roomId, roomOnly, signal, days, filter),
          )
          .catch((error) => appSessionFailure(authority, error)),
      t: options.t,
    });
    bridge = protocol.createRoomAppBridge({
      frame,
      current,
      revoked: () => {
        if (!current()) return;
        requests.dispose();
        options.controls.cancel?.();
        options.controls.revoked?.();
        options.controls.fail?.();
      },
      tools: roomTools,
      call: tools,
      message: (text) =>
        tools("deco_chat_post", { text, thread: options.controls.thread }),
      ask: options.controls.ask,
      resize: options.controls.resize,
      embed: true,
      open: options.open,
      t: options.t,
      context: () => {
        const room = options.room() || initial,
          rect = frame.getBoundingClientRect(),
          dark =
            document.documentElement.dataset.theme === "dark" ||
            (document.documentElement.dataset.theme !== "light" &&
              matchMedia("(prefers-color-scheme: dark)").matches);
        return {
          theme: dark ? "dark" : "light",
          displayMode: "inline",
          availableDisplayModes: ["inline"],
          containerDimensions: {
            maxHeight: 420,
            width: Math.round(rect.width),
          },
          locale: options.locale,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          platform: matchMedia(MOBILE_QUERY).matches ? "mobile" : "web",
          user: { email: account, name: options.name(account) },
          room: { id: roomId, title: room.book.title },
        };
      },
    });
    await bridge.ready;
    if (current()) {
      bridge.loadFile(
        `/api/books/${encodeURIComponent(roomId)}/files/${encodeURIComponent(options.file.id)}`,
      );
      options.controls.ready();
    }
  }
  void start().catch(() => {
    if (current()) options.controls.fail?.();
  });
  return () => {
    active = false;
    unlisten();
    requests.dispose();
    bridge?.dispose();
    options.controls.cancel?.();
  };
}
