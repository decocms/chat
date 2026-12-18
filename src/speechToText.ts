import "server-only";
import { requestBytes, RequestBytesError } from "./requestBytes";
import * as z from "zod/mini";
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
});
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
  return SttResult.parse({ ok: true, text: (output.text ?? "").trim() }); // raw-text: a transcription, not a message
}
