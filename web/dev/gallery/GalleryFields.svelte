<script lang="ts">
  import Card from "../../lib/studio/Card.svelte";
  import CardDescription from "../../lib/studio/CardDescription.svelte";
  import CardHeader from "../../lib/studio/CardHeader.svelte";
  import CardTitle from "../../lib/studio/CardTitle.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import Field from "../../lib/components/Field.svelte";

  /** Text fields with their labels, hints and errors. The name is the same as in the dialog of the page. */
  let { name = $bindable() }: { name: string } = $props();
  let notes = $state.raw("");
</script>

<Card>
  <CardHeader>
    <CardTitle>Fields</CardTitle>
    <CardDescription
      >Labels, hints and errors have explicit associations.</CardDescription
    >
  </CardHeader>
  <Field
    id="gallery-title"
    label="Room name"
    hint="Choose a name your team recognizes."
    >{#snippet children(props)}<Input
        {...props}
        bind:value={name}
        placeholder="Project room"
      />{/snippet}</Field
  >
  <Field id="gallery-email" label="Email" error="Enter a valid email address."
    >{#snippet children(props)}<Input
        {...props}
        type="email"
        value="invalid"
      />{/snippet}</Field
  >
  <Field id="gallery-notes" label="Notes"
    >{#snippet children(props)}<Textarea
        {...props}
        bind:value={notes}
        placeholder="Write a note"
      />{/snippet}</Field
  >
  <Field id="gallery-disabled" label="Unavailable"
    >{#snippet children(props)}<Input
        {...props}
        disabled
        value="Disabled input"
      />{/snippet}</Field
  >
</Card>
