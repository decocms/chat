<script lang="ts">
  import type { CallPeer } from "../../../../shared/room";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { inCallText } from "../words";

  /** A call is on and I am not in it: who is there, and the way in (phones). */
  let {
    people,
    avatar,
    t,
    onjoin,
  }: {
    people: readonly CallPeer[];
    avatar: (email: string) => number | null | undefined;
    t: Translate;
    onjoin: () => void;
  } = $props();
</script>

<div
  data-call-bar
  class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 font-sans text-xs text-muted-foreground md:hidden"
>
  <span
    class="flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground"
    ><Icon icon="phone" size={12} /></span
  ><span class="shrink-0 font-medium text-foreground"
    >{inCallText(people.length, t)}</span
  ><span class="flex min-w-0 flex-1 -space-x-1.5"
    >{#each people.slice(0, 5) as peer (peer.email)}<Avatar
        subject={{
          kind: "person",
          email: peer.email,
          version: avatar(peer.email),
        }}
        size="xs"
        class="ring-2 ring-background"
      />{/each}</span
  ><Button size="sm" variant="success" class="rounded-full" onclick={onjoin}
    ><Icon icon="phone" size={14} />{t("Entrar na call")}</Button
  >
</div>
