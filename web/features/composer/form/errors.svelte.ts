import { untrack } from "svelte";
import { VOICE_MAX_MS } from "../../../../shared/composition";
import type { Translate } from "../../../lib/translate";
import { snackbar } from "../../snackbar/store";
import type { VoiceIssue } from "../../voice/recorder";
import { composerError, composerLine } from "../model";

const SHORT_MS = 4_000;
const VOICE_ISSUES: Record<VoiceIssue, string> = {
  denied: "Sem acesso ao microfone.",
  "no-mic": "Nenhum microfone encontrado.",
  failed: "Não deu para gravar.",
  short: "Gravação curta demais.",
  limit: "A gravação chegou ao limite de {n} minutos.",
};
/** A result in the slot. `field`: while you write an answer, it is the detail of its row (slotMachine.ts `note`). */
export const sayInField = (text: string, ms?: number) =>
  void snackbar.show("generic", undefined, text, { ms, field: true });
/** Why a voice message was not recorded. */
export const sayVoiceIssue = (issue: VoiceIssue, t: Translate) =>
  sayInField(
    t(VOICE_ISSUES[issue], { n: VOICE_MAX_MS / 60_000 }),
    issue === "short" ? SHORT_MS : undefined,
  );
function sayDictation(issue: string, t: Translate) {
  if (issue === "not-allowed") sayInField(t("Sem acesso ao microfone."));
  else if (issue === "invalid-result")
    sayInField(t("O ditado parou."), SHORT_MS);
  else sayInField(t("Não deu para ditar."));
}
type Given = {
  /** The draft's error. */
  readonly error: string;
  /** Why the dictation stopped. */
  readonly voiceIssue: string;
  readonly t: Translate;
};
/** Nothing under the composer (warnings pass 2): a draft's error and the mic's are results in the slot, once each time
 *  they change. The send that failed stays in the thread ("Não enviada"). */
export function sayErrors(given: Given) {
  let shown = "";
  $effect(() => {
    const { error } = given;
    if (error === shown) return;
    shown = error;
    if (composerLine(error))
      untrack(() => sayInField(composerError(error, given.t)));
  });
  $effect(() => {
    const { voiceIssue } = given;
    if (voiceIssue) untrack(() => sayDictation(voiceIssue, given.t));
  });
}
