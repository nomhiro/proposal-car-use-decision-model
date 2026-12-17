// 文字を打たずに自分のことを話すための札。押すと say が自己紹介文になり、AIには文章と同じ形で渡る。
// label に書いていないことを say に足さない（本人が言っていないことになるため）
export interface Chip { id: string; label: string; say: string }
export const CHIPS: { id: string; title: string; chips: Chip[] }[] = [
  { id: "home", title: "家族のことを教えてください", chips: [
    { id: "solo", label: "ひとり暮らし", say: "一人暮らしをしている。" },
    { id: "pair", label: "ふたり暮らし", say: "パートナーと二人で暮らしている。" },
    { id: "baby", label: "小さな子がいる", say: "小さな子どもがいる。" },
    { id: "club", label: "習い事の送迎", say: "子どもの習い事や部活の送迎がある。" },
    { id: "gone", label: "子どもは独立", say: "子どもはもう独立した。" },
    { id: "parent", label: "親の付き添い", say: "親の通院や買い物に付き添っている。" },
    { id: "dog", label: "犬も一緒", say: "犬を飼っていて、一緒に出かける。" } ] },
  { id: "past", title: "昔のクルマは？", chips: [
    { id: "first", label: "初めて持つ", say: "自分のクルマを持つのは初めて。" },
    { id: "kei", label: "軽", say: "前は軽自動車に乗っていた。" },
    { id: "sedan", label: "セダン・コンパクト", say: "前はセダンやコンパクトカーに乗っていた。" },
    { id: "van", label: "ミニバン", say: "前はミニバンに乗っていた。" },
    { id: "sports", label: "スポーツカー", say: "昔はスポーツカーに乗っていた。" },
    { id: "suv", label: "SUV・四駆", say: "前はSUVや四駆に乗っていた。" },
    { id: "miss", label: "手放して後悔", say: "昔のクルマを手放したことを、今も後悔している。" } ] },
  { id: "off", title: "休みの日は何をしますか？", chips: [
    { id: "camp", label: "キャンプ・釣り", say: "休みの日はキャンプや釣りに行く。" },
    { id: "snow", label: "山・スキー", say: "休みの日は山やスキーに行く。" },
    { id: "gear", label: "自転車や楽器を積む", say: "趣味で自転車や楽器などの大きな荷物を積む。" },
    { id: "trip", label: "遠くへ旅行", say: "休みの日は遠くまで旅行に行く。" },
    { id: "drive", label: "ドライブ", say: "休みの日は目的なくドライブするのが好き。" },
    { id: "shop", label: "買い物・カフェ", say: "休みの日は近場で買い物やカフェに行く。" },
    { id: "stay", label: "家でのんびり", say: "休みの日は家でのんびりしている。" } ] },
  { id: "house", title: "家の事情はありますか？", chips: [
    { id: "narrow", label: "道や車庫が狭い", say: "家のまわりの道や車庫が狭い。" },
    { id: "white", label: "雪が積もる", say: "冬は家のまわりに雪が積もる。" },
    { id: "plug", label: "家で充電できる", say: "自宅で電気自動車を充電できる。" },
    { id: "station", label: "駅が近い", say: "家から駅が近い。" },
    { id: "enough", label: "電車やバスで足りる", say: "ふだんの移動は電車やバスで足りている。" },
    { id: "farm", label: "畑や庭がある", say: "畑や庭の仕事がある。" },
    { id: "permit", label: "家族の許可がいる", say: "クルマを買うには家族の許可がいる。" } ] },
  { id: "must", title: "ゆずれないことは？", chips: [
    { id: "cheap", label: "とにかく安く", say: "とにかく安く済ませたい。" },
    { id: "look", label: "見た目", say: "見た目が気に入るかどうかはゆずれない。" },
    { id: "run", label: "走りの楽しさ", say: "走りの楽しさはゆずれない。" },
    { id: "fuel", label: "燃費", say: "燃費のよさはゆずれない。" },
    { id: "load", label: "荷物が積める", say: "荷物が積めることはゆずれない。" },
    { id: "step", label: "乗り降りのしやすさ", say: "乗り降りのしやすさはゆずれない。" },
    { id: "easy", label: "運転しやすさ", say: "運転しやすさはゆずれない。" } ] },
];
export const chipText = (on: ReadonlySet<string>) => CHIPS.flatMap((g) => g.chips).filter((c) => on.has(c.id)).map((c) => c.say).join("\n");
/**
 * 4つの話題から1枚ずつ選ぶ。同じ話題から選ばないので、話が食い違いにくい。
 * 「電車やバスで足りる」は、1枚でほぼ見送りになる。おまかせで遊ぶ人がクルマに会えないので引かない
 */
export function randomChips(rnd: () => number = Math.random): string[] {
  return [...CHIPS].sort(() => rnd() - .5).slice(0, 4).map((g) => { const c = g.chips.filter((x) => x.id !== "enough"); return c[Math.floor(rnd() * c.length)]!.id; });
}
