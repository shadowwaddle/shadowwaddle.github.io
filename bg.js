// Flowing background: domain-warped noise in the site's navy palette, drawn on <canvas id="bg">.
// Renders at reduced resolution (the image is soft anyway) and ~30fps; one still frame if
// the visitor prefers reduced motion. A mouse gently stirs the swirls, like a hand through water.
// Without WebGL the CSS gradient on <html> shows instead.
(() => {
  const canvas = document.getElementById('bg');
  if (!canvas) return;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;

  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const PAD = 6;       // extra flow cells past each screen edge, so the edges don't act like walls
  const RANGE = 0.25;  // largest offset the flow texture can hold
  const FRAG = `
  #define PAD ${PAD}.
  #define RANGE ${RANGE}
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec2 res; uniform float unit; uniform float zoom; uniform float t;
  uniform sampler2D flow; uniform vec2 grid; uniform float cell; // how far the water has carried each spot

  // smooth (cubic) read of the coarse flow grid; each offset is packed into two 8-bit channels
  vec2 carried(vec2 p){
    vec2 g=p/cell+PAD-.5, i=floor(g), f=g-i, e=1.-f;
    vec4 wx=vec4(e.x*e.x*e.x, 4.-6.*f.x*f.x+3.*f.x*f.x*f.x, 4.-6.*e.x*e.x+3.*e.x*e.x*e.x, f.x*f.x*f.x)/6.;
    vec4 wy=vec4(e.y*e.y*e.y, 4.-6.*f.y*f.y+3.*f.y*f.y*f.y, 4.-6.*e.y*e.y+3.*e.y*e.y*e.y, f.y*f.y*f.y)/6.;
    vec2 sum=vec2(0.);
    for(int y=0;y<4;y++) for(int x=0;x<4;x++){
      vec4 c=texture2D(flow,(i+vec2(float(x),float(y))-.5)/grid)*255.;
      float w=(x==0?wx.x:x==1?wx.y:x==2?wx.z:wx.w)*(y==0?wy.x:y==1?wy.y:y==2?wy.z:wy.w);
      sum+=w*(vec2(c.r*256.+c.g,c.b*256.+c.a)-32768.)/32768.*RANGE;
    }
    return sum;
  }

  float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){
    vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
  }
  float fbm(vec2 p){
    float v=0., a=.5; mat2 m=mat2(.8,.6,-.6,.8);
    for(int i=0;i<5;i++){ v+=a*noise(p); p=m*p*2.03+11.7; a*=.42; }
    return v;
  }
  void main(){
    // anchored to the top-left so resizing reveals more instead of reshuffling
    vec2 p=vec2(gl_FragCoord.x, res.y-gl_FragCoord.y)/unit;
    // look up where this bit of water came from, so the pattern itself moves (no glow, no added color).
    // zooming out afterward keeps the stirred area the same size on screen.
    p=(p-carried(p))*zoom;
    float s=t*.035;
    vec2 q=vec2(fbm(p+vec2(0.,s)), fbm(p+vec2(5.2,1.3)-s*.8));
    vec2 w=vec2(fbm(p+3.6*q+vec2(1.7,9.2)+s*.6), fbm(p+3.6*q+vec2(8.3,2.8)-s*.5));
    float f=fbm(p+3.8*w);

    vec3 deep=vec3(.026,.054,.142), navy=vec3(.054,.136,.326), blue=vec3(.088,.262,.530), mist=vec3(.38,.57,.84);
    vec3 col=mix(deep,navy,smoothstep(.25,.7,f));
    col=mix(col,blue,smoothstep(.35,.75,q.y)*.75);
    col=mix(col,deep,smoothstep(.4,.8,w.y)*.6);
    col=mix(col,mist,pow(smoothstep(.42,.85,w.x),2.)*.2);

    vec2 uv=gl_FragCoord.xy/res-.5;
    col*=1.-.38*dot(uv,uv);
    gl_FragColor=vec4(col,1.);
  }`;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  }
  const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(prog, 'res'), uUnit = gl.getUniformLocation(prog, 'unit'), uT = gl.getUniformLocation(prog, 't');
  const uZoom = gl.getUniformLocation(prog, 'zoom'), uGrid = gl.getUniformLocation(prog, 'grid'), uCell = gl.getUniformLocation(prog, 'cell');

  const SCALE = 0.75; // buffer pixels per CSS pixel
  const ACROSS = 3.2; // how zoomed out the swirls are: roughly how many fit across a desktop screen
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const t0 = performance.now() - 40000; // start mid-flow rather than at the noise origin
  let last = 0, raf = 0;

  // Stirring: a tiny fluid simulation on a coarse grid. The mouse adds a little momentum, the water
  // carries it on and curls, and the swirls ride along. Nothing is tied to the cursor, so nothing
  // springs back. Distances are in "units" (unitPx CSS pixels), speeds in units per second.
  const STIR = 0.3;     // how strongly the mouse pushes the water
  const SIZE = 0.15;    // radius of that push
  const GLIDE = 3;    // seconds the water keeps gliding
  const SETTLE = 4;     // seconds for the swirls to ease back into the normal drift
  const TOP_SPEED = 0.06, REACH = 0.06; // soft limits on flow speed and on how far swirls are carried
  let unitPx = 1, cell = 1, nx = 0, ny = 0, calm = true;
  let u, v, dx, dy, tmpA, tmpB, div, pres, bytes;
  let mouse = null, hand = null;

  addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') mouse = { x: e.clientX, y: e.clientY };
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse = hand = null; });

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);

  function makeGrid() {
    const w = canvas.clientWidth / unitPx, h = canvas.clientHeight / unitPx;
    cell = Math.max(1 / 40, Math.sqrt(w * h / 6000)); // at most about 6000 cells on screen
    nx = Math.ceil(w / cell) + 2 * PAD; ny = Math.ceil(h / cell) + 2 * PAD;
    [u, v, dx, dy, tmpA, tmpB, div, pres] = Array.from({ length: 8 }, () => new Float32Array(nx * ny));
    bytes = new Uint8Array(nx * ny * 4);
    calm = true; hand = null;
    gl.uniform2f(uGrid, nx, ny); gl.uniform1f(uCell, cell);
    upload();
  }
  function upload() {
    for (let i = 0, o = 0; i < dx.length; i++) {
      for (const d of [dx[i], dy[i]]) {
        const n = Math.max(0, Math.min(65535, Math.round(d / RANGE * 32768) + 32768));
        bytes[o++] = n >> 8; bytes[o++] = n & 255;
      }
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nx, ny, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  }

  // move two fields along the current flow
  function carry(a, b, dt) {
    const k = dt / cell;
    for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      const sx = Math.max(0, Math.min(nx - 1.001, x - u[i] * k)), sy = Math.max(0, Math.min(ny - 1.001, y - v[i] * k));
      const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, j = y0 * nx + x0;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      tmpA[i] = a[j] * w00 + a[j + 1] * w10 + a[j + nx] * w01 + a[j + nx + 1] * w11;
      tmpB[i] = b[j] * w00 + b[j + 1] * w10 + b[j + nx] * w01 + b[j + nx + 1] * w11;
    }
    a.set(tmpA); b.set(tmpB);
  }

  // remove any squeezing from the flow, which is what makes it curl around like water
  function swirl() {
    for (let y = 1; y < ny - 1; y++) for (let x = 1, i = y * nx + 1; x < nx - 1; x++, i++)
      div[i] = (u[i + 1] - u[i - 1] + v[i + nx] - v[i - nx]) / 2;
    for (let n = 0; n < 14; n++)
      for (let y = 1; y < ny - 1; y++) for (let x = 1, i = y * nx + 1; x < nx - 1; x++, i++)
        pres[i] = (pres[i - 1] + pres[i + 1] + pres[i - nx] + pres[i + nx] - div[i]) / 4;
    for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      if (!x || !y || x === nx - 1 || y === ny - 1) { u[i] = v[i] = 0; continue; }
      u[i] -= (pres[i + 1] - pres[i - 1]) / 2;
      v[i] -= (pres[i + nx] - pres[i - nx]) / 2;
    }
  }

  function push(x0, y0, mx, my) {
    const steps = Math.ceil(Math.hypot(mx, my) / (SIZE / 2)), r = SIZE * 2.5;
    for (let n = 0; n < steps; n++) {
      const cx = x0 + mx * (n + 0.5) / steps, cy = y0 + my * (n + 0.5) / steps;
      const col = x => Math.max(1, Math.min(nx - 2, Math.round(x / cell + PAD - 0.5)));
      const row = y => Math.max(1, Math.min(ny - 2, Math.round(y / cell + PAD - 0.5)));
      for (let y = row(cy - r); y <= row(cy + r); y++) for (let x = col(cx - r); x <= col(cx + r); x++) {
        const ax = (x - PAD + 0.5) * cell - cx, ay = (y - PAD + 0.5) * cell - cy, i = y * nx + x;
        const g = STIR / steps * Math.exp(-(ax * ax + ay * ay) / (SIZE * SIZE));
        u[i] += mx * g; v[i] += my * g;
      }
    }
  }

  function stir(dt, paused) {
    if (!mouse || paused) hand = null; // don't sweep across the page after a pause
    if (mouse) {
      const x = mouse.x / unitPx, y = mouse.y / unitPx;
      if (!hand) hand = { x, y };
      const k = 1 - Math.exp(-dt * 10), mx = (x - hand.x) * k, my = (y - hand.y) * k; // soften jerky input
      if (Math.hypot(mx, my) > 1e-4) { push(hand.x, hand.y, mx, my); calm = false; }
      hand.x += mx; hand.y += my;
    }
    if (calm) return; // still water costs nothing

    for (let i = 0; i < u.length; i++) {
      const q = 1 / Math.sqrt(1 + (u[i] * u[i] + v[i] * v[i]) / (TOP_SPEED * TOP_SPEED * 4));
      u[i] *= q; v[i] *= q;
    }
    swirl();
    carry(dx, dy, dt);
    const slow = Math.exp(-dt / GLIDE);
    let most = 0;
    for (let i = 0; i < u.length; i++) {
      dx[i] += u[i] * dt; dy[i] += v[i] * dt;
      const far = (dx[i] * dx[i] + dy[i] * dy[i]) / (REACH * REACH);
      const ease = Math.exp(-dt / SETTLE * (1 + far));
      dx[i] *= ease; dy[i] *= ease;
      most = Math.max(most, Math.abs(dx[i]), Math.abs(dy[i]), Math.abs(u[i]), Math.abs(v[i]));
    }
    carry(u, v, dt);
    for (let i = 0; i < u.length; i++) { u[i] *= slow; v[i] *= slow; }
    if (most < 1e-4) { for (const f of [u, v, dx, dy, pres]) f.fill(0); calm = true; }
    upload();
  }

  function resize() {
    const w = Math.max(1, Math.round(canvas.clientWidth * SCALE)), h = Math.max(1, Math.round(canvas.clientHeight * SCALE));
    if (canvas.width === w && canvas.height === h) return false;
    canvas.width = w; canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uRes, w, h);
    // unitPx sizes the stirring; swirlPx sizes the pattern (with limits for phones and very wide screens)
    unitPx = Math.min(1100, Math.max(420, canvas.clientWidth * 0.7));
    gl.uniform1f(uUnit, unitPx * SCALE);
    const swirlPx = Math.min(800, Math.max(240, canvas.clientWidth / ACROSS));
    gl.uniform1f(uZoom, unitPx / swirlPx);
    makeGrid();
    return true;
  }
  function draw(now) {
    gl.uniform1f(uT, (now - t0) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.classList.add('ready');
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 30) return;
    const gap = (now - last) / 1000, dt = Math.min(0.05, gap);
    last = now;
    resize();
    stir(dt, gap > 0.25);
    draw(now);
  }
  function start() {
    cancelAnimationFrame(raf); raf = 0;
    resize();
    if (still.matches || document.hidden) draw(performance.now());
    else raf = requestAnimationFrame(frame);
  }

  addEventListener('resize', () => { if (!raf && resize()) draw(performance.now()); });
  document.addEventListener('visibilitychange', start);
  still.addEventListener('change', start);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
  start();
})();
