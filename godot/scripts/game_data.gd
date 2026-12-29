extends Node
## shared/data/*.json の単一ソースからゲームデータ（CONFIG・料理・食材・作物・肥料）を読み込む Autoload。

var config: Dictionary = {}
var crops: Dictionary = {}
var ingredients: Dictionary = {}
var fertilizers: Dictionary = {}
var dishes: Array = []
var dish_by_name: Dictionary = {}
var shop_items: Array = []
var shop_by_name: Dictionary = {}

func _ready() -> void:
	config = _load_json("res://data/config.json", {})
	crops = _load_json("res://data/crops.json", {})
	ingredients = _load_json("res://data/ingredients.json", {})
	fertilizers = _load_json("res://data/fertilizers.json", {})
	dishes = _load_json("res://data/dishes.json", [])

	dish_by_name.clear()
	for d in dishes:
		if d is Dictionary and d.has("name"):
			dish_by_name[d["name"]] = d

	shop_items.clear()
	shop_by_name.clear()
	for ing_name in ingredients.keys():
		var info: Dictionary = ingredients[ing_name]
		if info.get("price", null) != null:
			var item := info.duplicate()
			item["name"] = ing_name
			shop_items.append(item)
			shop_by_name[ing_name] = item

func _load_json(path: String, fallback: Variant) -> Variant:
	if not FileAccess.file_exists(path):
		push_warning("GameData: missing file %s" % path)
		return fallback
	var text := FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(text)
	if parsed == null:
		push_warning("GameData: failed to parse %s" % path)
		return fallback
	return parsed

func dish_info(dish_name: String) -> Dictionary:
	return dish_by_name.get(dish_name, {})

func standard_kcal(dish_name: String) -> int:
	var d := dish_info(dish_name)
	if d.is_empty():
		return 0
	var total := 0.0
	var ings: Dictionary = d.get("ingredients", {})
	for ing_name in ings.keys():
		var grams: float = float(ings[ing_name])
		var info: Dictionary = ingredients.get(ing_name, {})
		total += float(info.get("kcal", 0.0)) * grams / 100.0
	return int(round(total))

func kcal_of(ing_name: String, grams: float) -> int:
	var info: Dictionary = ingredients.get(ing_name, {})
	return int(round(float(info.get("kcal", 0.0)) * grams / 100.0))

func weather_label(w: String) -> String:
	match w:
		"sunny": return "晴れ"
		"cloudy": return "曇り"
		"rain": return "雨"
		"hot": return "猛暑"
		_: return w

func format_yen(amount: float) -> String:
	var s := str(int(round(abs(amount))))
	var out := ""
	var count := 0
	for i in range(s.length() - 1, -1, -1):
		out = s[i] + out
		count += 1
		if count % 3 == 0 and i > 0:
			out = "," + out
	return ("-" if amount < 0 else "") + out + "円"
