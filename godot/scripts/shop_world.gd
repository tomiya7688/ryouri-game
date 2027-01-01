extends Node3D
## 一膳食堂・商店街・コンビニ・スーパー・ガソリンスタンド・畑・通行人の 3D ワールド。
## res://models/*.glb を配置すれば自動で読み込み、無い場合はブロックアウトで動作する。

var _sun: DirectionalLight3D
var _lamp_lights: Array[OmniLight3D] = []
var _walkers: Array[Dictionary] = []
var _plot_visuals: Array[Dictionary] = []

func _ready() -> void:
	_setup_lighting()
	_build_ground_and_road()
	_build_shop()
	_build_kitchen_props()
	_build_districts()
	_build_farm_area()
	_build_walkers()
	_try_load_optional_glb("res://models/street_buildings.glb", Vector3(0, 0, 0))
	_try_load_optional_glb("res://models/kitchen.glb", Vector3(0, 0, 0))
	_try_load_optional_glb("res://models/cars.glb", Vector3(0, 0, 0))
	GameState.state_changed.connect(_on_state_changed)
	_on_state_changed()

func _on_state_changed() -> void:
	_update_time_lighting()
	_update_farm_visuals()

func _process(delta: float) -> void:
	_update_walkers(delta)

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
	var angle: float = clampf((hour - 6.0) / 12.0, 0.0, 1.0)
	if is_night:
		_sun.light_energy = 0.14
		_sun.light_color = Color(0.55, 0.65, 0.95)
	else:
		var k := sin(angle * PI)
		_sun.light_energy = lerpf(0.5, 1.6, k)
		_sun.light_color = Color(1.0, lerpf(0.78, 0.98, k), lerpf(0.62, 0.94, k))
		_sun.rotation_degrees = Vector3(lerpf(-15.0, -70.0, k), -32.0, 0.0)
	for l in _lamp_lights:
		l.light_energy = 3.5 if is_night else 0.0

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
	lbl.font_size = 64
	lbl.pixel_size = 0.0022
	lbl.modulate = color
	lbl.outline_size = 6
	parent.add_child(lbl)

func _add_street_lamp(parent: Node3D, pos: Vector3) -> void:
	_add_box(parent, "LampPole", Vector3(0.18, 4.2, 0.18), pos + Vector3(0, 2.1, 0), Color(0.2, 0.22, 0.24), "", "", 0.5)
	_add_box(parent, "LampHead", Vector3(0.45, 0.18, 0.65), pos + Vector3(0, 4.15, 0.25), Color(0.95, 0.92, 0.8), "", "", 0.25)
	var light := OmniLight3D.new()
	light.position = pos + Vector3(0, 3.9, 0.45)
	light.omni_range = 16.0
	light.light_color = Color(1.0, 0.85, 0.62)
	add_child(light)
	_lamp_lights.append(light)

