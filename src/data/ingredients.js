// 食材データ。すべて 100g あたり。
// kcal: 100gあたりのカロリー（目安）。price: 100gあたりの通販価格（null なら通販なし）。
// hours: 配送までの時間。farm: 畑で収穫できるか（収穫量は crops.js 側で管理）。
export const INGREDIENTS = {
  '米':            { kcal: 356, price: 200, hours: 1 },
  '小麦粉':        { kcal: 364, price: 80,  hours: 1 },
  '牛肉':          { kcal: 250, price: 500, hours: 6 },
  '豚肉':          { kcal: 263, price: 150, hours: 1 },
  '鶏肉':          { kcal: 200, price: 120, hours: 1 },
  '羊の内臓':      { kcal: 130, price: 300, hours: 24 },
  '牛乳':          { kcal: 61,  price: 25,  hours: 1 },
  '卵':            { kcal: 151, price: 50,  hours: 1 },
  '塩':            { kcal: 0,   price: 10,  hours: 1 },
  'オリーブオイル': { kcal: 884, price: 110, hours: 1 },
  'キャベツ':      { kcal: 23,  price: 25,  hours: 1 },
  'ビーツ':        { kcal: 43,  price: 60,  hours: 12 },
  'ヨーグルト':    { kcal: 62,  price: 40,  hours: 1 },
  '香辛料ミックス': { kcal: 300, price: 300, hours: 6 },
  'カルダモン':    { kcal: 311, price: 1500, hours: 24 },
  'ヒヨコ豆':      { kcal: 364, price: 60,  hours: 6 },
  'プランテン':    { kcal: 122, price: 50,  hours: 12 },
  '豆腐':          { kcal: 73,  price: 30,  hours: 1 },
  '味噌':          { kcal: 199, price: 60,  hours: 1 },
  '砂糖':          { kcal: 387, price: 20,  hours: 1 },
  '醤油':          { kcal: 71,  price: 25,  hours: 1 },
  'オートミール':  { kcal: 380, price: 40,  hours: 1 },
  '玉ねぎ':        { kcal: 37,  price: 15,  hours: 1 },
  '大根':          { kcal: 18,  price: 10,  hours: 1 },
  '小松菜':        { kcal: 14,  price: 35,  hours: 1 },
  // 畑の収穫物（通販なし）
  'トマト':        { kcal: 19,  price: null },
  'ナス':          { kcal: 22,  price: null },
  'ジャガイモ':    { kcal: 76,  price: null },
  'ニンジン':      { kcal: 37,  price: null },
  '唐辛子':        { kcal: 40,  price: null },
  'バジル':        { kcal: 23,  price: null },
  'キュウリ':      { kcal: 14,  price: null },
  'ほうれん草':    { kcal: 20,  price: null },
  'とうもろこし':  { kcal: 86,  price: null },
};

// 通販で買える食材の一覧（種・肥料は別扱い）
export const SHOP_ITEMS = Object.entries(INGREDIENTS)
  .filter(([, v]) => v.price != null)
  .map(([name, v]) => ({ name, price: v.price, hours: v.hours }));

// 肥料（1袋）
export const FERTILIZERS = {
  '肥料:化成肥料': { label: '化成肥料（1袋）', price: 600, hours: 1 },
  '肥料:堆肥': { label: '堆肥（1袋）', price: 800, hours: 6 },
};
