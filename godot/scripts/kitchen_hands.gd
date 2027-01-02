class_name KitchenHands
extends Node3D
## 手で掴んだ鍋・食材を調理につなぐ。
## 鍋／フライパン：コンロに置くと火にかかる、持ち上げると火から下りる、白い皿に向けて置くと盛る。
## 切る食材：まな板に置くと切る画面が開く。

const VESSELS := ["Pot", "Pan"]
const STOVE_POS := Vector3(-3.17, 1.12, -11.8)
const PROP_INGREDIENTS := {"TomatoProp": "トマト", "OnionProp": "玉ねぎ"}

var bodies := {}          # 名前 -> RigidBody3D（鍋・皿・置物）
var held: RigidBody3D = null
var _home := {}           # 名前 -> 初期位置
var _cut_props := {}      # 食材名 -> RigidBody3D

func register(body: RigidBody3D) -> void:
	var n := str(body.name)
	bodies[n] = body
	_home[n] = body.position
	if PROP_INGREDIENTS.has(n):
		body.set_meta("ingredient", PROP_INGREDIENTS[n])

func bind_player(player: Node) -> void:
	player.grabbed.connect(on_grabbed)
	player.released.connect(on_released)

func _process(_delta: float) -> void:
	sync()

func on_grabbed(body: RigidBody3D) -> void:
	held = body
	if _holds_pan(body) and GameState.is_pan_on_stove():
		GameState.set_pan_on_stove(false)
		GameState.add_log("火から下ろした")
		GameState.state_changed.emit()
	_clear_stove_meta(body)

## target は、置くときに見ていた物（無ければ null）
func on_released(body: RigidBody3D, target: Object) -> void:
	held = null
	var n := str(body.name)
	var at := _target_kind(target)
	if n in VESSELS:
		if at == "stove":
			_put_on_stove(body)
		elif at == "plate" and _holds_pan(body):
			GameState.plate_pan()
			_go_home(body)
	elif body.has_meta("ingredient") and at == "board":
		_put_on_board(body)
	sync()

func _target_kind(target: Object) -> String:
	if not (target is Node):
		return ""
	var node := target as Node
	if str(node.name) == "Plate":
		return "plate"
	var id := str(node.get_meta("interact_id", ""))
	if id == "prep":
		return "board"
	return id if id == "stove" else ""

func _put_on_stove(body: RigidBody3D) -> void:
	var n := str(body.name)
	if not GameState.pan.is_empty():
		if str(GameState.pan.get("vessel", "Pot")) != n:
			GameState.add_log("コンロはもう使っている")
			GameState.state_changed.emit()
			return
		GameState.set_pan_on_stove(true)
	elif not GameState.prep.is_empty() and GameState.put_in_pan(CookingSim.DEFAULT_HEAT):
		GameState.pan["vessel"] = n
	elif GameState.prep.is_empty():
		GameState.add_log("入れる材料がない。先に調理台で量ろう")
		GameState.state_changed.emit()
	_snap(body, STOVE_POS)
	sync()

func _put_on_board(body: RigidBody3D) -> void:
	var ing := str(body.get_meta("ingredient"))
	var amounts: Dictionary = GameState.prep.get("amounts", {})
	if GameState.prep.is_empty() or not (GameData.dish_info(str(GameState.prep["dish"])).get("cut", {}) as Dictionary).has(ing):
		GameState.add_log("今の料理では%sを切らない" % ing)
		GameState.state_changed.emit()
	elif int(amounts.get(ing, 0)) <= 0:
		GameState.add_log("先に%sを秤で量ろう" % ing)
		GameState.state_changed.emit()
	else:
		GameState.cut_requested.emit(ing)
	if _home.has(str(body.name)):
		_go_home(body)

## 鍋の状態に合わせて、道具の位置と切る食材の置物をそろえる
func sync() -> void:
	var vessel := "" if GameState.pan.is_empty() else str(GameState.pan.get("vessel", "Pot"))
	for n in VESSELS:
		var body: RigidBody3D = bodies.get(n)
		if body == null:
			continue
		if n == vessel and GameState.is_pan_on_stove():
			if body == held:
				GameState.set_pan_on_stove(false)
			elif not body.has_meta("interact_id"):
				_snap(body, STOVE_POS)
		elif body.has_meta("interact_id"):
			_clear_stove_meta(body)
			if body != held:
				_go_home(body)
	_sync_cut_props()
	for body in bodies.values():
		if body != held and (body as RigidBody3D).global_position.y < -1.0:
			_go_home(body)

func _sync_cut_props() -> void:
	var want: Array = []
	if not GameState.prep.is_empty():
		var spec: Dictionary = GameData.dish_info(str(GameState.prep["dish"])).get("cut", {})
		var amounts: Dictionary = GameState.prep.get("amounts", {})
		var cuts: Dictionary = GameState.prep.get("cuts", {})
		for ing in spec.keys():
			if int(amounts.get(ing, 0)) > 0 and not cuts.has(ing):
				want.append(str(ing))
	for ing in _cut_props.keys():
		if not want.has(ing):
			var old: RigidBody3D = _cut_props[ing]
			if old == held:
				continue
			_cut_props.erase(ing)
			old.queue_free()
	for ing in want:
		if not _cut_props.has(ing):
			_cut_props[ing] = _make_ingredient(ing)

func cut_prop(ing: String) -> RigidBody3D:
	return _cut_props.get(ing)

func _make_ingredient(ing: String) -> RigidBody3D:
	var slot := 0
	var used: Array = _cut_props.values().map(func(b): return b.get_meta("slot"))
	while used.has(slot):
		slot += 1
	var rb := RigidBody3D.new()
	rb.mass = 0.3
	rb.freeze = true
	rb.position = Vector3(0.45 + slot * 0.22, 1.03, -7.5)
	rb.set_meta("grabbable", true)
	rb.set_meta("grab_label", "%s（まな板へ）" % ing)
	rb.set_meta("ingredient", ing)
	rb.set_meta("slot", slot)
	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(0.18, 0.14, 0.18)
	col.shape = shape
	rb.add_child(col)
	var ball := SphereMesh.new()
	ball.radius = 0.075
	ball.height = 0.13
	var mi := MeshInstance3D.new()
	mi.mesh = ball
	mi.material_override = Art.mat(Color.from_hsv(fposmod(float(ing.hash() % 1000) / 1000.0 * 0.4 - 0.05, 1.0), 0.7, 0.75))
	rb.add_child(mi)
	add_child(rb)
	return rb

func _holds_pan(body: RigidBody3D) -> bool:
	return not GameState.pan.is_empty() and str(GameState.pan.get("vessel", "Pot")) == str(body.name)

func _snap(body: RigidBody3D, pos: Vector3) -> void:
	body.freeze = true
	body.linear_velocity = Vector3.ZERO
	body.angular_velocity = Vector3.ZERO
	body.global_position = pos
	body.rotation = Vector3.ZERO
	if pos == STOVE_POS:
		body.set_meta("interact_id", "stove")
		body.set_meta("interact_label", "コンロ（火加減・盛る）")

func _clear_stove_meta(body: RigidBody3D) -> void:
	if body.has_meta("interact_id"):
		body.remove_meta("interact_id")
		body.remove_meta("interact_label")

func _go_home(body: RigidBody3D) -> void:
	_clear_stove_meta(body)
	body.linear_velocity = Vector3.ZERO
	body.angular_velocity = Vector3.ZERO
	body.position = _home.get(str(body.name), body.position)
	body.rotation = Vector3.ZERO
	body.gravity_scale = 1.0
	body.freeze = false
