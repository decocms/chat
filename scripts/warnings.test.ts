// The warnings standard (deco.chat thread eaf90a50): each failure reason maps to one line of the catalogue, never the
// server's text; one snackbar at a time with its own time; the connection's line after 2 s, until it is back, then
// "Conectado." for 2 s. A send error stays in the thread ("Não enviada"), not under the composer.
import { describe, expect, test } from "bun:test";
import { get } from "svelte/store";
import {
  CONN_DELAY_MS,
  SNACK_COPY,
  SNACK_MS,
  failureSnack,
  failureText,
  isRateLimited,
  snackIcon,
} from "../web/features/snackbar/model";
import { createSnackbar } from "../web/features/snackbar/store";
import {
  connectionDown,
  createConnectionNotice,
} from "../web/features/snackbar/connection";
import { createApplicationCopy } from "../web/features/application/copy";
import { composerError, composerLine } from "../web/features/composer/model";
import { retryable } from "../web/features/composer/outbox";
import { REFUSALS, refusalText } from "../web/features/snackbar/refusals";
import { createComposerDrafts } from "../web/features/composer/drafts";

/** A clock the test moves by hand. */
function fakeClock() {
  let now = 0,
    next = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    schedule(fn: () => void, ms: number) {
      timers.set(++next, { at: now + ms, fn });
      return next;
    },
    cancel(handle: unknown) {
      timers.delete(handle as number);
    },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, t]) => t.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = end;
    },
  };
}

describe("catalogue copy", () => {
  const pt = createApplicationCopy("pt");
  const en = createApplicationCopy("en");
  test("each line, in Portuguese and English, as approved", () => {
    expect(Object.values(SNACK_COPY).map((key) => [pt(key), en(key)])).toEqual([
      ["Sem conexão. Reconectando…", "No connection. Reconnecting…"],
      ["Conectado.", "Connected."],
      ["Resposta não enviada.", "Answer not sent."],
      [
        "Muitas tentativas. Aguarde um pouco.",
        "Too many tries. Wait a moment.",
      ],
      ["Não deu certo.", "That didn't work."],
    ]);
    expect([pt("Não enviada"), en("Não enviada")]).toEqual([
      "Não enviada",
      "Not sent",
    ]);
    expect(en("Tentar de novo")).toBe("Try again");
    expect(en("Apagar")).toBe("Delete");
    expect(en("Fechar")).toBe("Close");
  });
  test("times and icons", () => {
    expect(SNACK_MS).toEqual({
      conn: null,
      back: 2000,
      answer: 8000,
      rate: 4000,
      generic: 8000,
    });
    expect(CONN_DELAY_MS).toBe(2000);
    expect(snackIcon("conn")).toBe("wifi-off");
    expect(snackIcon("rate")).toBe("info-circle");
  });
});

describe("reason -> copy", () => {
  test("too many is `rate`, in any shape", () => {
    for (const reason of [
      "rate limited",
      "rate limited: wait a few seconds",
      "429 Too Many Requests",
      "HTTP 429",
      "muitas chamadas no último minuto",
      { status: 429, message: "anything" },
      new Error("Too Many Requests"),
      { ok: false, error: "rate limited" },
    ])
      expect(failureSnack(reason)).toBe("rate");
  });
  test("anything else is the action's own line, never the server's text", () => {
    for (const reason of [
      "internal error",
      "offline",
      "disconnected",
      new Error("sala: internal error"),
      { status: 500 },
      undefined,
      "HTTP 4290",
    ]) {
      expect(isRateLimited(reason)).toBe(false);
      expect(failureSnack(reason)).toBe("generic");
      expect(failureSnack(reason, "answer")).toBe("answer");
      expect(failureText(reason)).toBe("Não deu certo.");
    }
  });
  test("the composer never shows a raw reason", () => {
    const t = createApplicationCopy("en");
    expect(composerError("internal error", t)).toBe("That didn't work.");
    expect(composerError("offline", t)).toBe("That didn't work.");
    expect(composerError("rate limited", t)).toBe(
      "Too many tries. Wait a moment.",
    );
    // A known reason keeps its own line.
    expect(composerError("attachments-limit", t)).toBe(
      t("Anexe no máximo 10 arquivos por mensagem."),
    );
  });
  test("offline is no line under the composer; a send error stays in the thread", () => {
    expect(composerLine("offline")).toBe(false);
    expect(composerLine("")).toBe(false);
    expect(composerLine("attachments-limit")).toBe(true);
    // No refusal goes back to the box, the secret filter's neither: it stays in the thread, to retry or delete.
    expect(retryable("blocked: an API key")).toBe(false);
  });
});

