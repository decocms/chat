<script lang="ts">
  import Select from "../../../lib/studio/Select.svelte";
  import SelectContent from "../../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../../lib/studio/SelectValue.svelte";
  import type { CameraPreview } from "./cameraPreview.svelte";
  import type { AudioDevice } from "../devices";
  import type { Translate } from "../../../lib/translate";
  import { cameraText } from "../words";

  /** Which camera, when this machine has more than one. */
  let { preview, t }: { preview: CameraPreview; t: Translate } = $props();
  const name = (camera: AudioDevice, index: number) =>
    camera.label || cameraText(index, t);
  const items = () =>
    preview.cameras.map((camera, index) => ({
      value: camera.id,
      label: name(camera, index),
    }));
  const read = () => preview.camera;
  const write = (id: string) => void preview.choose(id);
</script>

<div class="flex flex-wrap items-center gap-2">
  <span class="text-xs text-muted-foreground">{t("Câmera")}</span>
  <Select items={items()} bind:value={read, write}>
    <SelectTrigger
      data-camera-choice
      aria-label={t("Câmera")}
      size="sm"
      class="min-w-0 flex-1"><SelectValue /></SelectTrigger
    >
    <SelectContent class="font-sans">
      {#each preview.cameras as one, index (one.id)}<SelectItem
          value={one.id}
          label={name(one, index)}>{name(one, index)}</SelectItem
        >{/each}
    </SelectContent>
  </Select>
</div>
