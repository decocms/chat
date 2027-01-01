import { scopedRichFileIndex } from "../../rich-text/fileContext";
import { createRichSession } from "../../rich-text/session";
import type { RichContext, RichNode } from "../../rich-text/types";
import { documentAppKey, documentAppMarkers } from "../appMarkers";
import { documentAppNodes, documentBlocks } from "../preview";
import type { DocumentProps } from "../types";
import { hasTasks } from "./answer";

type Block = ReturnType<typeof documentBlocks>[number];
/** The apps inside a block, by their slots. */
function appSlots(node: RichNode): number[] {
  if (node.kind === "element" && node.documentAppSlot !== undefined)
    return [node.documentAppSlot];
  return "children" in node ? node.children.flatMap(appSlots) : [];
}
/** The doc's Markdown as the blocks to draw: text, apps and the place of the task list. */
export function createBlocks(
  props: () => { text: string; epic: string | null; props: DocumentProps },
  idPrefix: string,
) {
  const fileIndex = scopedRichFileIndex();
  const session = createRichSession();
  $effect(() => session.dispose);
  const context: RichContext = $derived({
    room: props().props.room,
    pageUrl: location.href,
    idPrefix,
    policy: "document",
    fileLabel: props().props.taskProps.vb.t("arquivo"),
    fileIndex,
  });
  const nodes = $derived(session.render(props().text, "markdown", context));
  const markers = $derived(documentAppMarkers(props().text));
  const blocks = $derived.by(() => {
    const { text, epic, props: doc } = props();
    return documentBlocks(
      doc.apps ? documentAppNodes(nodes, text) : nodes,
      hasTasks(doc.room, doc.thread, epic),
    );
  });
  const appKey = (slot: number) => documentAppKey(markers[slot]!);
  return {
    get context() {
      return context;
    },
    /** The text was too much to draw: it shows as it is written. */
    get literal() {
      return nodes.length === 1 && nodes[0]?.kind === "text";
    },
    get list() {
      return blocks;
    },
    marker: (slot: number) => markers[slot],
    appKey,
    /** A block with apps keeps its place by them, so a running app does not start again when the text around it moves. */
    key(block: Block, index: number) {
      const apps = "node" in block ? appSlots(block.node).map(appKey) : [];
      return apps.length ? "apps:" + JSON.stringify(apps) : "block:" + index;
    },
  };
}
export type Blocks = ReturnType<typeof createBlocks>;
