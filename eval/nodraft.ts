// 「指名なし」の判定。手書きの例で、見送るべき人と、たまにしか乗らなくても合う車がある人を分けられるか
import { isNoDraft, rank, readSlots, scoutQuestions, toState } from "../src/shared/draft"; import { decide } from "../src/shared/decision"; import { decisionCfg } from "./env";
const cases: [boolean, string][] = [
  [true, "駅前に住んでいて車は月1回使うかどうか。運転は苦手。お金は旅行に使いたい。"], [true, "都心で一人暮らし。電車とバスで全部足りてる。年に数回、荷物を運ぶときだけ借りればいいかな。"],
  [true, "免許はあるけど10年乗ってない。駐車場も借りてない。買い物は徒歩圏内。"], [true, "在宅勤務で外に出ない。クルマは維持費がもったいないと思ってる。たまに旅行先で借りるくらい。"],
  [false, "月に1〜2回しか乗らないけど、そのときは峠を走るのが生きがい。ガレージあり。"], [false, "平日は電車。週末だけ家族4人でキャンプに行く。駐車場は自宅。"],
  [false, "畑を手伝っていて、収穫の時期だけ荷物を運ぶ。"], [false, "毎日、片道20kmを通勤している。雪が降る。"], [false, "子どもが生まれる。妻の実家まで2時間。駐車場はこれから借りる。"], [false, "釣りが趣味で、月に2回、海まで夜中に走る。車中泊もする。"],
  [true, "駅まで徒歩3分。休日は家でゲーム。クルマの使い道が思いつかない。"], [true, "買っても月1回の買い出しくらい。タクシーで十分な気もする。"], [true, "みんな持ってるから買おうか迷ってるだけで、行きたい場所は特にない。"],
  [false, "定年したので、妻と二人で全国の温泉を回りたい。"], [false, "月1回、施設にいる母を病院へ連れていく。車いすも積む。"], [false, "ほとんど乗らないけど、若い頃からZに乗るのが夢だった。"], [false, "田舎で、バスは一日3本。買い物はクルマじゃないと無理。"], [false, "犬2匹とドッグランに行くのが毎週の楽しみ。"], [false, "SUVがいい。"], [false, "月4万円まで。"]];
for (const [want, text] of cases) { const p = { taps: {}, text }, d = await decide(decisionCfg, toState(p), scoutQuestions(p)), s = readSlots(p, d.answers), r = rank(d.answers, s), got = isNoDraft(d.answers);
  console.log(got === want ? "○" : "×", got ? "見送り" : r[0]!.id, "足りている", d.answers.rent!.noul!.toFixed(2), JSON.stringify(s), text.slice(0, 30)); }

// 評価データの90人は全員クルマを探している設定なので、見送りは少ないほどよい
import { readFileSync } from "node:fs";
const rows = JSON.parse(readFileSync(new URL("./dataset.json", import.meta.url), "utf8")) as { text: string }[]; let n = 0;
for (const o of rows) { const a = (await decide(decisionCfg, o.text, scoutQuestions({ taps: {}, text: o.text }), 15_000)).answers; if (isNoDraft(a)) { n++; console.log("見送り", a.rent!.noul!.toFixed(2), o.text.slice(0, 110)); } }
console.log(`クルマを探している90人のうち見送り ${n}人`);
