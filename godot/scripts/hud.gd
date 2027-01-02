extends CanvasLayer
## HUD と操作パネル（注文ボード・コンロ・PC通販・畑・直売・給油・コンビニ/スーパー・電話）。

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
var _price_draft: Dictionary = {}   # order_id -> int
var _live_label: Label = null
var _scale_labels: Dictionary = {}  # 食材名 -> Label
var _pouring: String = ""
var _pour_time := 0.0
var _pour_carry := 0.0
var _selected_crop: String = "トマト"
var _selected_amount: String = "normal"

func bind_player(p: Node) -> void:
	_player = p
	p.interact_requested.connect(_on_interact)
	GameState.running = false
	_open_panel("start", "一膳食堂")

func _ready() -> void:
	panel.visible = false
	close_btn.pressed.connect(close_panel)
	GameState.state_changed.connect(_refresh)
	GameState.day_ended.connect(_on_day_ended)
	GameState.cut_requested.connect(_on_cut_requested)
	right_label.custom_minimum_size = Vector2(290, 0)
	_step_label = Label.new()
	_step_label.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_step_label.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_step_label.offset_top = 14
	_step_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_step_label.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	_step_label.custom_minimum_size = Vector2(520, 0)
	_step_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_step_label.add_theme_color_override("font_color", Color(1.0, 0.95, 0.82))
	_step_label.add_theme_color_override("font_outline_color", Color(0.12, 0.06, 0.04))
	_step_label.add_theme_constant_override("outline_size", 8)
	add_child(_step_label)
	move_child(_step_label, panel.get_index())
	var ui := UiTheme.make()
	for c in get_children():
		if c is Control:
			(c as Control).theme = ui
	prompt_label.add_theme_color_override("font_color", Color(1.0, 0.95, 0.82))
	prompt_label.add_theme_color_override("font_outline_color", Color(0.12, 0.06, 0.04))
	prompt_label.add_theme_constant_override("outline_size", 8)
	var dot := ColorRect.new()
	dot.color = Color(1.0, 0.96, 0.86, 0.85)
	dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dot.set_anchors_preset(Control.PRESET_CENTER)
	dot.offset_left = -3
	dot.offset_top = -3
	dot.offset_right = 3
	dot.offset_bottom = 3
	add_child(dot)
	move_child(dot, panel.get_index())
	_refresh()

func _process(delta: float) -> void:
	_pour_step(delta)
	_update_live()
	if _player == null:
		return
	if _player.current_target_id != "" and not panel.visible:
		prompt_label.text = "[E] %s" % _player.current_target_label
		prompt_label.visible = true
	elif _player.current_target_label != "" and not panel.visible:
		prompt_label.text = _player.current_target_label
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
	if target_id == "courier":
		GameState.receive_delivery()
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
	if _current_panel == "start" and not GameState.running:
		return  # 開始画面は「はじめる」を選ぶまで閉じない
	_pouring = ""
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
		"fridge", "kura": _build_storage_panel(_current_panel)
		"start": _build_start_panel()
		"report": _build_report_panel()
		"stove": _build_stove_panel()
		"prep": _build_prep_panel()
		"pc": _build_pc_panel()
		"farm": _build_farm_panel()
		"stall": _build_stall_panel()
		"gas": _build_gas_panel()
		"convenience": _build_food_shop_panel("コンビニ", [
			["おにぎり", 180, 26.0, 6.0],
			["幕の内弁当", 580, 56.0, 14.0],
			["コーヒー", 150, 5.0, 12.0],
		])
		"supermarket": _build_food_shop_panel("スーパー", [
			["惣菜パック", 450, 46.0, 12.0],
			["サンドイッチ", 320, 34.0, 10.0],
			["寿司パック", 980, 60.0, 24.0],
		])
		"farm_stand": _build_farm_stand_panel()
		"fish_market": _build_fish_market_panel()
		"rival": _build_rival_panel()
		"phone": _build_phone_panel()

func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey and event.pressed and not event.echo) or not GameState.running:
		return
	if event.keycode == KEY_F5:
		if GameState.save_game():
			GameState.add_log("保存した")
		GameState.state_changed.emit()
	elif event.keycode == KEY_F9:
		if GameState.load_game():
			close_panel()
			GameState.add_log("読み込んだ")
	elif event.keycode == KEY_M:
		Sfx.toggle_mute()
	elif event.keycode == KEY_F1:
		_open_panel("start", "操作説明")

