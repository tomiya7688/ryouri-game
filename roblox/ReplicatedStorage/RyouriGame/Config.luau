--!strict
-- Config.luau
-- Mirror of shared/data/config.json plus weather definitions from src/game/farm.js.

local Config = {
	DAY = 1440,
	startDay = 1,
	wakeMinute = 360,
	walkInStart = 540,
	walkInEnd = 1020,
	phoneStart = 540,
	phoneEnd = 1320,
	dinnerMinute = 1020,
	serviceEndMinute = 1260,
	orderDueMinute = 1020,
	gameMinutesPerRealSecond = 3,
	startMoney = 3000000,

	shop = {
		name = "一膳食堂",
		startReputation = 50,
		priceMin = 30000,
		priceMax = 100000,
		priceStep = 5000,
	},

	fixedCosts = {
		rentPerDay = 10000,
		utilitiesPerDay = 3000,
		waterPerDay = 1000,
		gasPerCookMinute = 15,
		waterPerWatering = 20,
	},

	reputation = {
		good = 3,
		qualityBonus = 1,
		qualityBonusMin = 80,
		bonus = 2,
		ok = 1,
		overEaten = -2,
		underFed = -5,
		declined = -2,
		failed = -10,
		refused = -10,
	},

	meal = {
		kcalTarget = 650,
		goodLow = 0.9,
		goodHigh = 1.1,
		okLow = 0.75,
		okHigh = 1.25,
		refuseLow = 0.5,
		refuseHigh = 1.5,
		underPayFactor = 0.7,
	},

	orders = {
		walkInPerHour = 0.25,
		phonePerHour = 0.15,
		phoneWaitMinutes = 60,
		maxIncoming = 8,
		dailyDemand = {
			{ factor = 0, weight = 0.15 },
			{ factor = 0.6, weight = 0.22 },
			{ factor = 1, weight = 0.33 },
			{ factor = 1.5, weight = 0.2 },
			{ factor = 2.5, weight = 0.1 },
		},
	},

	car = {
		driveMinutes = 30,
		fuelPerDrive = 6,
		tankLiters = 40,
		startLiters = 30,
		gasPricePerLiter = 170,
		refuelLitersPerStep = 10,
		refuelMinutesPerStep = 5,
		roadServiceFee = 8000,
		roadServiceMinutes = 120,
		roadServiceLiters = 10,
	},

	stall = {
		baseMultiplier = 1.3,
	},

	walkers = {
		stallSec = 30,
		walkSpeedMin = 0.8,
		walkSpeedMax = 1.6,
	},

	weatherOrder = { "sunny", "cloudy", "rain", "hot" },
	weathers = {
		sunny = { label = "晴れ", weight = 45, moist = -20, temp = 26 },
		cloudy = { label = "曇り", weight = 25, moist = -8, temp = 20 },
		rain = { label = "雨", weight = 20, moist = 40, temp = 16 },
		hot = { label = "猛暑", weight = 10, moist = -32, temp = 35 },
	},
	forecastHit = 0.7,
	forecastMiss = {
		sunny = { "cloudy", "hot" },
		cloudy = { "sunny", "rain" },
		rain = { "cloudy" },
		hot = { "sunny" },
	},
}

return Config
