// 畑で育てられる作物。日数は実際より圧縮している。
// moistMin/moistMax: 適正な土の水分。yield: 1株あたりの収穫数（個）。gramsPerPiece: 1個のグラム数。
export const CROPS = {
  'トマト':     { growDays: 7,  moistMin: 40, moistMax: 70, yield: 3, gramsPerPiece: 150, seedPrice: 300, seedHours: 2 },
  'キュウリ':   { growDays: 6,  moistMin: 50, moistMax: 80, yield: 3, gramsPerPiece: 100, seedPrice: 250, seedHours: 2 },
  'ナス':       { growDays: 8,  moistMin: 40, moistMax: 70, yield: 3, gramsPerPiece: 80,  seedPrice: 300, seedHours: 2 },
  '小松菜':     { growDays: 3,  moistMin: 45, moistMax: 75, yield: 4, gramsPerPiece: 100, seedPrice: 150, seedHours: 1 },
  'ほうれん草': { growDays: 4,  moistMin: 45, moistMax: 75, yield: 4, gramsPerPiece: 100, seedPrice: 150, seedHours: 1 },
  'ジャガイモ': { growDays: 9,  moistMin: 35, moistMax: 65, yield: 4, gramsPerPiece: 120, seedPrice: 200, seedHours: 3 },
  'ニンジン':   { growDays: 7,  moistMin: 40, moistMax: 70, yield: 4, gramsPerPiece: 120, seedPrice: 150, seedHours: 2 },
  '大根':       { growDays: 4,  moistMin: 45, moistMax: 75, yield: 3, gramsPerPiece: 800, seedPrice: 120, seedHours: 1 },
  '玉ねぎ':     { growDays: 10, moistMin: 30, moistMax: 60, yield: 4, gramsPerPiece: 200, seedPrice: 200, seedHours: 3 },
  'とうもろこし': { growDays: 9, moistMin: 45, moistMax: 75, yield: 2, gramsPerPiece: 250, seedPrice: 250, seedHours: 3 },
  'バジル':     { growDays: 5,  moistMin: 40, moistMax: 70, yield: 3, gramsPerPiece: 15,  seedPrice: 300, seedHours: 2 },
  '唐辛子':     { growDays: 8,  moistMin: 35, moistMax: 65, yield: 4, gramsPerPiece: 5,   seedPrice: 300, seedHours: 2 },
};