func _build_ground_and_road() -> void:
	var g := Node3D.new()
	g.name = "Ground"
	add_child(g)
	_add_box(g, "SidewalkNorth", Vector3(110, 0.2, 18), Vector3(0, -0.1, -9), Color(0.68, 0.66, 0.62))
	_add_box(g, "Road", Vector3(110, 0.2, 8), Vector3(0, -0.12, 3), Color(0.22, 0.23, 0.25), "", "", 0.9)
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
	_add_label(s, "一膳食堂", Vector3(0, 3.4, -3.62), 0.0, Color(1.0, 0.92, 0.72))

	_add_box(s, "Counter", Vector3(6.4, 0.95, 0.85), Vector3(0, 0.475, -7.8), Color(0.62, 0.46, 0.28))
	_add_box(s, "Stove", Vector3(1.5, 0.95, 0.9), Vector3(-2.8, 0.475, -11.8), Color(0.24, 0.26, 0.28), "stove", "コンロ（調理・食事）", 0.35)
	_add_label(s, "コンロ [E]", Vector3(-2.8, 1.55, -11.8))

	_add_box(s, "CuttingBoard", Vector3(0.9, 0.08, 0.55), Vector3(1.6, 0.99, -7.8), Color(0.80, 0.66, 0.44), "prep", "調理台（量る・切る）")
	_add_label(s, "調理台 [E]", Vector3(1.6, 1.5, -7.8))

	_add_box(s, "Fridge", Vector3(1.1, 2.0, 0.85), Vector3(-4.2, 1.0, -11.8), Color(0.82, 0.86, 0.88), "", "", 0.35)

	_add_box(s, "OrderBoard", Vector3(1.4, 0.9, 0.12), Vector3(-1.8, 1.65, -7.2), Color(0.32, 0.24, 0.16), "orders", "注文ボード（受付・価格調整）")
	_add_label(s, "注文ボード [E]", Vector3(-1.8, 2.35, -7.2))

	_add_box(s, "PCDesk", Vector3(1.3, 0.85, 0.75), Vector3(2.8, 0.425, -11.8), Color(0.45, 0.35, 0.25), "pc", "PC（食材・種の通販）")
	_add_label(s, "PC 通販 [E]", Vector3(2.8, 1.45, -11.8))

	_add_box(s, "Phone", Vector3(0.45, 0.32, 0.4), Vector3(2.4, 1.11, -7.8), Color(0.16, 0.18, 0.22), "phone", "電話")
	_add_label(s, "電話 [E]", Vector3(2.4, 1.55, -7.8))

	# 裏手の直売台（店の北側）
	_add_box(s, "BackStall", Vector3(2.8, 0.95, 1.0), Vector3(0.0, 0.475, -15.2), Color(0.58, 0.40, 0.24), "stall", "裏手の直売台")
	_add_label(s, "直売台 [E]", Vector3(0.0, 1.6, -15.2))

	# 畑への車（店の西側）
	_add_box(s, "Car", Vector3(2.0, 1.4, 4.2), Vector3(-9.0, 0.7, 1.0), Color(0.86, 0.88, 0.90), "car", "車（店⇔畑 移動）", 0.35)
	_add_label(s, "車：畑へ [E]", Vector3(-9.0, 1.9, 1.0))

func _add_grab_prop(parent: Node3D, node_name: String, label: String, size: Vector3, pos: Vector3, color: Color, roughness: float = 0.45) -> RigidBody3D:
	var rb := RigidBody3D.new()
	rb.name = node_name
	rb.position = pos
	rb.mass = 0.6
	rb.set_meta("grabbable", true)
	rb.set_meta("grab_label", label)

	var mi := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = size
	mi.mesh = box
	mi.material_override = _make_mat(color, roughness)
	rb.add_child(mi)

	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	col.shape = shape
	rb.add_child(col)

	parent.add_child(rb)
	return rb

func _build_kitchen_props() -> void:
	var props := Node3D.new()
	props.name = "KitchenProps"
	add_child(props)
	_add_grab_prop(props, "Pot", "鍋", Vector3(0.32, 0.22, 0.32), Vector3(-1.4, 1.15, -7.8), Color(0.55, 0.58, 0.62), 0.25)
	_add_grab_prop(props, "Pan", "フライパン", Vector3(0.34, 0.08, 0.34), Vector3(-0.7, 1.10, -7.8), Color(0.18, 0.20, 0.22), 0.30)
	_add_grab_prop(props, "Plate", "白い皿", Vector3(0.28, 0.05, 0.28), Vector3(0.0, 1.08, -7.8), Color(0.95, 0.94, 0.92), 0.20)
	_add_grab_prop(props, "TomatoProp", "トマト", Vector3(0.14, 0.12, 0.14), Vector3(0.6, 1.10, -7.8), Color(0.84, 0.20, 0.16), 0.35)
	_add_grab_prop(props, "OnionProp", "玉ねぎ", Vector3(0.13, 0.12, 0.13), Vector3(1.0, 1.10, -7.8), Color(0.82, 0.62, 0.36), 0.65)

