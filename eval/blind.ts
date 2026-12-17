// 別系統のモデルに正解を付けてもらうための、答えを抜いた問題を作る
import { readFileSync, writeFileSync } from "node:fs"; import { CARS } from "../src/shared/cars"; import { outReason } from "../src/shared/draft";
const rows = (JSON.parse(readFileSync(new URL("./dataset.json", import.meta.url), "utf8")) as { id: number; split: string; text: string; slots: Record<string, string> }[]).filter((r) => r.split === "test");
writeFileSync(new URL("./out/blind.json", import.meta.url), JSON.stringify({ cars: CARS.map((c) => ({ id: c.id, name: `${c.maker} ${c.name}`, seats: c.seats, height: c.height, priceMan: c.price, trait: c.trait })),
  people: rows.map((r) => ({ id: r.id, text: r.text, candidates: CARS.filter((c) => !outReason(c, r.slots)).map((c) => c.id).sort((a, b) => ((a.charCodeAt(1) * 7 + r.id * 13 + a.length * 5) % 17) - ((b.charCodeAt(1) * 7 + r.id * 13 + b.length * 5) % 17)) })) }, null, 1));
console.log(rows.length);
