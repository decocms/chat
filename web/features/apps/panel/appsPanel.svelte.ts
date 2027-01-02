import { untrack } from "svelte";
import type { Readable } from "svelte/store";
import { formatAppArgs } from "../../../../shared/appArgs";
import type { Connection } from "../../../../shared/schemas";
import { connected } from "../../documents/panel/connected";
import { appFocusRequest } from "../../room-layout/focus";
import { appIdentity, roomApps, type AppTarget } from "../model";
import type { AppsSession } from "../session";
import type { AppsProps } from "../types";

type ValueOf<Store> = Store extends Readable<infer Value> ? Value : never;
type SessionView = ValueOf<AppsSession["state"]>;
type PinView = ValueOf<AppsSession["pin"]["state"]>;

/** How a pin names an app: `<tool>` of the room, or `<connection>/<tool>?<args>`. */
function pinRefOf({ connection, tool, args }: AppTarget) {
  if (connection === "room") return tool;
  const query = formatAppArgs(args);
  return `${connection}/${tool}${query ? "?" + query : ""}`;
}

/**
 * The room's apps: the list, and the one that is open. Each value of the session is a `$derived` of its own: the
 * session has a new state at each update of the room, and what did not change stops here.
 */
export function createAppsPanel(
  props: () => AppsProps,
  view: () => SessionView,
  pinView: () => PinView,
  /** The app that the chat's card wants in full screen (room-layout/focus.ts). */
  focusRequest: () => string | null,
) {
  const owner = untrack(() => props().owner);
  let removing = $state.raw<Connection | null>(null),
    /** The identity of the app in full screen: it ends with the app. */
    expandedFor = $state.raw<string | null>(null);
  const files = $derived(props().room.files),
    apps = $derived(roomApps({ files })),
    connections = $derived(view().connections),
    target = $derived(view().target),
    revision = $derived(view().frameRevision),
    loading = $derived(view().loading),
    error = $derived(view().error),
    pending = $derived(view().pending),
    unconfirmed = $derived(view().unconfirmed),
    form = $derived(view().form),
    more = $derived(view().more);
  const identity = $derived(
    target ? appIdentity(props().room, connections ?? [], target) : null,
  );
  const app = $derived(
    target?.connection === "room"
      ? apps.find((one) => one.tool === target.tool)
      : connections
          ?.find((one) => one.id === target?.connection)
          ?.apps.find((one) => one.tool === target?.tool),
  );
  const pinRef = $derived(target ? pinRefOf(target) : null);
  const pinned = $derived(
    !!props().room.pins?.some(
      (pin) => pin.kind === "app" && pin.ref === pinRef,
    ),
  );
  const total = $derived(apps.length + (connections?.length ?? 0));
  const current = () => props().current() && owner.current();
  const expand = (on: boolean) => {
    expandedFor = on ? identity : null;
  };
  // The chat's app card asked for this app full screen: open it once that app is the target.
  $effect(() => {
    const wanted = focusRequest(),
      opened = target;
    if (!wanted || !opened) return;
    appFocusRequest.set(null);
    if (`${opened.connection}/${opened.tool}` === wanted && current())
      untrack(() => expand(true));
  });
  return {
    owner,
    current,
    expand,
    /** A press that counts only in the room that is open, while its button is in the page. */
    press: (run: () => void) => (event: Event) => {
      if (current() && connected(event)) run();
    },
    get apps() {
      return apps;
    },
    get connections() {
      return connections;
    },
    /** How many apps and connections the list has. */
    get total() {
      return total;
    },
    get empty() {
      return !total && !loading && !error;
    },
    get loading() {
      return loading;
    },
    get error() {
      return error;
    },
    get pending() {
      return pending;
    },
    get unconfirmed() {
      return unconfirmed;
    },
    /** A change is on its way, or nobody knows if it was saved. */
    get busy() {
      return pending || unconfirmed;
    },
    get form() {
      return form;
    },
    get url() {
      return view().url;
    },
    get scope() {
      return view().scope;
    },
    /** All tools of this connection show, and not only its screens. */
    showsAll: (connection: string) => more.has(connection),
    get target() {
      return target;
    },
    get revision() {
      return revision;
    },
    get identity() {
      return identity;
    },
    get title() {
      return app?.title || target?.tool || "";
    },
    /** The HTML file of an open app of the room. Null: an app of a connection. */
    get file() {
      return app && "file" in app ? app.file : null;
    },
    get pinRef() {
      return pinRef;
    },
    get pinned() {
      return pinned;
    },
    get pinPhase() {
      return pinView().phase;
    },
    get expanded() {
      return !!identity && expandedFor === identity;
    },
    get asksConsent() {
      return view().requireOpeningConsent;
    },
    /** The connection that the person wants to remove: the dialog asks first. */
    get removing() {
      return removing;
    },
    askRemoval(connection: Connection) {
      removing = connection;
    },
    keep(connection: Connection) {
      if (removing === connection) removing = null;
    },
    /** Removes it, when it is still the person's own and the one that the dialog names. */
    remove(connection: Connection) {
      const mine = connections?.some(
        (one) =>
          one.id === connection.id &&
          one.mine &&
          one.owner === connection.owner,
      );
      if (!current() || removing !== connection || !mine) return;
      owner.remove(connection.id);
      removing = null;
    },
    /** Reads the connections and the room's files again. */
    reload() {
      owner.load();
      owner.loadFiles(props().request, true);
    },
  };
}
export type AppsPanelView = ReturnType<typeof createAppsPanel>;