const HELP := """WASD: 移動　マウス: 見回す　E: 使う　G: 掴む／置く　T: 30分待つ
F5: 保存　F9: 読み込み　M: 音を消す　F1: この説明　Esc: 閉じる

【営業の流れ】
1. 注文ボードか電話で注文を受け、値段を決める
2. PC通販・畑・魚市場で材料をそろえる
   食材と種は冷蔵庫か蔵（裏口の左）から取り出して持つ。買った物はそこへしまう。
   通販は配達の人が店に来るので、入口で受け取る
3. 調理台で量り、食材を掴んでまな板へ置いて切る。鍋かフライパンをコンロに置くと
   火にかかり、持ち上げると下りる。白い皿に向けて置くと盛れる
4. 翌日の夕方に客が来る。皿がそろっていれば提供される
畑へは店の前の軽トラで行く（ガソリンと 30 分かかる）。画面上に次にやることが出る"""

func _build_start_panel() -> void:
	_add_text(HELP)
	if GameState.running:
		_add_button("閉じる", close_panel)
		return
	if GameState.has_save():
		_add_button("続きから", _start_game.bind(true))
	_add_button("はじめから", _start_game.bind(false))

func _start_game(resume: bool) -> void:
	if resume:
		if not GameState.load_game():
			return
	else:
		GameState.new_game()
	GameState.running = true
	close_panel()

func _on_day_ended(_report: Dictionary) -> void:
	GameState.save_game.call_deferred()
	if GameState.running:
		_open_panel("report", "1日の報告")

func _build_report_panel() -> void:
	var r: Dictionary = GameState.last_report
	if r.is_empty():
		_add_text("まだ報告はありません。")
		return
	_add_text("%d日目の締め\n\n売上: %s\n固定費: %s\nその他の支出: %s\n差し引き: %s\n所持金: %s\n\n提供: %d件 ／ 失注: %d件\n評判: %d（%+d）\n\n（自動で保存しました）" % [
		int(r["day"]), GameData.format_yen(r["sales"]), GameData.format_yen(r["fixed"]),
		GameData.format_yen(r["spent"]), GameData.format_yen(r["profit"]), GameData.format_yen(r["money"]),
		int(r["served"]), int(r["failed"]), int(round(r["reputation"])), int(round(r["rep_change"])),
	])
	_add_button("次の日へ", close_panel)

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

func _add_row_buttons(items: Array) -> void:
	var h := HBoxContainer.new()
	for pair in items:
		var b := Button.new()
		b.text = str(pair[0])
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var cb: Callable = pair[1]
		b.pressed.connect(cb)
		h.add_child(b)
	panel_body.add_child(h)

func _build_storage_panel(place: String) -> void:
	var place_name: String = GameState.STORAGE_NAMES[place]
	_add_text("%sから取り出した物だけを、調理・出荷・種まきに使えます。" % place_name)
	var mine: Array = GameState.carried.keys().filter(func(k): return GameState.storage_of(k) == place)
	if not mine.is_empty():
		_add_button("手荷物をしまう（%s）" % "、".join(mine), func():
			GameState.put_away(place)
			_rebuild_panel()
		)
	var take := GameState.to_take(place)
	if not take.is_empty():
		_add_button("受けた注文の分を取り出す（%s）" % "、".join(take.keys()), func():
			for k in take:
				GameState.take_out(k, take[k])
			_rebuild_panel()
		)
	var any := false
	for k in GameState.stock.keys():
		var key := str(k)
		var have := int(GameState.stock[k])
		if have <= 0 or GameState.storage_of(key) != place:
			continue
		any = true
		_add_text("%s（手持ち %d）" % [GameState.amount_text(key, have), int(GameState.carried.get(key, 0))])
		var unit := 1 if key.begins_with("種:") else 100
		var suffix := "袋" if unit == 1 else "g"
		_add_row_buttons([
			["%d%s 取り出す" % [mini(unit, have), suffix], func():
				GameState.take_out(key, unit)
				_rebuild_panel()],
			["全部取り出す", func():
				GameState.take_out(key, have)
				_rebuild_panel()],
		])
	if not any:
		_add_text("中は空です。")

