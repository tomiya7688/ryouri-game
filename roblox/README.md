# ryouri-game — Roblox Studio Prototype

Parallel Roblox Studio prototype of **一膳食堂** (`ryouri-game`), synced from `shared/data/` and mirrored here as Luau source files.

## Studio Hierarchy (`Place1`)

- `ReplicatedStorage/RyouriGame/`
  - `Config` (`ModuleScript`) — time, money, reputation, fixedCosts, meal, orders, car, stall, weather constants
  - `Data` (`ModuleScript`) — all 12 crops, full ingredient table, 16 representative world dishes
  - `GameLogic` (`ModuleScript`) — pure Luau helpers (`suggestedPrice`, `judgeMeal`, `rollWeatherForecast`, `rollDemand`, `tasteFit`, `reviewComment`, etc.)
- `ServerScriptService/RyouriGame/`
  - `GameServer` (`Script`) — starts Day 1 06:00, ¥3,000,000, reputation 50, weather/forecast loop, player attribute replication, and `ProximityPrompt` handlers
- `Workspace/Shop/` (`Folder`)
  - Blockout of 一膳食堂: floor, warm wooden walls/roof, glass front/entrance, kitchen counter, `Stove`, `Fridge`, `OrderBoard`, `PC`, `Phone`, `BackStall`, front sidewalk, road strip, street lamp, and signage
  - `ProximityPrompt` interactions on `Stove`, `OrderBoard`, `PC`, `Phone`, `BackStall`
- `StarterGui/RyouriHUD/` (`ScreenGui`)
  - Top-left HUD card showing time, weather/tomorrow forecast, money, reputation, and accepted order count
  - Bottom-center toast notification banner
  - `HUDClient` (`LocalScript`)

## Mirror Layout

```
roblox/
├── ReplicatedStorage/RyouriGame/
│   ├── Config.luau
│   ├── Data.luau
│   └── GameLogic.luau
├── ServerScriptService/RyouriGame/
│   └── GameServer.server.luau
├── StarterGui/RyouriHUD/
│   └── HUDClient.client.luau
└── README.md
```

## Suggested Next Milestone

1. Interactive Order Board UI (accept/decline, price slider, customer flavor request preview).
2. Cooking & cutting station loop (pot/pan timers, salt ratio, char tracking, plating into `plates`).
3. PC ingredient ordering & delivery arrival timer.
4. Farm area (`Workspace/Farm`) with 12 crop plots using `Data.Crops` and daily weather ticks.
5. Persistent DataStore save/load (optional once core loop is fun).
