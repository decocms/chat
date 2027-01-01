<script lang="ts" module>
  /** Rows on a page; the first row of the file is the header of every page. */
  const PAGE = 19;
</script>

<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { viewerText } from "../copy";
  import { csvData } from "../model";
  import { whenConnected } from "../whenConnected";
  import CsvTable from "./CsvTable.svelte";
  import Truncated from "./Truncated.svelte";
  /** A spreadsheet's text as a table, a page of rows at a time. */
  let {
    text,
    truncated = false,
    lang,
  }: { text: string; truncated?: boolean; lang: "pt" | "en" } = $props();
  let page = $state(0);
  const csv = $derived(csvData(text));
  const first = () => page * PAGE + 1;
  const last = () => first() + PAGE;
  const words = (key: Parameters<typeof viewerText>[1]) =>
    viewerText(lang, key);
  const range = () =>
    `${first() + 1}–${Math.min(last(), csv.rows.length)} / ${csv.rows.length}`;
  const back = whenConnected(() => (page = Math.max(0, page - 1)));
  const next = whenConnected(() => page++);
</script>

<CsvTable rows={csv.rows} from={first()} to={last()} {lang} />
{#if csv.rows.length > 20}<nav
    aria-label={words("rows")}
    class="flex flex-wrap items-center gap-2"
  >
    <Button variant="outline" disabled={page === 0} onclick={back}
      >{words("previous")}</Button
    ><span
      >{words("rows")}
      {range()}</span
    ><Button
      variant="outline"
      disabled={last() >= csv.rows.length}
      onclick={next}>{words("next")}</Button
    >
  </nav>{/if}
{#if truncated || csv.truncated}<Truncated {lang} />{/if}
