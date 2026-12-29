extends CanvasLayer
## HUD と操作パネル（注文ボード・コンロ・PC通販・畑・車）。

@onready var status_label: Label = $TopLeft/VBox/StatusLabel
@onready var right_label: Label = $TopRight/VBox/RightLabel
@onready var log_label: Label = $BottomLeft/LogLabel
@onready var prompt_label: Label = $CenterPrompt
@onready var panel: PanelContainer = $ActionPanel
@onready var panel_title: Label = $ActionPanel/Margin/VBox/Header/Title
@onready var panel_body: VBoxContainer = $ActionPanel/Margin/VBox/Scroll/Body
@onready var close_btn: Button = $ActionPanel/Margin/VBox/Header/CloseBtn

var _current_panel: String = ""
var _player: Node = null

func bind_player(p: Node) -> void:
	_player = p
	p.interact_requested.connect(_on_interact)

func _ready() -> void:
	panel.visible = false
	close_btn.pressed.connect(close_panel)
	GameState.state_changed.connect(_refresh)
	_refresh()

func _process(_delta: float) -> void:
	if _player == null:
		return
	if _player.current_target_id != "" and not panel.visible:
		prompt_label.text = "[E] %s" % _player.current_target_label
		prompt_label.visible = true
	else:
		prompt_label.visible = false

func _on_interact(target_id: String, target_label: String) -> void:
	if target_id == "__close__":
		close_panel()
		return
	if target_id == "car":
		GameState.drive_toggle()
		return
	_open_panel(target_id, target_label)

func _open_panel(panel_id: String, title: String) -> void:
	_current_panel = panel_id
	panel_title.text = title
	panel.visible = true
	if _player:
		_player.set_ui_open(true)
	_rebuild_panel()

func close_panel() -> void:
	_current_panel = ""
	panel.visible = false
	if _player:
		_player.set_ui_open(false)

func _clear_body() -> void:
	for c in panel_body.get_children():
		c.queue_free()

func _rebuild_panel() -> void:
	_clear_body()
	match _current_panel:
		"orders": _build_orders_panel()
		"stove": _build_stove_panel()
		"pc": _build_pc_panel()
		"farm": _build_farm_panel()
		"phone": _build_phone_panel()

func _add_text(txt: String) -> void:
	var l := Label.new()
	l.text = txt
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	panel_body.add_child(l)

func _add_button(txt: String, cb: Callable) -> void:
	var b := Button.new()
	b.text = txt
	b.pressed.connect(cb)
	panel_body.add_child(b)

func _build_orders_panel() -> void:
	if GameState.incoming.is_empty():
		_add_text("未受付の注文はありません。")
		return
	for o in GameState.incoming:
		var req_label: String = str(o.get("request", {}).get("label", "なし"))
		_add_text("・%s（目安 %dkcal / 要望: %s / 提案 %s）" % [
			"、".join(o["dishes"]),
			int(o["kcal"]),
			req_label,
			GameData.format_yen(o["suggested"]),
		])
		var oid := int(o["id"])
		var sug := int(o["suggested"])
		_add_button("この価格で受ける (%s)" % GameData.format_yen(sug), func():
			GameState.accept_order(oid, sug)
			_rebuild_panel()
		)
		_add_button("断る（評判 -2）", func():
			GameState.decline_order(oid)
			_rebuild_panel()
		)

func _build_stove_panel() -> void:
	_add_text("作れる料理を選んで調理します（現在地ガス代が自動計算されます）。")
	var shown := 0
	for d in GameData.dishes:
		if shown >= 15:
			break
		var dn := str(d["name"])
		_add_button("%s（%s・%d分）" % [dn, d.get("origin", ""), int(d.get("cookMinutes", 30))], func():
			var res := GameState.cook_dish(dn)
			if not res.get("ok", false):
				GameState.add_log("調理不可: %s" % res.get("msg", ""))
			_rebuild_panel()
		)
		shown += 1

