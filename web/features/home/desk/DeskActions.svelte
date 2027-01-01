<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { homeIssue, homeText } from "../copy";
  import type { HomeBridge } from "../types";
  import ConnectAgent from "./ConnectAgent.svelte";
  /** The way in (your first room, connect your agent), and how the read of your account goes. */
  let { home, rooms }: { home: HomeBridge; rooms: number } = $props();
  const account = $derived(home.personal.state.current);
  const firstRoom = (event: Event & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) home.onnew(event.currentTarget);
  };
  const retry = () => void home.personal.refresh();
</script>

<div
  data-home-actions
  class="relative z-30 mt-7 flex w-full max-w-[640px] flex-col items-center gap-3"
>
  {#if !rooms}<!-- No rooms yet: one clear way in. -->
    <div
      data-home-first-room
      class="flex flex-col items-center gap-3 text-center"
    >
      <Button size="lg" class="rounded-full px-6" onclick={firstRoom}
        >{homeText(home.lang, "deskFirstRoom")}</Button
      >
      <p class="m-0 max-w-sm text-balance text-muted-foreground">
        {homeText(home.lang, "deskFirstRoomHelp")}
      </p>
    </div>{/if}
  {#if account.agents && !account.agents.agents.length}<ConnectAgent
      lang={home.lang}
    />{/if}
  {#if account.loading}<p
      role="status"
      class="m-0 text-xs text-muted-foreground"
    >
      {homeText(home.lang, "refreshing")}
    </p>{/if}
  {#if account.error}<p
      role="alert"
      class="m-0 text-xs break-words text-destructive-text"
    >
      {homeIssue(home.lang, account.error, "Não deu para atualizar.")}
      <button
        type="button"
        class="cursor-pointer p-0 text-foreground underline underline-offset-4"
        onclick={retry}>{homeText(home.lang, "retry")}</button
      >
    </p>{/if}
</div>
