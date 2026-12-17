import { readable } from "svelte/store";

/**
 * Side panel preview, Equipe in a wide column (Valls): two options for the team to compare, never both on.
 * - "a": while Equipe is on screen the column narrows to 360 px; the Doc gets its width back.
 * - "b": the column keeps its width and the people are a grid of cards when it is wide.
 * - null: the column keeps its width and Equipe is the list.
 * "a" is the default of the preview (Valls), with the width sliding between Equipe and the Doc. Pick another with
 * `?team=b` or `?team=off` in the address (`?team=a` goes back); it is kept in this browser (localStorage).
 */
export type TeamWide = "a" | "b" | null;

const KEY = "side-panel-team";

/** Option A: the column's width while Equipe is on screen (px). */
export const TEAM_NARROW_WIDTH = 360;

export function parseTeamWide(value: string | null): TeamWide {
  return value === "a" || value === "b" ? value : null;
}

const DEFAULT: TeamWide = "a";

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
