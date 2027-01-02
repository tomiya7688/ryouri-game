extends SceneTree

# 手で料理する流れの試験：量る → 切る → 火にかける → 盛る。画面（HUD）も実際に開いて操作する。

var _fail := 0
var GD: Node
var GS: Node

func _check(ok: bool, msg: String) -> void:
	print(("PASS: " if ok else "FAIL: ") + msg)
	if not ok:
		_fail += 1

const DISH := "プルコギ"

func _cook(minutes_ratio: float, heat: float, amount_ratio := 1.0, cut := 100.0) -> Dictionary:
	var info: Dictionary = GD.dish_info(DISH)
	for k in info["ingredients"]:
		GS.carried[k] = 10000
	GS.plates.clear()
	GS.start_prep(DISH)
	for k in info["ingredients"]:
		GS.add_amount(k, int(round(float(info["ingredients"][k]) * amount_ratio)))
	for k in info.get("cut", {}):
		GS.set_cut(k, cut)
	GS.put_in_pan(heat)
	# 鍋だけを直接進める（日付の切り替わりや注文の影響を避ける）
	var script: GDScript = load("res://scripts/cooking_sim.gd")
	for i in int(round(float(info.get("cookMinutes", 30)) * minutes_ratio)):
		script.step(GS.pan["sim"], heat)
	return GS.plate_pan()

## 立ち位置から target を見る
func _aim(player: Node3D, stand: Vector3, target: Vector3) -> void:
	player.global_position = stand
	var d := target - (stand + Vector3(0, 1.55, 0))
	player.rotation.y = atan2(-d.x, -d.z)
	player.camera.rotation.x = atan2(d.y, Vector2(d.x, d.z).length())
	for i in 4:
		await physics_frame
	await process_frame

