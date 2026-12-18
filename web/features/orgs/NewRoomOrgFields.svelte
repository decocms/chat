<script lang="ts">
  import Label from "../../lib/studio/Label.svelte";
  import Select from "../../lib/studio/Select.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { OrgsText } from "./copy";
  import type { Org } from "./model";
  import OrgMark from "./OrgMark.svelte";
  /**
   * The new room's org and "Aberta para membros da <org>" (the room's `org_id` and its open switch). The org starts
   * on `defaultOrgId` (the open room's org, else the org with most of your rooms). A personal org has no members, so
   * its switch is off and disabled (Dex, 1:26:36). Only shown to a person in two or more orgs; everybody else keeps
   * today's dialog, where the switch is "Aberta pra @domain".
   */
  let {
    orgs,
    orgId = $bindable(),
    open = $bindable(true),
    text,
    id = "new-room-org",
    pick = true,
  }: {
    orgs: readonly Org[];
    orgId: string;
    open?: boolean;
    text: OrgsText;
    id?: string;
    /** false (one org): no picker, only the switch for that org. */
    pick?: boolean;
  } = $props();
  const org = $derived(orgs.find((o) => o.id === orgId) ?? null);
  const personal = $derived(!!org?.personal);
  const name = (o: Org) => (o.personal ? text("personal") : o.name);
</script>

{#if pick}<div class="flex flex-col gap-1.5" data-new-room-org>
    <Label for={id}>{text("org")}</Label>
    <Select
      items={orgs.map((o) => ({ value: o.id, label: name(o) }))}
      bind:value={
        () => orgId,
        (value) => {
          orgId = value;
          const next = orgs.find((o) => o.id === value);
          open = next ? !next.personal && open : open;
        }
      }
    >
      <SelectTrigger {id} class="w-full"
        >{#if org}<OrgMark
            org={{ name: name(org), logo: org.logo }}
          />{/if}</SelectTrigger
      >
      <SelectContent class="font-sans">
        {#each orgs as o (o.id)}<SelectItem
            value={o.id}
            label={name(o)}
            description={o.personal ? text("personalHint") : undefined}
            ><OrgMark org={{ name: name(o), logo: o.logo }} /></SelectItem
          >{/each}
      </SelectContent>
    </Select>
  </div>{/if}
{#if org}<label
    class="flex min-h-10 cursor-pointer items-center gap-2"
    data-new-room-open
  >
    <Icon icon="users-01" size={16} class="shrink-0 text-muted-foreground" />
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm"
        >{text("openToOrg", { org: name(org) })}</span
      >
      <span class="text-xs text-muted-foreground"
        >{personal
          ? text("openToOrgPersonal")
          : open
            ? text("openToOrgOn", { org: org.name })
            : text("openToOrgOff")}</span
      >
    </span>
    <Switch
      checked={open && !personal}
      disabled={personal}
      onCheckedChange={(value) => (open = value)}
    />
  </label>{/if}
