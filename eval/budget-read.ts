// 自由文から予算（月々か総額か）を読み取れるかを確かめる
import { decide } from "../src/shared/decision";
import { readSlots, scoutQuestions, toState } from "../src/shared/draft";
import { decisionCfg, pool } from "./env";
const cases: [string, string][] = [
  ["予算は200万円くらいで考えてる", "t200"], ["中古で100万以内に抑えたい", "t100"], ["貯金から300万までなら出せる", "t300"],
  ["月3万円を超えると家計がきつい", "b3"], ["ローンは月2万円まで", "b2"], ["月々1万5千円くらいが限界", "b15"],
  ["車に500万円くらいまでなら", "t500"], ["予算は150万。月々払いは考えてない", "t150"], ["お金は気にしない", "free"], ["400万円台前半まで", "t400"],
];
const out = await pool(cases, 5, async ([text, want]) => {
  const p = { taps: {}, text }, a = (await decide(decisionCfg, toState(p), scoutQuestions(p), 15_000)).answers;
  const got = readSlots(p, a).budget ?? "(なし)";
  return `${got === want ? "OK" : "NG"} ${want} → ${got}  ${text}`;
});
console.log(out.join("\n"));
