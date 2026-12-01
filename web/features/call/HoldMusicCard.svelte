<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { songCover, songLink, type HoldMusic } from "./holdMusic";
  /** The hold music in the call's stage while I am alone (holdMusic.ts): deco.records' spinning disc with the song's
   * cover as its label, the song, level bars, and next / off. Before the first song: "Só você na call". */
  let {
    music,
    compact = false,
    t,
  }: {
    music: HoldMusic;
    /** The phone's short stage: one line, no artist. */
    compact?: boolean;
    t(text: string, vars?: Record<string, string | number>): string;
  } = $props();
  const view = $derived(music.state);
  const song = $derived($view.song);
  const blocked = $derived(!!song && !$view.playing && !$view.waiting);
  const control =
    "size-8 shrink-0 rounded-full text-call-muted-foreground hover:bg-call-button hover:text-call-foreground [&_svg]:size-4";
  const bars = [
    "[animation-delay:-0.1s]",
    "[animation-delay:-0.5s]",
    "[animation-delay:-0.3s]",
    "[animation-delay:-0.7s]",
  ];
</script>

{#if $view.off}<div
    data-hold-music="off"
    class="mx-auto flex max-w-full shrink-0 items-center gap-2 rounded-full bg-call-chip py-1 pr-1 pl-3 text-xs text-call-muted-foreground"
  >
    <Icon icon="music-note-01" size={14} /><span class="truncate"
      >{t("Música de espera desligada")}</span
    ><Button
      size="sm"
      variant="ghost"
      data-hold-music-on
      class="h-7 rounded-full px-2.5 text-call-foreground hover:bg-call-button hover:text-call-foreground"
      onclick={() => music.toggle()}>{t("Ligar a música")}</Button
    >
  </div>{:else if song || $view.waiting}<div
    data-hold-music={$view.playing
      ? "playing"
      : blocked
        ? "blocked"
        : "waiting"}
    class="mx-auto flex max-w-full shrink-0 animate-[card-land_0.4s_ease-out] items-center gap-3 rounded-full bg-call-chip py-1.5 pr-1.5 pl-1.5 text-call-foreground motion-reduce:animate-none"
  >
    <span
      aria-hidden="true"
      class={[
        "relative grid shrink-0 place-items-center rounded-full bg-(image:--vb-vinyl) shadow-lg ring-1 ring-call-foreground/15",
        compact ? "size-10" : "size-12",
        "animate-[spin_4s_linear_infinite] motion-reduce:animate-none",
        !$view.playing && "[animation-play-state:paused]",
      ]}
    >
      {#if song && !$view.waiting}<img
          src={songCover(song)}
          alt=""
          class="size-[46%] rounded-full object-cover"
        />{:else}<span
          class="grid size-[46%] place-items-center rounded-full bg-call-button text-call-muted-foreground"
          ><Icon icon="music-note-01" size={10} /></span
        >{/if}
      <span class="absolute size-1 rounded-full bg-call-chip"></span>
    </span>
    <span class="grid min-w-0 flex-1 gap-0.5 leading-tight">
      {#if song && !$view.waiting}<a
          data-hold-music-title
          href={songLink(song)}
          target="_blank"
          rel="noopener"
          title={t("Ouvir no deco.records")}
          class="truncate text-sm font-medium text-call-foreground no-underline hover:underline"
          >{song.title}</a
        >{#if !compact}<span class="truncate text-xs text-call-muted-foreground"
            >deco.records · {song.artist}</span
          >{/if}{:else}<span class="truncate text-sm font-medium"
          >{t("Só você na call")}</span
        >{#if !compact}<span class="truncate text-xs text-call-muted-foreground"
            >{t("Já já toca uma do deco.records")}</span
          >{/if}{/if}
    </span>
    {#if $view.playing}<span
        aria-hidden="true"
        data-hold-music-bars
        class="flex h-4 shrink-0 items-end gap-[3px] px-1"
      >
        {#each bars as delay (delay)}<span
            class={[
              "h-full w-[3px] origin-bottom rounded-full bg-call-foreground",
              "animate-[vb-eq_0.9s_ease-in-out_infinite] motion-reduce:animate-none motion-reduce:scale-y-50",
              delay,
            ]}
          ></span>{/each}
      </span>{/if}
    {#if blocked}<IconButton
        data-hold-music-play
        label={t("Tocar")}
        class={control}
        onclick={() => music.play()}><Icon icon="play" /></IconButton
      >{:else if $view.playing}<IconButton
        data-hold-music-skip
        label={t("Próxima música")}
        class={control}
        onclick={() => music.skip()}><Icon icon="skip-forward" /></IconButton
      >{/if}
    <IconButton
      data-hold-music-off
      label={t("Desligar a música")}
      class={control}
      onclick={() => music.toggle()}><Icon icon="volume-x" /></IconButton
    >
  </div>{/if}
