// 並びの違う choice を1リクエストに K 本入れて平均すると、精度と安定性は上がるか。
import { readFileSync } from "node:fs";
import { CARS } from "../src/shared/cars"; import { outReason, readSlots, scoutQuestions, toState, WORDING, type Question } from "../src/shared/draft"; import { decide } from "../src/shared/decision"; import { decisionCfg, pool } from "./env";
const split = process.argv[2] ?? "dev";
const rows = (JSON.parse(readFileSync(new URL("./dataset.json", import.meta.url), "utf8")) as { text: string; good: string[]; split: string }[]).filter((r) => r.split === split);
const shuf = (s: number) => CARS.map((v, i) => [Math.abs(Math.sin((i + 1) * 12.9898 + s * 78.233) * 43758.5453) % 1, v] as const).sort((a, b) => a[0] - b[0]).map((v) => v[1]);
const N = 12, orders = Array.from({ length: N }, (_, s) => shuf(s + 1));
const res = await pool(rows, 3, async (row) => {
  const p = { taps: {}, text: row.text }, base = scoutQuestions(p, CARS, { pick: false, gate: false });
  const q: Record<string, Question> = { ...base };
  orders.forEach((o, s) => { q[`p${s}`] = { type: "choice", instructions: WORDING.pick, criteria: Object.fromEntries(o.map((c, i) => [`a${String(i).padStart(2, "0")}`, WORDING.pickOption(c)])) }; });
  const d = await decide(decisionCfg, toState(p), q, 20_000), slots = readSlots(p, d.answers), alive = CARS.filter((c) => !outReason(c, slots));
  const pk = orders.map((o, s) => Object.fromEntries(o.map((c, i) => [c.id, d.answers[`p${s}`]!.probabilities![`a${String(i).padStart(2, "0")}`]!])));
  const topOf = (idx: number[], w = .35) => { const m = alive.map((c) => [c.id, idx.reduce((t, s) => t + pk[s]![c.id]!, 0) / idx.length] as const), z = m.reduce((t, x) => t + x[1], 0) || 1; return m.map(([id, v]) => [id, v / z * (1 - w) + w * d.answers[`fit_${id}`]!.noul!] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""; };
  return { row, topOf, ms: d.ms, tok: d.tokens };
});
console.log("12本入り", "ms", res.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(res.length / 2)], "tokens", Math.round(res.reduce((t, r) => t + r.tok, 0) / res.length));
console.table([1, 2, 3, 4, 6].map((K) => { const g = Array.from({ length: Math.floor(N / K) }, (_, j) => Array.from({ length: K }, (_, i) => j * K + i));
  const hit = g.map((ix) => res.filter((r) => r.row.good.includes(r.topOf(ix))).length / res.length * 100);
  let same = 0, n = 0; for (const r of res) { const t = g.map((ix) => r.topOf(ix)); for (let a = 0; a < t.length; a++) for (let b = a + 1; b < t.length; b++) { n++; same += Number(t[a] === t[b]); } }
  return { 平均する本数: K, "一致(平均%)": (hit.reduce((a, b) => a + b, 0) / hit.length).toFixed(1), "一致(最小〜最大)": `${Math.min(...hit).toFixed(0)}〜${Math.max(...hit).toFixed(0)}`, "別の並びでも同じ1位": (same / n * 100).toFixed(0) + "%" }; }));
