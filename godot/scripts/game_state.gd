extends Node
## ゲーム全体の状態とルール（時間・注文・電話・調理・提供・通販・直売・畑・給油・食事・固定費）を管理する Autoload。

signal state_changed
signal served(order: Dictionary)
signal order_received(channel: String)
signal day_ended(report: Dictionary)
signal cut_requested(ing_name: String)

const SAVE_PATH := "user://save.dat"
const SAVE_VERSION := 1
const SAVE_KEYS := ["now", "money", "reputation", "location", "weather", "weather_forecast", "next_weather", "demand",
	"fuel", "hunger", "mood", "stock", "carried", "plates", "prep", "pan", "deliveries", "incoming", "accepted", "ringing",
	"listings", "reviews", "plots", "logs", "_next_id", "today", "last_report"]

const DAY := 1440

# 町の店の材料の値段（通販を 1.0 とする）。その場で手に入る分だけ高い
const STORE_RATES := {"convenience": 1.5, "supermarket": 1.2, "farm_stand": 1.1}
const CONVENIENCE_ITEMS := ["米", "卵", "牛乳", "塩", "玉ねぎ", "小麦粉", "豚肉", "鶏肉"]
# 常温でしまう物は蔵（種も蔵）。ここに無い食材は冷蔵庫
const KURA_ITEMS := ["米", "小麦粉", "塩", "砂糖", "醤油", "味噌", "みりん", "お酢", "ナンプラー", "はちみつ",
	"オリーブオイル", "ごま油", "パーム油", "ごま", "ピーナッツ", "香辛料ミックス", "カルダモン", "サフラン", "ターメリック", "タマリンド",
	"ヒヨコ豆", "レンズ豆", "赤インゲン豆", "ササゲ", "エグシ種", "オートミール", "コーンミール", "セモリナ粉", "クスクス", "ブルグル", "テフ粉",
	"春雨", "パスタ", "米麺", "玉ねぎ", "ジャガイモ", "サツマイモ", "タロイモ", "かぼちゃ", "にんにく"]
const STORAGE_NAMES := {"fridge": "冷蔵庫", "kura": "蔵"}
# 直売所の買い取り値（通販を 1.0 とする）。1.0 を超えると買って売るだけで増える
const FARM_STAND_BUY_RATE := 0.8

var rng := RandomNumberGenerator.new()
var now: int = 6 * 60
var money: int = 3000000
var reputation: float = 50.0
var location: String = "shop" # "shop" | "farm"
var weather: String = "sunny"
var weather_forecast: String = "sunny"
var next_weather: String = "sunny"
var demand: float = 1.0
var fuel: float = 30.0
var hunger: float = 100.0
var mood: float = 100.0

var stock: Dictionary = {}       # 冷蔵庫と蔵の中身。食材名 -> g / 種 '種:作物名' -> 袋
var carried: Dictionary = {}     # 手荷物。調理・出荷・出品・種まきに使えるのはここの分だけ。単位は stock と同じ
var plates: Array = []           # 料理 { id, dish, grams, kcal, quality, salt_ratio, char, core_c, reasons }
var prep: Dictionary = {}        # 下ごしらえ中 { dish, amounts, cuts }
var pan: Dictionary = {}         # 火にかけた鍋 { dish, amounts, cut_score, salt_added, heat, sim }
var deliveries: Array = []       # 通販 { items: { key: qty }, at, at_door, missed }。at_door は配達の人が入口で待っている
var incoming: Array = []         # 未受付の注文
var accepted: Array = []         # 受付済み注文
var ringing: Dictionary = {}     # 電話着信中 { at }
var listings: Array = []         # 裏手の直売 { id, kind:'g'|'plate', name, qty, base, price, plate? }
var reviews: Array = []          # 口コミ { day, dish, stars, text }
var plots: Array = []            # 畑 12 区画
var logs: Array[String] = []
var today: Dictionary = {}       # 今日の集計 { sales, served, failed, money, reputation }
var last_report: Dictionary = {}
var running := true              # false の間は時間が進まない（開始画面）
var save_path := SAVE_PATH

var _next_id := 1
var _minute_accum := 0.0
var _initialized := false

func _ready() -> void:
	if _initialized:
		return
	_initialized = true
	rng.randomize()
	_reset_state()

func _reset_state() -> void:
	var cfg := GameData.config
	var start_day := int(cfg.get("startDay", 1))
	var wake_min := int(cfg.get("wakeMinute", 360))
	now = (start_day - 1) * DAY + wake_min
	money = int(cfg.get("startMoney", 3000000))
	reputation = float(cfg.get("shop", {}).get("startReputation", 50))
	fuel = float(cfg.get("car", {}).get("startLiters", 30))
	hunger = 100.0
	mood = 100.0
	location = "shop"
	weather = FarmSim.random_weather(rng)
	var next_w := FarmSim.roll_weather_forecast(rng)
	weather_forecast = next_w["forecast"]
	next_weather = next_w["actual"]
	demand = _roll_demand()
	plots = FarmSim.create_plots()
	stock = {"米": 1000, "牛肉": 500, "玉ねぎ": 400, "塩": 200, "トマト": 450, "卵": 300, "種:トマト": 2}
	carried = {}
	plates.clear()
	prep = {}
	pan = {}
	deliveries.clear()
	incoming.clear()
	accepted.clear()
	ringing.clear()
	listings.clear()
	reviews.clear()
	logs.clear()
	last_report = {}
	_start_today()
	add_log("一膳食堂を開店した（初期資金 %s）" % GameData.format_yen(money))
	_spawn_order("walkin")
	state_changed.emit()

func _process(delta: float) -> void:
	if not running:
		return
	var rate := float(GameData.config.get("gameMinutesPerRealSecond", 3))
	_minute_accum += delta * rate
	if _minute_accum >= 1.0:
		var mins := int(_minute_accum)
		_minute_accum -= mins
		advance(mins)

