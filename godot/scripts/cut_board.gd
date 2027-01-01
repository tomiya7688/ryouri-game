class_name CutBoard
extends Control
## まな板。食材の上で包丁の位置を決めてクリックすると切れる。回数と均等さで出来が決まる。

signal chopped
signal finished(score: float)

const CUTS_BY_STYLE := {
	"みじん切り": 12, "千切り": 11, "薄切り": 9, "角切り": 7, "一口大": 5, "小口切り": 9,
	"ざく切り": 4, "ぶつ切り": 3, "乱切り": 5, "輪切り": 7, "細切り": 9, "そぎ切り": 6,
}

var need: int = 5
var style: String = ""
var food_name: String = ""
var cuts: Array[float] = []   # 0..1 の位置
var shaky: bool = false       # やる気が低いと手元が狂う
var _hover := 0.5
var _rng := RandomNumberGenerator.new()

func setup(p_name: String, p_style: String, p_shaky: bool) -> void:
	food_name = p_name
	style = p_style
	need = int(CUTS_BY_STYLE.get(p_style, 5))
	shaky = p_shaky
	custom_minimum_size = Vector2(500, 120)
	mouse_filter = Control.MOUSE_FILTER_STOP
	_rng.randomize()

func _food_rect() -> Rect2:
	return Rect2(20, 30, maxf(100.0, size.x - 40.0), 60)

func _gui_input(event: InputEvent) -> void:
	var r := _food_rect()
	if event is InputEventMouseMotion:
		_hover = clampf((event.position.x - r.position.x) / r.size.x, 0.0, 1.0)
		queue_redraw()
	elif event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		cut_at((event.position.x - r.position.x) / r.size.x)
		accept_event()

func cut_at(x: float) -> void:
	chopped.emit()
	if shaky:
		x += _rng.randf_range(-0.05, 0.05)
	if x <= 0.01 or x >= 0.99:
		return
	cuts.append(x)
	queue_redraw()

static func score_of(positions: Array[float], need_cuts: int) -> float:
	if positions.is_empty():
		return 0.0
	var xs: Array[float] = positions.duplicate()
	xs.sort()
	var widths: Array[float] = []
	var prev := 0.0
	for x in xs:
		widths.append(x - prev)
		prev = x
	widths.append(1.0 - prev)
	var mean := 1.0 / widths.size()
	var variance := 0.0
	for w in widths:
		variance += (w - mean) * (w - mean)
	var even := 1.0 - minf(1.0, sqrt(variance / widths.size()) / mean)
	var count := 1.0 - minf(1.0, absf(float(xs.size() - need_cuts)) / float(need_cuts))
	return 100.0 * (0.5 * count + 0.5 * even)

func finish() -> void:
	finished.emit(score_of(cuts, need))

func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color(0.55, 0.40, 0.24))
	var r := _food_rect()
	draw_rect(r, Color(0.86, 0.62, 0.40))
	for c in cuts:
		var x := r.position.x + r.size.x * c
		draw_line(Vector2(x, r.position.y - 4), Vector2(x, r.end.y + 4), Color(0.18, 0.10, 0.05), 3.0)
	var hx := r.position.x + r.size.x * _hover
	draw_line(Vector2(hx, 6), Vector2(hx, r.end.y + 10), Color(0.92, 0.94, 0.97), 2.0)
	draw_string(ThemeDB.fallback_font, Vector2(20, size.y - 8),
		"%s（%s）  切った回数 %d / 目安 %d" % [food_name, style, cuts.size(), need], HORIZONTAL_ALIGNMENT_LEFT, -1, 14)