describe("known refusals", () => {
  test("each known reason has its own short, translated sentence", () => {
    const en = createApplicationCopy("en");
    const pt = createApplicationCopy("pt");
    for (const [server, copy] of REFUSALS) {
      expect(refusalText(server)).toBe(copy);
      // One short sentence: a capital first, a period last, no colon, at most ~11 words.
      expect(copy).toMatch(/^[A-ZÀ-Ú][^:]*\.$/);
      expect(copy.split(" ").length).toBeLessThanOrEqual(11);
      expect(pt(copy)).toBe(copy);
      expect(en(copy)).not.toBe(copy);
      expect(en(copy)).toMatch(/^[A-Z][^:]*\.$/);
    }
  });
  test("the server's text, with its detail, maps to the sentence", () => {
    expect(
      failureText(
        "you can delete only your own messages and the ones of your own agents",
      ),
    ).toBe("Você só pode apagar suas mensagens e as dos seus agents.");
    expect(failureText("only its author can edit a message")).toBe(
      "Você só pode editar suas próprias mensagens.",
    );
    expect(failureText('unknown thread t9; use "main" or a thread id')).toBe(
      "Esta thread não existe mais.",
    );
    expect(failureText("empty message: to remove it, delete it")).toBe(
      "Para tirar o texto, apague a mensagem.",
    );
    expect(failureText("empty message")).toBe("A mensagem está vazia.");
    expect(
      failureText({ error: "this room is archived: restore it to write" }),
    ).toBe("Esta sala está arquivada.");
    expect(failureText(new Error("20 pins max: unpin one first"))).toBe(
      "Já são 20 fixados, o máximo.",
    );
    // An answer refused for a known reason says it; else the answer's own line.
    expect(failureText("unknown message", "answer")).toBe(
      "Essa mensagem não existe mais.",
    );
    expect(failureText("internal error", "answer")).toBe(
      "Resposta não enviada.",
    );
  });
  test("an unknown reason is Não deu certo., never the server's text", () => {
    for (const reason of [
      "internal error",
      "server error",
      "x: unknown thread",
      "",
      undefined,
    ])
      expect(refusalText(reason)).toBeUndefined();
    const en = createApplicationCopy("en");
    expect(composerError("only its author can edit a message", en)).toBe(
      "You can only edit your own messages.",
    );
    expect(composerError("weird new reason", en)).toBe("That didn't work.");
  });
  test("a snackbar with a known refusal has its sentence and no Tentar de novo", () => {
    const clock = fakeClock();
    const bar = createSnackbar(clock);
    bar.show("answer", () => {}, refusalText("unknown message"));
    expect(bar.current()).toMatchObject({
      kind: "answer",
      text: "Essa mensagem não existe mais.",
    });
    expect(bar.current()?.retry).toBeUndefined();
  });
});

describe("snackbar", () => {
  test("one at a time, the newest replaces, each with its own time", () => {
    const clock = fakeClock();
    const bar = createSnackbar(clock);
    bar.show("answer", () => {});
    expect(bar.current()?.kind).toBe("answer");
    clock.advance(3000);
    bar.show("rate", () => {});
    // "Muitas tentativas." never has a button.
    expect(bar.current()).toMatchObject({ kind: "rate" });
    expect(bar.current()?.retry).toBeUndefined();
    clock.advance(3999);
    expect(bar.current()?.kind).toBe("rate");
    clock.advance(1);
    expect(bar.current()).toBeNull();
  });
  test("Tentar de novo closes it and repeats the action", () => {
    const clock = fakeClock();
    const bar = createSnackbar(clock);
    let runs = 0;
    bar.show("generic", () => runs++);
    bar.retry();
    expect(runs).toBe(1);
    expect(bar.current()).toBeNull();
  });
});

