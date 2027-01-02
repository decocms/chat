<script lang="ts">
  import { recordSettingsUsage } from "../../account/api";
  import DmNav from "../../app-navigation/DmNav.svelte";
  import SettingsNav from "../../app-navigation/SettingsNav.svelte";
  import type { ComposerDrafts } from "../../composer/drafts";
  import DeskSidebar from "./DeskSidebar.svelte";
  import type { ListBox } from "./listBox.svelte";
  import { sidebarClass } from "./look";
  import type { Shell } from "./shell.svelte";
  import SidebarFoot from "./SidebarFoot.svelte";
  const props: {
    shell: Shell;
    listBox: ListBox;
    drafts: ComposerDrafts | undefined;
  } = $props();
  const shell = $derived(props.shell);
  function onsection(section: "agents" | "cloud") {
    if (shell.current() && shell.services.account.current())
      recordSettingsUsage({ section, kind: "navigate" });
  }
</script>

<!-- Desktop: one framed surface under the DM list and the page, the same as a room's (RoomLayoutFrame), so the list
  doesn't jump when you go from a DM back home. -->
<div
  aria-hidden="true"
  data-home-surface
  class="hidden md:col-start-2 md:col-end-4 md:row-start-1 md:my-2 md:mr-2 md:ml-px md:block md:rounded-surface md:bg-background md:shadow-edge"
></div>
<!-- Your DMs (or the settings' sections): beside the page on desktop (the sidebar of that surface); the DMs go under the
  home on a phone, where the settings need no list. A phone's list of conversations (data-home-layout="chats") already
  holds the DMs, so the list is not drawn under it. -->
<aside
  data-home-dms
  inert={shell.welcome.reveal !== "all" || shell.phoneWelcome}
  class={sidebarClass(shell, props.listBox)}
>
  {#if shell.place.settings}<SettingsNav
      lang={shell.services.language}
      {onsection}
      onhome={shell.goHome}
    />{:else if !shell.phone}<DeskSidebar
      {shell}
      listBox={props.listBox}
      drafts={props.drafts}
    />{:else}<DmNav
      controller={shell.services.navigation}
      lang={shell.services.language}
    />{/if}
  <SidebarFoot {shell} />
</aside>
