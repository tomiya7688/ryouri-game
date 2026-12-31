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
var _cook_heat: float = CookingSim.DEFAULT_HEAT
var _selected_crop: String = "トマト"
var _selected_amount: String = "normal"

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
	var heat_name := "弱火" if _cook_heat < 0.45 else ("中火" if _cook_heat < 0.72 else "強火")
	_add_text("現在の火加減: %s (%.2f)" % [heat_name, _cook_heat])
	_add_row_buttons([
		["弱火 (0.35)", func(): _cook_heat = 0.35; _rebuild_panel()],
		["中火 (0.55)", func(): _cook_heat = 0.55; _rebuild_panel()],
		["強火 (0.85)", func(): _cook_heat = 0.85; _rebuild_panel()],
	])

	if not GameState.plates.is_empty():
		_add_text("— 調理済み料理（自分で食べる） —")
		for pl in GameState.plates:
			var pid := int(pl["id"])
			_add_button("%s（出来%d）を食べる" % [pl["dish"], int(pl["quality"])], func():
				GameState.eat_plate(pid)
				_rebuild_panel()
			)

	_add_text("— 料理を作る（全%d品） —" % GameData.dishes.size())
	for d in GameData.dishes:
		var dn := str(d["name"])
		var chk := GameState.can_cook(dn)
		var ok := bool(chk.get("ok", false))
		var suffix := "✓ 作れる" if ok else "不足: " + "、".join(chk.get("missing", []))
		_add_button("%s（%s・%d分） [%s]" % [dn, d.get("origin", ""), int(d.get("cookMinutes", 30)), suffix], func():
			var res := GameState.cook_dish(dn, _cook_heat)
			if not res.get("ok", false):
				GameState.add_log("調理不可: %s" % res.get("msg", ""))
			_rebuild_panel()
		)

func _build_pc_panel() -> void:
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
		var have := int(GameState.stock.get("種:" + c, 0))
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
	for k in GameState.stock.keys():
		if str(k).begins_with("種:") or int(GameState.stock[k]) < 100:
			continue
		var nm := str(k)
		_add_button("%s 100g を出品（在庫 %dg）" % [nm, int(GameState.stock[nm])], func():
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

func _build_farm_stand_panel() -> void:
	_add_text("農産物直売所：在庫食材をその場で買い取ってもらえます（通販基準の 1.1 倍）。")
	var any := false
	for k in GameState.stock.keys():
		if str(k).begins_with("種:") or int(GameState.stock[k]) < 100:
			continue
		any = true
		var nm := str(k)
		var item: Dictionary = GameData.shop_by_name.get(nm, {})
		var earn := int(round(float(item.get("price", 150)) * 1.1))
		_add_button("%s 100g を出荷（+%s / 在庫 %dg）" % [nm, GameData.format_yen(earn), int(GameState.stock[nm])], func():
			GameState.sell_to_farm_stand(nm, 100)
			_rebuild_panel()
		)
	if not any:
		_add_text("出荷できる食材（100g 以上）がありません。")

func _build_fish_market_panel() -> void:
	_add_text("海辺の魚市場：魚介類を通販の 8 割で即仕入れできます（10 分経過）。")
	for nm in ["白身魚", "鮭", "エビ", "イカ", "イワシ", "アンチョビ"]:
		var item: Dictionary = GameData.shop_by_name.get(nm, {})
		if item.is_empty():
			continue
		var cost := int(round(float(item.get("price", 300)) * 0.8 * 3.0))
		_add_button("%s 300g（%s・即入手）" % [nm, GameData.format_yen(cost)], func():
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

func _refresh() -> void:
	var ring_txt := " 【着信中!】" if not GameState.ringing.is_empty() else ""
	status_label.text = "%s%s\n%s ／ 天気: %s（明日予報: %s）\n所持金: %s ／ 評判: %d\n燃料: %.1fL ／ 空腹: %d ／ やる気: %d" % [
		GameState.fmt_time(),
		ring_txt,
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
	r_lines.append("【注文ボード】%d / 【配送中】%d / 【直売】%d" % [
		GameState.incoming.size(),
		GameState.deliveries.size(),
		GameState.listings.size(),
	])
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
