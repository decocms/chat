import "server-only";
import { requestBytes, RequestBytesError } from "./requestBytes";
import * as z from "zod/mini";
import { packStarts } from "../shared/voiceWords";
import { STT_AUDIO_MAX, SttResult, type SttQuery } from "../shared/schemas";
export const WHISPER_MODEL = "@cf/openai/whisper-large-v3-turbo";
/** Text to speech for the deco pager. Workers AI has no Portuguese voice yet; Jonas chose English (2026-12-18). */
export const TTS_MODEL = "@cf/deepgram/aura-2-en";
/** WAV, 16 kHz mono 16-bit: a small device plays it as it arrives, with no decoder. */
export const ttsInput = (text: string) => ({
  text,
  encoding: "linear16" as const,
  container: "wav" as const,
  sample_rate: 16000,
});
const WhisperOutput = z.object({
  text: z.optional(z.string().check(z.maxLength(65536))),
  // Only for the times: a strange segment gives a text with no times, never a failed transcription.
  segments: z.catch(
    z.optional(
      z.array(
        z.object({
          text: z.catch(z.optional(z.string()), undefined),
          start: z.catch(z.optional(z.number()), undefined),
          words: z.catch(
            z.optional(
              z.array(z.object({ word: z.string(), start: z.number() })),
            ),
            undefined,
          ),
        }),
      ),
    ),
    undefined,
  ),
});
/** When each word of `text` starts, in ms. The model cuts words its own way (" e", "-mail"), so a word of the text has
 *  the time of the piece that has its first letter. None when the pieces are not exactly the text. */
function wordStarts(
  text: string,
  pieces: readonly { word: string; start: number }[],
): number[] | undefined {
  const letters = pieces.flatMap(({ word, start }) =>
    Array.from(word.replace(/\s+/g, ""), (letter) => ({ letter, start })),
  );
  let at = 0;
  const starts: number[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const start = letters[at]?.start;
    for (const letter of word) if (letters[at++]?.letter !== letter) return;
    if (start === undefined || !(start >= 0)) return;
    starts.push(start * 1000);
  }
  return at === letters.length && starts.length ? starts : undefined;
}
type Segment = NonNullable<z.infer<typeof WhisperOutput>["segments"]>[number];
/** What a phrase of the model says, in pieces with a time: its words, or the whole phrase when its words have no good
 *  time. Then all its words have the time of the phrase, and the player marks them together. */
function pieces({ text = "", start, words = [] }: Segment) {
  const letters = (said: string) => said.replace(/\s+/g, "");
  if (
    words.length &&
    words.every((one) => one.start >= 0) &&
    (!text || letters(words.map((one) => one.word).join("")) === letters(text))
  )
    return words;
  return start === undefined ? [] : [{ word: text, start }];
}
export class SpeechAudioError extends Error {
  constructor() {
    super("audio empty or over 4 MB");
  }
}
/** Bound bytes while reading, including chunked bodies without Content-Length. */
export async function speechAudio(
  request: Request,
  maxBytes = STT_AUDIO_MAX,
): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return new Uint8Array(await requestBytes(request, maxBytes));
  } catch (error) {
    if (error instanceof RequestBytesError) throw new SpeechAudioError();
    throw error;
  }
}

function audioBase64(audio: Uint8Array) {
  // Complete three-byte groups keep padding confined to the final chunk and
  // bound argument count without importing Node types into the API project.
  let output = "";
  for (let at = 0; at < audio.length; at += 24576)
    output += btoa(String.fromCharCode(...audio.subarray(at, at + 24576)));
  return output;
}
function whisperInput(audio: Uint8Array, query: SttQuery) {
  return {
    audio: audioBase64(audio),
    language: (query.lang || "pt").slice(0, 5),
    initial_prompt: (query.prompt ?? "deco.chat").slice(0, 600),
    vad_filter: true,
  };
}
/** The Workers AI result is untrusted at runtime even when its SDK declaration is narrower. */
export async function transcribeSpeech(
  audio: Uint8Array,
  query: SttQuery,
  run: (input: ReturnType<typeof whisperInput>) => Promise<unknown>,
) {
  const output = WhisperOutput.parse(await run(whisperInput(audio, query)));
  const text = (output.text ?? "").trim(), // raw-text: a transcription, not a message
    starts = wordStarts(text, output.segments?.flatMap(pieces) ?? []);
  return SttResult.parse({
    ok: true,
    text,
    ...(starts ? { words: packStarts(starts) } : {}),
  });
}
