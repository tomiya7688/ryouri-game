extends SceneTree

# 畑への移動、案内、まとめ買い、客の反応の試験（実際の場面を読み込む）

var _fail := 0

func _check(ok: bool, msg: String) -> void:
	print(("PASS: " if ok else "FAIL: ") + msg)
	if not ok:
		_fail += 1

func _initialize() -> void:
	await process_frame
	var GS: Node = root.get_node("/root/GameState")
	GS.save_path = "user://town_test.dat"
	GS.set_process(false)
	GS.rng.seed = 3
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await process_frame
	var player: Node3D = main.get_node("Player")
	main.get_node("HUD")._start_game(false)
	GS.set_process(false)

	_check(player.global_position.x < 60.0, "開始は町の店")
	GS.drive_toggle()
	await physics_frame
	_check(GS.location == "farm" and player.global_position.distance_to(FarmScene.ARRIVAL) < 2.0, "車で行くと畑に着く")
	GS.drive_toggle()
	await physics_frame
	_check(GS.location == "shop" and player.global_position.x < 60.0, "帰ると店の前に戻る")

	GS.incoming.clear()
	GS.accepted.clear()
	GS.stock.clear()
	GS.deliveries.clear()
	GS._spawn_order("walkin")
	_check("注文ボード" in GS.next_step(), "注文が来たら注文ボードを案内する")
	GS.accept_order(int(GS.incoming[0]["id"]), 50000)
	_check(not GS.missing_for_orders().is_empty() and "足りません" in GS.next_step(), "材料不足を案内する")
	var count: int = GS.buy_missing()
	_check(count > 0 and GS.missing_for_orders().is_empty(), "まとめて注文すると不足がなくなる（%d 品）" % count)
	_check("配送" in GS.next_step(), "配送待ちを案内する")
	var guard := 0
	while not GS.deliveries.is_empty() and guard < 200:
		GS.advance(30)
		guard += 1
	# 待つ間に鳴った電話や届いた注文は、案内の確認の前に片付ける
	GS.ringing.clear()
	GS.incoming.clear()
	_check("調理台" in GS.next_step(), "材料がそろったら調理を案内する")
	for dish in GS.pending_dishes():
		GS.cook_dish(dish)
	_check("待ちます" in GS.next_step(), "皿がそろったら客を待つと案内する")

	var world: Node = main.get_node("World")
	var before: int = world._guests.size()
	world._on_served({"final_q": 90, "verdict": "good", "complaint": false})
	_check(world._guests.size() == before + 1, "提供すると客が座る")

	# 町の店の画面（材料棚）が開ける
	var hud: Node = main.find_child("HUD", true, false)
	GS.stock = {}
	for shop in ["convenience", "supermarket", "farm_stand"]:
		hud._open_panel(shop, shop)
		await process_frame
		var buttons: Array = hud.panel_body.get_children().filter(func(c): return c is Button and "500g" in c.text)
		_check(buttons.size() == GS.store_items(shop).size(), "%s の画面に材料が並ぶ" % shop)
		hud.close_panel()

	# 買った物は店の厨房に入るまで在庫にならない
	GS.stock = {}
	GS.carried = {}
	player.global_position = Vector3(-22.0, 0.15, -3.0)
	GS.buy_at_store("convenience", "卵", 500)
	await process_frame
	await process_frame
	_check(int(GS.stock.get("卵", 0)) == 0 and int(GS.carried.get("卵", 0)) == 500, "店の外では手荷物のまま")
	player.global_position = Vector3(0.0, 0.15, -9.2)
	await process_frame
	await process_frame
	_check(int(GS.stock.get("卵", 0)) == 500 and GS.carried.is_empty(), "厨房に入ると在庫にしまわれる")

	var dir := DirAccess.open("user://")
	if dir:
		dir.remove("town_test.dat")
	print("RESULT: %s" % ("OK" if _fail == 0 else "NG %d" % _fail))
	quit(0 if _fail == 0 else 1)