func day_of(t: int = -1) -> int:
	return int((now if t < 0 else t) / DAY) + 1

func minute_of(t: int = -1) -> int:
	return (now if t < 0 else t) % DAY

func fmt_time(t: int = -1) -> String:
	var v := now if t < 0 else t
	var m := v % DAY
	return "%d日目 %02d:%02d" % [int(v / DAY) + 1, int(m / 60), m % 60]

func add_log(msg: String) -> void:
	logs.append(msg)
	if logs.size() > 40:
		logs.pop_front()

func _roll_demand() -> float:
	var list: Array = GameData.config.get("orders", {}).get("dailyDemand", [])
	if list.is_empty():
		return 1.0
	var r := rng.randf()
	for d in list:
		r -= float(d.get("weight", 0.0))
		if r < 0.0:
			return float(d.get("factor", 1.0))
	return float(list.back().get("factor", 1.0))

func suggested_price(dish_names: Array) -> int:
	if dish_names.is_empty():
		return 30000
	var sum_r := 0.0
	for n in dish_names:
		sum_r += float(GameData.dish_info(n).get("rarity", 1))
	var avg_r := sum_r / dish_names.size()
	var shop: Dictionary = GameData.config.get("shop", {})
	var pmin := float(shop.get("priceMin", 30000))
	var pmax := float(shop.get("priceMax", 100000))
	var step := float(shop.get("priceStep", 5000))
	var f: float = clampf(((float(avg_r) - 1.0) / 4.0) * 0.7 + 0.15, 0.0, 1.0)
	return int(round((pmin + f * (pmax - pmin)) / step) * step)

func _spawn_order(channel: String) -> void:
	if GameData.dishes.is_empty():
		return
	var d: Dictionary = GameData.dishes[rng.randi_range(0, GameData.dishes.size() - 1)]
	var names: Array = [d["name"]]
	var order: Dictionary = {
		"id": _next_id,
		"channel": channel,
		"dishes": names,
		"request": CustomerSim.roll_flavor_request(rng),
		"kcal": GameData.standard_kcal(d["name"]),
		"suggested": suggested_price(names),
		"price": 0,
		"created_at": now,
		"arrive_at": 0,
		"deadline": 0,
	}
	_next_id += 1
	incoming.append(order)
	order_received.emit(channel)
	add_log("新しい注文（%s）：%s" % ["来店" if channel == "walkin" else "電話", "、".join(names)])

func accept_order(order_id: int, price: int) -> bool:
	var shop: Dictionary = GameData.config.get("shop", {})
	var clamped_price := int(clamp(price, int(shop.get("priceMin", 30000)), int(shop.get("priceMax", 100000))))
	for i in range(incoming.size()):
		var o: Dictionary = incoming[i]
		if int(o["id"]) == order_id:
			incoming.remove_at(i)
			var next_day_base := day_of(now) * DAY
			o["price"] = clamped_price
			o["arrive_at"] = next_day_base + int(GameData.config.get("dinnerMinute", 17 * 60)) + rng.randi_range(0, 240)
			o["deadline"] = next_day_base + int(GameData.config.get("serviceEndMinute", 21 * 60))
			accepted.append(o)
			add_log("注文を受付：%s（%s）" % ["、".join(o["dishes"]), GameData.format_yen(clamped_price)])
			state_changed.emit()
			return true
	return false

func decline_order(order_id: int) -> void:
	for i in range(incoming.size()):
		if int(incoming[i]["id"]) == order_id:
			incoming.remove_at(i)
			var pen := int(GameData.config.get("reputation", {}).get("declined", -2))
			reputation = clamp(reputation + pen, 0.0, 100.0)
			add_log("注文を断った（評判 %d）" % pen)
			state_changed.emit()
			return

func answer_phone() -> bool:
	if ringing.is_empty():
		return false
	ringing.clear()
	_spawn_order("phone")
	add_log("電話に出て注文を聞いた")
	state_changed.emit()
	return true

func can_cook(dish_name: String) -> Dictionary:
	var d := GameData.dish_info(dish_name)
	if d.is_empty():
		return {"ok": false, "missing": ["料理なし"]}
	var missing: Array[String] = []
	var ings: Dictionary = d.get("ingredients", {})
	for ing_name in ings.keys():
		if ing_name == "水":
			continue
		var need := int(ings[ing_name])
		var have := int(carried.get(ing_name, 0))
		if have < need:
			missing.append("%s(不足%dg)" % [ing_name, need - have])
	return {"ok": missing.is_empty(), "missing": missing}

# ----- 案内 -----

## 受けた注文のうち、まだ皿がない料理の一覧
func pending_dishes() -> Array[String]:
	var ready: Dictionary = {}
	for pl in plates:
		ready[pl["dish"]] = int(ready.get(pl["dish"], 0)) + 1
	if not pan.is_empty():
		ready[pan["dish"]] = int(ready.get(pan["dish"], 0)) + 1
	var out: Array[String] = []
	for o in accepted:
		for dish in o["dishes"]:
			if int(ready.get(dish, 0)) > 0:
				ready[dish] = int(ready[dish]) - 1
			else:
				out.append(str(dish))
	return out

## pending_dishes を作るのに足りない食材（在庫と手荷物を引いた g。include_incoming なら配送中も引く）
func missing_for_orders(include_incoming: bool = true) -> Dictionary:
	var need: Dictionary = {}
	for dish in pending_dishes():
		var ings: Dictionary = GameData.dish_info(dish).get("ingredients", {})
		for ing in ings.keys():
			if ing != "水":
				need[ing] = int(need.get(ing, 0)) + int(ings[ing])
	var coming: Dictionary = carried.duplicate()
	if include_incoming:
		for d in deliveries:
			for ing in (d.get("items", {}) as Dictionary).keys():
				coming[ing] = int(coming.get(ing, 0)) + int(d["items"][ing])
	var out: Dictionary = {}
	for ing in need.keys():
		var short := int(need[ing]) - int(stock.get(ing, 0)) - int(coming.get(ing, 0))
		if short > 0:
			out[ing] = short
	return out