func _build_orders_panel() -> void:
	if GameState.incoming.is_empty():
		_add_text("未受付の注文はありません。")
		return
	var step := int(GameData.config.get("shop", {}).get("priceStep", 5000))
	var pmin := int(GameData.config.get("shop", {}).get("priceMin", 30000))
	var pmax := int(GameData.config.get("shop", {}).get("priceMax", 100000))
	for o in GameState.incoming:
		var oid := int(o["id"])
		if not _price_draft.has(oid):
			_price_draft[oid] = int(o["suggested"])
		var cur_price := int(_price_draft[oid])
		var req_label: String = str(o.get("request", {}).get("label", "なし"))
		_add_text("・%s（目安 %dkcal / 要望: %s / 提案 %s / 提示 %s）" % [
			"、".join(o["dishes"]),
			int(o["kcal"]),
			req_label,
			GameData.format_yen(o["suggested"]),
			GameData.format_yen(cur_price),
		])
		_add_row_buttons([
			["-%s" % GameData.format_yen(step), _nudge_price.bind(oid, cur_price, -step, pmin, pmax)],
			["+%s" % GameData.format_yen(step), _nudge_price.bind(oid, cur_price, step, pmin, pmax)],
			["この価格で受付", _accept_price.bind(oid, cur_price)],
			["断る(-2)", _decline_price.bind(oid)],
		])

func _nudge_price(oid: int, cur: int, delta: int, pmin: int, pmax: int) -> void:
	_price_draft[oid] = clampi(cur + delta, pmin, pmax)
	_rebuild_panel()

func _accept_price(oid: int, cur: int) -> void:
	GameState.accept_order(oid, cur)
	_price_draft.erase(oid)
	_rebuild_panel()

func _decline_price(oid: int) -> void:
	GameState.decline_order(oid)
	_price_draft.erase(oid)
	_rebuild_panel()

func _build_stove_panel() -> void:
	if not GameState.pan.is_empty():
		_build_pan_controls()
	elif not GameState.prep.is_empty():
		_add_text("%sの材料が調理台にあります。" % GameState.prep["dish"])
		_add_row_buttons([
			["弱火にかける", _put_in_pan.bind(CookingSim.LOW_HEAT)],
			["中火にかける", _put_in_pan.bind(CookingSim.DEFAULT_HEAT)],
			["強火にかける", _put_in_pan.bind(CookingSim.HIGH_HEAT)],
		])
	else:
		_add_text("鍋は空です。調理台で材料を量ってください。")

	if not GameState.plates.is_empty():
		_add_text("— 盛った料理（自分で食べる） —")
		for pl in GameState.plates:
			_add_button("%s（出来%d）を食べる" % [pl["dish"], int(pl["quality"])], _eat.bind(int(pl["id"])))

func _put_in_pan(heat: float) -> void:
	GameState.put_in_pan(heat)
	_rebuild_panel()

func _eat(plate_id: int) -> void:
	GameState.eat_plate(plate_id)
	_rebuild_panel()

func _build_pan_controls() -> void:
	_live_label = Label.new()
	_live_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	panel_body.add_child(_live_label)
	_update_live()
	if not GameState.is_pan_on_stove():
		_add_button("コンロに戻す", _return_to_stove)
	_add_row_buttons([
		["弱火", GameState.set_heat.bind(CookingSim.LOW_HEAT)],
		["中火", GameState.set_heat.bind(CookingSim.DEFAULT_HEAT)],
		["強火", GameState.set_heat.bind(CookingSim.HIGH_HEAT)],
	])
	_add_row_buttons([
		["かき混ぜる", GameState.stir_pan],
		["塩をひとつまみ(0.5g)", GameState.season_pan.bind(0.5)],
	])
	_add_row_buttons([
		["火から下ろして盛る", _plate_pan],
		["捨てる", _discard_pan],
	])
	_add_text("時間が経つほど火が入ります。パネルを閉じても鍋は煮え続けます。")

func _return_to_stove() -> void:
	GameState.set_pan_on_stove(true)
	_rebuild_panel()

func _plate_pan() -> void:
	GameState.plate_pan()
	_rebuild_panel()

func _discard_pan() -> void:
	GameState.discard_pan()
	_rebuild_panel()

