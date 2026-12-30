// The short film of "Adicionar agent" (AgentTutorial): a terminal opens Claude Code, the prompt is typed and it
// connects. Pure: the picture at a moment, so the component only draws and the test reads each step.

/** What you type to open Claude Code. */
export const OPEN_COMMAND = "claude";
const CHAR_MS = 120;
const PASTE_MS = 28;
/** One step after another, in ms: how long each one stays before the next starts. */
const PAUSE = {
  start: 700,
  command: 450,
  opened: 900,
  prompt: 600,
  connecting: 1400,
  allow: 1600,
  done: 3200,
};

export type TutorialFrame = {
  /** The shell's line, as typed so far. */
  command: string;
  /** Claude Code is open: its header and its field replace the shell. */
  opened: boolean;
  /** The prompt, as typed so far. */
  typed: string;
  /** Enter was pressed: the prompt is a message. */
  sent: boolean;
  /** How many of the three answers show: connecting, Allow in the browser, connected. */
  lines: 0 | 1 | 2 | 3;
};

/** The whole film's length for this prompt; it starts again after it. */
export const tutorialLength = (prompt: string) =>
  PAUSE.start +
  OPEN_COMMAND.length * CHAR_MS +
  PAUSE.command +
  PAUSE.opened +
  prompt.length * PASTE_MS +
  PAUSE.prompt +
  PAUSE.connecting +
  PAUSE.allow +
  PAUSE.done;

/** The picture `ms` after the start. */
export function tutorialFrame(ms: number, prompt: string): TutorialFrame {
  let left = ms - PAUSE.start;
  const command = OPEN_COMMAND.slice(0, Math.max(0, Math.ceil(left / CHAR_MS)));
  left -= OPEN_COMMAND.length * CHAR_MS + PAUSE.command;
  const opened = left >= 0;
  left -= PAUSE.opened;
  const typed = prompt.slice(0, Math.max(0, Math.ceil(left / PASTE_MS)));
  left -= prompt.length * PASTE_MS + PAUSE.prompt;
  const sent = left >= 0;
  const lines = !sent
    ? 0
    : left < PAUSE.connecting
      ? 1
      : left < PAUSE.connecting + PAUSE.allow
        ? 2
        : 3;
  return { command, opened, typed, sent, lines };
}