## 足りない食材を 100g 単位でまとめて通販する。注文した品数を返す
func buy_missing() -> int:
	var missing := missing_for_orders()
	var count := 0
	for ing in missing.keys():
		if buy_online(ing, int(ceil(float(missing[ing]) / 100.0)) * 100):
			count += 1
	return count

## 画面上に出す「次にやること」
func next_step() -> String:
	if not ringing.is_empty():
		return "電話が鳴っています。黒電話を調べて出てください"
	if is_courier_waiting():
		return "配達の人が来ています。店の入口で受け取ってください"
	if not pan.is_empty() and not is_pan_on_stove():
		return "火から下ろしています。白い皿に向けて[G]で盛るか、コンロに[G]で戻してください"
	if not pan.is_empty():
		return "コンロで「%s」の火加減を見て、頃合いで盛ってください" % pan["dish"]
	if not prep.is_empty():
		return "調理台で量ったら食材をまな板へ。鍋を掴んで[G]でコンロに置くと火にかかります（%s）" % prep["dish"]
	if not incoming.is_empty():
		return "厨房の左の注文ボードで、注文を受けるか決めてください"
	var todo := pending_dishes()
	if not todo.is_empty():
		var short := missing_for_orders()
		if not short.is_empty():
			return "材料が %d 品足りません。PC の「まとめて注文」か買い物へ" % short.size()
		if not missing_for_orders(false).is_empty():
			return "配達を待っています（T で 30 分進む）"
		for place in STORAGE_NAMES.keys():
			var take := to_take(place)
			if not take.is_empty():
				return "%sの前で材料を取り出してください（%s）" % [STORAGE_NAMES[place], "、".join(take.keys())]
		return "調理台で「%s」を作ってください" % todo[0]
	if not accepted.is_empty():
		return "料理はそろいました。客が来るのを待ちます（T で 30 分進む）"
	return "注文を待ちます。畑の世話や買い物に行くこともできます（T で 30 分進む）"

# ----- 下ごしらえ（量る・切る） -----

func start_prep(dish_name: String) -> bool:
	if GameData.dish_info(dish_name).is_empty():
		return false
	prep = {"dish": dish_name, "amounts": {}, "cuts": {}}
	state_changed.emit()
	return true

func cancel_prep() -> void:
	prep = {}
	state_changed.emit()

## 秤に grams を足す（負なら戻す）。在庫より多くは量れない。量った結果の g を返す。
func add_amount(ing_name: String, grams: int) -> int:
	if prep.is_empty():
		return 0
	var amounts: Dictionary = prep["amounts"]
	var have := 100000 if ing_name == "水" else int(carried.get(ing_name, 0))
	var v := clampi(int(amounts.get(ing_name, 0)) + grams, 0, have)
	amounts[ing_name] = v
	return v

func set_cut(ing_name: String, score: float) -> void:
	if prep.is_empty():
		return
	(prep["cuts"] as Dictionary)[ing_name] = clampf(score, 0.0, 100.0)
	state_changed.emit()

# ----- 鍋（時間が進むと煮える） -----

## 量った材料を鍋に入れて火にかける。切っていない材料は切り方 0 点。
func put_in_pan(heat: float) -> bool:
	if prep.is_empty() or not pan.is_empty():
		return false
	var dish_name := str(prep["dish"])
	var d := GameData.dish_info(dish_name)
	var std: Dictionary = d.get("ingredients", {})
	var amounts: Dictionary = prep["amounts"]
	var total := 0.0
	var water := 0.0
	for ing_name in amounts.keys():
		var g := float(amounts[ing_name])
		total += g
		water += g if ing_name == "水" else (0.0 if ing_name == "塩" else g * 0.65)
		if ing_name != "水":
			_use(ing_name, int(g))
	if total <= 0.0:
		add_log("鍋に入れる材料を量っていない")
		state_changed.emit()
		return false
	var cut_total := 0.0
	var cut_count := 0
	for ing_name in (d.get("cut", {}) as Dictionary).keys():
		if not std.has(ing_name):
			continue
		cut_total += float((prep["cuts"] as Dictionary).get(ing_name, 0.0))
		cut_count += 1
	pan = {
		"dish": dish_name,
		"amounts": amounts.duplicate(),
		"vessel": "Pot",
		"on_stove": true,
		"cut_score": 100.0 if cut_count == 0 else cut_total / cut_count,
		"salt_added": 0.0,
		"heat": heat,
		"sim": CookingSim.new_state(total, water, float(d.get("cookMinutes", 30))),
	}
	prep = {}
	add_log("%sを火にかけた" % dish_name)
	state_changed.emit()
	return true

func is_pan_on_stove() -> bool:
	return not pan.is_empty() and bool(pan.get("on_stove", true))

## 鍋を火にかける（true）・火から下ろす（false）。下ろしている間は煮えず、ガスも使わない
func set_pan_on_stove(on: bool) -> void:
	if not pan.is_empty() and is_pan_on_stove() != on:
		pan["on_stove"] = on
		state_changed.emit()

func set_heat(heat: float) -> void:
	if not pan.is_empty():
		pan["heat"] = heat
		state_changed.emit()

func stir_pan() -> void:
	if not pan.is_empty():
		(pan["sim"] as Dictionary)["stirred"] = 5
		state_changed.emit()

