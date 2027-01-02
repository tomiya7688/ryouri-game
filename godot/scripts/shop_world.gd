extends Node3D
## 一膳食堂（夕暮れの小料理屋）と周りの世界。
## 店は res://assets/shop.glb（tools/blender/build_shop.py で作る）。当たり判定と操作点はここで置く。
var _sun: DirectionalLight3D
var _lamp_lights: Array[OmniLight3D] = []
var _walkers: Array[Dictionary] = []
var _farm: FarmScene
var hands: KitchenHands
var _location := ""
var _sizzle_heat := -1.0
var _env: Environment
var _sky: ProceduralSkyMaterial
var _model: Node3D
var _steam: CPUParticles3D
var _smoke: CPUParticles3D
var _fire: Node3D
var _fire_light: OmniLight3D
var _plate_root: Node3D
var _prep_root: Node3D
var _plate_sig := ""
var _guests: Array[Dictionary] = []   # { node, left }
var _time := 0.0

func _ready() -> void:
	_setup_lighting()
	_build_ground_and_road()
	_build_shop()
	_build_model()
	_build_districts()
	_build_farm_area()
	_build_walkers()
	_build_town_bounds()
	_build_cooking_effects()
	GameState.state_changed.connect(_on_state_changed)
	GameState.served.connect(_on_served)
	GameState.order_received.connect(_on_order_received)
	_on_state_changed()
	var player := get_node_or_null("../Player")
	if player != null:
		hands.bind_player.call_deferred(player)

func _on_state_changed() -> void:
	_update_courier()
	_follow_location()
	_update_time_lighting()
	_update_farm_visuals()
	_update_food()

func _process(delta: float) -> void:
	_time += delta
	_update_walkers(delta)
	_update_cooking_effects()
	var heat := 0.0 if not GameState.is_pan_on_stove() else float(GameState.pan["heat"])
	if heat != _sizzle_heat:
		_sizzle_heat = heat
		Sfx.set_sizzle(heat)
	for g in _guests:
		# 食べている間は軽くうなずく
		(g["node"] as Node3D).rotation.x = -absf(sin(_time * 2.6 + (g["node"] as Node3D).position.x)) * 0.09
	for i in range(_guests.size() - 1, -1, -1):
		_guests[i]["left"] = float(_guests[i]["left"]) - delta
		if float(_guests[i]["left"]) <= 0.0:
			(_guests[i]["node"] as Node).queue_free()
			_guests.remove_at(i)

func _setup_lighting() -> void:
	_env = Environment.new()
	_env.background_mode = Environment.BG_SKY
	_sky = ProceduralSkyMaterial.new()
	var sky := Sky.new()
	sky.sky_material = _sky
	_env.sky = sky
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	_env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	_env.tonemap_exposure = 0.92
	_env.glow_enabled = true
	_env.glow_intensity = 0.55
	_env.glow_bloom = 0.04
	_env.glow_hdr_threshold = 0.9
	_env.ssao_enabled = true
	_env.ssao_radius = 0.6
	_env.ssao_intensity = 2.5
	_env.adjustment_enabled = true
	_env.adjustment_saturation = 1.0

	var world_env := WorldEnvironment.new()
	world_env.environment = _env
	add_child(world_env)

	_sun = DirectionalLight3D.new()
	_sun.shadow_enabled = true
	_sun.directional_shadow_max_distance = 70.0
	add_child(_sun)

	# 墨の輪郭線（画面全体に 1 枚重ねる）
	var quad := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(2, 2)
	quad.mesh = q
	var m := ShaderMaterial.new()
	m.shader = preload("res://shaders/ink_outline.gdshader")
	m.render_priority = 100
	quad.material_override = m
	quad.extra_cull_margin = 16384.0
	quad.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(quad)

## 時刻で空と光を変える。店の中はいつも提灯の暖かい色にする
func _update_time_lighting() -> void:
	if _sun == null:
		return
	var hour := float(GameState.minute_of()) / 60.0
	var day := clampf(minf(hour - 5.0, 19.0 - hour) / 2.5, 0.0, 1.0)      # 昼 1、夜 0
	var dusk := clampf(1.0 - absf(hour - 17.8) / 2.0, 0.0, 1.0) + clampf(1.0 - absf(hour - 6.0) / 1.5, 0.0, 1.0)
	var top := Color(0.05, 0.06, 0.20).lerp(Color(0.30, 0.55, 0.85), day).lerp(Color(0.28, 0.24, 0.52), dusk)
	var horizon := Color(0.16, 0.14, 0.34).lerp(Color(0.80, 0.88, 0.92), day).lerp(Color(1.0, 0.55, 0.36), dusk)
	_sky.sky_top_color = top
	_sky.sky_horizon_color = horizon
	_sky.ground_horizon_color = horizon
	_sky.ground_bottom_color = top.darkened(0.5)
	_env.ambient_light_color = Color(0.40, 0.36, 0.60).lerp(Color(0.80, 0.78, 0.80), day).lerp(Color(0.66, 0.58, 0.70), dusk)
	_env.ambient_light_energy = lerpf(0.42, 0.55, day)
	_sun.light_energy = lerpf(0.35, 1.7, day)
	_sun.light_color = Color(0.55, 0.65, 1.0).lerp(Color(1.0, 0.95, 0.86), day).lerp(Color(1.0, 0.62, 0.38), dusk)
	var k := clampf((hour - 6.0) / 12.0, 0.08, 0.92)
	_sun.rotation_degrees = Vector3(-12.0 - 55.0 * sin(k * PI), lerpf(-60.0, 60.0, k) + 180.0, 0.0)
	for l in _lamp_lights:
		l.light_energy = lerpf(2.4, 0.0, day)

