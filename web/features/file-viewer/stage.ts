/**
 * The full-screen stage an image or a PDF opens in (FileViewer), shared with a
 * room app's full screen (AppsPanel) so both are the same dialog: the dark
 * stage over the whole window, one title bar with the actions and close.
 */
export const stageDialogClass =
  "inset-0 top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-call-stage p-0 font-sans text-sm text-call-foreground shadow-none outline-none backdrop-blur-none md:max-w-none";
export const stageHeaderClass =
  "flex-row items-center gap-1 space-y-0 px-3 py-2 text-left";
export const stageTitleClass =
  "min-w-0 flex-1 truncate font-sans text-call-foreground";
/** The title bar's icon buttons on the stage. */
export const stageTone =
  "text-call-muted-foreground hover:bg-call-button-hover hover:text-call-foreground";
export const stageDividerClass = "mx-1 h-5 w-px bg-call-button";
