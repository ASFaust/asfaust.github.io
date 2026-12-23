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

  /* =========================================================================
     WIDGET 0: Interactive Architecture Diagram (Read -> Score -> Write)
     ========================================================================= */
  function initArchWidget(container) {
    var active = 'all'; // 'all' | 'read' | 'score' | 'write'

    var STAGES = {
      all: {
        cls: '',
        title: 'Full Pipeline Overview · Strictly O(k) Per Token',
        summary: 'Every token runs three decoupled stages over a fixed pool of k latent slots without O(k²) slot self-attention: a Q=1 Cross-Attention Reader, a separate O(k) per-slot Deletion Policy Network, and a Q=1 Evict-Aware Cross-Attention Writer sharing the same L-layer fused-KV stack.',
        bullets: [
          '<strong>KV Bank [k+1, D]:</strong> prepends learned input-conditioned <code>sink(x_t) = null_kv_emb + W_sink·x_t</code> before <code>M_0..M_{k-1}</code>; masks empty slots cleanly.',
          '<strong>Fused KV Projection:</strong> single GEMM <code>kv_proj(RMSNorm(M_kv))</code> produces all 2L per-layer keys and values at once.',
          '<strong>One Discrete Slot Write:</strong> only slot <code>e</code> is overwritten per token, creating a sparse parent DAG with static pool bound <code>k² + k + 2</code>.'
        ],
        eq: 'M_kv = [sink(x_t), z_0, …, z_{k-1}]   ∈ R^{(k+1)×D}\nKV   = kv_proj(RMSNorm(M_kv))         ∈ R^{(k+1)×2LD}\n\n1. Read : (y_t, q_ro, a_t) = Reader(x_t, M_kv)\n2. Score: e = argmin keep(M, x_t, q_ro, a_t)\n3. Write: m_e^new = (1−g)⊙m_e + g⊙m̃_e'
      },
      read: {
        cls: '',
        title: 'Stage 1 · Q = 1 Cross-Attention Reader',
        summary: 'Reads context for the current token x_t with a single query vector attending over [sink(x_t), z_0..z_{k-1}] through L Pre-RMSNorm cross-attention + SwiGLU blocks.',
        bullets: [
          '<strong>Single Query (Q=1):</strong> <code>q_read = W_rx·x_t + r_read</code>; zero self-attention across the k memory slots.',
          '<strong>Sink Fallback:</strong> key index 0 (<code>sink(x_t)</code>) is always unmasked, preventing NaNs on empty memory and routing local token cues cleanly.',
          '<strong>Outputs:</strong> weight-tied next-token logits <code>y_t = lm_head(q_read_out)</code>, detached <code>readout_attn_t</code> (head &amp; layer mean over keys 1..k), and updated <code>usage_ema</code>.'
        ],
        eq: 'q_read^(0) = W_rx·x_t + read_role_emb   [1, D]\nfor l = 1..L:\n  q ← q + O_l(Attn(RMSNorm(q), K_l, V_l))\n  q ← q + SwiGLU_l(RMSNorm(q))\nq_ro = FinalNorm(q),   y_t = lm_head(q_ro)\na_t  = mean_{l,h} Attn_{l,h}[keys 1..k]  [k]'
      },
      score: {
        cls: 's-score',
        title: 'Stage 2 · Separate O(k) Deletion Policy Network (Stage0PolicyNet)',
        summary: 'Predicts per-slot future attention and gradient utility (V_attn, V_grad) via a shared per-slot MLP with broadcast context and per-slot telemetry, then blends z-normalized signals with usage_ema, −age, and fixed permanence.',
        bullets: [
          '<strong>Per-Slot Base:</strong> <code>proj_m(m_i) + proj_slot(slot_emb_i) + age_emb(b_i)</code>.',
          '<strong>Broadcast Context + Per-Slot Telemetry:</strong> broadcasts <code>(x_t, m_latest, mean_pool(m), q_read_out)</code> and adds per-slot <code>pf_i</code> and <code>k·readout_attn_t[i]</code> without O(k²) slot interactions.',
          '<strong>Guards:</strong> empty slots (<code>~has_hist</code>) always fill first; the <code>grace_k</code> youngest live slots get a recency shield before picking lowest <code>keep_i</code> as slot <code>e</code>.'
        ],
        eq: 'h_i = SiLU(RMSNorm(base_i + ctx(x_t, m_lat,\n               mean_pool, q_ro) + tel(pf_i, a_t)))\n(V_a,i, V_g,i) = out_head(SiLU(fc2(h_i)))\nkeep_i = w_a·ẑ(V_a) + w_g·ẑ(V_g) + w_lfu·ẑ(u_ema)\n       + w_age·ẑ(−age) + w_perm·ẑ(perm_i)'
      },
      write: {
        cls: 's-write',
        title: 'Stage 3 · Q = 1 Evict-Aware Cross-Attention Writer',
        summary: 'Builds the write query directly from Skip #1 (x_t) and Skip #2 (m_e, the exact evicted parent), tags slot e with evict_flag_emb in the KV bank, and writes a norm-bounded gated residual.',
        bullets: [
          '<strong>Skip #1 &amp; Skip #2:</strong> <code>q_write^(0)</code> directly combines incoming <code>x_t</code> and exact evicted parent <code>m_e</code> plus slot <code>e</code>’s identity, age bucket, and policy features.',
          '<strong>Evict Flag in KV Bank:</strong> adds learned <code>evict_flag_emb</code> strictly to slot <code>e</code> so cross-attention knows which slot is being replaced.',
          '<strong>Bounded Gated Update:</strong> <code>RMSNorm</code> keeps latent norms bounded as k scales; sigmoid gate <code>g = σ(W_g·h_w + b_g)</code> blends <code>m_e</code> and <code>m̃_e</code> smoothly.'
        ],
        eq: 'q_w^(0) = W_wx·x_t + W_wm·m_e + W_ws·slot_e\n        + r_w + age(b_e) + W_pf·pf_e\nM_kv^w  = M_kv + 1[slot == e] · evict_flag_emb\nh_w     = CrossAttnStack(q_w^(0), M_kv^w) [Q=1]\nm̃_e     = RMSNorm(W_mem(h_w + W_skip·x_t) + b)\ng       = sigmoid(W_g·h_w + b_g)\nm_e^new = (1 − g) ⊙ m_e + g ⊙ m̃_e'
      }
    };

    function render() {
      var st = STAGES[active];
      var opR = (active === 'all' || active === 'read') ? 1 : 0.28;
      var opS = (active === 'all' || active === 'score') ? 1 : 0.28;
      var opW = (active === 'all' || active === 'write') ? 1 : 0.28;

      var tabsHtml = [
        ['all', 'Overview', 'Full O(k) Flow', ''],
        ['read', 'Stage 1', 'Q=1 Reader', 's-read'],
        ['score', 'Stage 2', 'O(k) Policy', 's-score'],
        ['write', 'Stage 3', 'Q=1 Writer', 's-write']
      ].map(function (t) {
        return '<button type="button" class="arch-tab ' + t[3] + (active === t[0] ? ' active' : '') +
          '" data-arch-stage="' + t[0] + '"><span class="tab-k">' + t[1] + '</span>' + t[2] + '</button>';
      }).join('');

      var svg =
        '<svg viewBox="0 0 860 286" class="arch-svg" role="img" aria-label="Write-TMM Read Score Write interactive architecture diagram">' +
          '<defs>' +
            '<marker id="arr-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--color-text-secondary)"/></marker>' +
            '<marker id="arr-indigo" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--accent-indigo)"/></marker>' +
            '<marker id="arr-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--accent-amber)"/></marker>' +
            '<marker id="arr-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--accent-teal)"/></marker>' +
            '<marker id="arr-crimson" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9 z" fill="var(--accent-crimson)"/></marker>' +
          '</defs>' +

          /* Shared Memory Bank & Fused KV (Left Column) */
          '<g>' +
            '<rect x="14" y="16" width="176" height="58" rx="6" fill="var(--color-surface)" stroke="var(--color-border-secondary)" stroke-width="1.3"/>' +
            '<text x="102" y="36" text-anchor="middle" font-size="11.5" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Input Token x_t</text>' +
            '<text x="102" y="52" text-anchor="middle" font-size="10" font-family="var(--font-mono)" fill="var(--color-text-secondary)">token_emb(id_t) ∈ R^D</text>' +
            '<text x="102" y="66" text-anchor="middle" font-size="9.2" font-family="var(--font-mono)" fill="var(--accent-indigo)">Skip #1 → Reader, Policy, Writer</text>' +

            '<rect x="14" y="92" width="176" height="114" rx="6" fill="var(--color-surface)" stroke="var(--accent-teal)" stroke-width="1.5"/>' +
            '<text x="102" y="111" text-anchor="middle" font-size="11.5" font-weight="700" font-family="var(--font-sans)" fill="var(--accent-teal)">KV Bank [k+1, D]</text>' +
            '<rect x="24" y="120" width="156" height="22" rx="3" fill="var(--accent-indigo-bg)" stroke="var(--accent-indigo)" stroke-dasharray="3 2" stroke-width="1"/>' +
            '<text x="102" y="135" text-anchor="middle" font-size="8.8" font-family="var(--font-mono)" fill="var(--accent-indigo)">0: sink(x_t) = null + Wx</text>' +
            '<rect x="24" y="147" width="156" height="24" rx="3" fill="var(--color-surface-card)" stroke="var(--color-border-subtle)"/>' +
            '<text x="102" y="163" text-anchor="middle" font-size="8.8" font-family="var(--font-mono)" fill="var(--color-text-primary)">1..k: [m_i;slot_i]+age+pf</text>' +
            '<rect x="24" y="176" width="156" height="22" rx="3" fill="var(--accent-crimson-bg)" stroke="var(--accent-crimson)" stroke-dasharray="3 2" stroke-width="1"/>' +
            '<text x="102" y="191" text-anchor="middle" font-size="8.6" font-family="var(--font-mono)" fill="var(--accent-crimson)">+evict_flag on slot e (W)</text>' +

            '<rect x="14" y="218" width="176" height="50" rx="6" fill="var(--color-surface-2)" stroke="var(--color-border-secondary)" stroke-width="1.2"/>' +
            '<text x="102" y="238" text-anchor="middle" font-size="10.8" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Fused Per-Layer KV</text>' +
            '<text x="102" y="255" text-anchor="middle" font-size="9.8" font-family="var(--font-mono)" fill="var(--color-text-secondary)">kv_proj(RMSNorm(M_kv))</text>' +
          '</g>' +

          /* Stage 1: Q=1 Reader */
          '<g data-arch-stage="read" style="cursor:pointer" opacity="' + opR + '">' +
            '<rect x="230" y="16" width="186" height="148" rx="7" fill="var(--accent-indigo-bg)" stroke="var(--accent-indigo)" stroke-width="' + (active === 'read' ? 2.4 : 1.5) + '"/>' +
            '<text x="244" y="36" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-indigo)">STAGE 1 · O(k)</text>' +
            '<text x="244" y="54" font-size="13" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Q=1 Cross-Attn Reader</text>' +
            '<text x="244" y="74" font-size="10.2" font-family="var(--font-mono)" fill="var(--color-text-secondary)">q_read = W_rx·x_t + r_read</text>' +
            '<rect x="242" y="84" width="162" height="28" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-indigo)" stroke-width="1"/>' +
            '<text x="323" y="102" text-anchor="middle" font-size="10.2" font-weight="600" font-family="var(--font-mono)" fill="var(--accent-indigo)">Shared L-Layer Stack (Q=1)</text>' +
            '<text x="244" y="129" font-size="10.2" font-family="var(--font-mono)" fill="var(--color-text-primary)">→ logits y_t = lm_head(q_ro)</text>' +
            '<text x="244" y="146" font-size="10.2" font-family="var(--font-mono)" fill="var(--color-text-primary)">→ q_read_out, readout_attn</text>' +
            '<path d="M190,45 L228,45" fill="none" stroke="var(--accent-indigo)" stroke-width="1.6" marker-end="url(#arr-indigo)"/>' +
            '<path d="M190,145 L228,104" fill="none" stroke="var(--accent-indigo)" stroke-width="1.5" stroke-dasharray="4 2" marker-end="url(#arr-indigo)"/>' +
          '</g>' +

          /* Stage 2: Separate O(k) Deletion Policy */
          '<g data-arch-stage="score" style="cursor:pointer" opacity="' + opS + '">' +
            '<rect x="444" y="16" width="186" height="148" rx="7" fill="var(--accent-amber-bg)" stroke="var(--accent-amber)" stroke-width="' + (active === 'score' ? 2.4 : 1.5) + '"/>' +
            '<text x="458" y="36" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-amber)">STAGE 2 · O(k) MLP</text>' +
            '<text x="458" y="54" font-size="13" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Deletion Policy Net</text>' +
            '<text x="456" y="73" font-size="8.8" font-family="var(--font-mono)" fill="var(--color-text-secondary)">base [m_i, slot_i, age_i]</text>' +
            '<text x="456" y="88" font-size="8.4" font-family="var(--font-mono)" fill="var(--color-text-secondary)">+ x_t, m_lat, pool, q_ro, pf, a_t</text>' +
            '<rect x="456" y="96" width="162" height="26" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-amber)" stroke-width="1"/>' +
            '<text x="537" y="113" text-anchor="middle" font-size="9.4" font-weight="600" font-family="var(--font-mono)" fill="var(--accent-amber)">(V_attn, V_grad) → z-norm</text>' +
            '<text x="456" y="138" font-size="8.6" font-family="var(--font-mono)" fill="var(--color-text-primary)">+ u_ema − age + perm, grace_k</text>' +
            '<text x="456" y="153" font-size="9.6" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-crimson)">→ selects evicted slot e</text>' +
            '<path d="M416,120 L442,120" fill="none" stroke="var(--accent-amber)" stroke-width="1.6" marker-end="url(#arr-amber)"/>' +
          '</g>' +

          /* Stage 3: Q=1 Evict-Aware Writer */
          '<g data-arch-stage="write" style="cursor:pointer" opacity="' + opW + '">' +
            '<rect x="656" y="16" width="190" height="252" rx="7" fill="var(--accent-teal-bg)" stroke="var(--accent-teal)" stroke-width="' + (active === 'write' ? 2.4 : 1.5) + '"/>' +
            '<text x="670" y="36" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-teal)">STAGE 3 · O(k)</text>' +
            '<text x="670" y="54" font-size="13" font-weight="700" font-family="var(--font-sans)" fill="var(--color-text-primary)">Q=1 Evict-Aware Writer</text>' +
            '<rect x="668" y="66" width="166" height="44" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-crimson)" stroke-width="1"/>' +
            '<text x="751" y="81" text-anchor="middle" font-size="9.2" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-indigo)">Skip #1: x_t</text>' +
            '<text x="751" y="94" text-anchor="middle" font-size="8.8" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-crimson)">Skip #2: m_e (evict parent)</text>' +
            '<text x="751" y="106" text-anchor="middle" font-size="8.2" font-family="var(--font-mono)" fill="var(--color-text-muted)">+ slot_e, age_e, pf_e → q_w^(0)</text>' +
            '<rect x="668" y="118" width="166" height="30" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-teal)" stroke-width="1.2"/>' +
            '<text x="751" y="137" text-anchor="middle" font-size="9.2" font-weight="600" font-family="var(--font-mono)" fill="var(--accent-teal)">Shared L-Layer Stack (Q=1)</text>' +
            '<rect x="668" y="156" width="166" height="44" rx="4" fill="var(--color-surface-card)" stroke="var(--color-border-subtle)"/>' +
            '<text x="751" y="173" text-anchor="middle" font-size="8.8" font-family="var(--font-mono)" fill="var(--color-text-primary)">m̃_e = RMSNorm(mem(h_w+Wx))</text>' +
            '<text x="751" y="190" text-anchor="middle" font-size="9" font-family="var(--font-mono)" fill="var(--accent-teal)">g = σ(W_g·h_w + b_g)</text>' +
            '<rect x="668" y="208" width="166" height="48" rx="4" fill="var(--color-surface-card)" stroke="var(--accent-teal)" stroke-width="1.4"/>' +
            '<text x="751" y="226" text-anchor="middle" font-size="9.2" font-weight="700" font-family="var(--font-mono)" fill="var(--accent-teal)">m_e^new = (1−g)m_e + g·m̃_e</text>' +
            '<text x="751" y="244" text-anchor="middle" font-size="8.6" font-family="var(--font-mono)" fill="var(--color-text-secondary)">overwrites slot e (age→0)</text>' +
            '<path d="M630,90 L654,90" fill="none" stroke="var(--accent-crimson)" stroke-width="1.7" marker-end="url(#arr-crimson)"/>' +
          '</g>' +

          /* Feedback Loop from Writer back to Memory Bank + Shared Stack Note */
          '<g opacity="' + Math.max(opW, 0.45) + '">' +
            '<path d="M668,244 L212,244 L212,188 L192,188" fill="none" stroke="var(--accent-teal)" stroke-width="1.6" stroke-dasharray="5 3" marker-end="url(#arr-teal)"/>' +
            '<text x="435" y="238" text-anchor="middle" font-size="10" font-weight="600" font-family="var(--font-mono)" fill="var(--accent-teal)">Write m_e^new into slot e of active pool M (next step t+1)</text>' +
          '</g>' +

          /* Shared Stack Connector */
          '<g opacity="0.88">' +
            '<rect x="230" y="182" width="400" height="40" rx="5" fill="var(--color-surface)" stroke="var(--color-border-subtle)"/>' +
            '<text x="430" y="198" text-anchor="middle" font-size="10.2" font-weight="600" font-family="var(--font-sans)" fill="var(--color-text-primary)">Shared L-Layer CrossAttnStack · Fused KV Projection · Zero O(k²) Slot Attention</text>' +
            '<text x="430" y="213" text-anchor="middle" font-size="8.6" font-family="var(--font-mono)" fill="var(--color-text-secondary)">Reused by Reader, Writer birth, and 1+R training recomputes (Q=1)</text>' +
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
    { id: 'read', num: '1', label: 'Read (Q=1 Cross-Attn)', cls: '' },
    { id: 'score', num: '2', label: 'Score (O(k) Policy)', cls: 'ph-score' },
    { id: 'write', num: '3', label: 'Write (Q=1 Evict-Aware)', cls: 'ph-write' }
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
      var epNum = f.episode + 1;
      var kLbl = f.tgt_key_label;
      var vLbl = f.tgt_val_label;

      if (sub === 0) {
        if (f.is_query_step) {
          return {
            cls: 'alert-win',
            html:
              '<strong>Sub-step 1 &middot; Read (<code>t=' + f.step + '</code>, Query <code>' + esc(f.input_label) + '</code>):</strong> ' +
              '<code>q_read(' + esc(f.input_label) + ')</code> cross-attends to <code>[sink(x_t), s0..s7]</code>. ' +
              '<strong>FIFO</strong> evicted <code>' + esc(vLbl) + '</code> steps ago and guesses <code>' + esc(f.pred.pred_label) + '</code> (' + pct(f.pred.pred_prob, 1) + ', ✗). ' +
              '<strong>Learned</strong> kept <code>' + esc(vLbl) + '</code> pinned to <code>age ' + l.tgt_val_age + '</code>, focuses readout attention directly on it, and predicts <code>' + esc(l.pred.pred_label) + '</code> (' + pct(l.pred.pred_prob, 1) + ', ✓).'
          };
        }
        if (f.is_reset) {
          return {
            cls: 'alert-amber',
            html:
              '<strong>Sub-step 1 &middot; Read (<code>t=' + f.step + '</code>, <code>EOS</code> reset):</strong> ' +
              'All <code>k=8</code> slots are empty (<code>~has_hist</code>) and masked out of attention, so <code>q_read</code> routes <code>100%</code> of attention to <code>sink(EOS)</code> (<code>' + pct(l.sink_attn, 0) + '</code>) with zero NaNs.'
          };
        }
        return {
          cls: '',
          html:
            '<strong>Sub-step 1 &middot; Read (<code>t=' + f.step + '</code>, input <code>' + esc(f.input_label) + '</code>):</strong> ' +
            '<code>Q=1</code> Reader cross-attends over <code>[sink(' + esc(f.input_label) + '), s0..s7]</code> ' +
            '(Learned sink attn <code>' + pct(l.sink_attn, 1) + '</code>), produces logits, and updates <code>usage_ema</code> with <code>readout_attn_t</code> before Stage 2 scoring.'
        };
      }

      if (sub === 1) {
        if (f.target_lost_now) {
          return {
            cls: 'alert-loss',
            html:
              '<strong>Sub-step 2 &middot; Score (<code>t=' + f.step + '</code>): FIFO hits the <code>L &gt; k</code> wall!</strong> ' +
              'FIFO blindly selects oldest slot <code>s' + f.evict_slot + '</code> (<code>' + esc(f.evicted_label) + '</code>, age <code>' + f.evicted_age + '</code>). ' +
              'Meanwhile the Deletion Policy Net scores <code>' + esc(kLbl) + '</code> &amp; <code>' + esc(vLbl) + '</code> high, shields the youngest <code>grace_k=3</code> slots (<span class="inline-shield">' + SHIELD_SVG + '</span>), and evicts low-utility slot <code>s' + l.evict_slot + '</code> (<code>' + esc(l.evicted_label) + '</code>).'
          };
        }
        var hasEmpty = l.slots_before.some(function (s) { return !s.has_hist; });
        if (hasEmpty) {
          return {
            cls: 'alert-amber',
            html:
              '<strong>Sub-step 2 &middot; Score (<code>t=' + f.step + '</code>): Empty-Slot Filling Priority.</strong> ' +
              'Because empty slots (<code>~has_hist</code>) still remain, both policies deterministically pick the lowest empty slot <code>s' + l.evict_slot + '</code> before evicting any live memory.'
          };
        }
        return {
          cls: '',
          html:
            '<strong>Sub-step 2 &middot; Score (<code>t=' + f.step + '</code>):</strong> ' +
            'FIFO selects oldest slot <code>s' + f.evict_slot + '</code> (<code>' + esc(f.evicted_label) + '</code>, age ' + f.evicted_age + '). ' +
            'Learned blends z-normalized <code>(V_attn, V_grad, usage_ema, −age, perm)</code>, protects <code>grace_k=3</code> youngest slots, and selects lowest-keep slot <code>s' + l.evict_slot + '</code> (<code>' + esc(l.evicted_label) + '</code>).'
        };
      }

      // sub === 2 (Write)
      var lw = l.write;
      return {
        cls: 'alert-win',
        html:
          '<strong>Sub-step 3 &middot; Write (<code>t=' + f.step + '</code>): Evict-Aware <code>Q=1</code> Cross-Attention Writer.</strong> ' +
          'Writer builds <code>q_write^(0)</code> from <strong>Skip #1 (<code>' + esc(lw.skip1_token) + '</code>)</strong> + <strong>Skip #2 (<code>m_e</code> in <code>s' + lw.target_slot + '</code>: <code>' + esc(lw.skip2_label) + '</code>)</strong>, ' +
          'tags <code>s' + lw.target_slot + '</code> with <code>evict_flag_emb</code> in the KV bank, applies <code>RMSNorm</code>, and blends via gate <code>ḡ=' + fmt(lw.gate_mean, 2) + '</code>: ' +
          '<code>m_e^new = (1−g)m_e + g·m̃_e</code> (age resets to <code>0</code>).'
      };
    }

    function renderPolicyCard(kind, stepObj) {
      var isLearned = kind === 'learned';
      var title = isLearned ? 'Learned Policy (Hybrid TD)' : 'FIFO Baseline (oldest)';
      var sub = isLearned
        ? 'O(k) Deletion Policy Net (V_attn, V_grad, u_ema, −age, perm) + grace_k=3'
        : 'Content-blind argmax(age) · hard horizon cap at k = 8';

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

      // Sink token bar (highlighted during Read & Write)
      var sinkVal = (state.sub === 2) ? stepObj.write.writer_sink_attn : stepObj.sink_attn;
      var sinkLbl = (state.sub === 2) ? 'w-sink' : 'sink';
      var sinkRow =
        '<div class="sink-row' + (state.sub === 0 ? ' active-read' : '') + '">' +
          '<span>key 0 &middot; <code>sink(' + esc(stepObj.input_label) + ')</code></span>' +
          '<div class="sink-bar-wrap">' +
            '<span>' + sinkLbl + ' ' + pct(sinkVal, 1) + '</span>' +
            '<div class="mini-bar-track" style="width:54px"><div class="mini-bar-fill ' + (state.sub === 2 ? 'wattn' : 'attn') + '" style="width:' + Math.min(100, Math.round(sinkVal * 100)) + '%"></div></div>' +
          '</div>' +
        '</div>';

      var rowsHtml = '';
      stepObj.slots_before.forEach(function (sl, idx) {
        var post = stepObj.slots_after[idx];
        var showPost = (state.sub === 2 && post.is_just_written);
        var dispLabel = showPost ? post.label : sl.label;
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
          bar2Lbl = 'ema';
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
            if (sl.is_grace) flags += '<span class="flag-grace" title="Protected by grace_k=3">' + SHIELD_SVG + '</span>';
            if (sl.is_evict) flags += '<span class="flag-evict">EVICT</span>';
          }
        } else if (state.sub === 2 && sl.is_evict) {
          flags += '<span class="flag-badge">NEW</span>';
        } else if (state.sub === 0 && sl.readout_attn >= 0.25) {
          flags += '<span class="pill indigo" style="font-size:9.5px;padding:0 4px;">' + pct(sl.readout_attn, 0) + '</span>';
        }

        rowsHtml +=
          '<div class="' + cls + '" data-inspect-policy="' + kind + '" data-inspect-slot="' + sl.slot + '" tabindex="0" role="button" aria-label="Inspect ' + kind + ' slot ' + sl.slot + '">' +
            '<span class="slot-id">s' + sl.slot + '</span>' +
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
              '<span>Writer &rarr; Slot <code>s' + w.target_slot + '</code></span>' +
              '<span style="font-family:var(--font-mono);font-size:10.5px;">‖m̃‖=' + fmt(w.m_tilde_norm, 2) + ' &rarr; ‖m<sup>new</sup>‖=' + fmt(w.m_new_norm, 2) + '</span>' +
            '</div>' +
            '<div class="skip-chips">' +
              '<span class="skip-chip s1">Skip #1: x_t=' + esc(w.skip1_token) + '</span>' +
              '<span class="skip-chip s2">Skip #2: m_e=' + esc(w.skip2_label) + ' (age ' + w.skip2_age + ')</span>' +
              '<span class="skip-chip ef">+evict_flag[s' + w.evict_flag_slot + ']</span>' +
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
        verdictRight = 'sink: <code>' + pct(stepObj.sink_attn, 1) + '</code>';
      } else {
        verdictLeft = 'Slot <code>s' + stepObj.evict_slot + '</code>: <code>' + esc(stepObj.evicted_label) + '</code> &rarr; <code>' + esc(stepObj.input_label) + '</code>';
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
          sinkRow +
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
      var status = !sl.has_hist
        ? 'Empty (fills first)'
        : (state.sub === 0
          ? 'Active (Read)'
          : (sl.is_evict ? 'Evicted (e)' : (sl.is_grace ? 'Grace shield' : 'Retained')));
      var born = sl.born_step >= 0 ? 't=' + sl.born_step : 'empty';
      return (
        '<div class="box-title">' +
          '<span>Slot Inspector &middot; ' + (pol === 'fifo' ? 'FIFO' : 'Learned') + ' <code>s' + sl.slot + '</code></span>' +
          '<span style="font-weight:400;text-transform:none;letter-spacing:0;">click any slot</span>' +
        '</div>' +
        '<div class="inspector-grid">' +
          '<div><span class="insp-k">Origin Token</span><span class="insp-v">' + esc(sl.label) + ' (' + born + ')</span></div>' +
          '<div><span class="insp-k">Age / Bucket</span><span class="insp-v">' + sl.age + ' (b' + sl.age_bucket + ')</span></div>' +
          '<div><span class="insp-k">Status</span><span class="insp-v">' + status + '</span></div>' +
          '<div><span class="insp-k">Readout / EMA</span><span class="insp-v">' + pct(sl.readout_attn, 1) + ' / ' + fmt(sl.usage_ema, 3) + '</span></div>' +
          '<div><span class="insp-k">Policy (V<sub>a</sub>, V<sub>g</sub>)</span><span class="insp-v">' + fmt(sl.v_attn, 2) + ', ' + fmt(sl.v_grad, 2) + '</span></div>' +
          '<div><span class="insp-k">keep_z / perm</span><span class="insp-v">' + fmt(sl.keep_z, 2) + ' / ' + fmt(sl.perm, 2) + '</span></div>' +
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
              '<div class="widget-kicker">Interactive Explorer 1 &middot; Real CPU WriteTMM Trace</div>' +
              '<div class="widget-title">Read &rarr; Score &rarr; Write: FIFO vs. Learned Eviction (k = 8)</div>' +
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
              '<span><strong>Episode ' + (epIdx + 1) + '</strong> of 2 &middot; Pair <code>' + esc(data.episodes[epIdx].tgt_key) + ' → ' + esc(data.episodes[epIdx].tgt_val) + '</code> (Lag L=' + data.episodes[epIdx].L_lag + ' &gt; k=8)</span>' +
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
    { id: 'read_bwd', num: 'STEPS 1–4', short: 'Read & L_pred.bwd', cls: '' },
    { id: 'stage0_td', num: 'STEP 5', short: 'Delayed Policy TD', cls: '' },
    { id: 'recompute', num: 'STEPS 6–7', short: 'Recompute 1+R & ∇', cls: 'ph-recomp' },
    { id: 'evict_gc', num: 'STEP 8', short: 'Evict, Insert & GC', cls: 'ph-gc' }
  ];

  function initTrainingWidget(container, data) {
    var totalSteps = data.steps.length;
    var k = data.meta.k;
    var R = data.meta.R;
    var cap = data.meta.pool_capacity;

    var state = {
      step: 7,      // Rich step: 9 live parent gradient pulses across 1+R=3 recomputed nodes!
      phaseIdx: 2,  // Open directly on Steps 6–7 (Recompute 1+R & Push ∇ to Parents)
      playing: false,
      timer: null,
      hoveredNode: null,
      pinnedNode: null
    };

    var keyMoments = [
      { label: '1. Cold Start Fill (t=2)', step: 2, phaseIdx: 2 },
      { label: '2. First Refcount GC (t=6)', step: 6, phaseIdx: 3 },
      { label: '3. Heavy 1+R Recompute (t=7)', step: 7, phaseIdx: 2 },
      { label: '4. Delayed Policy TD (t=10)', step: 10, phaseIdx: 1 },
      { label: '5. Steady-State GC (t=14)', step: 14, phaseIdx: 3 }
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
            '<strong>Steps 1&ndash;4 &middot; Read, Score (<code>no_grad</code>), Birth (<code>no_grad</code>) &amp; Pure <code>L_pred.backward()</code> (<code>t=' + s.step + '</code>, <code>' + esc(s.input_label) + ' → ' + esc(s.target_label) + '</code>):</strong> ' +
            'Detached <code>active_vals</code> enter the <code>Q=1</code> Reader (<code>L_pred=' + fmt(s.loss_pred, 3) + '</code>). ' +
            'Pure <code>L_pred.backward()</code> snapshots uncontaminated <code>grad_td = ‖∂L_pred/∂m_i‖</code> and adds reader gradients into <code>grad_accum</code>. ' +
            'Policy Net marks <code>s' + s.evict_slot + '</code> (<code>#' + s.old_node_id + ' ' + esc(s.old_label) + '</code>) for eviction; Writer proposes newborn <code>#' + s.new_node_id + '</code> under <code>no_grad</code>.'
        };
      }
      if (phId === 'stage0_td') {
        if (!s.stage0_td.prev_valid) {
          return {
            cls: 'alert-amber',
            html:
              '<strong>Step 5 &middot; 1-Step Delayed Policy TD (<code>t=0</code>):</strong> ' +
              'No previous step <code>t−1</code> exists yet (<code>prev_valid = False</code>), so the policy TD loss is masked to <code>0.0</code> on the first token.'
          };
        }
        return {
          cls: '',
          html:
            '<strong>Step 5 &middot; 1-Step Delayed Policy TD (supervising <code>t=' + (s.step - 1) + '</code>, <code>' + esc(s.stage0_td.prev_input_label) + '</code>):</strong> ' +
            'Re-evaluates <code>t−1</code> policy scores with gradients enabled against 1-step targets <code>a_t + γV_attn^(t)</code> and <code>grad_td_t + γV_grad^(t)</code> ' +
            '(<code>L_pol = ' + fmt(s.stage0_td.policy_loss, 4) + '</code>), scattering surviving policy gradients into current <code>grad_accum</code> <em>before</em> Writer recomputes.'
        };
      }
      if (phId === 'recompute') {
        var rc = s.recompute;
        return {
          cls: 'alert-amber',
          html:
            '<strong>Steps 6&ndash;7 &middot; Batched <code>1 + R = ' + (1 + R) + '</code> Writer Recomputes (<code>s' + s.evict_slot + '</code> evict + <code>s' + s.stale_slots.join(', s') + '</code> stale):</strong> ' +
            'Re-runs the <code>Q=1</code> Writer on each node’s snapshotted birth <code>saved_input</code> and <strong>birth-relative <code>parent_age_buckets</code></strong>, pushes <code>grad_accum</code> backward, ' +
            'scatters <strong>' + rc.parent_pulses.length + ' backward gradient pulses</strong> into still-live parents (<em>before</em> evicting <code>s' + s.evict_slot + '</code>!), ' +
            'refreshes the <code>R=' + R + '</code> stale slots in-place, and resets their <code>staleness → 0</code> (drift <code>' + fmt(rc.drift_l2, 4) + '</code>).'
        };
      }
      var eg = s.evict_gc;
      var gcTxt = eg.gc_deleted.length === 0
        ? 'No refcount hit 0 this step (all decremented nodes are still referenced as parents of other active slots).'
        : '<strong>Exact GC frees ' + eg.gc_deleted.length + ' node' + (eg.gc_deleted.length > 1 ? 's' : '') + ' immediately</strong> (<code>' +
          eg.gc_deleted.map(function (g) { return '#' + g.node_id + ' ' + g.label; }).join(', ') + '</code> → <code>rc=0</code>).';
      return {
        cls: 'alert-win',
        html:
          '<strong>Step 8 &middot; Evict, Insert Newborn <code>#' + eg.new_node_id + '</code> (<code>' + esc(eg.new_label) + '</code>), Refcount GC &amp; AdamW:</strong> ' +
          'Allocates <code>#' + eg.new_node_id + '</code> linking all <code>k=' + k + '</code> active parents (<code>rc+1</code>), releases evicted <code>#' + eg.old_node_id + '</code> from <code>s' + eg.evict_slot + '</code> (<code>rc−1</code>). ' +
          gcTxt + ' Live pool: <strong>' + eg.pool_count_after + ' / ' + cap + '</strong>. Clips grad norm (<code>' + fmt(eg.grad_norm_total, 2) + '</code>) and steps <code>AdamW</code>.'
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
        var isEv = (sl.slot === s.evict_slot) && (phId !== 'evict_gc');
        var isInst = (sl.slot === s.evict_slot) && (phId === 'evict_gc');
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
            '<span class="slot-id">s' + sl.slot + '</span>' +
            '<span class="node-num">#' + sl.node_id + '</span>' +
            '<span class="slot-tok role-' + esc(sl.role) + '">' + esc(sl.label) + '</span>' +
            '<span class="' + staleCls + '" title="Staleness (steps since Writer refresh)">' + staleTxt + '</span>' +
            '<div class="mini-bar-track" title="‖grad_accum[s' + sl.slot + ']‖ = ' + fmt(g, 4) + '">' +
              '<div class="mini-bar-fill ' + (isBoost ? 'grad-boost' : 'grad') + '" style="width:' + gPct + '%"></div>' +
            '</div>' +
            '<span class="grad-val' + (isBoost || (phId === 'read_bwd' && d > 1e-4) ? ' delta' : '') + '">' + gradTxt + '</span>' +
          '</div>'
        );
      }).join('');

      return (
        '<div class="t-panel spotlight">' +
          '<div class="box-title">' +
            '<span>Tier 1 &middot; Active Slots (k = ' + k + ')</span>' +
            '<span style="font-weight:400;text-transform:none;letter-spacing:0;">staleness &amp; ‖grad_accum‖</span>' +
          '</div>' +
          rows +
        '</div>'
      );
    }

    function renderEnginePanel(s, phId) {
      var panelCls = 't-panel spotlight' +
        (phId === 'recompute' ? ' warm' : (phId === 'evict_gc' ? ' teal' : ''));
      var title, body = '';

      if (phId === 'read_bwd') {
        title = 'Steps 1–4 · Reader & Pure grad_td Snapshot';
        body =
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Input <code>' + esc(s.input_label) + '</code> &rarr; Target <code>' + esc(s.target_label) + '</code></span>' +
            '<span class="pill indigo">L_pred=' + fmt(s.loss_pred, 3) + '</span></div>' +
            '<div style="font-size:11.5px;color:var(--color-text-secondary);margin-bottom:0.3rem;">Uncontaminated <code>grad_td = ‖∂L_pred/∂m_i‖</code> (normalized) + <code>readout_attn</code>:</div>' +
            '<div class="pulse-list">' +
              s.slots_before.map(function (sl, i) {
                var isEv = i === s.evict_slot;
                return '<div class="pulse-item' + (isEv ? ' hits-evict' : '') + '">' +
                  '<span>s' + i + ' (<code>#' + sl.node_id + ' ' + esc(sl.label) + '</code>)' + (isEv ? ' · EVICT e' : '') + '</span>' +
                  '<span>attn ' + pct(s.readout_attn[i], 0) + ' &middot; grad_td ' + pct(s.grad_td[i], 0) + ' &middot; +∇ ' + fmt(s.reader_grad_norms[i], 3) + '</span>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>';
      } else if (phId === 'stage0_td') {
        title = 'Step 5 · 1-Step Delayed (t−1) Policy TD';
        var td = s.stage0_td;
        if (!td.prev_valid) {
          body = '<div class="engine-card"><div style="font-size:12px;color:var(--color-text-secondary);">Step <code>t=0</code> has no cached <code>t−1</code> state. On <code>t &ge; 1</code>, the Policy Net supervises surviving <code>t−1</code> slots against step <code>t</code> targets.</div></div>';
        } else {
          body =
            '<div class="engine-card">' +
              '<div class="engine-row-head"><span>Supervising <code>t=' + (s.step - 1) + '</code> (<code>' + esc(td.prev_input_label) + '</code>)</span>' +
              '<span class="pill indigo">L_pol=' + fmt(td.policy_loss, 4) + '</span></div>' +
              '<div class="pulse-list">' +
                td.slots.map(function (sl) {
                  var statusTxt = sl.survived ? ('→ s' + sl.current_slot + ' (+∇ ' + fmt(sl.pol_grad_norm, 4) + ')') : 'evicted (masked)';
                  return '<div class="pulse-item' + (!sl.survived ? '" style="opacity:0.55;' : '') + '">' +
                    '<span>#' + sl.node_id + ' <code>' + esc(sl.label) + '</code></span>' +
                    '<span>V<sub>a</sub>:' + fmt(sl.prev_v_attn, 2) + '→' + fmt(sl.target_v_attn, 2) + ' &middot; V<sub>g</sub>:' + fmt(sl.prev_v_grad, 2) + '→' + fmt(sl.target_v_grad, 2) + ' &middot; ' + statusTxt + '</span>' +
                  '</div>';
                }).join('') +
              '</div>' +
            '</div>';
        }
      } else if (phId === 'recompute') {
        title = 'Steps 6–7 · Batched 1 + R Writer Recomputes (Q=1)';
        var rc = s.recompute;
        body = rc.cards.map(function (c) {
          var isEv = c.kind === 'evict';
          var cardCls = 'engine-card ' + (isEv ? 'highlight-save' : 'highlight-recomp');
          var badge = isEv
            ? '<span class="pill lost">EVICT (c=0)</span>'
            : '<span class="pill ok">STALE st:' + c.staleness_before + ' → 0</span>';
          var parentsHtml = c.has_hist
            ? '<div class="parent-chips">' +
                c.parents.map(function (p) {
                  var pcls = p.is_active_now ? (p.active_slot_now === s.evict_slot ? 'evict-p' : 'active-p') : 'sink-p';
                  var where = p.is_active_now ? ('s' + p.active_slot_now) : 'sink';
                  var gStr = (p.is_active_now && p.grad_norm > 1e-4) ? (' +∇' + fmt(p.grad_norm, 3)) : '';
                  return '<span class="p-chip ' + pcls + '" title="Parent #' + p.node_id + ' (' + esc(p.label) + '), birth age bucket b' + p.age_bucket + ', status: ' + where + '">#' +
                    p.node_id + ' ' + esc(p.label) + '·b' + p.age_bucket + '→' + where + gStr + '</span>';
                }).join('') +
              '</div>'
            : '<div style="font-size:11.5px;color:var(--color-text-secondary);">Initial empty slot (<code>has_hist=False</code>) — VJP masked to zero.</div>';

          return (
            '<div class="' + cardCls + '">' +
              '<div class="engine-row-head">' +
                '<span><code>s' + c.slot + '</code> (<code>#' + c.node_id + ' ' + esc(c.label) + '</code>) &middot; in: <code>' + esc(c.saved_input_label) + '</code></span>' +
                badge +
              '</div>' +
              (c.has_hist
                ? '<div style="font-size:11px;color:var(--color-text-secondary);">Pushed <code>‖grad_accum‖=' + fmt(c.pushed_grad_norm, 4) + '</code> &middot; drift <code>' + fmt(c.drift_l2, 4) + '</code> &middot; birth-relative parent buckets:</div>'
                : '') +
              parentsHtml +
            '</div>'
          );
        }).join('');
      } else {
        title = 'Step 8 · Evict, Insert Newborn & Exact GC';
        var eg = s.evict_gc;
        body =
          '<div class="engine-card highlight-gc">' +
            '<div class="engine-row-head">' +
              '<span>Installed <code>#' + eg.new_node_id + '</code> (<code>' + esc(eg.new_label) + '</code>) &rarr; <code>s' + eg.evict_slot + '</code></span>' +
              '<span class="pill ok">pool ' + eg.pool_count_after + '/' + cap + '</span>' +
            '</div>' +
            '<div style="font-size:11.5px;color:var(--color-text-secondary);">Evicted <code>#' + eg.old_node_id + ' ' + esc(eg.old_label) + '</code>. Newborn snapshots <code>k=' + k + '</code> parents (each <code>rc+1</code>) with birth age buckets:</div>' +
            '<div class="parent-chips">' +
              eg.new_parents.map(function (p) {
                return '<span class="p-chip active-p">#' + p.node_id + ' ' + esc(p.label) + '·b' + p.age_bucket + '</span>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="engine-card">' +
            '<div class="engine-row-head"><span>Refcount GC &amp; Optimizer Step</span><span class="pill">‖∇‖=' + fmt(eg.grad_norm_total, 2) + '</span></div>' +
            (eg.gc_deleted.length > 0
              ? '<div class="parent-chips">' +
                  eg.gc_deleted.map(function (g) {
                    return '<span class="p-chip evict-p">GC ✕ #' + g.node_id + ' ' + esc(g.label) + ' (rc→0)</span>';
                  }).join('') +
                '</div>'
              : '<div style="font-size:11.5px;color:var(--color-text-secondary);">0 nodes hit <code>rc=0</code> this step (all decremented nodes remain referenced by live children).</div>') +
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
      var nodes = (phId === 'evict_gc') ? s.pool_after : s.pool_before;
      var gcDeleted = (phId === 'evict_gc') ? s.evict_gc.gc_deleted : [];
      var spotlight = (phId === 'recompute' || phId === 'evict_gc');

      var allNodes = nodes.map(function (n) { return Object.assign({ is_gc: false }, n); });
      gcDeleted.forEach(function (g) {
        allNodes.push({
          node_id: g.node_id, label: g.label, role: 'dist', born_step: g.born_step,
          refcount: 0, has_hist: g.born_step >= 0, parents: [], parent_age_buckets: [],
          is_active: false, active_slot: -1, is_gc: true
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
          var isNewEdge = (phId === 'evict_gc' && nd.node_id === s.new_node_id);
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

      // Overlay backward grad_accum pulses arching ABOVE top row during Steps 6-7 Recompute!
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
          edgesSvg += '<path d="M' + a.x.toFixed(1) + ',' + y1.toFixed(1) +
            ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + b.x.toFixed(1) + ',' + y2.toFixed(1) +
            '" fill="none" stroke="' + col + '" stroke-width="2.1" stroke-dasharray="5 3" opacity="0.92">' +
            '<title>∇ pulse: #' + e.from_nid + ' (' + esc(e.from_label) + ') → live parent #' + e.to_nid + ' (' + esc(e.to_label) + '): +' + fmt(e.norm, 4) + '</title></path>';
        });
      }

      var nodesSvg = allNodes.map(function (nd) {
        var p = pos[nd.node_id];
        var isEv = (nd.node_id === s.old_node_id && phId !== 'evict_gc');
        var isNew = (nd.node_id === s.new_node_id && phId === 'evict_gc');
        var isSt = (phId === 'recompute' && recompNids[nd.node_id] === 'stale');
        var isFocus = (focusId === nd.node_id);
        var isFocusPar = (focusParents.indexOf(nd.node_id) >= 0);

        var fill = 'var(--color-surface-card)', stroke = 'var(--color-border-secondary)', dash = '';
        if (nd.is_gc) {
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

        var op = (focusId !== null && !isFocus && !isFocusPar && !(focusNode && nd.parents && nd.parents.indexOf(focusId) >= 0)) ? 0.32 : (nd.is_gc ? 0.65 : 1);
        var tag = nd.is_gc ? 'GC 0' : (isNew ? 'NEW rc=' + nd.refcount : 'rc=' + nd.refcount);
        var slotLbl = nd.is_active ? ('s' + nd.active_slot) : (nd.is_gc ? 'freed' : 'ancestor');

        return (
          '<g class="dag-node" data-dag-node="' + nd.node_id + '" transform="translate(' + p.x.toFixed(1) + ',' + p.y.toFixed(1) + ')" style="cursor:pointer" opacity="' + op + '">' +
            '<rect x="-39" y="-24" width="78" height="48" rx="6" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (isFocus ? 2.4 : 1.5) + '" ' + dash + '/>' +
            '<text x="0" y="-9" text-anchor="middle" font-size="8.6" font-family="var(--font-mono)" fill="var(--color-text-muted)">#' + nd.node_id + ' · ' + slotLbl + '</text>' +
            '<text x="0" y="6" text-anchor="middle" font-size="11.8" font-weight="700" font-family="var(--font-mono)" fill="var(--color-text-primary)"' + (nd.is_gc ? ' text-decoration="line-through"' : '') + '>' + esc(nd.label) + '</text>' +
            '<text x="0" y="19" text-anchor="middle" font-size="9.2" font-weight="600" font-family="var(--font-mono)" fill="' + (nd.is_gc ? 'var(--accent-crimson)' : (nd.is_active ? 'var(--accent-teal)' : 'var(--color-text-secondary)')) + '">' + tag + '</text>' +
          '</g>'
        );
      }).join('');

      var rowLabels =
        '<text x="10" y="16" font-size="10" font-weight="600" fill="var(--accent-teal)" font-family="var(--font-sans)">ACTIVE IN TIER 1 (k = ' + k + ' SLOTS)' + (phId === 'recompute' ? '  ·  DASHED ARCHES = BACKWARD ∇ TO LIVE PARENTS' : '') + '</text>' +
        (botNodes.length > 0
          ? '<text x="10" y="154" font-size="10" font-weight="600" fill="var(--color-text-muted)" font-family="var(--font-sans)">INACTIVE ANCESTORS PINNED BY REFCOUNT (GRADIENTS → DISCARD SINK k)</text>'
          : '');

      var inspHtml = focusNode
        ? '<span><strong>Node #' + focusNode.node_id + ' (<code>' + esc(focusNode.label) + '</code>)</strong> &middot; ' +
            (focusNode.born_step >= 0 ? 'born <code>t=' + focusNode.born_step + '</code>' : 'empty boot node') +
            ' &middot; <code>rc=' + focusNode.refcount + '</code> &middot; ' +
            (focusNode.is_active ? 'active in <code>s' + focusNode.active_slot + '</code>'
              : (focusNode.is_gc ? 'freed by GC (rc=0)' : 'inactive ancestor (sink k)')) +
          '</span>' +
          '<span>Parents (birth bucket): ' + (focusNode.parents.length
            ? focusNode.parents.map(function (pid, j) { return '<code>#' + pid + '·b' + focusNode.parent_age_buckets[j] + '</code>'; }).join(' ')
            : '<em>none</em>') + '</span>'
        : '<span><strong>Hover or click any DAG node</strong> to inspect its <code>k=' + k + '</code> parent pointers, birth-relative <code>parent_age_buckets</code>, and <code>refcount</code>.</span>' +
          '<span>Live pool: <strong>' + nodes.length + '</strong> / static capacity <code>k²+k+2 = ' + cap + '</code></span>';

      return (
        '<div class="dag-panel ' + (spotlight ? ('spotlight' + (phId === 'evict_gc' ? ' gc' : '')) : 'dimmed') + '">' +
          '<div class="box-title">' +
            '<span>Tier 2 &middot; Refcounted Big Memory DAG (pool_capacity = k² + k + 2 = ' + cap + ')</span>' +
            '<span style="font-weight:400;text-transform:none;letter-spacing:0;">exact ReferenceWriteTMMTrainer trace</span>' +
          '</div>' +
          '<div class="dag-svg-wrap">' +
            '<svg viewBox="0 0 ' + W + ' ' + H + '" class="dag-svg" role="img" aria-label="Write-TMM Big Memory DAG with active nodes, ancestors, parent edges, and backward gradient arches">' +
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
              '<div class="widget-kicker">Interactive Explorer 2 &middot; Real CPU Trace from ReferenceWriteTMMTrainer</div>' +
              '<div class="widget-title">The 8-Step Online Training Loop, 1+R Stale Recomputes &amp; Parent DAG</div>' +
            '</div>' +
            '<div class="widget-hint">Step phase-by-phase or token-by-token (← / →)</div>' +
          '</div>' +
          '<div class="controls-bar">' +
            '<div class="ctrl-group">' +
              '<button type="button" class="w-btn" data-tact="prev-phase"' + (atStart ? ' disabled' : '') + '>← Sub-step</button>' +
              '<button type="button" class="w-btn primary" data-tact="play">' + (state.playing ? 'Pause' : 'Play') + '</button>' +
              '<button type="button" class="w-btn" data-tact="next-phase"' + (atEnd ? ' disabled' : '') + '>Sub-step →</button>' +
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
              '<span>20-step stream (<code>k=' + k + ', R=' + R + ', C=1+R=' + (1 + R) + ', shared-stack, RMSNorm, hybrid</code>)</span>' +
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
    // Verified RTX 6000 Ada bf16 CUDA Graph numbers (Write-TMM shared_rsw L=4, R=4, 7.96M params)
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
        '<div style="font-size:11.5px;color:var(--color-text-secondary);margin-bottom:0.35rem;">Step Latency (ms, lower is faster) vs. Active Memory Pool Size <em>k</em> &mdash; Fixed <code>R = 4</code>, <code>B = 256, bf16</code></div>' +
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
