// The long story across videos: THE ESCAPE.
// Map pieces turn up in some matches and whoever touches one takes it. Sometimes two squares make a
// pact; in the Ability War they spare each other until they are the last two (then: betrayal). When all
// eight pieces are found, the next video is the escape itself, and from then on the Games happen
// outside the Frame. Everything is saved with the settings, so the story carries on from video to video.
(function () {
  const SQ = window.SQ;
  const NEED = 8;

  const fresh = () => ({ on: true, pieces: [], need: NEED, escaped: false, day: 0, pacts: {}, betrayals: {}, respawns: {}, respawnShown: false, matches: 0, quiet: 0, loop: 1, outsideFor: 0 });
  // How many times a square has already been rebuilt by the Respawn Machine: thousands, because every
  // Sector has been sending the same square into the Games for many, many cycles.
  const baseLives = (base) => {
    let h = 7;
    for (const c of String(base)) h = (h * 31 + c.charCodeAt(0)) % 100003;
    return 2400 + (h % 3600);
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const pairKey = (a, b) => [a, b].sort().join('+');
  const nameOf = (base) => {
    const t = SQ.TEAMS.find((x) => x.base === base);
    return t ? t.name : base;
  };

  SQ.Story = {
    state(g) {
      if (!g.opts.story || typeof g.opts.story !== 'object') g.opts.story = fresh();
      const s = g.opts.story;
      for (const [k, v] of Object.entries(fresh())) if (s[k] === undefined) s[k] = v;
      return s;
    },
    reset(g) {
      g.opts.story = fresh();
      g.emit('story', g.opts.story);
    },
    // the escape happens in the first video after the last piece is found
    ready(g) {
      const s = SQ.Story.state(g);
      return s.on && !s.escaped && s.pieces.length >= s.need;
    },
    escaped(g) {
      const s = SQ.Story.state(g);
      return s.on && s.escaped;
    },
    // the Respawn Machine episode comes once, after the third map piece
    wantsRespawn(g) {
      const s = SQ.Story.state(g);
      return s.on && !s.respawnShown && !s.escaped && s.pieces.length >= 3;
    },
    lives(g, base) {
      const s = SQ.Story.state(g);
      return baseLives(base) + (g.cycle || g.episode || 0) + (s.respawns[base] || 0);
    },

    // What happens in this match, decided when it starts.
    plan(g) {
      const s = SQ.Story.state(g);
      g.beat = { piece: null, pact: null, betrayal: false, found: null };
      if (g.out && g.out.td) g.audio.muffle(false);
      g.out = { list: [], seen: new Set(), nums: [], breaks: 0, max: 0, chance: 0, td: null, cut: null };
      g.camAlt = null;
      if (!s.on || g.tour || !g.mode || !g.mode.teams) return;
      const R = Math.random;
      s.matches++;
      if (s.quiet > 0) s.quiet--;
      // The glitches start rare and grow slowly over the weeks. After one happens the Frame patches it,
      // and for a few videos nothing odd happens at all.
      const grow = Math.min(1, s.matches / 40);
      g.out.max = s.quiet > 0 ? 0 : s.escaped && R() < 0.3 ? 2 : 1;
      g.out.chance = s.escaped ? 0.35 + 0.25 * grow : 0.06 + 0.3 * grow;
      // now and then the feed just drops, and nobody explains why
      if (R() < 0.04 + 0.04 * grow) g.beat.td = { at: 6 + R() * 20, len: 1.4 + R() * 1.4 };
      if (s.escaped) {
        s.day++;
        if (!s.outsideFor) s.outsideFor = 10 + Math.floor(R() * 9);
        // the sky is not always quite right
        if (R() < 0.15 + s.day * 0.03) g.beat.flick = 4 + R() * 25;
        // and one day the Frame takes them back
        if (s.day >= s.outsideFor) g.beat.recapture = { at: 8 + R() * 12, done: false };
      }
      const teams = g.mode.teams.map((t) => t.base);
      if (!s.escaped && s.pieces.length < s.need && R() < 0.22) {
        g.beat.piece = { x: 150 + R() * 700, y: 150 + R() * 700, at: 4 + R() * 6, taken: false, t: 0 };
      }
      // pacts need a third square around, so there is someone to stand together against
      const minTeams = g.modeInfo && g.modeInfo.id === 'abilities' ? 3 : 2;
      if (teams.length >= minTeams && R() < 0.25) {
        let best = null;
        for (let i = 0; i < teams.length; i++)
          for (let j = i + 1; j < teams.length; j++) {
            const k = pairKey(teams[i], teams[j]);
            const score = (s.pacts[k] || 0) - 2 * (s.betrayals[k] || 0) + R() * 1.5;
            if (!best || score > best.score) best = { a: teams[i], b: teams[j], score };
          }
        g.beat.pact = [best.a, best.b];
        const k = pairKey(best.a, best.b);
        s.pacts[k] = (s.pacts[k] || 0) + 1;
        const times = s.pacts[k];
        g.myst.log.push(`${nameOf(best.a)} and ${nameOf(best.b)} made a pact${times > 1 ? ` (${times} times now)` : ''}`);
      }
      g.emit('story', s);
    },

    allied(g, a, b) {
      const p = g.beat && g.beat.pact;
      return !!(p && !g.beat.betrayal && p.includes(a) && p.includes(b) && a !== b);
    },
    betray(g, by) {
      const p = g.beat.pact;
      g.beat.betrayal = true;
      const s = SQ.Story.state(g);
      const k = pairKey(p[0], p[1]);
      s.betrayals[k] = (s.betrayals[k] || 0) + 1;
      SQ.Story.cut(g, by.x, by.y, 1.7, 1.6);
      g.audio.boom();
      g.myst.log.push(`${SQ.fmtClock(g.videoT)} betrayal: the pact broke when only the two of them were left`);
    },

    // Drawn inside the arena with the camera: the map piece, and picking it up.
    drawWorld(g, ctx) {
      const b = g.beat;
      if (!b || !b.piece || b.piece.taken || g.phase !== 'play' || g.playT < b.piece.at) return;
      const p = b.piece;
      p.t = g.playT - p.at;
      const bob = Math.sin(g.real * 3) * 8;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.rotate(Math.sin(g.real * 1.3) * 0.15);
      const k = Math.min(1, p.t / 0.4);
      ctx.scale(k, k);
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 70);
      glow.addColorStop(0, 'rgba(255,220,120,0.6)');
      glow.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-70, -70, 140, 140);
      // a torn piece of an old map
      ctx.fillStyle = '#e9d6a6';
      ctx.beginPath();
      ctx.moveTo(-26, -30);
      ctx.lineTo(22, -26);
      ctx.lineTo(30, 4);
      ctx.lineTo(18, 30);
      ctx.lineTo(-24, 26);
      ctx.lineTo(-30, -2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8a6a3a';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, -10);
      ctx.lineTo(10, 6);
      ctx.moveTo(10, -10);
      ctx.lineTo(-6, 14);
      ctx.stroke();
      ctx.strokeStyle = '#c0392b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(4, -6);
      ctx.lineTo(16, 6);
      ctx.moveTo(16, -6);
      ctx.lineTo(4, 6);
      ctx.stroke();
      const m = ctx.getTransform();
      ctx.restore();
      // whoever touches it takes it
      const hit = (SQ.posLogLast || []).find((q) => Math.hypot(q.x - m.e, q.y - m.f) < q.s / 2 + 34 * Math.hypot(m.a, m.b));
      if (hit) {
        p.taken = true;
        const s = SQ.Story.state(g);
        s.pieces.push(hit.base);
        b.found = hit.base;
        b.foundAt = g.videoT;
        const n = s.pieces.length;
        SQ.Story.cut(g, p.x, p.y, 1.8, 1.4);
        g.audio.ding();
        g.myst.log.push(`${SQ.fmtClock(g.videoT)} ${nameOf(hit.base)} found map piece ${n} of ${s.need}`);
        g.emit('story', s);
      }
    },

    // Drawn over the arena in screen space: the bond between two squares with a pact.
    drawLinks(g, ctx, pos) {
      const b = g.beat;
      if (!b || !b.pact || b.betrayal || g.phase !== 'play' || !pos) return;
      const pick = (base) => pos.filter((q) => q.base === base).sort((x, y) => y.s - x.s)[0];
      const A = pick(b.pact[0]);
      const B = pick(b.pact[1]);
      if (!A || !B) return;
      const r = SQ.RES;
      const ax = A.x / r;
      const ay = A.y / r;
      const bx = B.x / r;
      const by = B.y / r;
      ctx.save();
      ctx.setLineDash([16, 12]);
      ctx.lineDashOffset = -g.real * 40;
      ctx.strokeStyle = 'rgba(255,215,120,0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    },

    // After the escape: an open sky instead of the walls of the Grid.
    drawSky(g, ctx) {
      if (!g.sky) {
        const c = document.createElement('canvas');
        c.width = Math.round(SQ.W * SQ.RES);
        c.height = Math.round(SQ.H * SQ.RES);
        const b = c.getContext('2d');
        b.scale(SQ.RES, SQ.RES);
        const gr = b.createLinearGradient(0, 0, 0, SQ.H);
        gr.addColorStop(0, '#0b1030');
        gr.addColorStop(0.55, '#3a2a5e');
        gr.addColorStop(0.8, '#c4643f');
        gr.addColorStop(1, '#2a1a24');
        b.fillStyle = gr;
        b.fillRect(0, 0, SQ.W, SQ.H);
        for (let i = 0; i < 160; i++) {
          const x = (Math.sin(i * 91.7) * 0.5 + 0.5) * SQ.W;
          const y = (Math.sin(i * 47.3) * 0.5 + 0.5) * SQ.H * 0.5;
          b.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * (Math.sin(i * 13.1) * 0.5 + 0.5)})`;
          b.fillRect(x, y, 3, 3);
        }
        // hills on the horizon, and the broken wall of the Grid far behind
        b.fillStyle = '#1a1424';
        b.beginPath();
        b.moveTo(0, SQ.H);
        for (let x = 0; x <= SQ.W; x += 20) b.lineTo(x, SQ.H * 0.86 - Math.sin(x * 0.006) * 60 - Math.sin(x * 0.017) * 25);
        b.lineTo(SQ.W, SQ.H);
        b.fill();
        b.fillStyle = 'rgba(40,40,60,0.9)';
        b.fillRect(60, SQ.H * 0.78, 300, 40);
        b.fillRect(420, SQ.H * 0.79, 160, 30);
        this.cracksOn(b, 360, SQ.H * 0.78);
        g.sky = c;
      }
      ctx.drawImage(g.sky, 0, 0, SQ.W, SQ.H);
      // for a few frames the old dark Grid shows through the sky
      const f = g.beat && g.beat.flick;
      if (f && g.phase === 'play' && Math.abs(g.playT - f) < 0.09) {
        ctx.fillStyle = '#0c0d14';
        ctx.fillRect(0, 0, SQ.W, SQ.H);
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        for (let y = 0; y < 20; y++) for (let x = 0; x < 11; x++) if ((x + y) % 2) ctx.fillRect(x * 100, y * 100, 100, 100);
        if (!g.beat.flickLogged) {
          g.beat.flickLogged = true;
          g.myst.log.push(`${SQ.fmtClock(g.videoT)} for three frames the sky is gone and the dark Grid is behind them again`);
        }
      }
    },
    cracksOn(b, x, y) {
      b.strokeStyle = 'rgba(255,200,120,0.5)';
      b.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        b.beginPath();
        b.moveTo(x, y + 10);
        b.lineTo(x + 30 + i * 8, y - 10 + i * 12);
        b.stroke();
      }
    },

    // Lines for the caption and the match info.
    caption(g) {
      const s = SQ.Story.state(g);
      const b = g.beat || {};
      if (!s.on) return null;
      const lines = [];
      const at = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
      if (b.recapture && b.recapture.done) lines.push(`Day ${b.recapture.day}. The feed cut out at ${at(b.recapture.vt)}. When it came back, they were home.`);
      else if (s.escaped && s.day > 0) lines.push(`Day ${s.day}.`);
      if (b.found) lines.push(`${nameOf(b.found)} picked something up at ${at(b.foundAt)}. That makes ${s.pieces.length}.`);
      if (g.out && g.out.list.length) lines.push(`Watch the top of the arena at ${at(g.out.list[0].vt)}.`);
      if (b.tdAt != null) lines.push(`We lost the feed at ${at(b.tdAt)}. We don't know what happened.`);
      if (b.pact) lines.push(`${nameOf(b.pact[0])} and ${nameOf(b.pact[1])} never went after each other.${b.betrayal ? ' Until the end.' : ''}`);
      return lines.length ? { lines, tag: '#theescape' } : null;
    },
    // ---------------- cuts and lost signal ----------------
    // The camera never swings over to something: the feed cuts to another camera, with a blink of static.
    // x, y, z: a close-up in arena coordinates, held for `hold` seconds, then a cut back. No x: only the
    // camera changes.
    cut(g, x, y, z, hold) {
      const o = g.out;
      if (!o) return;
      let n = 1 + Math.floor(Math.random() * 8);
      const cur = g.camAlt || (((g.cycle || g.episode || 1) - 1) % 8) + 1;
      if (n === cur) n = (n % 8) + 1;
      g.camAlt = n;
      o.cut = { t: 0, flash: 0.14, back: x != null ? hold : null };
      if (x != null) {
        g.cam.focus(x, y, z, hold + 1, 60);
        g.cam.snap();
      }
      g.audio.beep(false);
    },
    lose(g, len, why) {
      const o = g.out;
      if (!o || o.td) return;
      o.td = { t: 0, len, why };
      g.audio.muffle(true);
      if (why !== 'recapture') g.beat.tdAt = g.videoT;
    },

    // ---------------- out of bounds ----------------
    // Like a glitch in the system: sometimes a knocked-out square does not go to the Respawn Machine. It
    // climbs out of the arena onto the screen itself, stands on top of the arena frame and keeps fighting
    // there. Two of them out at once fight each other; one alone gets dragged back by the Frame.
    tickOut(g, dt) {
      const o = g.out;
      const m = g.mode;
      if (!o || !m || g.promo || g.tour || !SQ.Story.state(g).on) return;
      const A = SQ.ARENA;
      const st = SQ.Story.state(g);
      const teamOf = (q) => (typeof q.team === 'number' ? m.teams[q.team] : q.team);
      if ((g.phase === 'play' || g.phase === 'finale') && m.sq && m.teams) {
        for (const q of m.sq) {
          if (q.alive || o.seen.has(q)) continue;
          o.seen.add(q);
          const team = teamOf(q);
          if (!team) continue;
          st.respawns[team.base] = (st.respawns[team.base] || 0) + 1;
          const out = g.phase === 'play' && o.breaks < o.max && Math.random() < o.chance;
          if (!out) continue;
          o.breaks++;
          // the Frame notices, and patches it for a while
          st.quiet = 3 + Math.floor(Math.random() * 5);
          q.uiOut = true;
          const p = (SQ.posLogLast || []).filter((e) => e.base === team.base).sort((a, b) => b.s - a.s)[0];
          const x = p ? p.x / SQ.RES : A.x + (q.x / 1000) * A.size;
          const y = p ? p.y / SQ.RES : A.y + (q.y / 1000) * A.size;
          o.list.push({ team, x, y, sx: x, sy: y, vx: 0, vy: 0, hp: 60, t: 0, phase: 'exit', face: 1, cd: 0, alone: 0, talk: 2 + Math.random() * 2, say: null, squash: 0, vt: g.videoT });
          // half the time the feed drops while it happens; otherwise the feed cuts to another camera
          if (Math.random() < 0.5 && !o.td) this.lose(g, 1.8 + Math.random() * 0.8, 'out');
          else this.cut(g);
          g.myst.log.push(`${SQ.fmtClock(g.videoT)} ${team.name} was knocked out and climbed out of the arena onto the screen`);
        }
      }
      const b = g.beat || {};
      if (g.phase === 'play' && b.td && !b.tdDone && g.playT >= b.td.at) {
        b.tdDone = true;
        this.lose(g, b.td.len, 'random');
      }
      if (g.phase === 'play' && b.recapture && !b.recapture.started && g.playT >= b.recapture.at) {
        b.recapture.started = true;
        b.recapture.vt = g.videoT;
        this.lose(g, 3.2, 'recapture');
      }
      if (o.td) {
        o.td.t += dt;
        // the Frame takes them back while nobody can see
        if (o.td.why === 'recapture' && !b.recapture.done && o.td.t > 1.6) {
          b.recapture.done = true;
          b.recapture.day = st.day;
          st.escaped = false;
          st.pieces = [];
          st.day = 0;
          st.outsideFor = 0;
          st.loop++;
          g.sky = null;
          g.headerCache = null;
          g.myst.log.push(`${SQ.fmtClock(g.videoT)} while the feed is down the sky is replaced by the Grid; when the picture returns they are back inside (loop ${st.loop})`);
          g.emit('story', st);
        }
        if (o.td.t >= o.td.len) {
          o.td = null;
          g.audio.muffle(false);
          this.cut(g);
        }
      }
      if (o.cut) {
        o.cut.t += dt;
        o.cut.flash -= dt;
        if (o.cut.back != null && o.cut.t >= o.cut.back) {
          o.cut.back = null;
          const d = g.cam.defaultView;
          g.cam.focus(d.x, d.y, d.z, 0, 60);
          g.cam.snap();
          g.camAlt = null;
          o.cut.flash = 0.14;
          g.audio.beep(false);
        }
      }
      const G = A.y - 10 - 34; // standing on top of the arena frame
      const live = o.list.filter((e) => e.phase === 'ui');
      for (const e of o.list) {
        e.t += dt;
        e.cd -= dt;
        e.squash *= Math.pow(0.02, dt);
        if (e.say) {
          e.say.t -= dt;
          if (e.say.t <= 0) e.say = null;
        }
        if (e.phase === 'exit') {
          // a glitchy jump up and out over the top of the frame
          const k = SQ.clamp((e.t - 0.5) / 0.7, 0, 1);
          const tx = SQ.clamp(e.sx, 90, SQ.W - 90);
          e.x = e.sx + (tx - e.sx) * k;
          e.y = e.sy + (G - e.sy) * k - Math.sin(k * Math.PI) * 220;
          if (k >= 1) {
            e.phase = 'ui';
            e.y = G;
            e.squash = 0.35;
            e.crackX = e.x;
            g.audio.hit(true);
            e.say = { text: pick(['...', 'where is this', 'can you see me?', 'it\'s cold up here', 'shh']), t: 1.8 };
          }
          continue;
        }
        if (e.phase === 'grab') {
          e.grab += dt;
          if (e.grab > 0.9) e.y -= 900 * dt;
          if (e.y < -120) e.phase = 'gone';
          continue;
        }
        if (e.phase === 'del') {
          if (e.t > 1.2) e.phase = 'gone';
          continue;
        }
        if (e.phase !== 'ui') continue;
        const foe = live.filter((f) => f !== e).sort((a, b) => Math.abs(a.x - e.x) - Math.abs(b.x - e.x))[0];
        const onGround = e.y >= G - 0.5;
        if (foe) {
          e.alone = 0;
          e.face = foe.x > e.x ? 1 : -1;
          if (onGround) e.vx += e.face * 900 * dt;
          if (Math.abs(foe.x - e.x) < 70 && Math.abs(foe.y - e.y) < 60 && e.cd <= 0) {
            const dmg = 8 + Math.floor(Math.random() * 9);
            foe.hp -= dmg;
            foe.vx = e.face * 520;
            foe.vy = -520;
            e.vx = -e.face * 260;
            e.vy = -300;
            e.cd = foe.cd = 0.45;
            foe.squash = 0.4;
            o.nums.push({ x: foe.x, y: foe.y - 60, text: `-${dmg}`, t: 0, color: dmg >= 14 ? '#ffd23f' : '#ffffff' });
            g.audio.hit(dmg >= 14);
            if (foe.hp <= 0) {
              foe.phase = 'del';
              foe.t = 0;
              o.nums.push({ x: foe.x, y: foe.y - 90, text: 'DELETED', t: 0, color: '#7cffb2', big: true });
              e.say = { text: '...', t: 2 };
              g.audio.explode();
              g.myst.log.push(`${SQ.fmtClock(g.videoT)} ${e.team.name} beat ${foe.team.name} on top of the arena frame`);
            }
          }
        } else {
          // alone out here: it hops about, talks, and then the Frame comes for it
          e.alone += dt;
          if (onGround && Math.random() < dt * 0.8) e.vy = -560;
          if (onGround) e.vx += Math.sin(e.t * 1.3) * 700 * dt;
          e.face = e.vx >= 0 ? 1 : -1;
          e.talk -= dt;
          if (e.talk <= 0 && !e.say) {
            e.talk = 2.5;
            e.say = { text: pick(['hello?', 'is someone watching', 'I remember this', 'don\'t tell the Frame', '...', 'how many times']), t: 1.6 };
          }
          if (e.alone > 7) {
            e.phase = 'grab';
            e.grab = 0;
            e.say = { text: 'no', t: 1.4 };
            g.audio.riser(0.8);
          }
        }
        e.vy += 2400 * dt;
        e.vx *= Math.pow(0.15, dt);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.y > G) {
          if (e.vy > 400) e.squash = 0.25;
          e.y = G;
          e.vy = 0;
        }
        if (e.x < 50 || e.x > SQ.W - 50) {
          e.x = SQ.clamp(e.x, 50, SQ.W - 50);
          e.vx *= -0.5;
        }
      }
      for (const n of o.nums) n.t += dt;
      o.nums = o.nums.filter((n) => n.t < 1.6);
    },

    drawOut(g, ctx) {
      const o = g.out;
      if (!o || g.promo) return;
      const A = SQ.ARENA;
      ctx.save();
      if (o.cut && o.cut.flash > 0) this.drawStatic(ctx, A, 0.85);
      if (o.td) this.drawLost(g, ctx, A, o.td);
      for (const e of o.list) {
        if (e.phase === 'gone') continue;
        // the hole it tore in the top of the frame
        if (e.crackX != null) {
          ctx.strokeStyle = '#7cffb2';
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let i = 0; i < 5; i++) {
            ctx.moveTo(e.crackX, A.y - 6);
            ctx.lineTo(e.crackX + (i - 2) * 16, A.y + 10 + (i % 2) * 14);
          }
          ctx.stroke();
        }
        if (o.td && e.phase === 'exit') continue;
        const glitch = e.phase === 'exit' ? 1 - SQ.clamp((e.t - 0.6) / 0.8, 0, 1) : e.phase === 'del' ? SQ.clamp(e.t / 0.6, 0, 1) : 0.08;
        const alpha = e.phase === 'del' ? 1 - SQ.clamp((e.t - 0.4) / 0.8, 0, 1) : 1;
        if (alpha <= 0) continue;
        const sz = e.phase === 'exit' ? 64 + 40 * (1 - SQ.clamp((e.t - 0.5) / 0.7, 0, 1)) : 68;
        // colour-split copies, the way a broken signal looks
        if (glitch > 0.05) {
          const j = 10 * glitch;
          ctx.globalAlpha = 0.45 * alpha;
          SQ.drawSquare(ctx, e.x - j + (Math.random() - 0.5) * j, e.y, sz, { ...e.team, color: '#ff2d55', dark: '#7a0f24', light: '#ff8aa0' }, { face: false });
          SQ.drawSquare(ctx, e.x + j + (Math.random() - 0.5) * j, e.y, sz, { ...e.team, color: '#2dd4ff', dark: '#0d5a70', light: '#9eeaff' }, { face: false });
          ctx.globalAlpha = 1;
        }
        SQ.drawSquare(ctx, e.x, e.y, sz, e.team, { mood: e.phase === 'del' ? 'dead' : e.say ? 'happy' : 'angry', squash: e.squash, lookX: e.face, alpha });
        if (glitch > 0.2) {
          ctx.fillStyle = `rgba(124,255,178,${0.5 * glitch})`;
          for (let i = 0; i < 6; i++) ctx.fillRect(e.x - sz / 2 + Math.random() * sz * 0.6, e.y - sz / 2 + Math.random() * sz, sz * (0.3 + Math.random() * 0.6), 4);
        }
        // health on the screen too
        if (e.phase === 'ui' && o.list.filter((f) => f.phase === 'ui').length > 1) {
          ctx.fillStyle = 'rgba(0,0,0,0.6)';
          ctx.fillRect(e.x - 34, e.y - 56, 68, 9);
          ctx.fillStyle = e.team.color;
          ctx.fillRect(e.x - 34, e.y - 56, 68 * Math.max(0, e.hp / 60), 9);
        }
        if (e.phase === 'grab') {
          // the Frame's white bracket comes down and takes it
          const hy = Math.min(e.y - 50, -60 + e.grab * 600);
          ctx.strokeStyle = '#ffffff';
          ctx.shadowColor = '#ffffff';
          ctx.shadowBlur = 20;
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(e.x, -20);
          ctx.lineTo(e.x, hy);
          ctx.moveTo(e.x - 44, hy + 40);
          ctx.lineTo(e.x - 44, hy);
          ctx.lineTo(e.x + 44, hy);
          ctx.lineTo(e.x + 44, hy + 40);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }
        if (e.say) {
          ctx.font = `800 26px ${SQ.fontBody}`;
          const w = ctx.measureText(e.say.text).width + 24;
          const bx = SQ.clamp(e.x, w / 2 + 10, SQ.W - w / 2 - 10);
          const by = e.y - 100;
          ctx.fillStyle = 'rgba(255,255,255,0.95)';
          SQ.roundRect(ctx, bx - w / 2, by - 22, w, 44, 12);
          ctx.fill();
          ctx.fillStyle = '#111';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(e.say.text, bx, by + 1);
        }
      }
      for (const n of o.nums) {
        ctx.globalAlpha = 1 - SQ.clamp((n.t - 1) / 0.6, 0, 1);
        SQ.outlinedText(ctx, n.text, SQ.clamp(n.x, 200, SQ.W - 200), n.y - n.t * 50, n.big ? 40 : 36, n.color, { stroke: 8 });
      }
      ctx.restore();
    },
    drawStatic(ctx, A, a) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(A.x, A.y, A.size, A.size);
      ctx.clip();
      ctx.fillStyle = `rgba(20,20,24,${a})`;
      ctx.fillRect(A.x, A.y, A.size, A.size);
      for (let i = 0; i < 260; i++) {
        const v = Math.floor(Math.random() * 255);
        ctx.fillStyle = `rgba(${v},${v},${v},${a})`;
        ctx.fillRect(A.x + Math.random() * A.size, A.y + Math.random() * A.size, 6 + Math.random() * 60, 3 + Math.random() * 5);
      }
      ctx.restore();
    },
    // TECHNICAL DIFFICULTIES: colour bars over the feed. The game goes on underneath, unseen.
    drawLost(g, ctx, A, td) {
      const t = td.t;
      if (t < 0.25 || t > td.len - 0.2) return this.drawStatic(ctx, A, 1);
      ctx.save();
      const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
      const w = A.size / 7;
      bars.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(A.x + i * w, A.y, w + 1, A.size * 0.68);
      });
      const low = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'];
      low.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(A.x + i * w, A.y + A.size * 0.68, w + 1, A.size * 0.08);
      });
      ctx.fillStyle = '#101014';
      ctx.fillRect(A.x, A.y + A.size * 0.76, A.size, A.size * 0.24);
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(A.x + 120, A.y + 300, A.size - 240, 150);
      SQ.outlinedText(ctx, 'TECHNICAL DIFFICULTIES', A.x + A.size / 2, A.y + 350, 52, '#ffffff', { stroke: 0, font: 'ui-monospace, Menlo, Consolas, monospace', weight: 700 });
      SQ.outlinedText(ctx, 'PLEASE STAND BY', A.x + A.size / 2, A.y + 410, 34, '#d0d0d0', { stroke: 0, font: 'ui-monospace, Menlo, Consolas, monospace', weight: 700 });
      // one line of tiny text, too quick to read on a phone
      if (td.why === 'recapture' || (Math.floor(t * 10) % 13 === 0)) {
        ctx.font = '700 16px ui-monospace, Menlo, Consolas, monospace';
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.textAlign = 'left';
        ctx.fillText(td.why === 'recapture' ? 'RESTORING FRAME  ·  LOOP ' + SQ.Story.state(g).loop : 'SIGNAL  ·  CAM 09', A.x + 24, A.y + A.size - 30);
      }
      ctx.restore();
    },
  };
})();
