import { untrack } from "svelte";
import { createAppsSession } from "../../apps/session";
import type { AppsProps } from "../../apps/types";
import { documentAppKey, type DocumentAppMarker } from "../appMarkers";

/** The app that a marker in a text opens: its own session, which lives while the marker is in that text. */
export function createEmbeddedApp(
  input: () => {
    props: AppsProps;
    marker: DocumentAppMarker;
    /** Whether the marker with this key is still in the text. */
    current: (key: string) => boolean;
  },
) {
  const { props: apps, marker } = untrack(input);
  const markerKey = documentAppKey(marker);
  let active = true;
  const inText = () => active && input().current(markerKey);
  const current = () => inText() && input().props.current();
  const { connection, tool, args } = marker;
  const target = { connection, tool, ...(args ? { args } : {}) };
  const owner = createAppsSession(apps.api, {
    current,
    navigate: apps.openLink,
    denied: () => input().props.owner.revoke(),
  });
  owner.sync(apps.room);
  owner.open(target);
  owner.loadFiles(apps.request);
  $effect(() => owner.sync(input().props.room));
  const stop = () => {
    active = false;
    owner.dispose();
  };
  $effect(() => stop);
  const frameProps: AppsProps = $derived({ ...input().props, owner, current });
  return {
    owner,
    target,
    inText,
    get frameProps() {
      return frameProps;
    },
    retry() {
      owner.load();
      owner.loadFiles(input().props.request, true);
    },
  };
}
