<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import type { MessageVersion } from "../../../../shared/room";
  let { version, vb }: { version: MessageVersion; vb: ChatBridge } = $props();
  function title() {
    const who = vb.name(version.by.replace(/#agent$/, ""));
    return version.kind === "delete"
      ? vb.t("Apagada por {who}", { who })
      : vb.t("Antes da edição de {who}", { who });
  }
</script>

<li class="flex flex-col gap-1">
  <span class="text-xs text-muted-foreground"
    >{title()} · {vb.ago(version.ts)}</span
  >
  <p class="m-0 break-words whitespace-pre-wrap">
    {version.text || "—"}
  </p>
  {#if version.files.length}<p class="m-0 text-xs text-muted-foreground">
      {version.files.join(", ")}
    </p>{/if}
</li>
