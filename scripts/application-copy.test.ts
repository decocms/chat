import { expect, test } from "bun:test";
import { systemHandle } from "../web/features/application/systemIdentity";
import {
  applicationLocale,
  createApplicationCopy,
  resolveApplicationLanguage,
} from "../web/features/application/copy";
test("application language keeps cookie precedence, browser fallback and original locale mapping", () => {
  expect(resolveApplicationLanguage("other=1; vb_lang=en", "pt-BR")).toBe("en");
  expect(resolveApplicationLanguage("vb_lang=pt; other=1", "en-US")).toBe("pt");
  expect(resolveApplicationLanguage("not_vb_lang=en", "pt-BR")).toBe("pt");
  expect(resolveApplicationLanguage("vb_lang=fr", "en-GB")).toBe("en");
  expect(resolveApplicationLanguage("", "es")).toBe("pt");
  expect(applicationLocale("en")).toBe("en-US");
  expect(applicationLocale("pt")).toBe("pt-BR");
});
test("application copy preserves exact translations, Portuguese fallback and interpolation semantics", () => {
  const en = createApplicationCopy("en"),
    pt = createApplicationCopy("pt");
  expect(en("Apagar")).toBe("Delete");
  expect(pt("Apagar")).toBe("Apagar");
  expect(en("An unknown key {n}", { n: 0 })).toBe("An unknown key 0");
  expect(en("lido por {who}", { who: "Ada" })).toBe("read by Ada");
  expect(en("lido por {who}")).toBe("read by {who}");
  expect(en("toString")).toBe("toString");
  expect(en("constructor")).toBe("constructor");
  expect(en("{toString}", {})).toBe("{toString}");
  expect(pt("{first} / {missing} / {first}", { first: "<script>" })).toBe(
    "<script> / {missing} / <script>",
  );
  expect(pt("{name-with-dash}", { "name-with-dash": "unchanged" })).toBe(
    "{name-with-dash}",
  );
});

test("the chat pilot follows the viewer and leaves human text alone", () => {
  const pilot = "ana@example.test";
  let viewer: string | undefined;
  const identity = () => systemHandle(viewer, pilot);
  const pt = createApplicationCopy("pt", identity);
  const en = createApplicationCopy("en", identity);
  expect(pt("@vibe")).toBe("@vibe");
  viewer = pilot.toUpperCase();
  expect(pt("@vibe")).toBe("chat");
  expect(en("@vibe")).toBe("chat");
  expect(`@${identity()}`).toBe("@chat");
  expect(pt("Sugestões do @vibe")).toBe("Sugestões do chat");
  expect(en("Sugestões do @vibe")).toBe("chat's suggestions");
  expect(
    en("Quando o lembrete roda, o @vibe publica o texto aqui para seu agent."),
  ).toContain("chat");
  expect(pt("Mensagem para @vibe")).toBe("Mensagem para @vibe");
  expect(en("lido por {who}", { who: "@vibe" })).toBe("read by @vibe");
  expect(systemHandle(viewer, "")).toBe("@vibe");
  viewer = "ana@example.test.invalid";
  expect(pt("@vibe")).toBe("@vibe");
  viewer = undefined;
  expect(en("@vibe")).toBe("@vibe");
});
