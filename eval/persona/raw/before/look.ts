// 画面だけで使う見た目の情報。判定に使う cars.ts とは分け、ここを変えてもAIに渡す文は変わらないようにする
import type { Body, Car } from "./cars";
export type Shape = Body | "tall" | "jeep" | "square" | "lift";
interface Look {
  /** 車名を知らない人にも伝わる一言。スマホで折り返さないよう8文字まで */
  kind: string;
  /** 形。書かなければ body と同じ */
  shape?: Shape;
  /** 絵の車体色。書かなければ cars.ts の色 */ paint?: string;
  /** 屋根の色（2トーン） */ roof?: string;
  /** 丸いヘッドライト */ round?: true;
  /** 背面のスペアタイヤ */ spare?: true;
  /** 下まわりの黒い樹脂 */ clad?: true;
}
export const LOOK: Record<string, Look> = {
  nbox: { kind: "子育て万能の軽" }, spacia: { kind: "低燃費の子育て軽", roof: "#f4f3ee" },
  hustler: { kind: "遊べる軽SUV", shape: "tall", roof: "#f7f4ea", round: true, clad: true },
  jimny: { kind: "山道に強い軽", shape: "jeep", roof: "#2b3135", round: true, spare: true, clad: true },
  delicamini: { kind: "キャンプ向き軽", roof: "#2b3135", round: true, clad: true },
  canbus: { kind: "かわいい街乗り軽", roof: "#fdf6ee", round: true },
  none: { kind: "丸目のおしゃれ軽", shape: "tall", roof: "#f7f4ea", round: true }, miraes: { kind: "とにかく安い軽", shape: "tall" },
  nvan: { kind: "寝られる軽バン" }, hijet: { kind: "軽トラック" }, sakura: { kind: "軽の電気自動車", shape: "tall", roof: "#4b4046" },
  yaris: { kind: "低燃費の小型車", roof: "#2b3135" }, fit: { kind: "運転がらくな車" }, swift: { kind: "走りが軽い小型車", roof: "#20272e" },
  roomy: { kind: "背の高い小型車" }, sienta: { kind: "小さめの7人乗り" }, freed: { kind: "扱いやすい3列車" },
  noah: { kind: "8人乗りミニバン" }, delicad5: { kind: "四駆のミニバン", clad: true }, alphard: { kind: "高級ミニバン", paint: "#4a4a55" },
  raize: { kind: "小さなSUV", roof: "#2b3135", clad: true }, yariscross: { kind: "低燃費の小型SUV", shape: "cross", clad: true },
  vezel: { kind: "上品な小型SUV", shape: "cross", clad: true }, crosstrek: { kind: "雪道に強いSUV", shape: "cross", clad: true },
  forester: { kind: "荷物が積める四駆", clad: true }, nomade: { kind: "山道に強い5ドア", shape: "jeep", roof: "#2b3135", round: true, spare: true, clad: true },
  lc250: { kind: "大型の本格四駆", shape: "jeep", roof: "#e9e5da", clad: true }, harrier: { kind: "都会派のSUV", shape: "cross" },
  corollatouring: { kind: "低燃費のワゴン" }, levorg: { kind: "走りのいいワゴン" }, prius: { kind: "低燃費の代表格", shape: "lift" },
  civic: { kind: "走り好きの5ドア", shape: "lift" }, golf: { kind: "ドイツの定番車" }, model3: { kind: "速い電気自動車", shape: "lift" },
  leaf: { kind: "家族の電気自動車" }, roadster: { kind: "屋根が開く2人用" }, gr86: { kind: "峠が好きなクーペ" },
  fairladyz: { kind: "速いスポーツカー", roof: "#20272e" }, hiace: { kind: "何でも積めるバン" }, probox: { kind: "営業車の定番", shape: "square" },
};
export const look = (car: Car): Look => LOOK[car.id]!;
