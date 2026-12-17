import { CHIPS, chipText, randomChips } from "../src/shared/chips";
import { MAX_TEXT } from "../src/shared/slots";
import { KINDS } from "../src/shared/kinds";
import { LOOK } from "../src/shared/look";
import { describe, expect, it } from "vitest";
import { CARS, CAR_BY_ID, NO_DRAFT, SINCE } from "../src/shared/cars";
import { BUYS, cheapest, quotes, usedAge } from "../src/shared/money";
import { buyOptions, isNoDraft, blockers, outReason, rank, relax, readSlots, scoutQuestions, toState, pickProbs, kindProbs, WORDING, type Answers } from "../src/shared/draft";
import { badNumbers } from "../src/shared/check";
import { plateNumber } from "../src/shared/plate";
import { SLOTS } from "../src/shared/slots";

const answers = (fit: number, pick: Record<string, number>): Answers => ({
  ...Object.fromEntries(CARS.map((c) => [`fit_${c.id}`, { type: "noul", noul: fit }])),
  // 設問の文面から車を逆引きして、付け替えられたキーに確率を入れる
  ...Object.fromEntries(Object.entries(scoutQuestions({ taps: { people: "one" }, text: "" })).filter(([k]) => k.startsWith("pick")).map(([k, q]) => [k, { type: "choice",
    probabilities: Object.fromEntries(Object.entries((q as { criteria: Record<string, string> }).criteria).map(([code, t]) => [code, pick[CARS.find((c) => WORDING.pickOption(c) === t)!.id] ?? 0])) }])) });

describe("絶対条件", () => {
  it("高さ制限があれば1550mmを超える車は1位にならない", () => {
    const r = rank(answers(0.9, { alphard: 1 }), { parking: "low" });
    expect(CAR_BY_ID.get(r[0]!.id)!.height).toBeLessThanOrEqual(1550);
    expect(r.find((x) => x.id === "alphard")!.out).toContain("入らない");
  });
  it("6人以上なら5人乗りは退場", () => { expect(outReason(CAR_BY_ID.get("fit")!, { people: "six" })).toContain("足りない"); });
  it("条件が厳しくても必ず1台は残る（個別の条件ごと）", () => {
    for (const s of SLOTS) for (const o of s.options) expect(CARS.some((c) => !outReason(c, { [s.id]: o.id }))).toBe(o.id !== "b1"); // 月1万円だけは1台も残らず、見送りにする
  });
});
describe("条件の組み合わせで全車が退場したとき", () => {
  const combos = ["parking", "people", "budget"].map((id) => [undefined, ...SLOTS.find((s) => s.id === id)!.options.map((o) => o.id)]);
  it("ゆるめ方の案を必ず正しく出せる（全組み合わせ）", () => {
    let dead = 0;
    for (const parking of combos[0]!) for (const people of combos[1]!) for (const budget of combos[2]!) {
      const s = Object.fromEntries(Object.entries({ parking, people, budget }).filter(([, v]) => v)) as Record<string, string>;
      if (CARS.some((c) => !outReason(c, s))) continue;
      dead++;
      for (const f of relax(s)) { const { [f.slot]: _, ...rest } = s; expect(CARS.filter((c) => !outReason(c, rest)).length).toBe(f.count); }
    }
    expect(dead).toBeGreaterThan(0);
  });
  it("効いていない条件は理由に挙げない", () => { expect(blockers({ parking: "low", people: "six", budget: "free" })).toEqual(["parking", "people"]); });
  it("機械式駐車場に6人以上は入らない。駐車場か人数をゆるめれば候補が戻る", () => { expect(relax({ parking: "low", people: "six" }).map((x) => x.slot).sort()).toEqual(["parking", "people"]); });
});
describe("話の読み取り", () => {
  it("タップの答えを自由文の読み取りより優先し、確率が低ければ埋めない", () => {
    const a: Answers = { slot_people: { type: "choice", choice: "six", probabilities: { six: .99 } }, slot_use: { type: "choice", choice: "kids", probabilities: { kids: .5 } } };
    expect(readSlots({ taps: { people: "one" }, text: "x" }, a)).toEqual({ people: "one" });
  });
  it("タップだけなら読み取りの質問を送らない", () => { expect(Object.keys(scoutQuestions({ taps: { people: "one" }, text: "" })).some((k) => k.startsWith("slot_"))).toBe(false); });
  it("タップの答えが文章になる", () => { expect(toState({ taps: { people: "one" }, text: " 犬がいる " })).toBe("乗るのは自分一人だけ。\n犬がいる"); });
});
describe("並びを変えた choice の平均", () => {
  it("付け替えたキーから元の車に戻せる", () => {
    const p = pickProbs(answers(0.5, { jimny: 0.7, fit: 0.3 }));
    expect(p.jimny).toBeCloseTo(0.7); expect(p.fit).toBeCloseTo(0.3); expect(Object.values(p).reduce((a, b) => a + b)).toBeCloseTo(1);
  });
  it("並びは3通りとも違う", () => {
    const q = scoutQuestions({ taps: { people: "one" }, text: "" }); const first = [0, 1, 2].map((k) => Object.values((q[`pick${k}`] as { criteria: Record<string, string> }).criteria).join());
    expect(new Set(first).size).toBe(3);
  });
});
describe("指名なし", () => {
  it("IDが実在の車と衝突しない。車のIDにも重複がない", () => { expect(CAR_BY_ID.has(NO_DRAFT)).toBe(false); expect(CAR_BY_ID.size).toBe(CARS.length); });
  it("クルマがなくても足りている人だけ見送る。判定がなければ見送らない", () => {
    const a = (rent: number): Answers => ({ rent: { type: "noul", noul: rent } });
    expect(isNoDraft(a(0.9))).toBe(true); expect(isNoDraft(a(0.1))).toBe(false); expect(isNoDraft({})).toBe(false);
  });
});
describe("お金", () => {
  it("全車に発売年月があり、存在しない年落ちの中古を勧めない", () => {
    const now = Date.UTC(2026, 11, 16);
    for (const c of CARS) {
      expect(SINCE[c.id], c.id).toMatch(/^\d{4}-\d{2}$/);
      const age = usedAge(c, now);
      if (age) expect(Number(SINCE[c.id]!.slice(0, 4)) + age).toBeLessThanOrEqual(2026); else expect(quotes(c).some((q) => q.buy === "used")).toBe(false);
    }
  });
  it("利息がある買い方は現金より総額が高い", () => {
    const q = Object.fromEntries(quotes(CAR_BY_ID.get("fit")!).map((x) => [x.buy, x]));
    expect(q.loan!.total).toBeGreaterThan(q.cash!.total); expect(q.zankure!.total).toBeGreaterThan(q.loan!.total); expect(q.zankure!.monthly).toBeLessThan(q.loan!.monthly);
    expect(Object.keys(q).sort()).toEqual([...BUYS].sort());
  });
  it("予算を超える月払いは候補に出さない", () => { for (const q of buyOptions(CAR_BY_ID.get("alphard")!, { budget: "b4" })) expect(q.monthly).toBeLessThanOrEqual(40_000); });
});
describe("検品とプレート", () => {
  const s = (speech: string) => ({ speech, reasons: [], buyWhy: "", caution: "" });
  it("事実にない数字を見つける", () => { expect(badNumbers(s("燃費は35.4km/L、全高1,500mm"), "全高1500mm")).toEqual(["35.4"]); });
  it("91.20%は91-20", () => { expect(plateNumber(0.912)).toBe("91-20"); expect(plateNumber(null)).toBe("・・-・・"); expect(plateNumber(0.0499)).toBe("04-99"); });
});

