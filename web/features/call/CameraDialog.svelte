<script lang="ts" module>
  import { writable } from "svelte/store";
  import type { Blur } from "./blur";
  const MIRROR_KEY = "vb-call-mirror";
  /** My own picture shown as in a mirror, for me only (the others get it as the camera takes it). Kept on this
   *  device; off unless the person turned it on. */
  export const mirrored = writable(
    (() => {
      try {
        return localStorage.getItem(MIRROR_KEY) === "1";
      } catch {
        return false;
      }
    })(),
  );
  export function setMirrored(on: boolean) {
    mirrored.set(on);
    try {
      localStorage.setItem(MIRROR_KEY, on ? "1" : "0");
    } catch {
      // Private mode: it lasts until the page closes.
    }
  }
</script>

<script lang="ts">
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Select from "../../lib/studio/Select.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import { createCameraPreview } from "./camera/cameraPreview.svelte";
  /** Before the camera goes to the call: the person sees the picture that the others will get, chooses how much
   * of the background is out of focus, and confirms. */
  let {
    open = $bindable(false),
    onconfirm,
    onproblem,
    t,
  }: {
    open?: boolean;
    /** The stream to send, and what stops it (the camera, and the blur when it is on). */
    onconfirm(stream: MediaStream, stop: () => void): void;
    /** A camera or blur problem, shown by the call as a toast. */
    onproblem(text: string): void;
    t(text: string, vars?: Record<string, string | number>): string;
  } = $props();
  const preview = createCameraPreview({
    get open() {
      return open;
    },
    set open(value) {
      open = value;
    },
    // The host's callbacks and texts, read when they are needed.
    confirm: (stream, stop) => onconfirm(stream, stop),
    problem: (text) => onproblem(text),
    t: (text, vars) => t(text, vars),
  });
  const shown = $derived(preview.shown);
  const levels: [Blur, string][] = $derived([
    ["none", t("Sem desfoque")],
    ["light", t("Leve")],
    ["strong", t("Forte")],
  ]);
  function stream(node: HTMLVideoElement, value: MediaStream | null) {
    node.srcObject = value;
    return {
      update(next: MediaStream | null) {
        node.srcObject = next;
      },
    };
  }
</script>

<TitledDialog
  bind:open
  title={t("Ligar a câmera")}
  description={t("É assim que as outras pessoas vão ver você.")}
  closeLabel={t("Fechar")}
>
  <div data-camera-dialog class="space-y-4 font-sans text-sm text-foreground">
    <!-- Muted: a camera's picture has no sound. -->
    <video
      use:stream={shown}
      autoplay
      playsinline
      muted
      aria-label={t("Prévia da sua câmera")}
      class="aspect-video w-full rounded-lg bg-muted object-contain"
    ></video>
    {#if preview.cameras.length > 1}<div
        class="flex flex-wrap items-center gap-2"
      >
        <span class="text-xs text-muted-foreground">{t("Câmera")}</span>
        <Select
          items={preview.cameras.map((one, index) => ({
            value: one.id,
            label: one.label || t("Câmera {n}", { n: index + 1 }),
          }))}
          bind:value={() => preview.camera, (id) => void preview.choose(id)}
        >
          <SelectTrigger
            data-camera-choice
            aria-label={t("Câmera")}
            size="sm"
            class="min-w-0 flex-1"><SelectValue /></SelectTrigger
          >
          <SelectContent class="font-sans">
            {#each preview.cameras as one, index (one.id)}<SelectItem
                value={one.id}
                label={one.label || t("Câmera {n}", { n: index + 1 })}
                >{one.label || t("Câmera {n}", { n: index + 1 })}</SelectItem
              >{/each}
          </SelectContent>
        </Select>
      </div>{/if}
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-xs text-muted-foreground">{t("Fundo")}</span>
      <div role="group" aria-label={t("Fundo")} class="flex gap-1">
        {#each levels as [value, label] (value)}<Button
            size="sm"
            variant="outline"
            aria-pressed={preview.level === value}
            disabled={!preview.on || preview.loading}
            class="disabled:cursor-not-allowed"
            onclick={() => preview.pick(value)}>{label}</Button
          >{/each}
      </div>
    </div>
    <!-- The preview above is what the others get: the mirror is only for my own picture in the call. -->
    <label class="flex items-center gap-2">
      <Switch
        data-camera-mirror
        checked={$mirrored}
        onCheckedChange={setMirrored}
      />
      <span>{t("Espelhar minha imagem na call (só para mim)")}</span>
    </label>
    <div class="flex justify-end gap-2">
      <Button variant="outline" onclick={() => (open = false)}
        >{t("Cancelar")}</Button
      >
      <Button
        disabled={!shown || preview.loading}
        class="disabled:cursor-not-allowed"
        onclick={preview.confirm}>{t("Ligar a câmera")}</Button
      >
    </div>
  </div>
</TitledDialog>
