extends CharacterBody3D
## 一人称プレイヤー（WASD 移動・マウス視点・E で操作・T で 30 分待つ・Esc でカーソル解除）。

signal interact_requested(target_id: String, target_label: String)

@export var speed: float = 4.6
@export var mouse_sensitivity: float = 0.0022

@onready var camera: Camera3D = $Camera3D
@onready var ray: RayCast3D = $Camera3D/RayCast3D

var ui_open: bool = false
var current_target_id: String = ""
var current_target_label: String = ""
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

	if not ui_open and event.is_action_pressed("interact") and current_target_id != "":
		interact_requested.emit(current_target_id, current_target_label)
	elif not ui_open and event.is_action_pressed("wait_time"):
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
	_update_target()

func _update_target() -> void:
	current_target_id = ""
	current_target_label = ""
	if ray and ray.is_colliding():
		var col := ray.get_collider()
		if col is Node and col.has_meta("interact_id"):
			current_target_id = str(col.get_meta("interact_id"))
			current_target_label = str(col.get_meta("interact_label"))
