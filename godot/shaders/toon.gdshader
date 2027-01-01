shader_type spatial;
// 絵本調の材質：段階的な陰影と、手描き風の模様（木目・板床・漆喰・石）
uniform vec3 albedo : source_color = vec3(0.8);
uniform int pattern = 0;   // 0 なし 1 木目 2 板床 3 漆喰 4 れんが・タイル・石 5 布
uniform float glow = 0.0;

varying vec3 wpos;
varying vec3 wnorm;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnorm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	vec3 n = abs(wnorm);
	vec2 uv = n.y > 0.6 ? wpos.xz : (n.x > 0.6 ? wpos.zy : wpos.xy);
	vec3 c = albedo;
	if (pattern == 1) {
		float g = noise(vec2(uv.x * 1.3, uv.y * 34.0) + noise(uv * 3.0) * 1.5);
		c *= 0.80 + 0.32 * smoothstep(0.25, 0.75, g);
	} else if (pattern == 2) {
		float board = floor(wpos.x / 0.26);
		float seam = step(0.035, fract(wpos.x / 0.26));
		float g = noise(vec2(wpos.x * 30.0, wpos.z * 1.6 + board * 7.0));
		c *= (0.82 + 0.34 * hash(vec2(board, 3.0))) * (0.88 + 0.2 * g) * mix(0.55, 1.0, seam);
	} else if (pattern == 3) {
		c *= 0.90 + 0.16 * noise(uv * 2.2) + 0.06 * noise(uv * 17.0);
	} else if (pattern == 4) {
		c *= 0.82 + 0.3 * hash(floor(uv * 5.1)) + 0.08 * noise(uv * 40.0);
	} else if (pattern == 5) {
		c *= 0.92 + 0.12 * noise(vec2(uv.x * 60.0, uv.y * 4.0));
	}
	// 床ぎわを少し暗くして、物が浮いて見えないようにする
	if (wnorm.y < 0.5) {
		c *= mix(0.62, 1.0, smoothstep(0.0, 0.7, wpos.y));
	}
	ALBEDO = c;
	ROUGHNESS = 1.0;
	SPECULAR = 0.0;
	EMISSION = c * glow;
}

void light() {
	float ndl = dot(NORMAL, LIGHT);
	float band = smoothstep(-0.02, 0.08, ndl) * 0.65 + smoothstep(0.52, 0.60, ndl) * 0.35;
	DIFFUSE_LIGHT += band * ATTENUATION * LIGHT_COLOR / PI;
}
