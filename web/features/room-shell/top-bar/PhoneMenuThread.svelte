<script lang="ts">
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import PhoneMenuSection from "./PhoneMenuSection.svelte";
  import type { HeaderThread } from "./thread.svelte";
  import type { Translate } from "./types";

  /** The open thread, or the room in its main one. */
  const {
    main,
    renamable,
    killable,
    thread,
    t,
  }: {
    main: boolean;
    renamable: boolean;
    killable: boolean;
    thread: HeaderThread;
    t: Translate;
  } = $props();
</script>

<PhoneMenuSection id="thread" label={main ? t("Sala") : t("Thread")}
  ><DropdownMenuItem data-phone-more-item="link" onSelect={thread.copyLink}
    ><Icon icon="link-01" />{main
      ? t("Copiar link da sala")
      : t("Copiar link da thread")}</DropdownMenuItem
  >{#if renamable}<DropdownMenuItem
      data-phone-more-item="rename"
      onSelect={thread.openRename}
      ><Icon icon="pencil-01" />{t("Renomear thread")}</DropdownMenuItem
    >{/if}{#if !main && thread.debatable}<DropdownMenuItem
      data-phone-more-item="debate"
      onSelect={thread.debate}
      ><Icon icon="message-dots-square" />{t(
        "Liberar conversa",
      )}</DropdownMenuItem
    >{/if}{#if renamable && killable}<DropdownMenuItem
      data-phone-more-item="kill"
      variant="destructive"
      onSelect={thread.kill}
      ><Icon icon="trash-01" />{t("Deletar thread")}</DropdownMenuItem
    >{/if}</PhoneMenuSection
>
