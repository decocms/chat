<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import type { ComposerDrafts } from "../../composer/drafts";
  import type { WelcomeSession } from "../../welcome/session";
  import WelcomeChat from "../../welcome/WelcomeChat.svelte";
  import type { Shell } from "./shell.svelte";
  const props: {
    shell: Shell;
    session: WelcomeSession;
    drafts: ComposerDrafts;
    me: MeResult;
  } = $props();
  const shell = $derived(props.shell);
  const openRoom = (room: string) => shell.go(`/b/${room}`);
  /** A room was made or joined in it. */
  function readAccount() {
    const { personal } = shell.services;
    personal.invalidate();
    void personal.refresh();
  }
</script>

<WelcomeChat
  session={props.session}
  drafts={props.drafts}
  me={props.me}
  lang={shell.services.language}
  onopen={openRoom}
  phone={shell.phone}
  onreveal={shell.welcome.tell}
  onover={shell.welcome.end}
  oninbox={shell.welcome.toInbox}
  onrooms={readAccount}
/>
