// 正解ラベルを作ったあとに退場条件（中古の月額）が変わった。今の条件で退場になる車がラベルに残っていないか数える。 npx tsx eval/labels-stale.ts
import { readFileSync } from "node:fs"; import { CARS, CAR_BY_ID } from "../src/shared/cars"; import { outReason } from "../src/shared/draft";
const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const rows = read("./dataset.json") as { id: number; split: string; slots: Record<string, string>; good: string[] }[], L = read("./labels-claude.json") as Record<string, string[]>;
const out = (id: string, s: Record<string, string>) => !!outReason(CAR_BY_ID.get(id)!, s);
for (const split of ["dev", "test"]) {
  const r = rows.filter((x) => x.split === split), bad = r.flatMap((x) => x.good.filter((c) => out(c, x.slots)).map((c) => `${x.id}:${c}`));
  console.log(split, "solのラベル", r.reduce((n, x) => n + x.good.length, 0), "台中", bad.length, bad.join(" "), "| 全部退場の人", r.filter((x) => x.good.every((c) => out(c, x.slots))).length);
}
const t = rows.filter((x) => x.split === "test"), cb = t.flatMap((x) => L[x.id]!.filter((c) => out(c, x.slots)).map((c) => `${x.id}:${c}`));
console.log("Claudeのラベル", t.reduce((n, x) => n + L[x.id]!.length, 0), "台中", cb.length, cb.join(" "), "候補", CARS.length);
