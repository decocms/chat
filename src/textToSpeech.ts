import "server-only";
import * as z from "zod/mini";
import type { TtsBody } from "../shared/schemas";

// The voice mode's cloud voice (decocms/chat-android, "Voz: natural"): text to speech through the Workers AI
// binding (`AI`), with no API key of our own. ElevenLabs is a partner model of the binding: Cloudflare bills it
// through AI Gateway (Unified Billing credits). Without credits the binding refuses (402, code 7007) and the route
// answers 503 "tts unavailable": the app then speaks with the phone's voice.
/** Eleven Flash v2.5: ~75 ms model latency, 32 languages with Portuguese, half the price of Multilingual v2. */
export const TTS_MODEL = "elevenlabs/eleven-flash-v2-5";
/** "Sarah", a premade ElevenLabs voice (warm, clear, calm) that every account has. TTS_VOICE replaces it. */
export const TTS_VOICE = "EXAVITQu4vr4xnSDxMaL";
/** MP3, 44.1 kHz, 64 kbit/s: every Android plays it, ~8 kB per second of speech. */
export const TTS_FORMAT = "mp3_44100_64";
/** USD per character, Cloudflare's list price for the model (https://developers.cloudflare.com/ai/models/). */
export const TTS_PRICE: Record<string, number> = {
  "elevenlabs/eleven-flash-v2-5": 0.00005,
  "elevenlabs/eleven-turbo-v2-5": 0.00005,
  "elevenlabs/eleven-multilingual-v2": 0.0001,
};
/** A model without a known price is recorded at the highest one, so the cost report does not hide it. */
export const ttsCost = (model: string, chars: number) =>
  chars * (TTS_PRICE[model] ?? Math.max(...Object.values(TTS_PRICE)));

/** The provider cannot be used on this account (no Unified Billing credits, no provider key): not a bad request. */
export class TtsUnavailableError extends Error {
  constructor(detail: string) {
    super(`tts unavailable: ${detail.slice(0, 160)}`);
  }
}
// 7007: "not eligible for unified billing and has no provider credentials" (402). 2009 / 2044: provider credentials.
const UNAVAILABLE =
  /\b(7007|2009|2044)\b|unified billing|provider credentials|payment required/i;
export const isUnavailable = (error: unknown) =>
  UNAVAILABLE.test(error instanceof Error ? error.message : String(error));

/** "pt-BR", "pt", "en-US" → ISO 639-1; anything else → none (the model detects the language). */
export function ttsLanguage(lang: string | undefined): string | undefined {
  const code = (lang ?? "").trim().slice(0, 2).toLowerCase();
  return /^[a-z]{2}$/.test(code) ? code : undefined;
}

export function ttsInput(body: TtsBody, voice: string) {
  const language_code = ttsLanguage(body.lang);
  return {
    text: body.text, // raw-text: the readout chunk to speak, not a stored message
    voice_id: voice,
    output_format: TTS_FORMAT,
    ...(language_code ? { language_code } : {}),
  };
}

const AudioOutput = z.object({ audio: z.string().check(z.minLength(1)) });
const Wrapped = z.object({ result: AudioOutput });

export type SpeechAudio = {
  body: ReadableStream<Uint8Array> | Uint8Array<ArrayBuffer>;
  type: string;
};

function base64Bytes(value: string) {
  const raw = atob(value.replace(/\s+/g, ""));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * The model's answer as audio. The catalog documents `{ audio: <URL of the file> }` (also seen wrapped in `result`);
 * a data: URL, bare base64 or raw bytes are taken too, since the binding's shape for partner models is young. A URL
 * is fetched and its body passed on as a stream, so the app gets the first bytes as soon as Cloudflare sends them.
 */
export async function speechAudio(
  output: unknown,
  get: (url: string) => Promise<Response>,
): Promise<SpeechAudio> {
  if (output instanceof Response) {
    if (!output.ok || !output.body)
      throw Error(`model audio HTTP ${output.status}`);
    return {
      body: output.body,
      type: output.headers.get("content-type") || "audio/mpeg",
    };
  }
  if (output instanceof ReadableStream)
    return { body: output, type: "audio/mpeg" };
  if (output instanceof ArrayBuffer)
    return { body: new Uint8Array(output), type: "audio/mpeg" };
  if (output instanceof Uint8Array)
    return { body: new Uint8Array(output), type: "audio/mpeg" };
  const parsed = AudioOutput.safeParse(output);
  const wrapped = parsed.success ? null : Wrapped.safeParse(output);
  const audio = parsed.success
    ? parsed.data.audio
    : wrapped?.success
      ? wrapped.data.result.audio
      : null;
  if (audio === null) throw Error("model answered without audio");
  if (/^https:\/\//i.test(audio)) {
    const response = await get(audio);
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => {});
      throw Error(`model audio HTTP ${response.status}`);
    }
    const type = response.headers.get("content-type") ?? "";
    return {
      body: response.body,
      type: type.startsWith("audio/") ? type : "audio/mpeg",
    };
  }
  const data = /^data:(audio\/[\w.+-]+);base64,(.*)$/is.exec(audio);
  if (data) return { body: base64Bytes(data[2]), type: data[1].toLowerCase() };
  if (/^[A-Za-z0-9+/=\s]+$/.test(audio))
    return { body: base64Bytes(audio), type: "audio/mpeg" };
  throw Error("model audio is not a URL or base64");
}

/** One call: the binding's run, a provider refusal turned into [TtsUnavailableError]. */
export async function synthesizeSpeech(
  body: TtsBody,
  voice: string,
  run: (input: ReturnType<typeof ttsInput>) => Promise<unknown>,
  get: (url: string) => Promise<Response>,
): Promise<SpeechAudio> {
  let output: unknown;
  try {
    output = await run(ttsInput(body, voice));
  } catch (error) {
    if (isUnavailable(error))
      throw new TtsUnavailableError(
        error instanceof Error ? error.message : String(error),
      );
    throw error;
  }
  return speechAudio(output, get);
}