func _update_live() -> void:
	if _current_panel != "stove" or not is_instance_valid(_live_label) or GameState.pan.is_empty():
		return
	var pan: Dictionary = GameState.pan
	var sim: Dictionary = pan["sim"]
	var heat: float = float(pan["heat"])
	var heat_name := "弱火" if heat < 0.45 else ("中火" if heat < 0.72 else "強火")
	if not GameState.is_pan_on_stove():
		heat_name = "火から下ろしている"
	_live_label.text = "%s（%s）\n経過 %d分（レシピ %d分） ／ 中心温度 %d℃\n様子: %s" % [
		pan["dish"], heat_name, int(sim["minutes"]), int(sim["recipe_min"]),
		int(round(float(sim["core"]))), CookingSim.look(sim),
	]

# ----- 調理台（量る・切る） -----

func _build_prep_panel() -> void:
	if GameState.prep.is_empty():
		_add_text("作る料理を選んでください。受けた注文の料理は上に出ます。")
		var shown: Array = []
		for o in GameState.accepted:
			for dn in o["dishes"]:
				if not shown.has(dn):
					shown.append(dn)
		for d in GameData.dishes:
			if not shown.has(d["name"]):
				shown.append(d["name"])
		for dn in shown:
			var chk := GameState.can_cook(dn)
			var suffix := "✓" if chk.get("ok", false) else "手元に不足: " + "、".join(chk.get("missing", []))
			_add_button("%s [%s]" % [dn, suffix], _start_prep.bind(str(dn)))
		return

	var dish := str(GameState.prep["dish"])
	var info := GameData.dish_info(dish)
	var cut_spec: Dictionary = info.get("cut", {})
	_add_text("【%s】レシピを見ながら秤で量ります（長押しで入る）。" % dish)
	_scale_labels.clear()
	for ing_name in (info.get("ingredients", {}) as Dictionary).keys():
		var nm := str(ing_name)
		var label := Label.new()
		panel_body.add_child(label)
		_scale_labels[nm] = label
		var h := HBoxContainer.new()
		var pour := Button.new()
		pour.text = "入れる（長押し）"
		pour.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		pour.button_down.connect(_start_pour.bind(nm))
		pour.button_up.connect(_stop_pour)
		h.add_child(pour)
		for delta in [1, -10]:
			var b := Button.new()
			b.text = "%+dg" % delta
			b.pressed.connect(_add_grams.bind(nm, delta))
			h.add_child(b)
		if cut_spec.has(nm):
			var cb := Button.new()
			cb.text = "切る（%s）" % cut_spec[nm]
			cb.pressed.connect(_open_cut.bind(nm, str(cut_spec[nm])))
			h.add_child(cb)
		panel_body.add_child(h)
		_update_scale(nm)
	_add_row_buttons([
		["量り終えた（コンロで火にかける）", close_panel],
		["やめる", _cancel_prep],
	])

func _start_prep(dish: String) -> void:
	GameState.start_prep(dish)
	_rebuild_panel()

func _cancel_prep() -> void:
	GameState.cancel_prep()
	_rebuild_panel()

func _start_pour(ing_name: String) -> void:
	_pouring = ing_name
	_pour_time = 0.0
	_pour_carry = 0.0

func _stop_pour() -> void:
	_pouring = ""

func _pour_step(delta: float) -> void:
	if _pouring == "" or GameState.prep.is_empty():
		_pouring = ""
		return
	_pour_time += delta
	# 傾けるほど勢いがつく。やる気が低いと手元がぶれる
	var rate := minf(200.0, 8.0 + _pour_time * _pour_time * 60.0)
	if GameState.mood < 25.0:
		rate *= randf_range(0.5, 2.0)
	_pour_carry += rate * delta
	var grams := int(_pour_carry)
	if grams > 0:
		_pour_carry -= grams
		_add_grams(_pouring, grams)

func _add_grams(ing_name: String, grams: int) -> void:
	GameState.add_amount(ing_name, grams)
	_update_scale(ing_name)

func _update_scale(ing_name: String) -> void:
	var label: Label = _scale_labels.get(ing_name)
	if label == null or not is_instance_valid(label) or GameState.prep.is_empty():
		return
	var info := GameData.dish_info(str(GameState.prep["dish"]))
	var have := "∞" if ing_name == "水" else "%dg" % int(GameState.carried.get(ing_name, 0))
	var cut_txt := ""
	var cuts: Dictionary = GameState.prep["cuts"]
	if cuts.has(ing_name):
		cut_txt = " ／ 切り %d点" % int(cuts[ing_name])
	label.text = "%s: %dg（レシピ %dg・手持ち %s%s）" % [
		ing_name, int(GameState.prep["amounts"].get(ing_name, 0)),
		int(info["ingredients"][ing_name]), have, cut_txt,
	]

