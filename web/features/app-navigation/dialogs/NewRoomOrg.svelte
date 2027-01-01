<script lang="ts">
  import Label from "../../../lib/studio/Label.svelte";
  import Select from "../../../lib/studio/Select.svelte";
  import SelectContent from "../../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../../lib/studio/SelectValue.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import { NO_ORG, orgChoices } from "./orgChoices";
  /** "Organização" in "Nova sala": one of your deco organizations, or none. */
  let {
    org = $bindable(),
    orgs,
    disabled,
    lang,
  }: {
    /** Its id; null = a room of no organization. */
    org: string | null;
    orgs: readonly { id: string; name: string }[];
    disabled: boolean;
    lang: HomeLanguage;
  } = $props();
  const choices = $derived(orgChoices(orgs, lang));
  const pick = (value: string) => {
    org = value === NO_ORG ? null : value;
  };
</script>

<div data-new-room-org class="flex flex-col gap-1.5">
  <Label for="new-room-org">{homeText(lang, "roomOrg")}</Label>
  <Select items={choices} bind:value={() => org ?? NO_ORG, pick}>
    <SelectTrigger id="new-room-org" class="w-full" {disabled}>
      <SelectValue placeholder={homeText(lang, "roomOrgNone")} />
    </SelectTrigger>
    <SelectContent class="font-sans">
      {#each choices as item (item.value)}<SelectItem
          value={item.value}
          label={item.label}>{item.label}</SelectItem
        >{/each}
    </SelectContent>
  </Select>
  {#if org}<p class="m-0 text-xs text-muted-foreground">
      {homeText(lang, "roomOrgHelp")}
    </p>{/if}
</div>
