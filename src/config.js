// ゲームの数値・ルールはここに集約する（調整用）
// 出典の書き方：「設計 §x.y」は docs/game-design.md の節、「code file:line」は設計に値がなく現状のコードの値。
// 設計で未決定の値は null にし、理由を書く。null のまま使うと動かないので、使う前に決めること。
// 実行中に値を書き換えないように、オブジェクト全体を凍結する（deepFreeze）。

const deepFreeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
};

export const CONFIG = deepFreeze({
  // 時間（分単位。1440 = 24:00）
  startDay: 1,                   // 設計に値なし（code: state.js:21 で使う開始日。現状の値を維持）
  wakeMinute: 6 * 60,            // 設計 §2：一日の始まり 6:00（前日の 24:00 に就寝）
  walkInStart: 9 * 60,           // 設計 §2：営業（来店注文）9:00〜
  walkInEnd: 17 * 60,            // 設計 §2：営業（来店注文）〜17:00
  phoneStart: 9 * 60,            // 設計 §2：電話が鳴る 9:00〜
  phoneEnd: 22 * 60,             // 設計 §2：電話が鳴る〜22:00
  dinnerMinute: 17 * 60,         // 設計 §2：客の来店は翌日 17:00〜21:00 のランダムな時刻
  serviceEndMinute: 21 * 60,     // 設計 §2：料理の締切。客が来店してから 21:00 まで（間に合わなければ失注）
  orderDueMinute: 17 * 60,       // 設計 §2 解釈メモ：料理は翌日 17:00 までに用意しておくのが基本
  gameMinutesPerRealSecond: 3,   // 設計に値なし（code: main.js:338 の進行速度。現状の値を維持）

  // 初期資金
  startMoney: 3000000,           // 設計 §12.1：初期資金 3,000,000 円（試作での仮の値）

  shop: {
    startReputation: 50,         // 設計 §4：評判の初期値 50
    priceMin: 30000,             // 設計 §3：1食 3万円〜
    priceMax: 100000,            // 設計 §3：〜10万円
    priceStep: 5000,             // 設計 §3：プレイヤーが ±5,000 円刻みで調整
  },

  // 毎日かかる固定費（翌朝の起床時に支払う）
  fixedCosts: {
    rentPerDay: 10000,           // 設計 §12.1：家賃 10,000 円／日
    utilitiesPerDay: 3000,       // 設計 §12.1：電気・ガス基本料 3,000 円／日
    waterPerDay: 1000,           // 設計 §12.1：水道基本料 1,000 円／日
    gasPerCookMinute: 15,        // 設計 §12.1：調理のガス代 15 円／調理1分
    waterPerWatering: 20,        // 設計 §12.1：畑の水やり 1 回 20 円（水道代）
  },

  // 評判の増減（設計 §3 と §12.3 の合わせ）
  reputation: {
    good: 3,                     // 設計 §3・§12.3：量が ±10%（満足）で +3
    qualityBonus: 1,             // 設計 §12.3：満足のうち品質 80 以上で +1 の加算
    qualityBonusMin: 80,         // 設計 §12.3：品質の下限 80
    bonus: 2,                    // 設計 §3：満点のボーナス +2（評判とは別のボーナス。扱いは未実装の箇所あり）
    ok: 1,                       // 設計 §3・§12.3：±25%（普通）で +1
    overEaten: -2,               // 設計 §12.3：125〜150% 食べきれず残す −2
    underFed: -5,                // 設計 §12.3：50〜75% 少なくて不満 −5
    declined: -2,                // 設計 §3・§4：受付を断る −2
    failed: -10,                 // 設計 §3：締切に間に合わず失注 −10
    refused: -10,                // 設計 §3・§12.3：受け取り拒否 −10
  },

  // 食事の量の判定（客の目安 kcal に対する実際の kcal の比）
  meal: {
    kcalTarget: 650,             // 設計 §1・§12.3：1食分の目安 650 kcal（±10% に収まるように組む）
    goodLow: 0.9, goodHigh: 1.1, // 設計 §12.3：90〜110%（満足）
    okLow: 0.75, okHigh: 1.25,   // 設計 §12.3：75〜90%、110〜125%（普通）
    refuseLow: 0.5, refuseHigh: 1.5, // 設計 §12.3：50% 未満・150% 超（受け取り拒否）
    underPayFactor: 0.7,         // 設計 §12.3：50〜75% の客は 70% を支払う
  },

  orders: {
    walkInPerHour: 0.6,          // 設計に値なし（来店確率。code: state.js:105 の現状の値を維持）
    phonePerHour: 0.4,           // 設計に値なし（電話の確率。code: state.js:113 の現状の値を維持）
    phoneWaitMinutes: 60,        // 設計 §2：電話に出ないまま 60 分経つと注文は逃げる
    maxIncoming: 8,              // 設計に値なし（同時に待てる注文の上限。code: state.js:104 の現状の値を維持）
    // 日ごとの客の多さ（設計に値なし。R23 で追加）。朝の一日ごとに 1 つ選び、
    // 来店と電話の確率に掛ける（口コミの arrivalFactor と掛け合わせる）。
    // factor 0 は客が来ない日。重みの合計は 1、factor の重み付き平均は約 1 にして、
    // 1 日の平均の客数を今の値のまま保つ。
    dailyDemand: [
      { factor: 0,   weight: 0.15 }, // 客が来ない日
      { factor: 0.6, weight: 0.22 }, // 少ない日
      { factor: 1.0, weight: 0.33 }, // いつも通りの日
      { factor: 1.5, weight: 0.20 }, // 混む日
      { factor: 2.5, weight: 0.10 }, // 大入りの日（複数の客が続けて来る）
    ],
  },

  // 車・ガソリン（設計 §12.2）
  car: {
    driveMinutes: 30,            // 設計 §9・§12.2：店⇔畑 30 分
    fuelPerDrive: 6,             // 設計 §12.2：1 回の移動で 6 L
    tankLiters: 40,              // 設計 §12.2：タンク容量 40 L
    startLiters: 30,             // 設計 §12.2：開始時 30 L
    gasPricePerLiter: 170,       // 設計 §12.1・§12.2：ガソリン 1 L 170 円
    refuelLitersPerStep: 10,     // 設計 §12.2：給油は 10 L ずつ
    refuelMinutesPerStep: 5,     // 設計 §12.2：1 段階 5 分
    roadServiceFee: 8000,        // 設計 §12.2：ロードサービス 8,000 円
    roadServiceMinutes: 120,     // 設計 §12.2：ロードサービス 2 時間
    roadServiceLiters: 10,       // 設計 §12.2：ロードサービスは 10 L
  },

  // 直売（裏手）
  stall: {
    baseMultiplier: 1.3,         // 設計 §12.5：基準価格は通販価格の 1.3 倍
  },

  // 街の通行人（設計 §14.1 では未決定。決定は docs/decisions.md の表による）
  walkers: {
    // 止まりすぎ：30 秒以上、半径 0.2 m 以内で止まっていたら数える（docs/decisions.md「止まりすぎの基準」）。
    // 15 秒で家に戻す動きは別の挙動なので、この値とは別で、src/world.js に残す（失敗とは数えない）。
    stallSec: 30,
    walkSpeedMin: 0.8,           // 歩く速さの下限 m/s（docs/decisions.md「通行人の歩く速さ」。今のコードの値）
    walkSpeedMax: 1.6,           // 歩く速さの上限 m/s（同上）
  },
});
