// The long story across videos: THE ESCAPE.
// Map pieces turn up in some matches and whoever touches one takes it. Sometimes two squares make a
// pact; in the Ability War they spare each other until they are the last two (then: betrayal). When all
// eight pieces are found, the next video is the escape itself, and from then on the Games happen
// outside the Frame. Everything is saved with the settings, so the story carries on from video to video.
(function () {
  const SQ = window.SQ;
  const NEED = 8;

  const fresh = () => ({ on: true, pieces: [], need: NEED, escaped: false, day: 0, pacts: {}, betrayals: {} });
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

    // What happens in this match, decided when it starts.
    plan(g) {
      const s = SQ.Story.state(g);
      g.beat = { piece: null, pact: null, betrayal: false, found: null };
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
      if (s.escaped && s.day > 0) lines.push(`Day ${s.day} outside the Frame.`);
      if (b.found) lines.push(`${nameOf(b.found)} found a piece of the map. ${s.pieces.length} of ${s.need}.`);
      if (b.pact) lines.push(`${nameOf(b.pact[0])} and ${nameOf(b.pact[1])} made a pact.${b.betrayal ? ' It did not last.' : ''}`);
      return lines.length ? { lines, tag: '#theescape' } : null;
    },
  };
})();