func season_pan(grams: float) -> bool:
	if pan.is_empty() or float(carried.get("塩", 0)) < grams:
		return false
	# 塩は g 単位の整数在庫なので、端数は貯めてから引く
	var before: float = float(pan["salt_added"])
	pan["salt_added"] = before + grams
	_use("塩", int(ceil(before + grams)) - int(ceil(before)))
	state_changed.emit()
	return true

func discard_pan() -> void:
	if not pan.is_empty():
		add_log("%sを捨てた" % pan["dish"])
		pan = {}
		state_changed.emit()

## 塩加減（レシピの塩分濃度を 1.0 とする）
func _salt_ratio(p: Dictionary) -> float:
	var std: Dictionary = GameData.dish_info(str(p["dish"])).get("ingredients", {})
	var std_total := 0.0
	for k in std.keys():
		std_total += float(std[k])
	var sim: Dictionary = p["sim"]
	var salt: float = float((p["amounts"] as Dictionary).get("塩", 0)) + float(p["salt_added"])
	var std_salt := float(std.get("塩", 0))
	var concentrate := 1.0 + maxf(0.0, CookingSim.loss_frac(sim) - 0.15)
	if std_salt <= 0.0:
		return (1.0 + float(p["salt_added"]) / maxf(1.0, std_total * 0.008)) * concentrate
	return (salt / float(sim["mass"])) / (std_salt / std_total) * concentrate

## 火から下ろして皿に盛る
func plate_pan() -> Dictionary:
	if pan.is_empty():
		return {}
	var dish_name := str(pan["dish"])
	var sim: Dictionary = pan["sim"]
	var cs := CookingSim.cooked_score(sim, _salt_ratio(pan), float(pan["cut_score"]))
	var kcal := 0.0
	var amounts: Dictionary = pan["amounts"]
	for ing_name in amounts.keys():
		var info: Dictionary = GameData.ingredients.get(ing_name, {})
		kcal += float(info.get("kcal", 0.0)) * float(amounts[ing_name]) / 100.0
	var plate := {
		"id": _next_id,
		"dish": dish_name,
		"grams": int(round(CookingSim.final_mass(sim))),
		"kcal": int(round(kcal)),
		"quality": int(cs["score"]),
		"salt_ratio": float(cs["salt_ratio"]),
		"char": float(sim["char"]),
		"core_c": int(round(float(sim["core"]))),
		"reasons": cs["reasons"],
	}
	_next_id += 1
	plates.append(plate)
	pan = {}
	var rtxt := ""
	if not (cs["reasons"] as Array).is_empty():
		rtxt = "（" + "・".join(cs["reasons"]) + "）"
	add_log("%sを盛った（出来%d%s）" % [dish_name, plate["quality"], rtxt])
	state_changed.emit()
	return plate

## 標準の分量・中火・レシピ時間でまとめて作る（試験・模擬用。画面の操作では使わない）
func cook_dish(dish_name: String, heat: float = CookingSim.DEFAULT_HEAT, minutes: float = -1.0) -> Dictionary:
	var need: Dictionary = GameData.dish_info(dish_name).get("ingredients", {})
	for ing_name in need.keys():
		take_out(ing_name, int(need[ing_name]) - int(carried.get(ing_name, 0)))
	var check := can_cook(dish_name)
	if not check.get("ok", false):
		return {"ok": false, "msg": "、".join(check.get("missing", []))}
	if not pan.is_empty():
		return {"ok": false, "msg": "鍋が使用中"}
	var d := GameData.dish_info(dish_name)
	start_prep(dish_name)
	var ings: Dictionary = d.get("ingredients", {})
	for ing_name in ings.keys():
		add_amount(ing_name, int(ings[ing_name]))
	for ing_name in (d.get("cut", {}) as Dictionary).keys():
		set_cut(ing_name, 100.0)
	if not put_in_pan(heat):
		return {"ok": false, "msg": "鍋に入れられない"}
	var cook_min := int(d.get("cookMinutes", 30)) if minutes < 0.0 else int(minutes)
	advance(cook_min)
	var plate := plate_pan()
	return {"ok": not plate.is_empty(), "plate": plate}

func buy_online(ing_name: String, grams: int = 500) -> bool:
	var item: Dictionary = GameData.shop_by_name.get(ing_name, {})
	if item.is_empty():
		return false
	var price := int(round(float(item["price"]) * grams / 100.0))
	var hours := int(item.get("hours", 1))
	money -= price
	deliveries.append({"items": {ing_name: grams}, "at": now + hours * 60})
	add_log("通販で%sを%dg注文（%s・%d時間後）" % [ing_name, grams, GameData.format_yen(price), hours])
	state_changed.emit()
	return true

func buy_seed(crop_name: String, bags: int = 1) -> bool:
	var spec: Dictionary = GameData.crops.get(crop_name, {})
	if spec.is_empty() or bags <= 0:
		return false
	var price := int(spec.get("seedPrice", 200)) * bags
	var hours := int(spec.get("seedHours", 2))
	var key := "種:" + crop_name
	money -= price
	deliveries.append({"items": {key: bags}, "at": now + hours * 60})
	add_log("%sの種を%d袋注文（%s・%d時間後）" % [crop_name, bags, GameData.format_yen(price), hours])
	state_changed.emit()
	return true

# ----- 畑 -----

func plant_crop(plot_id: int, crop_name: String) -> bool:
	if plot_id < 0 or plot_id >= plots.size():
		return false
	var p: Dictionary = plots[plot_id]
	if str(p["crop"]) != "":
		return false
	var seed_key := "種:" + crop_name
	if int(carried.get(seed_key, 0)) <= 0:
		add_log("%sの種を持っていない（PC通販で買い、蔵から持ってきます）" % crop_name)
		state_changed.emit()
		return false
	_use(seed_key, 1)
	p["crop"] = crop_name
	p["growth"] = 0.0
	p["health"] = 100.0
	add_log("区画%dに%sを植えた" % [plot_id + 1, crop_name])
	state_changed.emit()
	return true

