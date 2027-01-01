<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Badge from "../../../lib/studio/Badge.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { HomeLanguage } from "../../home/copy";
  import type { Contact } from "../contacts";
  import { personName, removePerson } from "./people";
  /** Someone in the group that you make: a chip with an ×. */
  let {
    person,
    busy,
    lang,
    onremove,
  }: {
    person: Contact;
    busy: boolean;
    lang: HomeLanguage;
    onremove: (email: string) => void;
  } = $props();
  const remove = () => onremove(person.email);
</script>

<li>
  <Badge
    variant="outline"
    size="lg"
    class="gap-1 pr-1"
    data-picked={person.email}
    ><Avatar
      subject={{
        kind: "person",
        email: person.email,
        version: person.avatar,
      }}
      size="2xs"
    /><span class="max-w-40 truncate">{personName(person)}</span><button
      type="button"
      disabled={busy}
      aria-label={removePerson(person, lang)}
      class="flex size-4 cursor-pointer items-center justify-center rounded-full hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid disabled:cursor-not-allowed"
      onclick={remove}><Icon icon="x" class="size-3" /></button
    ></Badge
  >
</li>
