/* Write-TMM — Interactive Architecture, Inference, Training DAG & Charts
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

  function slotName(idx) {
    return 's' + (Number(idx) + 1);
  }

  function cleanLabel(lbl) {
    if (!lbl) return '∅';
    if (lbl.charAt(0) === '∅') return '∅';
    return lbl;
  }

  /* =========================================================================
     WIDGET 0: Interactive Architecture Diagram (Read -> Score -> Write)
     ========================================================================= */
  function initArchWidget(container) {
    var active = 'all'; // 'all' | 'read' | 'score' | 'write'

    var STAGES = {
      all: {
        cls: '',
        title: 'Full Pipeline Overview · Strictly O(k) Per Token',
        summary: 'Every token executes three decoupled stages over a fixed pool of k latent slots without O(k²) memory-to-memory self-attention: a single-query Cross-Attention Reader, a lightweight O(k) per-slot Deletion Policy, and an evict-aware single-query Cross-Attention Writer sharing the same L-layer backbone.',
        bullets: [
          '<strong>Memory Pool (k slots):</strong> each slot <em>i</em> combines its content <code>m_i</code>, learned identity <code>s_i</code>, age encoding <code>α(age_i)</code>, and causal slot statistics <code>u_i</code>; unwritten slots are masked out.',
          '<strong>Single-Query Cross-Attention:</strong> both Reader and Writer attend with one query vector over the <em>k</em> memories—eliminating quadratic <em>O</em>(<em>k</em>²) slot interactions.',
          '<strong>One Discrete Replacement:</strong> overwriting exactly one slot <code>e</code> per token preserves long-lived memories in place and induces a sparse parent DAG for online training.'
        ],
        eq: 'z_i = [m_i; s_i] + α(age_i) + W_u·u_i\n\n1. Read : (y_t, h_read, a_t) = Read(x_t, Z)\n2. Score: e = argmin_i keep_i(Z, x_t, h_read)\n3. Write: m_e^new = (1 − g)⊙m_e + g⊙m̃_e'
      },
      read: {
        cls: '',
        title: 'Stage 1 · Single-Query Cross-Attention Reader',
        summary: 'Projects the incoming token x_t (plus learned read-role embedding r_read) into a single query and attends over the k memory slots through L cross-attention + feed-forward layers.',
        bullets: [
          '<strong>Single Query in O(k):</strong> <code>q_read^(0) = W_rx·x_t + r_read</code> (with learned read-role embedding <code>r_read</code>) attends over <code>z_1..z_k</code> with zero slot self-attention.',
          '<strong>Next-Token Prediction:</strong> the contextual readout <code>h_read</code> produces next-token probabilities <code>y_t</code>.',
          '<strong>Usage Telemetry:</strong> average attention <code>a_t</code> across heads and layers updates each slot’s moving-average usage <code>ū_i</code> before Stage 2 scoring.'
        ],
        eq: 'q_read^(0) = W_rx·x_t + r_read\nh_read     = CrossAttn(q_read^(0), z_1..z_k)\ny_t        = Predict(h_read)\na_t        = mean_{l,h} Attn(q_read, z_1..z_k)'
      },
      score: {
        cls: 's-score',
        title: 'Stage 2 · Lightweight O(k) Deletion Policy',
        summary: 'Scores every slot independently in O(k) time to predict future attention and gradient utility (V_attn, V_grad), then blends standardized signals with usage, recency, and permanence.',
        bullets: [
          '<strong>Per-Slot Inputs:</strong> each slot combines its own state (<code>m_i, s_i, age_i, u_i, a_{t,i}</code>) with broadcast context (<code>x_t</code>, latest memory, pool average, <code>h_read</code>).',
          '<strong>Standardized Keep Score:</strong> z-normalizes learned utility predictions alongside usage, negative age, and fixed slot permanence <code>p_i ∈ [−1, 1]</code>.',
          '<strong>Structural Guards:</strong> empty slots always fill first; once full, the youngest slots receive a recency grace shield before selecting the lowest-keep slot <code>e</code>.'
        ],
        eq: '(V_a,i, V_g,i) = Policy(slot_i, global_ctx)\n\nkeep_i = w_a·ẑ(V_a,i) + w_g·ẑ(V_g,i)\n       + w_use·ẑ(ū_i) + w_age·ẑ(−age_i)\n       + w_perm·ẑ(p_i)\ne      = argmin_{eligible i} keep_i'
      },
      write: {
        cls: 's-write',
        title: 'Stage 3 · Evict-Aware Single-Query Writer',
        summary: 'Generates the replacement for slot e from incoming x_t, evicted parent m_e, learned write-role embedding r_write, and cross-attention over the k-slot pool, then applies a bounded gated update.',
        bullets: [
          '<strong>Input + Parent Carryover:</strong> the write query fuses incoming <code>x_t</code>, evicted parent <code>m_e</code>, write-role embedding <code>r_write</code>, and slot <code>e</code>’s identity, age, and stats.',
          '<strong>Eviction Awareness:</strong> slot <code>e</code> is marked in the memory bank as the slot being replaced so cross-attention heads distinguish it from the <code>k − 1</code> surviving slots.',
          '<strong>Gated Update:</strong> a learned elementwise sigmoid gate <code>g</code> smoothly blends <code>m_e</code> with the normalized proposal <code>m̃_e</code>, allowing either clean overwrites or continuous summary updates.'
        ],
        eq: 'q_w^(0) = W_wx·x_t + W_wm·m_e + W_ws·s_e\n        + r_write + α(age_e) + W_u·u_e\nh_w     = CrossAttn(q_w^(0), z_1..z_k)\nm̃_e     = Norm(W_mem(h_w + W_skip·x_t) + b)\ng       = σ(W_g·h_w + b_g)\nm_e^new = (1 − g) ⊙ m_e + g ⊙ m̃_e'
      }
    };

    function render() {
      var st = STAGES[active];
      var opR = (active === 'all' || active === 'read') ? 1 : 0.28;
      var opS = (active === 'all' || active === 'score') ? 1 : 0.28;
      var opW = (active === 'all' || active === 'write') ? 1 : 0.28;

      var tabsHtml = [
        ['all', 'Overview', 'Full O(k) Flow', ''],
        ['read', 'Stage 1', 'Read (O(k))', 's-read'],
        ['score', 'Stage 2', 'Score (O(k))', 's-score'],
        ['write', 'Stage 3', 'Write (O(k))', 's-write']
      ].map(function (t) {
        return '<button type="button" class="arch-tab ' + t[3] + (active === t[0] ? ' active' : '') +
          '" data-arch-stage="' + t[0] + '"><span class="tab-k">' + t[1] + '</span>' + t[2] + '</button>';
      }).join('');

      var svg =
        '<svg viewBox="0 0 860 278" class="arch-svg" role="img" aria-label="Write-TMM Read Score Write conceptual architecture diagram">' +
          '<defs>' +
            '<marker id="arr-indigo" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--accent-indigo)"/></marker>' +
            '<marker id="arr-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--accent-amber)"/></marker>' +
            '<marker id="arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--accent-teal)"/></marker>' +
            '<marker id="arr-crimson" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--accent-crimson)"/></marker>' +
          '</defs>' +

          /* Left Column: Input Token & Fixed k-Slot Memory Pool */
          '<g>' +
            '<rect x="14" y="18" width="176" height="62" rx="6" fill="var(--color-surface)" stroke="var(--color-border-secondary)" stroke-width="1.3"/>' +
            '<text x="102" y="39" text-anchor="middle" font-size="11.5" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Input Token x_t</text>' +
            '<text x="102" y="55" text-anchor="middle" font-size="9.6" font-family="var(--font-mono)" fill="var(--color-text-secondary)">embedding ∈ ℝ<tspan font-size="7.2" dy="-3">d</tspan></text>' +
            '<text x="102" y="70" text-anchor="middle" font-size="9" font-family="var(--font-sans)" fill="var(--accent-indigo)">feeds Read, Score &amp; Write</text>' +

            '<rect x="14" y="98" width="176" height="162" rx="6" fill="var(--color-surface)" stroke="var(--accent-teal)" stroke-width="1.5"/>' +
            '<text x="102" y="118" text-anchor="middle" font-size="11.5" font-weight="700" font-family="var(--font-sans)" fill="var(--accent-teal)">Memory Pool (k slots)</text>' +
            '<rect x="24" y="128" width="156" height="28" rx="3" fill="var(--color-surface-card)" stroke="var(--color-border-subtle)"/>' +
            '<text x="102" y="146" text-anchor="middle" font-size="9.2" font-family="var(--font-mono)" fill="var(--color-text-primary)">m₁, …, m<tspan font-size="7" dy="2">k</tspan><tspan dy="-2"> ∈ ℝ</tspan><tspan font-size="6.8" dy="-3">d_mem</tspan></text>' +
            '<rect x="24" y="163" width="156" height="36" rx="3" fill="var(--color-surface-card)" stroke="var(--color-border-subtle)"/>' +
            '<text x="102" y="178" text-anchor="middle" font-size="8.8" font-family="var(--font-sans)" fill="var(--color-text-secondary)">+ slot identity s_i &amp; age</text>' +
            '<text x="102" y="192" text-anchor="middle" font-size="8.8" font-family="var(--font-sans)" fill="var(--color-text-secondary)">+ usage &amp; keep stats u_i</text>' +
            '<rect x="24" y="207" width="156" height="40" rx="3" fill="var(--accent-crimson-bg)" stroke="var(--accent-crimson)" stroke-dasharray="3 2" stroke-width="1"/>' +
            '<text x="102" y="224" text-anchor="middle" font-size="8.8" font-weight="600" font-family="var(--font-sans)" fill="var(--accent-crimson)">During Write: slot e</text>' +
            '<text x="102" y="238" text-anchor="middle" font-size="8.6" font-family="var(--font-sans)" fill="var(--accent-crimson)">marked for eviction</text>' +
          '</g>' +

          /* Stage 1: Single-Query Reader */
          '<g data-arch-stage="read" style="cursor:pointer" opacity="' + opR + '">' +
            '<rect x="230" y="18" width="186" height="146" rx="7" fill="var(--accent-indigo-bg)" stroke="var(--accent-indigo)" stroke-width="' + (active === 'read' ? 2.4 : 1.5) + '"/>' +
            '<text x="244" y="38" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-indigo)">STAGE 1 · O(k)</text>' +
            '<text x="244" y="56" font-size="13" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Cross-Attn Reader</text>' +
            '<text x="244" y="75" font-size="9.6" font-family="var(--font-mono)" fill="var(--color-text-secondary)">single query q_read(x_t)</text>' +
            '<rect x="242" y="85" width="162" height="28" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-indigo)" stroke-width="1"/>' +
            '<text x="323" y="103" text-anchor="middle" font-size="9.8" font-weight="600" font-family="var(--font-sans)" fill="var(--accent-indigo)">Shared L-Layer Cross-Attn</text>' +
            '<text x="244" y="130" font-size="9.8" font-family="var(--font-mono)" fill="var(--color-text-primary)">→ next-token logits y_t</text>' +
            '<text x="244" y="147" font-size="9.8" font-family="var(--font-mono)" fill="var(--color-text-primary)">→ context h_read &amp; attn a_t</text>' +
            '<path d="M190,48 L228,48" fill="none" stroke="var(--accent-indigo)" stroke-width="1.6" marker-end="url(#arr-indigo)"/>' +
            '<path d="M190,145 L228,104" fill="none" stroke="var(--accent-indigo)" stroke-width="1.5" stroke-dasharray="4 2" marker-end="url(#arr-indigo)"/>' +
          '</g>' +

          /* Stage 2: O(k) Deletion Policy */
          '<g data-arch-stage="score" style="cursor:pointer" opacity="' + opS + '">' +
            '<rect x="444" y="18" width="186" height="146" rx="7" fill="var(--accent-amber-bg)" stroke="var(--accent-amber)" stroke-width="' + (active === 'score' ? 2.4 : 1.5) + '"/>' +
            '<text x="458" y="38" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-amber)">STAGE 2 · O(k)</text>' +
            '<text x="458" y="56" font-size="13" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Deletion Policy</text>' +
            '<text x="456" y="75" font-size="8.8" font-family="var(--font-sans)" fill="var(--color-text-secondary)">per-slot state + global ctx</text>' +
            '<rect x="456" y="85" width="162" height="28" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-amber)" stroke-width="1"/>' +
            '<text x="537" y="103" text-anchor="middle" font-size="9.6" font-weight="600" font-family="var(--font-mono)" fill="var(--accent-amber)">predict (V_attn, V_grad)</text>' +
            '<text x="456" y="130" font-size="8.8" font-family="var(--font-sans)" fill="var(--color-text-primary)">+ usage, recency, permanence</text>' +
            '<text x="456" y="147" font-size="9.6" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-crimson)">→ picks evicted slot e</text>' +
            '<path d="M416,120 L442,120" fill="none" stroke="var(--accent-amber)" stroke-width="1.6" marker-end="url(#arr-amber)"/>' +
          '</g>' +

          /* Stage 3: Evict-Aware Writer */
          '<g data-arch-stage="write" style="cursor:pointer" opacity="' + opW + '">' +
            '<rect x="656" y="18" width="190" height="242" rx="7" fill="var(--accent-teal-bg)" stroke="var(--accent-teal)" stroke-width="' + (active === 'write' ? 2.4 : 1.5) + '"/>' +
            '<text x="670" y="38" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-teal)">STAGE 3 · O(k)</text>' +
            '<text x="670" y="56" font-size="13" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Evict-Aware Writer</text>' +
            '<rect x="668" y="68" width="166" height="44" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-crimson)" stroke-width="1"/>' +
            '<text x="751" y="83" text-anchor="middle" font-size="9.2" font-weight="700" font-family="var(--font-sans)" fill="var(--accent-indigo)">Incoming input: x_t</text>' +
            '<text x="751" y="96" text-anchor="middle" font-size="9" font-weight="700" font-family="var(--font-sans)" fill="var(--accent-crimson)">Evicted parent: m_e</text>' +
            '<text x="751" y="108" text-anchor="middle" font-size="8.2" font-family="var(--font-mono)" fill="var(--color-text-muted)">+ slot e identity &amp; age → q_w</text>' +
            '<rect x="668" y="120" width="166" height="28" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-teal)" stroke-width="1.2"/>' +
            '<text x="751" y="138" text-anchor="middle" font-size="9.4" font-weight="600" font-family="var(--font-sans)" fill="var(--accent-teal)">Shared L-Layer Cross-Attn</text>' +
            '<rect x="668" y="156" width="166" height="40" rx="4" fill="var(--color-surface-card)" stroke="var(--color-border-subtle)"/>' +
            '<text x="751" y="172" text-anchor="middle" font-size="9" font-family="var(--font-mono)" fill="var(--color-text-primary)">candidate m̃_e (normalized)</text>' +
            '<text x="751" y="188" text-anchor="middle" font-size="9" font-family="var(--font-mono)" fill="var(--accent-teal)">gate g = σ(W_g·h_w + b_g)</text>' +
            '<rect x="668" y="204" width="166" height="44" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-teal)" stroke-width="1.4"/>' +
            '<text x="751" y="222" text-anchor="middle" font-size="9.4" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-teal)">m_e^new = (1−g)m_e + g·m̃_e</text>' +
            '<text x="751" y="238" text-anchor="middle" font-size="8.6" font-family="var(--font-sans)" fill="var(--color-text-secondary)">overwrites slot e (age → 0)</text>' +
            '<path d="M630,90 L654,90" fill="none" stroke="var(--accent-crimson)" stroke-width="1.7" marker-end="url(#arr-crimson)"/>' +
          '</g>' +

          /* Feedback Loop from Writer back to Memory Pool */
          '<g opacity="' + Math.max(opW, 0.45) + '">' +
            '<path d="M668,236 L212,236 L212,184 L192,184" fill="none" stroke="var(--accent-teal)" stroke-width="1.6" stroke-dasharray="5 3" marker-end="url(#arr-teal)"/>' +
            '<text x="435" y="253" text-anchor="middle" font-size="9.8" font-weight="600" font-family="var(--font-sans)" fill="var(--accent-teal)">Write m_e^new into slot e of memory pool (step t+1)</text>' +
          '</g>' +

          /* Shared Stack Banner */
          '<g opacity="0.9">' +
            '<rect x="230" y="182" width="400" height="40" rx="5" fill="var(--color-surface)" stroke="var(--color-border-subtle)"/>' +
            '<text x="430" y="198" text-anchor="middle" font-size="10.2" font-weight="600" font-family="var(--font-sans)" fill="var(--color-text-primary)">Shared L-Layer Single-Query Cross-Attention Backbone</text>' +
            '<text x="430" y="213" text-anchor="middle" font-size="8.8" font-family="var(--font-sans)" fill="var(--color-text-secondary)">No O(k²) slot self-attention · reused for reading, writing, and training recomputes</text>' +
          '</g>' +
        '</svg>';

      container.innerHTML =
        '<div class="widget-frame" aria-label="Interactive Write-TMM Architecture Diagram">' +
          '<div class="widget-header">' +
            '<div>' +
              '<div class="widget-kicker">Interactive Architecture Schematic &middot; Write-TMM</div>' +
              '<div class="widget-title">Read &rarr; Score &rarr; Write in Strictly <em>O</em>(<em>k</em>) Per Token</div>' +
            '</div>' +
            '<div class="widget-hint">Click any stage tab or block in the diagram</div>' +
          '</div>' +
          '<div class="arch-tabs">' + tabsHtml + '</div>' +
          '<div class="arch-svg-wrap">' + svg + '</div>' +
          '<div class="arch-detail ' + st.cls + '">' +
            '<div style="font-weight:700;margin-bottom:0.25rem;">' + st.title + '</div>' +
            '<div>' + st.summary + '</div>' +
            '<div class="arch-detail-grid">' +
              '<div class="arch-kv-list">' +
                st.bullets.map(function (b) { return '<div>&bull; ' + b + '</div>'; }).join('') +
              '</div>' +
              '<pre class="arch-eq-box">' + esc(st.eq) + '</pre>' +
            '</div>' +
          '</div>' +
        '</div>';
    }

    container.addEventListener('click', function (ev) {
      var el = ev.target.closest('[data-arch-stage]');
      if (!el) return;
      active = el.getAttribute('data-arch-stage');
      render();
    });

    render();
  }

  /* =========================================================================
     WIDGET 1: Steppable Inference Explorer (Read -> Score -> Write + FIFO vs Learned)
     ========================================================================= */
  var INF_SUBSTEPS = [
    { id: 'read', num: '1', label: 'Read (Cross-Attn)', cls: '' },
    { id: 'score', num: '2', label: 'Score (Deletion Policy)', cls: 'ph-score' },
    { id: 'write', num: '3', label: 'Write (Gated Update)', cls: 'ph-write' }
  ];

  function initInferenceWidget(container, data) {
    var totalSteps = data.fifo.length;
    var state = {
      t: 9,        // Step where FIFO hits the L > k cliff and evicts kA!
      sub: 1,      // 0=read, 1=score, 2=write
      playing: false,
      speed: 1,
      view: 'both',
      selected: { policy: 'learned', slot: 1 },
      timer: null
    };

    var presets = [
      { label: 'Ep 1 Start (t=0)', t: 0, sub: 0 },
      { label: 'FIFO Evicts kA (t=9)', t: 9, sub: 1 },
      { label: 'Write Gate Spotlight (t=9)', t: 9, sub: 2 },
      { label: 'Ep 1 Query Hit (t=15)', t: 15, sub: 0 },
      { label: 'EOS Reset (t=16)', t: 16, sub: 0 },
      { label: 'Ep 2 Query Hit (t=31)', t: 31, sub: 0 }
    ];

    function stopPlay() {
      state.playing = false;
      if (state.timer) { clearInterval(state.timer); state.timer = null; }
    }

    function advanceSub(delta) {
      var flat = state.t * 3 + state.sub + delta;
      var maxFlat = totalSteps * 3 - 1;
      flat = Math.max(0, Math.min(maxFlat, flat));
      state.t = Math.floor(flat / 3);
      state.sub = flat % 3;
      render();
    }

    function startPlay() {
      stopPlay();
      state.playing = true;
      if (state.t === totalSteps - 1 && state.sub === 2) { state.t = 0; state.sub = 0; }
      var ms = Math.round(1050 / state.speed);
      state.timer = setInterval(function () {
        if (state.t === totalSteps - 1 && state.sub === 2) {
          stopPlay();
          render();
        } else {
          advanceSub(1);
        }
      }, ms);
    }

    function narrativeFor(f, l, sub) {
      var kLbl = f.tgt_key_label;
      var vLbl = f.tgt_val_label;

      if (sub === 0) {
        if (f.is_query_step) {
          return {
            cls: 'alert-win',
            html:
              '<strong>Sub-step 1 &middot; Read (<code>t=' + f.step + '</code>, Query <code>' + esc(f.input_label) + '</code>):</strong> ' +
              'The single-query Reader attends over the <em>k</em> = 8 memory slots. ' +
              '<strong>FIFO</strong> evicted <code>' + esc(vLbl) + '</code> steps ago and guesses <code>' + esc(f.pred.pred_label) + '</code> (' + pct(f.pred.pred_prob, 1) + ', ✗). ' +
              '<strong>Learned</strong> kept <code>' + esc(vLbl) + '</code> pinned to <code>age ' + l.tgt_val_age + '</code>, concentrates readout attention directly on it, and predicts <code>' + esc(l.pred.pred_label) + '</code> (' + pct(l.pred.pred_prob, 1) + ', ✓).'
          };
        }
        if (f.is_reset) {
          return {
            cls: 'alert-amber',
            html:
              '<strong>Sub-step 1 &middot; Read (<code>t=' + f.step + '</code>, <code>EOS</code> reset):</strong> ' +
              'All <em>k</em> = 8 memory slots are empty and masked out of attention, so the Reader relies solely on the incoming token <code>EOS</code>.'
          };
        }
        return {
          cls: '',
          html:
            '<strong>Sub-step 1 &middot; Read (<code>t=' + f.step + '</code>, input <code>' + esc(f.input_label) + '</code>):</strong> ' +
            'The Reader queries the <em>k</em> = 8 slots with <code>' + esc(f.input_label) + '</code>, produces next-token predictions, and updates each slot’s moving-average usage from the attention weights before Stage 2 scoring.'
        };
      }

      if (sub === 1) {
        if (f.target_lost_now) {
          return {
            cls: 'alert-loss',
            html:
              '<strong>Sub-step 2 &middot; Score (<code>t=' + f.step + '</code>): FIFO hits the <em>&Delta;</em> &gt; <em>k</em> wall!</strong> ' +
              'FIFO blindly selects oldest slot <code>' + slotName(f.evict_slot) + '</code> (<code>' + esc(cleanLabel(f.evicted_label)) + '</code>, age <code>' + f.evicted_age + '</code>). ' +
              'Meanwhile the Learned Deletion Policy scores <code>' + esc(kLbl) + '</code> &amp; <code>' + esc(vLbl) + '</code> high, shields the 3 youngest slots (<span class="inline-shield">' + SHIELD_SVG + '</span>), and evicts low-utility slot <code>' + slotName(l.evict_slot) + '</code> (<code>' + esc(cleanLabel(l.evicted_label)) + '</code>).'
          };
        }
        var hasEmpty = l.slots_before.some(function (s) { return !s.has_hist; });
        if (hasEmpty) {
          return {
            cls: 'alert-amber',
            html:
              '<strong>Sub-step 2 &middot; Score (<code>t=' + f.step + '</code>): Empty Slots Fill First.</strong> ' +
              'Because unwritten slots still remain, both policies deterministically fill empty slot <code>' + slotName(l.evict_slot) + '</code> before evicting any live memory.'
          };
        }
        return {
          cls: '',
          html:
            '<strong>Sub-step 2 &middot; Score (<code>t=' + f.step + '</code>):</strong> ' +
            'FIFO selects oldest slot <code>' + slotName(f.evict_slot) + '</code> (<code>' + esc(cleanLabel(f.evicted_label)) + '</code>, age ' + f.evicted_age + '). ' +
            'Learned combines standardized utility predictions, usage, recency, and permanence, shields the 3 youngest slots, and selects lowest-keep slot <code>' + slotName(l.evict_slot) + '</code> (<code>' + esc(cleanLabel(l.evicted_label)) + '</code>).'
        };
      }

      // sub === 2 (Write) — respect active View toggle
      var fw = f.write;
      var lw = l.write;
      if (state.view === 'fifo') {
        return {
          cls: 'alert-win',
          html:
            '<strong>Sub-step 3 &middot; Write (<code>t=' + f.step + '</code>, FIFO): Evict-Aware Gated Replacement.</strong> ' +
            'The Writer combines incoming <strong><code>' + esc(fw.skip1_token) + '</code></strong> with FIFO’s evicted parent <strong><code>' + esc(cleanLabel(fw.skip2_label)) + '</code></strong> in <code>' + slotName(fw.target_slot) + '</code>, ' +
            'marks <code>' + slotName(fw.target_slot) + '</code> as the slot being replaced, and blends via gate <code>ḡ=' + fmt(fw.gate_mean, 2) + '</code>: ' +
            '<code>m_e^new = (1 − g) ⊙ m_e + g ⊙ m̃_e</code> (age resets to <code>0</code>).'
        };
      }
      if (state.view === 'learned') {
        return {
          cls: 'alert-win',
          html:
            '<strong>Sub-step 3 &middot; Write (<code>t=' + f.step + '</code>, Learned): Evict-Aware Gated Replacement.</strong> ' +
            'The Writer combines incoming <strong><code>' + esc(lw.skip1_token) + '</code></strong> with Learned’s evicted parent <strong><code>' + esc(cleanLabel(lw.skip2_label)) + '</code></strong> in <code>' + slotName(lw.target_slot) + '</code>, ' +
            'marks <code>' + slotName(lw.target_slot) + '</code> as the slot being replaced, and blends via gate <code>ḡ=' + fmt(lw.gate_mean, 2) + '</code>: ' +
            '<code>m_e^new = (1 − g) ⊙ m_e + g ⊙ m̃_e</code> (age resets to <code>0</code>).'
        };
      }
      var sameSlot = fw.target_slot === lw.target_slot;
      return {
        cls: 'alert-win',
        html:
          '<strong>Sub-step 3 &middot; Write (<code>t=' + f.step + '</code>): Evict-Aware Gated Replacement.</strong> ' +
          (sameSlot
            ? 'Both policies write <strong><code>' + esc(lw.skip1_token) + '</code></strong> into <code>' + slotName(lw.target_slot) + '</code> (evicted parent <code>' + esc(cleanLabel(lw.skip2_label)) + '</code>, gate <code>ḡ=' + fmt(lw.gate_mean, 2) + '</code>), updating <code>m_e^new = (1 − g) ⊙ m_e + g ⊙ m̃_e</code> (age &rarr; <code>0</code>).'
            : 'Under <strong>Learned</strong>, the Writer fuses <code>' + esc(lw.skip1_token) + '</code> with evicted parent <code>' + esc(cleanLabel(lw.skip2_label)) + '</code> in <code>' + slotName(lw.target_slot) + '</code> (gate <code>ḡ=' + fmt(lw.gate_mean, 2) + '</code>), while <strong>FIFO</strong> overwrites <code>' + slotName(fw.target_slot) + '</code> (parent <code>' + esc(cleanLabel(fw.skip2_label)) + '</code>, <code>ḡ=' + fmt(fw.gate_mean, 2) + '</code>). Both reset the written slot’s age to <code>0</code>.')
      };
    }

    function renderPolicyCard(kind, stepObj) {
      var isLearned = kind === 'learned';
      var title = isLearned ? 'Learned Policy (TD Utility)' : 'FIFO Baseline (Oldest)';
      var sub = isLearned
        ? 'O(k) Deletion Policy (V_attn, V_grad, usage, recency, permanence) + grace shield'
        : 'Content-blind oldest-slot eviction · hard horizon cap at k = 8';

      var kAlive = (state.sub === 2) ? stepObj.tgt_key_alive_after : (stepObj.tgt_key_age !== null);
      var vAlive = (state.sub === 2) ? stepObj.tgt_val_alive_after : (stepObj.tgt_val_age !== null);
      var seenKey = stepObj.ep_local_step > (stepObj.episode === 0 ? 1 : 2) || (state.sub === 2 && stepObj.ep_local_step >= (stepObj.episode === 0 ? 1 : 2));
      var seenVal = stepObj.ep_local_step > (stepObj.episode === 0 ? 2 : 3) || (state.sub === 2 && stepObj.ep_local_step >= (stepObj.episode === 0 ? 2 : 3));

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
      stepObj.slots_before.forEach(function (sl, idx) {
        var post = stepObj.slots_after[idx];
        var showPost = (state.sub === 2 && post.is_just_written);
        var dispLabel = cleanLabel(showPost ? post.label : sl.label);
        var dispRole = showPost ? post.role : sl.role;
        var dispAge = showPost ? 0 : sl.age;
        var isTarget = dispRole === 'tgt_key' || dispRole === 'tgt_val';
        var isSel = state.selected.policy === kind && state.selected.slot === sl.slot;

        var cls = 'slot-row' +
          (isTarget ? ' is-target' : '') +
          (state.sub === 1 && sl.is_evict ? ' is-evict' : '') +
          (state.sub === 2 && sl.is_evict ? ' is-written' : '') +
          (isSel ? ' selected' : '');

        var bar1Lbl, bar1Pct, bar1Cls, bar2Lbl, bar2Pct, bar2Cls;
        if (state.sub === 0) {
          bar1Lbl = 'attn';
          bar1Pct = Math.min(100, Math.round(sl.readout_attn * 100));
          bar1Cls = 'attn';
          bar2Lbl = 'use';
          bar2Pct = Math.min(100, Math.round(sl.usage_ema * 8 * 45));
          bar2Cls = 'keep';
        } else if (state.sub === 1) {
          bar1Lbl = isLearned ? 'keep' : 'age';
          bar1Pct = isLearned ? Math.round(sl.keep_bar * 100) : Math.min(100, Math.round((sl.age / 8) * 100));
          bar1Cls = isLearned ? 'keep' : 'age';
          bar2Lbl = 'attn';
          bar2Pct = Math.min(100, Math.round(sl.readout_attn * 100));
          bar2Cls = 'attn';
        } else {
          bar1Lbl = 'w-at';
          bar1Pct = Math.min(100, Math.round(stepObj.write.writer_attn[idx] * 100));
          bar1Cls = 'wattn';
          bar2Lbl = isLearned ? 'keep' : 'age';
          bar2Pct = isLearned ? Math.round(sl.keep_bar * 100) : Math.min(100, Math.round((sl.age / 8) * 100));
          bar2Cls = isLearned ? 'keep' : 'age';
        }

        var flags = '';
        if (state.sub === 1) {
          if (!sl.has_hist && sl.is_evict) flags += '<span class="flag-evict">FILL</span>';
          else if (!sl.has_hist) flags += '<span class="slot-id">empty</span>';
          else {
            if (sl.is_grace) flags += '<span class="flag-grace" title="Protected by recency grace shield">' + SHIELD_SVG + '</span>';
            if (sl.is_evict) flags += '<span class="flag-evict">EVICT</span>';
          }
        } else if (state.sub === 2 && sl.is_evict) {
          flags += '<span class="flag-badge">NEW</span>';
        } else if (state.sub === 0 && sl.readout_attn >= 0.25) {
          flags += '<span class="pill indigo" style="font-size:9.5px;padding:0 4px;">' + pct(sl.readout_attn, 0) + '</span>';
        }

        rowsHtml +=
          '<div class="' + cls + '" data-inspect-policy="' + kind + '" data-inspect-slot="' + sl.slot + '" tabindex="0" role="button" aria-label="Inspect ' + kind + ' slot ' + (sl.slot + 1) + '">' +
            '<span class="slot-id">' + slotName(sl.slot) + '</span>' +
            '<span class="slot-tok role-' + esc(dispRole) + '">' + esc(dispLabel) + '</span>' +
            '<span class="slot-age' + (dispAge > 8 ? ' old' : '') + '">' + (showPost ? 'age→0' : ('age ' + dispAge)) + '</span>' +
            '<div class="slot-bars">' +
              '<div class="mini-bar-row">' +
                '<span class="mini-bar-lbl">' + bar1Lbl + '</span>' +
                '<div class="mini-bar-track"><div class="mini-bar-fill ' + bar1Cls + '" style="width:' + bar1Pct + '%"></div></div>' +
              '</div>' +
              '<div class="mini-bar-row">' +
                '<span class="mini-bar-lbl">' + bar2Lbl + '</span>' +
                '<div class="mini-bar-track"><div class="mini-bar-fill ' + bar2Cls + '" style="width:' + bar2Pct + '%"></div></div>' +
              '</div>' +
            '</div>' +
            '<div class="slot-flags">' + flags + '</div>' +
          '</div>';
      });

      var writerDrawer = '';
      if (state.sub === 2) {
        var w = stepObj.write;
        var gNewPct = Math.round(w.gate_mean * 100);
        var gOldPct = 100 - gNewPct;
        writerDrawer =
          '<div class="writer-drawer">' +
            '<div class="writer-drawer-head">' +
              '<span>Writer &rarr; Slot <code>' + slotName(w.target_slot) + '</code></span>' +
              '<span style="font-family:var(--font-mono);font-size:10.5px;">‖m̃‖=' + fmt(w.m_tilde_norm, 2) + ' &rarr; ‖m<sup>new</sup>‖=' + fmt(w.m_new_norm, 2) + '</span>' +
            '</div>' +
            '<div class="skip-chips">' +
              '<span class="skip-chip s1">Input: x_t=' + esc(w.skip1_token) + '</span>' +
              '<span class="skip-chip s2">Evicted parent: m_e=' + esc(cleanLabel(w.skip2_label)) + ' (age ' + w.skip2_age + ')</span>' +
              '<span class="skip-chip ef">marked for eviction: ' + slotName(w.evict_flag_slot) + '</span>' +
            '</div>' +
            '<div class="gate-bar-row">' +
              '<span>(1−ḡ)=' + fmt(1 - w.gate_mean, 2) + '</span>' +
              '<div class="gate-bar" title="Sigmoid gate blend: (1−g)·m_e + g·m̃_e">' +
                '<div class="gate-old" style="width:' + gOldPct + '%"></div>' +
                '<div class="gate-new" style="width:' + gNewPct + '%"></div>' +
              '</div>' +
              '<span>ḡ=' + fmt(w.gate_mean, 2) + '</span>' +
            '</div>' +
          '</div>';
      }

      var verdictCls = '';
      var verdictLeft, verdictRight;
      if (stepObj.is_query_step) {
        verdictCls = stepObj.pred.correct ? ' hit' : ' miss';
        verdictLeft = 'QUERY target <code>' + esc(stepObj.pred.target_label) + '</code>';
        verdictRight = (stepObj.pred.correct ? '✓ ' : '✗ ') +
          '<code>' + esc(stepObj.pred.pred_label) + '</code> (' + pct(stepObj.pred.pred_prob, 1) + ')';
      } else if (state.sub === 0) {
        verdictLeft = 'Readout top-1: <code>' + esc(stepObj.pred.pred_label) + '</code> (' + pct(stepObj.pred.pred_prob, 1) + ')';
        var maxAttn = 0;
        stepObj.slots_before.forEach(function (sl) { if (sl.readout_attn > maxAttn) maxAttn = sl.readout_attn; });
        verdictRight = 'peak slot attn: <code>' + pct(maxAttn, 1) + '</code>';
      } else {
        verdictLeft = 'Slot <code>' + slotName(stepObj.evict_slot) + '</code>: <code>' + esc(cleanLabel(stepObj.evicted_label)) + '</code> &rarr; <code>' + esc(stepObj.input_label) + '</code>';
        verdictRight = 'age<sub>evict</sub>=' + stepObj.evicted_age;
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
          writerDrawer +
          '<div class="query-verdict' + verdictCls + '">' +
            '<span>' + verdictLeft + '</span>' +
            '<span>' + verdictRight + '</span>' +
          '</div>' +
        '</div>'
      );
    }

    function renderSparkline() {
      var W = 420, H = 104, padL = 30, padR = 12, padT = 12, padB = 22;
      var plotW = W - padL - padR, plotH = H - padT - padB, maxY = 16;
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
        '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Max slot age across both episodes comparing FIFO and Learned eviction">' +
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
      var post = stepObj.slots_after[state.selected.slot] || sl;
      var showPost = (state.sub === 2 && post.is_just_written);
      var dispLbl = cleanLabel(showPost ? post.label : sl.label);
      var dispAge = showPost ? '0 (just written)' : (sl.age + ' steps');
      var status = showPost
        ? 'Newly written (gate ḡ=' + fmt(stepObj.write.gate_mean, 2) + ')'
        : (!sl.has_hist
          ? 'Empty (fills first)'
          : (state.sub === 0
            ? 'Active (Read)'
            : (sl.is_evict ? 'Selected for eviction' : (sl.is_grace ? 'Recency shield' : 'Retained'))));
      var born = showPost ? 't=' + stepObj.step : (sl.born_step >= 0 ? 't=' + sl.born_step : 'empty');
      return (
        '<div class="box-title">' +
          '<span>Slot Inspector &middot; ' + (pol === 'fifo' ? 'FIFO' : 'Learned') + ' <code>' + slotName(sl.slot) + '</code></span>' +
          '<span style="font-weight:400;text-transform:none;letter-spacing:0;">click any slot</span>' +
        '</div>' +
        '<div class="inspector-grid">' +
          '<div><span class="insp-k">Origin Token</span><span class="insp-v">' + esc(dispLbl) + ' (' + born + ')</span></div>' +
          '<div><span class="insp-k">Age</span><span class="insp-v">' + dispAge + '</span></div>' +
          '<div><span class="insp-k">Status</span><span class="insp-v">' + status + '</span></div>' +
          '<div><span class="insp-k">Attn / Usage</span><span class="insp-v">' + pct(sl.readout_attn, 1) + ' / ' + fmt(sl.usage_ema, 3) + '</span></div>' +
          '<div><span class="insp-k">Utility (V<sub>a</sub>, V<sub>g</sub>)</span><span class="insp-v">' + fmt(sl.v_attn, 2) + ', ' + fmt(sl.v_grad, 2) + '</span></div>' +
          '<div><span class="insp-k">Keep / Perm</span><span class="insp-v">' + fmt(sl.keep_z, 2) + ' / ' + fmt(sl.perm, 2) + '</span></div>' +
        '</div>'
      );
    }

    function render() {
      var f = data.fifo[state.t];
      var l = data.learned[state.t];
      var epIdx = f.episode;
      var epStart = epIdx * 16;
      var epTokens = data.tokens.slice(epStart, epStart + 16);
      var narr = narrativeFor(f, l, state.sub);
      var atStart = state.t === 0 && state.sub === 0;
      var atEnd = state.t === totalSteps - 1 && state.sub === 2;

      var tapeHtml = epTokens.map(function (tk) {
        var cls = 'tok-pill role-' + esc(tk.role) +
          (tk.step === state.t ? ' current' : (tk.step < state.t ? ' past' : ''));
        return '<button type="button" class="' + cls + '" data-jump-step="' + tk.step + '">' +
          '<span class="tok-idx">' + tk.step + '</span><span>' + esc(tk.label) + '</span></button>';
      }).join('');

      var presetsHtml = presets.map(function (p) {
        var isHere = state.t === p.t && state.sub === p.sub;
        return '<button type="button" class="w-btn preset' + (isHere ? ' is-here' : '') +
          '" data-preset-t="' + p.t + '" data-preset-sub="' + p.sub + '">' + esc(p.label) + '</button>';
      }).join('');

      var subBar = INF_SUBSTEPS.map(function (sb, i) {
        return '<button type="button" class="phase-pill ' + sb.cls + (i === state.sub ? ' active' : '') +
          '" data-set-sub="' + i + '"><span class="ph-num">STAGE ' + sb.num + '</span>' + esc(sb.label) + '</button>';
      }).join('');

      var gridHtml = '';
      if (state.view === 'both' || state.view === 'fifo') gridHtml += renderPolicyCard('fifo', f);
      if (state.view === 'both' || state.view === 'learned') gridHtml += renderPolicyCard('learned', l);

      container.innerHTML =
        '<div class="widget-frame" tabindex="0" aria-label="Interactive Write-TMM Inference Explorer">' +
          '<div class="widget-header">' +
            '<div>' +
              '<div class="widget-kicker">Interactive Explorer 1 &middot; Recorded Inference Trace</div>' +
              '<div class="widget-title">Read &rarr; Score &rarr; Write: FIFO vs. Learned Eviction (<em>k</em> = 8)</div>' +
            '</div>' +
            '<div class="widget-hint">Step sub-stages or tokens (← / → keys)</div>' +
          '</div>' +
          '<div class="controls-bar">' +
            '<div class="ctrl-group">' +
              '<button type="button" class="w-btn" data-act="prev-sub"' + (atStart ? ' disabled' : '') + '>← Sub-step</button>' +
              '<button type="button" class="w-btn primary" data-act="play">' + (state.playing ? 'Pause' : 'Play') + '</button>' +
              '<button type="button" class="w-btn" data-act="next-sub"' + (atEnd ? ' disabled' : '') + '>Sub-step →</button>' +
              '<button type="button" class="w-btn" data-act="prev-tok"' + (state.t === 0 ? ' disabled' : '') + '>-1 Tok</button>' +
              '<button type="button" class="w-btn" data-act="next-tok"' + (state.t === totalSteps - 1 ? ' disabled' : '') + '>+1 Tok</button>' +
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
          '<div class="presets-row"><span class="ctrl-label">Jump:</span>' + presetsHtml + '</div>' +
          '<div class="token-tape-wrap">' +
            '<div class="token-tape-meta">' +
              '<span><strong>Episode ' + (epIdx + 1) + '</strong> of 2 &middot; Pair <code>' + esc(data.episodes[epIdx].tgt_key) + ' → ' + esc(data.episodes[epIdx].tgt_val) + '</code> (Lag <em>&Delta;</em>=' + data.episodes[epIdx].L_lag + ' &gt; <em>k</em>=8)</span>' +
              '<span>Step <strong>t=' + state.t + '</strong> / ' + (totalSteps - 1) + ' &middot; Sub-step <strong>' + (state.sub + 1) + '/3</strong></span>' +
            '</div>' +
            '<div class="token-tape">' + tapeHtml + '</div>' +
          '</div>' +
          '<div class="substep-stepper">' + subBar + '</div>' +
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
        if (act === 'prev-sub') { stopPlay(); advanceSub(-1); }
        else if (act === 'next-sub') { stopPlay(); advanceSub(1); }
        else if (act === 'prev-tok') { stopPlay(); state.t = Math.max(0, state.t - 1); render(); }
        else if (act === 'next-tok') { stopPlay(); state.t = Math.min(totalSteps - 1, state.t + 1); render(); }
        else if (act === 'reset') { stopPlay(); state.t = 0; state.sub = 0; render(); }
        else if (act === 'play') { state.playing ? stopPlay() : startPlay(); render(); }
      } else if (btn.hasAttribute('data-set-sub')) {
        stopPlay();
        state.sub = parseInt(btn.getAttribute('data-set-sub'), 10);
        render();
      } else if (btn.hasAttribute('data-jump-step')) {
        stopPlay();
        state.t = parseInt(btn.getAttribute('data-jump-step'), 10);
        render();
      } else if (btn.hasAttribute('data-preset-t')) {
        stopPlay();
        state.t = parseInt(btn.getAttribute('data-preset-t'), 10);
        state.sub = parseInt(btn.getAttribute('data-preset-sub'), 10);
        render();
      } else if (btn.hasAttribute('data-speed')) {
        state.speed = parseFloat(btn.getAttribute('data-speed'));
        if (state.playing) startPlay();
        render();
      } else if (btn.hasAttribute('data-view')) {
        state.view = btn.getAttribute('data-view');
        if (state.view === 'fifo' || state.view === 'learned') state.selected.policy = state.view;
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
      if (ev.key === 'ArrowRight') { ev.preventDefault(); stopPlay(); advanceSub(1); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); stopPlay(); advanceSub(-1); }
      else if (ev.key === ' ' && ev.target.classList.contains('widget-frame')) {
        ev.preventDefault();
        state.playing ? stopPlay() : startPlay();
        render();
      }
    });

    render();
  }

  /* =========================================================================
     WIDGET 2: Steppable Training Path & DAG Recompute Explorer
     ========================================================================= */
  var TR_PHASES = [
    { id: 'read_bwd', num: 'PHASE 1', short: 'Read & Accumulate ∇', cls: '' },
    { id: 'stage0_td', num: 'PHASE 2', short: 'Policy TD Update', cls: '' },
    { id: 'recompute', num: 'PHASE 3', short: 'Recompute: 1 Core + R Stale', cls: 'ph-recomp' },
    { id: 'evict_insert', num: 'PHASE 4', short: 'Evict & Insert Newborn', cls: 'ph-insert' }
  ];

  function initTrainingWidget(container, data) {
    var totalSteps = data.steps.length;
    var k = data.meta.k;
    var R = data.meta.R;

    var state = {
      step: 7,      // Rich step: multi-hop parent pulses from both Core Eviction and R Stale Recomputes!
      phaseIdx: 2,  // Open directly on Phase 3 (Recompute: 1 Core + R Stale)
      playing: false,
      timer: null,
      hoveredNode: null,
      pinnedNode: null
    };

    var keyMoments = [
      { label: '1. Initial Fill (t=2)', step: 2, phaseIdx: 2 },
      { label: '2. First Ancestor Retired (t=6)', step: 6, phaseIdx: 3 },
      { label: '3. Core + R Stale Pulses (t=7)', step: 7, phaseIdx: 2 },
      { label: '4. Delayed Policy TD (t=10)', step: 10, phaseIdx: 1 },
      { label: '5. Steady-State DAG (t=14)', step: 14, phaseIdx: 3 }
    ];

    function stopPlay() {
      state.playing = false;
      if (state.timer) { clearInterval(state.timer); state.timer = null; }
    }

    function advancePhase(delta) {
      var idx = state.step * TR_PHASES.length + state.phaseIdx + delta;
      var maxIdx = totalSteps * TR_PHASES.length - 1;
      idx = Math.max(0, Math.min(maxIdx, idx));
      state.step = Math.floor(idx / TR_PHASES.length);
      state.phaseIdx = idx % TR_PHASES.length;
      state.pinnedNode = null;
      state.hoveredNode = null;
      render();
    }

    function startPlay() {
      stopPlay();
      state.playing = true;
      if (state.step === totalSteps - 1 && state.phaseIdx === TR_PHASES.length - 1) {
        state.step = 0; state.phaseIdx = 0;
      }
      state.timer = setInterval(function () {
        if (state.step === totalSteps - 1 && state.phaseIdx === TR_PHASES.length - 1) {
          stopPlay(); render();
        } else {
          advancePhase(1);
        }
      }, 1450);
    }

    function phaseNarrative(s, phId) {
      if (phId === 'read_bwd') {
        return {
          cls: '',
          html:
            '<strong>Phase 1 &middot; Read &amp; Accumulate Slot Gradients (<code>t=' + s.step + '</code>, <code>' + esc(s.input_label) + ' → ' + esc(s.target_label) + '</code>):</strong> ' +
            'The Reader evaluates the <em>k</em> = ' + k + ' active memories at constant <em>O</em>(1) depth (<code>L_pred=' + fmt(s.loss_pred, 3) + '</code>) and adds <code>∂L_pred/∂m_i</code> into each slot’s running gradient accumulator <code>g_i</code>—without running the Writer backward yet. ' +
            'The Deletion Policy marks <code>' + slotName(s.evict_slot) + '</code> (<code>#' + s.old_node_id + ' ' + esc(cleanLabel(s.old_label)) + '</code>) for eviction.'
        };
      }
      if (phId === 'stage0_td') {
        if (!s.stage0_td.prev_valid) {
          return {
            cls: 'alert-amber',
            html:
              '<strong>Phase 2 &middot; 1-Step Delayed Policy TD (<code>t=0</code>):</strong> ' +
              'No previous step <code>t − 1</code> exists yet on the very first token, so the policy TD update begins at <code>t = 1</code>.'
          };
        }
        return {
          cls: '',
          html:
            '<strong>Phase 2 &middot; 1-Step Delayed Policy TD (supervising <code>t=' + (s.step - 1) + '</code>, <code>' + esc(s.stage0_td.prev_input_label) + '</code>):</strong> ' +
            'Supervises step <code>t − 1</code>’s utility predictions <code>(V_attn, V_grad)</code> against step <code>t</code>’s observed attention and normalized gradient sensitivity (<code>L_pol = ' + fmt(s.stage0_td.policy_loss, 4) + '</code>), keeping policy training strictly online.'
        };
      }
      if (phId === 'recompute') {
        var rc = s.recompute;
        var evPulses = rc.parent_pulses.filter(function (p) { return p.from_is_evict; }).length;
        var stPulses = rc.parent_pulses.length - evPulses;
        return {
          cls: 'alert-amber',
          html:
            '<strong>Phase 3 &middot; Recompute (<code>1</code> Core Eviction + <code>R=' + R + '</code> Stale Recomputes).</strong> ' +
            '<strong>Core (<em>R</em> = 0):</strong> re-runs the Writer on evicted slot <code>' + slotName(s.evict_slot) + '</code> and pushes its accumulated <code>g_e</code> backward (<code>' + evPulses + '</code> live parent pulses) <em>before</em> overwriting it. ' +
            '<strong>Stale Extension (<em>R</em> = ' + R + '):</strong> re-runs the Writer on the stalest live slots (<code>' + s.stale_slots.map(slotName).join(', ') + '</code>), flushing gradients early (<code>' + stPulses + '</code> live parent pulses) and refreshing their vectors in place (<code>staleness → 0</code>, mean drift <code>' + fmt(rc.drift_l2, 4) + '</code>).'
        };
      }
      var eg = s.evict_gc;
      var retTxt = eg.gc_deleted.length === 0
        ? 'All earlier ancestors remain referenced by at least one live memory.'
        : '<strong>' + eg.gc_deleted.length + ' unreachable ancestor' + (eg.gc_deleted.length > 1 ? 's' : '') + ' retired</strong> (<code>' +
          eg.gc_deleted.map(function (g) { return '#' + g.node_id + ' ' + cleanLabel(g.label); }).join(', ') + '</code> — no longer needed by any active slot).';
      return {
        cls: 'alert-win',
        html:
          '<strong>Phase 4 &middot; Evict &amp; Insert Newborn <code>#' + eg.new_node_id + '</code> (<code>' + esc(eg.new_label) + '</code>):</strong> ' +
          'Installs newborn <code>#' + eg.new_node_id + '</code> into <code>' + slotName(eg.evict_slot) + '</code> (recording its <em>k</em> = ' + k + ' birth-time parents), retires old memory <code>#' + eg.old_node_id + '</code> from the active pool, and applies the parameter update. ' + retTxt
      };
    }

    function renderActivePanel(s, phId) {
      var slots, grads, deltas = null;
      if (phId === 'read_bwd') {
        slots = s.slots_before;
        grads = s.grad_accum_after_read;
        deltas = s.reader_grad_norms;
      } else if (phId === 'stage0_td') {
        slots = s.slots_before;
        grads = s.stage0_td.grad_accum_after_s0;
        deltas = s.stage0_td.scattered_norms;
      } else if (phId === 'recompute') {
        slots = s.recompute.slots_after_recomp;
        grads = s.recompute.grad_accum_after_recomp;
        deltas = s.recompute.grad_received;
      } else {
        slots = s.evict_gc.slots_after;
        grads = slots.map(function (sl) { return sl.grad_accum_norm; });
      }

      var maxG = 0.05;
      s.grad_accum_after_read.forEach(function (g) { if (g > maxG) maxG = g; });
      s.recompute.grad_accum_after_recomp.forEach(function (g) { if (g > maxG) maxG = g; });

      var rows = slots.map(function (sl, idx) {
        var g = grads[idx];
        var d = deltas ? deltas[idx] : 0;
        var gPct = Math.min(100, Math.round((g / maxG) * 100));
        var isEv = (sl.slot === s.evict_slot) && (phId !== 'evict_insert');
        var isInst = (sl.slot === s.evict_slot) && (phId === 'evict_insert');
        var isSt = (s.stale_slots.indexOf(sl.slot) >= 0) && (phId === 'recompute');
        var isBoost = (phId === 'recompute' && d > 1e-4) || (phId === 'stage0_td' && d > 1e-4);

        var rowCls = 't-slot-row' +
          (isEv ? ' is-evict' : (isInst ? ' is-installed' : (isSt ? ' is-stale' : ''))) +
          (isBoost ? ' is-boosted' : '');

        var staleCls = 'stale-tag' + ((isSt && sl.has_hist) || isInst ? ' fresh' : (sl.staleness >= 2 ? ' hot' : ''));
        var staleTxt = (isSt && sl.has_hist) ? '→0' : (isInst ? 'new' : ('st:' + sl.staleness));
        var gradTxt = fmt(g, 3) + (isBoost ? ' ↑' : '');

        return (
          '<div class="' + rowCls + '">' +
            '<span class="slot-id">' + slotName(sl.slot) + '</span>' +
            '<span class="node-num">#' + sl.node_id + '</span>' +
            '<span class="slot-tok role-' + esc(sl.role) + '">' + esc(cleanLabel(sl.label)) + '</span>' +
            '<span class="' + staleCls + '" title="Staleness (steps since Writer write or refresh)">' + staleTxt + '</span>' +
            '<div class="mini-bar-track" title="Accumulated gradient norm ‖g_' + (sl.slot + 1) + '‖ = ' + fmt(g, 4) + '">' +
              '<div class="mini-bar-fill ' + (isBoost ? 'grad-boost' : 'grad') + '" style="width:' + gPct + '%"></div>' +
            '</div>' +
            '<span class="grad-val' + (isBoost || (phId === 'read_bwd' && d > 1e-4) ? ' delta' : '') + '">' + gradTxt + '</span>' +
          '</div>'
        );
      }).join('');

      return (
        '<div class="t-panel spotlight">' +
          '<div class="box-title">' +
            '<span>Active Memory Slots (<em>k</em> = ' + k + ')</span>' +
            '<span style="font-weight:400;text-transform:none;letter-spacing:0;">staleness &amp; ‖g<sub>i</sub>‖</span>' +
          '</div>' +
          rows +
        '</div>'
      );
    }

    function renderEnginePanel(s, phId) {
      var panelCls = 't-panel spotlight' +
        (phId === 'recompute' ? ' warm' : (phId === 'evict_insert' ? ' teal' : ''));
      var title, body = '';

      if (phId === 'read_bwd') {
        title = 'Phase 1 · Prediction Loss & Gradient Accumulation';
        body =
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Input <code>' + esc(s.input_label) + '</code> &rarr; Target <code>' + esc(s.target_label) + '</code></span>' +
            '<span class="pill indigo">L_pred=' + fmt(s.loss_pred, 3) + '</span></div>' +
            '<div style="font-size:11.5px;color:var(--color-text-secondary);margin-bottom:0.3rem;">Per-slot attention, normalized gradient sensitivity, and added <code>+∇</code> into <code>g_i</code>:</div>' +
            '<div class="pulse-list">' +
              s.slots_before.map(function (sl, i) {
                var isEv = i === s.evict_slot;
                return '<div class="pulse-item' + (isEv ? ' hits-evict' : '') + '">' +
                  '<span>' + slotName(i) + ' (<code>#' + sl.node_id + ' ' + esc(cleanLabel(sl.label)) + '</code>)' + (isEv ? ' · EVICT e' : '') + '</span>' +
                  '<span>attn ' + pct(s.readout_attn[i], 0) + ' &middot; sens ' + pct(s.grad_td[i], 0) + ' &middot; +∇ ' + fmt(s.reader_grad_norms[i], 3) + '</span>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>';
      } else if (phId === 'stage0_td') {
        title = 'Phase 2 · 1-Step Delayed Policy TD';
        var td = s.stage0_td;
        if (!td.prev_valid) {
          body = '<div class="engine-card"><div style="font-size:12px;color:var(--color-text-secondary);">Step <code>t=0</code> has no prior step <code>t − 1</code>. Starting at <code>t = 1</code>, surviving slots from <code>t − 1</code> receive 1-step TD utility targets.</div></div>';
        } else {
          body =
            '<div class="engine-card">' +
              '<div class="engine-row-head"><span>Supervising <code>t=' + (s.step - 1) + '</code> (<code>' + esc(td.prev_input_label) + '</code>)</span>' +
              '<span class="pill indigo">L_pol=' + fmt(td.policy_loss, 4) + '</span></div>' +
              '<div class="pulse-list">' +
                td.slots.map(function (sl) {
                  var statusTxt = sl.survived ? ('→ ' + slotName(sl.current_slot)) : 'evicted';
                  return '<div class="pulse-item' + (!sl.survived ? '" style="opacity:0.55;' : '') + '">' +
                    '<span>#' + sl.node_id + ' <code>' + esc(cleanLabel(sl.label)) + '</code></span>' +
                    '<span>V<sub>a</sub>:' + fmt(sl.prev_v_attn, 2) + '→' + fmt(sl.target_v_attn, 2) + ' &middot; V<sub>g</sub>:' + fmt(sl.prev_v_grad, 2) + '→' + fmt(sl.target_v_grad, 2) + ' &middot; ' + statusTxt + '</span>' +
                  '</div>';
                }).join('') +
              '</div>' +
            '</div>';
        }
      } else if (phId === 'recompute') {
        title = 'Phase 3 · 1 Core Eviction + R=' + R + ' Stale Recomputes';
        var rc = s.recompute;
        var coreCards = rc.cards.filter(function (c) { return c.kind === 'evict'; });
        var staleCards = rc.cards.filter(function (c) { return c.kind !== 'evict'; });

        function renderRecompCard(c) {
          var isEv = c.kind === 'evict';
          var cardCls = 'engine-card ' + (isEv ? 'highlight-save' : 'highlight-recomp');
          var badge = isEv
            ? '<span class="pill lost">Eviction Backprop (Core)</span>'
            : '<span class="pill ok">Stale Recompute (R) · st:' + c.staleness_before + '→0</span>';
          var parentsHtml = c.has_hist
            ? '<div class="parent-chips">' +
                c.parents.map(function (p) {
                  var pcls = p.is_active_now ? (p.active_slot_now === s.evict_slot ? 'evict-p' : 'active-p') : 'evicted-p';
                  var where = p.is_active_now ? slotName(p.active_slot_now) : 'evicted';
                  var gStr = (p.is_active_now && p.grad_norm > 0) ? (' +∇' + (p.grad_norm < 0.001 ? fmt(p.grad_norm, 4) : fmt(p.grad_norm, 3))) : '';
                  return '<span class="p-chip ' + pcls + '" title="Birth parent #' + p.node_id + ' (' + esc(cleanLabel(p.label)) + ') — ' + (p.is_active_now ? 'still live in ' + slotName(p.active_slot_now) : 'already evicted') + '">#' +
                    p.node_id + ' ' + esc(cleanLabel(p.label)) + ' (' + where + ')' + gStr + '</span>';
                }).join('') +
              '</div>'
            : '<div style="font-size:11.5px;color:var(--color-text-secondary);">Unwritten initial slot — no Writer history to backpropagate.</div>';

          return (
            '<div class="' + cardCls + '">' +
              '<div class="engine-row-head">' +
                '<span><code>' + slotName(c.slot) + '</code> (<code>#' + c.node_id + ' ' + esc(cleanLabel(c.label)) + '</code>) &middot; birth input: <code>' + esc(c.saved_input_label) + '</code></span>' +
                badge +
              '</div>' +
              (c.has_hist
                ? '<div style="font-size:11px;color:var(--color-text-secondary);">Flushed <code>‖g‖=' + fmt(c.pushed_grad_norm, 4) + '</code> &middot; drift <code>' + fmt(c.drift_l2, 4) + '</code> &middot; birth parents:</div>'
                : '') +
              parentsHtml +
            '</div>'
          );
        }

        body =
          '<div class="recomp-group-lbl core"><span>Core Mechanism (R = 0) &middot; 1 Evicted Slot</span><span>before overwrite</span></div>' +
          coreCards.map(renderRecompCard).join('') +
          '<div class="recomp-group-lbl stale"><span>Stale Extension (R = ' + R + ') &middot; Early Flush &amp; Refresh</span><span>staleness &rarr; 0</span></div>' +
          staleCards.map(renderRecompCard).join('');
      } else {
        title = 'Phase 4 · Evict & Insert Newborn Memory';
        var eg = s.evict_gc;
        body =
          '<div class="engine-card highlight-insert">' +
            '<div class="engine-row-head">' +
              '<span>Installed <code>#' + eg.new_node_id + '</code> (<code>' + esc(eg.new_label) + '</code>) &rarr; <code>' + slotName(eg.evict_slot) + '</code></span>' +
              '<span class="pill ok">DAG nodes: ' + eg.pool_count_after + '</span>' +
            '</div>' +
            '<div style="font-size:11.5px;color:var(--color-text-secondary);">Replaced <code>#' + eg.old_node_id + ' ' + esc(cleanLabel(eg.old_label)) + '</code>. Newborn records its <em>k</em> = ' + k + ' birth-time parents:</div>' +
            '<div class="parent-chips">' +
              eg.new_parents.map(function (p) {
                return '<span class="p-chip active-p">#' + p.node_id + ' ' + esc(cleanLabel(p.label)) + '</span>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Retired Ancestors &amp; Optimizer Update</span><span class="pill">‖∇‖=' + fmt(eg.grad_norm_total, 2) + '</span></div>' +
            (eg.gc_deleted.length > 0
              ? '<div class="parent-chips">' +
                  eg.gc_deleted.map(function (g) {
                    return '<span class="p-chip evict-p">Retired #' + g.node_id + ' ' + esc(cleanLabel(g.label)) + '</span>';
                  }).join('') +
                '</div>'
              : '<div style="font-size:11.5px;color:var(--color-text-secondary);">No ancestor retired this step (every earlier node is still a parent of a live memory).</div>') +
          '</div>';
      }

      return (
        '<div class="' + panelCls + '">' +
          '<div class="box-title">' +
            '<span>' + title + '</span>' +
            '<span style="font-weight:400;text-transform:none;letter-spacing:0;">t=' + s.step + '</span>' +
          '</div>' +
          body +
        '</div>'
      );
    }

    function renderDagPanel(s, phId) {
      var nodes = (phId === 'evict_insert') ? s.pool_after : s.pool_before;
      var retiredNodes = (phId === 'evict_insert') ? s.evict_gc.gc_deleted : [];
      var spotlight = (phId === 'recompute' || phId === 'evict_insert');

      var allNodes = nodes.map(function (n) { return Object.assign({ is_retired: false }, n); });
      retiredNodes.forEach(function (g) {
        allNodes.push({
          node_id: g.node_id, label: g.label, role: 'dist', born_step: g.born_step,
          parents: [], is_active: false, active_slot: -1, is_retired: true
        });
      });
      allNodes.sort(function (a, b) { return a.node_id - b.node_id; });

      var topNodes = allNodes.filter(function (n) { return n.is_active; });
      var botNodes = allNodes.filter(function (n) { return !n.is_active; });

      var W = 860, H = botNodes.length > 0 ? 242 : 148;
      var pos = {};
      function layoutRow(arr, y) {
        var n = arr.length;
        if (n === 0) return;
        var span = Math.min(W - 96, Math.max(280, (n - 1) * 92));
        var startX = (W - span) / 2;
        arr.forEach(function (nd, i) {
          var x = n === 1 ? W / 2 : startX + (i / (n - 1)) * span;
          pos[nd.node_id] = { x: x, y: y, node: nd };
        });
      }
      layoutRow(topNodes, 86);
      layoutRow(botNodes, 190);

      var focusId = state.hoveredNode !== null ? state.hoveredNode : state.pinnedNode;
      var focusNode = (focusId !== null && pos[focusId]) ? pos[focusId].node : null;
      var focusParents = focusNode ? focusNode.parents : [];

      var recompNids = {};
      if (phId === 'recompute') {
        s.recompute.cards.forEach(function (c) {
          if (c.has_hist) recompNids[c.node_id] = c.kind;
        });
      }

      var edgesSvg = '';
      allNodes.forEach(function (nd) {
        if (!nd.parents || nd.parents.length === 0) return;
        var pFrom = pos[nd.node_id];
        if (!pFrom) return;
        nd.parents.forEach(function (pid) {
          var pTo = pos[pid];
          if (!pTo) return;
          var isFocusEdge = (focusId === nd.node_id) || (focusId === pid);
          var isRecompEdge = (phId === 'recompute' && recompNids[nd.node_id]);
          var isNewEdge = (phId === 'evict_insert' && nd.node_id === s.new_node_id);
          var op = focusId !== null
            ? (isFocusEdge ? 0.88 : 0.06)
            : (isNewEdge ? 0.72 : (isRecompEdge ? 0.28 : 0.12));
          var stroke = isFocusEdge
            ? (focusId === nd.node_id ? 'var(--accent-indigo)' : 'var(--accent-teal)')
            : (isNewEdge ? 'var(--accent-teal)' : (isRecompEdge ? 'var(--accent-amber)' : 'var(--color-text-secondary)'));
          var sw = (isFocusEdge || isNewEdge) ? 1.8 : 1;
          var sameRow = Math.abs(pFrom.y - pTo.y) < 5;
          var y1 = sameRow ? (pFrom.y + 24) : (pFrom.y < pTo.y ? pFrom.y + 24 : pFrom.y - 24);
          var y2 = sameRow ? (pTo.y + 24) : (pFrom.y < pTo.y ? pTo.y - 24 : pTo.y + 24);
          var mx = (pFrom.x + pTo.x) / 2;
          var my = sameRow ? (y1 + 22) : ((y1 + y2) / 2);
          edgesSvg += '<path d="M' + pFrom.x.toFixed(1) + ',' + y1.toFixed(1) +
            ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + pTo.x.toFixed(1) + ',' + y2.toFixed(1) +
            '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '" opacity="' + op + '"/>';
        });
      });

      // Overlay backward multi-hop gradient pulses arching ABOVE top row during Phase 3 Recompute!
      if (phId === 'recompute') {
        s.recompute.parent_pulses.forEach(function (e, idx) {
          var a = pos[e.from_nid], b = pos[e.to_nid];
          if (!a || !b) return;
          var y1 = a.y - 24, y2 = b.y - 24;
          var mx = (a.x + b.x) / 2;
          var span = Math.abs(a.x - b.x);
          var lift = Math.min(50, 22 + span * 0.08 + (idx % 3) * 5);
          var my = Math.min(y1, y2) - lift;
          var col = e.from_is_evict ? 'var(--accent-crimson)' : 'var(--accent-indigo)';
          var srcTag = e.from_is_evict ? 'Core Eviction' : 'R Stale Recompute';
          edgesSvg += '<path d="M' + a.x.toFixed(1) + ',' + y1.toFixed(1) +
            ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + b.x.toFixed(1) + ',' + y2.toFixed(1) +
            '" fill="none" stroke="' + col + '" stroke-width="2.1" stroke-dasharray="5 3" opacity="0.92">' +
            '<title>' + srcTag + ' ∇ pulse: #' + e.from_nid + ' (' + esc(cleanLabel(e.from_label)) + ') → live parent #' + e.to_nid + ' (' + esc(cleanLabel(e.to_label)) + '): +' + fmt(e.norm, 4) + '</title></path>';
        });
      }

      var nodesSvg = allNodes.map(function (nd) {
        var p = pos[nd.node_id];
        var isEv = (nd.node_id === s.old_node_id && phId !== 'evict_insert');
        var isNew = (nd.node_id === s.new_node_id && phId === 'evict_insert');
        var isSt = (phId === 'recompute' && recompNids[nd.node_id] === 'stale');
        var isFocus = (focusId === nd.node_id);
        var isFocusPar = (focusParents.indexOf(nd.node_id) >= 0);

        var fill = 'var(--color-surface-card)', stroke = 'var(--color-border-secondary)', dash = '';
        if (nd.is_retired) {
          fill = 'var(--accent-crimson-bg)'; stroke = 'var(--accent-crimson)'; dash = 'stroke-dasharray="3 2"';
        } else if (isNew) {
          fill = 'var(--accent-teal-bg)'; stroke = 'var(--accent-teal)';
        } else if (isEv) {
          fill = 'var(--accent-crimson-bg)'; stroke = 'var(--accent-crimson)'; dash = 'stroke-dasharray="4 2"';
        } else if (isSt) {
          fill = 'var(--accent-amber-bg)'; stroke = 'var(--accent-amber)';
        } else if (nd.is_active) {
          fill = 'var(--color-surface-card)'; stroke = 'var(--accent-teal)';
        } else {
          fill = 'var(--color-surface-2)'; stroke = 'var(--color-border-secondary)';
        }
        if (isFocus || isFocusPar) stroke = isFocus ? 'var(--accent-indigo)' : 'var(--accent-teal)';

        var op = (focusId !== null && !isFocus && !isFocusPar && !(focusNode && nd.parents && nd.parents.indexOf(focusId) >= 0)) ? 0.32 : (nd.is_retired ? 0.65 : 1);
        var tag = nd.is_retired
          ? 'retired'
          : (isNew ? 'NEW' : (isEv && phId === 'recompute' ? 'EVICT' : (isSt ? 'STALE' : (nd.born_step >= 0 ? 't=' + nd.born_step : 'empty'))));
        var slotLbl = nd.is_active ? slotName(nd.active_slot) : (nd.is_retired ? 'retired' : 'ancestor');

        return (
          '<g class="dag-node" data-dag-node="' + nd.node_id + '" transform="translate(' + p.x.toFixed(1) + ',' + p.y.toFixed(1) + ')" style="cursor:pointer" opacity="' + op + '">' +
            '<rect x="-39" y="-24" width="78" height="48" rx="6" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (isFocus ? 2.4 : 1.5) + '" ' + dash + '/>' +
            '<text x="0" y="-9" text-anchor="middle" font-size="8.6" font-family="var(--font-mono)" fill="var(--color-text-muted)">#' + nd.node_id + ' · ' + slotLbl + '</text>' +
            '<text x="0" y="6" text-anchor="middle" font-size="11.8" font-weight="700" font-family="var(--font-mono)" fill="var(--color-text-primary)"' + (nd.is_retired ? ' text-decoration="line-through"' : '') + '>' + esc(cleanLabel(nd.label)) + '</text>' +
            '<text x="0" y="19" text-anchor="middle" font-size="9" font-weight="600" font-family="var(--font-mono)" fill="' + (nd.is_retired || isEv ? 'var(--accent-crimson)' : (isSt ? 'var(--accent-amber)' : (nd.is_active ? 'var(--accent-teal)' : 'var(--color-text-secondary)'))) + '">' + tag + '</text>' +
          '</g>'
        );
      }).join('');

      var rowLabels =
        '<text x="10" y="16" font-size="10" font-weight="600" fill="var(--accent-teal)" font-family="var(--font-sans)">ACTIVE MEMORY SLOTS (k = ' + k + ')' + (phId === 'recompute' ? '  ·  DASHED ARCHES: CRIMSON = CORE EVICTION ∇, INDIGO = STALE RECOMPUTE ∇' : '') + '</text>' +
        (botNodes.length > 0
          ? '<text x="10" y="154" font-size="10" font-weight="600" fill="var(--color-text-muted)" font-family="var(--font-sans)">EARLIER ANCESTORS (EVICTED FROM ACTIVE POOL, STILL PARENTS OF LIVE SLOTS)</text>'
          : '');

      var nodeMap = {};
      allNodes.forEach(function (n) { nodeMap[n.node_id] = n; });

      var inspHtml = focusNode
        ? '<span><strong>Memory #' + focusNode.node_id + ' (<code>' + esc(cleanLabel(focusNode.label)) + '</code>)</strong> &middot; ' +
            (focusNode.born_step >= 0 ? 'written at <code>t=' + focusNode.born_step + '</code>' : 'empty initial slot') +
            ' &middot; ' +
            (focusNode.is_active ? 'currently live in <code>' + slotName(focusNode.active_slot) + '</code>'
              : (focusNode.is_retired ? 'retired (no live children remain)' : 'evicted ancestor (referenced by a live child)')) +
          '</span>' +
          '<span>Birth-time parents: ' + (focusNode.parents.length
            ? focusNode.parents.map(function (pid) {
                var pn = nodeMap[pid];
                return '<code>#' + pid + (pn ? ' ' + esc(cleanLabel(pn.label)) : '') + '</code>';
              }).join(' ')
            : '<em>none</em>') + '</span>'
        : '<span><strong>Hover or click any DAG node</strong> to highlight its <em>k</em> = ' + k + ' birth-time parents and trace its lineage.</span>' +
          '<span>Tracked DAG nodes: <strong>' + nodes.length + '</strong> (' + topNodes.length + ' active, ' + (nodes.length - topNodes.length) + ' earlier ancestors)</span>';

      return (
        '<div class="dag-panel ' + (spotlight ? ('spotlight' + (phId === 'evict_insert' ? ' insert' : '')) : 'dimmed') + '">' +
          '<div class="box-title">' +
            '<span>Sparse Memory DAG (Active Pool &amp; Birth-Time Ancestors)</span>' +
            '<span style="font-weight:400;text-transform:none;letter-spacing:0;">recorded online training trace</span>' +
          '</div>' +
          '<div class="dag-svg-wrap">' +
            '<svg viewBox="0 0 ' + W + ' ' + H + '" class="dag-svg" role="img" aria-label="Write-TMM sparse memory DAG with active slots, birth-time ancestors, and multi-hop backward gradient arches">' +
              rowLabels + edgesSvg + nodesSvg +
            '</svg>' +
          '</div>' +
          '<div class="dag-inspector">' + inspHtml + '</div>' +
        '</div>'
      );
    }

    function render() {
      var s = data.steps[state.step];
      var ph = TR_PHASES[state.phaseIdx];
      var narr = phaseNarrative(s, ph.id);
      var atStart = state.step === 0 && state.phaseIdx === 0;
      var atEnd = state.step === totalSteps - 1 && state.phaseIdx === TR_PHASES.length - 1;

      var presetsHtml = keyMoments.map(function (m) {
        var here = state.step === m.step && state.phaseIdx === m.phaseIdx;
        return '<button type="button" class="w-btn preset' + (here ? ' is-here' : '') +
          '" data-preset-step="' + m.step + '" data-preset-phase="' + m.phaseIdx + '">' + esc(m.label) + '</button>';
      }).join('');

      var phaseBar = TR_PHASES.map(function (p, i) {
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
        '<div class="widget-frame" tabindex="0" aria-label="Interactive Write-TMM Training & DAG Recompute Explorer">' +
          '<div class="widget-header">' +
            '<div>' +
              '<div class="widget-kicker">Interactive Explorer 2 &middot; Recorded Online Training Trace</div>' +
              '<div class="widget-title">Sparse-DAG Training: 1 Core Eviction Backprop + <em>R</em> Stale Recomputes</div>' +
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
          '<div class="presets-row"><span class="ctrl-label">Key moments:</span>' + presetsHtml + '</div>' +
          '<div class="token-tape-wrap">' +
            '<div class="token-tape-meta">' +
              '<span>20-step stream (<em>k</em> = ' + k + ' slots, <em>R</em> = ' + R + ' stale recomputes &rarr; <code>1 + R = ' + (1 + R) + '</code> Writer recomputations/step)</span>' +
              '<span>Token <strong>t=' + state.step + '</strong> (<code>' + esc(s.input_label) + ' → ' + esc(s.target_label) + '</code>)</span>' +
            '</div>' +
            '<div class="token-tape">' + tokenTape + '</div>' +
          '</div>' +
          '<div class="substep-stepper cols-4">' + phaseBar + '</div>' +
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
        stopPlay(); state.phaseIdx = parseInt(btn.getAttribute('data-set-phase'), 10); render();
      } else if (btn.hasAttribute('data-set-token')) {
        stopPlay(); state.step = parseInt(btn.getAttribute('data-set-token'), 10); state.pinnedNode = null; render();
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
      tmp.innerHTML = renderDagPanel(data.steps[state.step], TR_PHASES[state.phaseIdx].id);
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
     EMPIRICAL SVG CHARTS (Compact Current-Performance Snapshot)
     ========================================================================= */
  function renderThroughputChart(el) {
    // Verified step latency & throughput scaling (Write-TMM L=4, R=4, ~8.0M params, B=256)
    var pts = [
      { k: 8, ms: 5.85, msLbl: '5.9ms', tps: '43.8k' },
      { k: 16, ms: 8.90, msLbl: '8.9ms', tps: '28.8k' },
      { k: 32, ms: 15.51, msLbl: '15.5ms', tps: '16.5k' },
      { k: 64, ms: 31.38, msLbl: '31.4ms', tps: '8.2k' },
      { k: 128, ms: 64.62, msLbl: '64.6ms', tps: '4.0k' }
    ];
    var W = 680, H = 236, padL = 52, padR = 32, padT = 28, padB = 34;
    var pW = W - padL - padR, pH = H - padT - padB;
    function sx(k) { return padL + (k / 136) * pW; }
    function sy(ms) { return padT + pH - (ms / 72) * pH; }

    var gridY = [0, 15, 30, 45, 60].map(function (v) {
      var y = sy(v);
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--color-border-subtle)" stroke-width="1"/>' +
        '<text x="' + (padL - 8) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="10.5" font-family="var(--font-mono)" fill="var(--color-text-muted)">' + v + 'ms</text>';
    }).join('');

    var gridX = [8, 16, 32, 64, 128].map(function (k) {
      var x = sx(k);
      return '<line x1="' + x.toFixed(1) + '" y1="' + padT + '" x2="' + x.toFixed(1) + '" y2="' + (H - padB) + '" stroke="var(--color-border-subtle)" stroke-width="1" opacity="0.65"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" font-family="var(--font-mono)" fill="var(--color-text-muted)">k=' + k + '</text>';
    }).join('');

    var refLine = '<line x1="' + sx(8).toFixed(1) + '" y1="' + sy(5.85).toFixed(1) + '" x2="' + sx(128).toFixed(1) + '" y2="' + sy(64.62).toFixed(1) +
      '" stroke="var(--color-text-muted)" stroke-dasharray="4 4" stroke-width="1.2" opacity="0.55"/>';

    var pathD = pts.map(function (p, i) {
      return (i === 0 ? 'M' : 'L') + sx(p.k).toFixed(1) + ',' + sy(p.ms).toFixed(1);
    }).join(' ');

    var markers = pts.map(function (p) {
      var x = sx(p.k), y = sy(p.ms);
      var lblY, anchor, dx, leader = '';
      if (p.k === 8) { lblY = y + 17; anchor = 'start'; dx = 2; }
      else if (p.k === 16) {
        lblY = y - 26; anchor = 'middle'; dx = -4;
        leader = '<line x1="' + x.toFixed(1) + '" y1="' + (y - 6).toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + (lblY + 4).toFixed(1) + '" stroke="var(--color-text-muted)" stroke-width="1" stroke-dasharray="2 2"/>';
      }
      else if (p.k === 32) { lblY = y + 18; anchor = 'start'; dx = 2; }
      else if (p.k === 64) { lblY = y - 12; anchor = 'middle'; dx = 0; }
      else { lblY = y - 12; anchor = 'end'; dx = -2; }
      return leader + '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.8" fill="var(--accent-teal)" stroke="var(--color-surface)" stroke-width="1.5">' +
        '<title>k=' + p.k + ': ' + p.ms.toFixed(2) + ' ms/step (' + p.tps + ' tok/s)</title></circle>' +
        '<text x="' + (x + dx).toFixed(1) + '" y="' + lblY.toFixed(1) + '" text-anchor="' + anchor + '" font-size="10" font-weight="600" font-family="var(--font-mono)" fill="var(--color-text-primary)">' +
        p.msLbl + ' (' + p.tps + ')</text>';
    }).join('');

    el.innerHTML =
      '<div class="chart-card">' +
        '<div style="font-size:11.5px;color:var(--color-text-secondary);margin-bottom:0.35rem;">Step Latency (ms, lower is faster) vs. Active Memory Pool Size <em>k</em> &mdash; Fixed <em>R</em> = 4, batch size 256</div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="Linear O(k) step latency chart from k=8 to k=128">' +
          gridY + gridX + refLine +
          '<path d="' + pathD + '" fill="none" stroke="var(--accent-teal)" stroke-width="2.4"/>' +
          markers +
        '</svg>' +
      '</div>';
  }

  function renderWT103Chart(el) {
    var rows = [
      { label: 'Causal Window W=64', ppl: 258.55, color: 'var(--color-text-muted)', note: '13.8k tok/s · control' },
      { label: 'Write-TMM k=64, R=8 TD', ppl: 259.96, color: 'var(--accent-indigo)', note: '4.7k tok/s · drift 0.64' },
      { label: 'Write-TMM k=32, R=4 TD', ppl: 267.75, color: 'var(--accent-teal)', note: '3-seed (best 264.8) · 15.5k' },
      { label: 'Write-TMM k=32, R=4 FIFO', ppl: 272.30, color: 'var(--accent-warm)', note: '2-seed · 16.0k · drift 1.76' },
      { label: 'Causal Window W=16', ppl: 293.61, color: 'var(--color-text-muted)', note: '91.9k tok/s · control' }
    ];
    var W = 680, rowH = 30, padL = 186, padR = 154, padT = 16, padB = 26;
    var H = padT + rows.length * rowH + padB;
    var plotW = W - padL - padR;
    var minP = 250, maxP = 302;
    function bx(p) { return padL + ((p - minP) / (maxP - minP)) * plotW; }

    var grid = [255, 265, 275, 285, 295].map(function (v) {
      var x = bx(v);
      return '<line x1="' + x.toFixed(1) + '" y1="' + padT + '" x2="' + x.toFixed(1) + '" y2="' + (H - padB) + '" stroke="var(--color-border-subtle)" stroke-width="1"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="10.5" font-family="var(--font-mono)" fill="var(--color-text-muted)">' + v + '</text>';
    }).join('');

    var dots = rows.map(function (r, i) {
      var y = padT + i * rowH + 14;
      var x = bx(r.ppl);
      return (
        '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="var(--color-border-subtle)" stroke-width="1" opacity="0.45"/>' +
        '<line x1="' + padL + '" y1="' + y + '" x2="' + x.toFixed(1) + '" y2="' + y + '" stroke="' + r.color + '" stroke-width="2.4" opacity="0.55"/>' +
        '<circle cx="' + x.toFixed(1) + '" cy="' + y + '" r="5.2" fill="' + r.color + '" stroke="var(--color-surface)" stroke-width="1.4"><title>' + esc(r.label) + ': ' + r.ppl.toFixed(2) + ' val PPL (' + esc(r.note) + ')</title></circle>' +
        '<text x="' + (padL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11.2" font-family="var(--font-mono)" fill="var(--color-text-primary)">' + esc(r.label) + '</text>' +
        '<text x="' + (x + 8).toFixed(1) + '" y="' + (y + 4) + '" font-size="11" font-weight="700" font-family="var(--font-mono)" fill="var(--color-text-primary)">' + r.ppl.toFixed(2) + '</text>' +
        '<text x="' + (W - 2) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10.2" font-family="var(--font-sans)" fill="var(--color-text-secondary)">' + esc(r.note) + '</text>'
      );
    }).join('');

    el.innerHTML =
      '<div class="chart-card">' +
        '<div style="font-size:11.5px;color:var(--color-text-secondary);margin-bottom:0.35rem;">WikiText-103 Validation Perplexity (lower is better &darr;, zoomed 250&ndash;302 PPL, 100k steps, matched ~7.4&ndash;8.0M params)</div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart-svg" role="img" aria-label="WikiText-103 Validation Perplexity comparison chart">' +
          grid + dots +
        '</svg>' +
      '</div>';
  }

  /* =========================================================================
     BOOTSTRAP
     ========================================================================= */
  function boot() {
    var archEl = document.getElementById('widget-arch');
    if (archEl) initArchWidget(archEl);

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

    var tpEl = document.getElementById('chart-throughput');
    if (tpEl) renderThroughputChart(tpEl);

    var wtEl = document.getElementById('chart-wt103');
    if (wtEl) renderWT103Chart(wtEl);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
