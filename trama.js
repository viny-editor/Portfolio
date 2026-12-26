/* Textura de losangos presa em cada bloco.
   Fica parada; perto do cursor os pontos só se afastam de leve (sem brilho). */
(function () {
  var VERT = [
    'attribute vec3 p;',                                   // x, y, limiar (dither ordenado)
    'uniform vec2 tam, m, r; uniform float dpr, liga, raio, modo, forca; uniform vec4 onda[4];',
    'varying float alfa;',
    'float h(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}',
    'float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);',
    '  return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}',
    'void main(){',
    '  float mancha=.6*n(p.xy/190.)+.4*n(p.xy/70.);',
    // modo 0: bloco inteiro, em nuvens / modo 1 (showreel): só na faixa de baixo
    '  float faixa=modo>.5 ? smoothstep(.74,.98,p.y/tam.y) : 1.;',
    '  float f=clamp(.2+.8*mancha*mancha,0.,1.)*faixa;',
    '  float some=min(tam.y*.3,220.);',
    '  float borda=modo>.5 ? 1.-smoothstep(tam.y-70.,tam.y,p.y) : smoothstep(0.,some,p.y)*smoothstep(0.,some,tam.y-p.y);',
    // cursor: os pontos abrem espaço, sem mudar de cor
    '  vec2 dm=p.xy-m, dr=p.xy-r; float q=length(dm)/raio, qr=length(dr)/raio;',
    '  vec2 sai=(dm/raio*26.*exp(-q*q*1.4) + dr/raio*9.*exp(-qr*qr*1.4))*liga;',
    '  for(int i=0;i<4;i++){ vec2 o=p.xy-onda[i].xy; float l=length(o), w=(l-onda[i].z)/34.;',
    '    sai+=o/max(l,1.)*exp(-w*w)*onda[i].w*7.; }',
    '  float ve=smoothstep(p.z-.12,p.z+.12,f);',
    '  alfa=ve*(.16+.26*f)*forca*borda*faixa;',
    '  gl_PointSize=alfa<.01?0.:(1.6+1.*f)*dpr;',
    '  vec2 z=(p.xy+sai)/tam*2.-1.; gl_Position=vec4(z.x,-z.y,0.,1.);',
    '}'].join('\n');
  var FRAG = [
    'precision mediump float; varying float alfa; uniform vec3 cor;',
    'void main(){ vec2 d=abs(gl_PointCoord-.5)*2.; float a=(1.-smoothstep(.75,1.2,d.x+d.y))*alfa;', // losango
    '  gl_FragColor=vec4(cor*a,a); }'].join('\n');
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  // cor dos pontos conforme o fundo do bloco
  var CORES = {
    '#020611': { cor: [.17, .36, .74], forca: 1 },
    '#08183c': { cor: [.22, .44, .86], forca: .8 },
    '#06130d': { cor: [.16, .50, .34], forca: .9 },
    '#ece8df': { cor: [.07, .13, .32], forca: .35 },
    '#e0243a': { cor: [.45, .02, .09], forca: .8 }
  };

  var blocos = [];
  var mouse = { x: -9999, y: -9999, dentro: false }, ondas = [], pedido = 0, antes = 0;

  function bloco(sec) {
    var hero = sec.classList.contains('hero');
    var canvas = document.createElement('canvas');
    canvas.className = hero ? 'trama-hero' : 'trama-bloco'; canvas.setAttribute('aria-hidden', 'true');
    if (hero) sec.querySelector('.shade').after(canvas); else sec.prepend(canvas);
    var gl = canvas.getContext('webgl', { antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return canvas.remove();
    var pg = gl.createProgram();
    [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(function (s) {
      var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(sh));
      gl.attachShader(pg, sh);
    });
    gl.linkProgram(pg);
    if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) return canvas.remove();
    gl.useProgram(pg);
    var U = {};
    ['tam', 'm', 'r', 'dpr', 'liga', 'raio', 'modo', 'forca', 'cor', 'onda'].forEach(function (k) { U[k] = gl.getUniformLocation(pg, k); });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    var loc = gl.getAttribLocation(pg, 'p'), total = 0;
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    var tema = CORES[sec.dataset.bg] || CORES['#020611'];
    gl.uniform3fv(U.cor, tema.cor); gl.uniform1f(U.forca, tema.forca);
    gl.uniform1f(U.modo, hero ? 1 : 0);

    var b = { canvas: canvas, liga: 0, x: 0, y: 0, rx: 0, ry: 0, sujo: true, visivel: false };
    b.medir = function () {
      var W = canvas.clientWidth, H = canvas.clientHeight; if (!W || !H) return;
      var dpr = Math.min(2, devicePixelRatio || 1);
      canvas.width = W * dpr; canvas.height = H * dpr; gl.viewport(0, 0, canvas.width, canvas.height);
      var passo = 7, pts = [];                         // linhas alternadas deslocadas = losango
      for (var j = 0; j * passo < H; j++)
        for (var i = j % 2; i * passo < W; i += 2)
          pts.push(i * passo, j * passo, (BAYER[((j >> 1) % 4) * 4 + (i >> 1) % 4] + .5) / 16);
      total = pts.length / 3;
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
      gl.uniform2f(U.tam, W, H); gl.uniform1f(U.dpr, dpr); gl.uniform1f(U.raio, W < 700 ? 90 : 150);
      b.sujo = true; acordar();
    };
    b.desenhar = function (on, caixa) {
      gl.uniform2f(U.m, b.x, b.y); gl.uniform2f(U.r, b.rx, b.ry); gl.uniform1f(U.liga, b.liga);
      var v = new Float32Array(16);
      on.forEach(function (o, i) { v.set([o.x - caixa.left, o.y - caixa.top, o.raio, o.f], i * 4); });
      gl.uniform4fv(U.onda, v);
      gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.POINTS, 0, total); b.sujo = false;
    };
    new ResizeObserver(b.medir).observe(canvas);
    new IntersectionObserver(function (e) { b.visivel = e[0].isIntersecting; if (b.visivel) { b.sujo = true; acordar(); } }).observe(canvas);
    blocos.push(b);
  }

  // só desenha quando algo muda; parado, não gasta nada
  function acordar() { if (!pedido) pedido = requestAnimationFrame(quadro); }
  function quadro(agora) {
    pedido = 0;
    var dt = Math.min(.05, (agora - antes) / 1000 || .016); antes = agora;
    var a = 1 - Math.exp(-dt * 16), lento = 1 - Math.exp(-dt * 5), segue = false;
    ondas = ondas.filter(function (o) { return agora - o.inicio < 1400; });
    var on = ondas.map(function (o) {
      var p = Math.max(0, (agora - o.inicio) / 1400);
      return { x: o.x, y: o.y, raio: (1 - Math.pow(1 - p, 2.2)) * 480, f: Math.pow(1 - p, 1.4) * Math.min(1, p * 9) };
    });
    blocos.forEach(function (b) {
      if (!b.visivel) { b.liga = 0; return; }
      var c = b.canvas.getBoundingClientRect();
      var x = mouse.x - c.left, y = mouse.y - c.top;
      var alvo = mouse.dentro && x >= 0 && x <= c.width && y >= 0 && y <= c.height ? 1 : 0;
      if (alvo) {
        if (b.liga < .02) { b.x = b.rx = x; b.y = b.ry = y; }
        b.x += (x - b.x) * a; b.y += (y - b.y) * a;
      }
      b.rx += (b.x - b.rx) * lento; b.ry += (b.y - b.ry) * lento;
      b.liga += (alvo - b.liga) * lento;
      if (Math.abs(alvo - b.liga) < .005) b.liga = alvo;
      var andando = alvo && Math.abs(x - b.rx) + Math.abs(y - b.ry) > .5;
      var mexe = b.liga !== alvo || andando || on.length > 0;
      if (mexe || b.sujo || b.tinhaOnda) b.desenhar(on, c);
      b.tinhaOnda = on.length > 0;
      if (mexe || b.tinhaOnda) segue = true;
    });
    if (segue) acordar();
  }

  function apontar(e) { mouse.x = e.clientX; mouse.y = e.clientY; mouse.dentro = true; acordar(); }
  addEventListener('pointermove', apontar, { passive: true });
  addEventListener('pointerdown', function (e) {
    apontar(e);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      ondas.push({ x: e.clientX, y: e.clientY, inicio: performance.now() }); if (ondas.length > 4) ondas.shift();
    }
  }, { passive: true });
  function sair() { mouse.dentro = false; acordar(); }
  document.documentElement.addEventListener('pointerleave', sair);
  addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') sair(); }, { passive: true });
  addEventListener('pointercancel', sair, { passive: true });
  addEventListener('scroll', acordar, { passive: true });   // o bloco anda sob o cursor parado

  var secoes = [].slice.call(document.querySelectorAll('main [data-bg]'));
  secoes.filter(function (sec) { return !sec.classList.contains('hero'); }).forEach(bloco);   // o showreel fica sem textura
})();
