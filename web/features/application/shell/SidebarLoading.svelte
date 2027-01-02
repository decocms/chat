<script lang="ts">
  import { homeText } from "../../home/copy";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import ChatPinned from "../../smart-inbox/ChatPinned.svelte";
  import SmartSidebar from "../../smart-inbox/SmartSidebar.svelte";
  import ThreadInboxSkeleton from "../ThreadInboxSkeleton.svelte";
  import { LIST_BOX } from "./look";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell; closed: boolean } = $props();
  const shell = $derived(props.shell);
  /** Inert: nothing here can be used yet. */
  const nothing = () => {};
</script>

{#snippet pinned()}<ChatPinned
    me={null}
    facts={shell.services.personal.facts.current}
    selected={false}
    lang={shell.lang}
    now={shell.services.personal.state.current.now}
    onopen={nothing}
  />{/snippet}
{#snippet action()}<IconButton
    size="icon-xs"
    label={homeText(shell.lang, "newMessage")}><Icon icon="plus" /></IconButton
  >{/snippet}
{#snippet list()}<div class="-mx-2">
    <ThreadInboxSkeleton
      label={shell.lang === "en" ? "Loading…" : "Carregando…"}
    />
  </div>{/snippet}
<!-- A computer before your account answers: the list's skeleton where the list will be, the one loading state of the load
  (Gimenes, df22340d msg 4121). The rail and the page stay empty until then. The sidebar around it is the loaded one
  (SmartSidebar: the top bar, the pills and the pinned "chat"), inert, so the skeleton never shows an older sidebar than
  the one that lands (Pamela, deco.chat thread 88c30e5a). -->
<aside
  data-home-dms-loading
  class={[
    "hidden md:col-start-2 md:row-start-1 md:flex md:min-h-0 md:flex-col md:overflow-hidden",
    LIST_BOX,
    props.closed && "md:hidden!",
  ]}
>
  <div inert class="flex min-h-0 flex-1 flex-col">
    <SmartSidebar
      mode={shell.desk.mode}
      t={shell.services.t}
      onpick={nothing}
      {pinned}
      {action}
      chats={list}
      dms={list}
    />
  </div>
</aside>
