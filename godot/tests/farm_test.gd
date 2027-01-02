extends SceneTree

# 畑の試験：種を買う → 植える → 水と肥料 → 育つ → 収穫 → 直売所で出荷
# 実行: godot --headless --path godot -s res://tests/farm_test.gd

var _fail := 0
var GD: Node
var GS: Node

func _check(ok: bool, msg: String) -> void:
	print(("PASS: " if ok else "FAIL: ") + msg)
	if not ok:
		_fail += 1

func _initialize() -> void:
	await process_frame
	GD = root.get_node("/root/GameData")
	GS = root.get_node("/root/GameState")
	var crop := "トマト"
	var days: int = int(GD.crops[crop].get("growDays", 7))

	_check(GS.buy_seed(crop, 1), "種を 1 袋注文できる")
	GS.advance(3 * 60)
	_check(GS.is_courier_waiting() and GS.receive_delivery() and int(GS.carried.get("種:" + crop, 0)) >= 1, "届けに来た種を受け取ると手荷物になる")
	GS.put_away("kura")

	_check(not GS.plant_crop(0, crop), "蔵に入れたままの種は植えられない")
	GS.take_out("種:" + crop, 1)
	_check(GS.plant_crop(0, crop), "区画 1 に種を植えられる")
	_check(str(GS.plots[0]["crop"]) == crop, "区画 1 に %s が入っている" % crop)
	_check(GS.plant_crop(0, crop) == false, "植えた区画には二重に植えられない")

	_check(GS.water_plot(0, "normal"), "水やりができる")
	_check(GS.fertilize_plot(0, "normal"), "追肥ができる")

	var guard := 0
	while float(GS.plots[0]["growth"]) < 1.0 and guard < days * 3 + 10:
		GS.advance(24 * 60)
		GS.water_plot(0, "normal")
		guard += 1
	_check(float(GS.plots[0]["growth"]) >= 1.0, "生育が終わる（日送り %d 回、目安 %d 日）" % [guard, days])

	var before_stock := int(GS.stock.get(crop, 0))
	_check(GS.harvest_plot(0), "収穫できる")
	_check(int(GS.carried.get(crop, 0)) > 0 and int(GS.stock.get(crop, 0)) == before_stock, "収穫した %s は手荷物になる" % crop)
	GS.put_away(GS.storage_of(crop))
	_check(int(GS.stock.get(crop, 0)) > before_stock, "しまうと %s が在庫に増える" % crop)
	GS.take_out(crop, 100)
	_check(GS.harvest_plot(0) == false, "収穫後の区画はもう収穫できない")

	var before_money := int(GS.money)
	_check(GS.sell_to_farm_stand(crop, 100), "直売所へ %s を 100g 出荷できる" % crop)
	_check(int(GS.money) > before_money, "出荷で代金が入る")

	print("RESULT: %s（失敗 %d 件）" % ["OK" if _fail == 0 else "NG", _fail])
	quit(0 if _fail == 0 else 1)
