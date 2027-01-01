import type { AppQuestion } from "../../apps/consent";

/** What one app in a message asks now. The app's Embed owns the question; the message draws it under its fold, because
 *  a folded message has no room to show it (and the question itself can make the message long enough to fold). */
export type OpenQuestion = {
  fileId: string;
  /** The app's file: says who asks when a message has more than one app. */
  name: string;
  question: AppQuestion;
  choose: (question: AppQuestion, answer: boolean) => void;
  /** The person is in the app that asks (it has the focus and is on the screen), not in another part of the page. */
  here: () => boolean;
};
export type SetQuestion = (fileId: string, open: OpenQuestion | null) => void;

/** One question for each app, in the order in which they came. An app's next question takes its own place. */
export function withQuestion(
  list: readonly OpenQuestion[],
  fileId: string,
  open: OpenQuestion | null,
): readonly OpenQuestion[] {
  const known = list.some((one) => one.fileId === fileId);
  if (!open) return known ? list.filter((one) => one.fileId !== fileId) : list;
  return known
    ? list.map((one) => (one.fileId === fileId ? open : one))
    : [...list, open];
}
