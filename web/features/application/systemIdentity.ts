// The web preview opts in one viewer. This changes labels only. Stored authors and mention routing still use "ai".
export function systemHandle(
  viewer?: string | null,
  pilot: string | undefined = import.meta.env?.VITE_CHAT_IDENTITY_VIEWER,
): "@chat" | "@vibe" {
  return viewer && pilot && viewer.toLowerCase() === pilot.trim().toLowerCase()
    ? "@chat"
    : "@vibe";
}
