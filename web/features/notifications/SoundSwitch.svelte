<script lang="ts" module>
  const id = "settings-sound",
    hintId = `${id}-hint`;
</script>

<script lang="ts">
  import type { PwaService } from "../pwa/service";
  import { pwaText, type PwaText } from "../pwa/copy";
  import Switch from "../../lib/studio/Switch.svelte";
  /** The in-app chime, on by default. */
  let {
    owner,
    lang,
    row,
    hint,
  }: {
    owner: PwaService;
    lang: string;
    /** The settings card's row and hint classes. */
    row: string;
    hint: string;
  } = $props();
  const view = $derived(owner.state.current);
  const text = (key: PwaText) => pwaText(lang, key);
  const turn = (on: boolean) => owner.setSound(on);
</script>

<div class={row}>
  <div class="flex min-w-0 flex-1 basis-0 flex-col gap-0.5">
    <label for={id} class="cursor-pointer">{text("sound")}</label>
    <p id={hintId} class={hint}>{text("soundHint")}</p>
    {#if view.error === "storage"}<p role="alert" class={hint}>
        {text("storage")}
      </p>{/if}
  </div>
  <Switch
    {id}
    data-sound
    aria-describedby={hintId}
    bind:checked={() => view.sound, turn}
  />
</div>
