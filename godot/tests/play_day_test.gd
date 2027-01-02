extends SceneTree

# 1 日を通すヘッドレス試験。注文 → 通販 → 調理 → 提供 → 翌日の夕方までを確かめる。
# 実行: godot --headless --path godot -s res://tests/play_day_test.gd

var _fail := 0
var GD: Node
var GS: Node

func _check(ok: bool, msg: String) -> void:
	print(("PASS: " if ok else "FAIL: ") + msg)
	if not ok:
		_fail += 1

func _initialize() -> void:
	# -s で起動すると自動読み込みは 1 フレーム後にツリーに入るため、待ってから取得する
	await process_frame
	GD = root.get_node("/root/GameData")
	GS = root.get_node("/root/GameState")
	_check(not GD.dishes.is_empty(), "料理データが読み込まれている")
	_check(GD.shop_by_name.size() > 0, "通販の食材データが読み込まれている")

	# 乱数の種を固定して、毎回同じ注文で確かめる
	GS.set_process(false)
	GS.rng.seed = 7
	GS.incoming.clear()
	# 1) 注文を 1 件受け付ける
	GS._spawn_order("walkin")
	_check(GS.incoming.size() >= 1, "来店の注文が発生する")
	var order: Dictionary = GS.incoming[0]
	var dish_name: String = order["dishes"][0]
	_check(GS.accept_order(int(order["id"]), 50000), "注文を 5 万円で受け付けられる")

	# 2) 必要な食材を通販で買い、配送を待つ
	var info: Dictionary = GD.dish_info(dish_name)
	var ings: Dictionary = info.get("ingredients", {})
	var bought := 0
	for ing_name in ings.keys():
		if ing_name == "水":
			continue
		if GD.shop_by_name.has(ing_name):
			_check(GS.buy_online(ing_name, int(ings[ing_name]) + 50), "通販で %s を買える" % ing_name)
			bought += 1
	var wait := 0
	while not GS.deliveries.is_empty() and wait < 72:
		GS.advance(60)
		if GS.is_courier_waiting():
			GS.receive_delivery()
		wait += 1
	_check(GS.deliveries.is_empty(), "注文した食材をすべて受け取る（%d 時間）" % wait)
	GS.put_away("fridge")
	GS.put_away("kura")
	for ing_name in ings.keys():
		if ing_name == "水" or not GD.shop_by_name.has(ing_name):
			continue
		_check(int(GS.stock.get(ing_name, 0)) >= int(ings[ing_name]), "%s が配送で在庫に入る" % ing_name)

	# 3) 調理して料理を作る
	var cook: Dictionary = GS.cook_dish(dish_name)
	_check(bool(cook.get("ok", false)), "料理 %s を調理できる（%s）" % [dish_name, str(cook.get("msg", ""))])
	_check(GS.plates.size() >= 1, "料理が皿に載る")

	# 4) 夕方（17:00 以降）まで進め、提供される
	var before_money: int = int(GS.money)
	var target: int = int(order["arrive_at"])
	var guard := 0
	while GS.now < target + 30 and guard < 5000:
		GS.advance(10)
		guard += 1
	# 受付済みの注文は、提供か失注のどちらかで必ず処理される（残ってはいけない）
	_check(GS.accepted.is_empty(), "受付済みの注文が残らず処理される")
	var served := false
	var failed := false
	for entry in GS.logs:
		if str(entry).find("提供完了") >= 0:
			served = true
		if str(entry).find("失注") >= 0 or str(entry).find("受け取り拒否") >= 0:
			failed = true
	_check(served or failed, "提供完了か失注のログが出ている")
	if served:
		_check(int(GS.money) > before_money, "提供で支払いが入る")

	print("RESULT: %s（失敗 %d 件）" % ["OK" if _fail == 0 else "NG", _fail])
	quit(0 if _fail == 0 else 1)
