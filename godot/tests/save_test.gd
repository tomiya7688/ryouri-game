extends SceneTree

# 保存と読み込み、開始画面、1 日の報告の試験

var _fail := 0

func _check(ok: bool, msg: String) -> void:
	print(("PASS: " if ok else "FAIL: ") + msg)
	if not ok:
		_fail += 1

func _initialize() -> void:
	await process_frame
	var GS: Node = root.get_node("/root/GameState")
	GS.save_path = "user://save_test.dat"
	DirAccess.remove_absolute(GS.save_path)

	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await process_frame
	var hud: Node = main.get_node("HUD")
	var t0: int = GS.now
	for i in 30:
		await process_frame
	_check(hud._current_panel == "start" and GS.now == t0, "開始画面の間は時間が進まない")
	hud.close_panel()
	_check(hud._current_panel == "start", "開始画面は選ぶまで閉じない")
	hud._start_game(false)
	_check(GS.running and hud._current_panel == "", "はじめからで始まる")

	GS.money = 1234567
	GS.stock["米"] = 777
	GS.take_out("種:トマト", 1)
	GS.take_out("玉ねぎ", 40)
	GS.plant_crop(2, "トマト")
	GS.start_prep("プルコギ")
	GS.add_amount("玉ねぎ", 40)
	_check(GS.save_game(), "保存できる")
	var saved_now: int = GS.now
	GS.new_game()
	_check(GS.money != 1234567, "はじめからで状態が戻る")
	_check(GS.load_game(), "読み込める")
	_check(GS.money == 1234567 and GS.now == saved_now and int(GS.stock["米"]) == 777, "お金・時刻・在庫が戻る")
	_check(str(GS.plots[2]["crop"]) == "トマト", "畑が戻る")
	_check(int(GS.prep["amounts"]["玉ねぎ"]) == 40, "下ごしらえの途中が戻る")
	GS.advance(30)
	_check(GS.now == saved_now + 30, "読み込んだあとも時間が進む")

	GS.new_game()
	var day: int = GS.day_of()
	var start_money: int = GS.money
	GS.stock["米"] = 1000
	GS.take_out("米", 500)
	GS.sell_to_farm_stand("米", 500)
	var sold: int = GS.money - start_money
	var guard := 0
	while GS.day_of() == day and guard < 10:
		GS.advance(24 * 60)
		guard += 1
	var r: Dictionary = GS.last_report
	_check(not r.is_empty() and int(r["day"]) == day, "日が変わると報告ができる")
	_check(int(r["sales"]) >= sold and sold > 0, "報告に売上が入る（%d円）" % int(r.get("sales", 0)))
	_check(int(r["profit"]) == int(r["sales"]) - int(r["fixed"]) - int(r["spent"]), "差し引き = 売上 − 固定費 − その他")
	await process_frame
	_check(hud._current_panel == "report", "報告画面が開く")
	_check(GS.has_save(), "日の終わりに自動保存される")

	DirAccess.remove_absolute(GS.save_path)
	print("RESULT: %s（失敗 %d 件）" % ["OK" if _fail == 0 else "NG", _fail])
	quit(0 if _fail == 0 else 1)
