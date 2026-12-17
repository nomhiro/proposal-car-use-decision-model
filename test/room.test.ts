import { describe, expect, it } from "vitest";
import { CARS } from "../src/shared/cars";
import { cleanName, groupCar, lock, publicView, runDraft, seatFrom, seeded, type Member } from "../src/shared/room";

/** 上から順に好きなクルマを並べた人。fit は渡した値、ほかのクルマは低く、out を付けたものは退場 */
const person = (id: string, likes: [string, number][], out: string[] = [], noDraft = false): Member => {
  const top = new Map(likes);
  return { id, name: id, noDraft, cars: [...likes.map(([c]) => c), ...CARS.map((c) => c.id).filter((c) => !top.has(c))]
    .map((c, i) => ({ id: c, fit: top.get(c) ?? 0.01, total: 1 - i / 100, out: out.includes(c) ? "退場" : null })) };
};
const randomRoom = (n: number, seed: number): Member[] => {
  const rnd = seeded(seed);
  return Array.from({ length: n }, (_, i) => {
    const order = [...CARS].sort(() => rnd() - 0.5);
    return { id: `m${i}`, name: `m${i}`, noDraft: rnd() < 0.05, cars: order.map((c, k) => ({ id: c.id, fit: Math.round(rnd() * 20) / 20, total: 1 - k / 40, out: rnd() < 0.15 ? "退場" : null })) };
  });
};

describe("指名会議", () => {
  it("全員が1台か見送りになり、同じクルマを2人が取らない", () => {
    for (let s = 0; s < 300; s++) for (const n of [1, 2, 5, 8]) {
      const room = randomRoom(n, s * 10 + n), { picks } = runDraft(room, s);
      expect(picks).toHaveLength(n);
      const cars = picks.flatMap((p) => (p.car ? [p.car] : []));
      expect(new Set(cars).size).toBe(cars.length);
      for (const p of picks) {
        const m = room.find((x) => x.id === p.member)!;
        if (m.noDraft) expect(p.car).toBeNull();
        if (p.car) expect(m.cars.find((c) => c.id === p.car)!.out).toBeNull(); // 退場したクルマには行かない
      }
    }
  });
  it("好みがぶつからなければ、全員が自分の1位に単独指名される", () => {
    const { picks } = runDraft([person("a", [["jimny", 0.9]]), person("b", [["nbox", 0.9]]), person("c", [["alphard", 0.9]])], 1);
    expect(picks.map((p) => [p.car, p.rivals, p.round])).toEqual([["jimny", 1, 1], ["nbox", 1, 1], ["alphard", 1, 1]]);
    expect(picks.every((p) => !p.crush && !p.missed)).toBe(true);
  });
  it("1位が同じなら、相性の高い人が指名され、もう1人は外れ1位で次のクルマに行く（片思い）", () => {
    const { picks, events } = runDraft([person("a", [["jimny", 0.6], ["hustler", 0.5]]), person("b", [["jimny", 0.9], ["nbox", 0.8]])], 1);
    expect(picks[1]).toMatchObject({ car: "jimny", round: 1 });
    expect(picks[0]).toMatchObject({ car: "hustler", round: 2, crush: "b", missed: false });
    expect(events.filter((e) => e.type === "round")).toHaveLength(2);
  });
  it("2台に指名されたら抽選になり、どちらが取るかは種で決まる", () => {
    // b の1位 jimny は、自分を2位に置いた a のほうを気に入っている
    const room = [person("a", [["hustler", 0.7], ["jimny", 0.95]]), person("b", [["jimny", 0.6], ["nbox", 0.5]])];
    const r1 = runDraft(room, 7), r2 = runDraft(room, 7);
    expect(r1).toEqual(r2);
    const lot = r1.events.find((e) => e.type === "lottery");
    expect(lot).toMatchObject({ member: "a", cars: expect.arrayContaining(["hustler", "jimny"]) });
    expect(r1.picks[0]!.rivals).toBe(2);
    const winners = new Set(Array.from({ length: 40 }, (_, s) => runDraft(room, s).picks[0]!.car));
    expect(winners).toEqual(new Set(["hustler", "jimny"])); // くじなので、種によってどちらも出る
  });
  it("誰にも指名されなかった人も、次の回で指名される", () => {
    const { picks } = runDraft([person("a", [["jimny", 0.9]]), person("b", [["jimny", 0.5]]), person("c", [["jimny", 0.4]])], 3);
    expect(picks.map((p) => p.round)).toEqual([1, 2, 3]);
    expect(picks.every((p) => p.car)).toBe(true);
  });
  it("1人で会議をしたら指名なしになる人は、見送りになる", () => {
    const { picks, events } = runDraft([person("a", [["jimny", 0.9]], [], true), person("b", [["nbox", 0.9]])], 1);
    expect(picks[0]).toMatchObject({ car: null, first: null });
    expect(events[0]).toEqual({ type: "pass", member: "a" });
  });
  it("相性が同点でも、同じ種なら同じ結果", () => {
    const room = [person("a", [["jimny", 0.5]]), person("b", [["jimny", 0.5]])];
    expect(runDraft(room, 11)).toEqual(runDraft(room, 11));
  });
});

