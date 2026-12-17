import type { Answers, Question } from "./draft";
export interface DecisionConfig { endpoint: string; key: string; deployment: string }
export interface DecisionResult { answers: Answers; tokens: number; ms: number }

/** Microsoft-Decision-1.1 を呼ぶ。429 と 5xx だけ1回やり直す */
export async function decide(cfg: DecisionConfig, state: string | object, questions: Record<string, Question>, timeoutMs = 4000): Promise<DecisionResult> {
  const t = Date.now();
  for (let i = 0; ; i++) {
    const res = await fetch(`${cfg.endpoint}/providers/microsoft/v1/systemone`, {
      method: "POST", headers: { "api-key": cfg.key, "content-type": "application/json" },
      body: JSON.stringify({ model: cfg.deployment, state, questions }), signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) {
      const j = (await res.json()) as { answers: Answers; usage?: { input_tokens?: number } };
      return { answers: j.answers, tokens: j.usage?.input_tokens ?? 0, ms: Date.now() - t };
    }
    await res.body?.cancel();
    if (i >= 1 || (res.status !== 429 && res.status < 500)) throw new Error(`decision ${res.status}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