func water_plot(plot_id: int, amount_key: String = "normal") -> bool:
	if plot_id < 0 or plot_id >= plots.size():
		return false
	var r := FarmSim.apply_water(plots[plot_id], amount_key)
	var cost := int(r.get("cost", 20))
	money -= cost
	var lbl := str(FarmSim.AMOUNTS.get(amount_key, FarmSim.AMOUNTS["normal"])["label"])
	add_log("区画%dに水やり（%s・%s）" % [plot_id + 1, lbl, GameData.format_yen(cost)])
	state_changed.emit()
	return true

func fertilize_plot(plot_id: int, amount_key: String = "normal") -> bool:
	if plot_id < 0 or plot_id >= plots.size():
		return false
	FarmSim.apply_fertilizer(plots[plot_id], amount_key)
	var lbl := str(FarmSim.AMOUNTS.get(amount_key, FarmSim.AMOUNTS["normal"])["label"])
	add_log("区画%dに追肥（%s）" % [plot_id + 1, lbl])
	state_changed.emit()
	return true

func weed_plot(plot_id: int) -> bool:
	if plot_id < 0 or plot_id >= plots.size():
		return false
	FarmSim.apply_weed(plots[plot_id])
	add_log("区画%dを除草・駆除した" % (plot_id + 1))
	state_changed.emit()
	return true

func harvest_plot(plot_id: int) -> bool:
	if plot_id < 0 or plot_id >= plots.size():
		return false
	var r := FarmSim.harvest(plots[plot_id], GameData.crops)
	if not r.get("ok", false):
		return false
	var c := str(r["crop"])
	var g := int(r["grams"])
	_carry(c, g)
	add_log("区画%dの%sを %dg 収穫した" % [plot_id + 1, c, g])
	state_changed.emit()
	return true

# ----- 車・給油 -----

func drive_toggle() -> bool:
	var car: Dictionary = GameData.config.get("car", {})
	var need := float(car.get("fuelPerDrive", 6))
	if fuel < need:
		add_log("ガソリンが足りない（必要 %.0fL）" % need)
		state_changed.emit()
		return false
	fuel -= need
	location = "farm" if location == "shop" else "shop"
	if location == "farm":
		for d in deliveries:
			d["at_door"] = false  # 留守の間は待たずに持ち帰る
	add_log("%sへ移動した（残り燃料 %.1fL）" % ["畑" if location == "farm" else "店", fuel])
	advance(int(car.get("driveMinutes", 30)))
	state_changed.emit()
	return true

func refuel_step() -> bool:
	var car: Dictionary = GameData.config.get("car", {})
	var cap := float(car.get("tankLiters", 40))
	if fuel >= cap - 0.01:
		add_log("タンクは満タン")
		state_changed.emit()
		return false
	var step_l := minf(float(car.get("refuelLitersPerStep", 10)), cap - fuel)
	var cost := int(round(step_l * float(car.get("gasPricePerLiter", 170))))
	fuel += step_l
	money -= cost
	add_log("給油 %.1fL（%s・残り %.1fL）" % [step_l, GameData.format_yen(cost), fuel])
	advance(int(car.get("refuelMinutesPerStep", 5)))
	state_changed.emit()
	return true

func call_road_service() -> bool:
	var car: Dictionary = GameData.config.get("car", {})
	var fee := int(car.get("roadServiceFee", 8000))
	var add_l := float(car.get("roadServiceLiters", 10))
	var cap := float(car.get("tankLiters", 40))
	money -= fee
	fuel = minf(cap, fuel + add_l)
	add_log("ロードサービスを呼んだ（%s・+%.0fL）" % [GameData.format_yen(fee), add_l])
	advance(int(car.get("roadServiceMinutes", 120)))
	state_changed.emit()
	return true

# ----- 食べる・買い物（コンビニ／スーパー） -----

func eat_plate(plate_id: int) -> bool:
	for i in range(plates.size()):
		if int(plates[i]["id"]) == plate_id:
			var p: Dictionary = plates[i]
			plates.remove_at(i)
			hunger = clamp(hunger + 48.0, 0.0, 100.0)
			mood = clamp(mood + 22.0, 0.0, 100.0)
			add_log("%sを食べた（空腹 %d / やる気 %d）" % [p["dish"], int(hunger), int(mood)])
			state_changed.emit()
			return true
	return false

func buy_and_eat(item_name: String, cost: int, hunger_gain: float, mood_gain: float) -> bool:
	money -= cost
	hunger = clamp(hunger + hunger_gain, 0.0, 100.0)
	mood = clamp(mood + mood_gain, 0.0, 100.0)
	add_log("%sを買って食べた（%s・空腹 %d / やる気 %d）" % [item_name, GameData.format_yen(cost), int(hunger), int(mood)])
	advance(10)
	state_changed.emit()
	return true

## 町の店に並ぶ材料。スーパーは 1 時間で届く品すべて、直売所は畑の作物
func store_items(store_id: String) -> Array[String]:
	var names: Array = []
	match store_id:
		"convenience": names = CONVENIENCE_ITEMS
		"supermarket": names = GameData.shop_by_name.keys().filter(func(n): return int(GameData.shop_by_name[n].get("hours", 1)) <= 1)
		"farm_stand": names = GameData.crops.keys()
	var out: Array[String] = []
	for n in names:
		if GameData.shop_by_name.has(n):
			out.append(str(n))
	return out

func store_price(store_id: String, ing_name: String, grams: int) -> int:
	var item: Dictionary = GameData.shop_by_name.get(ing_name, {})
	return int(round(float(item.get("price", 0)) * float(STORE_RATES.get(store_id, 1.0)) * grams / 100.0))

