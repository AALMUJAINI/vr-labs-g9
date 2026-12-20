// أصوات المختبرات الافتراضية: كلها مُركّبة بـ Web Audio، فلا تحتاج ملفات صوتية وتعمل دون إنترنت.
// الأصوات مجسّمة (تأتي من مكان الأداة في الغرفة) داخل النظارة، ومعها اهتزاز خفيف لأذرع التحكم.

const KEY = 'vr-labs-g9-muted';
let ctx = null, master = null, dry = null, wet = null, white = null, brown = null, ambient = null;
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch (e) {}
let renderer = null;
const loops = new Map();
const listeners = new Set();

function init() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 1;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  dry = ctx.createGain(); dry.connect(master);
  // صدى غرفة المختبر
  const verb = ctx.createConvolver(); verb.buffer = impulse(1.3, 3.2);
  wet = ctx.createGain(); wet.gain.value = .22;
  wet.connect(verb).connect(master);
  white = noiseBuf(false); brown = noiseBuf(true);
  return ctx;
}
function impulse(sec, decay) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** decay; }
  return b;
}
function noiseBuf(isBrown) {
  const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (isBrown) { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}
function ready() {
  if (!init()) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return !muted;
}

// المخرج: مجسّم إن أُعطي موضعًا (THREE.Vector3 أو {x,y,z})، مع إرسال إلى الصدى
function out(p, verbAmt = 1) {
  const g = ctx.createGain();
  let node = g;
  if (p && renderer?.xr?.isPresenting) {
    const pan = ctx.createPanner();
    pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = .6; pan.rolloffFactor = .8;
    if (pan.positionX) { pan.positionX.value = p.x; pan.positionY.value = p.y; pan.positionZ.value = p.z; } else pan.setPosition(p.x, p.y, p.z);
    g.connect(pan); node = pan;
  }
  node.connect(dry);
  if (verbAmt) { const s = ctx.createGain(); s.gain.value = verbAmt; node.connect(s).connect(wet); }
  return g;
}
function env(param, t, peak, a, d, floor = .0001) {
  param.cancelScheduledValues(t);
  param.setValueAtTime(floor, t);
  param.linearRampToValueAtTime(peak, t + a);
  param.exponentialRampToValueAtTime(floor, t + a + d);
}
function osc(type, f, t, dur, dest) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  o.connect(dest); o.start(t); o.stop(t + dur + .05); return o;
}
function noise(t, dur, dest, isBrown = false, loop = false) {
  const s = ctx.createBufferSource(); s.buffer = isBrown ? brown : white; s.loop = loop || dur > 1.9;
  s.connect(dest); s.start(t, Math.random() * 1.5); if (!loop) s.stop(t + dur + .05); return s;
}
function filt(type, f, q = 1) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- الأصوات القصيرة ----------
const S = {
  // نغمة عامة (تحل محل beep القديمة) بغلاف ناعم
  tone(f = 660, d = .08, type = 'sine', vol = .08, p) {
    const t = ctx.currentTime, g = out(p, .6); env(g.gain, t, vol * 1.2, .006, d + .05);
    osc(type === 'square' || type === 'sawtooth' ? 'triangle' : type, f, t, d + .1, g);
  },
  // نقرة زر خفيفة
  tap(p) {
    const t = ctx.currentTime, g = out(p, .3);
    env(g.gain, t, .16, .002, .05);
    const o = osc('sine', 1700, t, .08, g); o.frequency.exponentialRampToValueAtTime(700, t + .05);
    const ng = ctx.createGain(); env(ng.gain, t, .08, .001, .02); const bp = filt('bandpass', 3500, 1.5);
    noise(t, .04, bp); bp.connect(ng).connect(g);
  },
  // تحويم الشعاع على أداة
  hover(p) {
    const t = ctx.currentTime, g = out(p, .2); env(g.gain, t, .035, .002, .035);
    osc('sine', 2600, t, .05, g);
  },
  // معلومة / اختيار
  blip(p) {
    const t = ctx.currentTime, g = out(p, .6); env(g.gain, t, .09, .005, .16);
    const o = osc('sine', 880, t, .2, g); o.frequency.exponentialRampToValueAtTime(1320, t + .06);
    const g2 = ctx.createGain(); env(g2.gain, t, .03, .005, .1); osc('sine', 2640, t, .15, g2); g2.connect(g);
  },
  // إجابة صحيحة / نجاح التجربة: أربع نغمات صاعدة كالأجراس
  success(p) {
    const t0 = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const t = t0 + i * .085, g = out(p, 1); env(g.gain, t, i === 3 ? .14 : .1, .006, i === 3 ? .9 : .35);
      osc('triangle', f, t, 1, g);
      const h = ctx.createGain(); env(h.gain, t, .025, .004, .3); osc('sine', f * 3, t, .4, h); h.connect(g);
    });
  },
  // خطأ: نغمتان هابطتان ناعمتان
  error(p) {
    const t0 = ctx.currentTime;
    [[311, 0], [233, .13]].forEach(([f, dt]) => {
      const t = t0 + dt, g = out(p, .5), lp = filt('lowpass', 1100); lp.connect(g);
      env(g.gain, t, .13, .01, .22);
      const o = osc('sawtooth', f, t, .3, lp); o.frequency.linearRampToValueAtTime(f * .94, t + .25);
    });
  },
  // نتيجة سالبة (لا تغيّر) بلا إحساس بالخطأ
  neutral(p) {
    const t = ctx.currentTime, g = out(p, .8); env(g.gain, t, .1, .004, .4);
    osc('sine', 440, t, .5, g);
    const h = ctx.createGain(); env(h.gain, t, .04, .002, .08); osc('sine', 1760, t, .12, h); h.connect(g);
  },
  // انتقال / حركة أداة في الهواء
  whoosh(p, d = .45, vol = .18) {
    const t = ctx.currentTime, g = out(p, .7), bp = filt('bandpass', 400, 1.2);
    bp.frequency.setValueAtTime(350, t); bp.frequency.exponentialRampToValueAtTime(1800, t + d * .45); bp.frequency.exponentialRampToValueAtTime(500, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + d * .45); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    noise(t, d, bp); bp.connect(g);
  },
  // رنين زجاج
  clink(p, vol = .1) {
    const t = ctx.currentTime, base = rnd(1700, 2200);
    [1, 2.76, 5.4, 8.93].forEach((m, i) => { const g = out(p, .9); env(g.gain, t, vol / (i + 1), .001, .5 / (1 + i * .6)); osc('sine', base * m, t, .6, g); });
  },
  // انزلاق شريحة زجاجية
  slide(p, d = .5) {
    const t = ctx.currentTime, g = out(p, .5), bp = filt('bandpass', 2600, 2.5);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.07, t + .08); g.gain.linearRampToValueAtTime(.05, t + d * .8); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    noise(t, d, bp); bp.connect(g);
  },
  // قطرة
  drip(p, vol = .16) {
    const t = ctx.currentTime, g = out(p, 1); env(g.gain, t, vol, .003, .12);
    const f = rnd(500, 750), o = osc('sine', f, t, .16, g); o.frequency.exponentialRampToValueAtTime(f * 2.6, t + .05);
  },
  // فقاعة واحدة
  bubble(p, vol = .07) {
    const t = ctx.currentTime, g = out(p, .9); env(g.gain, t, vol, .002, .05);
    const f = rnd(350, 900), o = osc('sine', f, t, .08, g); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + .04);
  },
  // سكب سائل
  pour(p, d = .8) {
    const t = ctx.currentTime, g = out(p, .8), lp = filt('lowpass', 1400), bp = filt('bandpass', 700, .8);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.16, t + .1); g.gain.linearRampToValueAtTime(.1, t + d * .7); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 9; lg.gain.value = 300; lfo.connect(lg).connect(bp.frequency); lfo.start(t); lfo.stop(t + d);
    noise(t, d, lp); lp.connect(bp).connect(g);
    for (let i = 0; i < Math.round(d * 7); i++) setTimeout(() => S.bubble(p, .05), rnd(0, d * 1000));
  },
  // رشّة عند غمر جسم في الماء
  splash(p, size = 1) {
    const t = ctx.currentTime, g = out(p, 1), lp = filt('lowpass', 3500);
    lp.frequency.setValueAtTime(4000, t); lp.frequency.exponentialRampToValueAtTime(350, t + .5);
    env(g.gain, t, .22 * size, .005, .5);
    noise(t, .55, lp); lp.connect(g);
    for (let i = 0; i < 6 * size; i++) setTimeout(() => S.bubble(p, .06), 80 + rnd(0, 700));
  },
  // بريق خفيف أثناء تغيّر اللون
  shimmer(p, d = 1.2) {
    const n = Math.round(d * 9);
    for (let i = 0; i < n; i++) setTimeout(() => {
      if (!ready()) return; const t = ctx.currentTime, g = out(p, 1);
      env(g.gain, t, .025, .01, .3); osc('sine', rnd(1800, 4200), t, .35, g);
    }, (i / n) * d * 1000);
  },
  // ظهور نموذج / تكبير
  pop(p) {
    const t = ctx.currentTime, g = out(p, .7); env(g.gain, t, .13, .003, .12);
    const o = osc('sine', 380, t, .15, g); o.frequency.exponentialRampToValueAtTime(980, t + .07);
  },
  // ضربة مكتومة (مطرقة / وضع جسم ثقيل)
  thud(p, vol = .3) {
    const t = ctx.currentTime, g = out(p, .5); env(g.gain, t, vol, .002, .18);
    const o = osc('sine', 150, t, .22, g); o.frequency.exponentialRampToValueAtTime(45, t + .15);
    const ng = ctx.createGain(), lp = filt('lowpass', 900); env(ng.gain, t, vol * .5, .001, .06); noise(t, .08, lp); lp.connect(ng).connect(g);
  },
  // تكسّر
  crack(p) {
    for (let i = 0; i < 4; i++) setTimeout(() => {
      if (!ready()) return; const t = ctx.currentTime, g = out(p, .8), hp = filt('highpass', rnd(1500, 3000));
      env(g.gain, t, .2 - i * .04, .001, .05 + i * .02); noise(t, .1, hp); hp.connect(g);
    }, i * rnd(25, 60));
  },
  // تكّة ساعة / تسجيل قراءة
  tick(p, vol = .07) {
    const t = ctx.currentTime, g = out(p, .4); env(g.gain, t, vol, .001, .03);
    osc('sine', 1500, t, .05, g); const h = ctx.createGain(); env(h.gain, t, vol * .6, .001, .015); osc('square', 3200, t, .03, h); h.connect(g);
  },
  // زر ميكانيكي (ساعة الإيقاف)
  click(p) {
    const t = ctx.currentTime, g = out(p, .3), hp = filt('highpass', 2000);
    env(g.gain, t, .18, .001, .025); noise(t, .04, hp); hp.connect(g);
    const g2 = out(p, .3); env(g2.gain, t + .045, .1, .001, .02); const hp2 = filt('highpass', 2600); noise(t + .045, .03, hp2); hp2.connect(g2);
  },
  // جهاز رقمي (بوابة ضوئية / ميزان)
  digital(p, f = 2000) {
    const t = ctx.currentTime, g = out(p, .3), lp = filt('lowpass', 3000); lp.connect(g);
    env(g.gain, t, .06, .002, .07); osc('square', f, t, .1, lp);
  },
  // رفع وخفض الطاولة (محرك)
  motor(up = true) {
    const t = ctx.currentTime, g = out(null, .3), lp = filt('lowpass', 600);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.07, t + .04); g.gain.exponentialRampToValueAtTime(.0001, t + .3);
    const o = osc('sawtooth', up ? 90 : 130, t, .32, lp); o.frequency.linearRampToValueAtTime(up ? 130 : 90, t + .3); lp.connect(g);
  },
  // مرور ثقل البندول
  swish(p, vol = .06) {
    const t = ctx.currentTime, g = out(p, .5), bp = filt('bandpass', 900, 1.5);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .12); g.gain.exponentialRampToValueAtTime(.0001, t + .3);
    noise(t, .32, bp); bp.connect(g);
  },
  // إضاءة المصباح / مرور التيار
  zap(p) {
    const t = ctx.currentTime, g = out(p, .4), lp = filt('lowpass', 1400); lp.connect(g);
    env(g.gain, t, .1, .004, .35); osc('sawtooth', 100, t, .4, lp); osc('sawtooth', 200.5, t, .4, lp);
    S.click(p);
  },
  // سقوط دبوس معدني صغير
  plink(p) {
    const t = ctx.currentTime, f = rnd(2800, 3600);
    [1, 2.4, 4.1].forEach((m, i) => { const g = out(p, .8); env(g.gain, t, .07 / (i + 1), .001, .18); osc('sine', f * m, t, .25, g); });
    setTimeout(() => ready() && S.tick(p, .05), 120);
  },
  // اشتعال الموقد
  ignite(p) {
    const t = ctx.currentTime, g = out(p, .6), lp = filt('lowpass', 300);
    lp.frequency.exponentialRampToValueAtTime(2500, t + .08); lp.frequency.exponentialRampToValueAtTime(500, t + .6);
    env(g.gain, t, .3, .02, .6); noise(t, .7, lp); lp.connect(g);
    S.click(p);
  },
  // التقاط (المسطرة)
  catch(p) {
    const t = ctx.currentTime, g = out(p, .4), bp = filt('bandpass', 1200, 1);
    env(g.gain, t, .25, .001, .07); noise(t, .1, bp); bp.connect(g);
    S.thud(p, .12);
  },
  // سقوط مسطرة على الطاولة
  clatter(p) {
    [0, 110, 190, 250].forEach((ms, i) => setTimeout(() => { if (!ready()) return; S.thud(p, .22 / (i + 1)); S.tick(p, .08 / (i + 1)); }, ms));
  },
  // استعداد: تكّتان
  ready(p) { S.tick(p, .08); setTimeout(() => ready() && S.tick(p, .08), 220); },
  // مسح الجدول
  erase(p) {
    const t = ctx.currentTime, g = out(p, .4), hp = filt('bandpass', 3000, .8);
    hp.frequency.exponentialRampToValueAtTime(900, t + .25);
    env(g.gain, t, .1, .01, .25); noise(t, .3, hp); hp.connect(g);
  },
  // دوران / إيقاف النموذج
  whirr(p, on = true) {
    const t = ctx.currentTime, g = out(p, .5), lp = filt('lowpass', 1500); lp.connect(g);
    env(g.gain, t, .06, .03, .35);
    const o = osc('triangle', on ? 220 : 520, t, .4, lp); o.frequency.exponentialRampToValueAtTime(on ? 520 : 220, t + .35);
  },
  // الدخول إلى الواقع الافتراضي: نغمة ترحيب
  welcome() {
    const t0 = ctx.currentTime;
    [261.63, 392, 523.25, 659.25].forEach((f, i) => {
      const t = t0 + i * .12, g = out(null, 1);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.06, t + .15); g.gain.exponentialRampToValueAtTime(.0001, t + 1.6);
      osc('sine', f, t, 1.7, g); osc('triangle', f * 1.003, t, 1.7, g);
    });
  },
};

