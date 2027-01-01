<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { CallPeer } from "../../../shared/room";
  import { namesOf, peopleIn } from "./people";
  import type { CallSession } from "./session";
  import { inCallText } from "./words";
  /** The room's call in the sidebar, while a call is on and I am not in it: one row "Na call · n" with the faces
   * and the way in. In the call, the panel in the user center
   * (CallPanel) has the call. */
  let {
    call,
    peers = [],
    avatar,
    name,
    t,
  }: {
    call: CallSession;
    peers?: readonly CallPeer[];
    avatar(email: string): number | null | undefined;
    name(email: string): string;
    t(text: string, vars?: Record<string, string | number>): string;
  } = $props();
  const view = $derived(call.state);
  const people = $derived(peopleIn(peers));
  const join = () => void call.join();
</script>

{#if people.length && $view.phase === "idle"}<div
    data-call-row
    class="flex h-9 shrink-0 items-center gap-2 rounded-lg bg-sidebar-accent px-2 text-sidebar-foreground"
    title={namesOf(people, name)}
  >
    <span
      class="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground"
      ><Icon icon="phone" size={11} /></span
    >
    <span class="shrink-0 font-medium">{inCallText(people.length, t)}</span>
    <span class="flex min-w-0 flex-1 -space-x-1.5 overflow-hidden"
      >{#each people.slice(0, 4) as peer (peer.email)}<Avatar
          subject={{
            kind: "person",
            email: peer.email,
            version: avatar(peer.email),
          }}
          size="xs"
          class="size-5 ring-2 ring-sidebar-accent"
        />{/each}</span
    >
    <Button size="xs" variant="success" class="rounded-full" onclick={join}
      >{t("Entrar na call")}</Button
    >
  </div>{/if}
