class_name CookingSim
extends RefCounted
## 調理の物理シミュレーション。鍋の状態を 1 ゲーム分ずつ進める（中心温度・水分・焦げ・火の通り）。

const DEFAULT_HEAT := 0.55
const LOW_HEAT := 0.35
const HIGH_HEAT := 0.85

static func new_state(mass_g: float, water_g: float, recipe_minutes: float) -> Dictionary:
	return {
		"mass": maxf(10.0, mass_g),
		"water": maxf(0.0, water_g),
		"start_water": maxf(0.0, water_g),
		"recipe_min": maxf(5.0, recipe_minutes),
		"core": 20.0,
		"char": 0.0,
		"progress": 0.0,   # 1.0 でレシピの火入れちょうど
		"minutes": 0,
		"stirred": 0,      # かき混ぜの効果が残る分数
	}

## 火の強さ → 火の通る速さ（中火 = 1.0）
static func power(heat: float) -> float:
	return pow(clampf(heat, 0.15, 1.0) / DEFAULT_HEAT, 1.3)

static func step(s: Dictionary, heat: float) -> void:
	var p := power(heat)
	var rm: float = float(s["recipe_min"])
	var core: float = float(s["core"])
	var water: float = float(s["water"])
	var dry := water <= 0.5
	var target := 190.0 if dry else 100.0
	core += (target - core) * clampf(p * 3.0 / rm, 0.0, 0.6)
	if not dry and core >= 90.0:
		water = maxf(0.0, water - float(s["start_water"]) * 0.6 * p / rm)
	var burn := 0.0
	if heat > 0.7:
		burn += (heat - 0.7) * p * 1.6 / rm          # 強火は鍋肌から焦げる
	if dry and core > 125.0:
		burn += 1.5 * p / rm                          # 水がなくなると一気に焦げる
	if int(s["stirred"]) > 0:
		burn *= 0.25
		s["stirred"] = int(s["stirred"]) - 1
	s["core"] = core
	s["water"] = water
	s["char"] = clampf(float(s["char"]) + burn, 0.0, 1.0)
	s["progress"] = float(s["progress"]) + p / rm
	s["minutes"] = int(s["minutes"]) + 1

static func loss_frac(s: Dictionary) -> float:
	var lost: float = float(s["start_water"]) - float(s["water"])
	return clampf(lost / float(s["mass"]), 0.0, 0.6)

static func final_mass(s: Dictionary) -> float:
	return maxf(10.0, float(s["mass"]) * (1.0 - loss_frac(s)))

## 目で見て分かる鍋の様子
static func look(s: Dictionary) -> String:
	var c: float = float(s["char"])
	if c > 0.65:
		return "黒い煙が出ている！"
	if c > 0.35:
		return "香ばしいを通り越して焦げ臭い"
	var core: float = float(s["core"])
	var prog: float = float(s["progress"])
	if core < 60.0:
		return "まだ生の色をしている"
	if core < 74.0:
		return "表面の色が変わってきた"
	if prog < 0.8:
		return "火は通ったが、味はまだ馴染んでいない"
	if prog <= 1.3:
		return "いい香りがする。ちょうど良さそうだ"
	return "煮詰まってきた。下ろしどきを過ぎている"

static func cooked_score(s: Dictionary, salt_ratio: float, cut_score: float) -> Dictionary:
	var score := 100.0
	var reasons: Array[String] = []
	var core: float = float(s["core"])
	var char_val: float = float(s["char"])
	var prog: float = float(s["progress"])

	if core < 60.0:
		score -= 45.0
		reasons.append("生焼け")
	elif core < 74.0:
		score -= 18.0
		reasons.append("火が通りきっていない")
	elif prog < 0.8:
		score -= (0.8 - prog) * 40.0
		reasons.append("火入れが浅い")

	if char_val > 0.65:
		score -= 45.0
		reasons.append("焦げすぎ")
	elif char_val > 0.35:
		score -= 15.0
		reasons.append("少し焦げた")

	if prog > 1.4:
		score -= minf(30.0, (prog - 1.4) * 30.0)
		reasons.append("火を入れすぎてパサつく")

	if salt_ratio > 1.5:
		score -= minf(40.0, 18.0 + (salt_ratio - 1.5) * 20.0)
		reasons.append("しょっぱい")
	elif salt_ratio < 0.55:
		score -= 12.0
		reasons.append("味が薄い")

	if cut_score < 70.0:
		reasons.append("切り方が不揃い")
	score -= (100.0 - cut_score) * 0.2

	return {
		"score": int(round(clampf(score, 0.0, 100.0))),
		"salt_ratio": snappedf(salt_ratio, 0.01),
		"reasons": reasons,
	}
