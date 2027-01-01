<script lang="ts">
  import Alert from "../../../lib/studio/Alert.svelte";
  import AlertDescription from "../../../lib/studio/AlertDescription.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";

  /** The URL is the credential, so it is always shown (the server keeps it sealed), with the warning. */
  let {
    id,
    url,
    main,
    copied,
    oncopy,
    t,
  }: {
    id: string;
    url: string;
    /** Of the room's main conversation. */
    main: boolean;
    copied: boolean;
    oncopy: () => void;
    t: Translate;
  } = $props();
</script>

<div class="grid gap-2">
  <div class="flex items-center gap-2">
    <code
      data-hook-url
      class="min-w-0 flex-1 rounded-control border border-border bg-muted/50 px-3 py-2 font-mono text-xs break-all select-all"
      >{url}</code
    >
    <IconButton
      label={copied ? t("Copiado") : t("Copiar URL")}
      data-hook-copy={id}
      onclick={oncopy}
      ><Icon icon={copied ? "check" : "copy-01"} size={16} /></IconButton
    >
  </div>
  <Alert variant="warning" data-hooks-warning>
    <Icon icon="alert-triangle" />
    <AlertDescription
      >{main
        ? t(
            "Qualquer pessoa com esta URL pode postar na conversa principal da sala. Trate como senha; se vazar, gire o token.",
          )
        : t(
            "Qualquer pessoa com esta URL pode postar nesta thread. Trate como senha; se vazar, gire o token.",
          )}</AlertDescription
    >
  </Alert>
</div>
