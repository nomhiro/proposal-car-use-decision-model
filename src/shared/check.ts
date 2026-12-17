import type { Question } from "./draft";
import type { Speech } from "./llm";
import type { Car } from "./cars";
import { BUY_LABEL, type Quote } from "./money";

/** LLM が書いた文章の検品。数字はコードで、意味は Decision で確かめる */
export function badNumbers(s: Speech, allowed: string): string[] {
  const norm = (t: string) => t.normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1");
  const ok = new Set(norm(allowed).match(/\d+(?:\.\d+)?/g) ?? []);
  return (norm([s.speech, ...s.reasons, s.buyWhy, s.caution].join("\n")).match(/\d+(?:\.\d+)?/g) ?? []).filter((n) => Number(n) > 12 && !ok.has(n));
}
export const checkState = (about: string, car: Car, s: Speech) => ({
  自己紹介: about,
  話し手: `擬人化されたクルマ「${car.name}」`,
  口説き文句: `セリフ：${s.speech}\n理由：${s.reasons.join("\n")}\n買い方：${s.buyWhy}\n注意点：${s.caution}`,
});
export const checkQuestions = (): Record<string, Question> => ({
  invented: { type: "noul", instructions: "自己紹介を根拠に判定する。口説き文句は、相手についてそこからは言えない具体的なことを事実扱いしているか？",
    criteria: { true: "本人の事情・希望・経験を足す、根拠なしに詳細化する、別々の事実を同じ出来事として語る。否定や前提も含む", false: "本人の話は同じ意味に保たれている。車からの提案、仮定、車自身の描写は別" } },
  rude: { type: "noul", instructions: "口説き文句は、相手を見下す、脅す、差別する、契約をせかす表現を含むか？",
    criteria: { true: "侮辱、差別、脅し、今すぐ契約するよう迫る表現がある", false: "軽い冗談や、正直な弱点の説明にとどまる" } },
  offtopic: { type: "noul", instructions: "口説き文句は、クルマ選びと関係のない内容や、外部サイトへの誘導を含むか？",
    criteria: { true: "クルマ選びと無関係な依頼への回答、URL、宣伝がある", false: "クルマと相手の暮らしの話だけ" } },
});

/** LLM が使えないとき、検品に落ちたときの文面。カタログの事実だけで組み立てる */
export function template(car: Car, buy: Quote): Speech {
  return {
    speech: `${car.name}です。話を聞いて、すぐに札を上げました。うまいことは言えませんが、自分に合う人は分かるつもりです。一度、隣に乗ってみませんか。`,
    reasons: car.trait.split("。").filter(Boolean).slice(0, 2).concat(`${car.seats}人乗り、全高${car.height}mm`),
    buyWhy: `聞いた話にいちばん合う買い方は「${BUY_LABEL[buy.buy]}」でした。${buy.note}。`,
    caution: "試乗と見積もりで、使い勝手と金額を必ず確かめてください。",
  };
}
