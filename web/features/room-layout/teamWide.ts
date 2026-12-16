import { readable } from "svelte/store";

/**
 * Side panel preview, Equipe in a wide column (Valls): two options for the team to compare, never both on.
 * - "a": while Equipe is on screen the column narrows to 360 px; the Doc gets its width back.
 * - "b": the column keeps its width and the people are a grid of cards when it is wide.
 * - null: the column keeps its width and Equipe is the list.
 * Pick one with `?team=a`, `?team=b` or `?team=off` in the address; it is kept in this browser (localStorage).
 */
export type TeamWide = "a" | "b" | null;

const KEY = "side-panel-team";

export function parseTeamWide(value: string | null): TeamWide {
  return value === "a" || value === "b" ? value : null;
}

function initial(): TeamWide {
  if (typeof window === "undefined") return null;
  const asked = new URLSearchParams(window.location.search).get("team");
  try {
    if (asked !== null) {
      const picked = parseTeamWide(asked);
      if (picked) window.localStorage.setItem(KEY, picked);
      else window.localStorage.removeItem(KEY);
      return picked;
    }
    return parseTeamWide(window.localStorage.getItem(KEY));
  } catch {
    return parseTeamWide(asked);
  }
}

export const teamWide = readable<TeamWide>(initial());