## 食材をまな板に置いたら、切る画面を開く
func _on_cut_requested(ing_name: String) -> void:
	var style: Variant = GameData.dish_info(str(GameState.prep["dish"])).get("cut", {}).get(ing_name)
	if style == null:
		return
	_open_panel("prep", "調理台")
	_open_cut(ing_name, str(style))

func _open_cut(ing_name: String, style: String) -> void:
	_stop_pour()
	_clear_body()
	var board := CutBoard.new()
	board.setup(ing_name, style, GameState.mood < 25.0)
	board.chopped.connect(Sfx.play.bind("chop", -4.0))
	board.finished.connect(_on_cut_finished.bind(ing_name))
	panel_body.add_child(board)
	_add_text("白い線が包丁です。マウスで位置を決めてクリック。均等に切るほど良い出来になります。")
	_add_button("切り終える", board.finish)

func _on_cut_finished(score: float, ing_name: String) -> void:
	GameState.set_cut(ing_name, score)
	GameState.add_log("%sを切った（%d点）" % [ing_name, int(score)])
	_rebuild_panel()

func _build_pc_panel() -> void:
	var short := GameState.missing_for_orders()
	if not short.is_empty():
		var parts: Array[String] = []
		for ing in short.keys():
			parts.append("%s %dg" % [ing, short[ing]])
		_add_text("受けた注文に足りない物: " + "、".join(parts))
		_add_button("足りない食材をまとめて注文", func():
			GameState.buy_missing()
			_rebuild_panel()
		)
	_add_text("— 種を買う（12作物） —")
	for crop_name in GameData.crops.keys():
		var spec: Dictionary = GameData.crops[crop_name]
		var price := int(spec.get("seedPrice", 200))
		_add_button("種:%s（%s・%d時間後）" % [crop_name, GameData.format_yen(price), int(spec.get("seedHours", 2))], func():
			GameState.buy_seed(crop_name, 1)
			_rebuild_panel()
		)

	_add_text("— 食材を買う（500g・全%d種） —" % GameData.shop_items.size())
	for item in GameData.shop_items:
		var nm := str(item["name"])
		var p500 := int(round(float(item["price"]) * 5.0))
		_add_button("%s 500g（%s・%d時間後）" % [nm, GameData.format_yen(p500), int(item.get("hours", 1))], func():
			GameState.buy_online(nm, 500)
			_rebuild_panel()
		)

func _build_farm_panel() -> void:
	_add_text("植える作物: %s ／ 水・肥料の量: %s" % [_selected_crop, FarmSim.AMOUNTS[_selected_amount]["label"]])
	var crop_btns: Array = []
	for cname in GameData.crops.keys():
		var c := str(cname)
		var have := int(GameState.carried.get("種:" + c, 0))
		crop_btns.append(["%s(%d)" % [c, have], func(): _selected_crop = c; _rebuild_panel()])
		if crop_btns.size() == 4:
			_add_row_buttons(crop_btns)
			crop_btns = []
	if not crop_btns.is_empty():
		_add_row_buttons(crop_btns)

	_add_row_buttons([
		["少なめ", func(): _selected_amount = "small"; _rebuild_panel()],
		["普通", func(): _selected_amount = "normal"; _rebuild_panel()],
		["たっぷり", func(): _selected_amount = "large"; _rebuild_panel()],
	])

	for p in GameState.plots:
		var idx := int(p["id"])
		var crop := str(p["crop"])
		var pest_txt := "【害虫!】" if bool(p.get("pest", false)) else ""
		_add_text("区画%d: %s %s / 生育%d%% 水%d 養%d 草%d 健康%d" % [
			idx + 1,
			"空き" if crop == "" else crop,
			pest_txt,
			int(round(float(p["growth"]) * 100.0)),
			int(round(float(p["moisture"]))),
			int(round(float(p["nutrient"]))),
			int(round(float(p["weed"]))),
			int(round(float(p["health"]))),
		])
		var row: Array = []
		if crop == "":
			row.append(["植える", func(): GameState.plant_crop(idx, _selected_crop); _rebuild_panel()])
		elif float(p["growth"]) >= 1.0:
			row.append(["収穫", func(): GameState.harvest_plot(idx); _rebuild_panel()])
		row.append(["水やり", func(): GameState.water_plot(idx, _selected_amount); _rebuild_panel()])
		row.append(["追肥", func(): GameState.fertilize_plot(idx, _selected_amount); _rebuild_panel()])
		row.append(["除草", func(): GameState.weed_plot(idx); _rebuild_panel()])
		_add_row_buttons(row)

