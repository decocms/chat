<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { DocumentSession, OrphanedDocumentDraft } from "../session";
  import { whenConnected } from "./connected";
  import type { Retained } from "./retained.svelte";
  /** Text written in the doc of a thread that no longer exists. */
  let {
    owner,
    draft,
    retained,
    en,
  }: {
    owner: DocumentSession;
    draft: OrphanedDocumentDraft;
    retained: Retained;
    en: boolean;
  } = $props();
  const copy = whenConnected(() => void retained.copyOrphan(draft));
  const discard = whenConnected(() => owner.discardOrphan(draft));
</script>

<details>
  <summary class="cursor-pointer text-sm">{draft.epicId}</summary>
  <pre
    class="max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs">{draft.text}</pre>
  <div class="flex gap-2">
    <Button variant="outline" size="sm" onclick={copy}
      >{en ? "Copy retained text" : "Copiar texto guardado"}</Button
    ><Button variant="outline" size="sm" onclick={discard}
      >{en ? "Discard" : "Descartar"}</Button
    >
  </div>
</details>
