--!strict
-- GameLogic.luau
-- Pure Luau logic mirrored from src/game/state.js, farm.js, and customers.js.

local Config = require(script.Parent.Config)
local Data = require(script.Parent.Data)

local GameLogic = {}

local function defaultRng(): number
	return math.random()
end

function GameLogic.clamp(x: number, lo: number, hi: number): number
	if x < lo then
		return lo
	elseif x > hi then
		return hi
	end
	return x
end

function GameLogic.dayOf(now: number): number
	return math.floor(now / Config.DAY) + 1
end

function GameLogic.minuteOf(now: number): number
	return now % Config.DAY
end

function GameLogic.fmtTime(now: number): string
	local m = GameLogic.minuteOf(now)
	local hh = math.floor(m / 60)
	local mm = math.floor(m % 60)
	return string.format("%d日目 %02d:%02d", GameLogic.dayOf(now), hh, mm)
end

function GameLogic.yen(n: number): string
	local s = tostring(math.floor(n + 0.5))
	local neg = false
	if string.sub(s, 1, 1) == "-" then
		neg = true
		s = string.sub(s, 2)
	end
	local formatted = string.reverse((string.gsub(string.reverse(s), "(%d%d%d)", "%1,")))
	if string.sub(formatted, 1, 1) == "," then
		formatted = string.sub(formatted, 2)
	end
	return (neg and "-" or "") .. formatted .. "円"
end

function GameLogic.kcalOf(ingredients: { [string]: number }): number
	local sum = 0
	for name, grams in pairs(ingredients) do
		local ing = Data.Ingredients[name]
		if ing then
			sum += (ing.kcal or 0) * grams / 100
		end
	end
	return sum
end

function GameLogic.standardKcal(dishName: string): number
	local dish = Data.DishByName[dishName]
	if not dish then
		return 0
	end
	return math.floor(GameLogic.kcalOf(dish.ingredients) + 0.5)
end

function GameLogic.suggestedPrice(dishNames: { string }): number
	if #dishNames == 0 then
		return Config.shop.priceMin
	end
	local totalRarity = 0
	for _, name in ipairs(dishNames) do
		local dish = Data.DishByName[name]
		totalRarity += dish and dish.rarity or 1
	end
	local avgRarity = totalRarity / #dishNames
	local priceMin = Config.shop.priceMin
	local priceMax = Config.shop.priceMax
	local priceStep = Config.shop.priceStep
	local f = GameLogic.clamp(((avgRarity - 1) / 4) * 0.7 + 0.15, 0, 1)
	local raw = priceMin + f * (priceMax - priceMin)
	return math.floor(raw / priceStep + 0.5) * priceStep
end

function GameLogic.judgeMeal(actual: number, target: number): { verdict: string, ratio: number }
	if target <= 0 then
		return { verdict = "refused", ratio = 0 }
	end
	local r = actual / target
	local m = Config.meal
	if r < m.refuseLow or r > m.refuseHigh then
		return { verdict = "refused", ratio = r }
	end
	if r >= m.goodLow and r <= m.goodHigh then
		return { verdict = "good", ratio = r }
	end
	if r >= m.okLow and r <= m.okHigh then
		return { verdict = "ok", ratio = r }
	end
	if r > m.okHigh then
		return { verdict = "overEaten", ratio = r }
	end
	return { verdict = "underFed", ratio = r }
end

function GameLogic.randomWeather(rng: (() -> number)?): string
	local nextRng = rng or defaultRng
	local total = 0
	for _, key in ipairs(Config.weatherOrder) do
		total += Config.weathers[key].weight
	end
	local r = nextRng() * total
	for _, key in ipairs(Config.weatherOrder) do
		r -= Config.weathers[key].weight
		if r <= 0 then
			return key
		end
	end
	return "sunny"
end

