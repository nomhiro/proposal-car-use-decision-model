// 3系統の正解をまとめ、人物・回答と合わせて1つのファイルにする。ルールは PLAN.md。 npx tsx eval/persona/gold.ts <素材のフォルダー>
import { readFileSync, writeFileSync } from "node:fs"; import { CAR_BY_ID, NO_DRAFT } from "../../src/shared/cars"; import { CHIPS } from "../../src/shared/chips"; import { SLOT_BY_ID } from "../../src/shared/slots";
const dir = /gold\.ts$/.test(process.argv[1] ?? "") ? process.argv[2]! : "", read = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
type Label = { id: number; ranked: string[]; why: string }; type Ans = { id: number; chips: string[]; taps: Record<string, string>; text: string };
export function consensus(ls: string[][]) {
  const pt: Record<string, number> = {}, first: Record<string, number> = {}, n: Record<string, number> = {};
  for (const l of ls) l.slice(0, 3).forEach((c, i) => { pt[c] = (pt[c] ?? 0) + 3 - i; n[c] = (n[c] ?? 0) + 1; if (!i) first[c] = (first[c] ?? 0) + 1; });
  const key = (c: string) => pt[c]! * 10 + (first[c] ?? 0), max = Math.max(...Object.keys(pt).map(key)), best = Object.keys(pt).filter((c) => key(c) === max);
  return { best, ok: [...new Set([...best, ...Object.keys(n).filter((c) => n[c]! >= 2)])] };
}
if (dir) {
  const people = [1, 2, 3, 4].flatMap((k) => read(`author/a${k}.json`) as { id: number }[]), labels = ["x", "y", "z"].map((k) => [1, 2].flatMap((h) => read(`label/${k}${h}.json`) as Label[])), ans = [1, 2].flatMap((h) => read(`answer/r${h}.json`) as Ans[]);
  const chips = new Set(CHIPS.flatMap((g) => g.chips.map((c) => c.id))), bad: string[] = [];
  const rows = people.map((p) => {
    const ls = labels.map((l, i) => { const r = l.find((x) => x.id === p.id)?.ranked ?? []; if (!r.length || r.some((c) => c !== NO_DRAFT && !CAR_BY_ID.has(c))) bad.push(`${p.id} 正解${i} ${r}`); return r; });
    const a = ans.find((x) => x.id === p.id); if (!a || a.chips.some((c) => !chips.has(c)) || Object.entries(a.taps).some(([k, v]) => !SLOT_BY_ID.get(k)?.options.some((o) => o.id === v)) || a.text.length > 300) bad.push(`${p.id} 回答 ${JSON.stringify(a)?.slice(0, 200)}`);
    return { id: p.id, split: p.id % 2 ? "dev" : "test", persona: p, labels: ls, ...consensus(ls), input: { chips: a?.chips ?? [], taps: a?.taps ?? {}, text: a?.text ?? "" } };
  });
  console.log(rows.length, "人。不備", bad.length, bad.join("\n"));
  writeFileSync(new URL("./personas.json", import.meta.url), JSON.stringify(rows, null, 1));
}
