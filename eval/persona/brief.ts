// 正解を付ける人に渡す「事実だけ」のクルマ一覧を書き出す。trait（アプリがAIに渡す特徴文）は入れない。 npx tsx eval/persona/brief.ts <出力先>
import { writeFileSync } from "node:fs"; import { CARS } from "../../src/shared/cars"; import { quotes } from "../../src/shared/money";
const BODY = { box: "背の高い箱型", hatch: "ハッチバック", wagon: "ワゴン", sedan: "セダン", coupe: "クーペ", open: "オープン", suv: "SUV", cross: "SUV風", minivan: "ミニバン", van: "バン", truck: "トラック" }, POWER = { gas: "エンジン車", hybrid: "ハイブリッドあり", ev: "電気自動車" };
const list = CARS.map((c) => { const m = quotes(c).filter((q) => q.buy !== "cash" && q.buy !== "share"); return { id: c.id, name: `${c.maker} ${c.name}`, kei: c.kei, body: BODY[c.body], power: POWER[c.power], slideDoor: !!c.slide, seats: c.seats, heightMm: c.height, lengthMm: c.length, newPriceManYen: c.price, cheapestMonthlyYen: Math.min(...m.map((q) => q.monthly)) }; })
  .sort((a, b) => a.name.localeCompare(b.name, "ja"));
writeFileSync(process.argv[2]!, JSON.stringify(list, null, 1)); console.log(list.length);
