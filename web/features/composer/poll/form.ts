import type { Reading } from "../../../lib/cell.svelte";
import type { ComposerPhase, PollDraft } from "../drafts";

/** What the dialog edits: the room composer's entry posts the poll; the Home's ask holds it until it is sent. */
export type PollForm = {
  state: Reading<{
    poll: PollDraft;
    pollPhase: ComposerPhase;
    pollError: string;
    notice: string;
  }>;
  editPoll(patch: Partial<Omit<PollDraft, "revision">>): void;
  createPoll(): unknown;
  reviewPoll(): void;
};
