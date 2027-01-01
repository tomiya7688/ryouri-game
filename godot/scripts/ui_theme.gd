class_name UiTheme
extends RefCounted
## 和紙と墨の UI テーマ

const PAPER := Color(0.96, 0.91, 0.79, 0.97)
const INK := Color(0.17, 0.11, 0.08)
const VERMILION := Color(0.72, 0.20, 0.12)
const INDIGO := Color(0.12, 0.20, 0.36)

static func box(bg: Color, border: Color, width: int, radius: int, margin: int) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(width)
	s.set_corner_radius_all(radius)
	s.set_content_margin_all(margin)
	s.shadow_color = Color(0, 0, 0, 0.35)
	s.shadow_size = 6
	s.shadow_offset = Vector2(2, 3)
	return s

static func make() -> Theme:
	var t := Theme.new()
	t.default_font_size = 16
	t.set_color("font_color", "Label", INK)
	t.set_stylebox("panel", "PanelContainer", box(PAPER, Color(0.42, 0.26, 0.14), 3, 4, 10))
	var normal := box(INDIGO, Color(0.86, 0.74, 0.5), 1, 4, 6)
	normal.shadow_size = 2
	var hover := normal.duplicate() as StyleBoxFlat
	hover.bg_color = VERMILION
	var pressed := hover.duplicate() as StyleBoxFlat
	pressed.bg_color = VERMILION.darkened(0.25)
	t.set_stylebox("normal", "Button", normal)
	t.set_stylebox("hover", "Button", hover)
	t.set_stylebox("pressed", "Button", pressed)
	t.set_stylebox("focus", "Button", StyleBoxEmpty.new())
	for k in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		t.set_color(k, "Button", Color(0.98, 0.94, 0.84))
	return t
