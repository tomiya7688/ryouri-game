extends Node3D
## 一膳食堂・商店街・畑のベース 3D ワールド。
## res://models/*.glb を配置すれば自動で読み込み、無い場合はクリーンなブロックアウトを表示する。

var _sun: DirectionalLight3D
var _street_lamp_light: OmniLight3D

func _ready() -> void:
	_setup_lighting()
	_build_ground_and_road()
	_build_shop()
	_build_farm_area()
	_try_load_optional_glb("res://models/street_buildings.glb", Vector3(0, 0, 0))
	_try_load_optional_glb("res://models/cars.glb", Vector3(0, 0, 0))
	GameState.state_changed.connect(_update_time_lighting)
	_update_time_lighting()

func _setup_lighting() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	sky.sky_material = ProceduralSkyMaterial.new()
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.65
	env.tonemap_mode = Environment.TONE_MAPPER_ACES

	var world_env := WorldEnvironment.new()
	world_env.environment = env
	add_child(world_env)

	_sun = DirectionalLight3D.new()
	_sun.shadow_enabled = true
	_sun.light_energy = 1.4
	_sun.rotation_degrees = Vector3(-48, -32, 0)
	add_child(_sun)

func _update_time_lighting() -> void:
	if _sun == null:
		return
	var m := GameState.minute_of()
	var hour := float(m) / 60.0
	var is_night := hour < 6.0 or hour >= 18.5
	var angle := clamp((hour - 6.0) / 12.0, 0.0, 1.0)
	if is_night:
		_sun.light_energy = 0.14
		_sun.light_color = Color(0.55, 0.65, 0.95)
	else:
		var k := sin(angle * PI)
		_sun.light_energy = lerpf(0.5, 1.6, k)
		_sun.light_color = Color(1.0, lerpf(0.78, 0.98, k), lerpf(0.62, 0.94, k))
		_sun.rotation_degrees = Vector3(lerpf(-15.0, -70.0, k), -32.0, 0.0)
	if _street_lamp_light:
		_street_lamp_light.light_energy = 3.2 if is_night else 0.0

