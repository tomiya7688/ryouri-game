--!strict
-- GameServer.server.luau
-- Minimal game loop & ProximityPrompt handler for the Roblox prototype of 一膳食堂.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Workspace = game:GetService("Workspace")

local RyouriGame = ReplicatedStorage:WaitForChild("RyouriGame")
local Config = require(RyouriGame:WaitForChild("Config"))
local Data = require(RyouriGame:WaitForChild("Data"))
local GameLogic = require(RyouriGame:WaitForChild("GameLogic"))

local function ensureRemoteEvent(name: string): RemoteEvent
	local existing = RyouriGame:FindFirstChild(name)
	if existing and existing:IsA("RemoteEvent") then
		return existing
	end
	local ev = Instance.new("RemoteEvent")
	ev.Name = name
	ev.Parent = RyouriGame
	return ev
end

local hudEvent = ensureRemoteEvent("HUDUpdate")
local toastEvent = ensureRemoteEvent("ToastEvent")

math.randomseed(os.time())

local initialForecast = GameLogic.rollWeatherForecast()

local state = {
	now = (Config.startDay - 1) * Config.DAY + Config.wakeMinute,
	money = Config.startMoney,
	reputation = Config.shop.startReputation,
	weather = GameLogic.randomWeather(),
	weatherForecast = initialForecast.forecast,
	nextWeather = initialForecast.actual,
	demand = GameLogic.rollDemand(),
	acceptedOrders = {},
	nextOrderId = 1,
}

local function weatherLabel(key: string): string
	local info = Config.weathers[key]
	return info and info.label or key
end

local function makeSnapshot()
	return {
		day = GameLogic.dayOf(state.now),
		minute = GameLogic.minuteOf(state.now),
		timeText = GameLogic.fmtTime(state.now),
		money = state.money,
		moneyText = GameLogic.yen(state.money),
		reputation = state.reputation,
		weather = state.weather,
		weatherLabel = weatherLabel(state.weather),
		forecast = state.weatherForecast,
		forecastLabel = weatherLabel(state.weatherForecast),
		demand = state.demand,
		acceptedCount = #state.acceptedOrders,
	}
end

local function applyPlayerAttributes(player: Player, snap)
	player:SetAttribute("Day", snap.day)
	player:SetAttribute("Minute", snap.minute)
	player:SetAttribute("TimeText", snap.timeText)
	player:SetAttribute("Money", snap.money)
	player:SetAttribute("Reputation", snap.reputation)
	player:SetAttribute("Weather", snap.weather)
	player:SetAttribute("WeatherLabel", snap.weatherLabel)
	player:SetAttribute("Forecast", snap.forecast)
	player:SetAttribute("ForecastLabel", snap.forecastLabel)
	player:SetAttribute("Demand", snap.demand)
	player:SetAttribute("AcceptedOrders", snap.acceptedCount)
end

local function broadcastHUD()
	local snap = makeSnapshot()
	for _, player in ipairs(Players:GetPlayers()) do
		applyPlayerAttributes(player, snap)
		hudEvent:FireClient(player, snap)
	end
end

local function sendToast(player: Player, msg: string)
	print(string.format("[%s] %s: %s", GameLogic.fmtTime(state.now), player.Name, msg))
	toastEvent:FireClient(player, msg)
end

local function advanceDay()
	state.weather = state.nextWeather
	local nextForecast = GameLogic.rollWeatherForecast()
	state.weatherForecast = nextForecast.forecast
	state.nextWeather = nextForecast.actual
	state.demand = GameLogic.rollDemand()
	local msg = string.format(
		"新しい朝です（%s / 明日の予報: %s）",
		weatherLabel(state.weather),
		weatherLabel(state.weatherForecast)
	)
	for _, player in ipairs(Players:GetPlayers()) do
		sendToast(player, msg)
	end
end

local function acceptTestOrder(player: Player)
	local dishIndex = ((state.nextOrderId - 1) % #Data.Dishes) + 1
	local dish = Data.Dishes[dishIndex]
	local price = GameLogic.suggestedPrice({ dish.name })
	local kcal = GameLogic.standardKcal(dish.name)
	local req = GameLogic.rollFlavorRequest()
	local order = {
		id = state.nextOrderId,
		dishes = { dish.name },
		kcal = kcal,
		price = price,
		request = req,
	}
	state.nextOrderId += 1
	table.insert(state.acceptedOrders, order)

	local reqText = req and (" / 要望: " .. req.label) or ""
	sendToast(
		player,
		string.format("注文#%dを受付: %s（目安 %dkcal / %s）%s", order.id, dish.name, kcal, GameLogic.yen(price), reqText)
	)
	broadcastHUD()
end

local function bindPrompt(station: Instance?, stationId: string)
	if not station then
		return
	end
	local prompt = station:FindFirstChildWhichIsA("ProximityPrompt", true)
	if not prompt then
		return
	end
	prompt.Triggered:Connect(function(player: Player)
		if stationId == "Stove" then
			local count = #state.acceptedOrders
			if count > 0 then
				sendToast(player, string.format("コンロ: 受付済み注文が %d 件あります（調理ミニゲームは次マイルストーン）", count))
			else
				sendToast(player, "コンロ: まだ注文がありません。注文ボードで注文を受けてください")
			end
		elseif stationId == "OrderBoard" then
			acceptTestOrder(player)
		elseif stationId == "PC" then
			sendToast(player, string.format("PC（仕入れ）: 所持金 %s / 評判 %d（仕入れUIは次マイルストーン）", GameLogic.yen(state.money), state.reputation))
		elseif stationId == "Phone" then
			local m = GameLogic.minuteOf(state.now)
			local open = m >= Config.phoneStart and m < Config.phoneEnd
			sendToast(player, open and "電話: 営業時間内（09:00〜22:00）。着信待ち..." or "電話: 現在は受付時間外です（09:00〜22:00）")
		elseif stationId == "BackStall" then
			sendToast(player, string.format("裏手の直売所: 基本倍率 %.1fx（出品UIは次マイルストーン）", Config.stall.baseMultiplier))
		end
	end)
end

local function bindShopPrompts()
	local shop = Workspace:FindFirstChild("Shop")
	if not shop then
		warn("[RyouriGame] Workspace.Shop not found")
		return
	end
	for _, name in ipairs({ "Stove", "OrderBoard", "PC", "Phone", "BackStall" }) do
		bindPrompt(shop:FindFirstChild(name), name)
	end
end

Players.PlayerAdded:Connect(function(player: Player)
	local snap = makeSnapshot()
	applyPlayerAttributes(player, snap)
	task.defer(function()
		hudEvent:FireClient(player, snap)
		toastEvent:FireClient(player, "一膳食堂へようこそ！注文ボードでテスト注文を受けられます。")
	end)
end)

for _, player in ipairs(Players:GetPlayers()) do
	applyPlayerAttributes(player, makeSnapshot())
end

bindShopPrompts()
broadcastHUD()

-- Main simulation clock loop
task.spawn(function()
	while true do
		task.wait(1)
		local prevDay = GameLogic.dayOf(state.now)
		state.now += Config.gameMinutesPerRealSecond
		local currDay = GameLogic.dayOf(state.now)
		if currDay > prevDay then
			advanceDay()
		end
		broadcastHUD()
	end
end)
