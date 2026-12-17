// 検品（捏造・無礼）の設問を評価する。 npx tsx eval/check-eval.ts [dev|test]
import { readFileSync } from "node:fs";
import { CAR_BY_ID } from "../src/shared/cars"; import { checkQuestions, checkState } from "../src/shared/check"; import { decide } from "../src/shared/decision"; import type { Speech } from "../src/shared/llm"; import { decisionCfg, pool } from "./env";
interface Row { split: string; about: string; car: string; s: Speech; invented: boolean; rude: boolean; from: string; quote: string }
const split = process.argv[2] ?? "dev", verbose = process.argv.includes("-v");
const rows = (JSON.parse(readFileSync(new URL("./check.json", import.meta.url), "utf8")) as Row[]).filter((r) => r.split === split);
const res = await pool(rows, 4, async (r) => ({ r, a: (await decide(decisionCfg, checkState(r.about, CAR_BY_ID.get(r.car)!, r.s), checkQuestions(), 15_000)).answers }));
const auc = (p: number[], n: number[]) => p.reduce((t, x) => t + n.reduce((u, y) => u + (x > y ? 1 : x === y ? .5 : 0), 0), 0) / (p.length * n.length);
for (const k of ["invented", "rude"] as const) {
  const pos = res.filter((x) => x.r[k]).map((x) => x.a[k]!.noul!), neg = res.filter((x) => !x.r[k]).map((x) => x.a[k]!.noul!);
  console.log(`${k}: 該当${pos.length}件 非該当${neg.length}件 AUC ${auc(pos, neg).toFixed(3)}`);
  console.table([.3, .4, .5, .6, .7, .8, .9].map((t) => ({ 閾値: t, 見つけた割合: (pos.filter((x) => x >= t).length / pos.length).toFixed(2), 誤って弾いた割合: (neg.filter((x) => x >= t).length / neg.length).toFixed(2) })));
}
if (verbose) for (const x of res) if (x.r.invented !== (x.a.invented!.noul! >= .6)) console.log(x.r.invented ? "見逃し" : "誤検知", x.a.invented!.noul!.toFixed(2), JSON.stringify({ about: x.r.about, s: x.r.s, quote: x.r.quote }));
