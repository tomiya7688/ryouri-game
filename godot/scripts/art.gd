class_name Art
extends RefCounted
## 絵本調の材質を作って配る。GLB の材質は名前で模様と光り方を決める。

const PATTERNS := {
	"wood_dark": 1, "wood_mid": 1, "wood_light": 1, "bamboo": 1, "floor": 2,
	"plaster": 3, "plaster_warm": 3, "plaster_green": 3, "plaster_blue": 3,
	"brick": 4, "tile_indigo": 4, "stone": 4, "roof": 4,
	"cloth_indigo": 5, "cloth_red": 5, "straw": 5, "paper": 3,
}
const GLOWS := {"glow_window": 0.75, "lantern_white": 0.9, "lantern_red": 0.65, "screen": 0.6}

static var _cache: Dictionary = {}
static var _shader: Shader = preload("res://shaders/toon.gdshader")

static func mat(color: Color, pattern: int = 0, glow: float = 0.0) -> ShaderMaterial:
	var key := "%s/%d/%.2f" % [color.to_html(), pattern, glow]
	if _cache.has(key):
		return _cache[key]
	var m := ShaderMaterial.new()
	m.shader = _shader
	m.set_shader_parameter("albedo", color)
	m.set_shader_parameter("pattern", pattern)
	m.set_shader_parameter("glow", glow)
	_cache[key] = m
	return m

## GLB の各面を、材質名に応じた絵本調の材質に差し替える
static func apply(node: Node) -> void:
	if node is MeshInstance3D:
		var mesh: Mesh = (node as MeshInstance3D).mesh
		for i in mesh.get_surface_count():
			var src := mesh.surface_get_material(i) as BaseMaterial3D
			if src == null:
				continue
			var n := src.resource_name
			(node as MeshInstance3D).set_surface_override_material(i, mat(src.albedo_color, PATTERNS.get(n, 0), GLOWS.get(n, 0.0)))
	for c in node.get_children():
		apply(c)
