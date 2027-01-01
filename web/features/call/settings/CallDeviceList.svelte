<script lang="ts">
  import DropdownMenuRadioGroup from "../../../lib/studio/DropdownMenuRadioGroup.svelte";
  import DropdownMenuRadioItem from "../../../lib/studio/DropdownMenuRadioItem.svelte";
  import { SYSTEM_DEVICE, type AudioDevice } from "../devices";
  import type { Translate } from "../../../lib/translate";

  /** The microphones, or the outputs: the system's, then each one by its name. */
  let {
    devices,
    chosen,
    unnamed,
    onchoose,
    t,
    ...marks
  }: {
    devices: readonly AudioDevice[];
    chosen: string;
    /** The name of a device that the browser gives no name for. */
    unnamed: (index: number, t: Translate) => string;
    onchoose: (id: string) => Promise<void>;
    t: Translate;
    "data-call-mics"?: boolean;
    "data-call-speakers"?: boolean;
  } = $props();
  const choose = (id: string) => void onchoose(id);
</script>

<DropdownMenuRadioGroup {...marks} value={chosen} onValueChange={choose}>
  <DropdownMenuRadioItem value={SYSTEM_DEVICE} data-call-device={SYSTEM_DEVICE}
    >{t("Padrão do sistema")}</DropdownMenuRadioItem
  >
  {#each devices as device, index (device.id)}<DropdownMenuRadioItem
      value={device.id}
      data-call-device={device.id}
      ><span class="min-w-0 truncate">{device.label || unnamed(index, t)}</span
      ></DropdownMenuRadioItem
    >{/each}
</DropdownMenuRadioGroup>
