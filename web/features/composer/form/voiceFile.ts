const two = (value: number) => String(value).padStart(2, "0");
/** The name of a voice message's file, without its extension: "voz-2026-12-31-154210". */
export function voiceFileName(word: string, at = new Date()) {
  const day = [at.getFullYear(), two(at.getMonth() + 1), two(at.getDate())],
    time = [at.getHours(), at.getMinutes(), at.getSeconds()].map(two);
  return `${word}-${day.join("-")}-${time.join("")}`;
}
export const voiceExtension = (type: string) =>
  /mp4/.test(type) ? "m4a" : /ogg/.test(type) ? "ogg" : "webm";