describe("見た目", () => {
  it("全車に、スマホで1行に収まる一言がある", () => {
    expect(Object.keys(LOOK).sort()).toEqual(CARS.map((c) => c.id).sort());
    // 半角は半分の幅で数える
    for (const c of CARS) expect([...LOOK[c.id]!.kind].reduce((n, x) => n + (x.charCodeAt(0) < 128 ? 0.6 : 1), 0), c.id).toBeLessThanOrEqual(8.2);
  });
});

describe("押すだけの自己紹介", () => {
  const all = CHIPS.flatMap((g) => g.chips.map((c) => c.id));
  it("IDに重複がなく、全部押して300文字書いても上限で切れない", () => { expect(new Set(all).size).toBe(all.length); expect(chipText(new Set(all)).length + 301).toBeLessThanOrEqual(MAX_TEXT); });
  it("おまかせは、違う話題から4枚選ぶ", () => { for (let i = 0; i < 50; i++) { const r = randomChips(); expect(new Set(r.map((id) => CHIPS.find((g) => g.chips.some((c) => c.id === id))!.id)).size).toBe(4); expect(r).not.toContain("enough"); } });
});

describe("種類の重み付け", () => {
  it("40台がどれか1つの種類に入る", () => {
    expect(KINDS.flatMap((k) => k.cars).sort()).toEqual(CARS.map((c) => c.id).sort());
  });
  it("退場した車を除いて合計が1になる", () => {
    const q = scoutQuestions({ taps: {}, text: "x" }), a = Object.fromEntries(Object.entries(q).map(([k, v]) => {
      if (v.type !== "choice") return [k, { type: "noul", noul: 0.5 }];
      const ids = Object.keys(v.criteria); return [k, { type: "choice", choice: ids[0], probabilities: Object.fromEntries(ids.map((c) => [c, 1 / ids.length])) }];
    }));
    const p = kindProbs(a as never, ["nbox", "spacia", "fit", "noah"])!;
    expect(Object.keys(p).sort()).toEqual(["fit", "nbox", "noah", "spacia"]);
    expect(Object.values(p).reduce((x, y) => x + y, 0)).toBeCloseTo(1);
    expect(p.fit).toBeCloseTo(p.nbox! * 2);
  });
});
describe("予算", () => {
  it("一括で払う人は、月1万円を選んでも全車退場にならない", () => {
    expect(CARS.some((c) => !outReason(c, { budget: "b1", cash: "lump" }))).toBe(true);
    expect(CARS.some((c) => !outReason(c, { budget: "b1", cash: "monthly" }))).toBe(false);
  });
  it("言われた上限を超える車は残さない", () => {
    for (const c of CARS) expect(outReason(c, { budget: "b3" }) === null).toBe(cheapest(c) <= 30_000);
  });
  it("総額で答えたら、支払いの合計（利息込み）で比べる", () => {
    const ok = (id: string, b: string) => outReason(CAR_BY_ID.get(id)!, { budget: b }) === null;
    expect(ok("miraes", "t100")).toBe(true); // 5年落ちの中古なら100万円以内
    expect(ok("alphard", "t300")).toBe(false);
    expect(outReason(CAR_BY_ID.get("alphard")!, { budget: "t300" })).toBe("総額300万円に収まらない");
    for (const c of CARS) for (const q of buyOptions(c, { budget: "t200" })) expect(q.buy === "share" || q.total <= 2_000_000).toBe(true);
    // 月々の予算では現金一括を予算で外さないが、総額では外す
    expect(buyOptions(CAR_BY_ID.get("harrier")!, { budget: "t200" }).some((q) => q.buy === "cash")).toBe(false);
  });
});
