<script lang="ts">
  import Field from "../../../lib/components/Field.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import type { Translate } from "../../../lib/translate";

  let {
    id,
    name,
    oninput,
    onsave,
    t,
  }: {
    id: string;
    name: string;
    oninput: (value: string) => void;
    /** The field lost the focus. */
    onsave: () => void;
    t: Translate;
  } = $props();
  type FieldEvent<E extends Event> = E & { currentTarget: HTMLInputElement };
  const type = (event: FieldEvent<Event>) => oninput(event.currentTarget.value);
  const leaveOnEnter = (event: FieldEvent<KeyboardEvent>) => {
    if (event.key === "Enter") event.currentTarget.blur();
  };
</script>

<Field
  id={`hook-name-${id}`}
  label={t("Nome do webhook")}
  hint={t("Nome que aparece nas mensagens")}
>
  {#snippet children(props)}
    <Input
      {...props}
      value={name}
      oninput={type}
      onblur={onsave}
      onkeydown={leaveOnEnter}
      maxlength={40}
      autocomplete="off"
      data-hook-name={id}
    />
  {/snippet}
</Field>