func _make_mat(color: Color, roughness: float = 0.78, metallic: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	m.metallic = metallic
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
	mesh_inst.material_override = _make_mat(color, roughness)
	body.add_child(mesh_inst)

	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	col.shape = shape
	body.add_child(col)

	parent.add_child(body)
	return body

func _add_label(parent: Node3D, text: String, pos: Vector3, rot_y: float = 0.0, color: Color = Color(1, 0.96, 0.88)) -> void:
	var lbl := Label3D.new()
	lbl.text = text
	lbl.position = pos
	lbl.rotation_degrees = Vector3(0, rot_y, 0)
	lbl.font_size = 42
	lbl.pixel_size = 0.008
	lbl.modulate = color
	lbl.outline_size = 6
	parent.add_child(lbl)

func _build_ground_and_road() -> void:
	var g := Node3D.new()
	g.name = "Ground"
	add_child(g)
	# 歩道・地面（北側）
	_add_box(g, "SidewalkNorth", Vector3(80, 0.2, 16), Vector3(0, -0.1, -9), Color(0.68, 0.66, 0.62))
	# 車道（アスファルト）
	_add_box(g, "Road", Vector3(80, 0.2, 8), Vector3(0, -0.12, 3), Color(0.22, 0.23, 0.25), "", "", 0.9)
	# 歩道（南側）
	_add_box(g, "SidewalkSouth", Vector3(80, 0.2, 12), Vector3(0, -0.1, 13), Color(0.42, 0.56, 0.34))
	# 街灯
	_add_box(g, "LampPole", Vector3(0.18, 4.2, 0.18), Vector3(5.5, 2.1, -1.2), Color(0.2, 0.22, 0.24), "", "", 0.5)
	_street_lamp_light = OmniLight3D.new()
	_street_lamp_light.position = Vector3(5.5, 4.1, -0.8)
	_street_lamp_light.omni_range = 14.0
	_street_lamp_light.light_color = Color(1.0, 0.85, 0.62)
	add_child(_street_lamp_light)

func _build_shop() -> void:
	var s := Node3D.new()
	s.name = "IchizenShop"
	add_child(s)

	# 床・天井・外壁（間口 10m × 奥行 9m）
	_add_box(s, "Floor", Vector3(10, 0.12, 9), Vector3(0, 0.06, -8.5), Color(0.56, 0.43, 0.30))
	_add_box(s, "Ceiling", Vector3(10.6, 0.35, 9.6), Vector3(0, 3.65, -8.5), Color(0.28, 0.24, 0.20))
	_add_box(s, "WallBack", Vector3(10, 3.6, 0.25), Vector3(0, 1.8, -13.0), Color(0.92, 0.89, 0.82))
	_add_box(s, "WallLeft", Vector3(0.25, 3.6, 9.0), Vector3(-5.0, 1.8, -8.5), Color(0.92, 0.89, 0.82))
	_add_box(s, "WallRight", Vector3(0.25, 3.6, 9.0), Vector3(5.0, 1.8, -8.5), Color(0.92, 0.89, 0.82))
	# 正面の壁（中央 2.6m を入口として開ける）
	_add_box(s, "WallFrontLeft", Vector3(3.7, 3.6, 0.25), Vector3(-3.15, 1.8, -4.0), Color(0.42, 0.30, 0.20))
	_add_box(s, "WallFrontRight", Vector3(3.7, 3.6, 0.25), Vector3(3.15, 1.8, -4.0), Color(0.42, 0.30, 0.20))
	_add_box(s, "WallFrontTop", Vector3(2.6, 1.0, 0.25), Vector3(0, 3.1, -4.0), Color(0.42, 0.30, 0.20))

	# 看板・暖簾
	_add_box(s, "Signboard", Vector3(4.2, 0.8, 0.16), Vector3(0, 3.4, -3.75), Color(0.18, 0.12, 0.08))
	_add_label(s, "一膳食堂", Vector3(0, 3.4, -3.62), 0.0, Color(1.0, 0.92, 0.72))

	# 店内カウンター & インタラクト対象
	_add_box(s, "Counter", Vector3(6.4, 0.95, 0.85), Vector3(0, 0.475, -7.8), Color(0.62, 0.46, 0.28))
	_add_box(s, "Stove", Vector3(1.5, 0.95, 0.9), Vector3(-2.8, 0.475, -11.8), Color(0.24, 0.26, 0.28), "stove", "コンロ（調理）", 0.35)
	_add_label(s, "コンロ [E]", Vector3(-2.8, 1.55, -11.8))

	_add_box(s, "Fridge", Vector3(1.1, 2.0, 0.85), Vector3(-4.2, 1.0, -11.8), Color(0.82, 0.86, 0.88), "", "", 0.35)

	_add_box(s, "OrderBoard", Vector3(1.4, 0.9, 0.12), Vector3(0.0, 1.65, -12.8), Color(0.32, 0.24, 0.16), "orders", "注文ボード（受付）")
	_add_label(s, "注文ボード [E]", Vector3(0.0, 2.35, -12.6))

	_add_box(s, "PCDesk", Vector3(1.3, 0.85, 0.75), Vector3(2.8, 0.425, -11.8), Color(0.45, 0.35, 0.25), "pc", "PC（通販注文）")
	_add_label(s, "PC 通販 [E]", Vector3(2.8, 1.45, -11.8))

	_add_box(s, "Phone", Vector3(0.45, 0.32, 0.4), Vector3(2.4, 1.11, -7.8), Color(0.16, 0.18, 0.22), "phone", "電話")
	_add_label(s, "電話 [E]", Vector3(2.4, 1.55, -7.8))

	# 畑への車（店の西側）
	_add_box(s, "Car", Vector3(2.0, 1.4, 4.2), Vector3(-8.5, 0.7, 1.0), Color(0.86, 0.88, 0.90), "car", "車（畑へ移動）", 0.35)
	_add_label(s, "車：畑へ [E]", Vector3(-8.5, 1.9, 1.0))

func _build_farm_area() -> void:
	var f := Node3D.new()
	f.name = "FarmArea"
	f.position = Vector3(22, 0, -9)
	add_child(f)
	for i in range(FarmSim.PLOT_COUNT):
		var col := i % 4
		var row := int(i / 4)
		var p := Vector3(col * 2.2, 0.12, row * 2.2)
		_add_box(f, "Plot_%d" % i, Vector3(1.8, 0.24, 1.8), p, Color(0.36, 0.24, 0.15), "farm", "畑（区画管理）")
	_add_label(f, "畑 [E]", Vector3(3.3, 1.4, -1.2))

func _try_load_optional_glb(res_path: String, pos: Vector3) -> void:
	if not ResourceLoader.exists(res_path):
		return
	var packed := load(res_path)
	if packed is PackedScene:
		var inst: Node3D = packed.instantiate()
		inst.position = pos
		add_child(inst)
