/** Which coding agent it is, from its kind (shared/agentKinds.ts: claude, codex, agy…), or from the model or client
 * it reported. Unknown names (e.g. "deco-chat CLI", which Claude Code drives) keep the Claude mark. */
export type AgentProvider =
  "claude" | "codex" | "gemini" | "cursor" | "copilot" | "opencode";
export function agentProvider(via: string | null | undefined): AgentProvider {
  const value = via || "";
  return /codex|gpt|openai|\bo[1-9]\b/i.test(value)
    ? "codex"
    : /gemini|antigravity|^agy$/i.test(value)
      ? "gemini"
      : /cursor/i.test(value)
        ? "cursor"
        : /copilot/i.test(value)
          ? "copilot"
          : /opencode/i.test(value)
            ? "opencode"
            : "claude";
}
const AGENT_MARKS: Record<AgentProvider, string> = {
  claude: "✻",
  codex: "◎",
  gemini: "✦",
  cursor: "▲",
  copilot: "◉",
  opencode: "▣",
};
/** The one kind → {bg, fg, mark} map: every agent avatar (AgentMark.svelte) reads it, so Claude is always the orange
 *  ✻ tile and Codex always the black/white ◎, wherever the agent shows. */
/** The tinted tile behind an agent's glyph: text glyphs on the provider's color, not brand logos. */
export const AGENT_TILES: Record<AgentProvider, string> = {
  claude: "bg-agent-claude text-agent-claude-foreground",
  codex: "bg-agent-codex text-agent-codex-foreground",
  gemini: "bg-agent-gemini text-agent-gemini-foreground",
  cursor: "bg-agent-cursor text-agent-cursor-foreground",
  copilot: "bg-agent-copilot text-agent-copilot-foreground",
  opencode: "bg-agent-opencode text-agent-opencode-foreground",
};
/** The glyph an agent's avatar shows for the model or client it runs on. */
export const agentMark = (via: string | null | undefined) =>
  AGENT_MARKS[agentProvider(via)];
/** An agent's name in its provider's color, as its tile (the tokens flip for dark mode). */
export const AGENT_NAMES: Record<AgentProvider, string> = {
  claude: "text-agent-claude-text",
  codex: "text-agent-codex-text",
  gemini: "text-agent-gemini-text",
  cursor: "text-agent-cursor-text",
  copilot: "text-agent-copilot-text",
  opencode: "text-agent-opencode-text",
};
/** What picks a message's mark and color: the kind of the agent that posted it (agent_kind, stamped by the server),
 *  else the model it reported (older messages). */
export const agentVia = (m: {
  agent_kind?: string | null;
  via?: string | null;
}) => m.agent_kind || m.via;
