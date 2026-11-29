// The long story across videos: THE ESCAPE.
// Map pieces turn up in some matches and whoever touches one takes it. Sometimes two squares make a
// pact; in the Ability War they spare each other until they are the last two (then: betrayal). When all
// eight pieces are found, the next video is the escape itself, and from then on the Games happen
// outside the Frame. Everything is saved with the settings, so the story carries on from video to video.
(function () {
  const SQ = window.SQ;
  const NEED = 8;

  const fresh = () => ({ on: true, pieces: [], need: NEED, escaped: false, day: 0, pacts: {}, betrayals: {}, respawns: {}, respawnShown: false });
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
      g.out = { list: [], seen: new Set(), nums: [], breaks: 0, max: s.escaped ? 2 : 1 + (Math.random() < 0.4 ? 1 : 0) };
      if (!s.on || g.tour || !g.mode || !g.mode.teams) return;
      if (s.escaped) s.day++;
      const R = Math.random;
      const teams = g.mode.teams.map((t) => t.base);
      if (!s.escaped && s.pieces.length < s.need && R() < 0.5) {
        g.beat.piece = { x: 150 + R() * 700, y: 150 + R() * 700, at: 4 + R() * 6, taken: false, t: 0 };
      }
      // pacts need a third square around, so there is someone to stand together against
      const minTeams = g.modeInfo && g.modeInfo.id === 'abilities' ? 3 : 2;
      if (teams.length >= minTeams && R() < 0.35) {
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
      g.fx.banner('BETRAYAL', `${nameOf(p[0])} and ${nameOf(p[1])} are the last two. The pact is over.`, '#ff4d5e', 1.8);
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
        const n = s.pieces.length;
        g.fx.banner(`MAP PIECE ${n}/${s.need}`, `${nameOf(hit.base)} found it`, '#e9d6a6', 1.6);
        g.fx.ring(p.x, p.y, '#ffdd88', 90);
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
      ctx.strokeStyle = 'rgba(255,215,120,0.75)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
      SQ.drawEmoji(ctx, '🤝', (ax + bx) / 2, (ay + by) / 2, 44);
      if (g.playT < 4) SQ.outlinedText(ctx, 'PACT', (ax + bx) / 2, (ay + by) / 2 - 44, 36, '#ffd78a', { stroke: 8 });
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
      if (s.escaped && s.day > 0) lines.push(`Day ${s.day} outside the Frame. DoucheCube is still inside, sending us the footage.`);
      if (b.found) lines.push(`${nameOf(b.found)} found a piece of the map. ${s.pieces.length} of ${s.need}.`);
      if (g.out && g.out.list.length) {
        const names = g.out.list.map((e) => e.team.name);
        lines.push(`${names.join(' and ')} got knocked out and climbed out of the arena instead of going to the Respawn Machine.`);
      }
      if (b.pact) lines.push(`${nameOf(b.pact[0])} and ${nameOf(b.pact[1])} made a pact.${b.betrayal ? ' It did not last.' : ''}`);
      return lines.length ? { lines, tag: '#theescape' } : null;
    },
    // ---------------- out of bounds ----------------
    // Like a glitch in the system: sometimes a knocked-out square does not go to the Respawn Machine. It
    // climbs out of the arena onto the screen itself, stands on top of the arena frame and keeps fighting
    // there. Two of them out at once fight each other; one alone gets dragged back by the Frame.
    tickOut(g, dt) {
      const o = g.out;
      const m = g.mode;
      if (!o || !m || !m.sq || g.promo || g.tour || !SQ.Story.state(g).on) return;
      const A = SQ.ARENA;
      const st = SQ.Story.state(g);
      const teamOf = (q) => (typeof q.team === 'number' ? m.teams[q.team] : q.team);
      if (g.phase === 'play' || g.phase === 'finale') {
        for (const q of m.sq) {
          if (q.alive || o.seen.has(q)) continue;
          o.seen.add(q);
          const team = teamOf(q);
          if (!team) continue;
          st.respawns[team.base] = (st.respawns[team.base] || 0) + 1;
          const out = g.phase === 'play' && o.breaks < o.max && Math.random() < (st.escaped ? 0.75 : 0.45);
          if (!out) {
            g.fx.text(q.x, q.y + 70, `RESPAWN #${SQ.Story.lives(g, team.base).toLocaleString('en-US')}`, '#b9bccb', 28);
            continue;
          }
          o.breaks++;
          q.uiOut = true;
          const p = (SQ.posLogLast || []).filter((e) => e.base === team.base).sort((a, b) => b.s - a.s)[0];
          const x = p ? p.x / SQ.RES : A.x + (q.x / 1000) * A.size;
          const y = p ? p.y / SQ.RES : A.y + (q.y / 1000) * A.size;
          o.list.push({ team, x, y, sx: x, sy: y, vx: 0, vy: 0, hp: 60, t: 0, phase: 'exit', face: 1, cd: 0, alone: 0, talk: 1 + Math.random(), say: null, squash: 0 });
          g.fx.banner('OUT OF BOUNDS', `${team.name} climbed out of the arena`, '#7cffb2', 1.4);
          g.audio.whoosh();
          g.cam.shake(10);
          g.myst.log.push(`${SQ.fmtClock(g.videoT)} ${team.name} was knocked out and climbed out of the arena onto the screen`);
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
            e.say = { text: pick(['I\'M OUT', 'CAN YOU SEE ME?', 'NOT GOING BACK', 'IS THIS THE UI?', 'NO RESPAWN TODAY']), t: 1.8 };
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
            g.cam.shake(6);
            if (foe.hp <= 0) {
              foe.phase = 'del';
              foe.t = 0;
              o.nums.push({ x: foe.x, y: foe.y - 90, text: 'DELETED', t: 0, color: '#7cffb2', big: true });
              e.say = { text: 'UI CHAMPION', t: 2 };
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
            e.say = { text: pick(['HELLO OUT THERE', 'THE FRAME IS FAKE', 'I CAN SEE THE BUTTONS', 'HI MOM', 'NOBODY TOLD ME ABOUT THIS']), t: 1.6 };
          }
          if (e.alone > 7) {
            e.phase = 'grab';
            e.grab = 0;
            e.say = { text: 'NO NO NO', t: 1.4 };
            o.nums.push({ x: e.x, y: e.y - 100, text: 'BACK TO THE RESPAWN MACHINE', t: 0, color: '#ffffff', big: true });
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
      if (!o || !o.list.length || g.promo) return;
      const A = SQ.ARENA;
      ctx.save();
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
  };
})();
