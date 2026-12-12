/* social-anim.js — animated (video) versions of any Social Studio graphic (owner, Dec 11 2026: "animate our social posts").
 *
 * Works on every template without touching its draw code:
 *   1. record(ctx)  — the graphic is drawn once through a Proxy that runs every canvas call AND writes it down.
 *   2. plan(ops)    — a dry run measures where each draw lands (rows, bars, text, logos) and gives it a start time:
 *                     top-to-bottom, slightly left-to-right, so rows build in order. Full-frame backgrounds show at once.
 *   3. drawAt(c, t) — replays the calls at time t: each piece fades + rises in, bars/row bands wipe in from the left,
 *                     numbers count up to their value.
 *   4. video(cv)    — plays the timeline on the canvas and records it (MediaRecorder; MP4 where the browser can, else WebM).
 */
(function(g){
  var DRAW = { fill:1, stroke:1, fillRect:1, strokeRect:1, fillText:1, strokeText:1, drawImage:1, putImageData:1 };
  var SKIP = { measureText:1, getImageData:1, isPointInPath:1, isPointInStroke:1, getTransform:1, getLineDash:1,
               createLinearGradient:1, createRadialGradient:1, createConicGradient:1, createPattern:1, createImageData:1, getContextAttributes:1 };

  // a context that draws for real and keeps a list of what it did
  function record(real){
    var ops = [];
    var px = new Proxy(real, {
      get: function(t, k){ var v = t[k];
        if(typeof v !== 'function') return v;
        return function(){ var a = [].slice.call(arguments); if(!SKIP[k]) ops.push([k, a]); return v.apply(t, a); }; },
      set: function(t, k, v){ ops.push(['=', k, v]); t[k] = v; return true; }
    });
    return { ctx: px, ops: ops };
  }

  var NUM = /^([+\-−$#]?)(\d[\d,]*(?:\.\d+)?)([%MKk×x]?)$/;
  function numOf(s){ if(typeof s !== 'string') return null; var m = s.trim().match(NUM); if(!m) return null;
    var v = +m[2].replace(/,/g, ''), dec = (m[2].split('.')[1] || '').length;
    // ranks / small counts ("1", "12") don't count up — only stats: decimals, %, $, or bigger values
    if(!dec && !m[3] && m[1] !== '$' && v < 40) return null;
    if(/^(19|20)\d\d$/.test(m[2])) return null;   // years
    return { pre: m[1], v: v, dec: dec, suf: m[3], comma: m[2].indexOf(',') > -1 }; }
  function fmtNum(n, f){ var s = f.dec ? n.toFixed(f.dec) : String(Math.round(n));
    if(f.comma){ var p = s.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); s = p.join('.'); }
    return f.pre + s + f.suf; }

  // dry run: where does every draw land, and when should it come in
  function plan(ops, W, H, o){
    o = o || {};
    var spread = o.spread || 2.2, dur = o.dur || .7, lead = o.lead || .3;   // slower build (owner, Dec 12)
    var c = document.createElement('canvas'); c.width = W; c.height = H; var x = c.getContext('2d');
    var bb = null, items = [];
    function add(px, py){ var m = x.getTransform(), X = m.a*px + m.c*py + m.e, Y = m.b*px + m.d*py + m.f;
      if(!bb) bb = [X, Y, X, Y]; else { bb[0] = Math.min(bb[0], X); bb[1] = Math.min(bb[1], Y); bb[2] = Math.max(bb[2], X); bb[3] = Math.max(bb[3], Y); } }
    function box(x0, y0, w, h){ add(x0, y0); add(x0 + w, y0); add(x0, y0 + h); add(x0 + w, y0 + h); }
    var last = 0;
    ops.forEach(function(op, i){
      var k = op[0], a = op[1];
      if(k === '='){ try{ x[a] = op[2]; }catch(e){} return; }
      switch(k){
        case 'beginPath': bb = null; break;
        case 'moveTo': case 'lineTo': add(a[0], a[1]); break;
        case 'quadraticCurveTo': add(a[0], a[1]); add(a[2], a[3]); break;
        case 'bezierCurveTo': add(a[0], a[1]); add(a[2], a[3]); add(a[4], a[5]); break;
        case 'arcTo': add(a[0], a[1]); add(a[2], a[3]); break;
        case 'rect': case 'roundRect': box(a[0], a[1], a[2], a[3]); break;
        case 'arc': box(a[0] - a[2], a[1] - a[2], 2*a[2], 2*a[2]); break;
        case 'ellipse': box(a[0] - a[2], a[1] - a[3], 2*a[2], 2*a[3]); break;
      }
      var b = null, kind = '';
      if(DRAW[k]){
        if(k === 'fill' || k === 'stroke'){ b = (a[0] && typeof a[0] === 'object') ? [0, 0, W, H] : (bb ? bb.slice() : null); kind = 'path'; }
        else if(k === 'fillRect' || k === 'strokeRect'){ var s0 = bb; bb = null; box(a[0], a[1], a[2], a[3]); b = bb; bb = s0; kind = 'rect'; }
        else if(k === 'fillText' || k === 'strokeText'){ var w = x.measureText(String(a[0])).width, al = x.textAlign, x0 = a[1] - (al === 'center' ? w/2 : (al === 'right' || al === 'end') ? w : 0);
          var fs = parseFloat((x.font.match(/(\d+(?:\.\d+)?)px/) || [0, 20])[1]); var s1 = bb; bb = null; box(x0, a[2] - fs*.8, w, fs); b = bb; bb = s1; kind = 'text'; }
        else if(k === 'drawImage'){ var n = a.length, dx = n >= 9 ? a[5] : a[1], dy = n >= 9 ? a[6] : a[2], im = a[0],
            dw = n >= 9 ? a[7] : n >= 5 ? a[3] : (im.naturalWidth || im.width), dh = n >= 9 ? a[8] : n >= 5 ? a[4] : (im.naturalHeight || im.height);
          var s2 = bb; bb = null; box(dx, dy, dw, dh); b = bb; bb = s2; kind = 'img'; }
        else { b = [0, 0, W, H]; kind = 'img'; }
        if(!b) b = [0, 0, W, H];
        var bw = b[2] - b[0], bh = b[3] - b[1], cx = (b[0] + b[2])/2, cy = (b[1] + b[3])/2, it = { i: i, kind: kind };
        if(bw*bh >= W*H*.4){ it.t0 = 0; it.d = 0; }   // backgrounds, full-frame washes: there from the first frame
        else {
          it.t0 = lead + spread*Math.max(0, Math.min(1, cy/H)) + .14*Math.max(0, Math.min(1, cx/W)); it.d = dur;
          // a template's bands (e.g. the Top 10 countdown): rows come in at their own times, left to right; badges pop
          var bd = null; (o.bands || []).forEach(function(b){ if(!bd && cy >= b.y0 && cy < b.y1) bd = b; });
          if(bd){ it.t0 = bd.t0 + (bd.dx || .3)*Math.max(0, Math.min(1, cx/W)); it.d = bd.d || dur;
            if(bd.popX != null && cx >= bd.popX){ it.pop = 1; it.cx = cx; it.cy = cy; it.t0 = bd.t0 + (bd.dx || .3) + .1; it.d = .45; } }
          else if(o.bands && o.bands.length){ it.t0 = lead + .6*Math.max(0, Math.min(1, cy/H)); }   // header/footer: early
          if(kind === 'rect' && k === 'fillRect' && bw >= bh*3 && bw > 24) it.grow = 1;   // bars + row bands wipe in
          if(kind === 'text'){ var f = numOf(a[0]); if(f) it.num = f; }
          if(kind !== 'path' && !it.pop) it.rise = Math.min(22, Math.max(8, bh*.35));
          last = Math.max(last, it.t0 + it.d);
        }
        items[i] = it;
      }
      try{ x[k].apply(x, a); }catch(e){}
    });
    // scenes (a template's own extra beats, e.g. the quadrant's zone tour): one after another once the graphic has built
    var scenes = (o.scenes || []).slice(), at = last + .5;
    scenes.forEach(function(sc){ sc.t0 = at; sc.din = sc.din || .45; sc.hold = sc.hold || 1.7; sc.dout = sc.dout || .45; at += sc.din + sc.hold + sc.dout + (sc.gap != null ? sc.gap : .12); });
    if(scenes.length) last = at;
    return { ops: ops, items: items, W: W, H: H, end: last, scenes: scenes };
  }

  function ease(p){ p = Math.max(0, Math.min(1, p)); return 1 - Math.pow(1 - p, 3); }

  // the graphic at time t (seconds)
  function drawAt(cv, pl, t){
    if(cv.width !== pl.W || cv.height !== pl.H){ cv.width = pl.W; cv.height = pl.H; }
    var x = cv.getContext('2d'); if(x.reset) x.reset(); else { cv.width = pl.W; x = cv.getContext('2d'); }
    var ops = pl.ops, items = pl.items;
    for(var i = 0; i < ops.length; i++){
      var op = ops[i], k = op[0], a = op[1];
      if(k === '='){ try{ x[a] = op[2]; }catch(e){} continue; }
      var it = items[i];
      if(!it || !it.d){ try{ x[k].apply(x, a); }catch(e){} continue; }
      var p = (t - it.t0)/it.d; if(p <= 0) continue;
      if(p >= 1){ try{ x[k].apply(x, a); }catch(e){} continue; }
      var e = ease(p), ga = x.globalAlpha;
      x.save(); x.globalAlpha = ga*Math.min(1, p*1.6);
      if(it.rise) x.translate(0, (1 - e)*it.rise);
      if(it.pop){ var q = Math.min(1, p), c1 = 1.9, sc = 1 + (c1 + 1)*Math.pow(q - 1, 3) + c1*Math.pow(q - 1, 2); x.globalAlpha = ga*Math.min(1, p*3);
        x.translate(it.cx, it.cy); x.scale(Math.max(.01, sc), Math.max(.01, sc)); x.translate(-it.cx, -it.cy); }
      try{
        if(it.grow){ x.fillRect(a[0], a[1], a[2]*e, a[3]); }
        else if(it.num){ var b = a.slice(); b[0] = fmtNum(it.num.v*e, it.num); x[k].apply(x, b); }
        else x[k].apply(x, a);
      }catch(er){}
      x.restore();
    }
    (pl.scenes || []).forEach(function(sc){ var lt = t - sc.t0, T = sc.din + sc.hold + sc.dout; if(lt <= 0 || lt >= T) return;
      var a = lt < sc.din ? ease(lt/sc.din) : lt < sc.din + sc.hold ? 1 : 1 - ease((lt - sc.din - sc.hold)/sc.dout);
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.setLineDash([]); x.filter = 'none'; x.globalCompositeOperation = 'source-over';
      try{ sc.draw(x, a, lt); }catch(e){ console.warn(e); } x.restore(); });
  }

  function mime(){
    var M = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    if(!g.MediaRecorder) return null;
    for(var i = 0; i < M.length; i++) if(MediaRecorder.isTypeSupported(M[i])) return M[i];
    return null;
  }


  // ── frame-exact MP4 (WebCodecs H.264 + a small MP4 writer): every frame drawn at i/30 s, so the video never stutters
  //    or slows down on a busy phone, and it encodes faster than real time. Chrome, Edge, Safari 16.4+.
  function u32(n){ return [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255]; }
  function u16(n){ return [n >>> 8 & 255, n & 255]; }
  function str(s){ return s.split('').map(function(c){ return c.charCodeAt(0); }); }
  function cat(parts){ var n = 0; parts.forEach(function(p){ n += p.length; }); var o = new Uint8Array(n), at = 0;
    parts.forEach(function(p){ o.set(p, at); at += p.length; }); return o; }
  function box(type){ var kids = [].slice.call(arguments, 1).map(function(k){ return k instanceof Uint8Array ? k : new Uint8Array(k); });
    var body = cat(kids); return cat([new Uint8Array(u32(body.length + 8).concat(str(type))), body]); }
  function full(type, v, f){ return box.apply(null, [type, [v].concat(u32(f).slice(1))].concat([].slice.call(arguments, 3))); }
  var MATRIX = [].concat(u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000));
  function mp4(samples, avcC, W, H, fps){
    var n = samples.length, TS = fps*1000, durMs = Math.round(n*1000/fps), sizes = [], keys = [];
    samples.forEach(function(s, i){ sizes = sizes.concat(u32(s.data.length)); if(s.key) keys = keys.concat(u32(i + 1)); });
    function moov(off){
      var avc1 = box('avc1', [0,0,0,0,0,0].concat(u16(1), u16(0), u16(0), u32(0), u32(0), u32(0), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1),
        new Array(32).fill(0), u16(0x18), u16(0xffff)), box('avcC', avcC));
      var stbl = box('stbl',
        full('stsd', 0, 0, u32(1), avc1),
        full('stts', 0, 0, u32(1).concat(u32(n), u32(1000))),
        full('stss', 0, 0, u32(keys.length / 4).concat(keys)),
        full('stsc', 0, 0, u32(1).concat(u32(1), u32(n), u32(1))),
        full('stsz', 0, 0, u32(0).concat(u32(n), sizes)),
        full('stco', 0, 0, u32(1).concat(u32(off))));
      var minf = box('minf', full('vmhd', 0, 1, [0,0,0,0,0,0,0,0]), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl);
      var mdia = box('mdia',
        full('mdhd', 0, 0, u32(0).concat(u32(0), u32(TS), u32(n*1000), u16(0x55c4), u16(0))),
        full('hdlr', 0, 0, u32(0).concat(str('vide'), u32(0), u32(0), u32(0), str('Video'), [0])), minf);
      var trak = box('trak', full('tkhd', 0, 3, u32(0).concat(u32(0), u32(1), u32(0), u32(durMs), u32(0), u32(0), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(W << 16), u32(H << 16))), mdia);
      return box('moov', full('mvhd', 0, 0, u32(0).concat(u32(0), u32(1000), u32(durMs), u32(0x10000), u16(0x100), u16(0), u32(0), u32(0), MATRIX, new Array(24).fill(0), u32(2))), trak);
    }
    var ftyp = box('ftyp', str('isom').concat(u32(512), str('isom'), str('iso2'), str('avc1'), str('mp41')));
    var mlen = moov(0).length, data = cat(samples.map(function(s){ return s.data; }));
    var mdatHead = new Uint8Array(u32(data.length + 8).concat(str('mdat')));
    return new Blob([ftyp, moov(ftyp.length + mlen + 8), mdatHead, data], { type: 'video/mp4' });
  }
  async function encodeMp4(pl, seconds, o){
    o = o || {};
    if(!g.VideoEncoder || !g.VideoFrame) return null;
    var W = pl.W & ~1, H = pl.H & ~1, fps = 30, n = Math.round(seconds*fps), cfg = null;
    var codecs = ['avc1.640028', 'avc1.4d0028', 'avc1.640032', 'avc1.42002a'];
    for(var i = 0; i < codecs.length && !cfg; i++){
      var c = { codec: codecs[i], width: W, height: H, bitrate: o.bps || 12e6, framerate: fps, avc: { format: 'avc' } };
      try{ var r = await VideoEncoder.isConfigSupported(c); if(r.supported) cfg = c; }catch(e){}
    }
    if(!cfg) return null;
    var samples = [], avcC = null, err = null;
    var enc = new VideoEncoder({
      output: function(ch, meta){ if(meta && meta.decoderConfig && meta.decoderConfig.description && !avcC) avcC = new Uint8Array(meta.decoderConfig.description.buffer ? meta.decoderConfig.description.buffer.slice(meta.decoderConfig.description.byteOffset || 0, (meta.decoderConfig.description.byteOffset || 0) + meta.decoderConfig.description.byteLength) : meta.decoderConfig.description);
        var b = new Uint8Array(ch.byteLength); ch.copyTo(b); samples.push({ data: b, key: ch.type === 'key' }); },
      error: function(e){ err = e; }
    });
    enc.configure(cfg);
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    for(var f = 0; f < n; f++){
      if(o.cancelled && o.cancelled()){ enc.close(); return null; }
      drawAt(cv, pl, f/fps);
      var vf = new VideoFrame(cv, { timestamp: Math.round(f*1e6/fps), duration: Math.round(1e6/fps) });
      enc.encode(vf, { keyFrame: f % (fps*2) === 0 }); vf.close();
      if(err) throw err;
      while(enc.encodeQueueSize > 6) await new Promise(function(r){ setTimeout(r, 4); });
      if(o.onTime && f % 6 === 0){ o.onTime(f/fps, seconds); await new Promise(function(r){ setTimeout(r, 0); }); }
    }
    await enc.flush(); enc.close(); if(err) throw err;
    if(!avcC || !samples.length) return null;
    return { blob: mp4(samples, avcC, W, H, fps), type: 'video/mp4', ext: 'mp4' };
  }

  // play the timeline on the canvas (and record it when rec is set); resolves with { blob, type, ext } or null
  var running = null;
  function play(cv, pl, o){
    o = o || {};
    if(running) running.stop();
    var total = Math.max(pl.end + .6, o.seconds || 7);
    if(o.rec && g.VideoEncoder && !o.realtime){   // frame-exact path; the canvas just shows the finished graphic meanwhile
      var stop = false; running = { stop: function(){ stop = true; running = null; } };
      return encodeMp4(pl, total, { onTime: o.onTime, bps: o.bps, cancelled: function(){ return stop; } }).then(function(r){
        running = null; drawAt(cv, pl, 1e9);
        if(r || stop) return r;
        return play(cv, pl, Object.assign({}, o, { realtime: true }));   // encoder unavailable for this size → record live
      }, function(e){ running = null; console.warn('encode failed, recording live', e); return play(cv, pl, Object.assign({}, o, { realtime: true })); });
    }
    var type = o.rec ? mime() : null;
    if(o.rec && !type) return Promise.reject(new Error('This browser can’t record video — try Chrome or Safari.'));
    return new Promise(function(res, rej){
      var chunks = [], mr = null, stopped = false, t0 = 0, raf;
      if(o.rec){
        var st = cv.captureStream(30);
        mr = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: o.bps || 14e6 });
        mr.ondataavailable = function(e){ if(e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function(){ st.getTracks().forEach(function(tr){ tr.stop(); });
          res(stopped ? null : { blob: new Blob(chunks, { type: type.split(';')[0] }), type: type.split(';')[0], ext: /mp4/.test(type) ? 'mp4' : 'webm' }); };
        mr.onerror = function(e){ rej(e.error || new Error('Recording failed')); };
      }
      function tick(now){
        if(!t0) t0 = now; var t = (now - t0)/1000;
        drawAt(cv, pl, t); if(o.onTime) o.onTime(t, total);
        if(t >= total){ running = null; drawAt(cv, pl, 1e9); if(mr) mr.stop(); else res(null); return; }
        raf = requestAnimationFrame(tick);
      }
      running = { stop: function(){ stopped = true; cancelAnimationFrame(raf); running = null; drawAt(cv, pl, 1e9); if(mr && mr.state !== 'inactive') mr.stop(); else res(null); } };
      drawAt(cv, pl, 0);
      if(mr) mr.start(250);
      raf = requestAnimationFrame(tick);
    });
  }

  g.TDC_ANIM = { record: record, plan: plan, drawAt: drawAt, play: play, mime: mime, encodeMp4: encodeMp4,
                 stop: function(){ if(running) running.stop(); }, busy: function(){ return !!running; } };
})(window);
