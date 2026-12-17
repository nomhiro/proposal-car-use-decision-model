// 「相性」を出すのに必要な文脈。タップで答えればコードが確定させ、自由文ならDecisionが読み取る。
export interface Option { id: string; label: string; say: string; means: string }
export interface Slot { id: string; ask: string; read: string; options: Option[] }

export const SLOTS: Slot[] = [
  { id: "people", ask: "いつも何人で乗りますか", read: "本人を含めて同乗する人数は？ 6人以上で乗る機会があれば、たまにでも優先。", options: [
    { id: "one", label: "ほぼ1人", say: "ほぼ一人で乗る。", means: "主に単独で乗る。普段は運転席しか使わない" },
    { id: "two", label: "2人", say: "だいたい二人で乗る。", means: "2人で乗る" },
    { id: "four", label: "3〜4人", say: "三〜四人で乗る。", means: "3人か4人で乗る" },
    { id: "five", label: "5人", say: "五人で乗る。", means: "5人で乗る" },
    { id: "six", label: "6人以上", say: "六人以上で乗ることがある。", means: "普段の人数にかかわらず、本人込みで合計6人以上乗ることがある" } ] },
  { id: "parking", ask: "クルマはどこに停めますか", read: "この人の駐車場の条件は？", options: [
    { id: "low", label: "機械式・立体（高さ制限あり）", say: "駐車場は機械式で高さ1550mmまで。", means: "機械式や立体駐車場で、高さ1550mm前後の制限がある" },
    { id: "ok", label: "平置き・自宅", say: "駐車場は平置きで高さの制限はない。", means: "平置き、戸建て、自宅の車庫など、高さの制限がない" },
    { id: "none", label: "まだない", say: "駐車場はまだ借りていない。", means: "駐車場を持っていない、借りていない" } ] },
  { id: "use", ask: "いちばん多い出番は", read: "クルマの主な用途は？ 利用が月に数回以下なら用途より頻度を優先。趣味だけでは決めない。", options: [
    { id: "daily", label: "通勤・買い物", say: "主に通勤や買い物で使う。", means: "通勤や買い物など日常の足（仕事先への移動も含む）" },
    { id: "kids", label: "送迎・家族の用事", say: "主に子どもや家族の送迎で使う。", means: "送迎や家族のお出かけが主な出番" },
    { id: "outdoor", label: "アウトドア・旅行", say: "主にアウトドアや旅行で使う。", means: "主に屋外レジャーや旅行への移動、またはその道具を積んでの遠出" },
    { id: "drive", label: "運転そのもの", say: "運転すること自体が目的。", means: "走ること自体が主な用途" },
    { id: "work", label: "仕事・荷運び", say: "主に仕事や荷物運びで使う。", means: "通勤ではなく、業務・農作業・荷物運びに使う" },
    { id: "rare", label: "たまにしか乗らない", say: "月に1〜2回しか乗らない。", means: "用途を問わず、クルマの利用は月に数回以下" } ] },
  { id: "budget", ask: "クルマに使っていい月の金額は", read: "本人が車代にかけられる金額の月額上限は？", options: [
    { id: "b2", label: "2万円まで", say: "クルマ代は月2万円まで。", means: "月2万円くらいまで、またはとにかく安く" },
    { id: "b4", label: "4万円まで", say: "クルマ代は月4万円まで。", means: "月3〜4万円くらいまで" },
    { id: "b7", label: "7万円まで", say: "クルマ代は月7万円まで。", means: "月5〜7万円くらいまで" },
    { id: "free", label: "気にしない", say: "クルマ代の上限は特に決めていない。", means: "月額に余裕があると述べる、または上限を気にしない" } ] },
  { id: "road", ask: "よく走るのはどんな道", read: "この人がよく走る道は？", options: [
    { id: "city", label: "街なか・狭い道", say: "街なかの狭い道をよく走る。", means: "街なかや狭い道" },
    { id: "suburb", label: "郊外・バイパス", say: "郊外の道をよく走る。", means: "郊外や地方の走りやすい道" },
    { id: "highway", label: "高速で遠くまで", say: "高速道路で遠くまで走ることが多い。", means: "高速道路での長距離" },
    { id: "snow", label: "雪道・山道", say: "雪道や山道を走る。", means: "雪道、山道、未舗装路" } ] },
  { id: "skill", ask: "運転は好きですか", read: "ハンドルを握る本人の好みや不安は？ 移動先や車への興味、同乗者の感覚は含めない。", options: [
    { id: "love", label: "大好き", say: "運転が大好き。", means: "本人が運転の時間や操作を楽しむ" },
    { id: "normal", label: "ふつう", say: "運転は好きでも嫌いでもない。", means: "本人が運転自体には思い入れがなく、移動手段と考えている" },
    { id: "fear", label: "正直こわい", say: "運転は苦手で、ぶつけないか不安。", means: "本人が運転中や操作に緊張・苦手意識を感じる" } ] },
  { id: "span", ask: "1台にどれくらい乗りますか", read: "この人はクルマをどれくらいの期間で乗り換えたい？", options: [
    { id: "long", label: "壊れるまで", say: "一台を壊れるまで長く乗りたい。", means: "一台に長く乗り続けたい" },
    { id: "short", label: "数年で新しいのに", say: "数年ごとに新しい車に乗り換えたい。", means: "3〜5年で新しい車に乗り換えたい、または数年後に生活が変わる" } ] },
  { id: "cash", ask: "支払いはどちらが気楽ですか", read: "この人が望む支払い方は？", options: [
    { id: "lump", label: "まとめて払って終わり", say: "貯金からまとめて払いたい。", means: "借金やローンを避けて、まとめて払いたい" },
    { id: "monthly", label: "毎月ならしたい", say: "まとまったお金は残して毎月払いにしたい。", means: "手元のお金を残して毎月払いにしたい" },
    { id: "flat", label: "税金も車検も全部込みがいい", say: "税金や車検も込みで毎月同じ額にしたい。", means: "税金や車検も含めて定額にしたい、手続きを任せたい" } ] },
];
export const SLOT_BY_ID = new Map(SLOTS.map((s) => [s.id, s]));

/** 札の文（chips.ts）と自分の言葉を合わせた長さの上限 */
export const MAX_TEXT = 1000;
