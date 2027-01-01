<script lang="ts">
  import type { TriagePeekItem } from "../../../../shared/schemas";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { LABEL } from "./look";
  /** "Arquivos": the thread's pictures, then its PRs, then its other files. */
  let {
    book,
    prs,
    files,
    t,
  }: {
    book: string;
    prs: TriagePeekItem["prs"];
    files: TriagePeekItem["files"];
    t: Translate;
  } = $props();
  const src = (id: string) =>
    `/api/books/${encodeURIComponent(book)}/files/${encodeURIComponent(id)}`;
  const isImage = (file: (typeof files)[number]) =>
    file.type.startsWith("image/");
  const images = () => files.filter(isImage);
  const others = () => files.filter((file) => !isImage(file));
</script>

<div class="flex flex-col gap-2">
  <span class={LABEL}>{t("Arquivos")}</span>
  <div
    data-triage-files
    class="flex gap-2.5 overflow-x-auto max-md:-mx-4 max-md:px-4 md:grid md:grid-cols-2"
  >
    {#each images() as file (file.id)}<a
        href={src(file.id)}
        target="_blank"
        rel="noreferrer"
        data-triage-image
        class="flex w-60 shrink-0 flex-col overflow-hidden rounded-xl bg-card shadow-edge md:w-auto"
        ><img
          src={src(file.id)}
          alt={file.name}
          loading="lazy"
          width="320"
          height="160"
          class="h-32 w-full border-b border-border bg-muted object-cover object-top md:h-40"
        /><span class="truncate px-3.5 py-2.5 font-medium">{file.name}</span></a
      >{/each}
    {#each prs as pr (pr.url)}<a
        href={pr.url}
        target="_blank"
        rel="noreferrer"
        data-triage-pr
        class="flex w-60 shrink-0 flex-col gap-1 rounded-xl bg-card px-3.5 py-3 shadow-edge hover:bg-accent md:w-auto"
        ><span class="flex items-center gap-1.5 text-xs text-muted-foreground"
          ><Icon icon="git-branch-01" size={12} />{pr.repo}#{pr.n}</span
        ><span class="truncate font-medium">{t("Pull request")}</span></a
      >{/each}
    {#each others() as file (file.id)}<a
        href={src(file.id)}
        target="_blank"
        rel="noreferrer"
        data-triage-file
        class="flex w-60 shrink-0 items-center gap-2 rounded-xl bg-card px-3.5 py-3 shadow-edge hover:bg-accent md:w-auto"
        ><Icon
          icon="file-06"
          size={16}
          class="shrink-0 text-muted-foreground"
        /><span class="truncate">{file.name}</span></a
      >{/each}
  </div>
</div>
