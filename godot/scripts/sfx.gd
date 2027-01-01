extends Node
## 効果音と曲。外部の音源は使わず、起動時に波形を作る。M キーで消音。

const RATE := 22050

var _streams: Dictionary = {}
var _players: Array[AudioStreamPlayer] = []
var _sizzle: AudioStreamPlayer
var _music: AudioStreamPlayer
var muted := false
var _next := 0

func _ready() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 5
	_streams["bell"] = _tones([[1568.0, 0.0], [1175.0, 0.16]], 0.8, 5.0)
	_streams["phone"] = _phone()
	_streams["coin"] = _tones([[988.0, 0.0], [1319.0, 0.08], [1976.0, 0.16]], 0.6, 7.0)
	_streams["sad"] = _tones([[392.0, 0.0], [311.0, 0.2]], 0.7, 4.0)
	_streams["chop"] = _noise(rng, 0.09, 45.0, 0.35)
	_streams["engine"] = _engine(rng)
	for i in 5:
		var p := AudioStreamPlayer.new()
		add_child(p)
		_players.append(p)
	_sizzle = AudioStreamPlayer.new()
	_sizzle.stream = _loop(_noise(rng, 1.0, 0.0, 0.9))
	add_child(_sizzle)
	_music = AudioStreamPlayer.new()
	_music.stream = _loop(_melody())
	_music.volume_db = -17.0
	add_child(_music)
	_music.play()

func play(sound: String, volume_db: float = -6.0) -> void:
	if muted or not _streams.has(sound):
		return
	var p := _players[_next]
	_next = (_next + 1) % _players.size()
	p.stream = _streams[sound]
	p.volume_db = volume_db
	p.play()

## 鍋の焼ける音。heat が 0 なら止める
func set_sizzle(heat: float) -> void:
	if muted or heat <= 0.0:
		_sizzle.stop()
		return
	_sizzle.volume_db = linear_to_db(clampf(heat * 0.22, 0.01, 0.3))
	if not _sizzle.playing:
		_sizzle.play()

func toggle_mute() -> void:
	muted = not muted
	if muted:
		_music.stop()
		_sizzle.stop()
	else:
		_music.play()

func _wav(samples: PackedFloat32Array) -> AudioStreamWAV:
	var bytes := PackedByteArray()
	bytes.resize(samples.size() * 2)
	for i in samples.size():
		bytes.encode_s16(i * 2, int(clampf(samples[i], -1.0, 1.0) * 32000.0))
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = RATE
	w.data = bytes
	return w

func _loop(w: AudioStreamWAV) -> AudioStreamWAV:
	w.loop_mode = AudioStreamWAV.LOOP_FORWARD
	w.loop_end = w.data.size() / 2
	return w

func _add_tone(buf: PackedFloat32Array, freq: float, start: float, length: float, decay: float, amp: float) -> void:
	var from := int(start * RATE)
	for i in int(length * RATE):
		if from + i >= buf.size():
			return
		var t := float(i) / RATE
		var env := exp(-decay * t) * minf(1.0, t * 200.0)
		buf[from + i] += (sin(TAU * freq * t) + 0.25 * sin(TAU * freq * 2.0 * t)) * env * amp

func _tones(notes: Array, length: float, decay: float) -> AudioStreamWAV:
	var buf := PackedFloat32Array()
	buf.resize(int(length * RATE))
	for n in notes:
		_add_tone(buf, n[0], n[1], length - float(n[1]), decay, 0.3)
	return _wav(buf)

func _phone() -> AudioStreamWAV:
	var buf := PackedFloat32Array()
	buf.resize(int(1.1 * RATE))
	for i in buf.size():
		var t := float(i) / RATE
		if fmod(t, 0.6) < 0.4:
			buf[i] = 0.2 * signf(sin(TAU * 25.0 * t) + 0.3) * sin(TAU * 1400.0 * t)
	return _wav(buf)

func _noise(rng: RandomNumberGenerator, length: float, decay: float, smooth: float) -> AudioStreamWAV:
	var buf := PackedFloat32Array()
	buf.resize(int(length * RATE))
	var last := 0.0
	for i in buf.size():
		var t := float(i) / RATE
		var x := rng.randf_range(-1.0, 1.0)
		last = lerpf(x, last, smooth)
		var crackle := 1.0 if decay > 0.0 or rng.randf() > 0.002 else 5.0
		buf[i] = (x - last if decay <= 0.0 else last) * exp(-decay * t) * 0.7 * crackle
	return _wav(buf)

func _engine(rng: RandomNumberGenerator) -> AudioStreamWAV:
	var buf := PackedFloat32Array()
	buf.resize(int(1.4 * RATE))
	for i in buf.size():
		var t := float(i) / RATE
		var f := 55.0 + 40.0 * t
		buf[i] = (0.3 * signf(sin(TAU * f * t)) + rng.randf_range(-0.1, 0.1)) * minf(1.0, (1.4 - t) * 2.0) * 0.6
	return _wav(buf)

## 琴のような短いオリジナルの曲（陰音階ではない五音音階、繰り返し）
func _melody() -> AudioStreamWAV:
	var beat := 0.42
	var scale := [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.26, 783.99]
	var line := [3, -1, 5, 4, 3, -1, 2, -1, 1, 2, 3, -1, 0, -1, -1, -1,
		2, -1, 3, 5, 6, -1, 5, -1, 4, 3, 2, -1, 3, -1, -1, -1,
		5, -1, 7, 6, 5, -1, 3, -1, 4, -1, 2, 1, 0, -1, -1, -1]
	var buf := PackedFloat32Array()
	buf.resize(int(line.size() * beat * RATE))
	for i in line.size():
		if line[i] >= 0:
			_add_tone(buf, scale[line[i]], i * beat, 1.8, 3.2, 0.22)
		if i % 8 == 0:
			_add_tone(buf, scale[[0, 2, 1, 0, 3, 2][int(i / 8)]] * 0.5, i * beat, 3.0, 1.2, 0.14)
	return _wav(buf)
