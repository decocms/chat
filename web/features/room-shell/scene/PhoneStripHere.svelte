<script lang="ts">
  import { untrack } from "svelte";
  import { recordSettingsUsage } from "../../account/api";
  import {
    pinnedApps,
    threadStrip,
    type StripItem,
  } from "../../phone-bar/strip/items";
  import PhoneStrip from "../../phone-bar/strip/PhoneStrip.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** At the top of this room on a phone with the phone's bar: the files and apps of its thread, or the apps that the room
   *  pinned. Over an open pane too, so one tap goes from one app to the next. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const kind = $derived(scene.kind);
  const t = $derived(scene.services.t);
  const activeApp = untrack(() => view.sidebar.activePinApp);
  /** The room's own conversation and its threads list, also over a thread: the room's pins. */
  const pins = () =>
    !kind.conversation &&
    (view.header.thread === "main" || scene.read.layout.sheet === "side");
  const items = $derived(
    pins()
      ? pinnedApps(view.header.room)
      : threadStrip(view.header.room, view.header.thread),
  );
  const open = (item: StripItem, trigger: HTMLElement) => {
    if (!scene.room.current()) return;
    recordSettingsUsage({ section: "phone_bar", kind: "strip" });
    if (item.kind === "file")
      return view.threadFiles.onopen(item.file, trigger);
    const { connection, tool, args } = item.app;
    if (item.pinned)
      view.sidebar.onopenpinapp({
        connectionId: connection,
        tool,
        ...(args && { args }),
      });
    else view.chat?.actions.openApp?.(item.app);
  };
</script>

<PhoneStrip
  label={t(pins() ? "Apps fixados na sala" : "Arquivos e apps desta conversa")}
  {items}
  openApp={activeApp?.current ?? null}
  onopen={open}
/>
