// グループ版の指名会議。誰がどのクルマに行くかはコードで決め、LLM は使わない。
// 1人ずつの相性（rank の結果）を受け取り、指名・競合・抽選・外れ1位を、決まった順の出来事として返す。
// 抽選は種（seed）から決めるので、同じ部屋なら誰のスマホで再生しても同じ結果になる。
import type { Car } from "./cars";

export interface MemberCar { id: string; fit: number; total: number; out: string | null }
export interface Member {
  id: string; name: string;
  /** rank の結果。良い順に並んでいる */
  cars: MemberCar[];
  /** 1人で会議をしたら「指名なし」になる人。どのクルマにも指名されない */
  noDraft?: boolean;
  /** 退場したクルマも含めた相性。「全員で1台」に使う */
  fits?: Record<string, number>;
}
/** 指名に加わらない理由。none: 持たないほうがいい、budget: 月1万円では持てない、blocked: 条件を全部満たすクルマがない、offtopic: 話が聞き取れない */
export type PassReason = "none" | "budget" | "blocked" | "offtopic";
export interface Seat extends Member { use: string; pass?: PassReason; eased?: boolean }

/** 1人版の判定（choose の結果）を、指名会議の参加者にする。1位は1人版と同じになる */
export function seatFrom(c: { kind: "blocked" | "none" | "offtopic" | "car"; order: { id: string; fit: number; total: number }[]; all: { id: string; fit: number }[]; slots: Record<string, string>; eased: boolean; byBudget?: boolean }, id: string, name: string): Seat {
  const pass: PassReason | undefined = c.kind === "car" ? undefined : c.kind === "none" ? (c.byBudget ? "budget" : "none") : c.kind;
  return { id, name, use: c.slots.use ?? "", ...(pass ? { pass, noDraft: true } : {}), ...(c.eased ? { eased: true } : {}),
    cars: c.order.map((r) => ({ id: r.id, fit: Math.round(r.fit * 10_000) / 10_000, total: Math.round(r.total * 10_000) / 10_000, out: null })),
    fits: Object.fromEntries(c.all.map((r) => [r.id, Math.round(r.fit * 10_000) / 10_000])) };
}
/** 名前。前後の空白と制御文字を除き、8文字まで */
export const MAX_NAME = 8;
export function cleanName(s: unknown): string {
  return typeof s === "string" ? [...s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim()].slice(0, MAX_NAME).join("").trim() : "";
}
export type DraftEvent =
  | { type: "round"; n: number }
  | { type: "nominate"; round: number; car: string; member: string }
  | { type: "lottery"; round: number; member: string; cars: string[]; winner: string }
  | { type: "sign"; round: number; car: string; member: string; rivals: number }
  | { type: "pass"; member: string };
export interface Pick {
  member: string;
  /** 交渉権を取ったクルマ。見送りなら null */
  car: string | null;
  /** 何回目の選択で決まったか（1が1位指名） */
  round: number;
  /** 同時に指名したクルマの数。1なら単独指名 */
  rivals: number;
  /** 1人で会議をしたときの1位 */
  first: string | null;
  /** 1位のクルマが、別の人と交渉権を得た。その人のid */
  crush: string | null;
  /** 1位のクルマに指名されたのに、抽選で外れた */
  missed: boolean;
}

/** 自分の1位でなくても、上位3台に入れたクルマからは指名されうる */
export const REACH = 3;

/** 種から決まる乱数（mulberry32） */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** 指名に加われる順位表。退場したクルマは入らない */
const eligible = (m: Member) => (m.noDraft ? [] : m.cars.filter((c) => !c.out));

