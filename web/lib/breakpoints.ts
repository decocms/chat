/**
 * The one breakpoint of the app, for code that cannot use a Tailwind class.
 * It is the same as `max-md:` (mobile): `--breakpoint-md: 901px` in
 * web/styles/tailwind.css. Change both together.
 */
export const MOBILE_QUERY = "(max-width: 900px)";

/**
 * The narrowest window that shows the rail's names (app-navigation/railNames.ts): the rail with names (232), the
 * sidebar (272), a room's chat (320) and its doc (260). The desktop app's `folders::WIDE_MIN_WINDOW`. Change both together.
 */
export const RAIL_NAMES_QUERY = "(min-width: 1084px)";