func _make_mat(color: Color, roughness: float = 0.78, metallic: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	m.metallic = metallic
	m.diffuse_mode = BaseMaterial3D.DIFFUSE_TOON
	m.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	return m

func _add_box(parent: Node3D, node_name: String, size: Vector3, pos: Vector3, color: Color, interact_id: String = "", interact_label: String = "", roughness: float = 0.8) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.name = node_name
	body.position = pos
	if interact_id != "":
		body.set_meta("interact_id", interact_id)
		body.set_meta("interact_label", interact_label)

	var mesh_inst := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = size
	mesh_inst.mesh = box
	mesh_inst.material_override = Art.mat(color, 4 if size.y < 0.4 and size.x > 20.0 else 0)
	body.add_child(mesh_inst)

	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	col.shape = shape
	body.add_child(col)

	parent.add_child(body)
	return body

func _add_label(parent: Node3D, text: String, pos: Vector3, rot_y: float = 0.0, color: Color = Color(1, 0.96, 0.88)) -> void:
	if text.ends_with("[E]"):
		return
	var lbl := Label3D.new()
	lbl.text = text
	lbl.position = pos
	lbl.rotation_degrees = Vector3(0, rot_y, 0)
	lbl.font_size = 64
	lbl.pixel_size = 0.0022
	lbl.modulate = color
	lbl.outline_size = 6
	parent.add_child(lbl)

func _add_street_lamp(parent: Node3D, pos: Vector3) -> void:
	_hide_boxes(_add_box(parent, "LampPole", Vector3(0.18, 4.2, 0.18), pos + Vector3(0, 2.1, 0), Color(0.2, 0.22, 0.24)))
	var light := OmniLight3D.new()
	light.position = pos + Vector3(0, 3.5, 0.75)
	light.omni_range = 9.0
	light.light_color = Color(1.0, 0.85, 0.62)
	add_child(light)
	_lamp_lights.append(light)

func _build_ground_and_road() -> void:
	var g := Node3D.new()
	g.name = "Ground"
	add_child(g)
	_add_box(g, "SidewalkNorth", Vector3(110, 0.2, 18), Vector3(0, -0.1, -9), Color(0.50, 0.43, 0.38))
	_add_box(g, "Road", Vector3(110, 0.2, 8), Vector3(0, -0.12, 3), Color(0.24, 0.20, 0.26), "", "", 0.9)
	_add_box(g, "SidewalkSouth", Vector3(110, 0.2, 14), Vector3(0, -0.1, 14), Color(0.42, 0.56, 0.34))
	for x in [-22.0, -8.0, 6.0, 20.0]:
		_add_street_lamp(g, Vector3(x, 0, -1.2))

func _build_shop() -> void:
	var s := Node3D.new()
	s.name = "IchizenShop"
	add_child(s)

	_add_box(s, "Floor", Vector3(10, 0.12, 9), Vector3(0, 0.06, -8.5), Color(0.56, 0.43, 0.30))
	_add_box(s, "Ceiling", Vector3(10.6, 0.35, 9.6), Vector3(0, 3.65, -8.5), Color(0.28, 0.24, 0.20))
	_add_box(s, "WallBackLeft", Vector3(3.8, 3.6, 0.25), Vector3(-3.1, 1.8, -13.0), Color(0.92, 0.89, 0.82))
	_add_box(s, "WallBackRight", Vector3(3.8, 3.6, 0.25), Vector3(3.1, 1.8, -13.0), Color(0.92, 0.89, 0.82))
	_add_box(s, "WallBackTop", Vector3(2.4, 1.1, 0.25), Vector3(0, 3.05, -13.0), Color(0.92, 0.89, 0.82))
	_add_box(s, "WallLeft", Vector3(0.25, 3.6, 9.0), Vector3(-5.0, 1.8, -8.5), Color(0.92, 0.89, 0.82))
	_add_box(s, "WallRight", Vector3(0.25, 3.6, 9.0), Vector3(5.0, 1.8, -8.5), Color(0.92, 0.89, 0.82))
	_add_box(s, "WallFrontLeft", Vector3(3.7, 3.6, 0.25), Vector3(-3.15, 1.8, -4.0), Color(0.42, 0.30, 0.20))
	_add_box(s, "WallFrontRight", Vector3(3.7, 3.6, 0.25), Vector3(3.15, 1.8, -4.0), Color(0.42, 0.30, 0.20))
	_add_box(s, "WallFrontTop", Vector3(2.6, 1.0, 0.25), Vector3(0, 3.1, -4.0), Color(0.42, 0.30, 0.20))

	_add_box(s, "Signboard", Vector3(4.2, 0.8, 0.16), Vector3(0, 3.4, -3.75), Color(0.18, 0.12, 0.08))

	_add_box(s, "Counter", Vector3(6.4, 0.95, 0.85), Vector3(0, 0.475, -7.8), Color(0.62, 0.46, 0.28))
	_add_box(s, "Stove", Vector3(1.5, 0.95, 0.9), Vector3(-2.8, 0.475, -11.8), Color(0.24, 0.26, 0.28), "stove", "コンロ（調理・食事）", 0.35)
	_add_label(s, "コンロ [E]", Vector3(-2.8, 1.55, -11.8))

	_add_box(s, "CuttingBoard", Vector3(0.9, 0.08, 0.55), Vector3(1.6, 0.99, -7.8), Color(0.80, 0.66, 0.44), "prep", "調理台（量る・切る）")
	_add_label(s, "調理台 [E]", Vector3(1.6, 1.5, -7.8))

	_add_box(s, "Fridge", Vector3(1.1, 2.0, 0.85), Vector3(-4.2, 1.0, -11.8), Color(0.82, 0.86, 0.88), "fridge", "冷蔵庫（出し入れ）", 0.35)
	_add_label(s, "冷蔵庫 [E]", Vector3(-4.2, 2.25, -11.8))

	_add_box(s, "OrderBoard", Vector3(0.16, 0.95, 1.5), Vector3(-4.78, 1.75, -9.5), Color(0.32, 0.24, 0.16), "orders", "注文ボード（受付・価格調整）")
	_add_label(s, "注文ボード [E]", Vector3(-1.8, 2.35, -7.2))

	_add_box(s, "PCDesk", Vector3(1.3, 0.85, 0.75), Vector3(2.8, 0.425, -11.8), Color(0.45, 0.35, 0.25), "pc", "PC（食材・種の通販）")
	_add_label(s, "PC 通販 [E]", Vector3(2.8, 1.45, -11.8))

	_add_box(s, "Phone", Vector3(0.45, 0.32, 0.4), Vector3(2.4, 1.11, -7.8), Color(0.16, 0.18, 0.22), "phone", "電話")
	_add_label(s, "電話 [E]", Vector3(2.4, 1.55, -7.8))

	# 裏手の直売台（店の北側）
	_add_box(s, "BackStall", Vector3(2.8, 0.95, 1.0), Vector3(0.0, 0.475, -15.2), Color(0.58, 0.40, 0.24), "stall", "裏手の直売台")
	_add_label(s, "直売台 [E]", Vector3(0.0, 1.6, -15.2))

	_build_kura(s)

	# 畑への車（店の西側）
	_add_box(s, "Car", Vector3(2.0, 1.4, 4.2), Vector3(-9.0, 0.7, 1.0), Color(0.86, 0.88, 0.90), "car", "車（店⇔畑 移動）", 0.35)
	_add_label(s, "車：畑へ [E]", Vector3(-9.0, 1.9, 1.0))

## 裏口を出た左の蔵。常温の食材と種をしまう。当たり判定の箱は隠れないので見た目は別に作る
func _build_kura(s: Node3D) -> void:
	_add_box(s, "Kura", Vector3(3.0, 2.9, 2.8), Vector3(-3.8, 1.45, -17.0), Color(0.93, 0.91, 0.85), "kura", "蔵（出し入れ）")
	_add_label(s, "蔵 [E]", Vector3(-3.8, 2.35, -15.45))

func _decorate_kura() -> void:
	var c := Vector3(-3.8, 0, -17.0)
	var root := Node3D.new()
	root.name = "KuraLook"
	add_child(root)
	_slab(root, c + Vector3(0, 1.45, 0), Vector3(3.0, 2.9, 2.8), Color(0.93, 0.90, 0.82), 0)
	_slab(root, c + Vector3(0, 0.4, 0), Vector3(3.08, 0.8, 2.88), Color(0.22, 0.22, 0.26), 0)
	_slab(root, c + Vector3(0, 3.02, 0), Vector3(3.6, 0.26, 3.4), Color(0.20, 0.21, 0.27), 0)
	_slab(root, c + Vector3(0, 3.28, 0), Vector3(2.6, 0.28, 2.5), Color(0.20, 0.21, 0.27), 0)
	_slab(root, c + Vector3(0, 3.5, 0), Vector3(1.4, 0.18, 1.5), Color(0.14, 0.14, 0.18), 0)
	_slab(root, c + Vector3(0, 0.95, 1.43), Vector3(1.2, 1.9, 0.08), Color(0.30, 0.18, 0.10), 1)
	_slab(root, c + Vector3(0.38, 1.0, 1.5), Vector3(0.08, 0.28, 0.06), Color(0.12, 0.10, 0.10), 0)
	_sign(root, "蔵", c + Vector3(0, 2.4, 1.45), 0.8)

## Blender で作った店を読み込み、動かせる道具を当たり判定つきの物にする
func _build_model() -> void:
	var packed: PackedScene = load("res://assets/shop.glb")
	_model = packed.instantiate()
	add_child(_model)
	Art.apply(_model)
	# 店の箱の見た目は隠し、当たり判定と操作点だけ残す
	for body in $IchizenShop.get_children():
		_hide_boxes(body)
	var props := Node3D.new()
	props.name = "KitchenProps"
	add_child(props)
	hands = KitchenHands.new()
	hands.name = "KitchenHands"
	add_child(hands)
	(_model.find_child("StovePot", true, false) as Node3D).visible = false
	for spec in [["Pot", "鍋", Vector3(0.44, 0.24, 0.4)], ["Pan", "フライパン", Vector3(0.36, 0.1, 0.4)],
			["Plate", "白い皿", Vector3(0.34, 0.05, 0.34)], ["TomatoProp", "トマト", Vector3(0.15, 0.13, 0.15)],
			["OnionProp", "玉ねぎ", Vector3(0.16, 0.15, 0.16)]]:
		_make_grabbable(props, spec[0], spec[1], spec[2])
	(_model.find_child("Customer", true, false) as Node3D).visible = false
	# 提灯と窓の明かり
	for pos in [Vector3(-3.4, 2.35, -7.5), Vector3(3.4, 2.35, -7.5), Vector3(0, 2.5, -10.4)]:
		_add_light(pos, Color(1.0, 0.84, 0.66), 1.0, 6.5, pos.x == 0.0)
	for pos in [Vector3(-1.7, 2.2, -3.0), Vector3(1.7, 2.2, -3.0)]:
		_add_light(pos, Color(1.0, 0.42, 0.22), 1.2, 5.0, false)
	var sign_text := Label3D.new()
	sign_text.text = "一 膳 食 堂"
	sign_text.font_size = 96
	sign_text.pixel_size = 0.0045
	sign_text.modulate = Color(0.14, 0.06, 0.04)
	sign_text.outline_size = 4
	sign_text.outline_modulate = Color(0.14, 0.06, 0.04)
	sign_text.position = Vector3(0, 4.28, -3.77)
	add_child(sign_text)
	_decorate_block(Vector3(-22.0, 0, -8.5), Vector3(8.5, 3.6, 7.0), 1.0, Color(0.16, 0.46, 0.34), "コンビニ")
	_decorate_block(Vector3(11.5, 0, -8.5), Vector3(9.5, 4.2, 8.0), 1.0, Color(0.66, 0.12, 0.10), "洋食 みなと")
	_decorate_block(Vector3(-20.0, 0, 15.0), Vector3(16.0, 4.8, 10.0), -1.0, Color(0.14, 0.26, 0.52), "スーパー まるよし")
	_build_stalls()
	_decorate_kura()
	_plate_root = Node3D.new()
	add_child(_plate_root)
	_prep_root = Node3D.new()
	add_child(_prep_root)

func _hide_boxes(body: Node) -> void:
	if body == null:
		return
	for c in body.get_children():
		if c is MeshInstance3D:
			c.visible = false
	if body is MeshInstance3D:
		body.visible = false

func _add_light(pos: Vector3, color: Color, energy: float, reach: float, shadow: bool) -> OmniLight3D:
	var l := OmniLight3D.new()
	l.position = pos
	l.light_color = color
	l.light_energy = energy
	l.omni_range = reach
	l.omni_attenuation = 1.3
	l.shadow_enabled = shadow
	add_child(l)
	return l

func _make_grabbable(parent: Node3D, node_name: String, label: String, size: Vector3) -> void:
	var mesh := _model.find_child(node_name, true, false) as Node3D
	var rb := RigidBody3D.new()
	rb.name = node_name
	rb.position = mesh.global_position
	rb.mass = 0.6
	rb.set_meta("grabbable", true)
	rb.set_meta("grab_label", label)
	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	col.shape = shape
	rb.add_child(col)
	parent.add_child(rb)
	mesh.get_parent().remove_child(mesh)
	mesh.owner = null
	rb.add_child(mesh)
	mesh.position = Vector3.ZERO
	hands.register(rb)

## 周りの店に、瓦屋根・光る窓・暖簾・看板を付ける。face は正面の向き（+1 で +z）
func _decorate_block(center: Vector3, size: Vector3, face: float, cloth: Color, title: String) -> void:
	var root := Node3D.new()
	add_child(root)
	var fz := center.z + face * (size.z * 0.5 + 0.04)
	var wood := Color(0.24, 0.12, 0.07)
	_slab(root, Vector3(center.x, size.y + 0.18, center.z), Vector3(size.x + 0.7, 0.36, size.z + 0.7), Color(0.14, 0.18, 0.25), 4)
	_slab(root, Vector3(center.x, 2.55, fz + face * 0.35), Vector3(size.x + 0.2, 0.14, 0.9), Color(0.14, 0.18, 0.25), 4)
	var n := int(size.x / 1.6)
	for i in n:
		var x := center.x - (n - 1) * 0.8 + i * 1.6
		_slab(root, Vector3(x, 1.15, fz), Vector3(1.3, 1.7, 0.05), Color(1.0, 0.74, 0.36), 0, 0.7)
		for d in [-0.65, 0.0, 0.65]:
			_slab(root, Vector3(x + d, 1.15, fz + face * 0.03), Vector3(0.07, 1.8, 0.05), wood, 1)
		_slab(root, Vector3(x, 2.15, fz + face * 0.12), Vector3(1.36, 0.46, 0.03), cloth, 5)
	_slab(root, Vector3(center.x, size.y - 0.55, fz + face * 0.05), Vector3(minf(size.x - 1.0, 4.6), 0.72, 0.1), Color(0.76, 0.52, 0.28), 1)
	var t := Label3D.new()
	t.text = title
	t.font_size = 96
	t.pixel_size = 0.0045
	t.modulate = Color(0.14, 0.06, 0.04)
	t.position = Vector3(center.x, size.y - 0.55, fz + face * 0.13)
	t.rotation.y = 0.0 if face > 0 else PI
	root.add_child(t)

func _slab(parent: Node3D, pos: Vector3, size: Vector3, color: Color, pattern: int, glow: float = 0.0) -> void:
	var b := BoxMesh.new()
	b.size = size
	var mi := MeshInstance3D.new()
	mi.mesh = b
	mi.position = pos
	mi.material_override = Art.mat(color, pattern, glow)
	parent.add_child(mi)

# ----- 町の店（ガソリンスタンド・魚市場・直売所） -----

func _ball(parent: Node3D, pos: Vector3, size: Vector3, color: Color) -> void:
	var s := SphereMesh.new()
	s.radius = 0.5
	s.height = 1.0
	s.radial_segments = 10
	s.rings = 5
	var mi := _part(parent, s, pos, color)
	mi.scale = size

func _sign(parent: Node3D, text: String, pos: Vector3, width: float) -> void:
	_slab(parent, pos, Vector3(width, 0.62, 0.1), Color(0.76, 0.52, 0.28), 1)
	var t := Label3D.new()
	t.text = text
	t.font_size = 80
	t.pixel_size = 0.0045
	t.modulate = Color(0.14, 0.06, 0.04)
	t.position = pos + Vector3(0, 0, 0.07)
	parent.add_child(t)

## 縞の日よけ
func _awning(parent: Node3D, center: Vector3, width: float, depth: float, a: Color, b: Color) -> void:
	var n := int(width / 0.5)
	var w := width / n
	for i in n:
		var x := center.x - width * 0.5 + w * (i + 0.5)
		var color := a if i % 2 == 0 else b
		_slab(parent, Vector3(x, center.y, center.z), Vector3(w, 0.08, depth), color, 5)
		_slab(parent, Vector3(x, center.y - 0.14, center.z + depth * 0.5), Vector3(w * 0.92, 0.24, 0.04), color, 5)

func _build_stalls() -> void:
	var root := Node3D.new()
	root.name = "Stalls"
	add_child(root)
	var wood := Color(0.42, 0.26, 0.14)
	var dark := Color(0.24, 0.12, 0.07)
	var white := Color(0.94, 0.91, 0.84)

	# ガソリンスタンド：給油機の上の大屋根と看板
	var red := Color(0.80, 0.22, 0.16)
	_slab(root, Vector3(-13.5, 0.03, -3.6), Vector3(6.4, 0.06, 4.6), Color(0.62, 0.60, 0.62), 0)
	for x in [-16.2, -10.8]:
		_slab(root, Vector3(x, 1.75, -4.8), Vector3(0.22, 3.5, 0.22), white, 0)
	_slab(root, Vector3(-13.5, 3.65, -3.7), Vector3(6.4, 0.32, 3.8), white, 0)
	_slab(root, Vector3(-13.5, 3.65, -1.78), Vector3(6.44, 0.34, 0.06), red, 0)
	_sign(root, "ガソリン　170円", Vector3(-13.5, 4.15, -1.8), 3.6)
	_slab(root, Vector3(-13.5, 0.9, -2.8), Vector3(0.8, 1.8, 0.6), red, 0)
	_slab(root, Vector3(-13.5, 1.35, -2.47), Vector3(0.52, 0.42, 0.05), Color(0.7, 0.92, 1.0), 0, 0.8)
	_slab(root, Vector3(-13.0, 0.95, -2.8), Vector3(0.1, 0.8, 0.1), dark, 0)

	# 魚市場：柱で支えた屋根、氷の上の魚
	for x in [-5.7, 5.7]:
		for z in [-26.9, -21.2]:
			_slab(root, Vector3(x, 1.8, z), Vector3(0.24, 3.6, 0.24), dark, 1)
	var roof := Color(0.16, 0.22, 0.34)
	for side in [-1.0, 1.0]:
		var half := Node3D.new()
		half.position = Vector3(0, 3.95, -24.0 + side * 1.65)
		half.rotation.x = side * 0.22
		root.add_child(half)
		_slab(half, Vector3.ZERO, Vector3(12.6, 0.18, 3.5), roof, 4)
	_slab(root, Vector3(0, 4.35, -24.0), Vector3(12.8, 0.22, 0.3), dark, 1)
	_sign(root, "魚 市 場", Vector3(0, 3.25, -20.9), 3.2)
	for i in 10:
		_slab(root, Vector3(-4.95 + i * 1.1, 2.75, -21.0), Vector3(1.0, 0.5, 0.04), Color(0.14, 0.26, 0.52) if i % 2 == 0 else white, 5)
	_slab(root, Vector3(0, 0.55, -23.5), Vector3(6.5, 0.9, 1.5), wood, 1)
	_slab(root, Vector3(0, 1.05, -23.5), Vector3(6.3, 0.12, 1.4), Color(0.84, 0.94, 0.98), 0, 0.15)
	var fish := [Color(0.48, 0.58, 0.72), Color(0.92, 0.50, 0.38), Color(0.82, 0.24, 0.18), Color(0.70, 0.74, 0.78)]
	for i in 12:
		for j in 2:
			var at := Vector3(-2.75 + i * 0.5, 1.17, -23.8 + j * 0.6)
			var c: Color = fish[(i / 3 + j) % fish.size()]
			_ball(root, at, Vector3(0.18, 0.12, 0.46), c)
			_slab(root, at + Vector3(0, 0, -0.27), Vector3(0.16, 0.03, 0.1), c.darkened(0.2), 0)
			_ball(root, at + Vector3(0.05, 0.05, 0.14), Vector3(0.045, 0.045, 0.045), dark)
	for x in [-4.3, 4.3]:
		_ball(root, Vector3(x, 2.6, -21.1), Vector3(0.45, 0.58, 0.45), Color(0.90, 0.28, 0.16))

	# 農産物直売所：小屋と野菜の木箱
	for x in [21.25, 25.15]:
		for z in [-15.5, -12.9]:
			_slab(root, Vector3(x, 1.4, z), Vector3(0.18, 2.8, 0.18), dark, 1)
	_slab(root, Vector3(23.2, 1.4, -15.55), Vector3(4.1, 2.8, 0.12), wood, 1)
	_slab(root, Vector3(23.2, 2.95, -14.3), Vector3(4.6, 0.22, 3.1), roof, 4)
	_awning(root, Vector3(23.2, 2.55, -12.45), 4.5, 1.0, Color(0.20, 0.50, 0.28), white)
	_sign(root, "農産物直売所", Vector3(23.2, 3.4, -12.8), 3.4)
	_slab(root, Vector3(23.2, 0.42, -13.3), Vector3(4.0, 0.84, 1.0), wood, 1)
	var veg := [Color(0.84, 0.18, 0.12), Color(0.36, 0.62, 0.22), Color(0.94, 0.54, 0.12), Color(0.46, 0.22, 0.50)]
	for i in 4:
		var x := 21.75 + i * 0.97
		_slab(root, Vector3(x, 0.95, -13.2), Vector3(0.82, 0.22, 0.72), Color(0.66, 0.46, 0.26), 1)
		for k in 9:
			_ball(root, Vector3(x - 0.24 + (k % 3) * 0.24, 1.12, -13.42 + (k / 3) * 0.22), Vector3.ONE * 0.24, veg[i])

# ----- 料理の見た目（湯気・炎・煙・材料・皿） -----

func _puff(color: Color, amount: int, size: float) -> CPUParticles3D:
	var p := CPUParticles3D.new()
	var s := SphereMesh.new()
	s.radius = size
	s.height = size * 2.0
	s.radial_segments = 8
	s.rings = 4
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	s.material = m
	p.mesh = s
	p.amount = amount
	p.lifetime = 2.2
	p.direction = Vector3.UP
	p.spread = 12.0
	p.gravity = Vector3(0, 0.08, 0)
	p.initial_velocity_min = 0.18
	p.initial_velocity_max = 0.34
	var curve := Curve.new()
	curve.add_point(Vector2(0, 0.35))
	curve.add_point(Vector2(0.5, 1.0))
	curve.add_point(Vector2(1, 0.0))
	p.scale_amount_curve = curve
	p.position = Vector3(-3.17, 1.34, -11.8)
	p.emitting = false
	add_child(p)
	return p

func _build_cooking_effects() -> void:
	_steam = _puff(Color(1, 1, 1, 0.28), 26, 0.075)
	_smoke = _puff(Color(0.12, 0.1, 0.1, 0.6), 30, 0.11)
	_fire = Node3D.new()
	_fire.position = Vector3(-3.17, 1.0, -11.8)
	add_child(_fire)
	for i in 9:
		var cone := CylinderMesh.new()
		cone.top_radius = 0.0
		cone.bottom_radius = 0.035
		cone.height = 0.14
		var mi := MeshInstance3D.new()
		mi.mesh = cone
		mi.material_override = Art.mat(Color(1.0, 0.52, 0.12) if i % 2 == 0 else Color(1.0, 0.8, 0.25), 0, 2.2)
		var a := TAU * i / 9.0
		mi.position = Vector3(cos(a) * 0.26, 0.04, sin(a) * 0.26)
		_fire.add_child(mi)
	_fire_light = _add_light(Vector3(-3.17, 1.2, -11.35), Color(1.0, 0.5, 0.2), 0.0, 3.5, false)
	_fire.visible = false

func _update_cooking_effects() -> void:
	var on := GameState.is_pan_on_stove()
	_fire.visible = on
	# 湯気と煙は、火から下ろしても鍋について行く
	var has := not GameState.pan.is_empty()
	_steam.emitting = has and float(GameState.pan["sim"]["core"]) > 55.0
	_smoke.emitting = has and float(GameState.pan["sim"]["char"]) > 0.35
	if has:
		var vessel: Node3D = hands.bodies[str(GameState.pan.get("vessel", "Pot"))]
		_steam.position = vessel.global_position + Vector3(0, 0.2, 0)
		_smoke.position = _steam.position
	if not on:
		_fire_light.light_energy = 0.0
		return
	var h: float = float(GameState.pan["heat"])
	for i in _fire.get_child_count():
		var flame := _fire.get_child(i) as Node3D
		flame.scale = Vector3.ONE * (0.4 + h * 1.1) * (1.0 + 0.25 * sin(_time * 17.0 + i * 2.1))
	_fire_light.light_energy = h * 2.0 * (1.0 + 0.15 * sin(_time * 23.0))

func _food_color(text: String) -> Color:
	return Color.from_hsv(fposmod(float(text.hash() % 1000) / 1000.0 * 0.22 - 0.02, 1.0), 0.72, 0.72)

func _blob(parent: Node3D, pos: Vector3, radius: float, height: float, color: Color) -> void:
	var s := SphereMesh.new()
	s.radius = radius
	s.height = height
	s.radial_segments = 10
	s.rings = 5
	var mi := MeshInstance3D.new()
	mi.mesh = s
	mi.position = pos
	mi.material_override = Art.mat(color)
	parent.add_child(mi)

## 量った材料は調理台の上の小鉢に、盛った料理はカウンターの皿に出す
func _update_food() -> void:
	if _plate_root == null:
		return
	var sig := str(GameState.plates.map(func(p): return p["id"])) + str(GameState.prep.get("amounts", {}))
	if sig == _plate_sig:
		return
	_plate_sig = sig
	for c in _plate_root.get_children() + _prep_root.get_children():
		c.queue_free()
	var i := 0
	for pl in GameState.plates.slice(0, 5):
		var at := Vector3(-2.2 + i * 0.44, 0.97, -7.62)
		_blob(_plate_root, at, 0.18, 0.04, Color(0.93, 0.92, 0.88))
		var dark := clampf(float(pl.get("char", 0.0)), 0.0, 0.8)
		for k in 7:
			var a := TAU * k / 7.0
			var r := 0.0 if k == 0 else 0.07
			_blob(_plate_root, at + Vector3(cos(a) * r, 0.04 + (0.03 if k == 0 else 0.0), sin(a) * r), 0.055, 0.08,
				_food_color(str(pl["dish"]) + str(k % 3)).darkened(dark))
		i += 1
	var j := 0
	var amounts: Dictionary = GameState.prep.get("amounts", {})
	for ing in amounts.keys():
		var g := int(amounts[ing])
		if g <= 0:
			continue
		var at := Vector3(0.55 + (j % 3) * 0.24, 0.97, -8.05 + floorf(j / 3.0) * 0.2)
		_blob(_prep_root, at, 0.1, 0.05, Color(0.25, 0.4, 0.62))
		var n := clampi(1 + g / 30, 1, 7)
		for k in n:
			_blob(_prep_root, at + Vector3(cos(k * 2.4) * 0.045, 0.035 + k * 0.008, sin(k * 2.4) * 0.045), 0.035, 0.055, _food_color(str(ing)))
		j += 1

# ----- 配達の人 -----

var _courier: StaticBody3D = null

## 荷物を届けに来た人は、受け取るまで入口に立つ
func _update_courier() -> void:
	var waiting := GameState.is_courier_waiting()
	if waiting == (_courier != null):
		return
	if not waiting:
		_courier.queue_free()
		_courier = null
		return
	_courier = StaticBody3D.new()
	_courier.name = "Courier"
	_courier.position = Vector3(0.7, 0, -3.5)
	_courier.set_meta("interact_id", "courier")
	_courier.set_meta("interact_label", "配達の荷物を受け取る")
	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(0.6, 1.7, 0.5)
	col.shape = shape
	col.position.y = 0.85
	_courier.add_child(col)
	var green := Color(0.16, 0.42, 0.30)
	_slab(_courier, Vector3(0, 0.38, 0), Vector3(0.34, 0.76, 0.24), Color(0.18, 0.18, 0.22), 0)
	_slab(_courier, Vector3(0, 1.06, 0), Vector3(0.48, 0.62, 0.3), green, 0)
	_ball(_courier, Vector3(0, 1.54, 0), Vector3(0.32, 0.34, 0.32), Color(0.90, 0.70, 0.55))
	_slab(_courier, Vector3(0, 1.72, -0.03), Vector3(0.34, 0.1, 0.36), green, 0)
	_slab(_courier, Vector3(0, 1.0, -0.28), Vector3(0.46, 0.34, 0.3), Color(0.72, 0.54, 0.32), 1)
	add_child(_courier)
	Sfx.play("bell")

# ----- 客 -----

func _spawn_guest(seat: Vector3, seconds: float) -> Node3D:
	var src := _model.find_child("Customer", true, false) as Node3D
	var g := src.duplicate() as Node3D
	g.visible = true
	add_child(g)
	g.position = seat
	var shirt := Color.from_hsv(randf(), 0.5, randf_range(0.35, 0.75))
	var hair := [Color(0.08, 0.05, 0.04), Color(0.35, 0.18, 0.08), Color(0.72, 0.72, 0.74)].pick_random() as Color
	_tint(g, {"shirt": shirt, "hair": hair})
	_guests.append({"node": g, "left": seconds})
	return g

func _tint(node: Node, colors: Dictionary) -> void:
	if node is MeshInstance3D:
		var mesh: Mesh = (node as MeshInstance3D).mesh
		for i in mesh.get_surface_count():
			var n := mesh.surface_get_material(i).resource_name
			if colors.has(n):
				(node as MeshInstance3D).set_surface_override_material(i, Art.mat(colors[n]))
	for c in node.get_children():
		_tint(c, colors)

func _free_seat() -> Vector3:
	for x in [-0.8, 0.8, -2.3, 2.3]:
		var taken := false
		for g in _guests:
			if absf((g["node"] as Node3D).position.x - x) < 0.1:
				taken = true
		if not taken:
			return Vector3(x, 0.71, -6.75)
	return Vector3(-0.8, 0.71, -6.75)

func _on_served(order: Dictionary) -> void:
	var seat := _free_seat()
	var node := _spawn_guest(seat, 30.0)
	var q := int(order.get("final_q", 70))
	var words := "おいしい！" if q >= 80 else ("ごちそうさま" if q >= 50 else "うーん…")
	if str(order.get("verdict", "")) == "underFed":
		words = "ちょっと足りないな"
	elif order.get("complaint", false):
		words = "ねえ、ひとこと言っていい？"
	var bubble := Label3D.new()
	bubble.text = words
	bubble.font_size = 72
	bubble.pixel_size = 0.0028
	bubble.outline_size = 22
	bubble.modulate = Color(0.16, 0.08, 0.05)
	bubble.outline_modulate = Color(0.98, 0.94, 0.82)
	bubble.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	bubble.position = Vector3(0, 1.22, 0)
	node.add_child(bubble)
	Sfx.play("coin" if q >= 50 else "sad")

func _on_order_received(channel: String) -> void:
	Sfx.play("phone" if channel == "phone" else "bell")
	if channel == "walkin" and _guests.size() < 4:
		_spawn_guest(_free_seat(), 12.0)

func _build_districts() -> void:
	var d := Node3D.new()
	d.name = "Districts"
	add_child(d)

	# ガソリンスタンド（西側）
	var pump := _add_box(d, "GasPump", Vector3(1.1, 1.8, 0.8), Vector3(-13.5, 0.9, -2.8), Color(0.82, 0.24, 0.20), "gas", "ガソリンスタンド（給油）", 0.4)
	_hide_boxes(pump)
	_add_label(d, "給油 [E]", Vector3(-13.5, 2.3, -2.8))

	# コンビニ（西側）
	_add_box(d, "ConvenienceStore", Vector3(8.5, 3.6, 7.0), Vector3(-22.0, 1.8, -8.5), Color(0.92, 0.94, 0.95), "convenience", "コンビニ（食材・弁当）")
	_add_box(d, "ConvBand", Vector3(8.7, 0.65, 0.2), Vector3(-22.0, 3.15, -4.95), Color(0.18, 0.62, 0.36))
	_add_label(d, "コンビニ [E]", Vector3(-22.0, 2.0, -4.7))

	# スーパー（南側・車道の向こう）
	_add_box(d, "Supermarket", Vector3(16.0, 4.8, 10.0), Vector3(-20.0, 2.4, 15.0), Color(0.86, 0.88, 0.90), "supermarket", "スーパー（食材・惣菜）")
	_add_box(d, "SuperBand", Vector3(16.2, 0.9, 0.25), Vector3(-20.0, 4.2, 9.9), Color(0.18, 0.36, 0.68))
	_add_label(d, "スーパー [E]", Vector3(-20.0, 2.6, 9.7), 180.0)

	# 競合レストラン（東側）
	_add_box(d, "RivalRestaurant", Vector3(9.5, 4.2, 8.0), Vector3(11.5, 2.1, -8.5), Color(0.76, 0.34, 0.24), "rival", "競合レストラン（評判確認）")
	_add_box(d, "RivalAwning", Vector3(9.7, 0.55, 1.2), Vector3(11.5, 3.0, -4.2), Color(0.18, 0.14, 0.12))
	_add_label(d, "競合店 [E]", Vector3(11.5, 2.4, -4.1))

	# 農産物直売所（畑の入口）
	_add_box(d, "FarmStand", Vector3(4.2, 2.8, 2.8), Vector3(23.2, 1.4, -14.2), Color(0.66, 0.48, 0.30), "farm_stand", "農産物直売所（野菜・出荷）")
	_add_label(d, "農産物直売所 [E]", Vector3(23.2, 3.3, -12.6))

	_hide_boxes(d.get_node("FarmStand"))

	# 海辺の魚市場（北奥）
	_add_box(d, "SeaWater", Vector3(110.0, 0.2, 24.0), Vector3(0.0, -0.35, -34.0), Color(0.12, 0.42, 0.68), "", "", 0.15)
	_add_box(d, "FishPier", Vector3(14.0, 0.35, 8.0), Vector3(0.0, 0.05, -24.5), Color(0.50, 0.44, 0.36))
	_add_box(d, "FishMarketRoof", Vector3(12.0, 0.4, 6.5), Vector3(0.0, 3.6, -24.0), Color(0.28, 0.42, 0.56))
	_add_box(d, "FishStall", Vector3(6.5, 1.1, 1.6), Vector3(0.0, 0.55, -23.5), Color(0.78, 0.86, 0.90), "fish_market", "海辺の魚市場（仕入れ）", 0.35)
	_hide_boxes(d.get_node("FishStall"))
	_hide_boxes(d.get_node("FishMarketRoof"))
	_add_label(d, "魚市場 [E]", Vector3(0.0, 2.1, -22.2))

func _build_farm_area() -> void:
	_farm = FarmScene.new()
	add_child(_farm)
	var truck := (_model.find_child("Truck", true, false) as Node3D).duplicate() as Node3D
	_farm.add_child(truck)
	truck.position = Vector3(2.9, 0.0, 10.5)
	_farm._solid(Vector3(1.9, 1.6, 3.9), Vector3(2.9, 0.8, 10.5), "car", "軽トラで店へ帰る")

func _update_farm_visuals() -> void:
	_farm.refresh(GameState.plots)

## 車で移動したら、プレイヤーを行き先へ運ぶ
func _follow_location() -> void:
	if _location == GameState.location:
		return
	var first := _location == ""
	_location = GameState.location
	var player := get_node_or_null("../Player") as Node3D
	if player == null:
		return
	if _location == "farm":
		player.global_position = FarmScene.ARRIVAL
		player.rotation.y = 0.0
	elif not first:
		player.global_position = Vector3(-7.4, 0.15, 1.0)
		player.rotation.y = -PI * 0.5
	if not first:
		Sfx.play("engine")

## 町の外へ落ちないようにする見えない壁
func _build_town_bounds() -> void:
	for spec in [[Vector3(0, 1.5, -46), Vector3(112, 3, 0.4)], [Vector3(0, 1.5, 21), Vector3(112, 3, 0.4)],
			[Vector3(-55, 1.5, -12), Vector3(0.4, 3, 68)], [Vector3(55, 1.5, -12), Vector3(0.4, 3, 68)]]:
		var body := StaticBody3D.new()
		body.position = spec[0]
		var col := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = spec[1]
		col.shape = shape
		body.add_child(col)
		add_child(body)

func _part(parent: Node3D, mesh: Mesh, pos: Vector3, color: Color) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.material_override = Art.mat(color)
	parent.add_child(mi)
	return mi

func _build_walkers() -> void:
	var w_root := Node3D.new()
	w_root.name = "Walkers"
	add_child(w_root)
	var colors := [Color(0.22, 0.34, 0.62), Color(0.70, 0.26, 0.22), Color(0.24, 0.46, 0.34), Color(0.50, 0.36, 0.62), Color(0.80, 0.60, 0.20), Color(0.28, 0.26, 0.32)]
	for i in range(10):
		var person := Node3D.new()
		var torso := CylinderMesh.new()
		torso.top_radius = 0.17
		torso.bottom_radius = 0.28
		torso.height = 0.72
		_part(person, torso, Vector3(0, 1.08, 0), colors[i % colors.size()])
		var head := SphereMesh.new()
		head.radius = 0.16
		head.height = 0.33
		_part(person, head, Vector3(0, 1.62, 0), Color(0.93, 0.70, 0.54))
		var hair := SphereMesh.new()
		hair.radius = 0.175
		hair.height = 0.26
		_part(person, hair, Vector3(0, 1.70, -0.02), Color(0.09, 0.06, 0.05) if i % 3 else Color(0.4, 0.24, 0.12))
		var legs: Array[Node3D] = []
		for sx in [-0.1, 0.1]:
			var hip := Node3D.new()
			hip.position = Vector3(sx, 0.74, 0)
			person.add_child(hip)
			var leg := CapsuleMesh.new()
			leg.radius = 0.075
			leg.height = 0.76
			_part(hip, leg, Vector3(0, -0.36, 0), Color(0.16, 0.14, 0.2))
			legs.append(hip)
		var z := -1.9 if i % 2 == 0 else 7.9
		var dir := 1.0 if i % 3 != 0 else -1.0
		person.position = Vector3(lerpf(-28.0, 26.0, float(i) / 9.0), 0.0, z)
		w_root.add_child(person)
		_walkers.append({"node": person, "dir": dir, "speed": 0.9 + float(i % 4) * 0.22, "legs": legs})

func _update_walkers(delta: float) -> void:
	for w in _walkers:
		var node: Node3D = w["node"]
		var x := node.position.x + float(w["dir"]) * float(w["speed"]) * delta
		if x > 30.0:
			x = 30.0
			w["dir"] = -1.0
		elif x < -32.0:
			x = -32.0
			w["dir"] = 1.0
		node.position.x = x
		node.rotation.y = PI * 0.5 * float(w["dir"])
		var swing := sin(_time * 5.0 * float(w["speed"])) * 0.5
		(w["legs"][0] as Node3D).rotation.x = swing
		(w["legs"][1] as Node3D).rotation.x = -swing