func _build_districts() -> void:
	var d := Node3D.new()
	d.name = "Districts"
	add_child(d)

	# ガソリンスタンド（西側）
	_add_box(d, "GasPump", Vector3(1.1, 1.8, 0.8), Vector3(-13.5, 0.9, -2.8), Color(0.82, 0.24, 0.20), "gas", "ガソリンスタンド（給油）", 0.4)
	_add_label(d, "給油 [E]", Vector3(-13.5, 2.3, -2.8))

	# コンビニ（西側）
	_add_box(d, "ConvenienceStore", Vector3(8.5, 3.6, 7.0), Vector3(-22.0, 1.8, -8.5), Color(0.92, 0.94, 0.95), "convenience", "コンビニ（弁当・軽食）")
	_add_box(d, "ConvBand", Vector3(8.7, 0.65, 0.2), Vector3(-22.0, 3.15, -4.95), Color(0.18, 0.62, 0.36))
	_add_label(d, "コンビニ [E]", Vector3(-22.0, 2.0, -4.7))

	# スーパー（南側・車道の向こう）
	_add_box(d, "Supermarket", Vector3(16.0, 4.8, 10.0), Vector3(-20.0, 2.4, 15.0), Color(0.86, 0.88, 0.90), "supermarket", "スーパー（食事・惣菜）")
	_add_box(d, "SuperBand", Vector3(16.2, 0.9, 0.25), Vector3(-20.0, 4.2, 9.9), Color(0.18, 0.36, 0.68))
	_add_label(d, "スーパー [E]", Vector3(-20.0, 2.6, 9.7), 180.0)

	# 競合レストラン（東側）
	_add_box(d, "RivalRestaurant", Vector3(9.5, 4.2, 8.0), Vector3(11.5, 2.1, -8.5), Color(0.76, 0.34, 0.24), "rival", "競合レストラン（評判確認）")
	_add_box(d, "RivalAwning", Vector3(9.7, 0.55, 1.2), Vector3(11.5, 3.0, -4.2), Color(0.18, 0.14, 0.12))
	_add_label(d, "競合店 [E]", Vector3(11.5, 2.4, -4.1))

	# 農産物直売所（畑の入口）
	_add_box(d, "FarmStand", Vector3(4.2, 2.8, 2.8), Vector3(23.2, 1.4, -14.2), Color(0.66, 0.48, 0.30), "farm_stand", "農産物直売所（出荷）")
	_add_label(d, "農産物直売所 [E]", Vector3(23.2, 3.3, -12.6))

	# 海辺の魚市場（北奥）
	_add_box(d, "SeaWater", Vector3(110.0, 0.2, 24.0), Vector3(0.0, -0.35, -34.0), Color(0.12, 0.42, 0.68), "", "", 0.15)
	_add_box(d, "FishPier", Vector3(14.0, 0.35, 8.0), Vector3(0.0, 0.05, -24.5), Color(0.50, 0.44, 0.36))
	_add_box(d, "FishMarketRoof", Vector3(12.0, 0.4, 6.5), Vector3(0.0, 3.6, -24.0), Color(0.28, 0.42, 0.56))
	_add_box(d, "FishStall", Vector3(6.5, 1.1, 1.6), Vector3(0.0, 0.55, -23.5), Color(0.78, 0.86, 0.90), "fish_market", "海辺の魚市場（仕入れ）", 0.35)
	_add_label(d, "魚市場 [E]", Vector3(0.0, 2.1, -22.2))

func _build_farm_area() -> void:
	var f := Node3D.new()
	f.name = "FarmArea"
	f.position = Vector3(20, 0, -10)
	add_child(f)
	_plot_visuals.clear()
	for i in range(FarmSim.PLOT_COUNT):
		var col := i % 4
		var row := int(i / 4)
		var p := Vector3(col * 2.2, 0.12, row * 2.2)
		var soil_body := _add_box(f, "Plot_%d" % i, Vector3(1.8, 0.24, 1.8), p, Color(0.36, 0.24, 0.15), "farm", "畑（12区画管理）")
		var soil_mesh := soil_body.get_child(0) as MeshInstance3D

		var crop_mi := MeshInstance3D.new()
		var c_box := BoxMesh.new()
		c_box.size = Vector3(0.85, 0.9, 0.85)
		crop_mi.mesh = c_box
		crop_mi.material_override = _make_mat(Color(0.24, 0.62, 0.26), 0.7)
		crop_mi.position = Vector3(0, 0.55, 0)
		crop_mi.visible = false
		soil_body.add_child(crop_mi)

		var weed_mi := MeshInstance3D.new()
		var w_box := BoxMesh.new()
		w_box.size = Vector3(1.4, 0.22, 0.25)
		weed_mi.mesh = w_box
		weed_mi.material_override = _make_mat(Color(0.42, 0.52, 0.20), 0.85)
		weed_mi.position = Vector3(0, 0.2, 0.65)
		weed_mi.visible = false
		soil_body.add_child(weed_mi)

		var pest_mi := MeshInstance3D.new()
		var p_box := BoxMesh.new()
		p_box.size = Vector3(0.28, 0.28, 0.28)
		pest_mi.mesh = p_box
		pest_mi.material_override = _make_mat(Color(0.90, 0.20, 0.18), 0.4)
		pest_mi.position = Vector3(0.55, 0.45, -0.55)
		pest_mi.visible = false
		soil_body.add_child(pest_mi)

		_plot_visuals.append({"soil": soil_mesh, "crop": crop_mi, "weed": weed_mi, "pest": pest_mi})
	_add_label(f, "畑 [E]", Vector3(3.3, 1.4, -1.2))

