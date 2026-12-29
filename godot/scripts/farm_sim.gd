class_name FarmSim
extends RefCounted
## 畑シミュレーション（12区画、水分・養分・雑草・害虫・健康・天気・翌日予報・量3段階）。

const PLOT_COUNT := 12
const FORECAST_HIT := 0.7
const WEATHERS := ["sunny", "cloudy", "rain", "hot"]
const FORECAST_MISS := {
	"sunny": ["cloudy", "hot"],
	"cloudy": ["sunny", "rain"],
	"rain": ["cloudy"],
	"hot": ["sunny"],
}
const AMOUNTS := {
	"small": {"label": "少なめ", "factor": 0.6},
	"normal": {"label": "普通", "factor": 1.0},
	"large": {"label": "たっぷり", "factor": 1.6},
}

static func create_plots() -> Array:
	var plots: Array = []
	for i in range(PLOT_COUNT):
		plots.append({
			"id": i,
			"crop": "",
			"growth": 0.0,
			"moisture": 55.0,
			"nutrient": 55.0,
			"weed": 0.0,
			"pest": false,
			"health": 100.0,
		})
	return plots

static func random_weather(rng: RandomNumberGenerator) -> String:
	var r := rng.randf()
	if r < 0.45: return "sunny"
	if r < 0.70: return "cloudy"
	if r < 0.88: return "rain"
	return "hot"

static func roll_weather_forecast(rng: RandomNumberGenerator) -> Dictionary:
	var actual := random_weather(rng)
	var forecast := actual
	if rng.randf() >= FORECAST_HIT:
		var near: Array = FORECAST_MISS.get(actual, ["cloudy"])
		forecast = near[rng.randi_range(0, near.size() - 1)]
	return {"forecast": forecast, "actual": actual}

static func daily_tick(plots: Array, weather: String, crops: Dictionary, rng: RandomNumberGenerator) -> Array[String]:
	var logs: Array[String] = []
	var delta_moist := -10.0
	match weather:
		"rain": delta_moist = 28.0
		"hot": delta_moist = -22.0
		"cloudy": delta_moist = -5.0

	for p in plots:
		p["moisture"] = clamp(float(p["moisture"]) + delta_moist, 0.0, 100.0)
		p["nutrient"] = clamp(float(p["nutrient"]) - 4.0, 0.0, 100.0)
		p["weed"] = clamp(float(p["weed"]) + rng.randf_range(5.0, 14.0), 0.0, 100.0)
		if p["crop"] == "":
			continue
		var spec: Dictionary = crops.get(p["crop"], {})
		if spec.is_empty():
			continue

		if not p["pest"] and rng.randf() < 0.08:
			p["pest"] = true
			logs.append("区画%dの%sに害虫が発生" % [p["id"] + 1, p["crop"]])

		var m: float = float(p["moisture"])
		var n: float = float(p["nutrient"])
		var w: float = float(p["weed"])
		var m_min: float = float(spec.get("moistMin", 40.0))
		var m_max: float = float(spec.get("moistMax", 70.0))
		var dmg := 0.0
		if m < m_min: dmg += (m_min - m) * 0.45
		if m > m_max: dmg += (m - m_max) * 0.40
		if n < 25.0: dmg += (25.0 - n) * 0.35
		if w > 40.0: dmg += (w - 40.0) * 0.25
		if p["pest"]: dmg += 12.0

		if dmg > 0.0:
			p["health"] = clamp(float(p["health"]) - dmg, 0.0, 100.0)
		else:
			p["health"] = clamp(float(p["health"]) + 2.0, 0.0, 100.0)

		var grow_days: float = max(1.0, float(spec.get("growDays", 5.0)))
		var growth_rate := 1.0 / grow_days
		if dmg > 10.0:
			growth_rate *= 0.35
		p["growth"] = clamp(float(p["growth"]) + growth_rate, 0.0, 1.0)
		if float(p["growth"]) >= 1.0:
			logs.append("区画%dの%sが収穫できる" % [p["id"] + 1, p["crop"]])

	return logs

static func apply_water(plot: Dictionary, amount_key: String = "normal") -> Dictionary:
	var factor: float = float(AMOUNTS.get(amount_key, AMOUNTS["normal"])["factor"])
	plot["moisture"] = clamp(float(plot["moisture"]) + 24.0 * factor, 0.0, 100.0)
	return {"ok": true, "cost": int(round(20.0 * factor))}

static func apply_fertilizer(plot: Dictionary, amount_key: String = "normal") -> Dictionary:
	var factor: float = float(AMOUNTS.get(amount_key, AMOUNTS["normal"])["factor"])
	plot["nutrient"] = clamp(float(plot["nutrient"]) + 28.0 * factor, 0.0, 100.0)
	return {"ok": true}

static func apply_weed(plot: Dictionary) -> Dictionary:
	plot["weed"] = 0.0
	plot["pest"] = false
	return {"ok": true}

static func harvest(plot: Dictionary, crops: Dictionary) -> Dictionary:
	var crop_name: String = str(plot.get("crop", ""))
	if crop_name == "" or float(plot.get("growth", 0.0)) < 1.0:
		return {"ok": false, "grams": 0}
	var spec: Dictionary = crops.get(crop_name, {})
	var base_g: float = float(spec.get("yield", 3)) * float(spec.get("gramsPerPiece", 100))
	var health_f: float = clamp(float(plot.get("health", 100.0)) / 100.0, 0.25, 1.0)
	var grams: int = int(round(base_g * health_f))
	plot["crop"] = ""
	plot["growth"] = 0.0
	plot["health"] = 100.0
	plot["pest"] = false
	return {"ok": true, "crop": crop_name, "grams": grams}
