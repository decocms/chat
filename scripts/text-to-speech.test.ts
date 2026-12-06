import { expect, test } from "bun:test";
import {
  isUnavailable,
  speechAudio,
  synthesizeSpeech,
  ttsCost,
  ttsInput,
  ttsLanguage,
  TtsUnavailableError,
  TTS_FORMAT,
  TTS_MODEL,
} from "../src/textToSpeech";
import { modelPrice } from "../src/costs";

const bytes = async (body: ReadableStream<Uint8Array> | Uint8Array) => [
  ...new Uint8Array(await new Response(body).arrayBuffer()),
];
const noFetch = async (): Promise<Response> => {
  throw Error("unexpected fetch");
};

test("the model input: the voice, MP3, and the reply's language as ISO 639-1", () => {
  expect(ttsInput({ text: "Olá", lang: "pt-BR" }, "voice1")).toEqual({
    text: "Olá",
    voice_id: "voice1",
    output_format: TTS_FORMAT,
    language_code: "pt",
  });
  expect(ttsInput({ text: "Hi", lang: "en-US" }, "v").language_code).toBe("en");
  // No language, or one that is not a code: the model detects it.
  expect("language_code" in ttsInput({ text: "Hi" }, "v")).toBe(false);
  for (const lang of [undefined, "", "1x", "p"])
    expect(ttsLanguage(lang)).toBeUndefined();
});

test("the cost is per character at the model's list price; an unknown model costs the highest price", () => {
  expect(ttsCost(TTS_MODEL, 1000)).toBeCloseTo(0.05);
  expect(ttsCost("elevenlabs/eleven-multilingual-v2", 1000)).toBeCloseTo(0.1);
  expect(ttsCost("someone/new-tts", 1000)).toBeCloseTo(0.1);
  expect(modelPrice("tts")).toContain("Cloudflare");
  expect(modelPrice("classify")).toBe("custo real (OpenRouter)");
  expect(modelPrice("grade")).toBe("custo real (Jev)");
});

test("the documented answer, a URL to the audio, is fetched and streamed on", async () => {
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    return new Response(new Uint8Array([9, 8, 7]), {
      headers: { "content-type": "audio/mpeg" },
    });
  };
  const out = await speechAudio(
    { audio: "https://examples.aig.cloudflare.com/x.mp3" },
    get,
  );
  expect(asked).toEqual(["https://examples.aig.cloudflare.com/x.mp3"]);
  expect(out.type).toBe("audio/mpeg");
  expect(await bytes(out.body)).toEqual([9, 8, 7]);
  // The REST shape (`result.audio`) too; a non-audio content type is still served as MP3.
  const wrapped = await speechAudio(
    { result: { audio: "https://a.example/y" } },
    async () =>
      new Response(new Uint8Array([1]), {
        headers: { "content-type": "application/octet-stream" },
      }),
  );
  expect(wrapped.type).toBe("audio/mpeg");
});

test("base64, a data: URL and raw bytes are audio too; anything else is an error, never a plain-HTTP fetch", async () => {
  expect(
    await bytes((await speechAudio({ audio: "AQID" }, noFetch)).body),
  ).toEqual([1, 2, 3]);
  const data = await speechAudio(
    { audio: "data:audio/ogg;base64,AQID" },
    noFetch,
  );
  expect(data.type).toBe("audio/ogg");
  expect(await bytes(data.body)).toEqual([1, 2, 3]);
  expect(
    await bytes((await speechAudio(new Uint8Array([4]), noFetch)).body),
  ).toEqual([4]);
  expect(
    await bytes((await speechAudio(new Uint8Array([5]).buffer, noFetch)).body),
  ).toEqual([5]);
  for (const output of [
    null,
    {},
    { audio: "" },
    { audio: 3 },
    { audio: "http://plain.example/x.mp3" },
    { audio: "not audio!" },
  ])
    await expect(speechAudio(output, noFetch)).rejects.toThrow();
  await expect(
    speechAudio(
      { audio: "https://a.example/gone" },
      async () => new Response("no", { status: 404 }),
    ),
  ).rejects.toThrow("HTTP 404");
});

test("a provider refusal for billing or credentials becomes TtsUnavailableError; other errors stay", async () => {
  const body = { text: "oi", lang: "pt-BR" };
  for (const message of [
    "7007: This request is not eligible for unified billing and has no provider credentials",
    "AiError: 2009: Unauthorized",
    "Payment Required",
  ]) {
    expect(isUnavailable(Error(message))).toBe(true);
    await expect(
      synthesizeSpeech(
        body,
        "v",
        async () => {
          throw Error(message);
        },
        noFetch,
      ),
    ).rejects.toBeInstanceOf(TtsUnavailableError);
  }
  await expect(
    synthesizeSpeech(
      body,
      "v",
      async () => {
        throw Error("upstream timeout");
      },
      noFetch,
    ),
  ).rejects.not.toBeInstanceOf(TtsUnavailableError);
  let input: unknown;
  const ok = await synthesizeSpeech(
    body,
    "v",
    async (value) => {
      input = value;
      return { audio: "AQID" };
    },
    noFetch,
  );
  expect(input).toEqual({
    text: "oi",
    voice_id: "v",
    output_format: TTS_FORMAT,
    language_code: "pt",
  });
  expect(await bytes(ok.body)).toEqual([1, 2, 3]);
});
