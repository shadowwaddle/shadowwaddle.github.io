// Flowing background: domain-warped noise in the site's navy palette, drawn on <canvas id="bg">.
// Renders at reduced resolution (the image is soft anyway) and ~30fps; one still frame if
// the visitor prefers reduced motion. Without WebGL the CSS gradient on <html> shows instead.
(() => {
  const canvas = document.getElementById('bg');
  if (!canvas) return;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;

  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec2 res; uniform float unit; uniform float t;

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

  const SCALE = 0.5; // buffer pixels per CSS pixel
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const t0 = performance.now() - 40000; // start mid-flow rather than at the noise origin
  let last = 0, raf = 0;

  function resize() {
    const w = Math.max(1, Math.round(canvas.clientWidth * SCALE)), h = Math.max(1, Math.round(canvas.clientHeight * SCALE));
    if (canvas.width === w && canvas.height === h) return false;
    canvas.width = w; canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uRes, w, h);
    // one noise "unit" in buffer pixels: big soft shapes on phones, not too many on wide screens
    gl.uniform1f(uUnit, Math.min(1100, Math.max(420, canvas.clientWidth * 0.7)) * SCALE);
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
    last = now;
    resize();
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
