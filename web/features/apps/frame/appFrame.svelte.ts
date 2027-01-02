import { untrack } from "svelte";
import type { Readable } from "svelte/store";
import { appInput } from "../../../../shared/appArgs";
import type { Attachment } from "../../../../shared/room";
import { connected } from "../../documents/panel/connected";
import { failureText } from "../../snackbar/model";
import { AppsFailure } from "../api";
import type { RoomAppBridge } from "../bridge";
import {
  createAppConsent,
  questionBeforeOpening,
  type AppQuestion,
} from "../consent";
import { appIdentity, roomApps, signinUrl, type AppTarget } from "../model";
import { createAppRequests } from "../requests";
import { sandboxBase, sandboxOrigin } from "../sandboxProxy";
import type { AppsSession } from "../session";
import { roomRead, roomTools, toolError, toolOutput } from "../tools";
import type { AppBridgeModule, AppsProps } from "../types";
import { uploadMessage } from "../uploadMessage";
import { createAppCalls } from "./appCalls";
import { hostContext } from "./hostContext";

type SessionView =
  AppsSession["state"] extends Readable<infer Value> ? Value : never;

/**
 * One opened app, from the question before it to the end of its document. It belongs to the target, the identity and
 * the revision that were open when its frame was made: a later answer, for another app, finds `current()` false.
 */
