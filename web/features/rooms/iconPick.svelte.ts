import type { IconIdea } from "./iconIdeas";
import { ideaPng, roomIconPng } from "./images";

type Picked = { key: string; image: Blob; url: string };

/** The dialog's preview: the image picked (an idea or a file) and the round of ideas. `isOpen`: a pick that is ready
 *  after the dialog closed is dropped. */
export function createIconPick(isOpen: () => boolean) {
  let round = $state.raw(0);
  let picked = $state.raw<Picked | null>(null);
  let working = $state.raw(false);
  let failed = $state.raw(false);

  function setPicked(next: Picked | null) {
    if (picked) URL.revokeObjectURL(picked.url);
    picked = next;
  }
  async function pick(key: string, draw: () => Promise<Blob>) {
    working = true;
    failed = false;
    try {
      const image = await draw();
      if (isOpen()) setPicked({ key, image, url: URL.createObjectURL(image) });
    } catch {
      failed = true;
    } finally {
      working = false;
    }
  }
  const clear = () => setPicked(null);
  // Each opening starts again: no old pick, the first ideas.
  $effect(() => {
    if (!isOpen()) return;
    round = 0;
    failed = false;
    return clear;
  });
  $effect(() => clear);

  const ideaKey = (idea: IconIdea, at: number) =>
    `${round}:${at}:${idea.kind}:${idea.text}:${idea.tint}`;
  return {
    get round() {
      return round;
    },
    get picked() {
      return picked;
    },
    get working() {
      return working;
    },
    /** The last image could not be read or drawn. */
    get failed() {
      return failed;
    },
    ideaKey,
    pickIdea: (idea: IconIdea, at: number) =>
      void pick(ideaKey(idea, at), () => ideaPng(idea)),
    pickFile: (file: File) => void pick("file", () => roomIconPng(file)),
    /** "Gerar outras": the next ideas. A picked idea goes with the old ones; a picked file stays. */
    nextIdeas() {
      round += 1;
      if (picked && picked.key !== "file") setPicked(null);
    },
  };
}

export type IconPick = ReturnType<typeof createIconPick>;
