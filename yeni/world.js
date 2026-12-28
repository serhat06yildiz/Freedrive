// The sky: a large ball with the colours of the hour, sun, moon, stars and clouds
import * as THREE from 'three';
import { CT } from './bake.js';

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      sun: { value: new THREE.Vector3(-1, 0.02, -0.25).normalize() }, moon: { value: new THREE.Vector3(0.5, 0.55, 0.6).normalize() },
      cTop: { value: new THREE.Color(0.012, 0.016, 0.06) }, cMid: { value: new THREE.Color(0.17, 0.08, 0.21) }, cHor: { value: new THREE.Color(1.0, 0.42, 0.18) },
      cHz: { value: new THREE.Color(0.42, 0.2, 0.3) }, cLow: { value: new THREE.Color(0.08, 0.05, 0.08) }, cGlow: { value: new THREE.Color(1.0, 0.55, 0.25) },
      stars: { value: 1 }, glow: { value: 0.8 }, moonA: { value: 1 }, hazeY: { value: 0.22 },
      fogC: { value: new THREE.Color(0.25, 0.17, 0.26) }, fogH: { value: 1 },
      cloud: { value: 0.5 }, cloudC: { value: new THREE.Color(1, 1, 1) }, cloudT: { value: 0 }, cloudS: { value: new THREE.Color(0.35, 0.35, 0.38) }, cT: CT,
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z = gl_Position.w * 0.99999; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 sun; uniform vec3 moon; uniform vec3 cTop, cMid, cHor, cHz, cLow, cGlow; uniform float stars, glow, moonA, hazeY, fogH; uniform vec3 fogC; uniform float cloud, cloudT; uniform vec3 cloudC, cloudS; uniform sampler2D cT;
      float h(vec3 p){ p=fract(p*0.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        float s = max(dot(d, sun), 0.);
        vec3 c = mix(cMid, cTop, smoothstep(0.08, 0.6, y));
        vec3 hz = mix(cHz, cHor, pow(s, 3.0));
        c = mix(hz, c, smoothstep(-0.02, hazeY, y + 0.05*(1.-s)));
        // the horizon band takes the fog colour, so the far edge of the world dissolves into it
        c = mix(c, fogC, fogH * (1. - smoothstep(0.06, 0.3, y)) * (1. - 0.55 * pow(s, 6.)));
        c += cGlow * (pow(s, 18.) * glow + pow(s, 900.) * glow * 6.) * smoothstep(-0.05, 0.1, y);
        // clouds: a noise layer on a flat sky plane, thinner towards the horizon, lit from the sun's side
        if (y > 0.0) {
          vec2 uv = d.xz / (y + 0.14) * 1.5 + vec2(cloudT * 0.004, cloudT * 0.0015), to = normalize(sun.xz + 1e-4) * .05;
          float ci = texture2D(cT, uv * vec2(.05, .16)).b; ci = smoothstep(.5, .85, ci) * smoothstep(.02, .3, y) * (.1 + .22 * cloud);      // thin streaks, very high up
          c = mix(c, mix(cloudC, cHor, .25), ci);
          if (cloud > 0.01) {
            float n = texture2D(cT, uv * .115).r + (texture2D(cT, uv * .43).g - .62) * .2, dn = texture2D(cT, (uv + to) * .115).r + (texture2D(cT, (uv + to) * .43).g - .62) * .2, th = .88 - .56 * cloud;
            float cov = smoothstep(th, th + .13, n) * smoothstep(0.0, 0.16, y), thick = smoothstep(th + .02, th + .36, n);
            float lit = clamp(.74 + (n - dn) * 3.4 - thick * .3, .12, 1.15);
            vec3 cc = mix(cloudS, cloudC * 1.14, clamp((lit - .3) / .75, 0., 1.)) + cGlow * pow(s, 4.) * glow * (.75 - .4 * thick);
            c = mix(c, mix(cc, fogC, 1. - smoothstep(0.0, 0.25, y)), cov * 0.95);
          }
        }
        if (y < 0.) c = mix(c, cLow, smoothstep(0., -0.08, y));
        vec3 g = floor(d*420.); float st = step(0.9965, h(g)) * smoothstep(0.15, 0.5, y) * stars;
        c += st * (0.5 + 0.5*h(g+3.));
        float m = dot(d, moon); c += moonA * (vec3(1.,0.95,0.85) * smoothstep(0.99935, 0.9996, m) + vec3(0.4,0.35,0.45)*pow(max(m,0.),300.)*0.6);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat);
  m.renderOrder = 9;      // last: the clouds are only worked out where nothing stands in front of them
  return m;
}