// ---------- الأصوات المستمرة (تُبقى ما دام الحدث جاريًا) ----------
const LOOPS = {
  // غليان / فقاعات
  bubbles(p) {
    let level = .5; const id = setInterval(() => { if (Math.random() < level) S.bubble(p, .03 + level * .05); }, 45);
    return { set: v => { level = v; }, stop: () => clearInterval(id) };
  },
  // فوران غاز (التفاعل مع الرخام)
  fizz(p) {
    const g = out(p, .5), hp = filt('highpass', 3500); g.gain.value = 0;
    const src = noise(ctx.currentTime, 0, hp, false, true); hp.connect(g);
    let level = 0; const id = setInterval(() => { if (Math.random() < level * .9) S.bubble(p, .025 + level * .04); }, 35);
    return { set: v => { level = v; g.gain.setTargetAtTime(.012 + v * .05, ctx.currentTime, .1); }, stop: () => { clearInterval(id); g.gain.setTargetAtTime(0, ctx.currentTime, .08); src.stop(ctx.currentTime + .4); } };
  },
  // لهب الموقد
  flame(p) {
    const g = out(p, .4), lp = filt('lowpass', 420); g.gain.value = 0;
    const src = noise(ctx.currentTime, 0, lp, true, true); lp.connect(g);
    g.gain.setTargetAtTime(.32, ctx.currentTime, .15);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.3; lg.gain.value = 90; lfo.connect(lg).connect(lp.frequency); lfo.start();
    return { set: () => {}, stop: () => { g.gain.setTargetAtTime(0, ctx.currentTime, .1); src.stop(ctx.currentTime + .5); lfo.stop(ctx.currentTime + .5); } };
  },
  // تدحرج العربة (يرتفع مع السرعة)
  roll(p) {
    const g = out(p, .3), lp = filt('lowpass', 200); g.gain.value = 0;
    const src = noise(ctx.currentTime, 0, lp, true, true); lp.connect(g);
    return { set: v => { const now = ctx.currentTime; lp.frequency.setTargetAtTime(150 + v * 900, now, .05); g.gain.setTargetAtTime(Math.min(.5, v * .45), now, .05); }, stop: () => { g.gain.setTargetAtTime(0, ctx.currentTime, .05); src.stop(ctx.currentTime + .3); } };
  },
  // تسرّب المذيب في ورق الكروماتوجرافيا (همس خفيف)
  seep(p) {
    const g = out(p, .4), bp = filt('bandpass', 5000, 1.5); g.gain.value = 0;
    const src = noise(ctx.currentTime, 0, bp, false, true); bp.connect(g);
    g.gain.setTargetAtTime(.012, ctx.currentTime, .3);
    return { set: () => {}, stop: () => { g.gain.setTargetAtTime(0, ctx.currentTime, .1); src.stop(ctx.currentTime + .4); } };
  },
};

