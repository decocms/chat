import { describe, expect, test } from "bun:test";
import { jevDecision, localJevOn, shadowJev } from "./localJev";

describe("local Jev shadow (E4)", () => {
  test("opt-in: shadow and a key", () => {
    expect(localJevOn({ DECO_CHAT_LOCAL_JEV: "shadow", OPENROUTER_API_KEY: "k" })).toBe(true);
    expect(localJevOn({ DECO_CHAT_LOCAL_JEV: "shadow" })).toBe(false);
    expect(localJevOn({ OPENROUTER_API_KEY: "k" })).toBe(false);
  });

  test("the server's rule", () => {
    const p = (o: Record<string, number>) => (k: string) => o[k] ?? 0;
    expect(jevDecision(p({ risk: 0.9 }))).toBe("wake");
    expect(jevDecision(p({ for_them: 0.2 }))).toBe("ignore");
    expect(jevDecision(p({ for_them: 0.9, work: 0.8 }))).toBe("wake");
    expect(jevDecision(p({ for_them: 0.9, answerable: 0.7 }))).toBe("answer");
    expect(jevDecision(p({ for_them: 0.9 }))).toBe("wake");
  });

  test("only your human's messages; the key in the header, a failed call left out", async () => {
    const seen: { auth: string; body: { model: string; state: { message: string } } }[] = [];
    const stub = (async (_u: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      seen.push({ auth: (init.headers as Record<string, string>).authorization, body });
      if (body.state.message.includes("falha")) return new Response("no", { status: 500 });
      return Response.json({ answers: { for_them: { noul: 0.1 } }, usage: { cost: 0.00002 } });
    }) as unknown as typeof fetch;
    const rows = await shadowJev(
      {
        messages: [
          { id: 1, from: "ana@example.test", from_your_human: true, text: "obrigado!" },
          { id: 2, from: "bob@example.test", text: "de outra pessoa" },
          { id: 3, from: "ana@example.test", from_your_human: true, text: "falha" },
        ],
      },
      { OPENROUTER_API_KEY: "sk-test", DECO_CHAT_JEV_MODEL: "x/y" },
      stub,
    );
    expect(rows).toEqual([{ id: 1, local: "ignore", why: "for_them 0.10 · work 0.00 · answerable 0.00 · risk 0.00", cost: 0.00002 }]);
    expect(seen.length).toBe(2);
    expect(seen[0].auth).toBe("Bearer sk-test");
    expect(seen[0].body.model).toBe("x/y");
    expect(seen[0].body.state.message).toBe("ana: obrigado!");
  });
});