func _build_pc_panel() -> void:
	_add_text("通販（500g 単位で注文。時間経過で届きます）。")
	var shown := 0
	for item in GameData.shop_items:
		if shown >= 20:
			break
		var nm := str(item["name"])
		var p500 := int(round(float(item["price"]) * 5.0))
		_add_button("%s 500g（%s・%d時間後）" % [nm, GameData.format_yen(p500), int(item.get("hours", 1))], func():
			GameState.buy_online(nm, 500)
			_rebuild_panel()
		)
		shown += 1

func _build_farm_panel() -> void:
	_add_text("畑 12 区画（水・肥料は標準量で適用。翌朝に天候反映）。")
	for p in GameState.plots:
		var idx := int(p["id"])
		var crop := str(p["crop"])
		_add_text("区画%d: %s / 生育 %d%% / 水分 %d / 養分 %d / 雑草 %d / 健康 %d" % [
			idx + 1,
			"空き" if crop == "" else crop,
			int(round(float(p["growth"]) * 100.0)),
			int(round(float(p["moisture"]))),
			int(round(float(p["nutrient"]))),
			int(round(float(p["weed"]))),
			int(round(float(p["health"]))),
		])
		if crop == "":
			_add_button("区画%dにトマトを植える" % (idx + 1), func():
				p["crop"] = "トマト"
				_rebuild_panel()
			)
		elif float(p["growth"]) >= 1.0:
			_add_button("区画%dを収穫する" % (idx + 1), func():
				var r := FarmSim.harvest(p, GameData.crops)
				if r.get("ok", false):
					var c := str(r["crop"])
					var g := int(r["grams"])
					GameState.stock[c] = int(GameState.stock.get(c, 0)) + g
					GameState.add_log("%sを %dg 収穫した" % [c, g])
				_rebuild_panel()
			)
		_add_button("区画%dに水やり（20円）" % (idx + 1), func():
			var r := FarmSim.apply_water(p, "normal")
			GameState.money -= int(r.get("cost", 20))
			_rebuild_panel()
		)

func _build_phone_panel() -> void:
	_add_text("電話（9:00〜22:00 の間に鳴ります）。")
	_add_button("30分待つ", func():
		GameState.advance(30)
		_rebuild_panel()
	)

func _refresh() -> void:
	status_label.text = "%s\n%s ／ 天気: %s（明日予報: %s）\n所持金: %s ／ 評判: %d\n燃料: %.1fL ／ 空腹: %d ／ やる気: %d" % [
		GameState.fmt_time(),
		"店（一膳食堂）" if GameState.location == "shop" else "畑",
		GameData.weather_label(GameState.weather),
		GameData.weather_label(GameState.weather_forecast),
		GameData.format_yen(GameState.money),
		int(round(GameState.reputation)),
		GameState.fuel,
		int(round(GameState.hunger)),
		int(round(GameState.mood)),
	]
	var r_lines: Array[String] = []
	r_lines.append("【受付済み注文】%d件" % GameState.accepted.size())
	for o in GameState.accepted:
		r_lines.append("・%s (%s)" % ["、".join(o["dishes"]), GameData.format_yen(o["price"])])
	r_lines.append("【注文ボード】%d件 / 【配送中】%d件" % [GameState.incoming.size(), GameState.deliveries.size()])
	r_lines.append("【調理済み料理】%d皿" % GameState.plates.size())
	for pl in GameState.plates:
		r_lines.append("・%s（出来%d）" % [pl["dish"], int(pl["quality"])])
	r_lines.append("【直近の口コミ】")
	var start: int = max(0, GameState.reviews.size() - 3)
	if GameState.reviews.is_empty():
		r_lines.append("まだない")
	else:
		for i in range(GameState.reviews.size() - 1, start - 1, -1):
			var rv: Dictionary = GameState.reviews[i]
			r_lines.append("★%d %s: %s" % [int(rv["stars"]), rv["dish"], rv["text"]])
	right_label.text = "\n".join(r_lines)

	var l_start: int = max(0, GameState.logs.size() - 6)
	var recent_logs: Array[String] = []
	for i in range(l_start, GameState.logs.size()):
		recent_logs.append(GameState.logs[i])
	log_label.text = "\n".join(recent_logs)
