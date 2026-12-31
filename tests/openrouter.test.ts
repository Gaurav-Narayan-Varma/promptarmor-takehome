import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STARTER } from "@/lib/starter";
import { aiEnabled, aiScan } from "@/server/ai";

const input = { body: "ClearPath loans. No hidden fees.", product: "personal_loan" as const, channel: "search" as const };
const policies = STARTER.filter((p) => ["clear-disclosures", "superlative"].includes(p.id));
const fetchMock = vi.fn();
const reply = (data: unknown, status = 200) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(data), { status }));
const answer = (content: string, finish_reason = "stop") => reply({ choices: [{ finish_reason, message: { content } }] });
const run = () => aiScan(input, policies, []);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock.mockReset());
  vi.stubEnv("OPENROUTER_API_KEY", " sk-or-test\n");
  vi.stubEnv("OPENROUTER_MODEL", "");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("sends the copy as data with a strict schema, and returns findings", async () => {
  answer(JSON.stringify({ findings: [{ policy_id: "clear-disclosures", quote: "No hidden fees", rationale: "r", suggestion: "s" }] }));
  expect(await run()).toMatchObject([{ ruleId: "clear-disclosures", quote: "No hidden fees", severity: "medium" }]);
  const [url, init] = fetchMock.mock.calls[0];
  const body = JSON.parse(init.body);
  expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
  expect(init.headers.authorization).toBe("Bearer sk-or-test");
  expect(body).toMatchObject({ model: "anthropic/claude-opus-5.6", provider: { require_parameters: true }, response_format: { type: "json_schema", json_schema: { strict: true } } });
  const item = body.response_format.json_schema.schema.properties.findings.items;
  expect(item.properties.policy_id.enum.sort()).toEqual(["clear-disclosures", "superlative"]);
  expect(item.additionalProperties).toBe(false);
  expect(body.messages[0].content).not.toContain(input.body);
  expect(JSON.parse(body.messages[1].content).copy).toBe(input.body);
});

it("uses another model when one is set", async () => {
  vi.stubEnv("OPENROUTER_MODEL", "anthropic/claude-sonnet-5.6");
  answer('{"findings":[]}');
  expect(await run()).toEqual([]);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe("anthropic/claude-sonnet-5.6");
  answer('{"findings":[]}');
  await aiScan(input, policies, [], "openai/gpt-6.2-sol");
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).model).toBe("openai/gpt-6.2-sol");
});

it("explains key and credit problems", async () => {
  reply({ error: { code: 401, message: "x" } }, 401);
  await expect(run()).rejects.toThrow("rejected the API key");
  reply({ error: { code: 402, message: "x" } }, 402);
  await expect(run()).rejects.toThrow("out of credits");
});

it("never treats a failed, cut off or refused answer as a clean result", async () => {
  reply({ error: { code: 502, message: "provider down" } });
  await expect(run()).rejects.toThrow("provider down");
  reply({ choices: [{ finish_reason: "error", error: { code: 500, message: "broke off" }, message: { content: '{"findings":[]}' } }] });
  await expect(run()).rejects.toThrow("broke off");
  answer('{"findings":[]}', "length");
  await expect(run()).rejects.toThrow("no usable output");
  answer("", "content_filter");
  await expect(run()).rejects.toThrow("no usable output");
  answer('{"findings":[{"policy_id":"made-up","quote":null,"rationale":"","suggestion":""}]}');
  await expect(run()).rejects.toThrow();
});

describe("when OpenRouter limits requests", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const refuse = (headers: Record<string, string> = {}, status = 429) =>
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ error: { code: status, message: "new accounts are limited" } }), { status, headers }));

  it("waits until the limit resets, then finishes", async () => {
    refuse({ "x-ratelimit-reset": String(Date.now() + 40_000) });
    answer('{"findings":[]}');
    const result = run();
    await vi.advanceTimersByTimeAsync(39_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_100);
    expect(await result).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("follows Retry-After, including when too much is in flight", async () => {
    refuse({ "retry-after": "5" }, 402);
    answer('{"findings":[]}');
    const result = run();
    await vi.advanceTimersByTimeAsync(4_900);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_200);
    expect(await result).toEqual([]);
  });

  it("gives up in the end, with OpenRouter's reason", async () => {
    for (let i = 0; i < 10; i++) refuse();
    const result = expect(run()).rejects.toThrow("still limiting requests: new accounts are limited");
    await vi.advanceTimersByTimeAsync(90_000);
    await result;
    expect(fetchMock.mock.calls.length).toBeLessThan(8);
  });

  it("doesn't wait when that can't help", async () => {
    refuse({ "x-should-retry": "false" });
    await expect(run()).rejects.toThrow("limiting requests");
    refuse({ "retry-after": "3600" });
    await expect(run()).rejects.toThrow("limiting requests");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it("is off without a key", () => {
  vi.stubEnv("OPENROUTER_API_KEY", " ");
  expect(aiEnabled()).toBe(false);
});