func _build_stall_panel() -> void:
	_add_text("— 出品中（%d件） —" % GameState.listings.size())
	if GameState.listings.is_empty():
		_add_text("なし")
	else:
		for l in GameState.listings:
			var lid := int(l["id"])
			var unit := "皿" if l["kind"] == "plate" else "%dg" % int(l["qty"])
			_add_button("%s（%s・%s）を取り下げる" % [l["name"], unit, GameData.format_yen(l["price"])], func():
				GameState.remove_listing(lid)
				_rebuild_panel()
			)

	_add_text("— 料理を出品 —")
	for pl in GameState.plates:
		var pid := int(pl["id"])
		_add_button("%s（出来%d）を 3,500円で出品" % [pl["dish"], int(pl["quality"])], func():
			GameState.list_plate_for_sale(pid, 3500)
			_rebuild_panel()
		)

	_add_text("— 食材を 100g 出品 —")
	for k in GameState.carried.keys():
		if str(k).begins_with("種:") or int(GameState.carried[k]) < 100:
			continue
		var nm := str(k)
		_add_button("%s 100g を出品（手持ち %dg）" % [nm, int(GameState.carried[nm])], func():
			GameState.list_ingredient_for_sale(nm, 100)
			_rebuild_panel()
		)

func _build_gas_panel() -> void:
	_add_text("燃料: %.1fL / 40L（1L=170円）" % GameState.fuel)
	_add_button("10L 給油する（5分）", func():
		GameState.refuel_step()
		_rebuild_panel()
	)
	_add_button("ロードサービス（8,000円・2時間・+10L）", func():
		GameState.call_road_service()
		_rebuild_panel()
	)

func _build_food_shop_panel(shop_name: String, items: Array) -> void:
	_add_text("%sで軽食・弁当を買って食べます（10分経過）。" % shop_name)
	for it in items:
		var nm := str(it[0])
		var cost := int(it[1])
		var hg := float(it[2])
		var mg := float(it[3])
		_add_button("%s（%s / 空腹+%d やる気+%d）" % [nm, GameData.format_yen(cost), int(hg), int(mg)], func():
			GameState.buy_and_eat(nm, cost, hg, mg)
			_rebuild_panel()
		)
	_build_store_goods("supermarket" if shop_name == "スーパー" else "convenience")

## 町の店の材料棚。受けた注文に足りない物はまとめて買える
func _build_store_goods(store_id: String) -> void:
	var items := GameState.store_items(store_id)
	_add_text("— 材料を買う（500g・手荷物になる） —")
	var short := GameState.missing_for_orders()
	var here: Array = short.keys().filter(func(n): return items.has(n))
	if not here.is_empty():
		_add_button("足りない食材をここで買う（%s）" % "、".join(here), func():
			for ing in here:
				GameState.buy_at_store(store_id, ing, int(ceil(float(short[ing]) / 100.0)) * 100)
			_rebuild_panel()
		)
	for nm in items:
		_add_button("%s 500g（%s・店に %dg・手持ち %dg）" % [nm, GameData.format_yen(GameState.store_price(store_id, nm, 500)), int(GameState.stock.get(nm, 0)), int(GameState.carried.get(nm, 0))], func():
			GameState.buy_at_store(store_id, nm, 500)
			_rebuild_panel()
		)

func _build_farm_stand_panel() -> void:
	_add_text("農産物直売所：野菜を買えます。持ってきた食材は通販の 8 割で買い取ってもらえます。")
	var any := false
	for k in GameState.carried.keys():
		if str(k).begins_with("種:") or int(GameState.carried[k]) < 100:
			continue
		any = true
		var nm := str(k)
		var item: Dictionary = GameData.shop_by_name.get(nm, {})
		var earn := int(round(float(item.get("price", 150)) * GameState.FARM_STAND_BUY_RATE))
		_add_button("%s 100g を出荷（+%s / 手持ち %dg）" % [nm, GameData.format_yen(earn), int(GameState.carried[nm])], func():
			GameState.sell_to_farm_stand(nm, 100)
			_rebuild_panel()
		)
	if not any:
		_add_text("手荷物に出荷できる食材（100g 以上）がありません。冷蔵庫や蔵から持ってきます。")
	_build_store_goods("farm_stand")

