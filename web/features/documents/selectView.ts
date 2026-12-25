import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { get } from "svelte/store";
import { reportDocSelect } from "./api";
import {
  bindSelectApply,
  closeSelect,
  selectBar,
  sharedKind,
  transformSelection,
  type BlockId,
} from "./block";
import { slashMenu } from "./slash";

function inCode(state: EditorState, pos: number) {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
  while (node) {
    if (
      node.name === "FencedCode" ||
      node.name === "CodeBlock" ||
      node.name === "CodeText" ||
      node.name === "InlineCode"
    )
      return true;
    node = node.parent;
  }
  return false;
}

function selectedLines(state: EditorState) {
  const sel = state.selection.main;
  let end = sel.to;
  if (end > sel.from) {
    const endLine = state.doc.lineAt(end);
    if (end === endLine.from) end -= 1;
  }
  const first = state.doc.lineAt(sel.from);
  const last = state.doc.lineAt(Math.max(sel.from, end));
  const lines: string[] = [];
  for (let n = first.number; n <= last.number; n++)
    lines.push(state.doc.line(n).text);
  return { first, last, lines };
}

export function selectExtension(roomId: string) {
  let view: EditorView | undefined;
  let reported = false;
  const apply = (id: BlockId) => {
    if (!view) return;
    const sel = view.state.selection.main;
    if (sel.empty) return;
    const { first, last } = selectedLines(view.state);
    const text = view.state.doc.sliceString(first.from, last.to);
    const insert = transformSelection(text, id);
    view.dispatch({
      changes: { from: first.from, to: last.to, insert },
      selection: { anchor: first.from, head: first.from + insert.length },
      userEvent: "input",
    });
    view.focus();
  };
  const sync = (editor: EditorView) => {
    const bar = get(selectBar);
    const sel = editor.state.selection.main;
    if (
      !editor.hasFocus ||
      sel.empty ||
      get(slashMenu).open ||
      inCode(editor.state, sel.from) ||
      inCode(editor.state, sel.to)
    ) {
      if (bar.open) closeSelect();
      return;
    }
    const start = editor.coordsAtPos(sel.from);
    const finish = editor.coordsAtPos(sel.to);
    if (!start || !finish) return;
    if (!reported) {
      reported = true;
      reportDocSelect(roomId);
    }
    const { lines } = selectedLines(editor.state);
    const next = {
      open: true,
      kind: sharedKind(lines),
      left: Math.min(start.left, finish.left),
      top: Math.min(start.top, finish.top),
      bottom: Math.max(start.bottom, finish.bottom),
    };
    if (
      bar.open === next.open &&
      bar.kind === next.kind &&
      bar.left === next.left &&
      bar.top === next.top &&
      bar.bottom === next.bottom
    )
      return;
    selectBar.set(next);
  };
  return [
    EditorView.updateListener.of((update: ViewUpdate) => {
      view = update.view;
      if (
        update.docChanged ||
        update.selectionSet ||
        update.focusChanged ||
        update.geometryChanged
      )
        sync(update.view);
    }),
    EditorView.domEventHandlers({
      blur(event) {
        const next = event.relatedTarget;
        if (
          next instanceof Node &&
          document.getElementById("doc-select-bar")?.contains(next)
        )
          return false;
        closeSelect();
        return false;
      },
    }),
    ViewPlugin.define((editor) => {
      view = editor;
      const unbind = bindSelectApply(apply);
      return {
        destroy() {
          unbind();
          closeSelect();
        },
      };
    }),
  ];
}
