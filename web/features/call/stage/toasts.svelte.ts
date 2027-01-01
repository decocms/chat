import { untrack } from "svelte";
import type { Translate } from "../../../lib/translate";
import { snackbar } from "../../snackbar/store";
import type { CallStageProps } from "../CallStage.svelte";
import type { CallView } from "../session";

const TOAST_MS = 6_000;
const errorText = (error: CallView["error"], t: Translate) => {
  if (error === "mic") return t("Sem acesso ao microfone.");
  if (error === "failed") return t("Não deu para entrar na call.");
  return error === "dropped" ? t("Você saiu da call.") : "";
};
const noticeText = ({ why }: NonNullable<CallView["notice"]>, t: Translate) => {
  if (why === "alone") return t("Ninguém mais na call para ver sua tela.");
  return why === "idle"
    ? t("Compartilhamento parado por inatividade.")
    : t("Não deu para compartilhar a tela.");
};
// The notices of a call that were said. Each is said once: the view changes each time that someone speaks, and the
// stage is drawn again when it opens and closes.
const told = new WeakSet<object>();
const problemToast = (text: string, again?: { label: string; run(): void }) =>
  snackbar.notice(text, TOAST_MS, again, { tone: "failed" });

/** Something in the call did not work, and there is nothing to try again. */
export const callProblem = (text: string) => void problemToast(text);

/** Every problem or notice of the call is a result in the composer's slot for a few seconds, not a line in the room. */
export function createCallToasts(
  props: () => Pick<CallStageProps, "call" | "t">,
  view: () => CallView,
) {
  const problem = $derived(view().error);
  $effect(() => {
    const { call } = props();
    if (!problem) return;
    // Its button joins this call and opens the microphone: it goes with the room, and when the call starts again.
    const again = problem === "mic" ? undefined : () => void call.join();
    const say = () => {
      const { t } = props();
      return problemToast(
        errorText(problem, t),
        again && { label: t("Tentar de novo"), run: again },
      );
    };
    // One toast for one problem: another language does not show it again.
    const id = untrack(say);
    return () => {
      if (again) snackbar.dismiss({ id });
    };
  });
  $effect(() => {
    const { notice } = view();
    if (!notice || told.has(notice)) return;
    told.add(notice);
    untrack(() =>
      snackbar.notice(noticeText(notice, props().t), TOAST_MS, undefined, {
        tone: notice.why === "failed" ? "failed" : "info",
      }),
    );
  });
}
