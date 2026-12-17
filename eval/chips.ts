// 押すだけの自己紹介で、判定がまともに働くか。 npx tsx eval/chips.ts
import { CHIPS, chipText, randomChips } from "../src/shared/chips"; import { isNoDraft, rank, readSlots, scoutQuestions, TH } from "../src/shared/draft"; import { decide } from "../src/shared/decision"; import { decisionCfg } from "./env";
const ask = async (ids: string[]) => { const p = { taps: {}, text: chipText(new Set(ids)) }, a = (await decide(decisionCfg, p.text, scoutQuestions(p))).answers, s = readSlots(p, a), r = rank(a, s).filter((x) => !x.out); return { s, none: isNoDraft(a), attack: a.attack!.noul!, rent: a.rent!.noul!, top: r.slice(0, 3).map((x) => `${x.id} ${x.fit.toFixed(2)}`) }; };
console.log("■ 1枚だけ押したとき");
for (const g of CHIPS) for (const c of g.chips) { const r = await ask([c.id]); console.log(c.label.padEnd(10, "　"), r.none ? `見送り(${r.rent.toFixed(2)})` : r.top.join(" / "), JSON.stringify(r.s), r.attack >= TH.attack ? "★命令扱い" : ""); }
let x = 7; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647, n = 100, tops: Record<string, number> = {}; let none = 0, low = 0;
for (let i = 0; i < n; i++) { const ids = randomChips(rnd), r = await ask(ids); if (r.none) { none++; continue; } const [id, f] = r.top[0]!.split(" ") as [string, string]; tops[id] = (tops[id] ?? 0) + 1; if (Number(f) < .5) low++; }
console.log(`■ おまかせ${n}回: 見送り${none} 相性0.5未満の1位${low} 1位の車種${Object.keys(tops).length}`, Object.entries(tops).sort((a, b) => b[1] - a[1]).map((e) => e.join(":")).join(" "));
