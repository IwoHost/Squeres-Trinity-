// "Meet the Sectors": a promo video that introduces the contestants instead of playing a match.
// The full version shows all eight, about 3 seconds each, and ends on a grid of them. A single
// version spotlights one square with its story. Both are recorded like a match and get a caption.
(function () {
  const SQ = window.SQ;
  const P = SQ.Game.prototype;

  const INTRO = 2.6; // "EIGHT SECTORS. ONE COMES OUT."
  const EACH = 3.2; // one square, full version
  const OUTRO = 4.6; // the grid of eight
  const SINGLE = 13; // one square with its story
  const ESCAPE = 30; // the end of the map-piece story: the squares break out of the Grid
  const RESPAWN = 26; // lore: why the same squares come back every cycle
  const MEMORIAL = 20; // a day of remembrance: no match, the squares stand still with candles

  // Splits text into lines that fit maxW with the current font.
  function wrap(ctx, text, maxW) {
    const lines = [];
    let line = '';
    for (const w of String(text).split(' ')) {
      const t = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(t).width > maxW) {
        lines.push(line);
        line = w;
      } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }
  const nameOf = (base) => {
    const t = SQ.TEAMS.find((x) => x.base === base);
    return t ? t.name : base;
  };

  // only: a color's base name ('Red', ...) for the single version; empty for all eight
  P.newPromo = function (only) {
    this.audio.init();
    this.setPaused(false);
    this.recorder.abort();
    this.tour = null;
    this.reboot = null;
    SQ.stare = 0;
    const memorial = String(only || '').toLowerCase() === 'memorial';
    const escape = String(only || '').toLowerCase() === 'escape';
    const respawn = String(only || '').toLowerCase() === 'respawn';
    const team = only && !memorial && !escape && !respawn ? SQ.TEAMS.find((t) => t.base === only || t.name.toLowerCase() === String(only).toLowerCase()) : null;
    this.promo = { team, memorial, escape, respawn, list: SQ.TEAMS.slice(), t: 0, at: -1, ninth: null, log: [], done: false };
    this.promo.dur = respawn ? RESPAWN : escape ? ESCAPE : memorial ? MEMORIAL : team ? SINGLE : INTRO + EACH * 8 + OUTRO;
    if (escape || respawn) this.episode++;
    this.videoT = 0;
    this.playT = 0;
    this.myst = { log: [], glitches: [], hidden: null, ninth: null };
    this.fx.clear();
    this.cam.reset();
    this.video = null;
    this.setQuality(this.opts.quality);
    if (memorial) {
      // no music on a day of remembrance
      this.track = null;
      this.audio.stopMusic(0.5);
    } else {
      this.track = this.audio.pickTrack(this.opts.music);
      this.audio.intensity = 0.35;
      this.audio.playTrack(this.track);
    }
    this.trackToast = 0;
    this.setPhase('promo');
    if (this.opts.record && this.recorder.supported) {
      this.recorder.start(this.view, this.audio.streamDest && this.audio.streamDest.stream, 30, SQ.RES === 1 ? 9_000_000 : 5_000_000);
    }
    this.emit('match', { mode: { name: 'Meet the Sectors' }, seed: 0, track: this.track });
  };

  // which part of the video we are in: { kind: 'intro' | 'card' | 'grid', i, t }
  P.promoPart = function () {
    const pr = this.promo;
    if (pr.memorial) return { kind: 'memorial', t: pr.t };
    if (pr.escape) return { kind: 'escape', t: pr.t };
    if (pr.respawn) return { kind: 'respawn', t: pr.t };
    if (pr.team) return { kind: 'card', team: pr.team, i: pr.list.indexOf(pr.team), t: pr.t, len: SINGLE, single: true };
    if (pr.t < INTRO) return { kind: 'intro', t: pr.t };
    const k = pr.t - INTRO;
    const i = Math.floor(k / EACH);
    if (i < 8) return { kind: 'card', team: pr.list[i], i, t: k - i * EACH, len: EACH };
    return { kind: 'grid', t: k - 8 * EACH };
  };

  P.tickPromo = function (realDt) {
    const pr = this.promo;
    if (pr.done) {
      this.fx.update(realDt, realDt);
      this.updateGlitchFx(realDt);
      return;
    }
    pr.t += realDt;
    if (pr.memorial) {
      this.fx.update(realDt, realDt);
      if (pr.t >= pr.dur) this.finishPromo();
      return;
    }
    if (pr.respawn) {
      this.tickRespawn(realDt);
      if (pr.t >= pr.dur) this.finishPromo();
      return;
    }
    if (pr.escape) {
      this.tickEscape(realDt);
      if (pr.t >= pr.dur) this.finishPromo();
      return;
    }
    const part = this.promoPart();
    // a sound and a little life at the start of every card
    const key = part.kind + (part.i != null ? part.i : '');
    if (key !== pr.at) {
      pr.at = key;
      if (part.kind === 'card') {
        this.audio.whoosh();
        setTimeout(() => this.audio.babble(part.team.persona && part.team.persona.voice), 350);
      } else if (part.kind === 'grid') {
        this.audio.riser(1.2);
      } else this.audio.beep(false);
    }
    if (part.kind === 'intro') {
      const n = Math.min(8, Math.floor(part.t / 0.16));
      if (n > (pr.pops || 0)) {
        pr.pops = n;
        this.audio.pop(n);
      }
    }
    // the grid has nine places and eight contestants; for a moment the last one is not empty
    pr.ninthUp = part.kind === 'grid' && part.t > 2.3 && part.t < 3.5;
    if (pr.ninthUp && !pr.ninthLogged) {
      pr.ninthLogged = true;
      this.myst.log.push(`${SQ.fmtClock(this.videoT)} a grey square stands in the ninth place of the grid for about a second, and the camera label reads CAM 09`);
    }
    this.fx.update(realDt, realDt);
    this.updateGlitchFx(realDt);
    if (pr.t >= pr.dur - 1.4 && !pr.fading) {
      pr.fading = true;
      this.audio.stopMusic(1.4);
    }
    if (pr.t >= pr.dur) this.finishPromo();
  };

  P.promoInfo = function () {
    const pr = this.promo;
    if (pr.respawn) {
      const cyc = this.cycle || this.episode;
      const title = 'Nobody stays dead in the Grid.';
      const caption = `Every knocked-out square goes into the Respawn Machine and comes back with the same name and the same face.\nEach of them has fought for its Sector thousands of times. Cycle ${cyc}. Again.\nNow you know why they want out.`;
      const tags = '#squares #trinitygames #lore #respawn #theescape';
      return { name: `Cycle ${cyc} - THE RESPAWN MACHINE`, file: [`TITLE\n${title}`, `CAPTION\n${caption}`, `HASHTAGS\n${tags}`, 'SECRETS (do not post)\nOnly one counter on the wall is not counting up: the ninth one.'].join('\n\n') };
    }
    if (pr.escape) {
      const cyc = this.cycle || this.episode;
      const again = SQ.Story.state(this).loop > 1;
      const title = again ? `Cycle ${cyc}. They got out. Again?` : `Cycle ${cyc}. They got out.`;
      const caption = 'Eight pieces of a map. One wall. The Frame was not watching closely enough.\nSeven of them ran. DoucheCube stayed behind, so somebody can keep showing you what really happens in the Trinity Games.\nDay 1 outside the Frame starts tomorrow.';
      const tags = '#squares #trinitygames #theescape #lore';
      const name = `Cycle ${cyc} - THE ESCAPE - they got out`;
      return { name, file: [`TITLE\n${title}`, `CAPTION\n${caption}`, `HASHTAGS\n${tags}`, 'SECRETS (do not post)\nDoucheCube stays in the empty arena at the end and a REC light turns on next to him.'].join('\n\n') };
    }
    if (pr.memorial) {
      const souls = isSouls();
      const name = `No Games Today - ${souls ? "All Souls' Day" : "All Saints' Day"} - ${new Date().toISOString().slice(0, 10)}`;
      const title = souls ? '2 November. No games today.' : '1 November. No games today.';
      const caption = `${souls ? "All Souls' Day" : "All Saints' Day"}.\nToday there are no matches. Today we remember those who are no longer with us, and light a candle for them.\nThe Games return tomorrow.`;
      const tags = souls ? '#zaduszki #allsoulsday' : '#wszystkichswietych #allsaintsday';
      return { name: name.replace(/[\\/:*?"<>|]/g, ''), file: [`TITLE\n${title}`, `CAPTION\n${caption}`, `HASHTAGS\n${tags}`].join('\n\n') };
    }
    const ev = SQ.eventCaption(SQ.event, {});
    const tags = `#squares #simulation #animation #trinitygames #lore${ev ? ' ' + ev.tag : ''}`;
    let title;
    let caption;
    let name;
    if (pr.team) {
      const t = pr.team;
      const L = SQ.LORE[t.base] || {};
      title = `${t.name} of ${L.sector || 'the Grid'}.`;
      caption = `${L.story || ''}\nRival: ${L.rival && SQ.LORE[L.rival] ? nameOf(L.rival) : L.rival || 'none'}.\nWho are you sending in?`;
      name = `Sector File - ${t.name} of ${L.sector || 'the Grid'}`;
    } else {
      title = 'Eight Sectors. One comes out.';
      caption = 'Every day the Frame takes one square from each Sector of the Grid. These are the ones it took. Pick your Sector.\nComment your color.';
      name = 'Meet the Sectors - Squares Trinity';
    }
    if (ev) {
      title = `${ev.hi}. ${title}`;
      caption = `${ev.edition}.\n${caption}\n${ev.line}`;
    }
    const lines = [`TITLE\n${title}`, `CAPTION\n${caption}`, `HASHTAGS\n${tags}`];
    if (this.myst.log.length) lines.push(`SECRETS (do not post)\n${this.myst.log.join('\n')}`);
    return { name: name.replace(/[\\/:*?"<>|]/g, ''), file: lines.join('\n\n') };
  };

  P.finishPromo = async function () {
    const pr = this.promo;
    pr.done = true;
    pr.ninthUp = false;
    if (pr.respawn) {
      const st = SQ.Story.state(this);
      st.respawnShown = true;
      this.emit('story', st);
    }
    if (pr.escape) {
      const st = SQ.Story.state(this);
      st.escaped = true;
      st.day = 0;
      this.emit('story', st);
    }
    this.setPhase('done');
    if (this.recorder.active) {
      const blob = await this.toMp4(await this.recorder.stop());
      if (blob && blob.size) {
        const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
        const info = this.promoInfo();
        this.video = { blob, ext, name: `${info.name}.${ext}`, info: info.file };
      }
    }
    this.emit('done', { winner: null, video: this.video, promo: true });
  };


  // 2 November is All Souls' Day; every other day the remembrance video speaks of All Saints'
  function isSouls() {
    const d = new Date();
    return d.getMonth() === 10 && d.getDate() === 2;
  }

  // The remembrance video: no game. The eight squares stand still with their eyes closed, a candle in
  // front of each, and a few quiet lines of text appear one after another. No static, no glitches.
  // The words are about real people, never the lore: this is not a joke day.
  P.drawMemorial = function (ctx, t) {
    const A = SQ.ARENA;
    const W = SQ.W;
    const fadeIn = (from, len) => SQ.clamp((t - from) / (len || 1.2), 0, 1);
    const out = 1 - SQ.clamp((t - (MEMORIAL - 1.5)) / 1.5, 0, 1);
    const souls = isSouls();
    ctx.save();
    ctx.globalAlpha = out;
    ctx.font = `700 26px ${SQ.fontBody}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillText('S Q U A R E S   T R I N I T Y', W / 2, 66);
    ctx.globalAlpha = out * fadeIn(0.2);
    SQ.outlinedText(ctx, 'NO GAMES TODAY', W / 2, 210, 96, '#ece6da', { stroke: 14 });
    SQ.outlinedText(ctx, souls ? "2 NOVEMBER  ·  ALL SOULS' DAY" : "1 NOVEMBER  ·  ALL SAINTS' DAY", W / 2, 318, 38, '#cfc6b4', { stroke: 8, font: SQ.fontBody, weight: 700 });
    ctx.globalAlpha = out;
    // a quiet frame instead of the bright arena
    ctx.fillStyle = 'rgba(120,112,130,0.25)';
    ctx.fillRect(A.x - 10, A.y - 10, A.size + 20, A.size + 20);
    ctx.fillStyle = '#0c0d13';
    ctx.fillRect(A.x, A.y, A.size, A.size);
    ctx.save();
    ctx.beginPath();
    ctx.rect(A.x, A.y, A.size, A.size);
    ctx.clip();
    ctx.globalAlpha = out * fadeIn(1, 1.5);
    SQ.outlinedText(ctx, 'A MOMENT OF SILENCE', W / 2, A.y + 90, 32, 'rgba(236,230,218,0.7)', { stroke: 0, font: SQ.fontBody, weight: 700 });
    const list = this.promo.list;
    for (let i = 0; i < list.length; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = A.x + 125 + col * 250;
      const y = A.y + 270 + row * 380;
      ctx.globalAlpha = out * fadeIn(1.5 + i * 0.25, 1.5);
      SQ.drawSquare(ctx, x, y, 130, list[i], { mood: 'normal', blink: true, squash: Math.sin(this.real * 1.2 + i) * 0.01 });
      // the candle in front of each of them
      const cy = y + 112;
      const g = ctx.createRadialGradient(x, cy - 30, 2, x, cy - 30, 60);
      g.addColorStop(0, 'rgba(255,170,60,0.25)');
      g.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 60, cy - 90, 120, 120);
      ctx.fillStyle = '#b3122a';
      SQ.roundRect(ctx, x - 16, cy - 20, 32, 42, 6);
      ctx.fill();
      const sway = Math.sin(this.real * 2 + i * 1.7) * 3;
      ctx.fillStyle = '#ffcf6a';
      ctx.beginPath();
      ctx.moveTo(x, cy - 24);
      ctx.quadraticCurveTo(x - 7, cy - 34, x + sway, cy - 50);
      ctx.quadraticCurveTo(x + 7, cy - 34, x, cy - 24);
      ctx.fill();
      ctx.font = `700 24px ${SQ.fontBody}`;
      ctx.fillStyle = 'rgba(236,230,218,0.6)';
      ctx.fillText(list[i].name, x, cy + 52, 230);
    }
    ctx.restore();
    // the words, one after another
    const y0 = A.y + A.size + 60;
    ctx.globalAlpha = out * fadeIn(3);
    SQ.outlinedText(ctx, 'Today there are no matches.', W / 2, y0, 44, '#ffffff', { stroke: 8, font: SQ.fontBody, weight: 700 });
    ctx.globalAlpha = out * fadeIn(7);
    SQ.outlinedText(ctx, 'Today we remember those', W / 2, y0 + 68, 36, '#e6e0d4', { stroke: 7, font: SQ.fontBody, weight: 600 });
    SQ.outlinedText(ctx, 'who are no longer with us.', W / 2, y0 + 112, 36, '#e6e0d4', { stroke: 7, font: SQ.fontBody, weight: 600 });
    ctx.globalAlpha = out * fadeIn(12, 1.5);
    SQ.outlinedText(ctx, 'We remember.', W / 2, y0 + 196, 58, '#ffcf6a', { stroke: 10 });
    ctx.restore();
  };


  // ---------------- the Respawn Machine ----------------
  // 0-4 s the machine; 4-15 s the eight go in broken and come out whole; 15-20 s their life counters;
  // 20-26 s cycle N, again.
  const R_IN = 4;
  const R_EACH = 1.3;
  P.tickRespawn = function (dt) {
    const pr = this.promo;
    const t = pr.t;
    const beat = (k, fn) => {
      if (!pr[k]) {
        pr[k] = true;
        fn();
      }
    };
    if (t > 0.2) beat('r0', () => this.audio.riser(3.2));
    if (t > 3.4) beat('r1', () => (this.audio.boom(), this.cam.shake(10)));
    for (let i = 0; i < 8; i++) {
      const u = t - R_IN - i * R_EACH;
      if (u > 1.25) beat('in' + i, () => (this.audio.hit(true), this.cam.shake(5)));
      if (u > 1.95) beat('out' + i, () => this.audio.pop(i + 1));
    }
    if (t > 15) beat('r2', () => this.audio.ding());
    if (t > 20) beat('r3', () => this.audio.whoosh());
    if (t > 24.5) beat('r4', () => this.audio.stopMusic(1.4));
    this.cam.update(dt);
    this.fx.update(dt, dt);
  };

  P.drawRespawn = function (ctx, t) {
    const A = SQ.ARENA;
    const W = SQ.W;
    const list = this.promo.list;
    const k = (a, b) => SQ.clamp((t - a) / (b - a), 0, 1);
    const cyc = this.cycle || this.episode;
    const grey = { color: '#6b6e78', dark: '#3c3e46', light: '#9a9ca6' };
    ctx.save();
    ctx.font = `700 26px ${SQ.fontBody}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText('S Q U A R E S   T R I N I T Y   ·   L O R E', W / 2, 66);
    ctx.restore();
    const head = t < 4 ? 'NOBODY STAYS DEAD' : t < 15 ? 'THE RESPAWN MACHINE' : t < 20 ? 'SAME NAME. SAME FACE.' : `CYCLE ${cyc}. AGAIN.`;
    const sub = t < 4 ? 'not in the Grid' : t < 15 ? 'every knocked-out square goes in here' : t < 20 ? 'thousands of lives each' : 'every Sector sends the same square back in';
    SQ.outlinedText(ctx, head, W / 2, 220, SQ.fitSize(ctx, [{ t: head }], W - 120, 110), t >= 20 ? '#ffd23f' : '#ffffff', { stroke: 18 });
    SQ.outlinedText(ctx, sub.toUpperCase(), W / 2, 330, 36, '#cfc6b4', { stroke: 8, font: SQ.fontBody, weight: 700 });
    ctx.fillStyle = '#7cffb2';
    ctx.fillRect(A.x - 10, A.y - 10, A.size + 20, A.size + 20);
    ctx.save();
    ctx.beginPath();
    ctx.rect(A.x, A.y, A.size, A.size);
    ctx.clip();
    this.cam.apply(ctx, A);
    ctx.fillStyle = '#0f1116';
    ctx.fillRect(0, 0, 1000, 1000);
    // pipes on the back wall
    ctx.fillStyle = '#1c2029';
    for (let i = 0; i < 6; i++) ctx.fillRect(40 + i * 170, 0, 34, 1000);
    if (t < 15.2) {
      // the conveyor belt
      const beltY = 640;
      ctx.fillStyle = '#2a2e38';
      ctx.fillRect(0, beltY, 1000, 46);
      ctx.fillStyle = '#3c414e';
      for (let x = -60 + ((t * 300) % 60); x < 1000; x += 60) ctx.fillRect(x, beltY + 8, 30, 30);
      // squares on the belt: broken going in, whole coming out
      const labels = [];
      list.forEach((tm, i) => {
        const u = t - R_IN - i * R_EACH;
        if (u < 0 || u > 3.6) return;
        let x;
        let whole = false;
        if (u < 1.25) x = -60 + (410 / 1.25) * u;
        else if (u < 1.95) return; // inside the machine
        else {
          x = 650 + (u - 1.95) * 260;
          whole = true;
        }
        const y = beltY - 50;
        if (whole) {
          SQ.drawSquare(ctx, x, y, 96, tm, { mood: 'happy', lookX: 1, squash: Math.max(0, 0.3 - (u - 1.95)) });
          labels.push({ x, y, tm });
        } else {
          SQ.drawSquare(ctx, x, y, 96, { ...tm, ...grey }, { mood: 'dead', lookX: 1 });
          ctx.strokeStyle = '#1a1a1a';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(x - 20, y - 46);
          ctx.lineTo(x - 4, y - 10);
          ctx.lineTo(x - 18, y + 14);
          ctx.stroke();
        }
      });
      // the machine
      const on = list.some((tm, i) => {
        const u = t - R_IN - i * R_EACH;
        return u >= 1.25 && u < 1.95;
      });
      const shake = on ? (Math.random() - 0.5) * 8 : 0;
      ctx.save();
      ctx.translate(shake, 0);
      ctx.globalAlpha = k(0.3, 1.4);
      ctx.fillStyle = '#3a3f52';
      ctx.fillRect(340, 300, 320, 400);
      ctx.fillStyle = '#2a2e3c';
      ctx.fillRect(340, 560, 320, 140);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? '#1a1a1a' : '#f2c230';
        ctx.fillRect(340 + i * 40, 680, 40, 20);
      }
      // the round window with the green glow
      const glow = ctx.createRadialGradient(500, 430, 10, 500, 430, 90);
      glow.addColorStop(0, on ? '#d8ffe9' : '#7cffb2');
      glow.addColorStop(1, '#0d3a24');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(500, 430, 86, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a90a6';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(500, 430, 50, t * 4, t * 4 + 2.2);
      ctx.stroke();
      // the sign and its lights
      ctx.fillStyle = '#14161d';
      ctx.fillRect(370, 318, 260, 34);
      ctx.font = `800 26px ${SQ.fontBody}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7cffb2';
      ctx.fillText('R E S P A W N', 500, 336);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = Math.floor(t * 4 + i) % 2 ? '#ff4455' : '#552028';
        ctx.beginPath();
        ctx.arc(380 + i * 60, 540, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      // sparks while someone is inside
      if (on) {
        ctx.strokeStyle = '#ffe28a';
        ctx.lineWidth = 3;
        for (let i = 0; i < 10; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 30 + Math.random() * 60;
          ctx.beginPath();
          ctx.moveTo(500 + Math.cos(a) * 90, 430 + Math.sin(a) * 90);
          ctx.lineTo(500 + Math.cos(a) * (90 + r), 430 + Math.sin(a) * (90 + r));
          ctx.stroke();
        }
      }
      ctx.restore();
      for (const L of labels) {
        SQ.outlinedText(ctx, L.tm.name, L.x, L.y - 100, 34, L.tm.light || '#ffffff', { stroke: 7 });
        SQ.outlinedText(ctx, `LIFE #${SQ.Story.lives(this, L.tm.base).toLocaleString('en-US')}`, L.x, L.y - 66, 26, '#7cffb2', { stroke: 6, font: SQ.fontBody, weight: 800 });
      }
    } else {
      // all eight, and their counters going up
      list.forEach((tm, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = 260 + col * 480;
        const y = 150 + row * 220;
        const pop = SQ.ease.outBack(k(15 + i * 0.12, 15.6 + i * 0.12));
        if (pop <= 0) return;
        const look = t >= 20 ? 0 : col ? -1 : 1;
        SQ.drawSquare(ctx, x - 90, y, 100 * pop, tm, { mood: t >= 20 ? 'angry' : 'normal', lookX: look, lookY: t >= 20 ? 0.4 : 0 });
        const n = SQ.Story.lives(this, tm.base) - 30 + Math.floor(30 * k(15.5, 19.5));
        ctx.textAlign = 'left';
        SQ.outlinedText(ctx, tm.name, x - 20 + 0, y - 24, 32, tm.light || '#ffffff', { stroke: 6, align: 'left' });
        SQ.outlinedText(ctx, `#${n.toLocaleString('en-US')}`, x - 20, y + 22, 40, '#7cffb2', { stroke: 7, align: 'left' });
      });
    }
    ctx.restore();
    const y0 = A.y + A.size + 80;
    const line = t < 4 ? 'In the Grid, nobody stays dead.' : t < 15 ? 'Knocked out. Rebuilt. Sent back.' : t < 20 ? 'Same name. Same face. Memories, mostly.' : t < 23.5 ? 'Every cycle. Every Sector. Again.' : 'Now you know why they want out.';
    SQ.outlinedText(ctx, line, W / 2, y0, 46, '#ffffff', { stroke: 9, font: SQ.fontBody, weight: 700 });
  };

  // ---------------- the escape ----------------
  // 0-4 s the map comes together; 4-9 s they gather at the wall; 9-16 s they push and it cracks;
  // 16-18 s it breaks and light comes in (a slow brightening, never a flash); 18-23 s they run out;
  // 23-27 s the empty arena, and DoucheCube, who stayed to keep filming; 27-30 s Day 1 outside the Frame.
  P.tickEscape = function (dt) {
    const pr = this.promo;
    const t = pr.t;
    const beat = (k, fn) => {
      if (!pr[k]) {
        pr[k] = true;
        fn();
      }
    };
    if (t > 0.3) beat('b0', () => this.audio.riser(3.5));
    if (t > 4) beat('b1', () => this.audio.whoosh());
    for (let i = 0; i < 6; i++) if (t > 9 + i * 1.1) beat('push' + i, () => (this.audio.hit(true), this.cam.shake(6 + i * 2)));
    if (t > 16) beat('b2', () => (this.audio.boom(), this.audio.explode(), this.cam.shake(22)));
    if (t > 23) beat('b3', () => this.audio.stopMusic(2));
    if (t > 24.5) beat('b4', () => this.myst.log.push(`${SQ.fmtClock(this.videoT)} DoucheCube stays behind in the empty arena and turns the camera on`));
    this.cam.update(dt);
    this.fx.update(dt, dt);
  };

  P.drawEscape = function (ctx, t) {
    const A = SQ.ARENA;
    const W = SQ.W;
    const list = this.promo.list;
    const k = (a, b) => SQ.clamp((t - a) / (b - a), 0, 1);
    // header
    ctx.save();
    ctx.font = `700 26px ${SQ.fontBody}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText('S Q U A R E S   T R I N I T Y   ·   T H E   E S C A P E', W / 2, 66);
    ctx.restore();
    const head = t < 4 ? 'THE MAP IS COMPLETE' : t < 16 ? 'PUSH' : t < 23 ? 'THEY GOT OUT' : t < 27 ? 'ONE STAYED' : 'DAY 1';
    const sub = t < 4 ? 'eight pieces, one wall' : t < 16 ? 'the wall is weaker than the Frame says' : t < 23 ? 'the Frame was not watching' : t < 27 ? 'someone has to show you the Games' : 'outside the Frame';
    SQ.outlinedText(ctx, head, W / 2, 220, SQ.fitSize(ctx, [{ t: head }], W - 120, 110), t >= 16 && t < 23 ? '#ffd23f' : '#ffffff', { stroke: 18 });
    if (sub) SQ.outlinedText(ctx, sub.toUpperCase(), W / 2, 330, 36, '#cfc6b4', { stroke: 8, font: SQ.fontBody, weight: 700 });
    // the arena
    ctx.fillStyle = '#e8d7f1';
    ctx.fillRect(A.x - 10, A.y - 10, A.size + 20, A.size + 20);
    ctx.save();
    ctx.beginPath();
    ctx.rect(A.x, A.y, A.size, A.size);
    ctx.clip();
    this.cam.apply(ctx, A);
    ctx.fillStyle = '#101016';
    ctx.fillRect(0, 0, 1000, 1000);
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) if ((x + y) % 2) ctx.fillRect(x * 100, y * 100, 100, 100);
    // the right wall: cracks grow while they push, then it breaks open
    const crack = k(9, 16);
    const open = k(16, 17.5);
    const wallX = 940;
    if (open < 1) {
      ctx.fillStyle = '#5a5566';
      ctx.fillRect(wallX, 0, 60, 1000);
    }
    if (open > 0) {
      // light from outside comes in through the hole, slowly
      const g = ctx.createLinearGradient(1000, 0, 300, 0);
      g.addColorStop(0, `rgba(255,236,190,${0.85 * open})`);
      g.addColorStop(1, 'rgba(255,236,190,0)');
      ctx.fillStyle = g;
      ctx.fillRect(300, 300 - 200 * open, 700, 400 + 400 * open);
      ctx.fillStyle = `rgba(255,240,200,${open})`;
      ctx.fillRect(wallX, 330 - 80 * open, 60, 340 + 160 * open);
      // pieces of wall flying out
      for (let i = 0; i < 14; i++) {
        const q = Math.min(1, (t - 16) / 1.6);
        if (q <= 0 || q >= 1) continue;
        ctx.fillStyle = '#5a5566';
        ctx.fillRect(wallX + q * (200 + i * 40), 300 + i * 30 + q * q * 300 - q * 200, 30, 24);
      }
    }
    if (crack > 0 && open < 1) {
      ctx.strokeStyle = '#ffcf7a';
      ctx.lineWidth = 5;
      for (let i = 0; i < Math.floor(crack * 9); i++) {
        ctx.beginPath();
        let x = wallX + 30;
        let y = 500;
        ctx.moveTo(x, y);
        for (let j = 0; j < 6; j++) {
          x += Math.sin(i * 7 + j) * 18;
          y += (i % 2 ? -1 : 1) * (40 + ((i * 13 + j * 7) % 30));
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    // the map comes together in the middle
    if (t < 5) {
      const a = 1 - k(4, 5);
      ctx.globalAlpha = a;
      for (let i = 0; i < 8; i++) {
        const q = SQ.ease.outCubic(k(0.3 + i * 0.25, 1.2 + i * 0.25));
        const sx = 500 + Math.cos(i * 0.785) * 600;
        const sy = 500 + Math.sin(i * 0.785) * 600;
        const tx = 380 + (i % 4) * 80;
        const ty = 440 + Math.floor(i / 4) * 80;
        ctx.fillStyle = '#e9d6a6';
        ctx.fillRect(sx + (tx - sx) * q - 38, sy + (ty - sy) * q - 38, 76, 76);
        ctx.strokeStyle = '#8a6a3a';
        ctx.lineWidth = 3;
        ctx.strokeRect(sx + (tx - sx) * q - 38, sy + (ty - sy) * q - 38, 76, 76);
      }
      if (t > 2.6) {
        ctx.strokeStyle = '#c0392b';
        ctx.lineWidth = 10;
        ctx.setLineDash([18, 14]);
        ctx.beginPath();
        ctx.moveTo(420, 480);
        ctx.quadraticCurveTo(560, 420, 640, 500);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(620, 470);
        ctx.lineTo(660, 530);
        ctx.moveTo(660, 470);
        ctx.lineTo(620, 530);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // the eight squares: walk to the wall, push, run out one by one
    list.forEach((tm, i) => {
      const row = i % 4;
      const col = Math.floor(i / 4);
      const sx = 120 + col * 140;
      const sy = 200 + row * 200;
      const wx = 860 - col * 120;
      const wy = 260 + row * 160;
      let x = sx;
      let y = sy;
      let squash = 0;
      if (t >= 4) {
        const q = SQ.ease.inOut(k(4 + i * 0.15, 8 + i * 0.15));
        x = sx + (wx - sx) * q;
        y = sy + (wy - sy) * q;
      }
      if (t >= 9 && t < 16) {
        const push = Math.max(0, Math.sin((t - 9) * Math.PI / 1.1));
        x += push * 14;
        squash = push * 0.12;
      }
      if (tm.base === 'Red' && t >= 17.5) {
        // DoucheCube does not run. He turns around, and walks back to the middle of the empty arena
        const q = SQ.ease.inOut(k(22.6, 25));
        x = wx + (500 - wx) * q;
        y = wy + (540 - wy) * q;
        const sz = 96 + 40 * k(24.5, 26.5);
        SQ.drawSquare(ctx, x, y, sz, tm, { mood: t < 23 ? 'normal' : 'angry', lookX: t < 22.6 ? 1 : t < 25 ? -1 : 0, lookY: t >= 25 ? 0.4 : 0 });
        if (t >= 25.4 && Math.floor(t * 2) % 2 === 0) {
          ctx.fillStyle = '#ff3344';
          ctx.beginPath();
          ctx.arc(x + sz * 0.62, y - sz * 0.62, 14, 0, Math.PI * 2);
          ctx.fill();
          SQ.outlinedText(ctx, 'REC', x + sz * 0.62 + 52, y - sz * 0.62, 30, '#ffffff', { stroke: 6 });
        }
        return;
      }
      if (t >= 17.5) {
        const q = SQ.ease.inOut(k(17.6 + i * 0.5, 18.8 + i * 0.5));
        x = wx + q * 400;
        y = wy + (500 - wy) * q * 0.6;
      }
      if (x > 1080) return;
      SQ.drawSquare(ctx, x, y, 96, tm, { mood: t < 16 ? 'angry' : 'happy', squash, lookX: 1 });
    });
    ctx.restore();
    // Day 1: the sky outside
    if (t >= 27) {
      ctx.save();
      ctx.globalAlpha = k(27, 28.2);
      SQ.Story.drawSky(this, ctx);
      SQ.outlinedText(ctx, 'DAY 1', W / 2, 860, 170, '#ffffff', { stroke: 22 });
      SQ.outlinedText(ctx, 'OUTSIDE THE FRAME', W / 2, 1010, 70, '#ffd23f', { stroke: 12 });
      ctx.restore();
    }
    const y0 = A.y + A.size + 80;
    if (t < 27) {
      const line = t < 4 ? 'Eight squares found eight pieces.' : t < 9 ? 'The map shows a weak spot in the wall.' : t < 16 ? 'Together.' : t < 23 ? 'They got out. Seven of them.' : t < 25 ? 'DoucheCube stayed.' : 'Everything you see, he films.';
      SQ.outlinedText(ctx, line, W / 2, y0, 46, '#ffffff', { stroke: 9, font: SQ.fontBody, weight: 700 });
    }
  };

  // ---------------- drawing ----------------
  P.drawPromo = function (ctx) {
    const pr = this.promo;
    if (pr.memorial) return this.drawMemorial(ctx, pr.done ? pr.dur - 1.6 : pr.t);
    if (pr.escape) return this.drawEscape(ctx, pr.done ? pr.dur - 0.5 : pr.t);
    if (pr.respawn) return this.drawRespawn(ctx, pr.done ? pr.dur - 0.5 : pr.t);
    const part = pr.done ? (pr.team ? { kind: 'card', team: pr.team, t: 99, len: 99, single: true } : { kind: 'grid', t: 99 }) : this.promoPart();
    const A = SQ.ARENA;
    const W = SQ.W;
    // header
    ctx.save();
    ctx.font = `700 26px ${SQ.fontBody}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    const tagline = `${SQ.event && !SQ.event.respect ? SQ.event.edition.toUpperCase() : 'SQUARES TRINITY'}  ·  SECTOR FILES`;
    ctx.fillText(tagline.split('').join(' '), W / 2, 66, W - 120);
    ['#ff4d5e', '#35d97a', '#4f86ff'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(W / 2 - 90 + i * 60, 96, 60, 8);
    });
    ctx.restore();
    let head = 'MEET THE SECTORS';
    let sub = 'eight go in, one comes out';
    if (part.kind === 'card' && !part.single) {
      head = `FILE ${part.i + 1} OF 8`;
      sub = 'meet the sectors';
    } else if (part.single) {
      head = 'SECTOR FILE';
      sub = `contestant ${part.i + 1} of 8`;
    } else if (part.kind === 'grid') {
      head = 'PICK YOUR SECTOR';
      sub = 'comment your color';
    }
    SQ.outlinedText(ctx, head, W / 2, 220, SQ.fitSize(ctx, [{ t: head }], W - 120, 110), '#ffd23f', { stroke: 18 });
    SQ.outlinedText(ctx, sub.toUpperCase(), W / 2, 330, 40, '#ffffff', { stroke: 8, font: SQ.fontBody, weight: 700 });

    // the screen
    const lead = part.team ? part.team.color : '#e8d7f1';
    ctx.fillStyle = SQ.rgba(lead, 0.1);
    ctx.fillRect(A.x - 30, A.y - 30, A.size + 60, A.size + 60);
    ctx.fillStyle = lead;
    ctx.fillRect(A.x - 10, A.y - 10, A.size + 20, A.size + 20);
    ctx.save();
    ctx.beginPath();
    ctx.rect(A.x, A.y, A.size, A.size);
    ctx.clip();
    ctx.fillStyle = '#10121c';
    ctx.fillRect(A.x, A.y, A.size, A.size);
    // a faint grid, like the arena floor
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) if ((x + y) % 2) ctx.fillRect(A.x + x * 100, A.y + y * 100, 100, 100);
    if (part.kind === 'intro') this.drawPromoIntro(ctx, part);
    else if (part.kind === 'card') this.drawPromoCard(ctx, part);
    else this.drawPromoGrid(ctx, part);
    ctx.restore();
    this.drawFeed(ctx);
    // below the screen
    if (part.kind === 'card') this.drawPromoFacts(ctx, part);
    else this.drawPromoBelow(ctx, part);
    this.fx.drawScreen(ctx);
    this.drawFooter(ctx);
  };

  P.drawPromoIntro = function (ctx, part) {
    const A = SQ.ARENA;
    const cx = A.x + A.size / 2;
    const list = this.promo.list;
    const size = 92;
    const gap = 112;
    list.forEach((t, i) => {
      const k = SQ.clamp((part.t - i * 0.16) / 0.35, 0, 1);
      if (k <= 0) return;
      const x = cx + (i - 3.5) * gap;
      const y = A.y + A.size * 0.62 + Math.sin(this.real * 3 + i) * 6;
      ctx.save();
      ctx.translate(x, y);
      const s = SQ.ease.outBack(k);
      ctx.scale(s, s);
      SQ.drawSquare(ctx, 0, 0, size, t, { mood: 'normal', blink: Math.sin(this.real * 1.3 + i * 2) > 0.985 });
      ctx.restore();
    });
    const a = SQ.clamp((part.t - 0.2) / 0.4, 0, 1);
    ctx.globalAlpha = a;
    SQ.outlinedText(ctx, 'EIGHT SECTORS.', cx, A.y + A.size * 0.3, 104, '#ffffff', { stroke: 16 });
    ctx.globalAlpha = SQ.clamp((part.t - 1.1) / 0.4, 0, 1);
    SQ.outlinedText(ctx, 'ONE COMES OUT.', cx, A.y + A.size * 0.42, 104, '#ff4d5e', { stroke: 16 });
    ctx.globalAlpha = 1;
  };

  P.drawPromoCard = function (ctx, part) {
    const A = SQ.ARENA;
    const t = part.team;
    const L = SQ.LORE[t.base] || {};
    const per = t.persona || {};
    const cx = A.x + A.size / 2;
    // slides in from the right, leaves to the left (the single version only arrives)
    const inK = SQ.ease.outCubic(SQ.clamp(part.t / 0.45, 0, 1));
    const outK = part.single ? 0 : SQ.ease.inOut(SQ.clamp((part.t - (part.len - 0.35)) / 0.35, 0, 1));
    const dx = (1 - inK) * 900 - outK * 900;
    // a soft spotlight in the square's color
    const g = ctx.createRadialGradient(cx + dx, A.y + 400, 40, cx + dx, A.y + 400, 520);
    g.addColorStop(0, SQ.rgba(t.color, 0.28));
    g.addColorStop(1, SQ.rgba(t.color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(A.x, A.y, A.size, A.size);
    // the square, breathing, eyes following nothing in particular
    const size = 330;
    const bob = Math.sin(this.real * 2.2) * 10;
    ctx.save();
    ctx.translate(cx + dx, A.y + 380 + bob);
    SQ.drawSquare(ctx, 0, 0, size, t, {
      mood: 'normal',
      squash: Math.sin(this.real * 4.4) * 0.025,
      lookX: Math.sin(this.real * 0.9) * 0.5,
      lookY: Math.cos(this.real * 0.7) * 0.2,
      blink: Math.sin(this.real * 1.7) > 0.97,
    });
    ctx.restore();
    // name, sector and what kind of square it is
    const nameSize = SQ.fitSize(ctx, [{ t: t.name.toUpperCase() }], A.size - 100, 104);
    SQ.outlinedText(ctx, t.name.toUpperCase(), cx + dx * 1.1, A.y + 680, nameSize, t.color, { stroke: 18 });
    SQ.outlinedText(ctx, (L.sector || '').toUpperCase(), cx + dx * 1.2, A.y + 790, 50, '#ffffff', { stroke: 10, font: SQ.fontBody, weight: 700 });
    if (per.title) SQ.outlinedText(ctx, `THE ${per.title.toUpperCase()}`, cx + dx * 1.3, A.y + 870, 38, t.light, { stroke: 8, font: SQ.fontBody, weight: 700 });
  };

  // under the screen on a card: where it is from and who it cannot stand; the single version tells its story
  P.drawPromoFacts = function (ctx, part) {
    const t = part.team;
    const L = SQ.LORE[t.base] || {};
    const A = SQ.ARENA;
    const W = SQ.W;
    const top = A.y + A.size + 60;
    const a = SQ.clamp((part.t - 0.4) / 0.4, 0, 1) * (part.single ? 1 : 1 - SQ.clamp((part.t - (part.len - 0.35)) / 0.3, 0, 1));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rival = L.rival && SQ.LORE[L.rival] ? nameOf(L.rival) : L.rival;
    if (part.single) {
      // the story types itself out, smaller if it is a long one
      let fs = 36;
      let lines;
      for (;;) {
        ctx.font = `600 ${fs}px ${SQ.fontBody}`;
        lines = wrap(ctx, L.story || '', W - 140);
        if (lines.length * fs * 1.28 <= 250 || fs <= 26) break;
        fs -= 2;
      }
      const lh = Math.round(fs * 1.28);
      const total = (L.story || '').length;
      let shown = Math.floor(SQ.clamp((part.t - 0.8) / 6.5, 0, 1) * total);
      lines.forEach((l, i) => {
        const s = l.slice(0, Math.max(0, shown));
        shown -= l.length + 1;
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#0b0b10';
        ctx.strokeText(s, W / 2, top + i * lh);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(s, W / 2, top + i * lh);
      });
      const y = top + lines.length * lh + 34;
      ctx.globalAlpha = a * SQ.clamp((part.t - 7.6) / 0.5, 0, 1);
      if (rival) SQ.outlinedText(ctx, `RIVAL: ${String(rival).toUpperCase()}`, W / 2, y, 38, '#ff4d5e', { stroke: 8, font: SQ.fontBody, weight: 700 });
      ctx.globalAlpha = a * SQ.clamp((part.t - 9) / 0.5, 0, 1);
      SQ.outlinedText(ctx, 'Who are you sending in?', W / 2, y + 62, 40, '#ffd23f', { stroke: 8, font: SQ.fontBody, weight: 700 });
    } else {
      ctx.font = `600 36px ${SQ.fontBody}`;
      const home = wrap(ctx, `From ${L.home || 'the Grid'}.`, W - 140);
      home.forEach((l, i) => {
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#0b0b10';
        ctx.strokeText(l, W / 2, top + i * 46);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(l, W / 2, top + i * 46);
      });
      const y = top + home.length * 46 + 40;
      if (rival) {
        SQ.outlinedText(ctx, `RIVAL: ${String(rival).toUpperCase()}`, W / 2, y, 38, '#ff4d5e', { stroke: 8, font: SQ.fontBody, weight: 700 });
        ctx.font = `600 32px ${SQ.fontBody}`;
        const why = wrap(ctx, `because it ${L.rivalWhy}`, W - 160);
        why.forEach((l, i) => {
          ctx.lineWidth = 6;
          ctx.strokeStyle = '#0b0b10';
          ctx.strokeText(l, W / 2, y + 52 + i * 42);
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.fillText(l, W / 2, y + 52 + i * 42);
        });
      }
    }
    ctx.restore();
  };

  P.drawPromoGrid = function (ctx, part) {
    const A = SQ.ARENA;
    const list = this.promo.list;
    const cell = A.size / 3;
    for (let i = 0; i < 9; i++) {
      const x = A.x + (i % 3) * cell + cell / 2;
      const y = A.y + Math.floor(i / 3) * cell + cell / 2 - 24;
      if (i < 8) {
        const t = list[i];
        const k = SQ.clamp((part.t - i * 0.08) / 0.35, 0, 1);
        ctx.save();
        ctx.translate(x, y + Math.sin(this.real * 2.5 + i) * 5);
        const s = SQ.ease.outBack(k);
        ctx.scale(s, s);
        SQ.drawSquare(ctx, 0, 0, 128, t, { mood: 'normal', blink: Math.sin(this.real * 1.3 + i * 2) > 0.985 });
        ctx.restore();
        ctx.globalAlpha = k;
        const ns = SQ.fitSize(ctx, [{ t: t.name.toUpperCase() }], cell - 30, 34);
        SQ.outlinedText(ctx, t.name.toUpperCase(), x, y + 92, ns, t.color, { stroke: 7 });
        ctx.globalAlpha = 1;
      } else {
        // the ninth place: empty, except for about a second when something grey stands in it
        const a = 0.42 * SQ.clamp(Math.min((part.t - 2.3) / 0.3, (3.5 - part.t) / 0.3), 0, 1);
        if (a > 0.01) SQ.drawSquare(ctx, x, y, 128, SQ.NINTH, { mood: 'normal', alpha: a });
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.setLineDash([14, 12]);
        ctx.lineWidth = 4;
        ctx.strokeRect(x - 75, y - 75, 150, 150);
        ctx.setLineDash([]);
      }
    }
  };

  P.drawPromoBelow = function (ctx, part) {
    const A = SQ.ARENA;
    const W = SQ.W;
    const y = A.y + A.size + 90;
    if (part.kind === 'grid') {
      const a = SQ.clamp((part.t - 0.6) / 0.4, 0, 1);
      ctx.globalAlpha = a;
      SQ.outlinedText(ctx, 'Comment your color.', W / 2, y, 64, '#ffffff', { stroke: 12 });
      ctx.globalAlpha = SQ.clamp((part.t - 1.4) / 0.4, 0, 1);
      SQ.outlinedText(ctx, 'NEW CYCLE DAILY', W / 2, y + 100, 42, '#ffd23f', { stroke: 9, font: SQ.fontBody, weight: 700 });
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = SQ.clamp((part.t - 1.6) / 0.4, 0, 1);
      SQ.outlinedText(ctx, 'One from each Sector of the Grid.', W / 2, y, 42, '#ffffff', { stroke: 9, font: SQ.fontBody, weight: 700 });
      ctx.globalAlpha = 1;
    }
  };
})();
