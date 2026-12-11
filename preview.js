// Photo / video previews for any element with data-img="key" or data-video="key".
// Desktop: the preview glides after the cursor. Touch: tap a dotted word, preview sits at the bottom.
(() => {
  const IMGS = {
    shelly: 'images/shelly.jpg', team: 'images/team.jpg', ftc: 'images/ftc.jpg', purdue: 'images/purdue.jpg',
    argobot: 'images/argobot.jpg', waaw: 'images/waaw.jpg', grad: 'images/grad.jpg', soccer: 'images/soccer.jpg',
    badminton: 'images/badminton.jpg', violin: 'images/violin.jpg', arch: 'images/arch.jpg', spi: 'images/spi.jpg',
    triton: 'images/triton.jpg'
  };
  const VIDS = {
    shelly: { src: 'videos/shelly.mp4', landscape: true },
    shelly2: { src: 'videos/shelly-v2.mp4' },
    follow: { src: 'videos/shelly-follow.mp4' },
    foot: { src: 'videos/shelly-foot.mp4' },
    pid: { src: 'videos/shelly-pid.mp4' },
    timer: { src: 'videos/study-timer.mp4' },
    demo: { src: 'videos/shelly-v1-demo.mp4', landscape: true },
    freespace: { src: 'videos/shelly-freespace.mp4', landscape: true }
  };
  const ALT = {
    shelly: 'Shelly the search robot', team: 'The Argo Robotics team', ftc: 'Argo FTC robot with mecanum wheels',
    purdue: 'Competition robots at Purdue', argobot: 'Preston presenting the Argo robot',
    waaw: 'Teaching a WAAW Foundation class online', grad: 'Preston at his Santa Clara High graduation',
    soccer: 'Preston playing soccer', badminton: 'Preston playing badminton', violin: 'Preston playing violin in orchestra',
    arch: 'Computer architecture slide from the WAAW course', spi: 'Two STM32 Nucleo boards wired for SPI on a breadboard',
    triton: 'Preston with the Triton Robotics robot'
  };

  const pv = document.getElementById('preview');
  const targets = document.querySelectorAll('[data-img],[data-video]');
  if (!pv || !targets.length) return;
  const frame = document.createElement('div');
  frame.className = 'frame';
  pv.appendChild(frame);

  const touch = matchMedia('(hover: none)').matches;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (touch) {
    pv.classList.add('touch');
    const hint = document.querySelector('.hint');
    if (hint) hint.textContent = 'tap the dotted words for photos';
  }

  // build every photo and video once, so switching never shows the previous one
  const media = {};
  for (const k in IMGS) {
    const i = new Image();
    i.src = IMGS[k]; i.alt = ALT[k] || ''; i.decoding = 'async'; i.hidden = true;
    frame.appendChild(i); media['img:' + k] = i;
  }
  for (const k in VIDS) {
    const v = document.createElement('video');
    v.src = VIDS[k].src; v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'metadata'; v.hidden = true;
    if (VIDS[k].landscape) v.classList.add('landscape');
    frame.appendChild(v); media['vid:' + k] = v;
  }

  let cur = null, hiddenAt = -1e9;
  let mouse = { x: 0, y: 0 };
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, prev = 0, snap = true;

  const keyOf = el => el.dataset.video ? 'vid:' + el.dataset.video : 'img:' + el.dataset.img;

  function show(el) {
    const k = keyOf(el), m = media[k];
    if (!m) return;
    if (cur && cur !== m) { cur.hidden = true; if (cur.tagName === 'VIDEO') cur.pause(); }
    m.hidden = false; cur = m;
    // jump straight to the cursor unless we're gliding over from a word we just left
    if (performance.now() - hiddenAt > 250) snap = true;
    const settle = () => { if (cur === m) place(mouse.x, mouse.y); };
    if (m.tagName === 'VIDEO') {
      m.currentTime = 0;
      const p = m.play(); if (p) p.catch(() => {});
      if (m.readyState < 1) { snap = true; m.onloadedmetadata = settle; }
    } else if (!m.complete) { snap = true; m.onload = settle; }
    pv.classList.add('on'); pv.dataset.cur = k;
  }

  function hide() {
    if (!pv.classList.contains('on')) return;
    pv.classList.remove('on'); hiddenAt = performance.now();
    if (cur && cur.tagName === 'VIDEO') cur.pause();
  }

  // aim beside the cursor, flipping sides and clamping so it never leaves the window
  function place(x, y) {
    mouse = { x, y };
    if (touch) return;
    const w = pv.offsetWidth, h = pv.offsetHeight, pad = 16, gap = 28;
    let l = x + gap;
    if (l + w > innerWidth - pad) l = x - w - gap;
    tx = Math.max(pad, l);
    ty = Math.max(pad, Math.min(y - h / 2, innerHeight - h - pad));
    if (snap || reduce.matches) { cx = tx; cy = ty; snap = !w; }
    if (!raf) { prev = performance.now(); raf = requestAnimationFrame(tick); }
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    const k = 1 - Math.exp(-dt * 11);
    cx += (tx - cx) * k; cy += (ty - cy) * k;
    pv.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`;
    const moving = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.3;
    raf = (moving || pv.classList.contains('on')) ? requestAnimationFrame(tick) : 0;
  }

  targets.forEach(el => {
    if (!touch) {
      el.addEventListener('mouseenter', e => { show(el); place(e.clientX, e.clientY); });
      el.addEventListener('mousemove', e => place(e.clientX, e.clientY));
      el.addEventListener('mouseleave', hide);
      el.addEventListener('focus', () => { show(el); const r = el.getBoundingClientRect(); place(r.right, r.top); });
      el.addEventListener('blur', hide);
    } else if (el.classList.contains('pic')) {
      el.addEventListener('click', e => {
        e.stopPropagation();
        (pv.classList.contains('on') && pv.dataset.cur === keyOf(el)) ? hide() : show(el);
      });
    }
  });
  if (touch) document.addEventListener('click', hide);
  else addEventListener('scroll', hide, { passive: true });
})();