function startAmbient() {
  if (ambient || !ctx) return;
  // صوت غرفة هادئ جدًا يعطي إحساسًا بالمكان
  const g = ctx.createGain(), lp = filt('lowpass', 260); g.gain.value = 0; g.connect(master);
  noise(ctx.currentTime, 0, lp, true, true); lp.connect(g);
  g.gain.setTargetAtTime(.05, ctx.currentTime, 2);
  ambient = g;
}

export const sfx = {
  // يُستدعى مرة واحدة: لربط الأصوات المجسّمة والاهتزاز بجلسة الواقع الافتراضي
  attach(r) { renderer = r; },
  // يفتح الصوت عند أول لمسة (المتصفحات تمنع الصوت قبل تفاعل المستخدم)
  unlock() { if (ready()) startAmbient(); },
  play(name, ...args) { try { if (ready()) { startAmbient(); S[name]?.(...args); } } catch (e) {} },
  // صوت مستمر بالاسم: يبدأ إن لم يكن يعمل، ويحدّث شدته (0..1)
  keep(name, level = 1, p) {
    try {
      if (!ready()) return;
      let l = loops.get(name);
      if (!l) { l = LOOPS[name](p); loops.set(name, l); }
      l.set(level);
    } catch (e) {}
  },
  stop(name) { const l = loops.get(name); if (l) { try { l.stop(); } catch (e) {} loops.delete(name); } },
  stopAll() { for (const k of [...loops.keys()]) sfx.stop(k); },
  get muted() { return muted; },
  setMuted(m) {
    muted = !!m;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) {}
    if (muted) sfx.stopAll();
    if (init()) { master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, .05); if (!muted) { ready(); startAmbient(); } }
    listeners.forEach(f => f(muted));
  },
  toggle() { sfx.setMuted(!muted); return muted; },
  onChange(f) { listeners.add(f); },
  // اهتزاز ذراع التحكم (source = XRInputSource؛ بدونه تهتز الذراعان)
  haptic(strength = .4, ms = 25, source) {
    if (muted) return;
    try {
      const session = renderer?.xr?.getSession?.(); if (!session) return;
      for (const s of session.inputSources) {
        if (source && s !== source) continue;
        const a = s.gamepad?.hapticActuators?.[0];
        if (a?.pulse) a.pulse(strength, ms); else a?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength });
      }
    } catch (e) {}
  },
  // تحديث موضع الأذن مع رأس المستخدم (كل إطار)
  listen(camera) {
    if (!ctx || !renderer?.xr?.isPresenting) return;
    const e = camera.matrixWorld.elements, L = ctx.listener, t = ctx.currentTime;
    const fx = -e[8], fy = -e[9], fz = -e[10], ux = e[4], uy = e[5], uz = e[6];
    if (L.positionX) {
      L.positionX.setValueAtTime(e[12], t); L.positionY.setValueAtTime(e[13], t); L.positionZ.setValueAtTime(e[14], t);
      L.forwardX.setValueAtTime(fx, t); L.forwardY.setValueAtTime(fy, t); L.forwardZ.setValueAtTime(fz, t);
      L.upX.setValueAtTime(ux, t); L.upY.setValueAtTime(uy, t); L.upZ.setValueAtTime(uz, t);
    } else { L.setPosition(e[12], e[13], e[14]); L.setOrientation(fx, fy, fz, ux, uy, uz); }
  },
};

// افتح الصوت عند أول تفاعل
['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => sfx.unlock(), { once: true, passive: true }));
