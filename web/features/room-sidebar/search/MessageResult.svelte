<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { hitAuthor, hitLine, type Hit, type SearchWords } from "./hits";
  import MarkedWords from "./MarkedWords.svelte";
  /** A message that was found, and its thread. A press jumps to it. */
  let {
    hit,
    me,
    place,
    query,
    vb,
    onjump,
  }: {
    hit: Hit;
    me: string;
    /** The name of its thread. */
    place: string;
    query: string;
    vb: SearchWords;
    onjump: (id: number, thread: string) => void;
  } = $props();
  const uid = $props.id();
  const jump = () => onjump(hit.id, hit.thread);
</script>

<button
  type="button"
  data-inbox-hit-message={hit.id}
  aria-labelledby="{uid}-text"
  class="relative flex w-full min-w-0 cursor-pointer gap-2.5 border-0 bg-transparent px-3 py-2 text-left font-sans text-sidebar-foreground outline-none before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:content-[''] hover:before:bg-sidebar-accent/70"
  onclick={jump}
  ><span
    class="relative grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
    ><Icon icon="message-circle-01" size={15} /></span
  ><span id="{uid}-text" class="relative flex min-w-0 flex-1 flex-col gap-0.5"
    ><span class="flex min-w-0 items-center gap-1.5"
      ><span class="min-w-0 flex-1 truncate text-[12.5px]"
        ><b class="font-medium">{hitAuthor(hit, me, vb)}:</b>{" "}<MarkedWords
          text={hitLine(hit)}
          {query}
        /></span
      ><span class="shrink-0 text-[11px] text-muted-foreground"
        >{vb.ago(hit.ts)}</span
      ></span
    ><span class="truncate text-[11px] text-muted-foreground"
      >{vb.t("mensagem em")}
      <b class="font-medium text-foreground">{place}</b></span
    ></span
  ></button
>
