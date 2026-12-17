// 画面の質問を変えたあと、答え直しを取り込む。正解（labels, best, ok）には触らない。 npx tsx eval/persona/reanswer.ts <素材のフォルダー> <回答の頭文字>
import { createHash } from "node:crypto"; import { readFileSync, writeFileSync } from "node:fs"; import { CHIPS } from "../../src/shared/chips"; import { SLOT_BY_ID } from "../../src/shared/slots";
const [, , dir, k] = process.argv, f = new URL("./personas.json", import.meta.url), rows = JSON.parse(readFileSync(f, "utf8"));
const gold = () => createHash("sha256").update(JSON.stringify(rows.map((r: any) => [r.id, r.labels, r.best, r.ok]))).digest("hex").slice(0, 16), before = gold();
const ans = [1, 2].flatMap((h) => JSON.parse(readFileSync(`${dir}/answer/${k}${h}.json`, "utf8"))) as { id: number; chips: string[]; taps: Record<string, string> }[], ids = new Set(CHIPS.flatMap((g) => g.chips.map((c) => c.id)));
for (const r of rows) { const a = ans.find((x) => x.id === r.id)!; if (a.chips.some((c) => !ids.has(c)) || Object.entries(a.taps).some(([s, v]) => !SLOT_BY_ID.get(s)?.options.some((o) => o.id === v))) console.log("不備", r.id, JSON.stringify(a)); r.inputBefore ??= r.input; r.input = { chips: a.chips, taps: a.taps, text: r.input.text }; }
writeFileSync(f, JSON.stringify(rows, null, 1)); console.log(rows.length, "正解は同じ", before === gold(), before);
