<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import DocumentPreview from "../DocumentPreview.svelte";
  import type { DocumentSession } from "../session";
  import type { DocumentProps } from "../types";
  import { docVersionList, docVersionOpen } from "../versions";
  import {
    openVersion,
    versionNumber,
    versionsOf,
    versionTime,
    writers,
  } from "./words";
  /** An old version of the doc, read-only in its place (Gui #2666), with Restaurar (writes it back as the live doc, itself
   *  a new version) and "Ver na conversa" (the chat at that moment: the newest message of the doc's thread up to the
   *  version's msg_id). It also asks for the doc's list of versions. */
  let {
    owner,
    props,
    epic,
  }: {
    owner: DocumentSession;
    props: DocumentProps;
    epic: string | null;
  } = $props();
  const en = $derived(props.lang === "en");
  const list = $derived(versionsOf(docVersionList.current, epic ?? ""));
  const open = $derived(openVersion(docVersionOpen.current, epic ?? ""));
  const words = (pt: string, english: string) => (en ? english : pt);
  const back = () => docVersionOpen.set(null);
  const askList = () => {
    back();
    props.send({ t: "doc.versions", epic });
  };
  // Only when the doc on screen changes: props change on every room event, and reading them here cleared the open
  // version as soon as it arrived.
  $effect(() => {
    void epic;
    untrack(askList);
  });
  function restore() {
    if (!open) return;
    const ok = confirm(
      words(
        "Restaurar esta versão? O doc atual vira uma versão também, nada se perde.",
        "Restore this version? The current doc becomes a version too, nothing is lost.",
      ),
    );
    if (!ok) return;
    props.send({ t: "doc", text: open.text, epic });
    back();
  }
  function seeInChat() {
    if (!open) return;
    const { msg_id, epic } = open,
      thread = epic || "main";
    const at = props.room.messages
      .filter((message) => message.thread === thread && message.id <= msg_id)
      .pop();
    props.actions.navigate(at ? at.id : msg_id, thread);
  }
</script>

{#if open}<div
    data-doc-version-open
    class="flex min-h-0 flex-1 flex-col overflow-auto"
  >
    <div
      role="status"
      class="m-3 mb-0 flex flex-wrap items-center gap-2 rounded-control border border-border bg-muted p-3 text-sm"
    >
      <b class="w-full"
        >{words("Versão", "Version")}
        {versionNumber(list, open)} · {versionTime(open.ts, en)} · {writers(
          open.by,
          props.room,
          en,
        )}</b
      ><Button size="sm" variant="ghost" onclick={seeInChat}
        >{words("Ver na conversa", "See in the chat")}</Button
      ><Button size="sm" variant="default" onclick={restore}
        >{words("Restaurar", "Restore")}</Button
      ><Button size="sm" variant="ghost" onclick={back}
        >{words("Voltar ao atual", "Back to current")}</Button
      >
    </div>
    {#key open.id}<DocumentPreview
        {owner}
        text={open.text}
        {epic}
        {props}
      />{/key}
  </div>{/if}