func _build_fish_market_panel() -> void:
	_add_text("海辺の魚市場：魚介類を通販の 8 割で仕入れられます（10 分経過・手荷物になる）。")
	for nm in ["白身魚", "鮭", "エビ", "イカ", "イワシ", "アンチョビ"]:
		var item: Dictionary = GameData.shop_by_name.get(nm, {})
		if item.is_empty():
			continue
		var cost := int(round(float(item.get("price", 300)) * 0.8 * 3.0))
		_add_button("%s 300g（%s）" % [nm, GameData.format_yen(cost)], func():
			GameState.buy_fish_market(nm, 300)
			_rebuild_panel()
		)

func _build_rival_panel() -> void:
	var my_rep := int(round(GameState.reputation))
	var rival_rep := 58
	_add_text("競合レストラン（東側）\n相手の評判（推定）: %d\n自店「一膳食堂」の評判: %d\n差: %+d" % [rival_rep, my_rep, my_rep - rival_rep])
	if my_rep >= rival_rep:
		_add_text("評判でリードしています！口コミの星を維持しましょう。")
	else:
		_add_text("もう少しで追いつきます。注文の要望に応えて評判を上げましょう。")

func _build_phone_panel() -> void:
	if not GameState.ringing.is_empty():
		_add_text("着信中です！注文を受けますか？")
		_add_button("電話に出る", func():
			GameState.answer_phone()
			_rebuild_panel()
		)
	else:
		_add_text("着信はありません（9:00〜22:00 に鳴ります）。")
	_add_button("30分待つ", func():
		GameState.advance(30)
		_rebuild_panel()
	)

var _step_label: Label

func _refresh() -> void:
	var lines: Array[String] = [
		"%s　%s%s" % [GameState.fmt_time(), GameData.weather_label(GameState.weather), "（畑）" if GameState.location == "farm" else ""],
		"%s　評判 %d" % [GameData.format_yen(GameState.money), int(round(GameState.reputation))],
		"空腹 %d　やる気 %d" % [int(round(GameState.hunger)), int(round(GameState.mood))],
	]
	# 燃料と予報は、必要になる場面だけ出す
	if GameState.location == "farm" or GameState.fuel < 12.0:
		lines.append("燃料 %.1fL　明日の予報 %s" % [GameState.fuel, GameData.weather_label(GameState.weather_forecast)])
	if not GameState.ringing.is_empty():
		lines.append("☎ 電話が鳴っている")
	status_label.text = "\n".join(lines)
	_step_label.text = GameState.next_step() if GameState.running else ""

	var r: Array[String] = []
	for o in GameState.accepted:
		r.append("受注　%s　%s" % ["、".join(o["dishes"]), GameData.format_yen(o["price"])])
	if not GameState.incoming.is_empty():
		r.append("注文ボードに %d 件" % GameState.incoming.size())
	for pl in GameState.plates:
		r.append("皿　%s（出来 %d）" % [pl["dish"], int(pl["quality"])])
	if not GameState.pan.is_empty():
		r.append("火にかけ中　%s" % GameState.pan["dish"])
	if not GameState.carried.is_empty():
		var bags: Array = GameState.carried.keys().map(func(k): return GameState.amount_text(k, int(GameState.carried[k])))
		r.append("手荷物　%s" % "、".join(bags))
	if not GameState.deliveries.is_empty():
		r.append("配達待ち %d 件" % GameState.deliveries.size())
	if not GameState.reviews.is_empty():
		var rv: Dictionary = GameState.reviews.back()
		r.append("口コミ ★%d　%s" % [int(rv["stars"]), rv["text"]])
	right_label.text = "\n".join(r)
	($TopRight as Control).visible = not r.is_empty()
	($TopRight as Control).reset_size()

	var recent: Array[String] = []
	for i in range(maxi(0, GameState.logs.size() - 3), GameState.logs.size()):
		recent.append(GameState.logs[i])
	log_label.text = "\n".join(recent)
