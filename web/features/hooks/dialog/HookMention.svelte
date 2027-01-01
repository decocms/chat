<script lang="ts">
  import Checkbox from "../../../lib/studio/Checkbox.svelte";

  /** A person that the webhook may mention, or not. */
  let {
    person,
    on,
    full,
    onchange,
  }: {
    person: { email: string; name: string };
    on: boolean;
    /** No more people fit. */
    full: boolean;
    onchange: (email: string, on: boolean) => void;
  } = $props();
  const field = $props.id();
  const change = (value: boolean | "indeterminate") =>
    onchange(person.email, value === true);
</script>

<li>
  <label for={field} class="flex cursor-pointer items-center gap-2 text-sm">
    <Checkbox
      id={field}
      checked={on}
      disabled={!on && full}
      data-hook-mention={person.email}
      onCheckedChange={change}
    />
    <span class="min-w-0 truncate">{person.name}</span>
  </label>
</li>