describe("connection snackbar", () => {
  test("down: browser offline, or the socket that was open is not open", () => {
    expect(connectionDown("connecting", false, true)).toBe(false);
    expect(connectionDown("unknown", false, true)).toBe(false);
    expect(connectionDown("open", true, true)).toBe(false);
    expect(connectionDown("closed", true, true)).toBe(true);
    expect(connectionDown("connecting", true, true)).toBe(true);
    expect(connectionDown("open", true, false)).toBe(true);
  });
  test("a drop under 2 s shows nothing", () => {
    const clock = fakeClock();
    const bar = createSnackbar(clock);
    const notice = createConnectionNotice({
      snackbar: bar,
      reconnect: () => {},
      clock,
    });
    notice.update(true);
    clock.advance(1999);
    notice.update(false);
    clock.advance(5000);
    expect(bar.current()).toBeNull();
  });
  test("after 2 s it stays until back, then Conectado. for 2 s", () => {
    const clock = fakeClock();
    const bar = createSnackbar(clock);
    let reconnects = 0;
    const notice = createConnectionNotice({
      snackbar: bar,
      reconnect: () => reconnects++,
      clock,
    });
    notice.update(true);
    clock.advance(2000);
    expect(bar.current()?.kind).toBe("conn");
    clock.advance(60_000);
    expect(bar.current()?.kind).toBe("conn");
    // Tentar de novo connects now; still down: the line stays.
    bar.retry();
    expect(reconnects).toBe(1);
    expect(bar.current()?.kind).toBe("conn");
    notice.update(false);
    expect(bar.current()?.kind).toBe("back");
    expect(bar.current()?.retry).toBeUndefined();
    clock.advance(2000);
    expect(bar.current()).toBeNull();
  });
  test("a newer snackbar is not covered by Conectado.", () => {
    const clock = fakeClock();
    const bar = createSnackbar(clock);
    const notice = createConnectionNotice({
      snackbar: bar,
      reconnect: () => {},
      clock,
    });
    notice.update(true);
    clock.advance(2000);
    bar.show("answer", () => {});
    notice.update(false);
    expect(bar.current()?.kind).toBe("answer");
  });
});

describe("a refused send", () => {
  /** The composer of a room whose every `msg` the room refuses with `error`. */
  async function refusedSend(error: string, typedAfter = "") {
    const drafts = createComposerDrafts();
    const entry = drafts.entry({
      account: "me@x",
      roomId: "r1",
      thread: "main",
    });
    const room = {
      id: "r1",
      me: "me@x",
      members: ["me@x"],
      messages: [],
      origins: [],
      polls: {},
      epics: [],
    } as unknown as Parameters<typeof entry.sync>[0];
    const request = (async () => ({
      ok: false,
      error,
    })) as unknown as Parameters<typeof entry.sync>[1];
    entry.sync(room, request, (async () => ({})) as never, true);
    entry.edit("hello");
    const sending = entry.submit();
    if (typedAfter) entry.edit(typedAfter);
    await sending;
    await new Promise((r) => setTimeout(r, 0));
    const s = get(entry.state);
    const outbox = get(entry.outbox);
    drafts.dispose();
    return { s, outbox };
  }
  for (const error of [
    "blocked: looks like a secret (API key)",
    "this room is archived: restore it to write",
    "internal error",
  ])
    test(`stays in the thread as Não enviada, the composer as it is: ${error}`, async () => {
      // The box empty after the send: nothing comes back to it, and no red line under it.
      const { s, outbox } = await refusedSend(error);
      expect(s.text).toBe("");
      expect(s.error).toBe("");
      expect(composerLine(s.error)).toBe(false);
      expect(outbox).toHaveLength(1);
      expect(outbox[0]).toMatchObject({
        status: "failed",
        error,
        text: "hello",
      });
    });
  test("what the person typed after the send stays in the box", async () => {
    const { s, outbox } = await refusedSend("internal error", "next one");
    expect(s.text).toBe("next one");
    expect(s.error).toBe("");
    expect(outbox[0].status).toBe("failed");
  });
  test("the row's hint is the known sentence, never the server's text", () => {
    expect(refusalText("blocked: looks like a secret (API key)")).toBe(
      "Segredos não entram na sala.",
    );
    expect(refusalText("internal error")).toBeUndefined();
  });
});
