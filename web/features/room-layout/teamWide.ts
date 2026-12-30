import { readable } from "svelte/store";

/**
 * Side panel preview, Equipe in a wide column (Valls). The column has one width for every pane (Gimenes msg 3035):
 * option A, where Equipe narrowed the column, is gone.
 * - "b": the people are a grid of cards when the column is wide.
 * - null (the default): Equipe is the list.
 * Pick with `?team=b` or `?team=off` in the address; it is kept in this browser (localStorage).
 */
export type TeamWide = "b" | null;

const KEY = "side-panel-team";

export function parseTeamWide(value: string | null): TeamWide {
  return value === "b" ? value : null;
}

const DEFAULT: TeamWide = null;

/** A stored or asked pick: "a", "b", "off" (null); anything else is the default. */
function picked(value: string | null): TeamWide {
  return value === "off" ? null : (parseTeamWide(value) ?? DEFAULT);
}

function initial(): TeamWide {
  if (typeof window === "undefined") return DEFAULT;
  const asked = new URLSearchParams(window.location.search).get("team");
  try {
    if (asked !== null) {
      const pick = picked(asked);
      window.localStorage.setItem(KEY, pick ?? "off");
      return pick;
    }
    return picked(window.localStorage.getItem(KEY));
  } catch {
    return picked(asked);
  }
}

export const teamWide = readable<TeamWide>(initial());
