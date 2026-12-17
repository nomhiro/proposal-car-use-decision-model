// ペルソナ評価。本番と同じ choose() で1位を決めて採点する。 npx tsx eval/persona/run.ts dev|test [--tag 名前] [--input tap|text|both] [-v]
// テスト用の -v は最終案を決めるまで使わない（PLAN.md）
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { NO_DRAFT } from "../../src/shared/cars"; import { chipText } from "../../src/shared/chips"; import type { SlotValues } from "../../src/shared/draft"; import { choose } from "../../src/shared/flow"; import { decisionCfg, pool, sol } from "../env"; import { consensus } from "./gold";
export interface Row { id: number; split: string; persona: Record<string, unknown>; labels: string[][]; best: string[]; ok: string[]; input: { chips: string[]; taps: SlotValues; text: string } }
const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]!; };
const split = process.argv[2] ?? "dev", tag = arg("--tag", "base"), inputs = arg("--input", "tap,text").split(","), v = process.argv.includes("-v"), reps = Number(arg("--reps", "1"));
const rows = (JSON.parse(readFileSync(new URL("./personas.json", import.meta.url), "utf8")) as Row[]).filter((r) => r.split === split);
const pct = (n: number, d = rows.length) => `${(n / d * 100).toFixed(1)}%`, med = (x: number[], q = .5) => [...x].sort((a, b) => a - b)[Math.floor((x.length - 1) * q)]!;
const profile = (r: Row, kind: string) => ({ taps: kind === "text" ? {} : r.input.taps, text: [kind === "text" ? "" : chipText(new Set(r.input.chips)), kind === "tap" ? "" : r.input.text].filter(Boolean).join("\n") });
const table: object[] = [], saved: Record<string, unknown> = {};
// 目安: 正解を付けた1人ひとりを、残り2人から作った正解で採点する
const loo = rows.flatMap((r) => r.labels.map((l, i) => { const g = consensus(r.labels.filter((_, j) => j !== i)), either = new Set(r.labels.filter((_, j) => j !== i).flat()); return { best: g.best.includes(l[0]!), ok: g.ok.includes(l[0]!), either: either.has(l[0]!), pair: r.labels.filter((_, j) => j !== i && r.labels[j]![0] === l[0]).length / 2 }; }));
console.log(`${split} ${rows.length}人。目安: 残り2人の正解と一致 ${pct(loo.filter((x) => x.best).length, loo.length)}、許容に入る ${pct(loo.filter((x) => x.ok).length, loo.length)}、残り2人のどちらかの候補に入る ${pct(loo.filter((x) => x.either).length, loo.length)}、2人の1位どうしの一致 ${pct(loo.reduce((t, x) => t + x.pair, 0), loo.length)}、正解が見送り ${rows.filter((r) => r.best.includes(NO_DRAFT)).length}人`);
for (const kind of inputs) for (let k = 0; k < reps; k++) {
  const res = await pool(rows, 4, async (r) => {
    const t = Date.now(), c = await choose(profile(r, kind), { decision: decisionCfg, runoff: { ...sol, effort: "low" }, timeoutMs: 15_000, onRunoffError: (e) => console.error("決選投票の失敗", String(e).slice(0, 120)) });
    const pick = c.kind === "car" ? c.order[0]!.id : c.kind === "none" ? NO_DRAFT : c.kind;
    return { id: r.id, pick, ms: Date.now() - t, split: c.split, usd: (c.usage.decision * .042 + c.usage.input * 2 + c.usage.output * 10) / 1e6, slots: c.slots, top: c.order.slice(0, 8).map((x) => `${x.id} ${x.fit.toFixed(2)}/${x.pick.toFixed(2)}`) };
  });
  const at = (r: Row) => res.find((x) => x.id === r.id)!;
  table.push({ 入力: kind, 最も合うと一致: pct(rows.filter((r) => r.best.includes(at(r).pick)).length), 許容に入る: pct(rows.filter((r) => r.ok.includes(at(r).pick)).length), 誰かの候補に入る: pct(rows.filter((r) => r.labels.flat().includes(at(r).pick)).length),
    "見送りの誤り": rows.filter((r) => at(r).pick === NO_DRAFT && !r.ok.includes(NO_DRAFT)).length, "見送り漏れ": rows.filter((r) => r.best.includes(NO_DRAFT) && at(r).pick !== NO_DRAFT).length, 全車退場: res.filter((x) => x.pick === "blocked").length,
    決選投票: res.filter((x) => x.split).length, 中央値ms: med(res.map((x) => x.ms)), "千回ドル": (res.reduce((t, x) => t + x.usd, 0) / res.length * 1000).toFixed(2) });
  saved[k ? `${kind}${k}` : kind] = res;
  if (v) for (const r of rows) if (!r.ok.includes(at(r).pick)) console.log(`×${r.id} [${kind}] 判定 ${at(r).pick} 正解 ${r.best} 許容 ${r.ok} | 上位 ${at(r).top.slice(0, 5).join(", ")} | ${JSON.stringify(at(r).slots)} | ${profile(r, kind).text.replaceAll("\n", " ").slice(0, 320)}`);
}
console.table(table);
mkdirSync(new URL("../out/", import.meta.url), { recursive: true });
writeFileSync(new URL(`../out/persona-${split}-${tag}.json`, import.meta.url), JSON.stringify(saved, null, 1));