func _initialize() -> void:
	await process_frame
	GD = root.get_node("/root/GameData")
	GS = root.get_node("/root/GameState")
	GS.set_process(false)

	var good := _cook(1.0, 0.55)
	_check(int(good["quality"]) >= 85, "レシピどおりなら高い出来（%d %s）" % [good["quality"], str(good["reasons"])])
	var raw := _cook(0.15, 0.55)
	_check((raw["reasons"] as Array).has("生焼け"), "短すぎると生焼け（%d）" % raw["quality"])
	var burnt := _cook(2.5, 0.85)
	_check((burnt["reasons"] as Array).has("焦げすぎ"), "強火で放置すると焦げすぎ（%d %s）" % [burnt["quality"], str(burnt["reasons"])])
	var half := _cook(1.0, 0.55, 0.5)
	_check(int(half["kcal"]) < int(good["kcal"]) * 0.6, "量を半分にするとカロリーも減る（%d → %d）" % [good["kcal"], half["kcal"]])
	var rough := _cook(1.0, 0.55, 1.0, 30.0)
	_check(int(rough["quality"]) < int(good["quality"]), "雑に切ると出来が下がる（%d < %d）" % [rough["quality"], good["quality"]])

	# 全料理が、レシピどおりなら作れる（生焼けや焦げにならない）
	var bad: Array[String] = []
	for d in GD.dishes:
		var s: Dictionary = load("res://scripts/cooking_sim.gd").new_state(300.0, 150.0, float(d.get("cookMinutes", 30)))
		for i in int(d.get("cookMinutes", 30)):
			load("res://scripts/cooking_sim.gd").step(s, 0.55)
		if float(s["core"]) < 74.0 or float(s["char"]) > 0.35:
			bad.append(str(d["name"]))
	_check(bad.is_empty(), "108 料理すべてがレシピ時間で火が通り焦げない（失敗 %s）" % str(bad.slice(0, 5)))

	# 画面の操作（main シーンを読み込み、HUD を実際に使う）
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await process_frame
	var hud: Node = main.get_node("HUD")
	var info: Dictionary = GD.dish_info(DISH)
	for k in info["ingredients"]:
		GS.carried[k] = 10000
	GS.plates.clear()
	hud._open_panel("prep", "調理台")
	await process_frame
	hud._start_prep(DISH)
	await process_frame
	var first: String = info["ingredients"].keys()[0]
	hud._start_pour(first)
	for i in 30:
		hud._pour_step(0.1)
	hud._stop_pour()
	_check(int(GS.prep["amounts"].get(first, 0)) > 0, "長押しで %s が量れる（%dg）" % [first, GS.prep["amounts"].get(first, 0)])
	for k in info["ingredients"]:
		GS.add_amount(k, int(info["ingredients"][k]) - int(GS.prep["amounts"].get(k, 0)))
	var cut_name: String = info["cut"].keys()[0]
	hud._open_cut(cut_name, info["cut"][cut_name])
	await process_frame
	var board: Node = null
	for c in hud.panel_body.get_children():
		if c.has_method("cut_at") and not c.is_queued_for_deletion():
			board = c
	_check(board != null, "まな板が開く")
	for i in int(board.need):
		board.cut_at(float(i + 1) / float(board.need + 1))
	board.finish()
	await process_frame
	_check(float(GS.prep["cuts"].get(cut_name, 0.0)) >= 95.0, "均等に切ると高得点（%s %d点）" % [cut_name, GS.prep["cuts"].get(cut_name, 0.0)])
	hud.close_panel()
	hud._open_panel("stove", "コンロ")
	await process_frame
	hud._put_in_pan(0.55)
	await process_frame
	_check(not GS.pan.is_empty(), "鍋に入れて火にかけられる")
	var money_before: int = GS.money
	GS.advance(int(info.get("cookMinutes", 30)))
	hud._update_live()
	_check(int(GS.pan["sim"]["minutes"]) > 0 and GS.money < money_before, "時間が進むと煮えてガス代がかかる")
	hud._plate_pan()
	await process_frame
	_check(GS.pan.is_empty() and GS.plates.size() == 1, "火から下ろして盛れる")

	# 手で掴んで料理する：食材をまな板へ → 鍋をコンロへ → 持ち上げる → 皿へ
	var player: Node = main.get_node("Player")
	var hands: Node = main.get_node("World").hands
	var ray: RayCast3D = player.ray
	GS.plates.clear()
	for k in info["ingredients"]:
		GS.carried[k] = 10000
	GS.start_prep(DISH)
	for k in info["ingredients"]:
		GS.add_amount(k, int(info["ingredients"][k]))
	hands.sync()
	var prop: RigidBody3D = hands.cut_prop(cut_name)
	_check(prop != null, "量った食材が手に取れる形で出る")
	var board_body: Node = main.get_node("World/IchizenShop/CuttingBoard")
	hands.on_grabbed(prop)
	hands.on_released(prop, board_body)
	await process_frame
	var opened := false
	for c in hud.panel_body.get_children():
		if c.has_method("cut_at") and not c.is_queued_for_deletion():
			opened = true
	_check(opened, "食材をまな板に置くと切る画面が開く")
	hud.close_panel()
	# 実際の視線で、鍋を掴んでコンロに置く
	var pot: RigidBody3D = hands.bodies["Pot"]
	await _aim(player, Vector3(pot.global_position.x, 0.15, -9.0), pot.global_position)
	player._toggle_grab()
	_check(player.held_body == pot, "視線の先の鍋を掴める")
	await _aim(player, Vector3(-2.6, 0.15, -10.4), Vector3(-2.5, 0.96, -11.6))
	player._toggle_grab()
	_check(GS.is_pan_on_stove() and str(GS.pan.get("vessel", "")) == "Pot", "鍋をコンロに置くと火にかかる（%s）" % str(ray.get_collider()))
	GS.advance(5)
	_check(int(GS.pan["sim"]["minutes"]) == 5, "置いている間は煮える")
	await _aim(player, Vector3(-3.17, 0.15, -10.4), pot.global_position)
	_check(player.current_target_id == "stove", "コンロの鍋を見てもコンロを操作できる")
	player._toggle_grab()
	_check(player.held_body == pot and not GS.is_pan_on_stove(), "持ち上げると火から下りる")
	GS.advance(5)
	_check(int(GS.pan["sim"]["minutes"]) == 5, "下ろしている間は煮えない")
	var plate_body: RigidBody3D = hands.bodies["Plate"]
	await _aim(player, Vector3(plate_body.global_position.x, 0.15, -9.0), plate_body.global_position)
	player._toggle_grab()
	await process_frame
	_check(GS.pan.is_empty() and GS.plates.size() == 1, "鍋を皿に向けて置くと盛れる（%s）" % str(ray.get_collider()))

	print("RESULT: %s（失敗 %d 件）" % ["OK" if _fail == 0 else "NG", _fail])
	quit(0 if _fail == 0 else 1)
