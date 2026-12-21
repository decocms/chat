// The warnings standard (deco.chat thread eaf90a50): each failure reason maps to one line of the catalogue, never the
// server's text; one snackbar at a time with its own time; the connection's line after 2 s, until it is back, then
// "Conectado." for 2 s. A send error stays in the thread ("Não enviada"), not under the composer.
import { describe, expect, test } from "bun:test";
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
import { backToBox } from "../web/features/composer/outbox";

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
    // Only the secret filter sends the text back to the box: it must change before it can go.
    expect(backToBox("blocked: an API key")).toBe(true);
    for (const error of [
      "offline",
      "internal error",
      "invalid command",
      "unknown thread",
      "rate limited",
      undefined,
    ])
      expect(backToBox(error)).toBe(false);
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
