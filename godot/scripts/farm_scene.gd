class_name FarmScene
extends Node3D
## 車で行く畑。町から離れた場所（原点から +x に 200m）に作る。
## 区画の当たり判定と操作点、作物の見た目、母屋や柵などの景色を持つ。

const ORIGIN := Vector3(200.0, 0.0, 0.0)
const ARRIVAL := Vector3(200.0, 0.15, 9.5)
const LEAF_COLORS := [Color(0.27, 0.52, 0.20), Color(0.36, 0.62, 0.24), Color(0.20, 0.42, 0.20)]

var _plots: Array[Dictionary] = []   # { soil, plants, sig }

func _ready() -> void:
	name = "Farm"
	position = ORIGIN
	_ground()
	for i in FarmSim.PLOT_COUNT:
		_plot(i)
	_scenery()

func _mesh(parent: Node3D, mesh: Mesh, pos: Vector3, color: Color, pattern: int = 0, rot := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.material_override = Art.mat(color, pattern)
	parent.add_child(mi)
	return mi

func _box(parent: Node3D, size: Vector3, pos: Vector3, color: Color, pattern: int = 0, rot := Vector3.ZERO) -> MeshInstance3D:
	var b := BoxMesh.new()
	b.size = size
	return _mesh(parent, b, pos, color, pattern, rot)

func _ball(parent: Node3D, radius: float, pos: Vector3, color: Color, squash: float = 1.0) -> MeshInstance3D:
	var s := SphereMesh.new()
	s.radius = radius
	s.height = radius * 2.0 * squash
	s.radial_segments = 9
	s.rings = 5
	return _mesh(parent, s, pos, color)

func _cone(parent: Node3D, bottom: float, top: float, height: float, pos: Vector3, color: Color, pattern: int = 0) -> MeshInstance3D:
	var c := CylinderMesh.new()
	c.bottom_radius = bottom
	c.top_radius = top
	c.height = height
	c.radial_segments = 14
	return _mesh(parent, c, pos, color, pattern)

func _solid(size: Vector3, pos: Vector3, interact_id: String = "", label: String = "") -> StaticBody3D:
	var body := StaticBody3D.new()
	body.position = pos
	if interact_id != "":
		body.set_meta("interact_id", interact_id)
		body.set_meta("interact_label", label)
	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	col.shape = shape
	body.add_child(col)
	add_child(body)
	return body

func _ground() -> void:
	_solid(Vector3(34, 0.2, 34), Vector3(0, -0.1, 0))
	_box(self, Vector3(120, 0.2, 120), Vector3(0, -0.12, 0), Color(0.38, 0.52, 0.24), 4)
	_box(self, Vector3(2.4, 0.03, 20), Vector3(0, 0.0, 7.0), Color(0.62, 0.48, 0.32), 4)
	# 見えない壁（畑の外へ落ちないように）
	for d in [Vector3(0, 0, -16), Vector3(0, 0, 16)]:
		_solid(Vector3(34, 3, 0.4), d + Vector3(0, 1.5, 0))
	for d in [Vector3(-16, 0, 0), Vector3(16, 0, 0)]:
		_solid(Vector3(0.4, 3, 34), d + Vector3(0, 1.5, 0))

static func plot_position(i: int) -> Vector3:
	return Vector3((i % 4) * 2.7 - 4.05, 0.0, -int(i / 4) * 2.7 + 1.5)

func _plot(i: int) -> void:
	var p := plot_position(i)
	var body := _solid(Vector3(2.2, 0.35, 2.2), p + Vector3(0, 0.1, 0), "farm", "区画 %d の世話をする" % (i + 1))
	var soil: Array[MeshInstance3D] = []
	for k in 3:
		var ridge := _cone(self, 0.34, 0.2, 2.1, p + Vector3((k - 1) * 0.72, 0.03, 0), Color(0.45, 0.30, 0.18), 4)
		ridge.rotation.x = PI * 0.5
		ridge.scale = Vector3(1.0, 1.0, 0.55)
		soil.append(ridge)
	var plants := Node3D.new()
	plants.position = p + Vector3(0, 0.18, 0)
	add_child(plants)
	_box(self, Vector3(0.05, 0.45, 0.05), p + Vector3(-1.15, 0.22, 1.15), Color(0.5, 0.34, 0.2), 1)
	var number := Label3D.new()
	number.text = str(i + 1)
	number.font_size = 64
	number.pixel_size = 0.004
	number.modulate = Color(0.15, 0.08, 0.04)
	number.position = p + Vector3(-1.15, 0.52, 1.19)
	add_child(number)
	_plots.append({"body": body, "soil": soil, "plants": plants, "sig": ""})

## 区画の状態が変わったところだけ作り直す
func refresh(plots: Array) -> void:
	for i in mini(_plots.size(), plots.size()):
		var plot: Dictionary = plots[i]
		var crop := str(plot.get("crop", ""))
		var growth := clampf(float(plot.get("growth", 0.0)), 0.0, 1.0)
		var wet := snappedf(clampf(float(plot.get("moisture", 50.0)) / 100.0, 0.0, 1.0), 0.2)
		var weeds := float(plot.get("weeds", 0.0)) > 40.0
		var pests := float(plot.get("pests", 0.0)) > 30.0
		var sig := "%s/%d/%.1f/%s/%s" % [crop, int(growth * 5.0), wet, weeds, pests]
		if sig == _plots[i]["sig"]:
			continue
		_plots[i]["sig"] = sig
		for ridge in _plots[i]["soil"]:
			(ridge as MeshInstance3D).material_override = Art.mat(Color(0.55, 0.38, 0.23).lerp(Color(0.24, 0.15, 0.09), wet), 4)
		var root := _plots[i]["plants"] as Node3D
		for c in root.get_children():
			c.queue_free()
		if crop != "":
			_grow(root, crop, growth)
		if weeds:
			for k in 14:
				_cone(root, 0.05, 0.0, 0.2, Vector3(sin(k * 7.3) * 0.95, 0.06, cos(k * 4.1) * 0.95), Color(0.62, 0.66, 0.22))
		if pests:
			for k in 6:
				_ball(root, 0.035, Vector3(sin(k * 2.6) * 0.75, 0.25 + 0.3 * growth, cos(k * 3.9) * 0.7), Color(0.75, 0.12, 0.10))

func _grow(root: Node3D, crop: String, growth: float) -> void:
	var hue := fposmod(float(crop.hash() % 997) / 997.0 * 0.28 - 0.04, 1.0)
	var fruit := Color.from_hsv(hue, 0.8, 0.85)
	var leaf: Color = LEAF_COLORS[absi(crop.hash()) % LEAF_COLORS.size()]
	var size := 0.25 + 0.75 * growth
	for x in 3:
		for z in 3:
			var at := Vector3((x - 1) * 0.72, 0.0, (z - 1) * 0.68)
			_cone(root, 0.025, 0.015, 0.4 * size, at + Vector3(0, 0.2 * size, 0), leaf.darkened(0.2))
			for k in 4:
				var a := k * 1.7 + x * 2.1 + z
				_ball(root, 0.13 * size, at + Vector3(cos(a) * 0.12 * size, (0.18 + k * 0.08) * size, sin(a) * 0.12 * size), leaf, 0.55)
			if growth >= 0.99:
				for k in 2:
					_ball(root, 0.075, at + Vector3(cos(k * 3.0 + x) * 0.17, 0.2 + k * 0.12, 0.16), fruit)

func _tree(pos: Vector3, scale_by: float) -> void:
	_cone(self, 0.28 * scale_by, 0.16 * scale_by, 2.2 * scale_by, pos + Vector3(0, 1.1 * scale_by, 0), Color(0.34, 0.20, 0.12), 1)
	for k in 7:
		var a := k * 0.9
		_ball(self, (0.75 + 0.2 * sin(k * 5.0)) * scale_by, pos + Vector3(cos(a) * 0.7, 2.6 + 0.25 * (k % 3), sin(a) * 0.7) * scale_by, LEAF_COLORS[k % 3], 0.8)

func _scenery() -> void:
	# 柵
	for i in range(-14, 15, 2):
		for z in [-9.0, 13.0]:
			if z > 0 and absi(i) < 3:
				continue
			_box(self, Vector3(0.12, 0.9, 0.12), Vector3(i, 0.45, z), Color(0.55, 0.38, 0.22), 1)
			for h in [0.35, 0.7]:
				_box(self, Vector3(2.0, 0.08, 0.06), Vector3(i + 1, h, z), Color(0.62, 0.45, 0.28), 1)
	# 納屋
	_box(self, Vector3(5.0, 3.0, 4.0), Vector3(-11.0, 1.5, 2.0), Color(0.70, 0.30, 0.20), 1)
	_solid(Vector3(5.0, 3.0, 4.0), Vector3(-11.0, 1.5, 2.0))
	for s in [-1.0, 1.0]:
		_box(self, Vector3(5.6, 0.18, 2.6), Vector3(-11.0, 3.55, 2.0 + s * 1.05), Color(0.16, 0.20, 0.28), 4, Vector3(s * 0.52, 0, 0))
	_box(self, Vector3(0.1, 2.0, 1.5), Vector3(-8.48, 1.0, 2.0), Color(0.36, 0.22, 0.12), 1)
	# 井戸
	_cone(self, 0.75, 0.75, 0.7, Vector3(8.5, 0.35, 5.0), Color(0.55, 0.55, 0.58), 4)
	_solid(Vector3(1.4, 1.0, 1.4), Vector3(8.5, 0.5, 5.0))
	for s in [-0.7, 0.7]:
		_box(self, Vector3(0.1, 1.9, 0.1), Vector3(8.5 + s, 0.95, 5.0), Color(0.4, 0.26, 0.15), 1)
	_box(self, Vector3(1.9, 0.12, 1.3), Vector3(8.5, 1.95, 5.0), Color(0.16, 0.20, 0.28), 4)
	# かかし
	_box(self, Vector3(0.09, 1.7, 0.09), Vector3(6.6, 0.85, -3.6), Color(0.45, 0.3, 0.18), 1)
	_box(self, Vector3(1.2, 0.08, 0.08), Vector3(6.6, 1.25, -3.6), Color(0.45, 0.3, 0.18), 1)
	_box(self, Vector3(0.5, 0.65, 0.14), Vector3(6.6, 1.05, -3.6), Color(0.20, 0.30, 0.55), 5)
	_ball(self, 0.19, Vector3(6.6, 1.65, -3.6), Color(0.88, 0.76, 0.56))
	_cone(self, 0.38, 0.02, 0.24, Vector3(6.6, 1.86, -3.6), Color(0.80, 0.62, 0.24), 5)
	# 木と山
	for i in 18:
		var a := TAU * i / 18.0
		_tree(Vector3(cos(a) * 20.0, 0, sin(a) * 19.0), 0.9 + 0.35 * absf(sin(i * 3.7)))
	for i in 11:
		var a := TAU * i / 11.0 + 0.2
		var h := 13.0 + 7.0 * absf(sin(i * 2.3))
		_cone(self, h * 1.7, 0.0, h, Vector3(cos(a) * 52.0, h * 0.5 - 0.5, sin(a) * 52.0), Color(0.24, 0.34, 0.36) if i % 2 else Color(0.30, 0.38, 0.42), 3)
