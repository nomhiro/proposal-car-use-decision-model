import { CARS, type Car } from "./cars";
/** クルマの種類。1台を直接選ばせると似た車どうしで票が割れるので、先に種類で聞く */
export interface Kind { id: string; name: string; who: string; cars: string[] }
export const KINDS: Kind[] = [
  { id: "keislide", name: "軽のスライドドア車", who: "4人まで。子どもや親の乗り降り、買い物、狭い道。維持費を抑えたい人", cars: ["nbox", "spacia", "delicamini", "canbus"] },
  { id: "keismall", name: "背の低い軽", who: "4人まで。一人か二人の近所の足や通勤。いちばん安く持ちたい人", cars: ["none", "miraes", "sakura"] },
  { id: "keisuv", name: "軽のSUV", who: "4人まで。雪道、林道、釣りやキャンプを、小さく安い車で楽しむ人", cars: ["hustler", "jimny"] },
  { id: "compact", name: "コンパクトカー", who: "5人まで。一人から小家族の通勤、高速、たまの遠出。立体駐車場にも入り、運転しやすく手頃", cars: ["yaris", "fit", "swift"] },
  { id: "slide", name: "小型のスライドドア車と小さめのミニバン", who: "5〜7人。子どもの送迎、高齢の親の乗り降り、習い事やチームの送迎。大きすぎる車は困る人", cars: ["roomy", "sienta", "freed"] },
  { id: "minivan", name: "大きめのミニバン", who: "7〜8人。大人数、介護、広い室内が必要な家族。予算と駐車場に余裕がある人", cars: ["noah", "delicad5", "alphard"] },
  { id: "smallsuv", name: "小型SUV", who: "5人まで。雪道や林道も走りつつ、普段は夫婦や小家族で使う。見晴らしと乗り降りのしやすさ", cars: ["raize", "yariscross", "vezel"] },
  { id: "bigsuv", name: "本格SUV、大きめのSUV", who: "深い雪や悪路に通う、大きな荷物で遠出する人。予算に余裕がある人", cars: ["crosstrek", "forester", "nomade", "lc250", "harrier"] },
  { id: "wagon", name: "ワゴン、セダン、上質なハッチバック", who: "5人まで。長い距離を落ち着いて走る、外回り、荷物と燃費と見た目を両立したい人。立体駐車場にも入る", cars: ["corollatouring", "levorg", "prius", "civic", "golf", "model3", "leaf"] },
  { id: "sports", name: "スポーツカー", who: "運転そのものが目的で、人も荷物もほとんど乗せない人", cars: ["roadster", "gr86", "fairladyz"] },
  { id: "work", name: "商用バン、軽トラック、営業車", who: "仕事道具、農作業、汚れる大きな道具を運ぶ人", cars: ["nvan", "hijet", "hiace", "probox"] },
];
export const KIND_OF = new Map(KINDS.flatMap((k) => k.cars.map((id) => [id, k.id] as const)));
export const carsOf = (k: Kind): Car[] => k.cars.map((id) => CARS.find((c) => c.id === id)!);