export function createAppFrame(
  props: () => AppsProps,
  view: () => SessionView,
  how: {
    /** In a document, and not in the side panel. */
    inline: boolean;
    requireOpeningConsent: boolean;
  },
) {
  const requests = createAppRequests();
  let frame = $state.raw<HTMLIFrameElement | null>(null),
    error = $state.raw(""),
    loading = $state.raw(true),
    declined = $state.raw(false),
    signedOut = $state.raw(false);
  let bridge: RoomAppBridge | null = null,
    protocol: AppBridgeModule | null = null,
    active = true;
  const opened = untrack(view),
    selected = opened.target,
    connection = opened.connections?.find(
      (item) => item.id === selected?.connection,
    ),
    identity =
      selected &&
      untrack(() =>
        appIdentity(props().room, opened.connections || [], selected),
      ),
    // As the question had it, so that no call carries a session that the person was not asked about.
    studio = !!connection?.studio_session,
    isRoom = selected?.connection === "room";
  const room = () => view().room;
  /** The session still shows this app, and not another one or the same one again. */
  const isOpen = ({ target, frameRevision, room, connections }: SessionView) =>
    frameRevision === opened.frameRevision &&
    !!selected &&
    target?.connection === selected.connection &&
    target?.tool === selected.tool &&
    !!room &&
    appIdentity(room, connections || [], selected) === identity;
  const current = () =>
    active &&
    props().current() &&
    props().owner.current() &&
    !!frame?.isConnected &&
    isOpen(view());
  const documentCurrent = () => current() && !!bridge?.active();
  // A document marker is another person's content, not this reader's Open action.
  // This opening question deliberately precedes any private document capability.
  const openingConsent = createAppConsent(current),
    consent = createAppConsent(documentCurrent);
  const calls = createAppCalls({
    props,
    requests,
    current,
    documentCurrent,
    room,
    bridge: () => bridge,
    protocol: () => protocol,
    ask: consent.ask,
    signedOut: () => {
      signedOut = true;
    },
  });
  /** Signed out of the app's server: one calm empty state with the way in, instead of the server's error, "Tentar de
   *  novo" and a bare link. */
  function whereToSignIn(target: AppTarget) {
    const server = untrack(view).connections?.find(
      (item) => item.id === target.connection,
    );
    return {
      url: signinUrl(props().room.id, target.connection),
      conn: server?.title || target.connection,
      // Whose account it is (e.g. studio.decocms.com): people read "entre" as deco.chat's own login otherwise.
      host: server?.host || target.connection,
    };
  }
  const signIn = $derived(
    signedOut && selected && !isRoom ? whereToSignIn(selected) : null,
  );
  /** The HTML of an app of a connection, and the tool that opens it. */
  const readUi = ({ connection: cid, tool }: AppTarget) =>
    requests.run((signal) => props().api.ui(cid, tool, signal, studio));
  /** The first answer that the app gets: the room, or its own tool's. */
  const firstResult = (target: AppTarget, input: unknown) =>
    isRoom
      ? Promise.resolve(
          toolOutput(roomRead(room() || props().room, {}, props().name)),
        )
      : calls
          .callServer(target.connection, target.tool, input, studio, false)
          .catch((failure) =>
            toolError(
              failure instanceof Error ? failure.message : "Tool failed",
            ),
          );
  function connect(
    target: AppTarget,
    element: HTMLIFrameElement,
    loaded: AppBridgeModule,
    title: string | undefined,
    ui: Awaited<ReturnType<typeof readUi>> | null,
  ) {
    const { connection: cid, tool: name } = target;
    const tool = loaded.appToolInfo(ui?.tool, {
      name,
      title: title || name,
      inputSchema: { type: "object" },
    });
    // Default args: only the keys the tool's inputSchema declares (all when it declares none).
    const input = appInput(target.args, tool.inputSchema);
    return loaded.createRoomAppBridge({
      frame: element,
      current,
      sandboxOrigin: ui
        ? sandboxOrigin(cid, name, ui.domain, sandboxBase())
        : undefined,
      revoked: () => {
        if (!current()) return;
        requests.dispose();
        openingConsent.cancel();
        consent.cancel();
        loading = false;
        error = props().t("O app foi fechado.");
      },
      context: () => ({
        ...hostContext(props(), frame, how.inline),
        toolInfo: { tool },
      }),
      tools: isRoom ? roomTools : [],
      call: isRoom
        ? calls.roomTools
        : (tool, args) => calls.callServer(cid, tool, args, studio),
      message: (text) =>
        calls.roomTools("deco_chat_post", { text, thread: props().thread }),
      compose: props().compose
        ? (draft) => {
            if (current()) props().compose?.(draft);
          }
        : undefined,
      ask: consent.ask,
      open: (url) => {
        if (current()) props().openLink(url);
      },
      first: firstResult(target, input),
      input,
      contextText: isRoom
        ? undefined
        : (text) => calls.tellContext(cid, name, text),
      t: (text, vars) => props().t(text, vars),
    });
  }
  /** An agent's upload: its message first, so the app's first read of the room has it (uploadMessage). */
  const messageOf = (file: Attachment) =>
    uploadMessage(props().owner.state, file, (msg) =>
      props().request({ t: "older", thread: msg.thread, before: msg.id + 1 }),
    );
  async function open(target: AppTarget, element: HTMLIFrameElement) {
    const before = questionBeforeOpening(props().t, target, connection, {
      always: how.inline || how.requireOpeningConsent,
      chosen: opened.chosen,
    });
    if (before) {
      const allowed = await openingConsent.ask(before.what, before.detail);
      if (!current()) return;
      if (!allowed) {
        declined = true;
        loading = false;
        return;
      }
    }
    const loaded = await requests.run(
      props().loadBridge ?? (() => import("../bridge")),
    );
    if (!current()) return;
    protocol = loaded;
    const app = isRoom
      ? roomApps(props().room).find((one) => one.tool === target.tool)
      : null;
    if (app) {
      await messageOf(app.file);
      if (!current()) return;
    }
    const ui = isRoom ? null : await readUi(target);
    if (!current()) return;
    bridge = connect(target, element, loaded, app?.title, ui);
    await bridge.ready;
    if (!current()) return;
    if (app)
      bridge.loadFile(
        `/api/books/${encodeURIComponent(props().room.id)}/files/${encodeURIComponent(app.file.id)}`,
      );
    else if (ui) bridge.loadHtml(ui.html, ui.csp);
    loading = false;
  }
  function failed(failure: unknown) {
    if (failure instanceof AppsFailure && failure.accessDenied)
      props().owner.revoke();
    if (!current()) return;
    if (failure instanceof AppsFailure && failure.signIn) signedOut = true;
    loading = false;
    // Never the server's text (the warnings standard).
    error = props().t(failureText(failure, "Não deu para abrir o app."));
  }
  /** The frame is in the page: opens the app in it, until the frame goes. */
  function start() {
    if (frame && selected && identity) void open(selected, frame).catch(failed);
    const observer = new ResizeObserver(() => bridge?.update());
    if (frame) observer.observe(frame);
    return () => {
      observer.disconnect();
      active = false;
      requests.dispose();
      bridge?.dispose();
      openingConsent.dispose();
      consent.dispose();
    };
  }
  $effect(() => untrack(start));
  $effect(() => {
    props().room;
    props().lang;
    // It reads the session (`current`): only the room and the language run this again.
    untrack(() => bridge?.update());
  });
  return {
    openingQuestion: openingConsent.question,
    question: consent.question,
    title: selected?.tool || "App",
    /** Connection apps load through the sandbox proxy on *.apps.decocms.com; room apps (files) keep the opaque
     *  document host. */
    proxied: !!selected && !isRoom,
    get frame() {
      return frame;
    },
    set frame(element) {
      frame = element;
    },
    get loading() {
      return loading;
    },
    get error() {
      return error;
    },
    get declined() {
      return declined;
    },
    get signIn() {
      return signIn;
    },
    /** The app is still the open one, and the button of this press is in the page. */
    pressed: (event: Event) => current() && !!connected(event),
    choose(intent: AppQuestion, answer: boolean) {
      if (!openingConsent.choose(intent, answer))
        consent.choose(intent, answer);
    },
  };
}
export type AppFrameView = ReturnType<typeof createAppFrame>;
