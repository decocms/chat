<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { taskPlace, type WorkLine } from "./footer";
  import WorkingEpic from "./WorkingEpic.svelte";
  /** The agents at work: always one line, cut with "…", so it never makes the row taller. The task's place stays whole. */
  let {
    work,
    vb,
    onopen,
  }: { work: WorkLine; vb: ChatBridge; onopen?: (thread: string) => void } =
    $props();
</script>

<span
  data-ack-state="doing"
  class="flex min-w-0 items-center gap-1"
  title={work.title}
  ><span
    aria-hidden="true"
    data-ack-mark
    class="inline-block shrink-0 animate-spin motion-reduce:animate-none"
    >{work.mark}</span
  ><span
    class={[
      "min-w-8 truncate",
      // On a narrow screen the name is cut before what it does ("está fazendo a 1ª mensagem").
      !work.epic && !work.task && "shrink-[999]",
    ]}>{work.who}</span
  ><span class="min-w-0 truncate"
    >{work.says}{#if work.epic}{" "}<WorkingEpic
        epic={work.epic}
        {onopen}
      />{:else if work.task}{" "}<span data-working-task class="font-medium"
        >{work.task.title}</span
      >{/if}{#if work.ts}<span class="max-md:hidden"
        >{" "}·
        <time title={vb.dateTime?.(work.ts)}>{vb.ago(work.ts)}</time></span
      >{/if}</span
  >{#if work.task}<span class="shrink-0">· {taskPlace(vb, work.task)}</span
    >{/if}</span
>
