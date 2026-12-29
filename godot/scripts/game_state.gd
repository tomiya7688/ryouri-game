extends Node
## ゲーム全体の状態とルール（時間・注文・調理・提供・通販・直売・畑・固定費）を管理する Autoload。

signal state_changed

const DAY := 1440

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

var stock: Dictionary = {}
var plates: Array = []
var deliveries: Array = []
var incoming: Array = []
var accepted: Array = []
var ringing: Dictionary = {}
var reviews: Array = []
var plots: Array = []
var logs: Array[String] = []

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
	weather = FarmSim.random_weather(rng)
	var next_w := FarmSim.roll_weather_forecast(rng)
	weather_forecast = next_w["forecast"]
	next_weather = next_w["actual"]
	demand = _roll_demand()
	plots = FarmSim.create_plots()
	stock = {"米": 1000, "牛肉": 500, "玉ねぎ": 400, "塩": 200, "トマト": 450, "卵": 300}
	plates.clear()
	deliveries.clear()
	incoming.clear()
	accepted.clear()
	ringing.clear()
	reviews.clear()
	logs.clear()
	add_log("一膳食堂を開店した（初期資金 %s）" % GameData.format_yen(money))
	# 初日からすぐ確認できるようテスト注文を1件入れる
	_spawn_order("walkin")
	state_changed.emit()

func _process(delta: float) -> void:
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
	if logs.size() > 30:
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
	var f := clamp(((avg_r - 1.0) / 4.0) * 0.7 + 0.15, 0.0, 1.0)
	return int(round((pmin + f * (pmax - pmin)) / step) * step)