func _update_farm_visuals() -> void:
	for i in range(mini(_plot_visuals.size(), GameState.plots.size())):
		var vis: Dictionary = _plot_visuals[i]
		var plot: Dictionary = GameState.plots[i]
		var soil := vis["soil"] as MeshInstance3D
		if soil and soil.material_override is StandardMaterial3D:
			var m_frac := clampf(float(plot.get("moisture", 50.0)) / 100.0, 0.0, 1.0)
			(soil.material_override as StandardMaterial3D).albedo_color = Color(0.52, 0.36, 0.22).lerp(Color(0.20, 0.13, 0.08), m_frac)
		var crop_mi := vis["crop"] as MeshInstance3D
		var crop_name := str(plot.get("crop", ""))
		if crop_mi:
			if crop_name == "":
				crop_mi.visible = false
			else:
				var g := clampf(float(plot.get("growth", 0.0)), 0.12, 1.0)
				crop_mi.visible = true
				crop_mi.scale = Vector3(0.45 + g * 0.65, 0.2 + g * 0.9, 0.45 + g * 0.65)
				crop_mi.position.y = 0.12 + 0.45 * crop_mi.scale.y
		var weed_mi := vis["weed"] as MeshInstance3D
		if weed_mi:
			weed_mi.visible = float(plot.get("weed", 0.0)) > 20.0
		var pest_mi := vis["pest"] as MeshInstance3D
		if pest_mi:
			pest_mi.visible = bool(plot.get("pest", false))

func _build_walkers() -> void:
	var w_root := Node3D.new()
	w_root.name = "Walkers"
	add_child(w_root)
	var colors := [Color(0.28, 0.42, 0.68), Color(0.72, 0.32, 0.28), Color(0.28, 0.56, 0.38), Color(0.55, 0.44, 0.68), Color(0.76, 0.60, 0.24), Color(0.35, 0.35, 0.38)]
	for i in range(10):
		var body := MeshInstance3D.new()
		var cap := CapsuleMesh.new()
		cap.radius = 0.24
		cap.height = 1.62
		body.mesh = cap
		body.material_override = _make_mat(colors[i % colors.size()], 0.72)
		var z := -2.2 if i % 2 == 0 else 8.8
		var x := lerpf(-28.0, 26.0, float(i) / 9.0)
		var dir := 1.0 if i % 3 != 0 else -1.0
		body.position = Vector3(x, 0.85, z)
		w_root.add_child(body)
		_walkers.append({"node": body, "dir": dir, "speed": 0.9 + float(i % 4) * 0.22, "z": z})

func _update_walkers(delta: float) -> void:
	for w in _walkers:
		var node: MeshInstance3D = w["node"]
		var x := node.position.x + float(w["dir"]) * float(w["speed"]) * delta
		if x > 30.0:
			x = 30.0
			w["dir"] = -1.0
		elif x < -32.0:
			x = -32.0
			w["dir"] = 1.0
		node.position.x = x

func _try_load_optional_glb(res_path: String, pos: Vector3) -> void:
	if not ResourceLoader.exists(res_path):
		return
	var packed := load(res_path)
	if packed is PackedScene:
		var inst: Node3D = packed.instantiate()
		inst.position = pos
		add_child(inst)
