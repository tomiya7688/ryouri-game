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

  // 初期資金（試作での仮の値）
  startMoney: 3000000,

  shop: {
    startReputation: 50,
    priceMin: 30000,
    priceMax: 100000,
    priceStep: 5000,
  },

  // 毎日かかる固定費（日付が変わるときに支払う）
  fixedCosts: {
    rentPerDay: 10000,        // 家賃（月30万円相当）
    utilitiesPerDay: 3000,    // 電気・ガス基本料
    waterPerDay: 1000,        // 水道基本料
    gasPerCookMinute: 15,     // 調理のガス代（調理1分あたり）
    waterPerWatering: 20,     // 畑の水やり1回あたりの水道代
  },

  reputation: {
    good: 3,             // 量が目標の ±10%（満足）
    ok: 1,               // ±25%（普通）
    overEaten: -2,       // 多すぎて食べきれず残された
    underFed: -5,        // 少なくて満足しない
    declined: -2,        // 受付を断る
    failed: -10,         // 締切に間に合わず失注
    refused: -10,        // 量が極端に外れ、受け取り拒否
  },

  // 食事の量の判定（客の目安 kcal に対する実際の kcal の比）
  meal: {
    kcalTarget: 650,       // 注文の1食分の目安（目安の合計がこの ±10% になるように組む）
    goodLow: 0.9, goodHigh: 1.1,
    okLow: 0.75, okHigh: 1.25,
    refuseLow: 0.5, refuseHigh: 1.5,
    underPayFactor: 0.7,   // 少なすぎて不満の客は料金の一部だけ払う
  },

  orders: {
    walkInPerHour: 0.6,
    phonePerHour: 0.4,
    phoneWaitMinutes: 60,
    maxIncoming: 8,
  },

  // 車・ガソリン
  car: {
    driveMinutes: 30,           // 店⇔畑
    fuelPerDrive: 6,            // 1回の移動で使う燃料（L）
    tankLiters: 40,             // タンク容量
    startLiters: 30,            // 開始時の燃料
    gasPricePerLiter: 170,      // ガソリン 1L の値段
    refuelLitersPerStep: 10,    // 給油の単位（L）
    refuelMinutesPerStep: 5,    // 給油にかかる時間
    roadServiceFee: 8000,       // 燃料切れのロードサービス料金
    roadServiceMinutes: 120,
    roadServiceLiters: 10,
  },

  // 直売（裏手）
  stall: {
    baseMultiplier: 1.3,        // 通販価格に対する基準価格
  },
};