describe("全員で1台", () => {
  it("全員が乗れるクルマだけを選ぶ", () => {
    const room = Array.from({ length: 6 }, (_, i) => person(`m${i}`, [["jimny", 0.99]]));
    const g = groupCar(room, CARS)!;
    expect(CARS.find((c) => c.id === g.id)!.seats).toBeGreaterThanOrEqual(6);
  });
  it("1人だけ極端に合わないクルマより、全員がそこそこ合うクルマを選ぶ", () => {
    const room = [person("a", [["noah", 0.99], ["sienta", 0.7]]), person("b", [["noah", 0.02], ["sienta", 0.7]])];
    expect(groupCar(room, CARS)!.id).toBe("sienta");
  });
});

describe("部屋", () => {
  const ranked = (ids: string[]) => ids.map((id, i) => ({ id, fit: 0.9 - i / 10, total: 0.8 - i / 10 }));
  it("1人版の1位が、指名会議でもその人の1位になる", () => {
    const s = seatFrom({ kind: "car", order: ranked(["fit", "nbox"]), all: ranked(["fit", "nbox", "alphard"]), slots: { use: "kids" }, eased: false }, "a", "たなか");
    expect(s.cars[0]!.id).toBe("fit"); expect(s.use).toBe("kids"); expect(s.noDraft).toBeUndefined(); expect(s.fits!.alphard).toBeCloseTo(0.7);
  });
  it("指名なし・全滅・聞き取れないは見送りになり、理由を持つ", () => {
    for (const [kind, byBudget, pass] of [["none", false, "none"], ["none", true, "budget"], ["blocked", false, "blocked"], ["offtopic", false, "offtopic"]] as const) {
      const s = seatFrom({ kind, byBudget, order: ranked(["fit"]), all: ranked(["fit"]), slots: {}, eased: false }, "a", "a");
      expect(s.pass).toBe(pass); expect(runDraft([s], 1).picks[0]!.car).toBeNull();
    }
  });
  it("ほかの人に見せる形には、相性の一覧も答えも入らない", () => {
    const seats = [person("a", [["jimny", 0.9]]), person("b", [["nbox", 0.9]])].map((m) => ({ ...m, use: "kids", slots: { budget: "b1" }, token: "secret" }));
    const v = publicView({ status: "done", hostName: "a", seats, result: lock(seats, 1, CARS, 0) }, "b", false);
    const raw = JSON.stringify(v);
    for (const bad of ["cars", "fits", "slots", "token", "secret", "b1", "退場"]) expect(raw).not.toContain(bad);
    expect(v).toMatchObject({ me: "b", isHost: false, host: "a" });
    const budget = publicView({ status: "open", hostName: "a", seats: [{ ...seats[0]!, pass: "budget" as const, noDraft: true }], result: null }, null, false);
    expect(JSON.stringify(budget)).not.toContain("budget"); // 予算が理由の見送りは、ほかの人には分からない
  });
  it("名前は制御文字を除いて8文字まで", () => {
    expect(cleanName("  たなか\u202e\n  ")).toBe("たなか");
    expect(cleanName("あいうえおかきくけこ")).toBe("あいうえおかきく");
    expect(cleanName(3)).toBe("");
  });
});
