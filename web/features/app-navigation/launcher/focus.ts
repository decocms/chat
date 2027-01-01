import { tick } from "svelte";

/** The launcher's text field, with the cursor after the text that is there. */
export async function focusField(launcher: () => HTMLElement | null) {
  await tick();
  const field = launcher()?.querySelector<HTMLTextAreaElement>(
    "[data-composer] textarea",
  );
  if (!field) return;
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}
