/* Token Memory Machine — Interactive Widgets & SVG Charts
   Zero external dependencies. Supports light & dark themes via CSS custom properties. */
(function () {
  'use strict';

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var SHIELD_SVG = '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" style="display:block"><path d="M8 1.5L13.5 3.6V7.7C13.5 11.2 11.1 13.7 8 14.8C4.9 13.7 2.5 11.2 2.5 7.7V3.6L8 1.5Z"/></svg>';

  function fmt(num, digits) {
    if (num === null || num === undefined || isNaN(num)) return '—';
    return Number(num).toFixed(digits === undefined ? 2 : digits);
  }

  function pct(num, digits) {
    return (Number(num) * 100).toFixed(digits === undefined ? 0 : digits) + '%';
  }

  /* =========================================================================
     WIDGET 1: Steppable Inference Explorer (FIFO vs. Learned Selective Eviction)
     ========================================================================= */
  function initInferenceWidget(container, data) {
    var totalSteps = data.fifo.length; // 32 (2 episodes x 16)
    var state = {
      t: 9, // start at the dramatic moment where FIFO loses k*!
      playing: false,
      speed: 1,
      view: 'both', // 'both' | 'fifo' | 'learned'
      selected: { policy: 'learned', slot: 1 }, // default inspect k*
      timer: null
    };

    var presets = [
      { label: 'Ep 1 Start', t: 0 },
      { label: 'FIFO Loses k*', t: 9 },
      { label: 'Ep 1 Query (L=14)', t: 15 },
      { label: 'EOS Reset', t: 16 },
      { label: 'Ep 2 Query (L=13)', t: 31 }
    ];

    function stopPlay() {
      state.playing = false;
      if (state.timer) {
        clearInterval(state.timer);
        state.timer = null;
      }
    }

    function startPlay() {
      stopPlay();
      state.playing = true;
      if (state.t >= totalSteps - 1) state.t = 0;
      var ms = Math.round(950 / state.speed);
      state.timer = setInterval(function () {
        if (state.t < totalSteps - 1) {
          state.t += 1;
          render();
        } else {
          stopPlay();
          render();
        }
      }, ms);
    }

    function setStep(nextT) {
      state.t = Math.max(0, Math.min(totalSteps - 1, nextT));
      render();
    }

    function narrativeFor(f, l) {
      var epNum = f.episode + 1;
      var kLbl = f.tgt_key_label;
      var vLbl = f.tgt_val_label;
      if (f.is_reset) {
        return {
          cls: 'alert-amber',
          html:
            '<strong>Episode ' + epNum + ' &middot; Step ' + f.step + ' (<code>EOS</code> reset):</strong> ' +
            'Both models clear all <code>k=8</code> active slots to empty initial vectors <code>∅0..∅7</code> and write <code>EOS</code> into <code>s0</code>. ' +
            'Upcoming target pair: <code>' + esc(kLbl) + ' → ' + esc(vLbl) + '</code> across lag <code>L=' +
            data.episodes[f.episode].L_lag + '</code>.'
        };
      }
      if (f.is_query_step) {
        return {
          cls: 'alert-win',
          html:
            '<strong>Episode ' + epNum + ' &middot; Query Step ' + f.step + ' (<code>' + esc(f.input_label) + '</code>):</strong> ' +
            'Readout asks for <code>' + esc(vLbl) + '</code> after <code>L=' + data.episodes[f.episode].L_lag + ' &gt; k=8</code> tokens. ' +
            '<strong>FIFO</strong> evicted <code>' + esc(vLbl) + '</code> steps ago and guesses <code>' + esc(f.pred.pred_label) +
            '</code> (' + pct(f.pred.pred_prob) + ', ✗). ' +
            '<strong>Learned Selective Eviction</strong> kept <code>' + esc(vLbl) + '</code> pinned to <code>age ' + l.tgt_val_age +
            '</code> and retrieves <code>' + esc(l.pred.pred_label) + '</code> (' + pct(l.pred.pred_prob) + ', ✓).'
        };
      }
      if (f.target_lost_now) {
        return {
          cls: 'alert-loss',
          html:
            '<strong>Step ' + f.step + ' (input <code>' + esc(f.input_label) + '</code>):</strong> ' +
            '<strong>FIFO hits the <code>L &gt; k</code> cliff!</strong> Slot <code>s' + f.evict_slot + '</code> holding <code>' +
            esc(f.evicted_label) + '</code> reached <code>age ' + f.evicted_age + '</code> and is blindly overwritten. ' +
            'Meanwhile, <strong>Learned</strong> assigns <code>' + esc(f.evicted_label) + '</code> a high keep score and evicts <code>' +
            esc(l.evicted_label) + '</code> (slot <code>s' + l.evict_slot + '</code>) instead.'
        };
      }
      if (f.input_role === 'tgt_key' || f.input_role === 'tgt_val') {
        return {
          cls: 'alert-win',
          html:
            '<strong>Step ' + f.step + ' (target <code>' + esc(f.input_label) + '</code> arrives):</strong> ' +
            'Both policies write <code>' + esc(f.input_label) + '</code> into an open slot (<code>s' + f.evict_slot + '</code>). ' +
            'In Learned eviction, the youngest <code>grace_k=3</code> slots also receive a recency shield (<span class="inline-shield">' + SHIELD_SVG + '</span>) so fresh writes have time to earn attention and gradient signal.'
        };
      }
      var lEv = l.evicted_label;
      var fEv = f.evicted_label;
      return {
        cls: '',
        html:
          '<strong>Step ' + f.step + ' (input <code>' + esc(f.input_label) + '</code>):</strong> ' +
          'FIFO overwrites oldest slot <code>s' + f.evict_slot + '</code> (<code>' + esc(fEv) + '</code>, age ' + f.evicted_age + '). ' +
          'Learned spares high-value memories (<code>age_max=' + l.age_max + '</code>) and overwrites <code>s' + l.evict_slot +
          '</code> (<code>' + esc(lEv) + '</code>, age ' + l.evicted_age + ').'
      };
    }

    function renderPolicyCard(kind, stepObj) {
      var isLearned = kind === 'learned';
      var title = isLearned ? 'Learned Selective Eviction' : 'FIFO Baseline (oldest)';
      var sub = isLearned
        ? 'hybrid_policy (V_attn, V_grad, Q_loss, LFU, age) + grace_k=3'
        : 'Content-blind argmax(age) · hard horizon cap at k=8';
      // On query steps, reflect what is actually in slots_before (used by the readout),
      // not the newly arriving query key token that gets written afterward.
      var kAlive = stepObj.is_query_step ? (stepObj.tgt_key_age !== null) : stepObj.tgt_key_alive_after;
      var vAlive = stepObj.is_query_step ? (stepObj.tgt_val_age !== null) : stepObj.tgt_val_alive_after;
      var seenKey = stepObj.ep_local_step >= (stepObj.episode === 0 ? 1 : 2);
      var seenVal = stepObj.ep_local_step >= (stepObj.episode === 0 ? 2 : 3);

      var badges = '<span class="pill">age<sub>max</sub>=' + stepObj.age_max + '</span>';
      if (seenKey) {
        badges += '<span class="pill ' + (kAlive ? 'ok' : 'lost') + '">' +
          esc(stepObj.tgt_key_label) + (kAlive ? ' ✓' : ' lost') + '</span>';
      }
      if (seenVal) {
        badges += '<span class="pill ' + (vAlive ? 'ok' : 'lost') + '">' +
          esc(stepObj.tgt_val_label) + (vAlive ? ' ✓' : ' lost') + '</span>';
      }

      var rowsHtml = '';
      stepObj.slots_before.forEach(function (sl) {
        var isTarget = sl.role === 'tgt_key' || sl.role === 'tgt_val';
        var isSel = state.selected.policy === kind && state.selected.slot === sl.slot;
        var cls = 'slot-row' +
          (isTarget ? ' is-target' : '') +
          (sl.is_evict ? ' is-evict' : '') +
          (isSel ? ' selected' : '');

        var primaryBarPct = isLearned
          ? Math.round(sl.keep_score * 100)
          : Math.min(100, Math.round((sl.age / 8) * 100));
        var primaryLbl = isLearned ? 'keep' : 'age';
        var primaryCls = isLearned ? 'keep' : 'age';
        var attnPct = Math.min(100, Math.round(sl.readout_attn * 100));

        var flags = '';
        if (sl.is_grace) flags += '<span class="flag-grace" title="Protected by grace_k=3" style="display:inline-flex;align-items:center;padding:2px 3px;">' + SHIELD_SVG + '</span>';
        if (sl.is_evict) flags += '<span class="flag-evict" title="Evicted & overwritten this step">EVICT</span>';

        rowsHtml +=
          '<div class="' + cls + '" data-inspect-policy="' + kind + '" data-inspect-slot="' + sl.slot + '" tabindex="0" role="button" aria-label="Inspect ' + kind + ' slot ' + sl.slot + '">' +
            '<span class="slot-id">s' + sl.slot + '</span>' +
            '<span class="slot-tok role-' + esc(sl.role) + '">' + esc(sl.label) + '</span>' +
            '<span class="slot-age' + (sl.age > 8 ? ' old' : '') + '">age ' + sl.age + '</span>' +
            '<div class="slot-bars">' +
              '<div class="mini-bar-row">' +
                '<span class="mini-bar-lbl">' + primaryLbl + '</span>' +
                '<div class="mini-bar-track"><div class="mini-bar-fill ' + primaryCls + '" style="width:' + primaryBarPct + '%"></div></div>' +
              '</div>' +
              '<div class="mini-bar-row">' +
                '<span class="mini-bar-lbl">attn</span>' +
                '<div class="mini-bar-track"><div class="mini-bar-fill attn" style="width:' + attnPct + '%"></div></div>' +
              '</div>' +
            '</div>' +
            '<div class="slot-flags">' + flags + '</div>' +
          '</div>';
      });

      var verdictCls = '';
      var verdictLeft = 'Evicting <code>s' + stepObj.evict_slot + '</code> (<code>' + esc(stepObj.evicted_label) +
        '</code>) &rarr; writing <code>' + esc(stepObj.input_label) + '</code>';
      var verdictRight = 'pred: <code>' + esc(stepObj.pred.pred_label) + '</code>';
      if (stepObj.is_query_step) {
        verdictCls = stepObj.pred.correct ? ' hit' : ' miss';
        verdictLeft = 'QUERY target <code>' + esc(stepObj.pred.target_label) + '</code>';
        verdictRight = (stepObj.pred.correct ? '✓ ' : '✗ ') +
          '<code>' + esc(stepObj.pred.pred_label) + '</code> (' + pct(stepObj.pred.pred_prob) + ')';
      }

      return (
        '<div class="policy-card ' + kind + '">' +
          '<div class="policy-head">' +
            '<div>' +
              '<div class="policy-name">' + title + '</div>' +
              '<div class="policy-sub">' + sub + '</div>' +
            '</div>' +
            '<div class="policy-badges">' + badges + '</div>' +
          '</div>' +
          '<div class="slot-list">' + rowsHtml + '</div>' +
          '<div class="query-verdict' + verdictCls + '">' +
            '<span>' + verdictLeft + '</span>' +
            '<span>' + verdictRight + '</span>' +
          '</div>' +
        '</div>'
      );
    }

    function renderSparkline() {
      var W = 420, H = 104, padL = 30, padR = 12, padT = 12, padB = 22;
      var plotW = W - padL - padR;
      var plotH = H - padT - padB;
      var maxY = 16;

      function sx(step) { return padL + (step / (totalSteps - 1)) * plotW; }
      function sy(val) { return padT + plotH - (Math.min(val, maxY) / maxY) * plotH; }

      var fifoPts = data.fifo.map(function (d, i) { return sx(i).toFixed(1) + ',' + sy(d.age_max).toFixed(1); }).join(' ');
      var lrnPts = data.learned.map(function (d, i) { return sx(i).toFixed(1) + ',' + sy(d.age_max).toFixed(1); }).join(' ');
      var curX = sx(state.t).toFixed(1);
      var fCurY = sy(data.fifo[state.t].age_max).toFixed(1);
      var lCurY = sy(data.learned[state.t].age_max).toFixed(1);
      var kLineY = sy(8).toFixed(1);
      var resetX = sx(16).toFixed(1);

      return (
        '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Max slot age sparkline comparing FIFO and Learned eviction">' +
          '<line x1="' + padL + '" y1="' + kLineY + '" x2="' + (W - padR) + '" y2="' + kLineY + '" stroke="var(--accent-warm)" stroke-dasharray="4 3" stroke-width="1" opacity="0.65"/>' +
          '<text x="' + (padL - 4) + '" y="' + (Number(kLineY) + 3) + '" text-anchor="end" font-size="9.5" fill="var(--accent-warm)" font-family="var(--font-mono)">k=8</text>' +
          '<text x="' + (padL - 4) + '" y="' + (sy(14) + 3) + '" text-anchor="end" font-size="9.5" fill="var(--color-text-muted)" font-family="var(--font-mono)">14</text>' +
          '<text x="' + (padL - 4) + '" y="' + (sy(0) + 3) + '" text-anchor="end" font-size="9.5" fill="var(--color-text-muted)" font-family="var(--font-mono)">0</text>' +
          '<line x1="' + resetX + '" y1="' + padT + '" x2="' + resetX + '" y2="' + (H - padB) + '" stroke="var(--accent-amber)" stroke-dasharray="2 3" stroke-width="1" opacity="0.7"/>' +
          '<text x="' + (Number(resetX) + 3) + '" y="' + (padT + 9) + '" font-size="9" fill="var(--accent-amber)" font-family="var(--font-mono)">EOS reset</text>' +
          '<polyline fill="none" stroke="var(--accent-warm)" stroke-width="1.8" points="' + fifoPts + '"/>' +
          '<polyline fill="none" stroke="var(--accent-teal)" stroke-width="2.1" points="' + lrnPts + '"/>' +
          '<line x1="' + curX + '" y1="' + padT + '" x2="' + curX + '" y2="' + (H - padB) + '" stroke="var(--color-text-primary)" stroke-width="1" opacity="0.45"/>' +
          '<circle cx="' + curX + '" cy="' + fCurY + '" r="3.6" fill="var(--accent-warm)" stroke="var(--color-surface-card)" stroke-width="1.2"/>' +
          '<circle cx="' + curX + '" cy="' + lCurY + '" r="4" fill="var(--accent-teal)" stroke="var(--color-surface-card)" stroke-width="1.2"/>' +
          '<text x="' + padL + '" y="' + (H - 5) + '" font-size="9.5" fill="var(--color-text-muted)" font-family="var(--font-mono)">Ep 1 (t=0..15)</text>' +
          '<text x="' + (Number(resetX) + 2) + '" y="' + (H - 5) + '" font-size="9.5" fill="var(--color-text-muted)" font-family="var(--font-mono)">Ep 2 (t=16..31)</text>' +
        '</svg>'
      );
    }

    function renderInspector(fStep, lStep) {
      var pol = state.selected.policy;
      if (state.view === 'fifo') pol = 'fifo';
      if (state.view === 'learned') pol = 'learned';
      var stepObj = pol === 'fifo' ? fStep : lStep;
      var sl = stepObj.slots_before[state.selected.slot] || stepObj.slots_before[0];
      var status = sl.is_evict
        ? 'Evicted this step'
        : (sl.is_grace ? 'Protected (grace_k)' : 'Retained');
      var born = sl.born_step >= 0 ? 't=' + sl.born_step : 'init (∅)';
      return (
        '<div class="box-title">' +
          '<span>Slot Inspector &middot; ' + (pol === 'fifo' ? 'FIFO' : 'Learned') + ' <code>s' + sl.slot + '</code></span>' +
          '<span style="font-weight:400;text-transform:none;letter-spacing:0;">click any slot</span>' +
        '</div>' +
        '<div class="inspector-grid">' +
          '<div><span class="insp-k">Origin Token</span><span class="insp-v">' + esc(sl.label) + ' (' + born + ')</span></div>' +
          '<div><span class="insp-k">Age / Status</span><span class="insp-v">' + sl.age + ' &middot; ' + status + '</span></div>' +
          '<div><span class="insp-k">Readout Attn</span><span class="insp-v">' + pct(sl.readout_attn, 1) + ' (Σ ' + fmt(sl.usage, 2) + ')</span></div>' +
          '<div><span class="insp-k">V<sub>attn</sub> / V<sub>grad</sub></span><span class="insp-v">' + fmt(sl.v_attn, 2) + ' / ' + fmt(sl.v_grad, 2) + '</span></div>' +
          '<div><span class="insp-k">Q<sub>loss</sub> (lower = keep)</span><span class="insp-v">' + fmt(sl.q_loss, 2) + '</span></div>' +
          '<div><span class="insp-k">Composite Keep</span><span class="insp-v">' + fmt(sl.keep_score, 2) + '</span></div>' +
        '</div>'
      );
    }

    function render() {
      var f = data.fifo[state.t];
      var l = data.learned[state.t];
      var epIdx = f.episode;
      var epStart = epIdx * 16;
      var epTokens = data.tokens.slice(epStart, epStart + 16);
      var narr = narrativeFor(f, l);

      var tapeHtml = epTokens.map(function (tk) {
        var cls = 'tok-pill role-' + esc(tk.role) +
          (tk.step === state.t ? ' current' : (tk.step < state.t ? ' past' : ''));
        return (
          '<button type="button" class="' + cls + '" data-jump-step="' + tk.step + '">' +
            '<span class="tok-idx">' + tk.step + '</span>' +
            '<span>' + esc(tk.label) + '</span>' +
          '</button>'
        );
      }).join('');

      var presetsHtml = presets.map(function (p) {
        return '<button type="button" class="w-btn preset' + (state.t === p.t ? ' is-here' : '') +
          '" data-jump-step="' + p.t + '">' + esc(p.label) + '</button>';
      }).join('');

      var gridHtml = '';
      if (state.view === 'both' || state.view === 'fifo') gridHtml += renderPolicyCard('fifo', f);
      if (state.view === 'both' || state.view === 'learned') gridHtml += renderPolicyCard('learned', l);

      container.innerHTML =
        '<div class="widget-frame" tabindex="0" aria-label="Interactive Inference Explorer">' +
          '<div class="widget-header">' +
            '<div>' +
              '<div class="widget-kicker">Interactive Explorer 1 &middot; Inference Beyond L &gt; k</div>' +
              '<div class="widget-title">FIFO Eviction vs. Learned Selective Eviction (k = 8 slots)</div>' +
            '</div>' +
            '<div class="widget-hint">Use ← / → keys or click any token or slot</div>' +
          '</div>' +
          '<div class="controls-bar">' +
            '<div class="ctrl-group">' +
              '<button type="button" class="w-btn" data-act="prev"' + (state.t === 0 ? ' disabled' : '') + '>← Step</button>' +
              '<button type="button" class="w-btn primary" data-act="play">' + (state.playing ? 'Pause' : 'Play') + '</button>' +
              '<button type="button" class="w-btn" data-act="next"' + (state.t === totalSteps - 1 ? ' disabled' : '') + '>Step →</button>' +
              '<button type="button" class="w-btn" data-act="reset">Reset</button>' +
            '</div>' +
            '<div class="ctrl-group">' +
              '<span class="ctrl-label">Speed</span>' +
              '<div class="segmented">' +
                [0.5, 1, 2].map(function (sp) {
                  return '<button type="button" class="' + (state.speed === sp ? 'active' : '') + '" data-speed="' + sp + '">' + sp + '×</button>';
                }).join('') +
              '</div>' +
              '<span class="ctrl-label" style="margin-left:0.35rem;">View</span>' +
              '<div class="segmented">' +
                [['both', 'Side-by-Side'], ['fifo', 'FIFO'], ['learned', 'Learned']].map(function (v) {
                  return '<button type="button" class="' + (state.view === v[0] ? 'active' : '') + '" data-view="' + v[0] + '">' + v[1] + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="presets-row">' +
            '<span class="ctrl-label">Jump:</span>' + presetsHtml +
          '</div>' +
          '<div class="token-tape-wrap">' +
            '<div class="token-tape-meta">' +
              '<span><strong>Episode ' + (epIdx + 1) + '</strong> of 2 &middot; Lag L = ' + data.episodes[epIdx].L_lag + ' &gt; k = 8</span>' +
              '<span>Step <strong>' + state.t + '</strong> / ' + (totalSteps - 1) + '</span>' +
            '</div>' +
            '<div class="token-tape">' + tapeHtml + '</div>' +
          '</div>' +
          '<div class="step-narrative ' + narr.cls + '">' + narr.html + '</div>' +
          '<div class="inf-grid' + (state.view !== 'both' ? ' single' : '') + '">' + gridHtml + '</div>' +
          '<div class="inf-bottom">' +
            '<div class="sparkline-box">' +
              '<div class="box-title">' +
                '<span>Live age<sub>max</sub> Across Both Episodes</span>' +
                '<span style="font-weight:400;text-transform:none;letter-spacing:0;">' +
                  '<span style="color:var(--accent-warm)">■ FIFO</span> &nbsp; <span style="color:var(--accent-teal)">■ Learned</span>' +
                '</span>' +
              '</div>' +
              renderSparkline() +
            '</div>' +
            '<div class="inspector-box">' + renderInspector(f, l) + '</div>' +
          '</div>' +
        '</div>';
    }

    container.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button, [data-inspect-slot]');
      if (!btn) return;
      if (btn.hasAttribute('data-act')) {
        var act = btn.getAttribute('data-act');
        if (act === 'prev') { stopPlay(); setStep(state.t - 1); }
        else if (act === 'next') { stopPlay(); setStep(state.t + 1); }
        else if (act === 'reset') { stopPlay(); setStep(0); }
        else if (act === 'play') { state.playing ? stopPlay() : startPlay(); render(); }
      } else if (btn.hasAttribute('data-jump-step')) {
        stopPlay();
        setStep(parseInt(btn.getAttribute('data-jump-step'), 10));
      } else if (btn.hasAttribute('data-speed')) {
        state.speed = parseFloat(btn.getAttribute('data-speed'));
        if (state.playing) startPlay();
        render();
      } else if (btn.hasAttribute('data-view')) {
        state.view = btn.getAttribute('data-view');
        if (state.view === 'fifo' || state.view === 'learned') {
          state.selected.policy = state.view;
        }
        render();
      } else if (btn.hasAttribute('data-inspect-slot')) {
        state.selected = {
          policy: btn.getAttribute('data-inspect-policy'),
          slot: parseInt(btn.getAttribute('data-inspect-slot'), 10)
        };
        render();
      }
    });

    container.addEventListener('keydown', function (ev) {
      var slotEl = ev.target.closest ? ev.target.closest('[data-inspect-slot]') : null;
      if (slotEl && (ev.key === 'Enter' || ev.key === ' ')) {
        ev.preventDefault();
        state.selected = {
          policy: slotEl.getAttribute('data-inspect-policy'),
          slot: parseInt(slotEl.getAttribute('data-inspect-slot'), 10)
        };
        render();
        return;
      }
      if (ev.key === 'ArrowRight') { ev.preventDefault(); stopPlay(); setStep(state.t + 1); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); stopPlay(); setStep(state.t - 1); }
      else if (ev.key === ' ' && ev.target.classList.contains('widget-frame')) {
        ev.preventDefault();
        state.playing ? stopPlay() : startPlay();
        render();
      }
    });

    render();
  }

  /* =========================================================================
     WIDGET 2: Steppable 6-Phase Online No-BPTT Training & Big Memory DAG
     ========================================================================= */
  var PHASES = [
    { id: 'p1', num: '1', short: 'Reader Fwd', cls: '' },
    { id: 'p2', num: '2', short: 'Evict & Alloc', cls: 'ph-evict' },
    { id: 'p3', num: '3', short: 'Reader Bwd', cls: '' },
    { id: 'p4a_fwd', num: '4a-i', short: 'Stale Recomp', cls: 'ph-recomp' },
    { id: 'p4a_bwd', num: '4a-ii', short: 'Deep ∇ Bwd', cls: 'ph-recomp' },
    { id: 'p4b', num: '4b', short: 'Evict + TD', cls: 'ph-evict' },
    { id: 'p6', num: '6', short: 'Swap & GC', cls: 'ph-gc' }
  ];

  function initTrainingWidget(container, data) {
    var totalSteps = data.steps.length; // 20
    var state = {
      step: 19, // start on the crystal-clear fix_evict_order moment (or let reader jump!)
      phaseIdx: 4, // 4a-ii Deep ∇ Bwd
      playing: false,
      timer: null,
      hoveredNode: null,
      pinnedNode: null
    };
    // Actually start on step 9 phase 4a-ii? Wait: t=19 has the largest deep-grad boost (0.4183 -> 0.4753, two hits 0.1231 + 0.0788).
    // Let's default to t=19 phase 4a-ii so the centerpiece Writer Recompute Engine shines immediately, with 1-click Reset to t=0!

    var keyMoments = [
      { label: '1. Pool Fills Up (t=1)', step: 1, phaseIdx: 1 },
      { label: '2. Deep ∇ Saved: fix_evict_order (t=19)', step: 19, phaseIdx: 4 },
      { label: '3. Double GC (t=11)', step: 11, phaseIdx: 6 },
      { label: '4. Query Recall Hit (t=12)', step: 12, phaseIdx: 0 }
    ];

    function stopPlay() {
      state.playing = false;
      if (state.timer) {
        clearInterval(state.timer);
        state.timer = null;
      }
    }

    function advancePhase(delta) {
      var idx = state.step * PHASES.length + state.phaseIdx + delta;
      var maxIdx = totalSteps * PHASES.length - 1;
      idx = Math.max(0, Math.min(maxIdx, idx));
      state.step = Math.floor(idx / PHASES.length);
      state.phaseIdx = idx % PHASES.length;
      state.pinnedNode = null;
      state.hoveredNode = null;
      render();
    }

    function startPlay() {
      stopPlay();
      state.playing = true;
      if (state.step === totalSteps - 1 && state.phaseIdx === PHASES.length - 1) {
        state.step = 0;
        state.phaseIdx = 0;
      }
      state.timer = setInterval(function () {
        if (state.step === totalSteps - 1 && state.phaseIdx === PHASES.length - 1) {
          stopPlay();
          render();
        } else {
          advancePhase(1);
        }
      }, 1350);
    }

    function getPoolNodes(stepObj, phId) {
      if (phId === 'p1') return stepObj.phases.p1_reader_fwd.pool_nodes;
      if (phId === 'p6') return stepObj.phases.p6_replace_gc.pool_nodes;
      return stepObj.phases.p2_evict_alloc.pool_nodes;
    }

    function getActiveSlotsForPhase(stepObj, phId) {
      var p1 = stepObj.phases.p1_reader_fwd;
      var p2 = stepObj.phases.p2_evict_alloc;
      var p3 = stepObj.phases.p3_reader_bwd;
      var p4a = stepObj.phases.p4a_stale_recomp;
      var p4b = stepObj.phases.p4b_evict_recomp;
      var p6 = stepObj.phases.p6_replace_gc;

      if (phId === 'p1') return { slots: p1.active_slots, grads: p1.active_slots.map(function (s) { return s.grad_accum_norm; }), deltas: null };
      if (phId === 'p2') return { slots: p2.active_slots, grads: p2.active_slots.map(function (s) { return s.grad_accum_norm; }), deltas: null };
      if (phId === 'p3') return { slots: p3.active_slots, grads: p3.active_slots.map(function (s) { return s.grad_accum_norm; }), deltas: p3.reader_grad_norms };
      if (phId === 'p4a_fwd') {
        // After forward drain of stale slots, before backward scatter
        return { slots: p4a.active_slots, grads: p4a.grad_norms_mid_4a, deltas: null, drainedStale: true };
      }
      if (phId === 'p4a_bwd') {
        var d4a = [0, 0, 0, 0, 0, 0];
        p4a.stale_deep_grads.forEach(function (e) { d4a[e.to_slot] += e.norm; });
        return { slots: p4a.active_slots, grads: p4a.active_slots.map(function (s) { return s.grad_accum_norm; }), deltas: d4a };
      }
      if (phId === 'p4b') {
        var d4b = [0, 0, 0, 0, 0, 0];
        p4b.evict_deep_grads.forEach(function (e) { d4b[e.to_slot] += e.norm; });
        return { slots: p4b.active_slots, grads: p4b.active_slots.map(function (s) { return s.grad_accum_norm; }), deltas: d4b };
      }
      return { slots: p6.active_slots, grads: p6.active_slots.map(function (s) { return s.grad_accum_norm; }), deltas: null };
    }

    function phaseNarrative(s, phId) {
      var p3 = s.phases.p3_reader_bwd;
      var p4a = s.phases.p4a_stale_recomp;
      var p4b = s.phases.p4b_evict_recomp;
      var p6 = s.phases.p6_replace_gc;
      var ev = s.evict_slot;
      var hitsEv = p4a.stale_deep_grads.filter(function (d) { return d.hits_evict_slot; });

      if (phId === 'p1') {
        var hit = s.pred_label === s.target_label;
        return {
          cls: hit ? 'alert-win' : '',
          html:
            '<strong>Phase 1 &middot; Reader Forward (<code>t=' + s.step + '</code>, input <code>' + esc(s.input_label) + '</code>):</strong> ' +
            'Detached <code>active_vals</code> enter the Reader (<code>O(1)</code> graph depth). Top prediction: <code>' +
            esc(s.pred_label) + '</code> (' + pct(s.pred_prob, 1) + ', after a brief 350-step CPU warmup) vs target <code>' + esc(s.target_label) + '</code>' +
            (hit ? ' — <strong>top-1 recall hit!</strong>' : '') + ' (<code>L_pred = ' + fmt(s.loss_pred, 3) + '</code>). All slots increment <code>age</code> and <code>staleness</code> by +1.'
        };
      }
      if (phId === 'p2') {
        return {
          cls: 'alert-loss',
          html:
            '<strong>Phase 2 &middot; Evict Selection &amp; Big Memory Allocation:</strong> ' +
            '<code>grad_td</code> marks slot <code>s' + ev + '</code> (node <code>#' + s.old_node_id + '</code>) for eviction (not removed yet!). ' +
            'The Writer proposes new node <code>#' + s.new_node_id + '</code> (<code>' + esc(s.input_label) +
            '</code>) in Big Memory, linking all <code>k=6</code> current active nodes as its parents and incrementing their refcounts.'
        };
      }
      if (phId === 'p3') {
        return {
          cls: '',
          html:
            '<strong>Phase 3 &middot; Reader Backward:</strong> ' +
            '<code>L_pred.backward()</code> differentiates only through the Reader and adds <code>‖active_vals.grad‖</code> onto every active slot’s <code>grad_accum</code> bar—including <code>s' + ev + '</code>, because the Reader just read from it.'
        };
      }
      if (phId === 'p4a_fwd') {
        return {
          cls: 'alert-amber',
          html:
            '<strong>Phase 4a-i &middot; Stale Recompute Forward (<code>R=2</code> stalest live slots: <code>s' +
            s.stale_slots.join(', s') + '</code>):</strong> ' +
            'The Writer Recompute Engine pulls each stale slot’s <code>saved_input</code> and <code>k=6</code> Big Memory parents, refreshes <code>big_mem[nid]</code>, snaps <code>staleness → 0</code>, and drains their <code>grad_accum</code> into <code>pushed_grad</code>.'
        };
      }
      if (phId === 'p4a_bwd') {
        if (hitsEv.length > 0) {
          var b4 = p4a.grad_norms_before_4a[ev];
          var aft = p4b.grad_norms_before_4b[ev];
          return {
            cls: 'alert-loss',
            html:
              '<strong>Phase 4a-ii &middot; Deep ∇ Backward (<code>fix_evict_order</code> in action!):</strong> ' +
              'Pushing <code>pushed_grad</code> backward scatters <strong>' + p4a.stale_deep_grads.length +
              '</strong> multi-hop deep-gradient pulses into still-active parents—and <strong>' + hitsEv.length +
              ' pulse' + (hitsEv.length > 1 ? 's land' : ' lands') + ' directly on about-to-be-evicted slot <code>s' + ev + '</code></strong> ' +
              '(<code>‖grad_accum[s' + ev + ']‖: ' + fmt(b4, 3) + ' → ' + fmt(aft, 3) + '</code>). Running stale slots <em>before</em> eviction captures this gradient instead of wiping it!'
          };
        }
        return {
          cls: 'alert-amber',
          html:
            '<strong>Phase 4a-ii &middot; Deep ∇ Backward:</strong> ' +
            'Pushing <code>pushed_grad</code> through the Writer VJP updates writer weights and scatters ' +
            p4a.stale_deep_grads.length + ' deep-gradient pulses into still-active parents (inactive parents route harmlessly into discard sink <code>k</code>).'
        };
      }
      if (phId === 'p4b') {
        var det = p4b.evict_recomp_detail;
        return {
          cls: 'alert-loss',
          html:
            '<strong>Phase 4b &middot; Evicted Slot Recompute + <code>grad_td</code> Loss:</strong> ' +
            (det.has_hist
              ? 'Slot <code>s' + ev + '</code> (node <code>#' + det.node_id + ' ' + esc(det.label) + '</code>) now recomputes with its <strong>complete</strong> <code>‖grad_accum‖ = ' +
                fmt(det.pushed_grad_norm, 3) + '</code>' + (det.was_boosted_by_4a ? ' (including the 4a-ii deep-∇ boost!)' : '') +
                ', pushes its final VJP backward (+ <code>loss_td = ' + fmt(p4b.loss_td, 4) + '</code>), and scatters ' +
                p4b.evict_deep_grads.length + ' parent pulses.'
              : 'Slot <code>s' + ev + '</code> holds an initial empty boot node (<code>has_writer_history = False</code>), so writer VJP is masked to zero while 1-step <code>grad_td</code> loss (<code>' + fmt(p4b.loss_td, 4) + '</code>) still updates the eviction head.')
        };
      }
      var gc = p6.gc_deleted;
      var gcText = gc.length === 0
        ? 'No refcount hit 0 this step (all decremented nodes are still referenced by other active slots).'
        : '<strong>Exact GC reclaims ' + gc.length + ' node' + (gc.length > 1 ? 's' : '') + ' immediately</strong> (<code>' +
          gc.map(function (g) { return '#' + g.node_id + ' ' + g.label; }).join(', ') + '</code> → <code>rc=0</code>)!';
      return {
        cls: 'alert-win',
        html:
          '<strong>Phase 6 &middot; Swap, Refcount Decrement, Exact GC &amp; AdamW:</strong> ' +
          'Install <code>#' + p6.installed_node_id + '</code> into <code>s' + ev + '</code>, replacing <code>#' + p6.old_node_id +
          '</code>. ' + gcText + ' Clip grad norm (<code>' + fmt(p6.grad_norm_total, 2) + '</code>) and step <code>AdamW</code>.'
      };
    }

    function renderActivePanel(s, phId) {
      var info = getActiveSlotsForPhase(s, phId);
      var spotlight = (phId === 'p1' || phId === 'p2' || phId === 'p3' || phId === 'p4a_bwd' || phId === 'p6');
      var maxG = 0.05;
      info.grads.forEach(function (g) { if (g > maxG) maxG = g; });
      if (s.phases.p4a_stale_recomp.grad_norms_before_4a) {
        s.phases.p4a_stale_recomp.grad_norms_before_4a.forEach(function (g) { if (g > maxG) maxG = g; });
      }

      var rows = info.slots.map(function (sl, idx) {
        var g = info.grads[idx];
        var d = info.deltas ? info.deltas[idx] : 0;
        var gPct = Math.min(100, Math.round((g / maxG) * 100));
        var isEv = sl.slot === s.evict_slot && phId !== 'p1' && phId !== 'p6';
        var isInstalled = sl.slot === s.evict_slot && phId === 'p6';
        var isSt = s.stale_slots.indexOf(sl.slot) >= 0 && (phId === 'p3' || phId === 'p4a_fwd' || phId === 'p4a_bwd');
        var isBoost = (phId === 'p4a_bwd' || phId === 'p4b') && d > 1e-4;
        var isReaderAdd = phId === 'p3' && d > 1e-4;
        var rowCls = 't-slot-row' +
          (isEv ? ' is-evict' : (isInstalled ? ' is-installed' : (isSt ? ' is-stale' : ''))) +
          (isBoost ? ' is-boosted' : '');

        var staleCls = 'stale-tag' +
          ((isSt && (phId === 'p4a_fwd' || phId === 'p4a_bwd')) || isInstalled ? ' fresh' : (sl.staleness >= 2 && isSt ? ' hot' : ''));
        var staleTxt = (isSt && phId === 'p4a_fwd') ? '→0' : (isInstalled ? 'new' : ('st:' + sl.staleness));
        // Always show true post-scatter total ‖grad_accum‖ so bar length & narrative match; mark boosted slots with ↑
        var gradTxt = (isSt && phId === 'p4a_fwd') ? '→0' : (fmt(g, 3) + (isBoost ? ' ↑' : ''));
        var gradTitle = '‖grad_accum‖ = ' + fmt(g, 4) +
          (isBoost ? ' (received deep-∇ pulses Σ‖∇‖ = ' + fmt(d, 4) + '; vector sum)' : (isReaderAdd ? ' (reader +‖∇‖ = ' + fmt(d, 4) + ')' : ''));

        return (
          '<div class="' + rowCls + '">' +
            '<span class="slot-id">s' + sl.slot + '</span>' +
            '<span class="node-num">#' + sl.node_id + '</span>' +
            '<span class="slot-tok role-' + esc(sl.role) + '">' + esc(sl.label) + '</span>' +
            '<span class="' + staleCls + '" title="Staleness (steps since refresh)">' + staleTxt + '</span>' +
            '<div class="mini-bar-track" title="' + gradTitle + '">' +
              '<div class="mini-bar-fill ' + (isBoost ? 'grad-boost' : 'grad') + '" style="width:' + gPct + '%"></div>' +
            '</div>' +
            '<span class="grad-val' + (isBoost || isReaderAdd ? ' delta' : '') + '" title="' + gradTitle + '">' + gradTxt + '</span>' +
          '</div>'
        );
      }).join('');

      return (
        '<div class="t-panel ' + (spotlight ? 'spotlight' : 'dimmed') + '">' +
          '<div class="box-title">' +
            '<span>Tier 1 &middot; Active Memory (k = 6)</span>' +
            '<span style="font-weight:400;text-transform:none;letter-spacing:0;">staleness &amp; ‖grad_accum‖</span>' +
          '</div>' +
          rows +
        '</div>'
      );
    }

    function renderEnginePanel(s, phId) {
      var p4a = s.phases.p4a_stale_recomp;
      var p4b = s.phases.p4b_evict_recomp;
      var p6 = s.phases.p6_replace_gc;
      var p3 = s.phases.p3_reader_bwd;

      var isRecomp = (phId === 'p4a_fwd' || phId === 'p4a_bwd' || phId === 'p4b');
      var panelCls = 't-panel spotlight' +
        (phId === 'p4a_fwd' || phId === 'p4a_bwd' ? ' warm' : (phId === 'p4b' || phId === 'p2' ? ' crimson' : (phId === 'p6' ? ' teal' : '')));

      var headerTitle = isRecomp
        ? 'Writer Recompute Engine'
        : (phId === 'p1' ? 'Reader Forward Output'
          : phId === 'p2' ? 'Eviction Policy & Writer Proposal'
          : phId === 'p3' ? 'Reader Backward (L_pred.backward)'
          : 'Swap, Refcounted GC & Optimizer');

      var body = '';
      if (phId === 'p1') {
        body =
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Input <code>' + esc(s.input_label) + '</code> &rarr; Target <code>' + esc(s.target_label) + '</code></span>' +
            '<span class="pill">L_pred=' + fmt(s.loss_pred, 3) + '</span></div>' +
            '<div style="font-size:12px;color:var(--color-text-secondary);margin-bottom:0.35rem;">Top-3 next-token probabilities from readout head:</div>' +
            '<div class="pulse-list">' +
              s.top3_preds.map(function (p, i) {
                var hit = p.label === s.target_label;
                return '<div class="pulse-item' + (hit ? '" style="border-color:var(--accent-teal);color:var(--accent-teal);font-weight:700;' : '') + '">' +
                  '<span>#' + (i + 1) + ' <code>' + esc(p.label) + '</code>' + (hit ? ' (target ✓)' : '') + '</span>' +
                  '<span>' + pct(p.prob, 1) + '</span></div>';
              }).join('') +
            '</div>' +
          '</div>';
      } else if (phId === 'p2') {
        var p2Nodes = s.phases.p2_evict_alloc.pool_nodes;
        var newNode = p2Nodes.filter(function (n) { return n.node_id === s.new_node_id; })[0];
        var parents = newNode ? newNode.parents : [];
        body =
          '<div class="engine-card highlight-save">' +
            '<div class="engine-row-head"><span>Marked for Eviction: <code>s' + s.evict_slot + '</code> (node <code>#' + s.old_node_id + '</code>)</span>' +
            '<span class="pill lost">pending</span></div>' +
            '<div style="font-size:12px;">Still stays active through Phases 3–4b so reader &amp; stale deep gradients are not lost!</div>' +
          '</div>' +
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Allocated <code>#' + s.new_node_id + '</code> (<code>' + esc(s.input_label) + '</code>) in Big Memory</span>' +
            '<span class="pill ok">rc=1</span></div>' +
            '<div style="font-size:11.5px;color:var(--color-text-secondary);">Snapshots all k=6 active parents (each parent gets rc + 1):</div>' +
            '<div class="parent-chips">' +
              parents.map(function (pid) { return '<span class="p-chip active-p">#' + pid + '</span>'; }).join('') +
            '</div>' +
          '</div>';
      } else if (phId === 'p3') {
        body =
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Reader Gradients Scattered to Active Slots</span><span class="pill indigo">O(1) depth</span></div>' +
            '<div class="pulse-list">' +
              p3.reader_grad_norms.map(function (gn, slot) {
                var isEv = slot === s.evict_slot;
                return '<div class="pulse-item' + (isEv ? ' hits-evict' : '') + '">' +
                  '<span>∂L<sub>pred</sub>/∂m[s' + slot + ']' + (isEv ? ' (about to evict)' : '') + '</span>' +
                  '<span>+' + fmt(gn, 4) + '</span></div>';
              }).join('') +
            '</div>' +
          '</div>';
      } else if (phId === 'p4a_fwd') {
        body = p4a.stale_recomp_details.map(function (det) {
          return (
            '<div class="engine-card highlight-recomp">' +
              '<div class="engine-row-head">' +
                '<span>Recompute <code>s' + det.slot + '</code> (<code>#' + det.node_id + ' ' + esc(det.label) + '</code>)</span>' +
                '<span class="pill ok">staleness ' + det.staleness_before + ' → 0</span>' +
              '</div>' +
              (det.has_hist
                ? '<div style="font-size:11.5px;">Saved input <code>' + esc(det.saved_input_label) + '</code> + k=6 parents &rarr; refreshed <code>big_mem[#' + det.node_id + ']</code>; drained <code>‖pushed_grad‖=' + fmt(det.pushed_grad_norm, 3) + '</code></div>' +
                  '<div class="parent-chips">' +
                    det.parent_ids.map(function (pid, idx) {
                      return '<span class="p-chip">#' + pid + ' ' + esc(det.parent_labels[idx]) + '</span>';
                    }).join('') +
                  '</div>'
                : '<div style="font-size:11.5px;color:var(--color-text-secondary);">Boot node (<code>has_writer_history=False</code>) — masked out of VJP.</div>') +
            '</div>'
          );
        }).join('');
      } else if (phId === 'p4a_bwd') {
        var pulses = p4a.stale_deep_grads;
        var hitsEv = pulses.filter(function (d) { return d.hits_evict_slot; });
        var sorted = pulses.slice().sort(function (a, b) {
          if (a.hits_evict_slot !== b.hits_evict_slot) return a.hits_evict_slot ? -1 : 1;
          return b.norm - a.norm;
        });
        body =
          (hitsEv.length > 0
            ? '<div class="engine-card highlight-save">' +
                '<div class="engine-row-head"><span>fix_evict_order Saved Deep Gradients!</span><span class="pill lost">' + hitsEv.length + ' hit' + (hitsEv.length > 1 ? 's' : '') + ' on s' + s.evict_slot + '</span></div>' +
                '<div style="font-size:12px;">Slot <code>s' + s.evict_slot + '</code> (<code>#' + s.old_node_id + '</code>) jumped <code>' +
                fmt(p4a.grad_norms_before_4a[s.evict_slot], 4) + ' → ' + fmt(p4b.grad_norms_before_4b[s.evict_slot], 4) +
                '</code> right before Phase 4b evicts it. Batched eviction would have thrown this away!</div>' +
              '</div>'
            : '') +
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Deep ∇ Pulses to Active Parents</span><span class="pill indigo">' + pulses.length + ' active edges</span></div>' +
            (sorted.length === 0
              ? '<div style="font-size:12px;color:var(--color-text-secondary);">No active parents with non-zero gradient (all boot nodes or inactive → routed to discard sink <code>k</code>).</div>'
              : '<div class="pulse-list">' +
                  sorted.slice(0, 6).map(function (e) {
                    return '<div class="pulse-item' + (e.hits_evict_slot ? ' hits-evict' : '') + '">' +
                      '<span>s' + e.from_slot + '(#' + e.from_nid + ') &rarr; s' + e.to_slot + '(#' + e.to_nid + ')' +
                      (e.hits_evict_slot ? ' ★ EVICT SLOT' : '') + '</span>' +
                      '<span>+∇ ' + fmt(e.norm, 4) + '</span></div>';
                  }).join('') +
                  (sorted.length > 6 ? '<div style="font-size:11px;color:var(--color-text-muted);text-align:right;">+ ' + (sorted.length - 6) + ' smaller pulses</div>' : '') +
                '</div>') +
          '</div>';
      } else if (phId === 'p4b') {
        var d = p4b.evict_recomp_detail;
        body =
          '<div class="engine-card' + (d.was_boosted_by_4a ? ' highlight-save' : '') + '">' +
            '<div class="engine-row-head">' +
              '<span>Evict Recompute <code>s' + d.slot + '</code> (<code>#' + d.node_id + ' ' + esc(d.label) + '</code>)</span>' +
              '<span class="pill indigo">loss_td=' + fmt(p4b.loss_td, 4) + '</span>' +
            '</div>' +
            (d.has_hist
              ? '<div style="font-size:12px;margin-bottom:0.25rem;">Saved input <code>' + esc(d.saved_input_label) +
                '</code> &middot; Complete <code>‖pushed_grad‖ = ' + fmt(d.pushed_grad_norm, 4) + '</code>' +
                (d.was_boosted_by_4a ? ' <strong>(boosted by 4a-ii!)</strong>' : '') + '</div>' +
                '<div class="parent-chips">' +
                  d.parent_ids.map(function (pid, idx) {
                    return '<span class="p-chip">#' + pid + ' ' + esc(d.parent_labels[idx]) + '</span>';
                  }).join('') +
                '</div>'
              : '<div style="font-size:12px;color:var(--color-text-secondary);">Initial empty boot node (no writer history); only 1-step <code>grad_td</code> loss backpropagates.</div>') +
          '</div>' +
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Evict Deep ∇ Pulses</span><span class="pill">' + p4b.evict_deep_grads.length + ' edges</span></div>' +
            (p4b.evict_deep_grads.length === 0
              ? '<div style="font-size:12px;color:var(--color-text-secondary);">All parents of <code>#' + d.node_id + '</code> are already inactive (routed to discard sink <code>k</code>).</div>'
              : '<div class="pulse-list">' +
                  p4b.evict_deep_grads.map(function (e) {
                    return '<div class="pulse-item"><span>s' + e.from_slot + '(#' + e.from_nid + ') &rarr; s' + e.to_slot + '(#' + e.to_nid + ')</span><span>+∇ ' + fmt(e.norm, 4) + '</span></div>';
                  }).join('') +
                '</div>') +
          '</div>';
      } else {
        body =
          '<div class="engine-card highlight-gc">' +
            '<div class="engine-row-head"><span>Swap &amp; Exact Refcounted GC</span><span class="pill ok">clip=' + fmt(p6.grad_norm_total, 2) + '</span></div>' +
            '<div style="font-size:12px;margin-bottom:0.3rem;">Installed <code>#' + p6.installed_node_id + '</code> into <code>s' + s.evict_slot +
            '</code> (evicted <code>#' + p6.old_node_id + '</code>). Live pool nodes: <strong>' + p6.pool_count + '</strong> / bound <code>k²+k+m+1 = 44</code>.</div>' +
            (p6.gc_deleted.length > 0
              ? '<div class="parent-chips">' +
                  p6.gc_deleted.map(function (g) {
                    return '<span class="p-chip evict-p">GC ✕ #' + g.node_id + ' ' + esc(g.label) + ' (rc→0)</span>';
                  }).join('') +
                '</div>'
              : '<div style="font-size:11.5px;color:var(--color-text-secondary);">0 nodes hit rc=0 this step (' + p6.rc_decremented.length + ' parent refcounts decremented).</div>') +
          '</div>';
      }

      return (
        '<div class="' + panelCls + '">' +
          '<div class="box-title">' +
            '<span>' + headerTitle + '</span>' +
            '<span style="font-weight:400;text-transform:none;letter-spacing:0;">Step ' + s.step + ' &middot; Phase ' + PHASES[state.phaseIdx].num + '</span>' +
          '</div>' +
          body +
        '</div>'
      );
    }

    function renderDagPanel(s, phId) {
      var nodes = getPoolNodes(s, phId);
      var gcDeleted = (phId === 'p6') ? s.phases.p6_replace_gc.gc_deleted : [];
      var spotlight = (phId === 'p2' || phId === 'p4a_fwd' || phId === 'p4a_bwd' || phId === 'p4b' || phId === 'p6');

      // Combine live nodes + just-GC'd ghost nodes in Phase 6 so reader sees them vanish!
      var allNodes = nodes.map(function (n) { return Object.assign({ is_gc: false }, n); });
      gcDeleted.forEach(function (g) {
        allNodes.push({
          node_id: g.node_id,
          refcount: 0,
          parents: [],
          has_writer_history: g.born_step >= 0,
          label: g.label,
          role: g.role,
          born_step: g.born_step,
          is_active: false,
          active_slot: -1,
          is_pending_new: false,
          is_gc: true
        });
      });
      allNodes.sort(function (a, b) { return a.node_id - b.node_id; });

      // Two-row layout: top row = active + pending new; bottom row = inactive ancestors (+ GC ghosts)
      var topNodes = allNodes.filter(function (n) { return n.is_active || n.is_pending_new; });
      var botNodes = allNodes.filter(function (n) { return !n.is_active && !n.is_pending_new; });

      var W = 860, H = botNodes.length > 0 ? 236 : 148;
      var pos = {};
      function layoutRow(arr, y) {
        var n = arr.length;
        if (n === 0) return;
        var span = Math.min(W - 104, Math.max(260, (n - 1) * 96));
        var startX = (W - span) / 2;
        arr.forEach(function (nd, i) {
          var x = n === 1 ? W / 2 : startX + (i / (n - 1)) * span;
          pos[nd.node_id] = { x: x, y: y, node: nd };
        });
      }
      layoutRow(topNodes, 82);
      layoutRow(botNodes, 184);

      var focusId = state.hoveredNode !== null ? state.hoveredNode : state.pinnedNode;
      var focusNode = focusId !== null && pos[focusId] ? pos[focusId].node : null;
      var focusParents = focusNode ? focusNode.parents : [];

      // Collect parent edges
      var edgesSvg = '';
      allNodes.forEach(function (nd) {
        if (!nd.parents || nd.parents.length === 0) return;
        var pFrom = pos[nd.node_id];
        if (!pFrom) return;
        nd.parents.forEach(function (pid) {
          var pTo = pos[pid];
          if (!pTo) return;
          var isFocusedEdge = (focusId === nd.node_id) || (focusId === pid);
          var isNewEdge = (phId === 'p2' && nd.is_pending_new);
          var opacity = focusId !== null
            ? (isFocusedEdge ? 0.85 : 0.06)
            : (isNewEdge ? 0.72 : 0.14);
          var stroke = isFocusedEdge
            ? (focusId === nd.node_id ? 'var(--accent-indigo)' : 'var(--accent-teal)')
            : (isNewEdge ? 'var(--accent-teal)' : 'var(--color-text-secondary)');
          var sw = isFocusedEdge || isNewEdge ? 1.8 : 1;
          var sameRow = Math.abs(pFrom.y - pTo.y) < 5;
          var y1 = sameRow ? (pFrom.y + 24) : (pFrom.y < pTo.y ? pFrom.y + 24 : pFrom.y - 24);
          var y2 = sameRow ? (pTo.y + 24) : (pFrom.y < pTo.y ? pTo.y - 24 : pTo.y + 24);
          var mx = (pFrom.x + pTo.x) / 2;
          var my = sameRow ? (y1 + 22) : ((y1 + y2) / 2);
          edgesSvg += '<path d="M' + pFrom.x.toFixed(1) + ',' + y1.toFixed(1) +
            ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + pTo.x.toFixed(1) + ',' + y2.toFixed(1) +
            '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '" opacity="' + opacity + '"/>';
        });
      });

      // Overlay deep-gradient pulses arching cleanly ABOVE top row in 4a-ii / 4b
      if (phId === 'p4a_bwd' || phId === 'p4b') {
        var dg = phId === 'p4a_bwd' ? s.phases.p4a_stale_recomp.stale_deep_grads : s.phases.p4b_evict_recomp.evict_deep_grads;
        dg.forEach(function (e, idx) {
          var a = pos[e.from_nid], b = pos[e.to_nid];
          if (!a || !b) return;
          var y1 = a.y - 24;
          var y2 = b.y - 24;
          var mx = (a.x + b.x) / 2;
          var span = Math.abs(a.x - b.x);
          var lift = Math.min(46, 20 + span * 0.08 + (idx % 3) * 4);
          var my = Math.min(y1, y2) - lift;
          var col = e.hits_evict_slot ? 'var(--accent-crimson)' : 'var(--accent-indigo)';
          edgesSvg += '<path d="M' + a.x.toFixed(1) + ',' + y1.toFixed(1) +
            ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + b.x.toFixed(1) + ',' + y2.toFixed(1) +
            '" fill="none" stroke="' + col + '" stroke-width="' + (e.hits_evict_slot ? 2.5 : 1.7) +
            '" stroke-dasharray="5 3" opacity="0.92"/>';
        });
      }

      // Render nodes
      var nodesSvg = allNodes.map(function (nd) {
        var p = pos[nd.node_id];
        var isEvNode = (nd.node_id === s.old_node_id && phId !== 'p1' && phId !== 'p6');
        var isFocus = (focusId === nd.node_id);
        var isFocusPar = (focusParents.indexOf(nd.node_id) >= 0);

        var fill = 'var(--color-surface)';
        var stroke = 'var(--color-border-secondary)';
        var dash = '';
        if (nd.is_gc) {
          fill = 'var(--accent-crimson-bg)';
          stroke = 'var(--accent-crimson)';
          dash = 'stroke-dasharray="3 2"';
        } else if (nd.is_pending_new) {
          fill = 'var(--accent-teal-bg)';
          stroke = 'var(--accent-teal)';
        } else if (isEvNode) {
          fill = 'var(--accent-crimson-bg)';
          stroke = 'var(--accent-crimson)';
          dash = 'stroke-dasharray="4 2"';
        } else if (nd.is_active) {
          fill = 'var(--color-surface-card)';
          stroke = 'var(--accent-teal)';
        } else {
          fill = 'var(--color-surface-2)';
          stroke = 'var(--color-border-secondary)';
        }
        if (isFocus || isFocusPar) {
          stroke = isFocus ? 'var(--accent-indigo)' : 'var(--accent-teal)';
        }

        var op = (focusId !== null && !isFocus && !isFocusPar && !(focusNode && nd.parents && nd.parents.indexOf(focusId) >= 0)) ? 0.35 : (nd.is_gc ? 0.65 : 1);
        var tag = nd.is_gc ? 'GC 0' : (nd.is_pending_new ? 'NEW rc=' + nd.refcount : 'rc=' + nd.refcount);
        var slotLbl = nd.is_active ? ('s' + nd.active_slot) : (nd.is_pending_new ? 'alloc' : (nd.is_gc ? 'freed' : 'pinned'));

        return (
          '<g class="dag-node" data-dag-node="' + nd.node_id + '" transform="translate(' + p.x.toFixed(1) + ',' + p.y.toFixed(1) + ')" style="cursor:pointer" opacity="' + op + '">' +
            '<rect x="-41" y="-24" width="82" height="48" rx="6" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (isFocus ? 2.4 : 1.5) + '" ' + dash + '/>' +
            '<text x="0" y="-9" text-anchor="middle" font-size="8.8" font-family="var(--font-mono)" fill="var(--color-text-muted)">#' + nd.node_id + ' · ' + slotLbl + '</text>' +
            '<text x="0" y="6" text-anchor="middle" font-size="12" font-weight="700" font-family="var(--font-mono)" fill="var(--color-text-primary)"' + (nd.is_gc ? ' text-decoration="line-through"' : '') + '>' + esc(nd.label) + '</text>' +
            '<text x="0" y="19" text-anchor="middle" font-size="9.5" font-weight="600" font-family="var(--font-mono)" fill="' + (nd.is_gc ? 'var(--accent-crimson)' : (nd.is_active ? 'var(--accent-teal)' : 'var(--color-text-secondary)')) + '">' + tag + '</text>' +
          '</g>'
        );
      }).join('');

      var rowLabels =
        '<text x="10" y="16" font-size="10" font-weight="600" fill="var(--accent-teal)" font-family="var(--font-sans)">ACTIVE IN TIER 1 (+ PENDING ALLOC)</text>' +
        (botNodes.length > 0
          ? '<text x="10" y="148" font-size="10" font-weight="600" fill="var(--color-text-muted)" font-family="var(--font-sans)">INACTIVE ANCESTORS PINNED BY REFCOUNT (DEEP ∇ → DISCARD SINK k)</text>'
          : '');

      var inspHtml = focusNode
        ? '<span><strong>Node #' + focusNode.node_id + ' (<code>' + esc(focusNode.label) + '</code>)</strong> &middot; ' +
            (focusNode.born_step >= 0 ? 'born at <code>t=' + focusNode.born_step + '</code>' : 'initial boot node') +
            ' &middot; <code>rc=' + focusNode.refcount + '</code> &middot; ' +
            (focusNode.is_active ? 'active in <code>s' + focusNode.active_slot + '</code>'
              : (focusNode.is_pending_new ? 'pending install into <code>s' + s.evict_slot + '</code>'
              : (focusNode.is_gc ? 'garbage-collected (rc=0)' : 'inactive ancestor (deep ∇ → discard sink <code>k</code>)'))) +
          '</span>' +
          '<span>Parents: ' + (focusNode.parents.length ? focusNode.parents.map(function (p) { return '<code>#' + p + '</code>'; }).join(' ') : '<em>none</em>') + '</span>'
        : '<span><strong>Hover or click any Big Memory node</strong> to highlight its <code>k=6</code> parent pointers, refcount <code>rc</code>, and active/sink status.</span>' +
          '<span>Live pool size: <strong>' + nodes.length + '</strong> / bound <code>k²+k+m+1 = 44</code></span>';

      return (
        '<div class="dag-panel ' + (spotlight ? 'spotlight' : 'dimmed') + '">' +
          '<div class="box-title">' +
            '<span>Tier 2 &middot; Refcounted Big Memory DAG (O(k²) Pool)</span>' +
            '<span style="font-weight:400;text-transform:none;letter-spacing:0;">exact ReferenceTMMTrainer trace</span>' +
          '</div>' +
          '<div class="dag-svg-wrap">' +
            '<svg viewBox="0 0 ' + W + ' ' + H + '" class="dag-svg" role="img" aria-label="Big Memory DAG showing active nodes, inactive ancestors, parent edges, and refcounts">' +
              rowLabels + edgesSvg + nodesSvg +
            '</svg>' +
          '</div>' +
          '<div class="dag-inspector">' + inspHtml + '</div>' +
        '</div>'
      );
    }

    function render() {
      var s = data.steps[state.step];
      var ph = PHASES[state.phaseIdx];
      var narr = phaseNarrative(s, ph.id);
      var atStart = state.step === 0 && state.phaseIdx === 0;
      var atEnd = state.step === totalSteps - 1 && state.phaseIdx === PHASES.length - 1;

      var presetsHtml = keyMoments.map(function (m) {
        var here = state.step === m.step && state.phaseIdx === m.phaseIdx;
        return '<button type="button" class="w-btn preset' + (here ? ' is-here' : '') +
          '" data-preset-step="' + m.step + '" data-preset-phase="' + m.phaseIdx + '">' + esc(m.label) + '</button>';
      }).join('');

      var phaseBar = PHASES.map(function (p, i) {
        return '<button type="button" class="phase-pill ' + p.cls + (i === state.phaseIdx ? ' active' : '') +
          '" data-set-phase="' + i + '"><span class="ph-num">' + p.num + '</span>' + esc(p.short) + '</button>';
      }).join('');

      var tokenTape = data.steps.map(function (st) {
        var cls = 'tok-pill role-' + esc(st.input_role) +
          (st.step === state.step ? ' current' : (st.step < state.step ? ' past' : ''));
        return '<button type="button" class="' + cls + '" data-set-token="' + st.step + '">' +
          '<span class="tok-idx">' + st.step + '</span><span>' + esc(st.input_label) + '</span></button>';
      }).join('');

      container.innerHTML =
        '<div class="widget-frame" tabindex="0" aria-label="Interactive 6-Phase Training & Big Memory DAG Explorer">' +
          '<div class="widget-header">' +
            '<div>' +
              '<div class="widget-kicker">Interactive Explorer 2 &middot; Real CPU Trace from ReferenceTMMTrainer</div>' +
              '<div class="widget-title">The 6-Phase Online No-BPTT Training Loop &amp; Big Memory DAG</div>' +
            '</div>' +
            '<div class="widget-hint">Step phase-by-phase or token-by-token (← / →)</div>' +
          '</div>' +
          '<div class="controls-bar">' +
            '<div class="ctrl-group">' +
              '<button type="button" class="w-btn" data-tact="prev-phase"' + (atStart ? ' disabled' : '') + '>← Phase</button>' +
              '<button type="button" class="w-btn primary" data-tact="play">' + (state.playing ? 'Pause' : 'Play') + '</button>' +
              '<button type="button" class="w-btn" data-tact="next-phase"' + (atEnd ? ' disabled' : '') + '>Phase →</button>' +
            '</div>' +
            '<div class="ctrl-group">' +
              '<button type="button" class="w-btn" data-tact="prev-tok"' + (state.step === 0 ? ' disabled' : '') + '>-1 Token</button>' +
              '<button type="button" class="w-btn" data-tact="next-tok"' + (state.step === totalSteps - 1 ? ' disabled' : '') + '>+1 Token</button>' +
              '<button type="button" class="w-btn" data-tact="reset">Reset (t=0)</button>' +
            '</div>' +
          '</div>' +
          '<div class="presets-row">' +
            '<span class="ctrl-label">Key moments:</span>' + presetsHtml +
          '</div>' +
          '<div class="token-tape-wrap">' +
            '<div class="token-tape-meta">' +
              '<span>20-step <code>kv_recall</code> stream (<code>k=6, R=2, grad_td, fix_evict_order=True</code>)</span>' +
              '<span>Token <strong>t=' + state.step + '</strong> (<code>' + esc(s.input_label) + ' → ' + esc(s.target_label) + '</code>)</span>' +
            '</div>' +
            '<div class="token-tape">' + tokenTape + '</div>' +
          '</div>' +
          '<div class="phase-stepper">' + phaseBar + '</div>' +
          '<div class="step-narrative ' + narr.cls + '">' + narr.html + '</div>' +
          '<div class="train-grid">' +
            renderActivePanel(s, ph.id) +
            renderEnginePanel(s, ph.id) +
          '</div>' +
          renderDagPanel(s, ph.id) +
        '</div>';
    }

    container.addEventListener('click', function (ev) {
      var nodeEl = ev.target.closest('[data-dag-node]');
      if (nodeEl) {
        var nid = parseInt(nodeEl.getAttribute('data-dag-node'), 10);
        state.pinnedNode = (state.pinnedNode === nid) ? null : nid;
        render();
        return;
      }
      var btn = ev.target.closest('button');
      if (!btn) return;
      if (btn.hasAttribute('data-tact')) {
        var a = btn.getAttribute('data-tact');
        if (a === 'prev-phase') { stopPlay(); advancePhase(-1); }
        else if (a === 'next-phase') { stopPlay(); advancePhase(1); }
        else if (a === 'prev-tok') { stopPlay(); state.step = Math.max(0, state.step - 1); state.pinnedNode = null; render(); }
        else if (a === 'next-tok') { stopPlay(); state.step = Math.min(totalSteps - 1, state.step + 1); state.pinnedNode = null; render(); }
        else if (a === 'reset') { stopPlay(); state.step = 0; state.phaseIdx = 0; state.pinnedNode = null; render(); }
        else if (a === 'play') { state.playing ? stopPlay() : startPlay(); render(); }
      } else if (btn.hasAttribute('data-set-phase')) {
        stopPlay();
        state.phaseIdx = parseInt(btn.getAttribute('data-set-phase'), 10);
        render();
      } else if (btn.hasAttribute('data-set-token')) {
        stopPlay();
        state.step = parseInt(btn.getAttribute('data-set-token'), 10);
        state.pinnedNode = null;
        render();
      } else if (btn.hasAttribute('data-preset-step')) {
        stopPlay();
        state.step = parseInt(btn.getAttribute('data-preset-step'), 10);
        state.phaseIdx = parseInt(btn.getAttribute('data-preset-phase'), 10);
        state.pinnedNode = null;
        render();
      }
    });

    function refreshDagOnly() {
      var dagEl = container.querySelector('.dag-panel');
      if (!dagEl) return;
      var oldWrap = dagEl.querySelector('.dag-svg-wrap');
      var savedScroll = oldWrap ? oldWrap.scrollLeft : 0;
      var tmp = document.createElement('div');
      tmp.innerHTML = renderDagPanel(data.steps[state.step], PHASES[state.phaseIdx].id);
      var newDag = tmp.firstChild;
      dagEl.replaceWith(newDag);
      var newWrap = newDag.querySelector('.dag-svg-wrap');
      if (newWrap) newWrap.scrollLeft = savedScroll;
    }

    container.addEventListener('mouseover', function (ev) {
      var nodeEl = ev.target.closest('[data-dag-node]');
      var nextHover = nodeEl ? parseInt(nodeEl.getAttribute('data-dag-node'), 10) : null;
      if (nextHover !== state.hoveredNode) {
        state.hoveredNode = nextHover;
        refreshDagOnly();
      }
    });

    container.addEventListener('mouseleave', function () {
      if (state.hoveredNode !== null) {
        state.hoveredNode = null;
        refreshDagOnly();
      }
    });

    container.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight') { ev.preventDefault(); stopPlay(); advancePhase(1); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); stopPlay(); advancePhase(-1); }
      else if (ev.key === ' ' && ev.target.classList.contains('widget-frame')) {
        ev.preventDefault();
        state.playing ? stopPlay() : startPlay();
        render();
      }
    });

    render();
  }

  /* =========================================================================
     CLEAN INLINE SVG CHARTS (Empirical Arc)
     ========================================================================= */
  function renderAblationChart(el) {
    var items = [
      { label: 'champion_silu (all ON)', acc: 100.0, delta: '9/9 seeds', color: 'var(--accent-teal)' },
      { label: '− split_rw (shared)', acc: 97.9, delta: '−2.2%', color: 'var(--accent-indigo)' },
      { label: '− age_cond', acc: 88.1, delta: '−11.9%', color: 'var(--accent-indigo)' },
      { label: '− mask_empty_recomp', acc: 74.5, delta: '−25.6%', color: 'var(--accent-amber)' },
      { label: '+ eos_drain', acc: 68.4, delta: '−31.6%', color: 'var(--accent-amber)' },
      { label: '− input_skip_write', acc: 68.1, delta: '−31.9%', color: 'var(--accent-warm)' },
      { label: 'R = 0 (no refresh)', acc: 20.9, delta: '−79.1%', color: 'var(--accent-crimson)' },
      { label: 'Baseline (fixes only)', acc: 23.1, delta: '−76.9%', color: 'var(--color-text-muted)' }
    ];
    var W = 680, rowH = 31, padL = 178, padR = 128, padT = 18, padB = 22;
    var H = padT + items.length * rowH + padB;
    var barW = W - padL - padR;

    var grid = [0, 25, 50, 75, 100].map(function (v) {
      var x = padL + (v / 100) * barW;
      return '<line x1="' + x + '" y1="' + padT + '" x2="' + x + '" y2="' + (H - padB) + '" stroke="var(--color-border-subtle)" stroke-width="1"/>' +
        '<text x="' + x + '" y="' + (H - 6) + '" text-anchor="middle" font-size="10.5" font-family="var(--font-mono)" fill="var(--color-text-muted)">' + v + '%</text>';
    }).join('');

    var rows = items.map(function (it, i) {
      var y = padT + i * rowH;
      var w = (it.acc / 100) * barW;
      return (
        '<text x="' + (padL - 10) + '" y="' + (y + 18) + '" text-anchor="end" font-size="12" font-family="var(--font-mono)" fill="var(--color-text-primary)">' + esc(it.label) + '</text>' +
        '<rect x="' + padL + '" y="' + (y + 5) + '" width="' + w.toFixed(1) + '" height="18" rx="3" fill="' + it.color + '" opacity="0.86"/>' +
        '<text x="' + (padL + w + 6).toFixed(1) + '" y="' + (y + 18) + '" font-size="11.5" font-weight="600" font-family="var(--font-mono)" fill="var(--color-text-primary)">' + it.acc.toFixed(1) + '%</text>' +
        '<text x="' + (W - 4) + '" y="' + (y + 18) + '" text-anchor="end" font-size="10.5" font-family="var(--font-mono)" fill="var(--color-text-secondary)">' + esc(it.delta) + '</text>'
      );
    }).join('');

    el.innerHTML =
      '<div class="chart-card">' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Leave-one-out ablation chart on kv_recall L=8">' +
          grid + rows +
        '</svg>' +
      '</div>';
  }

  function renderCliffChart(el) {
    // Exact verified Phase C / Phase D2 / Stage 0 / Stage 0b points at k=16 (no interpolated points!)
    var series = [
      {
        name: 'running_parity (FIFO, k=16)',
        color: 'var(--accent-indigo)',
        dash: '',
        pts: [[8, 100.0], [16, 95.21], [24, 53.26], [32, 98.24]]
      },
      {
        name: 'kv_recall (FIFO oldest)',
        color: 'var(--accent-warm)',
        dash: '5 3',
        pts: [[8, 100.0], [12, 83.98], [16, 100.0], [20, 8.98], [24, 8.71], [32, 8.98]]
      },
      {
        name: 'delayed_copy (FIFO oldest)',
        color: 'var(--accent-crimson)',
        dash: '2 3',
        pts: [[8, 100.0], [12, 100.0], [16, 5.08], [20, 6.25], [24, 5.08], [32, 5.08]]
      },
      {
        name: 'Dyck-8 pda (FIFO oldest)',
        color: 'var(--accent-amber)',
        dash: '6 2 2 2',
        pts: [[8, 91.15], [16, 14.16], [24, 15.49], [32, 13.28]]
      }
    ];
    // Verified learned eviction highlights beyond the L >= k cliff (Phase D2 & Stage 3)
    var learnedPts = [
      { lag: 24, acc: 74.30, label: 'td_usage L=24: 74.3%', color: 'var(--accent-teal)', dx: -6, dy: -15, anchor: 'middle' },
      { lag: 32, acc: 98.44, label: 'td_usage L=32: 98.4% (30k)', color: 'var(--accent-teal)', dx: -8, dy: -10, anchor: 'end' }
    ];

    var W = 680, H = 266, padL = 46, padR = 24, padT = 24, padB = 34;
    var pW = W - padL - padR, pH = H - padT - padB;
    function sx(lag) { return padL + ((lag - 6) / 28) * pW; }
    function sy(acc) { return padT + pH - (acc / 106) * pH; }

    var gridY = [0, 25, 50, 75, 100].map(function (v) {
      var y = sy(v);
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--color-border-subtle)" stroke-width="1"/>' +
        '<text x="' + (padL - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="10.5" font-family="var(--font-mono)" fill="var(--color-text-muted)">' + v + '%</text>';
    }).join('');

    var gridX = [8, 12, 16, 20, 24, 28, 32].map(function (v) {
      var x = sx(v);
      return '<text x="' + x.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" font-family="var(--font-mono)" fill="var(--color-text-muted)">L=' + v + '</text>';
    }).join('');

    var kLineX = sx(16);
    var kLine =
      '<line x1="' + kLineX.toFixed(1) + '" y1="' + padT + '" x2="' + kLineX.toFixed(1) + '" y2="' + (H - padB) + '" stroke="var(--accent-crimson)" stroke-dasharray="4 3" stroke-width="1.3" opacity="0.72"/>' +
      '<text x="' + (kLineX + 5).toFixed(1) + '" y="' + (padT + 11) + '" font-size="10.5" font-weight="600" font-family="var(--font-mono)" fill="var(--accent-crimson)">k = 16 slots</text>';

    var paths = series.map(function (s) {
      var d = s.pts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + sx(p[0]).toFixed(1) + ',' + sy(p[1]).toFixed(1); }).join(' ');
      var dots = s.pts.map(function (p) {
        return '<circle cx="' + sx(p[0]).toFixed(1) + '" cy="' + sy(p[1]).toFixed(1) + '" r="3.4" fill="' + s.color + '" stroke="var(--color-surface)" stroke-width="1.2">' +
          '<title>' + esc(s.name) + ' · L=' + p[0] + ': ' + p[1].toFixed(2) + '%</title></circle>';
      }).join('');
      return '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2.0"' + (s.dash ? ' stroke-dasharray="' + s.dash + '"' : '') + '/>' + dots;
    }).join('');

    // Connect the two verified td_usage L>k points with a dashed teal bridge & diamond markers
    var tdBridge = '<line x1="' + sx(24).toFixed(1) + '" y1="' + sy(74.30).toFixed(1) +
      '" x2="' + sx(32).toFixed(1) + '" y2="' + sy(98.44).toFixed(1) +
      '" stroke="var(--accent-teal)" stroke-width="2" stroke-dasharray="3 3" opacity="0.75"/>';

    var tdMarkers = learnedPts.map(function (pt) {
      var x = sx(pt.lag), y = sy(pt.acc);
      return '<polygon points="' + x.toFixed(1) + ',' + (y - 6).toFixed(1) + ' ' + (x + 6).toFixed(1) + ',' + y.toFixed(1) + ' ' +
        x.toFixed(1) + ',' + (y + 6).toFixed(1) + ' ' + (x - 6).toFixed(1) + ',' + y.toFixed(1) +
        '" fill="' + pt.color + '" stroke="var(--color-surface)" stroke-width="1.4"><title>' + esc(pt.label) + '</title></polygon>' +
        '<text x="' + (x + pt.dx).toFixed(1) + '" y="' + (y + pt.dy).toFixed(1) + '" text-anchor="' + pt.anchor +
        '" font-size="10.2" font-weight="700" font-family="var(--font-mono)" fill="' + pt.color + '">' + esc(pt.label) + '</text>';
    }).join('');

    var xorNote =
      '<line x1="' + sx(32).toFixed(1) + '" y1="' + (sy(98.24) + 5).toFixed(1) + '" x2="' + sx(32).toFixed(1) + '" y2="' + (sy(62) - 10).toFixed(1) + '" stroke="var(--accent-indigo)" stroke-width="1" stroke-dasharray="2 2" opacity="0.55"/>' +
      '<text x="' + sx(32).toFixed(1) + '" y="' + sy(62).toFixed(1) + '" text-anchor="end" font-size="10.2" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-indigo)">rpar FIFO L=32: 98.2%</text>';

    var legend = series.map(function (s) {
      return '<span class="legend-item"><span class="legend-dot" style="background:' + s.color + '"></span>' + esc(s.name) + '</span>';
    }).join('') +
      '<span class="legend-item"><span class="legend-dot" style="background:var(--accent-teal);border-radius:1px;transform:rotate(45deg)"></span>kv_recall + td_usage (L&gt;k)</span>';

    el.innerHTML =
      '<div class="chart-card">' +
        '<div class="chart-legend">' + legend + '</div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Accuracy vs sequence lag L showing FIFO cliff at L>=16, running_parity compression at L=32, and td_usage recovery">' +
          gridY + gridX + kLine + paths + tdBridge + tdMarkers + xorNote +
        '</svg>' +
      '</div>';
  }

  function renderStage4Chart(el) {
    // Stage 4 Clean WikiText-103 100k-step models — honest dot/lollipop plot on 240–420 PPL scale
    var rows = [
      { label: 'Causal Window W=64', ppl: 258.55, color: 'var(--color-text-muted)', note: 'control (7.41M)' },
      { label: 'Causal Window W=16', ppl: 293.61, color: 'var(--color-text-muted)', note: 'control (7.41M)' },
      { label: 'TMM shared R=4 oldest', ppl: 303.45, color: 'var(--accent-indigo)', note: 'drift 5.33' },
      { label: 'TMM shared R=2 td_usage ★', ppl: 307.39, color: 'var(--accent-teal)', note: '−4.18 vs FIFO · drift 4.36' },
      { label: 'TMM shared R=2 oldest', ppl: 311.57, color: 'var(--accent-warm)', note: 'drift 21.64 (5× higher)' },
      { label: 'TMM shared R=2 grad_td', ppl: 324.63, color: 'var(--accent-indigo)', note: 'drift 3.38' },
      { label: 'TMM split L=4 oldest', ppl: 341.11, color: 'var(--accent-amber)', note: '10.75M · +29.5 PPL' },
      { label: 'TMM split L=2 oldest', ppl: 347.79, color: 'var(--accent-amber)', note: '7.53M · +36.2 PPL' },
      { label: 'TMM shared R=2 attn_lfu', ppl: 372.09, color: 'var(--accent-crimson)', note: 'age_max 17,546 (locking)' },
      { label: 'TMM shared R=2 hyb_all5', ppl: 402.78, color: 'var(--accent-crimson)', note: 'un-decayed LFU + Q_loss' }
    ];
    var W = 680, rowH = 29, padL = 188, padR = 152, padT = 18, padB = 26;
    var H = padT + rows.length * rowH + padB;
    var plotW = W - padL - padR;
    var minP = 240, maxP = 420;
    function bx(p) { return padL + ((p - minP) / (maxP - minP)) * plotW; }

    var grid = [250, 300, 350, 400].map(function (v) {
      var x = bx(v);
      return '<line x1="' + x.toFixed(1) + '" y1="' + padT + '" x2="' + x.toFixed(1) + '" y2="' + (H - padB) + '" stroke="var(--color-border-subtle)" stroke-width="1"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="10.5" font-family="var(--font-mono)" fill="var(--color-text-muted)">' + v + '</text>';
    }).join('');

    var w16X = bx(293.61).toFixed(1);
    var refLine = '<line x1="' + w16X + '" y1="' + padT + '" x2="' + w16X + '" y2="' + (H - padB) + '" stroke="var(--color-text-muted)" stroke-dasharray="3 3" stroke-width="1" opacity="0.55"/>';

    var dots = rows.map(function (r, i) {
      var y = padT + i * rowH + 14;
      var x = bx(r.ppl);
      return (
        '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="var(--color-border-subtle)" stroke-width="1" opacity="0.45"/>' +
        '<line x1="' + padL + '" y1="' + y + '" x2="' + x.toFixed(1) + '" y2="' + y + '" stroke="' + r.color + '" stroke-width="2.2" opacity="0.55"/>' +
        '<circle cx="' + x.toFixed(1) + '" cy="' + y + '" r="5" fill="' + r.color + '" stroke="var(--color-surface)" stroke-width="1.4"><title>' + esc(r.label) + ': ' + r.ppl.toFixed(2) + ' val PPL (' + esc(r.note) + ')</title></circle>' +
        '<text x="' + (padL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11.3" font-family="var(--font-mono)" fill="var(--color-text-primary)">' + esc(r.label) + '</text>' +
        '<text x="' + (x + 8).toFixed(1) + '" y="' + (y + 4) + '" font-size="11" font-weight="700" font-family="var(--font-mono)" fill="var(--color-text-primary)">' + r.ppl.toFixed(2) + '</text>' +
        '<text x="' + (W - 2) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" font-family="var(--font-sans)" fill="var(--color-text-secondary)">' + esc(r.note) + '</text>'
      );
    }).join('');

    el.innerHTML =
      '<div class="chart-card">' +
        '<div style="font-size:11.5px;color:var(--color-text-secondary);margin-bottom:0.35rem;">Validation Perplexity on WikiText-103 (lower is better &darr;, zoomed scale 240&ndash;420 PPL, 100k steps, B=256, bf16, k=16)</div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Stage 4 WikiText-103 Validation Perplexity dot plot">' +
          grid + refLine + dots +
        '</svg>' +
      '</div>';
  }

  /* =========================================================================
     BOOTSTRAP
     ========================================================================= */
  function boot() {
    var infEl = document.getElementById('widget-inference');
    if (infEl) {
      fetch('data/inference_trace.json')
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (data) { initInferenceWidget(infEl, data); })
        .catch(function (err) {
          infEl.innerHTML = '<div class="widget-frame">Failed to load inference trace: ' + esc(err.message) + '</div>';
        });
    }

    var trEl = document.getElementById('widget-training');
    if (trEl) {
      fetch('data/training_trace.json')
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (data) { initTrainingWidget(trEl, data); })
        .catch(function (err) {
          trEl.innerHTML = '<div class="widget-frame">Failed to load training trace: ' + esc(err.message) + '</div>';
        });
    }

    var abEl = document.getElementById('chart-ablations');
    if (abEl) renderAblationChart(abEl);

    var clEl = document.getElementById('chart-cliff');
    if (clEl) renderCliffChart(clEl);

    var s4El = document.getElementById('chart-stage4');
    if (s4El) renderStage4Chart(s4El);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
