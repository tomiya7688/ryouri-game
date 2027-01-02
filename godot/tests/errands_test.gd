extends SceneTree

# 車・給油・買い物と食事・魚市場・裏手の直売・電話の試験

var _fail := 0

func _check(ok: bool, msg: String) -> void:
	print(("PASS: " if ok else "FAIL: ") + msg)
	if not ok:
		_fail += 1

func _initialize() -> void:
	await process_frame
	var GS: Node = root.get_node("/root/GameState")
	GS.set_process(false)
	GS.rng.seed = 11

	var fuel: float = GS.fuel
	_check(GS.drive_toggle() and GS.location == "farm" and GS.fuel < fuel, "車で畑へ行くとガソリンが減る")
	GS.fuel = 1.0
	_check(not GS.drive_toggle() and GS.location == "farm", "ガソリンが足りないと移動できない")
	var money: int = GS.money
	_check(GS.refuel_step() and GS.fuel > 1.0 and GS.money < money, "給油すると燃料が増えて代金がかかる")
	GS.fuel = 0.0
	money = GS.money
	_check(GS.call_road_service() and GS.fuel > 0.0 and GS.money < money, "ロードサービスで動けるようになる")
	_check(GS.drive_toggle() and GS.location == "shop", "店に戻れる")

	GS.hunger = 20.0
	GS.mood = 20.0
	money = GS.money
	_check(GS.buy_and_eat("幕の内弁当", 580, 56.0, 14.0) and GS.hunger > 60.0 and GS.mood > 25.0 and GS.money == money - 580, "買って食べると空腹とやる気が戻る")

	GS.stock["鮭"] = 0
	_check(GS.buy_fish_market("鮭", 300) and int(GS.stock["鮭"]) == 0 and int(GS.carried["鮭"]) == 300, "魚市場で仕入れた魚は手荷物になる")
	_check(GS.storage_of("鮭") == "fridge" and GS.storage_of("米") == "kura" and GS.storage_of("種:トマト") == "kura", "魚は冷蔵庫、米と種は蔵")
	GS.put_away("kura")
	_check(int(GS.stock["鮭"]) == 0, "蔵には魚をしまえない")
	GS.put_away("fridge")
	_check(int(GS.stock["鮭"]) == 300, "冷蔵庫にしまうと魚が在庫に入る")
	_check(not GS.list_ingredient_for_sale("鮭", 100), "冷蔵庫の中の物は出品できない")
	_check(GS.take_out("鮭", 300) == 300 and int(GS.stock["鮭"]) == 0, "取り出すと手荷物になる")

	_check(GS.list_ingredient_for_sale("鮭", 100) and int(GS.carried["鮭"]) == 200, "裏手の直売に出品できる")
	money = GS.money
	var guard := 0
	while not GS.listings.is_empty() and guard < 200:
		GS._hourly_stall_sales()
		guard += 1
	_check(GS.listings.is_empty() and GS.money > money, "直売が売れて代金が入る")

	# 町の店で材料を買う（その場で在庫に入る。品ぞろえと値段は店ごと）
	for shop in ["convenience", "supermarket", "farm_stand"]:
		var items: Array = GS.store_items(shop)
		_check(not items.is_empty(), "%s に材料の品ぞろえがある" % shop)
		var nm := str(items[0])
		GS.stock[nm] = 0
		money = GS.money
		var before: int = GS.now
		_check(GS.buy_at_store(shop, nm, 500) and int(GS.carried.get(nm, 0)) == 500 and int(GS.stock[nm]) == 0 and GS.money == money - GS.store_price(shop, nm, 500) and GS.now > before, "%s で %s を買うと手荷物になる（在庫には入らない）" % [shop, nm])
		GS.put_away(GS.storage_of(nm))
		_check(int(GS.stock[nm]) == 500 and not GS.carried.has(nm), "%s で買った %s はしまうと在庫に入る" % [shop, nm])
	_check(GS.store_price("convenience", "卵", 100) > GS.store_price("supermarket", "卵", 100), "コンビニはスーパーより高い")
	_check(not GS.buy_at_store("convenience", "羊の内臓", 500), "置いていない品は買えない")

	# 通販は配達の人が店に届けに来る。留守の分は戻ってから
	GS.carried = {}
	GS.deliveries.clear()
	var eggs := int(GS.stock.get("卵", 0))
	GS.buy_online("卵", 100)
	GS.fuel = 30.0
	GS.drive_toggle()
	GS.advance(120)
	_check(not GS.is_courier_waiting() and not GS.receive_delivery(), "畑にいる間は受け取れない")
	GS.drive_toggle()
	GS.advance(1)
	_check(GS.is_courier_waiting() and "配達の人" in GS.next_step(), "店に戻ると届けに来る")
	_check(GS.receive_delivery() and int(GS.carried.get("卵", 0)) == 100 and int(GS.stock.get("卵", 0)) == eggs, "受け取ると手荷物になる（在庫には入らない）")

	GS.incoming.clear()
	GS.ringing = {"at": GS.now}
	_check(GS.answer_phone() and GS.incoming.size() == 1, "電話に出ると注文が入る")
	var rep: float = GS.reputation
	GS.decline_order(int(GS.incoming[0]["id"]))
	_check(GS.incoming.is_empty() and GS.reputation < rep, "断ると評判が下がる")

	print("RESULT: %s（失敗 %d 件）" % ["OK" if _fail == 0 else "NG", _fail])
	quit(0 if _fail == 0 else 1)
