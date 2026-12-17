/*
 * Background dot field (WebGL). A grid of light dots with a "lens": dots inside the
 * lens bulge outward and darken. The graph moves the lens around: it follows the
 * cursor, but gets pulled into a node as you approach it, so nodes feel like they
 * warp the space around them.
 *
 * API: const field = DotField(canvas); field.render({ lensX, lensY, strength, panX, panY })
 */
window.DotField = function DotField(canvas) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return { resize() {}, render() {} };

  const SPACING = 22;     // css px between dots
  const RADIUS = 210;     // css px lens radius

  const vs = `
    attribute vec2 a_pos;
    uniform vec2 u_res;      // css px
    uniform vec2 u_offset;   // css px, wrapped parallax offset
    uniform vec2 u_lens;     // css px
    uniform float u_strength;
    uniform float u_radius;
    uniform float u_dpr;
    varying float v_k;
    void main() {
      vec2 p = a_pos + u_offset;
      vec2 d = p - u_lens;
      float r = length(d);
      float t = clamp(1.0 - r / u_radius, 0.0, 1.0);
      float k = t * t * (3.0 - 2.0 * t) * u_strength;      // smoothstep falloff
      p = u_lens + d * (1.0 + k * 0.45);                    // magnify around the lens center
      v_k = k;
      gl_PointSize = (1.6 + k * 2.2) * u_dpr;
      vec2 clip = (p / u_res) * 2.0 - 1.0;
      gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
    }`;
  const fs = `
    precision mediump float;
    varying float v_k;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float a = smoothstep(0.5, 0.36, length(c));
      float shade = mix(0.16, 0.62, v_k);                  // light grey -> near black
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0) * a * shade;
    }`;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const U = {};
  ["u_res", "u_offset", "u_lens", "u_strength", "u_radius", "u_dpr"].forEach(
    (n) => (U[n] = gl.getUniformLocation(prog, n))
  );
  const buf = gl.createBuffer();
  const aPos = gl.getAttribLocation(prog, "a_pos");
  let count = 0, w = 1, h = 1, dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    // grid covers the screen plus one spacing of margin on every side
    const pts = [];
    for (let y = -SPACING; y < h + SPACING; y += SPACING)
      for (let x = -SPACING; x < w + SPACING; x += SPACING) pts.push(x, y);
    count = pts.length / 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  }

  function render(s) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const mod = (v) => ((v % SPACING) + SPACING) % SPACING;
    gl.uniform2f(U.u_res, w, h);
    gl.uniform2f(U.u_offset, mod(s.panX), mod(s.panY));
    gl.uniform2f(U.u_lens, s.lensX, s.lensY);
    gl.uniform1f(U.u_strength, s.strength);
    gl.uniform1f(U.u_radius, RADIUS);
    gl.uniform1f(U.u_dpr, dpr);
    gl.drawArrays(gl.POINTS, 0, count);
  }

  resize();
  return { resize, render };
};
