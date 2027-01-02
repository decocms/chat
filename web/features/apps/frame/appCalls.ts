import type { Room } from "../../../../shared/room";
import { isRateLimited } from "../../snackbar/model";
import { snackbar } from "../../snackbar/store";
import { APP_FILE_TIMEOUT, AppsFailure } from "../api";
import type { RoomAppBridge } from "../bridge";
import { appDocumentAction } from "../documentAction";
import type { createAppRequests } from "../requests";
import { createRoomAppTools } from "../tools";
import type { AppBridgeModule, AppsProps } from "../types";

/** What an open app may ask for: its own server, and the room's tools. All of it ends with the app's document. */
export function createAppCalls(app: {
  props: () => AppsProps;
  requests: ReturnType<typeof createAppRequests>;
  /** The frame is in the page and shows the app that it was made for. */
  current: () => boolean;
  /** The same, and its document is the one that the bridge loaded. */
  documentCurrent: () => boolean;
  bridge: () => RoomAppBridge | null;
  protocol: () => AppBridgeModule | null;
  ask: (what: string, detail: string) => Promise<boolean>;
  room: () => Room | null;
  /** The app's server wants the person to sign in there. */
  signedOut: () => void;
}) {
  const { props, requests, current, documentCurrent, bridge } = app;
  async function callServer(
    cid: string,
    name: string,
    args: unknown,
    studio: boolean,
    documentRequest = true,
  ) {
    if (!current()) throw Error("App is no longer active");
    const operation = () =>
      requests
        .run((signal) => props().api.call(cid, name, args, signal, studio))
        .catch((error: unknown) => {
          if (error instanceof AppsFailure && error.accessDenied)
            props().owner.revoke();
          if (current() && error instanceof AppsFailure && error.signIn) {
            app.signedOut();
            props().owner.load();
          }
          // Too many calls (HTTP 429): the room's snackbar says so, not the app's "429 Too Many Requests".
          if (current() && isRateLimited(error)) snackbar.show("rate");
          throw error;
        });
    const result = documentRequest
      ? await appDocumentAction(current, bridge, operation)
      : { ok: true as const, value: await operation() };
    if (!result.ok || !current() || (documentRequest && !documentCurrent()))
      throw Error("App is no longer active");
    const protocol = app.protocol();
    if (!protocol) throw Error("App bridge unavailable");
    return protocol.remoteToolResult(result.value.result);
  }
  const membershipError = (error: unknown): never => {
    if (error instanceof AppsFailure && error.accessDenied)
      props().owner.revoke();
    throw error;
  };
  const roomTools = createRoomAppTools({
    room: () => (documentCurrent() ? app.room() : null),
    current: documentCurrent,
    request: async (command) => {
      const result = await appDocumentAction(current, bridge, () =>
        props().request(command),
      );
      return result.ok ? result.value : { ok: false, error: "disconnected" };
    },
    name: (email) => props().name(email),
    ask: app.ask,
    connections: async () => {
      const result = await requests
        .run((signal) => props().api.list(signal))
        .catch(membershipError);
      return current() ? result.connections : [];
    },
    file: (fileId) =>
      requests
        .run((signal) => props().api.file(fileId, signal), APP_FILE_TIMEOUT)
        .catch(membershipError),
    call: callServer,
    metric: (kind, roomOnly, days, filter) =>
      props()
        .metric(kind, roomOnly, days, filter)
        .catch((error: unknown) => {
          if (error instanceof AppsFailure && error.sessionDenied)
            props().owner.revoke();
          throw error;
        }),
    t: (text, vars) => props().t(text, vars),
  });
  /** What the app tells its server about what the person sees. */
  async function tellContext(cid: string, tool: string, text: string) {
    await appDocumentAction(current, bridge, () =>
      requests
        .run((signal) => props().api.context(cid, tool, text, signal))
        .catch(membershipError),
    );
  }
  return { callServer, roomTools, tellContext };
}
