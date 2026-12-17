// 選択肢の並び順を変えると choice の1位は変わるか。
// criteria はサービス側でキー順に並べ直されるらしく、オブジェクトの順番を変えても結果は完全に同じになる。
// そこで、キー名（a00, a01…）を付け替えて、本当に並びを変えた場合も測る。
import { readFileSync } from "node:fs";
import { CARS } from "../src/shared/cars"; import { scoutQuestions, WORDING } from "../src/shared/draft"; import { decide } from "../src/shared/decision"; import { decisionCfg, pool } from "./env";
const rows = (JSON.parse(readFileSync(new URL("./dataset.json", import.meta.url), "utf8")) as { text: string; good: string[] }[]).slice(0, 40);
const top = (p: Record<string, number>) => Object.entries(p).sort((a, b) => b[1] - a[1])[0]!;
const run = async (t: string, cars: typeof CARS) => { const p = { taps: {}, text: t }; const q = { ...scoutQuestions(p, cars, { pick: false, gate: false }), pick: { type: "choice" as const, instructions: WORDING.pick, criteria: Object.fromEntries(cars.map((c) => [c.id, WORDING.pickOption(c)])) } }; return (await decide(decisionCfg, t, q, 15_000)).answers; };
const renamed = async (t: string, cars: typeof CARS) => {
  const ids = cars.map((c, i) => [`a${String(i).padStart(2, "0")}`, c] as const);
  const q = { type: "choice" as const, instructions: WORDING.pick, criteria: Object.fromEntries(cars.map((c) => [c.id, WORDING.pickOption(c)])) as Record<string, string> };
  const a = (await decide(decisionCfg, t, { pick: { ...q, criteria: Object.fromEntries(ids.map(([k, c]) => [k, q.criteria[c.id]!])) } }, 15_000)).answers.pick!.probabilities!;
  return Object.fromEntries(ids.map(([k, c]) => [c.id, a[k]!]));
};
const shuf = <T,>(x: T[], s: number) => x.map((v, i) => [Math.sin((i + 1) * 999 * s) % 1, v] as const).sort((a, b) => a[0] - b[0]).map((v) => v[1]);
const r = await pool(rows, 4, async (row) => {
  const [a, b, c, d] = [await run(row.text, CARS), await run(row.text, CARS), await run(row.text, shuf(CARS, 1)), await run(row.text, shuf(CARS, 2))];
  const diff = Math.max(...CARS.map((x) => Math.abs(a![`fit_${x.id}`]!.noul! - c![`fit_${x.id}`]!.noul!)));
  const t = [a, b, c, d].map((x) => top(x!.pick!.probabilities!));
  const k = [await renamed(row.text, CARS), await renamed(row.text, shuf(CARS, 1)), await renamed(row.text, shuf(CARS, 2))].map(top);
  return { hit: k.map((x) => row.good.includes(x[0])), k: k[0]![0] === k[1]![0] && k[0]![0] === k[2]![0], kconf: k[0]![1], same: t[0]![0] === t[1]![0], s1: t[0]![0] === t[2]![0], s2: t[0]![0] === t[3]![0], conf: t[0]![1], diff };
});
const pct = (f: (x: (typeof r)[0]) => boolean, x = r) => `${(x.filter(f).length / x.length * 100).toFixed(0)}% (${x.length}件)`;
console.log({ "同じ入力で1位が同じ": pct((x) => x.same), "並べ替えても1位が同じ": pct((x) => x.s1 && x.s2), "うち確率0.8以上": pct((x) => x.s1 && x.s2, r.filter((x) => x.conf >= .8)), "うち確率0.5未満": pct((x) => x.s1 && x.s2, r.filter((x) => x.conf < .5)), "キーを付け替えて並べ替えても1位が同じ": pct((x) => x.k), "うち確率0.8以上 ": pct((x) => x.k, r.filter((x) => x.kconf >= .8)), "うち確率0.5未満 ": pct((x) => x.k, r.filter((x) => x.kconf < .5)), "並びごとの参照との一致": [0, 1, 2].map((i) => pct((x) => x.hit[i]!)), "noulの最大のずれ(中央値)": r.map((x) => x.diff).sort((a, b) => a - b)[20] });
