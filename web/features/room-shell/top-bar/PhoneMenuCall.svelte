<script lang="ts">
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import PhoneMenuSection from "./PhoneMenuSection.svelte";
  import type { Translate } from "./types";

  const {
    label,
    onstart,
    onplain,
    current,
    t,
  }: {
    label: string;
    onstart: () => void;
    /** A call that is not recorded. */
    onplain: (() => void) | undefined;
    current: () => boolean;
    t: Translate;
  } = $props();
  const start = () => {
    if (current()) onstart();
  };
  const plain = () => {
    if (current()) onplain?.();
  };
</script>

<PhoneMenuSection id="call" label={t("Chamada")}
  ><DropdownMenuItem data-phone-more-item="call" onSelect={start}
    ><Icon icon="phone" />{label}</DropdownMenuItem
  >{#if onplain}<DropdownMenuItem
      data-phone-more-item="call-plain"
      onSelect={plain}
      ><Icon icon="video-recorder-off" />{t(
        "Call sem gravar",
      )}</DropdownMenuItem
    >{/if}</PhoneMenuSection
>
