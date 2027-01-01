<script lang="ts">
  import type { BriefDismissed } from "../../../../shared/inboxBrief";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import BriefAvatar from "./BriefAvatar.svelte";
  import type { RowLook } from "./look";
  /** A thread you dismissed today, and "Trazer de volta". */
  let {
    row,
    look,
    bringing,
    onbringback,
  }: {
    row: BriefDismissed;
    look: RowLook;
    bringing: boolean;
    onbringback: (row: BriefDismissed) => void;
  } = $props();
  const since = () =>
    look.words.t("dispensada há {t}", { t: look.words.age(row.since) });
  const bringBack = () => onbringback(row);
</script>

<li
  data-brief-dismissed-row={row.key}
  class="flex min-w-0 items-center gap-2.5 py-2 pr-2 pl-3"
>
  <BriefAvatar book={row.book} room={row.room} {look} /><span
    class="flex min-w-0 flex-1 flex-col leading-[1.3]"
    ><span class="line-clamp-2 md:truncate">{row.title}</span><span
      class="truncate text-xs text-muted-foreground"
      ><span class="max-md:hidden">{row.room} · </span>{since()}</span
    ></span
  ><Button
    variant="outline"
    size="xs"
    data-brief-bring-back={row.key}
    disabled={bringing}
    onclick={bringBack}
    ><Icon icon="reverse-left" size={12} class="max-md:hidden" />{look.words.t(
      "Trazer de volta",
    )}</Button
  >
</li>
