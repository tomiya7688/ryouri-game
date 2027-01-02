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
	_check("配達" in GS.next_step(), "配達待ちを案内する")
	var guard := 0
	while not GS.deliveries.is_empty() and guard < 200:
		GS.advance(30)
		if GS.is_courier_waiting():
			GS.receive_delivery()
		guard += 1
	GS.put_away("fridge")
	GS.put_away("kura")
	# 待つ間に鳴った電話や届いた注文は、案内の確認の前に片付ける
	GS.ringing.clear()
	GS.incoming.clear()
	_check("取り出して" in GS.next_step(), "材料がそろったら冷蔵庫・蔵から出すよう案内する")
	var hud0: Node = main.get_node("HUD")
	for place in ["fridge", "kura"]:
		hud0._open_panel(place, place)
		await process_frame
		for c in hud0.panel_body.get_children():
			if c is Button and c.text.begins_with("受けた注文の分"):
				c.pressed.emit()
		hud0.close_panel()
	_check("調理台" in GS.next_step(), "取り出したら調理を案内する")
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

	# 配達の人は入口に立ち、見て使うと荷物を受け取れる
	GS.buy_online("卵", 100)
	GS.advance(70)
	await physics_frame
	var at := Vector3(0.7, 0.15, -5.0)
	player.global_position = at
	var to := Vector3(0.7, 1.2, -3.5) - (at + Vector3(0, 1.55, 0))
	player.rotation.y = atan2(-to.x, -to.z)
	player.camera.rotation.x = atan2(to.y, Vector2(to.x, to.z).length())
	for i in 4:
		await physics_frame
	await process_frame
	_check(player.current_target_id == "courier", "入口の配達の人を操作できる（%s）" % player.current_target_id)
	main.get_node("HUD")._on_interact("courier", "")
	_check(int(GS.carried.get("卵", 0)) == 100 and not GS.is_courier_waiting(), "受け取ると配達の人は帰る")

	# 冷蔵庫と蔵は、その前に立って見れば使える
	player.ray.force_raycast_update()
	for spec in [["fridge", Vector3(-4.1, 0.15, -10.2), Vector3(-4.2, 1.2, -11.4)], ["kura", Vector3(-3.8, 0.15, -14.0), Vector3(-3.8, 1.2, -15.6)]]:
		player.global_position = spec[1]
		var d: Vector3 = spec[2] - (spec[1] + Vector3(0, 1.55, 0))
		player.rotation.y = atan2(-d.x, -d.z)
		player.camera.rotation.x = atan2(d.y, Vector2(d.x, d.z).length())
		for i in 4:
			await physics_frame
		await process_frame
		_check(player.current_target_id == spec[0], "%s の前で操作できる（%s）" % [spec[0], player.current_target_id])

	var dir := DirAccess.open("user://")
	if dir:
		dir.remove("town_test.dat")
	print("RESULT: %s" % ("OK" if _fail == 0 else "NG %d" % _fail))
	quit(0 if _fail == 0 else 1)
