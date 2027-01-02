import type { Translate } from "../../../lib/translate";
import { createHookCopying } from "./copying.svelte";
import { createRowPicture } from "./picture.svelte";
import { createHookQuestion } from "./question.svelte";
import { createHookSettings } from "./settings.svelte";
import type { HooksApi, Webhooks } from "./webhooks.svelte";

/** What the cards of the list do, one controller for each subject. */
export const createHookCards = (
  props: () => { api: HooksApi; t: Translate; webhooks: Webhooks },
) => ({
  settings: createHookSettings(props),
  picture: createRowPicture(props, () => props().webhooks),
  copying: createHookCopying(props),
  question: createHookQuestion(props),
});
export type HookCards = ReturnType<typeof createHookCards>;
