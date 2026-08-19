/* ============================================================
   abMotion — ambient cinematic background
   Domain-warped fBm light field: black field, drifting white
   bloom, steel-blue mass, midtone-weighted film grain.
   Falls back to CSS gradients + SVG grain if WebGL is absent.
   ============================================================ */
(function () {
  'use strict';

  var canvas = document.getElementById('bg');
  if (!canvas) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var gl = canvas.getContext('webgl', {
    alpha: false, antialias: false, depth: false,
    stencil: false, powerPreference: 'high-performance'
  }) || canvas.getContext('experimental-webgl');

  if (!gl) { document.body.classList.add('no-webgl'); return; }

  var VERT = [
    'attribute vec2 a_pos;',
    'void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }'
  ].join('\n');

  var FRAG = [
    'precision highp float;',
    'uniform vec2  u_res;',
    'uniform float u_time;',
    'uniform float u_scroll;',
    'uniform vec2  u_mouse;',

    /* ---- value noise + fBm ---- */
    'float hash(vec2 p){',
    '  p = fract(p * vec2(123.34, 456.21));',
    '  p += dot(p, p + 45.32);',
    '  return fract(p.x * p.y);',
    '}',

    'float noise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  float a = hash(i);',
    '  float b = hash(i + vec2(1.0, 0.0));',
    '  float c = hash(i + vec2(0.0, 1.0));',
    '  float d = hash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
    '}',

    'float fbm(vec2 p){',
    '  float v = 0.0, a = 0.5;',
    '  mat2 m = mat2(1.62, 1.18, -1.18, 1.62);',
    '  for (int i = 0; i < 5; i++){',
    '    v += a * noise(p);',
    '    p = m * p;',
    '    a *= 0.5;',
    '  }',
    '  return v;',
    '}',

    'void main(){',
    /* aspect-corrected coords, centred */
    '  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;',
    '  float t = u_time;',

    /* parallax: background drifts with scroll + a touch of pointer */
    '  vec2 p = uv * 1.35;',
    '  p.y += u_scroll * 0.55;',
    '  p += u_mouse * 0.15;',

    /* ---- domain warping: two levels, gives soft organic masses ---- */
    '  vec2 q = vec2(fbm(p + vec2(0.0, 0.0) + t * 0.055),',
    '                fbm(p + vec2(5.2, 1.3) - t * 0.042));',
    '  vec2 r = vec2(fbm(p + 2.6 * q + vec2(1.7, 9.2) + t * 0.031),',
    '                fbm(p + 2.6 * q + vec2(8.3, 2.8) - t * 0.026));',
    '  float f = fbm(p + 2.9 * r);',
    '  float warp = f - 0.5;',

    /* ---- white bloom, right of centre (kept clear of the type) ---- */
    '  vec2 wp = vec2(0.49 + 0.075 * sin(t * 0.19),',
    '                 0.02 + 0.065 * cos(t * 0.155)) + u_mouse * 0.115;',
    '  float wd = length((uv - wp) * vec2(0.94, 1.0) - warp * 0.26);',
    '  float bloom = exp(-wd * wd * 7.4);',

    /* ---- steel-blue mass, lower left ---- */
    '  vec2 bp = vec2(-0.34 + 0.09 * cos(t * 0.121),',
    '                 -0.28 + 0.075 * sin(t * 0.168)) + u_mouse * 0.072;',
    '  float bd = length((uv - bp) * vec2(0.82, 1.0) - warp * 0.34);',
    '  float steel = exp(-bd * bd * 4.1);',

    /* ---- deeper blue pool, lower right ---- */
    '  vec2 sp = vec2(0.30 + 0.08 * sin(t * 0.101),',
    '                -0.44 + 0.065 * cos(t * 0.134)) + u_mouse * 0.045;',
    '  float sd = length((uv - sp) * vec2(0.88, 1.0) - warp * 0.30);',
    '  float pool = exp(-sd * sd * 6.2);',

    /* ---- occluding mass: dark bands cutting across the light ---- */
    '  float shade = smoothstep(0.26, 0.86, fbm(p * 0.85 + vec2(3.1, 1.4) + t * 0.016));',
    '  float occl  = mix(0.42, 1.0, shade);',

    /* ---- compose ---- */
    '  vec3 col = vec3(0.0);',
    '  col += vec3(0.95, 0.975, 1.00) * bloom * 2.75 * occl;',
    '  col += vec3(0.10, 0.52, 0.80) * steel * 1.42 * mix(0.44, 1.0, shade);',
    '  col += vec3(0.05, 0.34, 0.60) * pool  * 1.15 * occl;',
    '  col += vec3(0.012, 0.052, 0.088) * f * f * 0.42;',

    /* ---- highlight rolloff ----
       Additive lights blow the green and blue channels past 1.0 before red
       catches up, which clips the bloom core to cyan. Converge hot areas to
       neutral first, then run a soft shoulder so nothing hard-clips. */
    '  float hl = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  col = mix(col, vec3(hl), smoothstep(0.78, 1.85, hl) * 0.92);',
    '  col = col / (1.0 + col * 0.13);',

    /* ---- vignette to true black in the corners ---- */
    '  float v = length(uv * vec2(0.80, 1.0));',
    '  col *= smoothstep(1.02, 0.12, v);',

    /* ---- crush the low end: this is a night image, blacks stay black ---- */
    '  col = pow(max(col, 0.0), vec3(1.40));',

    /* the faintest blue lift so shadows read as cinematic, not dead grey */
    '  col = max(col, vec3(0.003, 0.007, 0.013));',

    /* ---- film grain, weighted toward the midtones ---- */
    '  float g = hash(gl_FragCoord.xy * 0.83 + fract(u_time * 0.72) * 613.0);',
    '  float lum = dot(col, vec3(0.299, 0.587, 0.114));',
    '  float gw = 4.0 * lum * (1.0 - lum);',
    '  col += (g - 0.5) * 0.175 * (0.16 + gw);',

    /* fine second grain layer for the dense, dithered look */
    '  float g2 = hash(gl_FragCoord.xy * 1.91 - fract(u_time * 0.53) * 271.0);',
    '  col += (g2 - 0.5) * 0.055;',

    '  gl_FragColor = vec4(max(col, 0.0), 1.0);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('shader:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  var vs = compile(gl.VERTEX_SHADER, VERT);
  var fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) { document.body.classList.add('no-webgl'); return; }

  var prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    document.body.classList.add('no-webgl');
    return;
  }
  gl.useProgram(prog);

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  var uRes    = gl.getUniformLocation(prog, 'u_res');
  var uTime   = gl.getUniformLocation(prog, 'u_time');
  var uScroll = gl.getUniformLocation(prog, 'u_scroll');
  var uMouse  = gl.getUniformLocation(prog, 'u_mouse');

  var dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    var w = Math.floor(window.innerWidth * dpr);
    var h = Math.floor(window.innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(uRes, w, h);
  }
  window.addEventListener('resize', resize, { passive: true });
  resize();

  /* pointer parallax, heavily damped */
  var mx = 0, my = 0, tmx = 0, tmy = 0;
  window.addEventListener('pointermove', function (e) {
    tmx = (e.clientX / window.innerWidth - 0.5) * 2;
    tmy = -(e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });

  var scroll = 0, tscroll = 0;
  function onScroll() {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    tscroll = max > 0 ? window.scrollY / max : 0;
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var start = performance.now();
  var running = true;

  document.addEventListener('visibilitychange', function () {
    running = !document.hidden;
    if (running && !reduced) { start = performance.now() - clock * 1000; requestAnimationFrame(frame); }
  });

  var clock = 0;

  function draw() {
    gl.uniform1f(uTime, clock);
    gl.uniform1f(uScroll, scroll);
    gl.uniform2f(uMouse, mx, my);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(now) {
    if (!running) return;
    clock = (now - start) / 1000;
    mx += (tmx - mx) * 0.055;
    my += (tmy - my) * 0.055;
    scroll += (tscroll - scroll) * 0.09;
    draw();
    requestAnimationFrame(frame);
  }

  if (reduced) {
    /* one static frame — still the same image, just not moving */
    clock = 12.0;
    scroll = 0;
    draw();
    window.addEventListener('scroll', function () {
      scroll = tscroll;
      draw();
    }, { passive: true });
  } else {
    requestAnimationFrame(frame);
  }
})();
