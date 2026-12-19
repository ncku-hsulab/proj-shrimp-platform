import {
  DataTexture,
  RepeatWrapping,
  LinearMipmapLinearFilter,
  LinearFilter,
  RGBAFormat,
  ShaderMaterial,
} from "three";

// Store tangent slopes, not a baked picture of the water. Integer wave
// vectors make the boundary periodic. A second sample at a different angle
// breaks repetition in the two long raceways.
const size = 256;
let slopes: Uint8Array | undefined;
function waveSlopes() {
  if (slopes) return slopes;
  const count = size * size;
  const x = new Float32Array(count),
    z = new Float32Array(count);
  const table = Float32Array.from({ length: size }, (_, i) => Math.sin((i * 2 * Math.PI) / size));
  for (let k = 0; k < 37; k++) {
    const angle = k * 2.399963;
    const freq = 3.8 * 1.082 ** k;
    const u = Math.round(freq * Math.cos(angle)),
      v = Math.round(freq * Math.sin(angle));
    const amplitude = 0.162 / (1 + freq * 0.024);
    const dx = (amplitude * u) / freq,
      dz = (amplitude * v) / freq;
    for (let j = 0; j < size; j++) {
      const from = j * size;
      let phase = v * j + 13 * k * k;
      for (let i = from; i < from + size; i++) {
        const s = table[phase & 255];
        x[i] += dx * s;
        z[i] += dz * s;
        phase += u;
      }
    }
  }
  const data = new Uint8Array(count * 4);
  for (let p = 0; p < count; p++) {
    data[p * 4] = Math.round(127.5 + 127.5 * Math.tanh(x[p]));
    data[p * 4 + 1] = Math.round(127.5 + 127.5 * Math.tanh(z[p]));
    data[p * 4 + 2] = 128;
    data[p * 4 + 3] = 255;
  }
  slopes = data;
  return slopes;
}

export function waterMap() {
  const map = new DataTexture(waveSlopes(), size, size, RGBAFormat);
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Use world dimensions for the wave scale and depth of the wall shadow.
// Empty vessels have a recessed matte liner. Water colour and reflections
// are illustrative. No water level or flow rate is inferred from status.
export function waterMaterial(map: DataTexture, round: boolean) {
  return new ShaderMaterial({
    uniforms: { waves: { value: map } },
    defines: round ? { ROUND_TANK: 1 } : {},
    vertexShader: `
    attribute float filled;
    varying vec2 point;
    varying vec2 local;
    varying vec2 span;
    varying vec3 tint;
    varying float wet;
    void main(){
      vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
      span=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
      world.y=mix(max(3.,world.y*.44),world.y,filled);
      local=position.xz;
      point=world.xz;
      tint=instanceColor;
      wet=filled;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,
    fragmentShader: `
    uniform sampler2D waves;
    varying vec2 point;
    varying vec2 local;
    varying vec2 span;
    varying vec3 tint;
    varying float wet;
    float glazing(float d,float a,float feather) {
      return 1.-smoothstep(a-feather,a+feather,abs(d));
    }
    void main(){
      #ifdef ROUND_TANK
        float edge=(1.-length(local))*span.x;
        vec2 rel=local;
      #else
        vec2 dist=(.5-abs(local))*span;
        float edge=min(dist.x,dist.y);
        vec2 rel=local*2.;
      #endif
      vec3 col;
      float sun=dot(rel,vec2(.40,.72));
      float occlusion=smoothstep(0.,6.-sun*3.,edge);
      if(wet<.5){
        col=tint*(.6+.34*smoothstep(0.,14.,edge)+.1*sun);
      }else{
        // Low-amplitude wave normals under an overhead daylight strip.
        vec2 skew=mat2(.92,-.392,.392,.92)*point;
        vec2 bend=texture2D(waves,skew/340.).rg-.5;
        vec2 detail=texture2D(waves,skew/vec2(127.,65.)+bend*.010).rg-.5;
        vec2 wave=bend+detail*.65;
        vec2 slope=wave*vec2(.19,.32);
        vec3 normal=normalize(vec3(slope.x,1.,slope.y));
        vec3 view=normalize(cameraPosition);
        vec3 ray=reflect(-view,normal);
        float fresnel=.026+.974*pow(1.-clamp(dot(normal,view),0.,1.),5.);
        vec2 roof=point+ray.xz/max(ray.y,.38)*53.;
        // Diffuse daylight through a translucent roof. The edge of the
        // reflected roof is softer than its very narrow supporting rails.
        float ridge=dot(roof,vec2(.28,.89));
        float skylight=.5+.5*cos(ridge*.031);
        float panel=glazing(fract(ridge/159.)-.5,.032,.025);
        float ambient=smoothstep(-1.,.92,-sun+wave.y*.25);
        float exposure=1.0+.44*sun+wave.y*.34+.08*wave.x;
        float shade=mix(.48,1.,smoothstep(0.,17.-sun*5.,edge));
        vec3 deep=tint*exposure*shade;
        vec3 sky=vec3(.53,.72,.84);
        float reflection=fresnel*(.45+ambient*2.15+skylight*.94-panel*.93);
        float spark=pow(max(0.,dot(normal,normalize(vec3(-.06,.85,-.36)))),155.);
        col=deep+sky*(reflection+.25*spark)*mix(.44,1.,occlusion);
        col+=vec3(.038,.045,.048)*(1.-smoothstep(0.,.87,edge));
      }
      gl_FragColor=vec4(col*mix(.51,1.,occlusion),1.);
      #include <colorspace_fragment>
    }`,
  });
}