func buy_at_store(store_id: String, ing_name: String, grams: int = 500) -> bool:
	if grams <= 0 or not store_items(store_id).has(ing_name):
		return false
	var cost := store_price(store_id, ing_name, grams)
	money -= cost
	_carry(ing_name, grams)
	add_log("%sを %dg 買った（%s）" % [ing_name, grams, GameData.format_yen(cost)])
	advance(10)
	return true

# ----- 手荷物 -----

func _carry(ing_name: String, grams: int) -> void:
	carried[ing_name] = int(carried.get(ing_name, 0)) + grams

func _use(key: String, amount: int) -> void:
	var left := int(carried.get(key, 0)) - amount
	if left > 0:
		carried[key] = left
	else:
		carried.erase(key)

# ----- 配達 -----

func is_courier_waiting() -> bool:
	return deliveries.any(func(d): return bool(d.get("at_door", false)))

## 入口で待つ配達の人から荷物を受け取る。中身は手荷物になる
func receive_delivery() -> bool:
	if location != "shop" or not is_courier_waiting():
		return false
	var parts: Array[String] = []
	for i in range(deliveries.size() - 1, -1, -1):
		if not bool(deliveries[i].get("at_door", false)):
			continue
		var items: Dictionary = deliveries[i]["items"]
		for k in items.keys():
			_carry(k, int(items[k]))
			parts.append(amount_text(k, int(items[k])))
		deliveries.remove_at(i)
	add_log("荷物を受け取った（%s）" % "、".join(parts))
	state_changed.emit()
	return true

# ----- 冷蔵庫と蔵 -----

func storage_of(key: String) -> String:
	return "kura" if key.begins_with("種:") or KURA_ITEMS.has(key) else "fridge"

## 在庫から手荷物へ。取り出せた量を返す
func take_out(key: String, amount: int) -> int:
	var n := mini(amount, int(stock.get(key, 0)))
	if n <= 0:
		return 0
	stock[key] = int(stock[key]) - n
	_carry(key, n)
	state_changed.emit()
	return n

## 手荷物のうち place にしまう物を在庫へ戻す。しまった品数を返す
func put_away(place: String) -> int:
	var parts: Array[String] = []
	for k in carried.keys():
		if storage_of(k) == place:
			stock[k] = int(stock.get(k, 0)) + int(carried[k])
			parts.append(amount_text(k, int(carried[k])))
			carried.erase(k)
	if not parts.is_empty():
		add_log("%sにしまった（%s）" % [STORAGE_NAMES[place], "、".join(parts)])
		state_changed.emit()
	return parts.size()

## 受けた注文の分で、まだ手に持っていない place の材料
func to_take(place: String) -> Dictionary:
	var need: Dictionary = {}
	for dish in pending_dishes():
		var ings: Dictionary = GameData.dish_info(dish).get("ingredients", {})
		for ing in ings.keys():
			if ing != "水" and storage_of(ing) == place:
				need[ing] = int(need.get(ing, 0)) + int(ings[ing])
	var out: Dictionary = {}
	for ing in need.keys():
		var n := mini(int(need[ing]) - int(carried.get(ing, 0)), int(stock.get(ing, 0)))
		if n > 0:
			out[ing] = n
	return out

func amount_text(key: String, amount: int) -> String:
	return "%s %d%s" % [key, amount, "袋" if key.begins_with("種:") else "g"]

# ----- 農産物直売所・魚市場 -----

func sell_to_farm_stand(ing_name: String, grams: int = 100) -> bool:
	if grams <= 0 or int(carried.get(ing_name, 0)) < grams:
		return false
	var item: Dictionary = GameData.shop_by_name.get(ing_name, {})
	var unit_100 := int(round(float(item.get("price", 150)) * FARM_STAND_BUY_RATE))
	var earn := int(round(float(unit_100) * grams / 100.0))
	_use(ing_name, grams)
	_earn(earn)
	add_log("農産物直売所に%s %dg を出荷（+%s）" % [ing_name, grams, GameData.format_yen(earn)])
	state_changed.emit()
	return true

func buy_fish_market(ing_name: String, grams: int = 300) -> bool:
	var item: Dictionary = GameData.shop_by_name.get(ing_name, {})
	if item.is_empty() or grams <= 0:
		return false
	var cost := int(round(float(item.get("price", 300)) * 0.8 * grams / 100.0))
	money -= cost
	_carry(ing_name, grams)
	add_log("魚市場で%s %dg を仕入れた（%s）" % [ing_name, grams, GameData.format_yen(cost)])
	advance(10)
	state_changed.emit()
	return true

# ----- 裏手の直売 -----

func list_plate_for_sale(plate_id: int, price: int) -> bool:
	for i in range(plates.size()):
		if int(plates[i]["id"]) == plate_id:
			var p: Dictionary = plates[i]
			plates.remove_at(i)
			listings.append({
				"id": _next_id,
				"kind": "plate",
				"name": p["dish"],
				"qty": 1,
				"base": 3500,
				"price": max(100, price),
				"plate": p,
			})
			_next_id += 1
			add_log("直売台に%sを出品（%s）" % [p["dish"], GameData.format_yen(price)])
			state_changed.emit()
			return true
	return false

func list_ingredient_for_sale(ing_name: String, grams: int = 100, price_per_100: int = -1) -> bool:
	if grams <= 0 or int(carried.get(ing_name, 0)) < grams:
		return false
	var mult := float(GameData.config.get("stall", {}).get("baseMultiplier", 1.3))
	var shop_item: Dictionary = GameData.shop_by_name.get(ing_name, {})
	var base := int(round(float(shop_item.get("price", 150)) * mult))
	var unit_price: float = float(base) if float(price_per_100) < 0.0 else maxf(10.0, float(price_per_100))
	_use(ing_name, grams)
	listings.append({
		"id": _next_id,
		"kind": "g",
		"name": ing_name,
		"qty": grams,
		"base": base,
		"price": unit_price,
	})
	_next_id += 1
	add_log("直売台に%s %dg を出品（100g=%s）" % [ing_name, grams, GameData.format_yen(unit_price)])
	state_changed.emit()
	return true

