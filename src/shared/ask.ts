/**
 * 画面で聞く順番。札で話す話題（CHIPS）と、1つだけ選ぶ条件（SLOTS）を交ぜる。どれも飛ばせる。
 * 途中で始める人のために、当たり外れにいちばん効く予算を前に置く（eval/persona/drop.ts）
 */
export const ORDER = ["past", "home", "budget", "people", "use", "parking", "house", "must", "off", "cash"];