function GameLogic.rollWeatherForecast(rng: (() -> number)?): { forecast: string, actual: string }
	local nextRng = rng or defaultRng
	local actual = GameLogic.randomWeather(nextRng)
	local forecast = actual
	if nextRng() >= Config.forecastHit then
		local near = Config.forecastMiss[actual]
		local idx = math.floor(nextRng() * #near) + 1
		forecast = near[GameLogic.clamp(idx, 1, #near)]
	end
	return { forecast = forecast, actual = actual }
end

function GameLogic.rollDemand(rng: (() -> number)?): number
	local nextRng = rng or defaultRng
	local r = nextRng()
	local list = Config.orders.dailyDemand
	for _, entry in ipairs(list) do
		r -= entry.weight
		if r < 0 then
			return entry.factor
		end
	end
	return list[#list].factor
end

GameLogic.FLAVOR_REQUESTS = {
	-- salt
	{ id = "strong", label = "味濃いめで", salt = 1.6, weight = 4 },
	{ id = "light", label = "味薄めで", salt = 0.6, weight = 4 },
	{ id = "slightly_strong", label = "少しだけ濃いめで", salt = 1.25, weight = 3 },
	{ id = "very_strong", label = "塩気をしっかり効かせて（しょっぱいくらいで）", salt = 2.0, weight = 2 },
	{ id = "slightly_light", label = "ほんのり薄めで", salt = 0.8, weight = 2 },
	{ id = "almost_unsalted", label = "素材の味だけで（ほぼ無塩で）", salt = 0.3, weight = 1 },
	{ id = "salty_snack", label = "おつまみっぽい塩辛さで", salt = 1.8, weight = 1 },
	{ id = "bland_hospital", label = "病院食みたいな薄さで", salt = 0.4, weight = 1 },
	-- char
	{ id = "toasty", label = "香ばしく（焦がし気味で）", char = { 0.2, 0.45 }, weight = 2 },
	{ id = "smoky", label = "スモーキーに（燻製風に）", char = { 0.25, 0.5 }, weight = 2 },
	{ id = "well_charred", label = "焦げ目をしっかり付けて", char = { 0.55, 0.8 }, weight = 1 },
	{ id = "no_char", label = "焦がさずに仕上げて", char = { 0, 0.05 }, weight = 1 },
	{ id = "tiny_burn", label = "ほんの少しだけ焦がして", char = { 0.08, 0.2 }, weight = 1 },
	-- unknown
	{ id = "mystery", label = "なんとなく特別な風味で", weight = 2, unknown = true },
	{ id = "nostalgia", label = "昔食べた味を思い出す感じで", weight = 1, unknown = true },
	{ id = "mood", label = "今日の気分っぽい味で", weight = 1, unknown = true },
	{ id = "secret", label = "店主のひみつの味で", weight = 1, unknown = true },
	{ id = "invisible", label = "目に見えない風味で", weight = 1, unknown = true },
	{ id = "dream", label = "夢に出てきた味で", weight = 1, unknown = true },
	{ id = "rainy", label = "雨の日っぽい味で", weight = 1, unknown = true },
	{ id = "season", label = "季節を感じる風味で（でも季節は言わない）", weight = 1, unknown = true },
	{ id = "purple", label = "紫っぽい味で", weight = 1, unknown = true },
	{ id = "sixth_sense", label = "第六感に訴える味で", weight = 1, unknown = true },
	-- garnish (no effect on tasteFit)
	{ id = "colorful", label = "彩りよく、と頼む", weight = 2 },
	{ id = "pretty_plate", label = "器は白でと頼む", weight = 1 },
	{ id = "aroma_only", label = "香りだけ楽しみたいと言う", weight = 1 },
	{ id = "name_sound", label = "料理名の響きが良い感じで", weight = 1 },
	{ id = "sparkle", label = "キラキラ感のある盛り付けで", weight = 1 },
	{ id = "lucky_color", label = "運気の上がりそうな色合いで", weight = 1 },
	{ id = "chopstick", label = "箸休めが欲しいと言う", weight = 1 },
	{ id = "gentle_hello", label = "「いつもの感じで」とだけ言う", weight = 1 },
}

function GameLogic.rollFlavorRequest(rng: (() -> number)?): any
	local nextRng = rng or defaultRng
	if nextRng() < 0.6 then
		return nil
	end
	local total = 0
	for _, f in ipairs(GameLogic.FLAVOR_REQUESTS) do
		total += f.weight
	end
	local r = nextRng() * total
	for _, f in ipairs(GameLogic.FLAVOR_REQUESTS) do
		r -= f.weight
		if r <= 0 then
			return f
		end
	end
	return GameLogic.FLAVOR_REQUESTS[1]
end

function GameLogic.tasteFit(plate: { saltRatio: number?, char: number? }, request: any): number
	if not request then
		return 100
	end
	if request.unknown then
		return 70
	end
	if request.salt then
		local t = request.salt
		local diff = math.abs((plate.saltRatio or 1) - t) / t
		return math.max(0, math.floor(100 - diff * 100 + 0.5))
	end
	if request.char then
		local c = plate.char or 0
		local lo = request.char[1]
		local hi = request.char[2]
		if c >= lo and c <= hi then
			return 100
		end
		local d = (c < lo) and (lo - c) or (c - hi)
		return math.max(0, math.floor(100 - d * 300 + 0.5))
	end
	return 100
end

local UNEXPLAINED_COMPLAINTS = {
	"なぜか文句を言われた",
	"「特に理由はないけど」と文句を言われた",
	"「なんか違う」と言われた",
	"店の空気が合わないと言われた",
	"席の位置が気に入らないらしい",
	"伝票の字が読みにくいと言われた",
	"水の温度が気になったらしい",
	"料理が出てくる順番が不満だったらしい",
	"隣の席の話し声が気になったらしい",
	"「店の看板が曲がってる」と言われた",
	"「前に来た時の方が良かった」と言われた",
	"注文してから出てくるまでが長かったらしい",
	"皿の色が好みじゃなかったらしい",
	"お冷やのコップの柄が気になったらしい",
	"「もう少し静かに食べたい」と言われた",
	"店内のBGMの音量が気になったらしい",
	"「店の前の道が混んでいる」と言われた",
	"会計のときの言い回しが引っかかったらしい",
	"「なんとなく」と言われた",
	"「ちょっと気分じゃない」と言われた",
	"窓の外の景色が気に入らなかったらしい",
	"椅子の高さが合わないと言われた",
}

local BASE_COMMENTS = { "二度と来ない", "少し残念", "普通においしい", "また来たい", "素晴らしい味でした" }
local LUCKY_COMMENTS = {
	"たまたま機嫌が良かったのかも",
	"店の雰囲気も良かった",
	"待ち時間は気にならなかった",
	"気分次第で評価が変わりそう",
	"店主の声かけが嬉しかった",
}

local function pick(rng: () -> number, arr: { string }): string
	local idx = math.floor(rng() * #arr) + 1
	return arr[GameLogic.clamp(idx, 1, #arr)]
end

local function shuffled(rng: () -> number, arr: { string }): { string }
	local a = table.clone(arr)
	for i = #a, 2, -1 do
		local j = math.floor(rng() * i) + 1
		a[i], a[j] = a[j], a[i]
	end
	return a
end

function GameLogic.complaintLine(rng: (() -> number)?, ctx: { [string]: any }?): string
	local nextRng = rng or defaultRng
	local c = ctx or {}
	local reasons = {}
	if c.char ~= nil and c.char > 0.7 then
		table.insert(reasons, "焦げた味が苦いと言われた")
	end
	if c.coreC ~= nil and c.coreC < 70 then
		table.insert(reasons, "中心が生っぽいと言われた")
	end
	if c.saltRatio ~= nil and c.saltRatio > 1.4 then
		table.insert(reasons, "しょっぱすぎると言われた")
	end
	if c.saltRatio ~= nil and c.saltRatio < 0.6 then
		table.insert(reasons, "味がぼやけていると言われた")
	end
	if c.kcal ~= nil and c.targetKcal and c.targetKcal > 0 then
		local r = c.kcal / c.targetKcal
		if r > 1.25 then
			table.insert(reasons, "量が多すぎて胃がもたれたらしい")
		elseif r < 0.8 then
			table.insert(reasons, "量が少なくて物足りないと言われた")
		end
	end
	if c.price ~= nil and c.suggested and c.suggested > 0 and c.price / c.suggested > 1.25 then
		table.insert(reasons, "値段が高すぎると言われた")
	end
	if c.quality ~= nil and c.quality < 40 then
		table.insert(reasons, "全体の出来が残念だと言われた")
	end
	if c.request and c.fit ~= nil and c.fit < 60 and not c.request.unknown then
		table.insert(reasons, "注文どおりの味になっていないと言われた")
	end

	local pool = {}
	if #reasons > 0 and nextRng() < 0.7 then
		pool = reasons
	else
		for _, s in ipairs(reasons) do
			table.insert(pool, s)
		end
		for _, s in ipairs(UNEXPLAINED_COMPLAINTS) do
			table.insert(pool, s)
		end
	end
	return pick(nextRng, pool)
end

function GameLogic.reviewComment(rng: (() -> number)?, ctx: { [string]: any }?): string
	local nextRng = rng or defaultRng
	local c = ctx or {}
	local stars = GameLogic.clamp(math.floor((c.stars or 3) + 0.5), 1, 5)
	local good = {}
	local bad = {}
	local q = c.quality
	if q ~= nil and q >= 85 then
		table.insert(good, "出来がとても良かった")
		table.insert(good, "一口ごとに満足した")
	end
	if q ~= nil and q < 50 then
		table.insert(bad, "全体にぼやけた味だった")
	end
	if c.char ~= nil and c.char > 0.7 then
		table.insert(bad, "焦げの苦味が気になった")
	end
	if c.coreC ~= nil and c.coreC < 70 then
		table.insert(bad, "中まで火が通っていなかった")
	end
	if c.saltRatio ~= nil and c.saltRatio > 1.4 then
		table.insert(bad, "塩気がきつかった")
	end
	if c.saltRatio ~= nil and c.saltRatio < 0.6 then
		table.insert(bad, "味が薄く感じた")
	end
	if c.kcal ~= nil and c.targetKcal and c.targetKcal > 0 then
		local r = c.kcal / c.targetKcal
		if r > 1.2 then
			table.insert(bad, "ボリュームがありすぎて食べきれなかった")
		end
		if r < 0.8 then
			table.insert(bad, "量が少なめに感じた")
		end
	end
	if c.price ~= nil and c.suggested and c.suggested > 0 then
		local r = c.price / c.suggested
		if r > 1.25 then
			table.insert(bad, "値段のわりには物足りなかった")
		end
		if r < 0.9 then
			table.insert(good, "この値段でこの味は嬉しい")
		end
	end
	if c.request and c.fit ~= nil and not c.request.unknown and (c.request.salt ~= nil or c.request.char ~= nil) then
		if c.fit >= 85 then
			table.insert(good, "注文どおりの味で嬉しかった")
		elseif c.fit < 60 then
			table.insert(bad, "頼んだ味とは違った")
		end
	end

	local pool = {}
	if stars >= 4 then
		pool = good
	elseif stars <= 2 then
		pool = bad
	else
		for _, s in ipairs(good) do
			table.insert(pool, s)
		end
		for _, s in ipairs(bad) do
			table.insert(pool, s)
		end
	end

	local frags = shuffled(nextRng, pool)
	if #frags == 0 or nextRng() < 0.25 then
		table.insert(frags, pick(nextRng, LUCKY_COMMENTS))
	end

	local chosen = {}
	for i = 1, math.min(2, #frags) do
		table.insert(chosen, frags[i])
	end

	local text = BASE_COMMENTS[stars] .. "。" .. table.concat(chosen, "。")
	if c.complaint then
		text ..= "。ただ、" .. GameLogic.complaintLine(nextRng, c)
	end
	return text
end

return GameLogic