func remove_listing(listing_id: int) -> bool:
	for i in range(listings.size()):
		var l: Dictionary = listings[i]
		if int(l["id"]) == listing_id:
			listings.remove_at(i)
			if l["kind"] == "plate":
				plates.append(l["plate"])
			else:
				_carry(l["name"], int(l["qty"]))
			add_log("直売の%sを取り下げた" % l["name"])
			state_changed.emit()
			return true
	return false

func _hourly_stall_sales() -> void:
	if listings.is_empty():
		return
	for i in range(listings.size() - 1, -1, -1):
		var l: Dictionary = listings[i]
		var ratio: float = float(l["price"]) / maxf(1.0, float(l["base"]))
		var chance: float = clampf(0.45 / maxf(0.3, ratio * ratio), 0.04, 0.85)
		if rng.randf() < chance:
			if l["kind"] == "plate":
				_earn(int(l["price"]))
				add_log("直売で%sが売れた（+%s）" % [l["name"], GameData.format_yen(l["price"])])
				listings.remove_at(i)
			else:
				var sell_g := mini(100, int(l["qty"]))
				var earn := int(round(float(l["price"]) * sell_g / 100.0))
				_earn(earn)
				l["qty"] = int(l["qty"]) - sell_g
				add_log("直売で%s %dg が売れた（+%s）" % [l["name"], sell_g, GameData.format_yen(earn)])
				if int(l["qty"]) <= 0:
					listings.remove_at(i)
			break

# ----- 時間進行 -----

func advance(minutes: int) -> void:
	var remaining := minutes
	while remaining > 0:
		now += 1
		remaining -= 1
		if minute_of(now) == 0:
			now += int(GameData.config.get("wakeMinute", 360))
			_new_day()
			break
		_tick_minute()
	state_changed.emit()

func _tick_minute() -> void:
	if is_pan_on_stove():
		CookingSim.step(pan["sim"], float(pan["heat"]))
		money -= int(GameData.config.get("fixedCosts", {}).get("gasPerCookMinute", 15))
	hunger = max(0.0, hunger - 0.04)
	if hunger < 25.0:
		mood = max(0.0, mood - 0.05)

	# 配達の人が店に届けに来る。留守なら、戻ってから来る
	for d in deliveries:
		if int(d["at"]) > now or bool(d.get("at_door", false)):
			continue
		if location == "shop":
			d["at_door"] = true
			add_log("配達の人が荷物を届けに来た")
		elif not bool(d.get("missed", false)):
			d["missed"] = true
			add_log("不在票が入った（店に戻ると、また届けに来る）")

	var m := minute_of(now)
	var orders_cfg: Dictionary = GameData.config.get("orders", {})
	var arr_f: float = CustomerSim.arrival_factor(reviews)

	# 来店注文
	if m >= int(GameData.config.get("walkInStart", 540)) and m < int(GameData.config.get("walkInEnd", 1020)):
		if incoming.size() < int(orders_cfg.get("maxIncoming", 8)):
			var p := float(orders_cfg.get("walkInPerHour", 0.25)) / 60.0 * arr_f * demand
			if rng.randf() < p:
				_spawn_order("walkin")

	# 電話着信とタイムアウト
	if not ringing.is_empty():
		var wait_lim := int(orders_cfg.get("phoneWaitMinutes", 60))
		if now - int(ringing["at"]) >= wait_lim:
			ringing.clear()
			add_log("電話に出られず注文を逃した")
	elif m >= int(GameData.config.get("phoneStart", 540)) and m < int(GameData.config.get("phoneEnd", 1320)):
		if incoming.size() < int(orders_cfg.get("maxIncoming", 8)):
			var p_phone := float(orders_cfg.get("phonePerHour", 0.15)) / 60.0 * arr_f * demand
			if rng.randf() < p_phone:
				ringing = {"at": now}
				add_log("電話が鳴っている（[E] 電話で応答）")

	# 毎時の直売判定
	if m % 60 == 0:
		_hourly_stall_sales()

	# 来店・提供・締切
	for i in range(accepted.size() - 1, -1, -1):
		var o: Dictionary = accepted[i]
		if now >= int(o["arrive_at"]):
			if _try_serve(o):
				accepted.remove_at(i)
			elif now >= int(o["deadline"]):
				var pen := int(GameData.config.get("reputation", {}).get("failed", -10))
				reputation = clamp(reputation + pen, 0.0, 100.0)
				today["failed"] = int(today.get("failed", 0)) + 1
				add_log("締切に間に合わず失注（評判 %d）" % pen)
				accepted.remove_at(i)

func _judge_meal(actual_kcal: float, target_kcal: float) -> Dictionary:
	var meal: Dictionary = GameData.config.get("meal", {})
	var ratio: float = float(actual_kcal) / maxf(1.0, float(target_kcal))
	if ratio >= float(meal.get("goodLow", 0.9)) and ratio <= float(meal.get("goodHigh", 1.1)):
		return {"verdict": "good", "ratio": ratio}
	if ratio >= float(meal.get("okLow", 0.75)) and ratio <= float(meal.get("okHigh", 1.25)):
		return {"verdict": "ok", "ratio": ratio}
	if ratio < float(meal.get("refuseLow", 0.5)) or ratio > float(meal.get("refuseHigh", 1.5)):
		return {"verdict": "refused", "ratio": ratio}
	return {"verdict": "overEaten" if ratio > 1.25 else "underFed", "ratio": ratio}

