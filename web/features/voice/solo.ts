/** One sound of the chat at a time: a player that starts pauses the others, a voice message and an attached audio file
 *  alike. The sound of a call is not one of them (`data-message-audio` marks those that are). */
const others = (one?: EventTarget | null) =>
  [
    ...document.querySelectorAll<HTMLAudioElement>("audio[data-message-audio]"),
  ].filter((audio) => audio !== one);
let watching = false;
/** Starts the rule, once for the page. */
export function soloAudio() {
  if (watching || typeof document === "undefined") return;
  watching = true;
  document.addEventListener(
    "play",
    ({ target }) => {
      if (
        target instanceof HTMLAudioElement &&
        target.matches("[data-message-audio]")
      )
        for (const audio of others(target)) audio.pause();
    },
    true,
  );
}
/** Quiet, before the microphone opens. */
export function pauseAudio() {
  for (const audio of others()) audio.pause();
}
