// ゲームの数値・ルールはここに集約する（調整用）
export const CONFIG = {
  // 時間（分単位。1440 = 24:00）
  startDay: 1,
  startMinute: 9 * 60,
  wakeMinute: 6 * 60,            // 翌朝の起床時刻（24:00 に就寝）
  walkInStart: 9 * 60,
  walkInEnd: 17 * 60,
  phoneStart: 9 * 60,
  phoneEnd: 22 * 60,
  dinnerMinute: 17 * 60,         // 夜ご飯。客は 17:00〜21:00 に来店
  serviceEndMinute: 21 * 60,     // 料理の締切（客の来店後もここまで）
  gameMinutesPerRealSecond: 3,   // 進行速度

  startMoney: 500000,

  shop: {
    startReputation: 50,
    priceMin: 30000,
    priceMax: 100000,
    priceStep: 5000,
  },

  reputation: {
    served: 1,
    servedGood: 3,       // kcal が目標の ±10%
    declined: -2,        // 受付を断る
    failed: -10,         // 締切に間に合わず失注
    refused: -10,        // kcal が大きく外れ、客が受け取り拒否
  },

  meal: {
    kcalTarget: 650,
    goodTolerance: 0.10,
    okTolerance: 0.25,
  },

  orders: {
    walkInPerHour: 0.6,   // 営業時間中、来店注文の確率/時間
    phonePerHour: 0.4,    // 電話の確率/時間
    phoneWaitMinutes: 60, // 電話に出ないと逃げる
    maxIncoming: 8,
  },

  car: {
    driveMinutes: 30,     // 店⇔畑
  },

  // 直売（裏手）
  stall: {
    baseMultiplier: 1.0,
  },
};
