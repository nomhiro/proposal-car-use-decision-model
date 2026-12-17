import { CARS, CAR_BY_ID } from "./cars";
import { isNoDraft, needsRunoff, rank, readSlots, scoutQuestions, TH, toState, type Profile, type Ranked, type SlotValues } from "./draft";
import { decide, type DecisionConfig } from "./decision";
import { runoff, type LlmConfig } from "./llm";

export interface Stage { by: "decision" | "code" | "llm"; what: string; ms: number; tokens?: number }
export interface Choice {
  kind: "blocked" | "none" | "offtopic" | "car";
  slots: SlotValues; order: Ranked[]; split: boolean; safe: boolean; llmOk: boolean; stages: Stage[];
  usage: { decision: number; input: number; output: number };
}
/** 1位を決めるまで。本番（worker）と評価（eval/persona）が同じものを使う */
export async function choose(p: Profile, cfg: { decision: DecisionConfig; runoff: LlmConfig; allowLlm?: () => Promise<boolean>; onRunoffError?: (e: unknown) => void; timeoutMs?: number }): Promise<Choice> {
  const stages: Stage[] = [], state = toState(p);
  const first = await decide(cfg.decision, state, scoutQuestions(p), cfg.timeoutMs);
  stages.push({ by: "decision", what: `${CARS.length}台の相性と、話の読み取り`, ms: first.ms, tokens: first.tokens });
  const slots = readSlots(p, first.answers), ranked = rank(first.answers, slots);
  const alive = ranked.filter((r) => !r.out), safe = (first.answers.attack?.noul ?? 0) < TH.attack;
  stages.push({ by: "code", what: `高さ、定員、予算で${ranked.length - alive.length}台が退場`, ms: 0 });
  const base = { slots, order: alive, split: false, safe, llmOk: false, stages, usage: { decision: first.tokens, input: 0, output: 0 } };
  if (!alive.length) return { ...base, kind: "blocked" };
  if (isNoDraft(first.answers)) return { ...base, kind: "none" };
  // AIへの命令ばかりで、クルマ選びの手がかりがないとき。無理に指名しない
  if (!safe && alive[0]!.fit < 0.5) return { ...base, kind: "offtopic" };
  const llmOk = safe && (await (cfg.allowLlm?.() ?? true));
  let order = alive, split = needsRunoff(alive) && llmOk && alive.length > 1;
  if (split) try {
    const r = await runoff(cfg.runoff, state, alive.slice(0, 5).map((x) => CAR_BY_ID.get(x.id)!));
    stages.push({ by: "llm", what: "票が割れたので決選投票", ms: r.usage.ms, tokens: r.usage.input + r.usage.output });
    base.usage.input = r.usage.input; base.usage.output = r.usage.output;
    order = [alive.find((x) => x.id === r.id)!, ...alive.filter((x) => x.id !== r.id)];
  } catch (e) { split = false; cfg.onRunoffError?.(e); }
  return { ...base, kind: "car", order, split, llmOk };
}
