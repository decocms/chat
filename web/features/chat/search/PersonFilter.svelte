<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Command from "../../../lib/studio/Command.svelte";
  import CommandEmpty from "../../../lib/studio/CommandEmpty.svelte";
  import CommandGroup from "../../../lib/studio/CommandGroup.svelte";
  import CommandInput from "../../../lib/studio/CommandInput.svelte";
  import CommandItem from "../../../lib/studio/CommandItem.svelte";
  import CommandList from "../../../lib/studio/CommandList.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../../lib/studio/PopoverTrigger.svelte";
  import { personMatch } from "../roomSearch";
  import type { SearchWords } from "./hits";
  import { pickablePeople } from "./people";
  /** "Filtrar por pessoa": the room's members. A press on the one that is picked takes them out. */
  let {
    picked,
    members,
    me,
    phone,
    vb,
    onpick,
  }: {
    /** The person's email, or "". */
    picked: string;
    members: readonly string[];
    me: string;
    phone: boolean;
    vb: Omit<SearchWords, "ago">;
    onpick: (email: string) => void;
  } = $props();
  let open = $state.raw(false);
  const people = $derived(pickablePeople(members, me, vb.name));
  const buttonClass = () =>
    cn(
      "hover:text-foreground",
      picked ? "text-foreground" : "text-muted-foreground",
      phone ? "size-11 shrink-0 rounded-full" : "-mr-1.5",
    );
  const pickOf = (email: string) => () => {
    open = false;
    onpick(email);
  };
</script>

<Popover bind:open>
  <PopoverTrigger>
    {#snippet child({ props })}<IconButton
        {...props}
        label={vb.t("Filtrar por pessoa")}
        tooltipSide="bottom"
        size="icon-xs"
        data-search-people
        class={buttonClass()}
        ><Icon icon="user-01" size={phone ? 18 : 14} /></IconButton
      >{/snippet}
  </PopoverTrigger>
  <PopoverContent
    align="end"
    class="w-64 max-w-[calc(100vw-16px)] p-0 font-sans"
    data-search-people-list
  >
    <Command filter={personMatch}>
      <CommandInput
        size="sm"
        placeholder={vb.t("Buscar pessoa…")}
        aria-label={vb.t("Buscar pessoa…")}
      />
      <CommandList>
        <CommandEmpty>{vb.t("Ninguém com esse nome")}</CommandEmpty>
        <CommandGroup>
          {#each people as person (person.email)}<CommandItem
              value={`${person.name} ${person.email}`}
              data-search-person-option={person.email}
              class={phone ? "min-h-11" : undefined}
              onSelect={pickOf(person.email)}
              ><Avatar
                subject={{
                  kind: "person",
                  email: person.email,
                  version: vb.avatarVersion(person.email),
                }}
                size="xs"
                class="size-6"
              /><span class="min-w-0 flex-1 truncate"
                >{person.name}{#if person.email === me}<span
                    class="text-muted-foreground">{` · ${vb.t("Você")}`}</span
                  >{/if}</span
              ><Icon
                icon="check"
                class={picked === person.email ? "opacity-100" : "opacity-0"}
              /></CommandItem
            >{/each}
        </CommandGroup>
      </CommandList>
    </Command>
  </PopoverContent>
</Popover>
