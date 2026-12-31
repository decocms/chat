import { untrack } from "svelte";
import { snackbar } from "../snackbar/store";
import type { CallView } from "./session";
import type { CallStageProps } from "./types";
import type { Translate } from "./words";

const errorText = (error: CallView["error"], t: Translate) => {
  if (error === "mic") return t("Sem acesso ao microfone.");
  if (error === "failed") return t("Não deu para entrar na call.");
  return error === "dropped" ? t("Você saiu da call.") : "";
};
const noticeText = (notice: CallView["notice"], t: Translate) => {
  if (notice === "alone") return t("Ninguém mais na call para ver sua tela.");
  return notice === "idle" ? t("Compartilhamento parado por inatividade.") : "";
};

/** Every problem or notice of the call is a result in the composer's slot for a few seconds, not a line in the room. */
export function createCallToasts(
  props: () => CallStageProps,
  view: () => CallView,
) {
  const show = (text: string, error = true, again?: () => void) =>
    snackbar.notice(
      text,
      6_000,
      again && { label: props().t("Tentar de novo"), run: again },
      { tone: error ? "failed" : "info" },
    );
  const problem = $derived(view().error);
  $effect(() => {
    const { call } = props();
    if (!problem) return;
    // Its button joins this call and opens the microphone: it goes with the room, and when the call starts again.
    const again = problem === "mic" ? undefined : () => void call.join();
    const say = () => show(errorText(problem, props().t), true, again);
    // One toast for one problem: another language does not show it again.
    const id = untrack(say);
    return () => {
      if (again) snackbar.dismiss({ id });
    };
  });
  $effect(() => {
    const { notice } = view();
    if (notice) show(noticeText(notice, props().t), false);
  });
  return {
    problem: (text: string) => void show(text),
  };
}
