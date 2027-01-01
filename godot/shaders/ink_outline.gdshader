shader_type spatial;
// 画面全体に重ねる墨の輪郭線。奥行きの折れ目を拾う。
render_mode unshaded, cull_disabled, depth_test_disabled, depth_draw_never, blend_mix, fog_disabled;

uniform sampler2D depth_tex : hint_depth_texture, filter_nearest, repeat_disable;
uniform vec3 ink : source_color = vec3(0.10, 0.05, 0.08);
uniform float strength = 0.85;

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

float inv_depth(vec2 uv, mat4 inv_proj) {
	float d = texture(depth_tex, uv).r;
	vec4 v = inv_proj * vec4(uv * 2.0 - 1.0, d, 1.0);
	return -v.w / v.z;
}

void fragment() {
	vec2 px = max(1.0, VIEWPORT_SIZE.y / 720.0) / VIEWPORT_SIZE;
	float c = inv_depth(SCREEN_UV, INV_PROJECTION_MATRIX);
	float lx = inv_depth(SCREEN_UV + vec2(px.x, 0), INV_PROJECTION_MATRIX) + inv_depth(SCREEN_UV - vec2(px.x, 0), INV_PROJECTION_MATRIX) - 2.0 * c;
	float ly = inv_depth(SCREEN_UV + vec2(0, px.y), INV_PROJECTION_MATRIX) + inv_depth(SCREEN_UV - vec2(0, px.y), INV_PROJECTION_MATRIX) - 2.0 * c;
	float edge = smoothstep(0.012, 0.05, (abs(lx) + abs(ly)) / max(c, 0.0001));
	ALBEDO = ink;
	ALPHA = edge * strength * smoothstep(0.012, 0.05, c);
}