export function runDraft(members: Member[], seed: number, reach = REACH): { events: DraftEvent[]; picks: Pick[] } {
  const rnd = seeded(seed), events: DraftEvent[] = [];
  const lists = new Map(members.map((m) => [m.id, eligible(m)]));
  const rankOf = (m: string, car: string) => lists.get(m)!.findIndex((c) => c.id === car);
  const fitOf = (m: string, car: string) => lists.get(m)!.find((c) => c.id === car)?.fit ?? 0;
  const signed = new Map<string, { car: string; round: number; rivals: number }>();
  const nominatedBy = new Map<string, Set<string>>(); // クルマ → 指名した人（1位を逃した理由を出すため）
  const taken = new Set<string>();
  let left = members.filter((m) => lists.get(m.id)!.length > 0).map((m) => m.id);
  for (const m of members) if (!lists.get(m.id)!.length) events.push({ type: "pass", member: m.id });
  let round = 0;
  while (left.length) {
    // 各自、まだ交渉権が決まっていないクルマのうち、いちばん上のものを会議に連れてくる
    const best = new Map(left.map((m) => [m, lists.get(m)!.find((c) => !taken.has(c.id))?.id]));
    for (const [m, c] of best) if (!c) { events.push({ type: "pass", member: m }); left = left.filter((x) => x !== m); }
    if (!left.length) break;
    const cars = [...new Set(left.map((m) => best.get(m)!))];
    // クルマは、自分を上位3台に入れた人（または連れてきた人）の中から、相性がいちばん高い人を指名する。同じならくじ
    const noms = cars.map((car) => {
      const want = left.filter((m) => best.get(m) === car || (rankOf(m, car) >= 0 && rankOf(m, car) < reach))
        .map((m) => ({ m, f: fitOf(m, car), tie: rnd() })).sort((a, b) => b.f - a.f || a.tie - b.tie);
      return { car, member: want[0]!.m, rank: rankOf(want[0]!.m, car) };
    });
    round++;
    events.push({ type: "round", n: round });
    const order = (m: string) => members.findIndex((x) => x.id === m);
    noms.sort((a, b) => order(a.member) - order(b.member) || a.rank - b.rank);
    for (const n of noms) { events.push({ type: "nominate", round, car: n.car, member: n.member }); (nominatedBy.get(n.car) ?? nominatedBy.set(n.car, new Set()).get(n.car)!).add(n.member); }
    for (const m of [...new Set(noms.map((n) => n.member))]) {
      const by = noms.filter((n) => n.member === m).map((n) => n.car);
      const winner = by.length > 1 ? by[Math.floor(rnd() * by.length)]! : by[0]!;
      if (by.length > 1) events.push({ type: "lottery", round, member: m, cars: by, winner });
      events.push({ type: "sign", round, car: winner, member: m, rivals: by.length });
      signed.set(m, { car: winner, round, rivals: by.length }); taken.add(winner);
    }
    left = left.filter((m) => !signed.has(m));
  }
  const holder = new Map([...signed].map(([m, s]) => [s.car, m]));
  const picks = members.map((m): Pick => {
    const s = signed.get(m.id), first = lists.get(m.id)![0]?.id ?? null;
    const other = first ? holder.get(first) : undefined;
    return { member: m.id, car: s?.car ?? null, round: s?.round ?? 0, rivals: s?.rivals ?? 0, first,
      crush: other && other !== m.id ? other : null,
      missed: !!first && s?.car !== first && !!nominatedBy.get(first)?.has(m.id) };
  });
  return { events, picks };
}

/** 全員で出かけるならこの1台。全員が乗れるクルマの中で、相性の幾何平均がいちばん高いもの。
 *  旅行の1日を想定するので、駐車場や予算の条件では外さない（レンタカーでよい） */
export function groupCar(members: Member[], cars: Car[]): { id: string; score: number } | null {
  if (!members.length) return null;
  const fitOf = members.map((m) => new Map(m.fits ? Object.entries(m.fits) : m.cars.map((c) => [c.id, c.fit])));
  let best: { id: string; score: number } | null = null;
  for (const car of cars) {
    if (car.seats < members.length) continue;
    const score = Math.exp(fitOf.reduce((t, f) => t + Math.log(Math.max(f.get(car.id) ?? 0, 1e-6)), 0) / members.length);
    if (!best || score > best.score) best = { id: car.id, score };
  }
  return best;
}

/* ---- 部屋 ---- */
export const MAX_SEATS = 8;
/** 部屋は作ってから7日で消える */
export const ROOM_TTL = 7 * 24 * 3600_000;
export interface Locked { events: DraftEvent[]; picks: (Pick & { fit: number | null })[]; group: string | null; at: number }
/** 締め切った時点で結果を計算して保存する。あとで room.ts や cars.ts が変わっても、同じ部屋の結果は変わらない */
export function lock(seats: Seat[], seed: number, cars: Car[], at = Date.now()): Locked {
  const { events, picks } = runDraft(seats, seed);
  const fit = (m: string, c: string | null) => (c ? seats.find((s) => s.id === m)!.cars.find((x) => x.id === c)?.fit ?? null : null);
  return { events, picks: picks.map((p) => ({ ...p, fit: fit(p.member, p.car) })), group: groupCar(seats, cars)?.id ?? null, at };
}
/** ほかの人に見せてよいものだけ。相性の一覧、退場の理由、答えは出さない */
export interface PublicSeat { id: string; name: string; use: string; pass?: Exclude<PassReason, "budget"> }
export interface RoomView { status: "open" | "done"; host: string; seats: PublicSeat[]; me: string | null; isHost: boolean; full: boolean; result: Locked | null }
export function publicView(r: { status: "open" | "done"; hostName: string; seats: Seat[]; result: Locked | null }, me: string | null, isHost: boolean): RoomView {
  return {
    status: r.status, host: r.hostName, me, isHost, full: r.seats.length >= MAX_SEATS,
    // 見送りの理由のうち、予算（月1万円）は「持たないほうがいい」と同じに見せる。ほかの人に予算が分からないように
    seats: r.seats.map(({ id, name, use, pass }) => ({ id, name, use, ...(pass ? { pass: pass === "budget" ? "none" : pass } : {}) })),
    result: r.result,
  };
}