func _try_serve(o: Dictionary) -> bool:
	var used: Array = []
	for dn in o["dishes"]:
		var found := {}
		for p in plates:
			if p["dish"] == dn and not used.has(p):
				found = p
				break
		if found.is_empty():
			return false
		used.append(found)

	var kcal := 0.0
	var avg_q := 0.0
	var avg_fit := 0.0
	var avg_salt := 0.0
	var max_char := 0.0
	var avg_core := 0.0
	for p in used:
		kcal += float(p["kcal"])
		avg_q += float(p["quality"])
		avg_fit += float(CustomerSim.taste_fit(p, o["request"]))
		avg_salt += float(p.get("salt_ratio", 1.0))
		max_char = maxf(max_char, float(p.get("char", 0.0)))
		avg_core += float(p.get("core_c", 75))
	var cnt := float(max(1, used.size()))
	avg_q /= cnt
	avg_fit /= cnt
	avg_salt /= cnt
	avg_core /= cnt
	var final_q := (avg_q + avg_fit) * 0.5

	var judged := _judge_meal(kcal, float(o["kcal"]))
	var verdict := str(judged["verdict"])
	var rep_cfg: Dictionary = GameData.config.get("reputation", {})

	if verdict == "refused":
		var pen := int(rep_cfg.get("refused", -10))
		reputation = clamp(reputation + pen, 0.0, 100.0)
		today["failed"] = int(today.get("failed", 0)) + 1
		add_log("受け取り拒否（評判 %d）" % pen)
		return true

	for p in used:
		plates.erase(p)

	var complaint := CustomerSim.roll_complaint(rng, final_q, o["request"])
	var gain := int(rep_cfg.get(verdict, 1))
	if verdict == "good" and final_q >= float(rep_cfg.get("qualityBonusMin", 80)):
		gain += int(rep_cfg.get("qualityBonus", 1))
	if final_q < 40.0:
		gain -= 4
	if complaint:
		gain -= 1

	var share := 1.0
	if verdict == "underFed":
		share = float(GameData.config.get("meal", {}).get("underPayFactor", 0.7))
	elif final_q < 40.0:
		share = 0.65
	var pay := int(round(float(o["price"]) * share))

	_earn(pay)
	today["served"] = int(today.get("served", 0)) + 1
	o["final_q"] = int(round(final_q))
	o["verdict"] = verdict
	o["complaint"] = complaint
	served.emit(o)
	reputation = clamp(reputation + gain, 0.0, 100.0)
	add_log("提供完了（出来%d）+%s・評判 %+d%s" % [int(round(final_q)), GameData.format_yen(pay), gain, "・文句あり" if complaint else ""])

	if CustomerSim.roll_review(rng, final_q, complaint):
		var stars := CustomerSim.review_stars(final_q, complaint)
		var text := CustomerSim.review_comment(rng, stars, {
			"quality": final_q,
			"char": max_char,
			"core_c": int(round(avg_core)),
			"salt_ratio": avg_salt,
			"complaint": complaint,
		})
		reviews.append({"day": day_of(now), "dish": "、".join(o["dishes"]), "stars": stars, "text": text})
		if reviews.size() > 30:
			reviews.pop_front()
		add_log("客が口コミを書いた（★%d）" % stars)
	return true

func _new_day() -> void:
	var fc: Dictionary = GameData.config.get("fixedCosts", {})
	var fixed := int(fc.get("rentPerDay", 10000)) + int(fc.get("utilitiesPerDay", 3000)) + int(fc.get("waterPerDay", 1000))
	money -= fixed
	var sales := int(today.get("sales", 0))
	last_report = {
		"day": day_of(now) - 1,
		"sales": sales,
		"fixed": fixed,
		"spent": int(today.get("money", money)) + sales - fixed - money,
		"profit": money - int(today.get("money", money)),
		"money": money,
		"served": int(today.get("served", 0)),
		"failed": int(today.get("failed", 0)),
		"reputation": reputation,
		"rep_change": reputation - float(today.get("reputation", reputation)),
	}
	_start_today()
	weather = next_weather
	var nw := FarmSim.roll_weather_forecast(rng)
	weather_forecast = nw["forecast"]
	next_weather = nw["actual"]
	demand = _roll_demand()
	incoming = incoming.filter(func(o): return int(o["created_at"]) >= now - DAY)
	add_log("翌朝になった（固定費 %s・天気：%s）" % [GameData.format_yen(fixed), GameData.weather_label(weather)])
	for msg in FarmSim.daily_tick(plots, weather, GameData.crops, rng):
		add_log(msg)
	day_ended.emit(last_report)

func _earn(amount: int) -> void:
	money += amount
	today["sales"] = int(today.get("sales", 0)) + amount

func _start_today() -> void:
	today = {"sales": 0, "served": 0, "failed": 0, "money": money, "reputation": reputation}

# ----- 保存と読み込み -----

func has_save() -> bool:
	return FileAccess.file_exists(save_path)

func save_game() -> bool:
	var data := {"version": SAVE_VERSION, "rng_state": rng.state}
	for k in SAVE_KEYS:
		data[k] = get(k)
	var f := FileAccess.open(save_path, FileAccess.WRITE)
	if f == null:
		add_log("保存に失敗した")
		return false
	f.store_var(data)
	f.close()
	return true

func load_game() -> bool:
	var f := FileAccess.open(save_path, FileAccess.READ)
	if f == null:
		return false
	var data: Variant = f.get_var()
	f.close()
	if not (data is Dictionary) or int(data.get("version", 0)) != SAVE_VERSION:
		add_log("保存データを読み込めない")
		return false
	carried = {}  # 古い保存データには無い
	for k in SAVE_KEYS:
		if not data.has(k):
			continue
		if k == "logs":
			logs.assign(data[k])
		else:
			set(k, data[k])
	rng.state = int(data.get("rng_state", rng.state))
	state_changed.emit()
	return true

func new_game() -> void:
	_next_id = 1
	_reset_state()

