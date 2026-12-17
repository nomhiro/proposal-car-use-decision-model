// 同じ結果を、sol が付けた正解と Claude が目隠しで付けた正解の両方で採点する。 npx tsx eval/rescore.ts
import { readFileSync } from "node:fs";
const L = JSON.parse(readFileSync(new URL("./labels-claude.json", import.meta.url), "utf8")) as Record<string, string[]>;
const res = JSON.parse(readFileSync(new URL("./out/test.json", import.meta.url), "utf8")) as { row: { id: number; good: string[] }; out: Record<string, { id: string; llm?: boolean }> }[];
const pct = (n: number, d = res.length) => `${(n / d * 100).toFixed(1)}%`;
console.table(Object.keys(res[0]!.out).map((k) => ({ 構成: k, "solの正解": pct(res.filter((r) => r.row.good.includes(r.out[k]!.id)).length), "Claudeの正解(5台まで)": pct(res.filter((r) => L[r.row.id]!.includes(r.out[k]!.id)).length), "Claudeの1〜3位": pct(res.filter((r) => L[r.row.id]!.slice(0, 3).includes(r.out[k]!.id)).length), "Claudeの1位": pct(res.filter((r) => L[r.row.id]![0] === r.out[k]!.id).length) })));
console.log("solの正解とClaudeの正解が1台以上重なる人", pct(res.filter((r) => L[r.row.id]!.some((x) => r.row.good.includes(x))).length));
const A = "Decision+コード", h = res.filter((r) => r.out["Decision+コード+決選投票(gpt-6-luna)"]!.llm), e = res.filter((r) => !h.includes(r));
for (const [n, g] of [["迷った人", h], ["迷わなかった人", e]] as const) console.log(n, g.length, Object.fromEntries([A, A + "+決選投票(gpt-6-luna)", A + "+決選投票(gpt-6.2-sol)"].map((k) => [k, pct(g.filter((r) => L[r.row.id]!.includes(r.out[k]!.id)).length, g.length)])));
