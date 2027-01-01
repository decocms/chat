<script lang="ts">
  import type { DecoOrg } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import CompanyOrgRow from "./CompanyOrgRow.svelte";
  /** Your deco organizations (Studio), first in "Salas da empresa": each with "Abrir" for its main room when main rooms
   *  are on (src/orgMain.ts ORG_MAIN_ROOMS). A session with no access to them (signed in before 2026-12-18) gets "Entrar
   *  de novo". */
  let {
    orgs,
    state,
    lang,
    onopen,
  }: {
    orgs: readonly DecoOrg[];
    state: "fresh" | "stale" | "none";
    lang: HomeLanguage;
    onopen?: (main: string) => void;
  } = $props();
</script>

{#if orgs.length}<p
    class="m-0 px-2 pt-1 text-xs font-medium text-muted-foreground"
  >
    {homeText(lang, "yourOrgs")}
  </p>
  <ul data-deco-orgs class="m-0 flex list-none flex-col gap-0.5 p-0">
    {#each orgs as org (org.id)}<CompanyOrgRow {org} {lang} {onopen} />{/each}
  </ul>{:else if state === "none"}<div
    data-deco-orgs-signin
    class="flex items-center gap-3 px-2 py-2"
  >
    <p class="m-0 min-w-0 flex-1 text-xs text-muted-foreground">
      {homeText(lang, "orgsSignIn")}
    </p>
    <Button
      size="xs"
      variant="outline"
      class="shrink-0"
      href="/auth/studio/start?next=%2F">{homeText(lang, "signInAgain")}</Button
    >
  </div>{/if}
