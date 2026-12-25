// The doc's text in reading mode is text like anywhere else (Gui, deco.chat msg 8757): a click selects, it does not
// edit ("Editar" in the doc bar does). A selection can go to the reply as a quote ("Citar na resposta").

/** What keeps its own click in the drawn doc (a drag that starts there does not scroll the preview). */
export const OWN_ACTION =
  "a, button, input, select, textarea, label, summary, img, video, audio, iframe, [role=button], [role=checkbox], [role=link], [role=menuitem], [contenteditable], [data-document-app], [data-document-card], [data-document-diagram], [data-document-tasks], [data-doc-table-toggle]";

/** A passage selected in the doc as a Markdown quote: each line after `> ` (a blank one as `>`). */
export const quotedText = (text: string) =>
  text
    .trim()
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `> ${line.trimEnd()}` : ">"))
    .join("\n");
