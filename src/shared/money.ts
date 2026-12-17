import { SINCE, type Car } from "./cars";
// 買い方の金額はすべてコードで計算する。前提は画面にも出す。単位は円。
export type Buy = "cash" | "loan" | "zankure" | "lease" | "used" | "share";
export const BUYS: Buy[] = ["cash", "loan", "zankure", "lease", "used", "share"];
export const BUY_LABEL: Record<Buy, string> = {
  cash: "新車を現金で", loan: "新車を銀行ローンで", zankure: "新車を残クレで",
  lease: "カーリースで", used: "中古で", share: "買わずにカーシェアで",
};
export const ASSUMPTIONS = [
  "乗り出し価格は、最安グレードの車両価格の1.1倍",
  "銀行ローンは年2.5%の60回払い、頭金なし",
  "残クレ（残価設定ローン）は年4.9%の60回払い、残価は車両価格の35%。最後に返却・買い取り・乗り換えを選ぶ",
  "カーリースは7年契約で、残価は車両価格の20%。税金と車検の目安を月額に含む",
  "中古は、現行型の発売から5年以上なら5年落ち（新車価格の55%と仮定）、3年以上なら3年落ち（70%と仮定）で、年3.9%の60回払い。発売から3年たたない車には勧めない",
  "カーシェアは月2回、6時間ずつ使ったときの目安",
  "駐車場代、保険、ガソリン代は入っていない",
];
export interface Quote { buy: Buy; monthly: number; total: number; note: string }

const annuity = (p: number, yearly: number, n: number, balloon = 0) => {
  const r = yearly / 12;
  return ((p - balloon / (1 + r) ** n) * r) / (1 - (1 + r) ** -n);
};
const r100 = (x: number) => Math.round(x / 100) * 100;

/** 現行型の中古が何年落ちまであるか。発売から3年たたない車は null（中古を勧めない） */
export function usedAge(car: Car, now = Date.now()): 5 | 3 | null {
  const since = SINCE[car.id];
  if (!since) return null;
  const [y, m] = since.split("-").map(Number), d = new Date(now);
  const years = (d.getUTCFullYear() * 12 + d.getUTCMonth() + 1 - (y! * 12 + m!)) / 12;
  return years >= 5 ? 5 : years >= 3 ? 3 : null;
}

export function quotes(car: Car): Quote[] {
  const price = car.price * 10_000;
  const road = price * 1.1;
  const loan = annuity(road, 0.025, 60);
  const residual = price * 0.35;
  const zan = annuity(road, 0.049, 60, residual);
  const upkeep = car.kei ? 4_000 : 7_500;
  const lease = (road * 1.12 - price * 0.2) / 84 + upkeep;
  const age = usedAge(car), usedBase = price * (age === 5 ? 0.55 : 0.7);
  const used = annuity(usedBase * 1.08, 0.039, 60);
  const all: Quote[] = [
    { buy: "cash", monthly: 0, total: r100(road), note: "一度に払って利息なし" },
    { buy: "loan", monthly: r100(loan), total: r100(loan * 60), note: "60回で完済。クルマは自分のもの" },
    { buy: "zankure", monthly: r100(zan), total: r100(zan * 60 + residual), note: `5年後に${Math.round(residual / 10_000)}万円の残価が残る` },
    { buy: "lease", monthly: r100(lease), total: r100(lease * 84), note: "税金・車検込み。途中解約は原則できない" },
    { buy: "used", monthly: r100(used), total: r100(used * 60), note: `${age}年落ちで、車両の目安は${Math.round(usedBase / 10_000)}万円` },
    { buy: "share", monthly: 10_000, total: 600_000, note: "使った分だけ。合計は5年分の目安" },
  ];
  return age ? all : all.filter((q) => q.buy !== "used");
}
/** いちばん安い月払い（現金とカーシェアは除く） */
export const cheapest = (car: Car) => Math.min(...quotes(car).filter((q) => q.buy !== "cash" && q.buy !== "share").map((q) => q.monthly));
/** 予算の上限。b は月々の額、t は支払いの総額（利息込み） */
export const BUDGET_MAX: Record<string, number> = { b1: 10_000, b15: 15_000, b2: 20_000, b3: 30_000, b4: 40_000, b5: 50_000, b7: 70_000,
  t100: 1_000_000, t150: 1_500_000, t200: 2_000_000, t250: 2_500_000, t300: 3_000_000, t400: 4_000_000, t500: 5_000_000, free: Infinity };
export const isTotal = (budget?: string) => !!budget && /^t\d/.test(budget);
export const budgetLimit = (budget?: string) => (budget ? (BUDGET_MAX[budget] ?? Infinity) : Infinity);
/** 予算を「月3万円」「総額200万円」のように書く */
export const budgetText = (budget?: string) => `${isTotal(budget) ? "総額" : "月"}${budgetLimit(budget) / 10_000}万円`;
/** この買い方が予算に収まるか。カーシェアはいつでも残す。月々の予算では、現金は貯金しだいなので見ない */
export const withinBudget = (q: Quote, budget?: string) =>
  q.buy === "share" || (isTotal(budget) ? q.total <= budgetLimit(budget) : q.buy === "cash" || q.monthly <= budgetLimit(budget));
/** どの買い方でも予算を超えるか */
export const overBudget = (car: Car, budget?: string) =>
  isTotal(budget) ? !quotes(car).some((q) => q.buy !== "share" && withinBudget(q, budget)) : cheapest(car) > budgetLimit(budget);