func _spawn_order(channel: String) -> void:
	if GameData.dishes.is_empty():
		return
	var d: Dictionary = GameData.dishes[rng.randi_range(0, GameData.dishes.size() - 1)]
	var names: Array = [d["name"]]
	var order := {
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
	add_log("新しい注文（%s）：%s" % ["来店" if channel == "walkin" else "電話", "、".join(names)])

func accept_order(order_id: int, price: int) -> bool:
	for i in range(incoming.size()):
		var o: Dictionary = incoming[i]
		if int(o["id"]) == order_id:
			incoming.remove_at(i)
			var next_day_base := (day_of(now)) * DAY
			o["price"] = price
			o["arrive_at"] = next_day_base + int(GameData.config.get("dinnerMinute", 17 * 60)) + rng.randi_range(0, 240)
			o["deadline"] = next_day_base + int(GameData.config.get("serviceEndMinute", 21 * 60))
			accepted.append(o)
			add_log("注文を受付：%s（%s）" % ["、".join(o["dishes"]), GameData.format_yen(price)])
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

func cook_dish(dish_name: String, heat: float = CookingSim.DEFAULT_HEAT, minutes: float = -1.0) -> Dictionary:
	var d := GameData.dish_info(dish_name)
	if d.is_empty():
		return {"ok": false, "msg": "料理が見つからない"}
	var ings: Dictionary = d.get("ingredients", {})
	for ing_name in ings.keys():
		if ing_name == "水":
			continue
		if int(stock.get(ing_name, 0)) < int(ings[ing_name]):
			return {"ok": false, "msg": "%sが足りない" % ing_name}

	var total_g := 0.0
	var salt_g := 0.0
	for ing_name in ings.keys():
		var g := float(ings[ing_name])
		total_g += g
		if ing_name == "塩":
			salt_g += g
		elif ing_name != "水":
			stock[ing_name] = int(stock.get(ing_name, 0)) - int(round(g))

	var cook_min := float(d.get("cookMinutes", 30)) if minutes < 0.0 else minutes
	var gas := int(round(cook_min * float(GameData.config.get("fixedCosts", {}).get("gasPerCookMinute", 15))))
	money -= gas
	var sim := CookingSim.simulate_cooking(total_g, cook_min, heat, 0.65, salt_g)
	var std_salt := salt_g / max(0.1, total_g / 100.0)
	var cs := CookingSim.cooked_score(sim, std_salt if salt_g > 0.0 else 1.0)
	var plate := {
		"id": _next_id,
		"dish": dish_name,
		"grams": int(sim["mass_g"]),
		"kcal": GameData.standard_kcal(dish_name),
		"quality": int(cs["score"]),
		"salt_ratio": float(cs["salt_ratio"]),
		"char": float(sim["char"]),
		"core_c": int(sim["core_c"]),
		"reasons": cs["reasons"],
	}
	_next_id += 1
	plates.append(plate)
	add_log("%sを調理（出来%d・ガス代%s）" % [dish_name, plate["quality"], GameData.format_yen(gas)])
	advance(int(round(cook_min)))
	state_changed.emit()
	return {"ok": true, "plate": plate}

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

func drive_toggle() -> bool:
	var car: Dictionary = GameData.config.get("car", {})
	var need := float(car.get("fuelPerDrive", 6))
	if fuel < need:
		add_log("ガソリンが足りない（必要 %.0fL）" % need)
		state_changed.emit()
		return false
	fuel -= need
	location = "farm" if location == "shop" else "shop"
	add_log("%sへ移動した（残り燃料 %.1fL）" % ["畑" if location == "farm" else "店", fuel])
	advance(int(car.get("driveMinutes", 30)))
	state_changed.emit()
	return true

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
	# 空腹・やる気
	hunger = max(0.0, hunger - 0.04)
	if hunger < 25.0:
		mood = max(0.0, mood - 0.05)

	# 配送の到着
	for i in range(deliveries.size() - 1, -1, -1):
		if int(deliveries[i]["at"]) <= now:
			var items: Dictionary = deliveries[i]["items"]
			for k in items.keys():
				stock[k] = int(stock.get(k, 0)) + int(items[k])
			deliveries.remove_at(i)
			add_log("通販の荷物が届いた")

	# 注文の発生
	var m := minute_of(now)
	var orders_cfg: Dictionary = GameData.config.get("orders", {})
	var arr_f := CustomerSim.arrival_factor(reviews)
	if m >= int(GameData.config.get("walkInStart", 540)) and m < int(GameData.config.get("walkInEnd", 1020)):
		if incoming.size() < int(orders_cfg.get("maxIncoming", 8)):
			var p := float(orders_cfg.get("walkInPerHour", 0.25)) / 60.0 * arr_f * demand
			if rng.randf() < p:
				_spawn_order("walkin")

	# 来店・提供・締切
	for i in range(accepted.size() - 1, -1, -1):
		var o: Dictionary = accepted[i]
		if now >= int(o["arrive_at"]):
			if _try_serve(o):
				accepted.remove_at(i)
			elif now >= int(o["deadline"]):
				var pen := int(GameData.config.get("reputation", {}).get("failed", -10))
				reputation = clamp(reputation + pen, 0.0, 100.0)
				add_log("締切に間に合わず失注（評判 %d）" % pen)
				accepted.remove_at(i)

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

	for p in used:
		plates.erase(p)

	var avg_q := 0.0
	var avg_fit := 0.0
	for p in used:
		avg_q += float(p["quality"])
		avg_fit += float(CustomerSim.taste_fit(p, o["request"]))
	avg_q /= max(1, used.size())
	avg_fit /= max(1, used.size())
	var final_q := (avg_q + avg_fit) * 0.5
	var complaint := CustomerSim.roll_complaint(rng, final_q, o["request"])
	var rep_cfg: Dictionary = GameData.config.get("reputation", {})
	var gain := int(rep_cfg.get("good", 3))
	if final_q >= 80.0: gain += int(rep_cfg.get("qualityBonus", 1))
	if complaint: gain -= 1

	var pay := int(o["price"])
	money += pay
	reputation = clamp(reputation + gain, 0.0, 100.0)
	add_log("提供完了（出来%d）+%s・評判 %+d" % [int(round(final_q)), GameData.format_yen(pay), gain])

	if CustomerSim.roll_review(rng, final_q, complaint):
		var stars := CustomerSim.review_stars(final_q, complaint)
		var text := CustomerSim.review_comment(rng, stars, {"quality": final_q, "complaint": complaint})
		reviews.append({"day": day_of(now), "dish": "、".join(o["dishes"]), "stars": stars, "text": text})
		if reviews.size() > 30:
			reviews.pop_front()
		add_log("客が口コミを書いた（★%d）" % stars)
	return true

func _new_day() -> void:
	var fc: Dictionary = GameData.config.get("fixedCosts", {})
	var fixed := int(fc.get("rentPerDay", 10000)) + int(fc.get("utilitiesPerDay", 3000)) + int(fc.get("waterPerDay", 1000))
	money -= fixed
	weather = next_weather
	var nw := FarmSim.roll_weather_forecast(rng)
	weather_forecast = nw["forecast"]
	next_weather = nw["actual"]
	demand = _roll_demand()
	add_log("翌朝になった（固定費 %s・天気：%s）" % [GameData.format_yen(fixed), GameData.weather_label(weather)])
	for msg in FarmSim.daily_tick(plots, weather, GameData.crops, rng):
		add_log(msg)
