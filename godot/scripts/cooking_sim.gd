class_name CookingSim
extends RefCounted
## 調理の物理シミュレーション（中心温度・水分・焦げ・塩分・出来スコア）。

const DEFAULT_HEAT := 0.55

static func simulate_cooking(mass_g: float, minutes: float, heat: float, water_frac: float = 0.65, salt_g: float = 1.0) -> Dictionary:
	var m: float = max(10.0, mass_g)
	var mins: float = max(1.0, minutes)
	var h: float = clamp(heat, 0.15, 1.0)

	var core_c: float = 20.0
	var water: float = m * clamp(water_frac, 0.0, 0.95)
	var start_water: float = water
	var char_val: float = 0.0

	var steps: int = int(ceil(mins))
	for _i in range(steps):
		var dt: float = 1.0
		var energy: float = h * 18.0
		if water > 0.5 and core_c >= 98.0:
			var evap: float = energy * 0.45 * dt
			water = max(0.0, water - evap)
			core_c = min(100.0, core_c + 0.1 * h)
		else:
			core_c += (energy / max(1.0, m * 0.06)) * dt
			if water <= 0.5:
				core_c = min(195.0, core_c)
				if core_c > 125.0:
					char_val = clamp(char_val + (core_c - 125.0) * 0.0018 * h, 0.0, 1.0)

	var loss_frac: float = 0.0
	if start_water > 0.0:
		loss_frac = clamp((start_water - water) / start_water * 0.35, 0.0, 0.4)
	var final_mass: float = max(10.0, m * (1.0 - loss_frac))
	var salt_per_100: float = salt_g / (final_mass / 100.0)

	return {
		"core_c": int(round(core_c)),
		"char": snapped(char_val, 0.01),
		"loss_frac": snapped(loss_frac, 0.01),
		"mass_g": int(round(final_mass)),
		"salt_per_100": snapped(salt_per_100, 0.01),
	}

static func cooked_score(sim: Dictionary, std_salt_100: float = 1.0) -> Dictionary:
	var score: float = 100.0
	var reasons: Array[String] = []
	var core_c: int = int(sim.get("core_c", 20))
	var char_val: float = float(sim.get("char", 0.0))
	var loss_frac: float = float(sim.get("loss_frac", 0.0))
	var salt_ratio: float = float(sim.get("salt_per_100", 1.0)) / max(0.05, std_salt_100)

	if core_c < 60:
		score -= 45.0
		reasons.append("生焼け")
	elif core_c < 74:
		score -= 18.0
		reasons.append("火が通りきっていない")

	if char_val > 0.65:
		score -= 35.0
		reasons.append("焦げすぎ")
	elif char_val > 0.35:
		score -= 12.0
		reasons.append("少し焦げた")

	if loss_frac > 0.28:
		score -= 10.0
		reasons.append("パサつく")

	if salt_ratio > 1.5:
		score -= 18.0
		reasons.append("しょっぱい")
	elif salt_ratio < 0.55:
		score -= 12.0
		reasons.append("味が薄い")

	return {
		"score": int(round(clamp(score, 0.0, 100.0))),
		"salt_ratio": snapped(salt_ratio, 0.01),
		"reasons": reasons,
	}
