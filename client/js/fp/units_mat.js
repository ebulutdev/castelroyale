// Birliklerin malzemeleri: iskelet, takım kumaşı, kenar ışığı, yer gölgesi ve levha gölgelendiricileri (units.js kullanır).

export const VERT_PARS = /* glsl */`
attribute vec4 aPos, aNrm, aCol, i0, i1, i2, i3;
uniform sampler2D uBones; uniform float uExt;
varying vec3 vUCol; varying vec4 vUFx; varying vec2 vUMat;
void boneRows(float fr, int b, out vec4 a, out vec4 c, out vec4 d) {
  ivec2 p = ivec2(b, int(fr));
  a = texelFetch(uBones, p, 0); c = texelFetch(uBones, p + ivec2(1, 0), 0); d = texelFetch(uBones, p + ivec2(2, 0), 0);
}
void pose(vec3 f, int b, out vec4 a, out vec4 c, out vec4 d) {
  boneRows(f.x, b, a, c, d);
  if (f.z > 0.0) { vec4 e, g, h; boneRows(f.y, b, e, g, h); a = mix(a, e, f.z); c = mix(c, g, f.z); d = mix(d, h, f.z); }
}
void unitSkin(out vec3 pos, out vec3 nrm) {
  int b = int(aPos.w * 32767.0 + 0.5) * 3;
  vec4 m0, m1, m2;
  pose(i1.xyz, b, m0, m1, m2);
  if (i1.w > 0.0) { vec4 n0, n1, n2; pose(i2.xyz, b, n0, n1, n2); m0 = mix(m0, n0, i1.w); m1 = mix(m1, n1, i1.w); m2 = mix(m2, n2, i1.w); }
  vec4 p = vec4(aPos.xyz * uExt, 1.0);
  vec3 q = vec3(dot(m0, p), dot(m1, p), dot(m2, p)), n = vec3(dot(m0.xyz, aNrm.xyz), dot(m1.xyz, aNrm.xyz), dot(m2.xyz, aNrm.xyz));
  float s = sin(i0.w), k = cos(i0.w);
  pos = vec3(k * q.x + s * q.z, q.y, k * q.z - s * q.x) + i0.xyz;
  nrm = vec3(k * n.x + s * n.z, n.y, k * n.z - s * n.x);
}
#include <common>`;
// Takım kumaşı (maske = aNrm.w'nin eksi işareti): dokunun açıklığı × sahip rengi
export const VERT_COLOR = /* glsl */`
vec3 uPos, objectNormal; unitSkin(uPos, objectNormal);
vec3 uc = mix(pow((aCol.rgb + 0.055) / 1.055, vec3(2.4)), aCol.rgb / 12.92, vec3(lessThan(aCol.rgb, vec3(0.04045))));
if (aNrm.w < 0.0) uc = i3.rgb * min(1.7, dot(uc, vec3(0.2126, 0.7152, 0.0722)) / 0.121);
vUCol = uc; vUMat = vec2(abs(aNrm.w), aCol.w); vUFx = vec4(i2.w, i3.w, 0.0, 0.0);`;
export const FRAG_RIM = /* glsl */`
#include <emissivemap_fragment>
{
  float ud = length(vViewPosition), rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  vec3 rc = vUFx.y < 0.0 ? vec3(1.0, 0.07, 0.03) : vec3(0.1, 0.5, 1.0);
  totalEmissiveRadiance += rc * abs(vUFx.y) * rim * rim * rim * mix(0.34, 0.95, smoothstep(5.0, 40.0, ud));
  totalEmissiveRadiance += vec3(1.0, 0.8, 0.58) * vUFx.x * (0.16 + 0.6 * rim);
}`;

export function patch(mat, bones, ext, lit) {
  mat.boneTex = bones;           // prewarm dokuyu buradan bulur
  mat.onBeforeCompile = (s) => {
    s.uniforms.uBones = { value: bones };
    s.uniforms.uExt = { value: ext };
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_PARS);
    if (lit) {
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', VERT_COLOR).replace('#include <begin_vertex>', 'vec3 transformed = uPos;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', 'varying vec3 vUCol; varying vec4 vUFx; varying vec2 vUMat;\n#include <common>')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vUCol;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.38, vUMat.x);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vUMat.y * 0.35;')   // çevre haritası yok: tam metal kararır
        .replace('#include <emissivemap_fragment>', FRAG_RIM);
    } else s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed, uN; unitSkin(transformed, uN);');
  };
  mat.customProgramCacheKey = () => (lit ? 'fpUnit' : 'fpUnitDepth');
  return mat;
}

// Yer gölgesi: yakında ince dayanak karartısı, gerçek gölgenin bittiği yerde tam gölge
export const BLOB_VERT = /* glsl */`
attribute vec4 i0, i1; varying vec2 vP; varying vec4 vC;
void main() { vP = position.xz; vC = i1; gl_Position = projectionMatrix * viewMatrix * vec4(position * i0.w + i0.xyz, 1.0); }`;
export const BLOB_FRAG = /* glsl */`
varying vec2 vP; varying vec4 vC;
void main() { float d = dot(vP, vP); if (d > 1.0) discard; gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - d) * (1.0 - d)); }`;

// Kameraya dönen levhalar: kind 0 can çubuğu, 1 düşman flaması (uzakta), 2 ad levhası
export const PLATE_VERT = /* glsl */`
attribute vec4 i0, i1, i2; varying vec2 vQ; varying vec4 vA, vC; varying float vK;
void main() {
  vQ = position.xy; vA = i1; vC = i2; vK = i0.w;
  vec4 v = viewMatrix * vec4(i0.xyz, 1.0);
  float k = 0.3 - v.z * 0.075;                    // ekrandaki boyu uzaklıkla az değişir
  v.xy += position.xy * i1.xy * k + vec2(0.0, i0.w > 1.5 ? i1.y * 1.5 * k : 0.0);
  gl_Position = projectionMatrix * v;
}`;
export const PLATE_FRAG = /* glsl */`
uniform sampler2D names; varying vec2 vQ; varying vec4 vA, vC; varying float vK;
void main() {
  if (vK > 1.5) {
    vec4 t = texture2D(names, vec2(vQ.x * 0.5 + 0.5, (vA.z + 0.5 - vQ.y * 0.5) / 8.0));
    if (t.a < 0.02) discard;
    gl_FragColor = vec4(pow(t.rgb / max(t.a, 0.001), vec3(2.2)), t.a * vC.a);
    return;
  }
  vec2 px = fwidth(vQ);
  if (vK > 0.5) {                                 // aşağı bakan küçük ok ucu
    float e = 1.0 - abs(vQ.x) - (0.5 - vQ.y * 0.5) , w = max(px.x, px.y);
    float a = smoothstep(0.0, w * 1.5, e), core = smoothstep(0.2, 0.2 + w * 1.5, e);
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(vec3(0.015), vC.rgb, core), a * vC.a);
    return;
  }
  vec2 b = (vec2(1.0) - abs(vQ)) / px;            // kenara piksel uzaklığı
  float edge = min(b.x, b.y), x = vQ.x * 0.5 + 0.5;
  vec3 c = vec3(0.012, 0.014, 0.018);
  if (edge > 1.5) c = x < vA.z ? vC.rgb * (0.75 + 0.35 * step(0.0, vQ.y)) : x < vA.w ? vec3(0.95, 0.85, 0.6) : vec3(0.04, 0.045, 0.055);
  gl_FragColor = vec4(c, vC.a * clamp(edge, 0.0, 1.0) * (edge > 1.5 ? 1.0 : 0.8));
}`;
