--!strict
-- HUDClient.client.luau
-- Updates top-left RyouriHUD from ReplicatedStorage.RyouriGame.HUDUpdate and displays toast messages.

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local gui = script.Parent :: ScreenGui
local card = gui:WaitForChild("StatusCard") :: Frame
local timeLabel = card:WaitForChild("TimeLabel") :: TextLabel
local weatherLabel = card:WaitForChild("WeatherLabel") :: TextLabel
local moneyLabel = card:WaitForChild("MoneyLabel") :: TextLabel
local repLabel = card:WaitForChild("RepLabel") :: TextLabel
local orderLabel = card:WaitForChild("OrderLabel") :: TextLabel
local toastFrame = gui:WaitForChild("ToastFrame") :: Frame
local toastLabel = toastFrame:WaitForChild("ToastLabel") :: TextLabel

local ryouriGame = ReplicatedStorage:WaitForChild("RyouriGame")
local hudEvent = ryouriGame:WaitForChild("HUDUpdate") :: RemoteEvent
local toastEvent = ryouriGame:WaitForChild("ToastEvent") :: RemoteEvent

local toastToken = 0

local function updateHUD(snap)
	timeLabel.Text = snap.timeText or "1日目 06:00"
	weatherLabel.Text = string.format("天気: %s / 明日: %s", snap.weatherLabel or "晴れ", snap.forecastLabel or "曇り")
	moneyLabel.Text = string.format("所持金: %s", snap.moneyText or "3,000,000円")
	repLabel.Text = string.format("評判: %d / 100", snap.reputation or 50)
	orderLabel.Text = string.format("受付注文: %d件", snap.acceptedCount or 0)
end

local function showToast(msg: string)
	toastToken += 1
	local myToken = toastToken
	toastLabel.Text = msg
	toastFrame.Visible = true
	toastFrame.BackgroundTransparency = 0.15
	toastLabel.TextTransparency = 0

	task.delay(3.5, function()
		if toastToken ~= myToken then
			return
		end
		local t1 = TweenService:Create(toastFrame, TweenInfo.new(0.4), { BackgroundTransparency = 1 })
		local t2 = TweenService:Create(toastLabel, TweenInfo.new(0.4), { TextTransparency = 1 })
		t1:Play()
		t2:Play()
		t1.Completed:Wait()
		if toastToken == myToken then
			toastFrame.Visible = false
		end
	end)
end

hudEvent.OnClientEvent:Connect(updateHUD)
toastEvent.OnClientEvent:Connect(showToast)
