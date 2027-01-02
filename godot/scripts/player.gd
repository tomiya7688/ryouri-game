extends CharacterBody3D
## 一人称プレイヤー（WASD 移動・マウス視点・E で操作・G で掴む/置く・T で 30 分待つ・Esc で解除）。

signal interact_requested(target_id: String, target_label: String)
signal grabbed(body: RigidBody3D)
signal released(body: RigidBody3D, target: Object)

@export var speed: float = 4.6
@export var mouse_sensitivity: float = 0.0022

@onready var camera: Camera3D = $Camera3D
@onready var ray: RayCast3D = $Camera3D/RayCast3D

var ui_open: bool = false
var current_target_id: String = ""
var current_target_label: String = ""
var held_body: RigidBody3D = null
var held_label: String = ""
var _gravity: float = 9.8

func _ready() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func set_ui_open(open: bool) -> void:
	ui_open = open
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if open else Input.MOUSE_MODE_CAPTURED

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		if ui_open:
			interact_requested.emit("__close__", "")
		else:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		return

	if event is InputEventMouseButton and event.pressed and not ui_open:
		if Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
			return

	if event is InputEventMouseMotion and not ui_open and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		rotate_y(-event.relative.x * mouse_sensitivity)
		camera.rotate_x(-event.relative.y * mouse_sensitivity)
		camera.rotation.x = clamp(camera.rotation.x, deg_to_rad(-80.0), deg_to_rad(80.0))

	if not ui_open and event.is_action_pressed("grab"):
		_toggle_grab()
	elif not ui_open and event.is_action_pressed("interact") and current_target_id != "":
		if GameState.mood < 25.0 and randf() < 0.25:
			GameState.add_log("やる気が出ない…体が動かなかった（何か食べよう）")
			GameState.state_changed.emit()
			return
		interact_requested.emit(current_target_id, current_target_label)
	elif not ui_open and GameState.running and event.is_action_pressed("wait_time"):
		GameState.advance(30)

func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y -= _gravity * delta
	else:
		velocity.y = 0.0

	if not ui_open:
		var input_dir := Input.get_vector("move_left", "move_right", "move_forward", "move_backward")
		var dir := (transform.basis * Vector3(input_dir.x, 0.0, input_dir.y)).normalized()
		var mood_factor := 0.65 if GameState.mood < 25.0 else 1.0
		velocity.x = dir.x * speed * mood_factor
		velocity.z = dir.z * speed * mood_factor
	else:
		velocity.x = 0.0
		velocity.z = 0.0

	move_and_slide()
	_update_held(delta)
	_update_target()

func _toggle_grab() -> void:
	if held_body != null:
		var body := held_body
		ray.force_raycast_update()
		var target: Object = ray.get_collider() if ray.is_colliding() else null
		ray.remove_exception(body)
		body.freeze = false
		body.gravity_scale = 1.0
		body.linear_velocity = (-camera.global_transform.basis.z) * 1.4
		held_body = null
		held_label = ""
		released.emit(body, target)
		return
	ray.force_raycast_update()
	if ray and ray.is_colliding():
		var col := ray.get_collider()
		if col is RigidBody3D and col.has_meta("grabbable"):
			held_body = col
			held_label = str(col.get_meta("grab_label", "物"))
			held_body.freeze = true
			held_body.gravity_scale = 0.0
			ray.add_exception(held_body)
			grabbed.emit(held_body)

func _update_held(_delta: float) -> void:
	if held_body == null:
		return
	var target_pos := camera.global_position + (-camera.global_transform.basis.z) * 1.45 + Vector3(0, -0.18, 0)
	held_body.global_position = target_pos
	held_body.rotation = Vector3(0, rotation.y, 0)

func _update_target() -> void:
	current_target_id = ""
	current_target_label = ""
	var col: Object = ray.get_collider() if ray and ray.is_colliding() else null
	if col is Node and col.has_meta("interact_id") and held_body == null:
		current_target_id = str(col.get_meta("interact_id"))
		current_target_label = str(col.get_meta("interact_label"))
		if col.has_meta("grabbable"):
			current_target_label += " ／ [G] 掴む"
	elif held_body != null:
		current_target_label = "[G] %s を%s" % [held_label, _place_hint(col)]
	elif col is RigidBody3D and col.has_meta("grabbable"):
		current_target_label = "[G] %s を掴む" % str(col.get_meta("grab_label", "物"))

func _place_hint(col: Object) -> String:
	if not (col is Node):
		return "置く"
	var id := str((col as Node).get_meta("interact_id", ""))
	if str(held_body.name) in KitchenHands.VESSELS:
		if id == "stove":
			return "コンロに置く"
		if str((col as Node).name) == "Plate":
			return "傾けて盛る"
	elif held_body.has_meta("ingredient") and id == "prep":
		return "まな板に置く"
	return "置く"
