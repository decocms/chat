import type {
  DocumentSession,
  DocumentView,
  OrphanedDocumentDraft,
  RecoveryToken,
} from "../session";

/** Copies a text that was not saved, and says how it went until the doc changes. It copies and speaks only while the
 *  session still has that text. */
export function createRetained(
  props: () => {
    owner: DocumentSession;
    view: DocumentView;
    words: { copied: string; failed: string };
  },
) {
  let notice = $state.raw(""),
    active = true;
  const stop = () => {
    active = false;
  };
  $effect(() => stop);
  $effect(() => {
    void props().view.target;
    notice = "";
  });
  async function copy(text: string, owned: () => boolean) {
    const { copied, failed } = props().words;
    try {
      if (!navigator.clipboard) throw Error("Unavailable");
      await navigator.clipboard.writeText(text);
      if (active && owned()) notice = copied;
    } catch {
      if (active && owned()) notice = failed;
    }
  }
  return {
    get notice() {
      return notice;
    },
    async copyOrphan(draft: OrphanedDocumentDraft) {
      const { owner } = props();
      if (!owner.ownsOrphan(draft)) return;
      const doc = JSON.stringify(owner.target());
      await copy(
        draft.text,
        () => owner.ownsOrphan(draft) && JSON.stringify(owner.target()) === doc,
      );
    },
    async copyRecovery(token: RecoveryToken | null) {
      const { owner } = props(),
        text = owner.recoveryText(token);
      if (text !== null)
        await copy(text, () => owner.recoveryText(token) === text);
    },
  };
}
export type Retained = ReturnType<typeof createRetained>;
