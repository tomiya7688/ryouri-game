class_name CustomerSim
extends RefCounted
## 客の要望・文句・口コミ・来店／払いの係数（純粋関数）。

const FLAVOR_REQUESTS := [
	{"id": "strong", "label": "味濃いめで", "salt": 1.6, "weight": 4},
	{"id": "light", "label": "味薄めで", "salt": 0.6, "weight": 4},
	{"id": "slightly_strong", "label": "少しだけ濃いめで", "salt": 1.25, "weight": 3},
	{"id": "very_strong", "label": "塩気をしっかり効かせて", "salt": 2.0, "weight": 2},
	{"id": "toasty", "label": "香ばしく（焦がし気味で）", "char": [0.2, 0.45], "weight": 2},
	{"id": "smoky", "label": "スモーキーに（燻製風に）", "char": [0.25, 0.5], "weight": 2},
	{"id": "mystery", "label": "なんとなく特別な風味で", "unknown": true, "weight": 2},
	{"id": "colorful", "label": "彩りよく、と頼む", "weight": 2},
]

const BASE_COMMENTS := ["二度と来ない", "少し残念", "普通においしい", "また来たい", "素晴らしい味でした"]
const UNEXPLAINED_COMPLAINTS := [
	"なぜか文句を言われた",
	"「なんか違う」と言われた",
	"店の空気が合わないと言われた",
	"水の温度が気になったらしい",
	"「前に来た時の方が良かった」と言われた",
]

static func roll_flavor_request(rng: RandomNumberGenerator) -> Dictionary:
	if rng.randf() < 0.6:
		return {}
	var total := 0
	for f in FLAVOR_REQUESTS:
		total += int(f.get("weight", 1))
	var r := rng.randi_range(1, max(1, total))
	for f in FLAVOR_REQUESTS:
		r -= int(f.get("weight", 1))
		if r <= 0:
			return f
	return FLAVOR_REQUESTS[0]

static func taste_fit(plate: Dictionary, request: Dictionary) -> int:
	if request.is_empty():
		return 100
	if request.get("unknown", false):
		return 70
	if request.has("salt"):
		var target := float(request["salt"])
		var diff: float = abs(float(plate.get("salt_ratio", 1.0)) - target) / maxf(0.1, target)
		return int(max(0, round(100.0 - diff * 100.0)))
	if request.has("char"):
		var c := float(plate.get("char", 0.0))
		var rng_arr: Array = request["char"]
		var lo := float(rng_arr[0])
		var hi := float(rng_arr[1])
		if c >= lo and c <= hi:
			return 100
		var d := lo - c if c < lo else c - hi
		return int(max(0, round(100.0 - d * 300.0)))
	return 100

static func roll_complaint(rng: RandomNumberGenerator, quality: float, request: Dictionary) -> bool:
	var p := 0.1
	if request.get("unknown", false): p += 0.3
	if quality < 60.0: p += 0.3
	if quality < 40.0: p += 0.2
	return rng.randf() < min(0.9, p)

static func roll_review(rng: RandomNumberGenerator, quality: float, complaint: bool) -> bool:
	var extreme: float = absf(quality - 50.0) / 50.0
	var p: float = 0.08 + 0.3 * extreme + (0.1 if complaint else 0.0)
	return rng.randf() < min(0.7, p)

static func review_stars(quality: float, complaint: bool) -> int:
	var s := int(round(quality / 20.0))
	if complaint:
		s -= 1
	return int(clamp(s, 1, 5))

static func average_stars(reviews: Array) -> float:
	if reviews.is_empty():
		return 3.0
	var start: int = max(0, reviews.size() - 10)
	var sum := 0.0
	var cnt := 0
	for i in range(start, reviews.size()):
		sum += float(reviews[i].get("stars", 3))
		cnt += 1
	return sum / max(1, cnt)

static func arrival_factor(reviews: Array) -> float:
	return clamp(0.4 + average_stars(reviews) * 0.2, 0.4, 1.6)

static func review_comment(rng: RandomNumberGenerator, stars: int, ctx: Dictionary) -> String:
	var idx: int = int(clamp(stars, 1, 5)) - 1
	var parts: Array[String] = [BASE_COMMENTS[idx]]
	var q: float = float(ctx.get("quality", 70.0))
	if stars >= 4 and q >= 85.0:
		parts.append("出来がとても良かった")
	elif stars <= 2:
		if float(ctx.get("char", 0.0)) > 0.65:
			parts.append("焦げの苦味が気になった")
		elif int(ctx.get("core_c", 75)) < 70:
			parts.append("中まで火が通っていなかった")
		elif float(ctx.get("salt_ratio", 1.0)) > 1.4:
			parts.append("塩気がきつかった")
		else:
			parts.append("全体にぼやけた味だった")
	if ctx.get("complaint", false):
		var line: String = UNEXPLAINED_COMPLAINTS[rng.randi_range(0, UNEXPLAINED_COMPLAINTS.size() - 1)]
		parts.append("ただ、" + line)
	return "。".join(parts)
