<script lang="ts">
  import ContextMenuContent from "../../../lib/studio/ContextMenuContent.svelte";
  import ContextMenuItem from "../../../lib/studio/ContextMenuItem.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Slider from "../../../lib/studio/Slider.svelte";
  import type { Translate } from "../../../lib/translate";
  import { callVolumes, MAX_VOLUME, type CallSession } from "../session";
  import { volumeText } from "../words";

  /** What I do with another person's voice, for me only: silence it, or how loud it is. */
  let {
    email,
    name,
    silenced,
    call,
    t,
  }: {
    email: string;
    name: string;
    silenced: boolean;
    call: CallSession;
    t: Translate;
  } = $props();
  const volume = $derived(Math.round((callVolumes.current[email] ?? 1) * 100));
  const silence = () => call.toggleSilence(email);
  const setVolume = ([next]: number[]) =>
    call.setVolume(email, (next ?? 100) / 100);
</script>

<ContextMenuContent
  data-call-tile-menu
  class="dark w-52 border-call-button bg-call-stage font-sans text-call-foreground"
>
  <ContextMenuItem
    data-call-silence
    class="text-call-foreground focus:bg-call-button focus:text-call-foreground [&_svg:not([class*='text-'])]:text-call-muted-foreground"
    onSelect={silence}
    ><Icon icon={silenced ? "volume-max" : "volume-x"} />{silenced
      ? t("Ouvir de novo")
      : t("Silenciar pra mim")}</ContextMenuItem
  >
  <!-- How loud I hear this person, up to 200% (a quiet microphone), as on Discord. -->
  <div data-call-volume class="flex flex-col gap-2 px-2 pt-1 pb-2">
    <div class="flex items-center justify-between text-xs">
      <span class="text-call-muted-foreground">{t("Volume pra mim")}</span><span
        class="tabular-nums">{volume}%</span
      >
    </div>
    <Slider
      value={[volume]}
      min={0}
      max={MAX_VOLUME * 100}
      step={5}
      thumbLabel={volumeText(name, t)}
      thumbValueText={`${volume}%`}
      onValueChange={setVolume}
    />
  </div>
</ContextMenuContent>
