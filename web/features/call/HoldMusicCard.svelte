<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { HoldMusic } from "./holdMusic";
  import HoldMusicBars from "./music/HoldMusicBars.svelte";
  import HoldMusicDisc from "./music/HoldMusicDisc.svelte";
  import HoldMusicTitle from "./music/HoldMusicTitle.svelte";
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
  const player = $derived(music.state);
  const view = $derived($player);
  const blocked = $derived(!!view.song && !view.playing && !view.waiting);
  /** The song to show: none while one is on its way. */
  const song = () => (view.waiting ? null : view.song);
  const control =
    "size-8 shrink-0 rounded-full text-call-muted-foreground hover:bg-call-button hover:text-call-foreground [&_svg]:size-4";
  const toggle = () => music.toggle();
  const play = () => music.play();
  const skip = () => music.skip();
</script>

{#if view.off}<div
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
      onclick={toggle}>{t("Ligar a música")}</Button
    >
  </div>{:else if view.song || view.waiting}<div
    data-hold-music={view.playing ? "playing" : blocked ? "blocked" : "waiting"}
    class="mx-auto flex max-w-full shrink-0 animate-[card-land_0.4s_ease-out] items-center gap-3 rounded-full bg-call-chip py-1.5 pr-1.5 pl-1.5 text-call-foreground motion-reduce:animate-none"
  >
    <HoldMusicDisc song={song()} playing={view.playing} {compact} />
    <HoldMusicTitle song={song()} {compact} {t} />
    {#if view.playing}<HoldMusicBars />{/if}
    {#if blocked}<IconButton
        data-hold-music-play
        label={t("Tocar")}
        class={control}
        onclick={play}><Icon icon="play" /></IconButton
      >{:else if view.playing}<IconButton
        data-hold-music-skip
        label={t("Próxima música")}
        class={control}
        onclick={skip}><Icon icon="skip-forward" /></IconButton
      >{/if}
    <IconButton
      data-hold-music-off
      label={t("Desligar a música")}
      class={control}
      onclick={toggle}><Icon icon="volume-x" /></IconButton
    >
  </div>{/if}
