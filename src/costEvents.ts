// What deco.chat spent on models (Gui, room #1965): every model call that records its cost in D1 events (by event and
// model), the hub router's own log, and OpenRouter's word for the whole key (it also covers calls that don't record a
// cost, like creating a room in one step). Jev is billed through OpenRouter too, on input only.
export const COST_EVENTS: Record<string, "jev" | "llm"> = {
  grade: "jev",
  waits: "jev",
  embed_check: "jev",
  suggest_check: "jev",
  classify: "llm",
  home_route: "llm",
  reminder_parse: "llm",
  mention_mail: "llm",
  mention_mail_preview: "llm",
  // ai_run (the old @vibe chat, removed Nov 2026) is left out; its rows go after EVENTS_KEEP_DAYS like the others.
};
