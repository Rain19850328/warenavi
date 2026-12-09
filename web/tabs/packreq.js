// tabs/packreq.js — 포장 변경 요청 탭 (MOPS #112 B, 약속서 판 1)
// 송장 하나 = 요청 하나: 송장 스캔 → 그 송장의 구성(상품·수량·지금 값) 표시 → 박스·운반 고르기 → 사진 0~5장(선택) → 요청.
// 단품 요청(약속서 판 4): [상품검색]에서 들어오면 송장 없이 그 상품 1개(구성 SKU:1)로 같은 흐름.
// 요청은 MOPS 요청함에서 대표가 승인해야 포장 매칭 기록에 반영된다(바로 바뀌지 않음).
// READY 가 false 이면 서버를 부르지 않는다(연결 전 잠금 스위치). 운영은 true.
(function () {
  'use strict';

  // TODO(약속서): Edge Function(lookup·사진·요청·내 요청) 배포가 끝나면 true 로 바꿀 것.
  const READY = true;
  // 화면 시험에서만 켜는 스위치(window.__PACKREQ_READY = true). 운영에서는 아무도 켜지 않는다.
  const ready = () => READY || window.__PACKREQ_READY === true;
  const notReady = () => new Error('준비 중');

  // 서버 연결 한곳 모음. 경로·칸 이름은 약속서(contract_112B_packing_requests.md 판 1)를 따른다.
  const PackReqApi = {
    // TODO(약속서): MOPS 약속서의 함수·경로 이름으로 바꿀 것 — packing_request_lookup 를 부르는 GET /packing_requests/lookup
    async lookupInvoice(invoiceNo) {
      if (!ready()) throw notReady();
      return UI.api.get('/packing_requests/lookup', { invoice: invoiceNo });
    },
    // TODO(약속서): MOPS 약속서의 함수·경로 이름으로 바꿀 것 — 버킷 packing-requests 에 올리고 {path} 를 돌려받음
    async uploadPhoto(jpegBase64) {
      if (!ready()) throw notReady();
      return UI.api.post('/packing_requests/photo', { image_base64: jpegBase64, media_type: 'image/jpeg' });
    },
    // TODO(약속서): MOPS 약속서의 함수·경로 이름으로 바꿀 것 — packing_request_create 를 부르는 POST /packing_requests
    async submit(req) {
      if (!ready()) throw notReady();
      return UI.api.post('/packing_requests', req);
    },
    // TODO(약속서): MOPS 약속서의 함수·경로 이름으로 바꿀 것 — packing_request_mine 를 부르는 GET /packing_requests/mine
    // 단품(약속서 판 4 4-5·4-6): 상품코드로 조회·요청. 구성은 SKU:1.
    async lookupSingle(sku) {
      if (!ready()) throw notReady();
      return UI.api.get('/packing_requests/lookup_single', { sku });
    },
    async submitSingle(req) {
      if (!ready()) throw notReady();
      return UI.api.post('/packing_requests/single', req);
    },
    async mine() {
      if (!ready()) throw notReady();
      return UI.api.get('/packing_requests/mine');
    },
  };
  window.PackReqApi = PackReqApi;   // 시험에서 바꿔 끼울 수 있게

  // 약속서 4-1 돌려주는 값 → 화면이 쓰는 모양. 칸 이름이 바뀌면 여기만 고친다.
  function mapLookup(raw) {
    const r = raw || {};
    const arr = v => (Array.isArray(v) ? v : []);
    const fr = r.family_rule;
    return {
      kind: r.kind === 'single' ? 'single' : 'invoice',
      sku: String(r.sku ?? ''),
      invoice_no: String(r.invoice_no ?? ''),
      bundle_no: String(r.bundle_no ?? ''),
      box_k: Number(r.box_k) || 0,
      box_n: Number(r.box_n) || 0,
      comp: String(r.comp ?? ''),
      items: arr(r.items).map(i => ({ sku: String(i.sku ?? ''), name: String(i.name ?? ''), qty: Number(i.qty) || 0 })),
      current: arr(r.current).map(c => ({ boxtype: String(c.boxtype ?? ''), carrier_type: String(c.carrier_type ?? ''), rows: Number(c.rows) || 0 })),
      family_rule: fr && typeof fr === 'object'
        ? { id: fr.id, name: String(fr.name ?? ''), boxtype: String(fr.boxtype ?? ''), carrier: String(fr.carrier ?? '') }
        : null,
      pending: arr(r.pending).map(p => ({
        id: p.id, kind: p.kind === 'single' ? 'single' : 'invoice', want_boxtype: String(p.want_boxtype ?? ''), want_carrier: String(p.want_carrier ?? ''),
        requested_by_name: String(p.requested_by_name ?? ''), created_at: p.created_at || '',
      })),
      notes: arr(r.notes).map(String).filter(Boolean),
    };
  }

  const MAX_PHOTOS = 5;
  const MAX_NOTE = 300;
  // 서버 규칙과 같은 값(items.js 와 같은 규칙을 옮겨 둠): 포장타입에 따라 운반상자가 정해진다.
  const FORCED_CARRIER = { '이형': '별도', 'N.P': '' };
  const STATUS_LABEL = { pending: '대기', approved: '승인', rejected: '거절', stale: '무효' };
  const STATUS_TONE = { pending: 'warn', approved: 'ok', rejected: 'danger', stale: 'muted' };

  const state = {
    root: null,
    code: '',            // 상품검색에서 넘어온 상품 코드
    discontinued: false, // 단종 상품이면 경고만(요청은 막지 않음)
    kind: 'invoice',     // 'invoice' 송장으로 주문 구성 요청 | 'single' 단품(상품 1개) 요청
    phase: 'idle',       // 'idle' | 'loading' | 'ready' | 'error'
    error: '',
    comp: null,          // mapLookup 결과
    seq: 0,
    options: null,       // {boxtypes, carrier_types}
    box: '',
    carrier: '',
    carrierPrev: null,   // 잠그기 전 고른 운반(잠금 풀면 되돌림)
    photos: [],          // [{file, url}]
    note: '',
    mine: null,          // null = 아직 안 불러옴
    mineError: '',
  };

  const esc = v => UI.esc(v);
  const $ = sel => state.root.querySelector(sel);
  const carrierLabel = v => (v ? v : '없음');
  const isForced = box => Object.prototype.hasOwnProperty.call(FORCED_CARRIER, box);
  // 서버가 하는 운반 보정(약속서 4-2): 이형 → 별도, N.P → 없음, 그 밖의 박스에 별도 → 없음.
  function effectiveCarrier(box, carrier) {
    if (isForced(box)) return FORCED_CARRIER[box];
    return carrier === '별도' ? '' : carrier;
  }

  function fmtTime(v) {
    if (!v) return '';
    try { return UI.fmtDateTime(v); } catch (_) { return String(v); }
  }

  /* ---------- styles ---------- */
  const STYLE_ID = 'tab-packreq-style';
  const CSS = `
.tab-packreq [hidden]{ display: none !important; }
.tab-packreq .pr-step{ margin: 0 0 12px; padding: 12px; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; min-width: 0; }
.tab-packreq .pr-step h3{ margin: 0 0 8px; font-size: 15px; }
.tab-packreq .pr-inv{ display: flex; gap: 6px; flex-wrap: wrap; min-width: 0; }
.tab-packreq .pr-inv input{ flex: 1 1 180px; min-width: 0; height: 40px; padding: 0 10px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 16px; }
.tab-packreq .pr-inv button{ flex: 0 0 auto; min-height: 40px; }
.tab-packreq .pr-from{ margin: 8px 0 0; font-size: 13px; color: #475569; }
.tab-packreq .pr-guide{ margin: 0 0 12px; padding: 10px 12px; border: 1px solid #fde68a; border-radius: 12px; background: #fffbeb; color: #78350f; font-size: 13px; line-height: 1.5; }
.tab-packreq .pr-guide ul{ margin: 4px 0 0; padding-left: 18px; }
.tab-packreq .pr-meta{ margin: 0 0 8px; font-size: 12px; color: #64748b; overflow-wrap: anywhere; }
.tab-packreq .pr-items{ margin: 0 0 8px; padding: 0; list-style: none; display: grid; gap: 4px; }
.tab-packreq .pr-items li{ display: flex; gap: 8px; align-items: baseline; min-width: 0; font-size: 14px; }
.tab-packreq .pr-items li.is-mine{ font-weight: 700; color: #0369a1; }
.tab-packreq .pr-sku{ flex: 0 0 auto; font-family: ui-monospace, monospace; font-size: 13px; }
.tab-packreq .pr-name{ flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.tab-packreq .pr-qty{ flex: 0 0 auto; font-weight: 700; }
.tab-packreq .pr-cur{ display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 13px; }
.tab-packreq .pr-box{ margin-top: 8px; padding: 8px 10px; border-radius: 10px; font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
.tab-packreq .pr-rule{ background: #fef3c7; color: #78350f; }
.tab-packreq .pr-pending{ background: #e0f2fe; color: #075985; }
.tab-packreq .pr-notes{ background: #f1f5f9; color: #334155; }
.tab-packreq .pr-box ul{ margin: 2px 0 0; padding-left: 18px; }
.tab-packreq .pr-photos{ display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; margin: 0 0 8px; }
.tab-packreq .pr-photo{ position: relative; aspect-ratio: 1 / 1; border-radius: 10px; overflow: hidden; background: #f1f5f9; }
.tab-packreq .pr-photo img{ width: 100%; height: 100%; object-fit: cover; display: block; }
.tab-packreq .pr-photo button{ position: absolute; top: 4px; right: 4px; min-height: 28px; padding: 0 8px; font-size: 12px; }
.tab-packreq .pr-count{ font-size: 12px; color: #64748b; text-align: right; }
.tab-packreq .pr-count.is-over{ color: #b91c1c; font-weight: 700; }
.tab-packreq .pr-hint{ margin: 0; font-size: 12px; font-weight: 400; color: #64748b; }
.tab-packreq .pr-why{ margin: 8px 0 0; font-size: 13px; color: #b91c1c; }
.tab-packreq .pr-wait{ margin: 8px 0 0; font-size: 13px; font-weight: 700; color: #92400e; }
.tab-packreq .pr-send{ width: 100%; margin-top: 10px; min-height: 44px; }
.tab-packreq .pr-mine{ margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
.tab-packreq .pr-mine li{ padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 13px; min-width: 0; overflow-wrap: anywhere; }
.tab-packreq .pr-single{ margin: 0; font-size: 14px; line-height: 1.5; overflow-wrap: anywhere; }
.tab-packreq .pr-switch{ margin-top: 8px; max-width: 100%; white-space: normal; height: auto; text-align: left; line-height: 1.4; padding-top: 6px; padding-bottom: 6px; }
.tab-packreq .pr-warn{ margin: 8px 0 0; padding: 8px 10px; border-radius: 10px; background: #fee2e2; color: #991b1b; font-size: 13px; }
.tab-packreq .pr-irr{ margin: 8px 0 0; font-size: 13px; color: #92400e; }
.tab-packreq .pr-mine .pr-reason{ display: block; margin-top: 2px; color: #64748b; }
`;

  /* ---------- render ---------- */
  function guideHtml() {
    return `
      <div class="pr-guide" role="note">
        <b>알아 두세요</b>
        <ul>
          <li>상품군 규칙이 걸린 구성은 승인돼도 규칙이 먼저 적용됩니다</li>
          <li>상품검색에서 온 요청은 <b>그 상품 1개만</b> 담을 때의 포장(단품)입니다. 여러 상품·여러 개가 든 주문은 송장으로 요청하세요</li>
          <li>이미 출력한 송장에는 반영되지 않습니다</li>
          <li>승인 뒤 반영까지 최대 10분</li>
        </ul>
      </div>`;
  }

  function currentHtml(c) {
    if (!c.current.length) return UI.chip('저장 값 없음(출고 때 자동 판정)', 'muted');
    const parts = c.current.map(v => `<span>${esc(v.boxtype || '미지정')} · ${esc(carrierLabel(v.carrier_type))}${
      c.current.length > 1 ? ` <small>(${esc(UI.num(v.rows))}줄)</small>` : ''}</span>`);
    return (c.current.length > 1 ? UI.chip('값 갈림', 'warn') : '') + parts.join('<span aria-hidden="true">/</span>');
  }

  function compHtml(c) {
    const box = c.box_n > 1 ? ` · 상자 ${c.box_k}/${c.box_n}` : '';
    const rule = c.family_rule ? `
      <div class="pr-box pr-rule" data-role="rule">상품군 규칙 <b>${esc(c.family_rule.name || '')}</b>: ${esc(c.family_rule.boxtype || '-')} · ${esc(carrierLabel(c.family_rule.carrier))}
        — 승인돼도 이 규칙이 먼저 적용되어 판정이 안 바뀔 수 있습니다.</div>` : '';
    const pending = c.pending.length ? `
      <div class="pr-box pr-pending" data-role="pending">이미 대기 중인 요청
        <ul>${c.pending.map(p => `<li>${c.kind === 'single' && p.kind === 'invoice' ? '(송장 요청) ' : ''}${esc(p.requested_by_name || '누군가')} · ${esc(p.want_boxtype || '-')} · ${esc(carrierLabel(p.want_carrier))}${
          p.created_at ? ` · ${esc(fmtTime(p.created_at))}` : ''}</li>`).join('')}</ul></div>` : '';
    const notes = c.notes.length ? `
      <div class="pr-box pr-notes" data-role="notes"><ul>${c.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : '';
    return `
      <section class="pr-step" data-step="comp">
        <h3>2. ${c.kind === 'single' ? '단품 구성' : '송장 구성'}</h3>
        <p class="pr-meta">${c.kind === 'single'
          ? `단품 · 상품 ${esc(c.sku)} 1개 (송장 없음)`
          : `송장 ${esc(c.invoice_no)}${c.bundle_no ? ` · 묶음 ${esc(c.bundle_no)}` : ''}${esc(box)}`}</p>
        <ul class="pr-items">${c.items.map(i => `
          <li${state.code && i.sku === state.code ? ' class="is-mine"' : ''}><span class="pr-sku">${esc(i.sku)}</span><span class="pr-name">${esc(i.name)}</span><span class="pr-qty">${esc(UI.num(i.qty))}개</span></li>`).join('')}
        </ul>
        <div class="pr-cur" data-role="current"><b>지금 값</b> ${currentHtml(c)}</div>
        ${rule}${pending}${notes}
      </section>`;
  }

  function optionsHtml(values, current, labelOf) {
    return values.map(v => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(labelOf(v))}</option>`).join('');
  }

  function formHtml() {
    const opts = state.options || { boxtypes: [], carrier_types: [''] };
    const boxes = [''].concat(opts.boxtypes.filter(v => v !== ''));
    const carriers = opts.carrier_types.slice();
    if (!carriers.includes('')) carriers.unshift('');
    const locked = isForced(state.box);
    return `
      <section class="pr-step" data-step="want">
        <h3>3. 바꿀 값</h3>
        <div class="form-grid">
          <div class="field">
            <label for="prBox">포장타입</label>
            <select id="prBox" name="boxtype">${optionsHtml(boxes, state.box, v => v || '선택하세요')}</select>
          </div>
          <div class="field">
            <label for="prCarrier">운반상자</label>
            <select id="prCarrier" name="carrier_type"${locked ? ' disabled' : ''}>${optionsHtml(carriers, state.carrier, carrierLabel)}</select>
            <p class="pr-hint" data-hint="carrier"${locked ? '' : ' hidden'}>포장타입에 따라 자동으로 정해집니다.</p>
          </div>
        </div>
        <p class="pr-irr" data-hint="irregular"${state.box === '이형' ? '' : ' hidden'}>승인되면 이 구성은 앞으로도 이형으로 나옵니다(상품군 규칙이 걸리면 규칙이 먼저).</p>
      </section>
      <section class="pr-step" data-step="photo">
        <h3>4. 사진 (선택 · 최대 ${MAX_PHOTOS}장)</h3>
        <div class="pr-photos" data-role="photos"></div>
        <input type="file" accept="image/*" capture="environment" multiple hidden data-role="photo-input" />
        <button type="button" class="btn-ghost" data-act="photo-add">📷 사진 추가</button>
      </section>
      <section class="pr-step" data-step="note">
        <div class="field">
          <label for="prNote">메모 (선택)</label>
          <textarea id="prNote" name="note" maxlength="${MAX_NOTE}" rows="3" placeholder="예: 249번에 안 들어가서 275번으로 포장함">${esc(state.note)}</textarea>
          <div class="pr-count" data-role="note-count"></div>
        </div>
        <p class="pr-why" data-role="why" hidden></p>
        <p class="pr-wait" data-role="wait"${ready() ? ' hidden' : ''}>MOPS 승인 연결 준비 중</p>
        <button type="button" class="btn-primary pr-send" data-act="send" disabled>요청 보내기</button>
      </section>`;
  }

  function photosHtml() {
    return state.photos.map((p, i) => `
      <div class="pr-photo"><img src="${esc(p.url)}" alt="사진 ${i + 1}" />
        <button type="button" class="btn-sm" data-act="photo-del" data-idx="${i}" aria-label="사진 ${i + 1} 빼기">빼기</button></div>`).join('');
  }

  function mineHtml() {
    let body;
    if (!ready()) body = '<p class="empty">MOPS 승인 연결 준비 중</p>';
    else if (state.mineError) body = `<p class="empty">${esc(state.mineError)}</p>`;
    else if (state.mine === null) body = '<p class="empty">불러오는 중…</p>';
    else if (!state.mine.length) body = '<p class="empty">보낸 요청이 없습니다.</p>';
    else {
      body = `<ul class="pr-mine">${state.mine.map(m => {
        const st = String(m.status || '');
        const items = Array.isArray(m.items) ? m.items.map(i => `${i.sku}×${i.qty}`).join(', ') : '';
        const reason = (st === 'rejected' || st === 'stale') && m.decided_reason ? `<span class="pr-reason">사유: ${esc(m.decided_reason)}</span>` : '';
        return `<li data-id="${esc(m.id)}">${UI.chip(STATUS_LABEL[st] || st || '-', STATUS_TONE[st] || 'muted')}
          ${m.kind === 'single' ? `단품 ${esc(Array.isArray(m.items) && m.items[0] ? (m.items[0].name || m.items[0].sku || '') : '')}` : `송장 ${esc(m.invoice_no || '')}`} · ${esc(m.want_boxtype || '-')} · ${esc(carrierLabel(m.want_carrier || ''))}
          <span class="pr-reason">${esc(items)}${m.created_at ? ` · ${esc(fmtTime(m.created_at))}` : ''}</span>${reason}</li>`;
      }).join('')}</ul>`;
    }
    return `<h3>내 요청</h3>${body}`;
  }

  function render() {
    const body = $('.pr-body');
    if (!body) return;
    let html = '';
    if (state.phase === 'loading') html = `<p class="empty">${state.kind === 'single' ? '상품을' : '송장을'} 조회하는 중…</p>`;
    else if (state.phase === 'error') html = `<p class="empty" data-role="error">${esc(state.error)}</p>`;
    else if (state.phase === 'ready' && state.comp) html = compHtml(state.comp) + formHtml();
    body.innerHTML = html;
    renderStep1();
    renderPhotos();
    renderMine();
  }

  // 1단계: 송장 요청이면 송장 입력, 단품 요청이면 상품 안내 + [송장으로 요청하기]
  function renderStep1() {
    const single = state.kind === 'single';
    const c = state.comp;
    const codeName = single && c && c.items[0] ? c.items[0].name : '';
    const inv = $('[data-role="inv-box"]');
    const one = $('[data-role="single-box"]');
    const title = $('[data-role="step1-title"]');
    if (title) title.textContent = single ? '1. 단품 (이 상품 1개)' : '1. 송장';
    if (inv) inv.hidden = single;
    if (one) {
      one.hidden = !single;
      one.innerHTML = single ? `
        <p class="pr-single">상품 <b>${esc(state.code)}</b>${codeName ? ` ${esc(codeName)}` : ''} — <b>1개만</b> 담을 때의 포장을 바꿉니다.</p>
        ${state.discontinued ? '<p class="pr-warn" data-role="discontinued">단종 상품입니다. 그래도 요청할 수 있습니다.</p>' : ''}
        <button type="button" class="btn-ghost btn-sm pr-switch" data-act="to-invoice">여러 개·다른 상품과 함께 든 주문이면 송장으로 요청하기</button>` : '';
    }
    const from = $('[data-role="from"]');
    if (from) {
      const show = !single && !!state.code;
      from.hidden = !show;
      from.textContent = show ? `상품 ${state.code}이(가) 든 송장을 찍거나 입력해 주세요.` : '';
    }
  }

  function renderPhotos() {
    const box = $('[data-role="photos"]');
    if (!box) return;
    box.innerHTML = photosHtml();
    const add = $('[data-act="photo-add"]');
    if (add) {
      add.disabled = state.photos.length >= MAX_PHOTOS;
      add.textContent = state.photos.length ? `📷 사진 추가 (${state.photos.length}/${MAX_PHOTOS})` : '📷 사진 추가';
    }
    syncSend();
  }

  function renderMine() {
    const el = $('[data-role="mine"]');
    if (el) el.innerHTML = mineHtml();
  }

  // 보낼 수 없는 이유(없으면 '')
  function blockReason() {
    const c = state.comp;
    if (!c) return '송장을 먼저 조회하세요';
    if (!state.box) return '포장타입을 선택하세요';
    if (state.photos.length > MAX_PHOTOS) return `사진은 ${MAX_PHOTOS}장까지입니다`;
    if (state.note.length > MAX_NOTE) return `메모는 ${MAX_NOTE}자까지입니다`;
    if (c.current.length === 1) {
      const cur = c.current[0];
      if (cur.boxtype === state.box && cur.carrier_type === effectiveCarrier(state.box, state.carrier)) return '지금 저장 값과 같습니다';
    }
    return '';
  }

  function syncSend() {
    const btn = $('[data-act="send"]');
    if (!btn) return;
    const why = blockReason();
    const whyEl = $('[data-role="why"]');
    if (whyEl) { whyEl.textContent = why; whyEl.hidden = !why; }
    const cnt = $('[data-role="note-count"]');
    if (cnt) { cnt.textContent = `${state.note.length}/${MAX_NOTE}`; cnt.classList.toggle('is-over', state.note.length > MAX_NOTE); }
    if (btn.dataset.busy !== '1') btn.disabled = !!why || !ready();
  }

  function applyCarrierRule() {
    const sel = $('#prCarrier');
    const hint = $('[data-hint="carrier"]');
    const forced = isForced(state.box);
    if (forced) {
      if (sel && !sel.disabled) state.carrierPrev = state.carrier;
      state.carrier = FORCED_CARRIER[state.box];
    } else if (sel && sel.disabled && state.carrierPrev !== null) {
      state.carrier = state.carrierPrev;
      state.carrierPrev = null;
    }
    if (sel) { sel.value = state.carrier; sel.disabled = forced; }
    if (hint) hint.hidden = !forced;
    const irr = $('[data-hint="irregular"]');
    if (irr) irr.hidden = state.box !== '이형';
  }

  /* ---------- data ---------- */
  function loadOptions() {
    if (state.options) return Promise.resolve(state.options);
    return UI.api.get('/item_options').then(data => {
      state.options = {
        boxtypes: Array.isArray(data && data.boxtypes) ? data.boxtypes.map(v => v ?? '') : [],
        carrier_types: Array.isArray(data && data.carrier_types) ? data.carrier_types.map(v => v ?? '') : [''],
      };
      return state.options;
    });
  }

  function clearPhotos() {
    for (const p of state.photos) { try { URL.revokeObjectURL(p.url); } catch (_) {} }
    state.photos = [];
  }

  function resetForm(comp) {
    clearPhotos();
    state.comp = comp;
    state.note = '';
    state.carrierPrev = null;
    // 지금 값이 하나면 그 값에서 시작한다(바꿀 것만 고르면 되게).
    const one = comp && comp.current.length === 1 ? comp.current[0] : null;
    state.box = one ? one.boxtype : '';
    state.carrier = one ? one.carrier_type : '';
  }

  function normInvoice(v) { return String(v ?? '').replace(/[\s-]/g, ''); }

  async function lookup(button) {
    const input = $('#prInvoice');
    const inv = normInvoice(input && input.value);
    if (!inv) { UI.toast('송장번호를 넣어 주세요', 'error'); if (input) input.focus(); return; }
    const seq = ++state.seq;
    state.phase = 'loading';
    resetForm(null);
    render();
    await UI.busy(button, async () => {
      try {
        const [raw] = await Promise.all([PackReqApi.lookupInvoice(inv), loadOptions()]);
        if (seq !== state.seq) return;
        resetForm(mapLookup(raw));
        state.phase = 'ready';
      } catch (err) {
        if (seq !== state.seq) return;
        state.phase = 'error';
        state.error = (err && err.message) || '송장을 조회하지 못했습니다.';
      }
      render();
      if (state.phase === 'ready') applyCarrierRule();
      syncSend();
    });
  }

  async function lookupSingle() {
    const sku = state.code;
    if (!sku) return;
    const seq = ++state.seq;
    state.phase = 'loading';
    resetForm(null);
    render();
    try {
      const [raw] = await Promise.all([PackReqApi.lookupSingle(sku), loadOptions()]);
      if (seq !== state.seq) return;
      const comp = mapLookup(raw);
      comp.kind = 'single';
      if (!comp.sku) comp.sku = sku;
      resetForm(comp);
      state.phase = 'ready';
    } catch (err) {
      if (seq !== state.seq) return;
      state.phase = 'error';
      state.error = (err && err.message) || '상품을 조회하지 못했습니다.';
    }
    render();
    if (state.phase === 'ready') applyCarrierRule();
    syncSend();
  }

  async function loadMine() {
    if (!ready()) { renderMine(); return; }
    try {
      const res = await PackReqApi.mine();
      state.mine = Array.isArray(res) ? res : (Array.isArray(res && res.items) ? res.items : []);
      state.mineError = '';
    } catch (err) {
      state.mineError = (err && err.message) || '내 요청을 불러오지 못했습니다.';
    }
    renderMine();
  }

  // 글자 묶음들에서 송장번호(숫자 10~15자리)를 고른다.
  // 0으로 시작하는 번호는 전화번호(010·0507·02…)라서 뺀다. 라벨에 여러 번 찍힌 번호(송장번호는 보통 2번)를 먼저,
  // 같으면 먼저 나온 것을 고른다.
  function pickInvoice(texts) {
    const seen = new Map();   // 번호 → {count, order}
    for (const t of texts || []) {
      for (const m of String(t ?? '').match(/\d[\d\s-]{8,}\d/g) || []) {
        const d = m.replace(/[\s-]/g, '');
        if (d.length < 10 || d.length > 15 || d.startsWith('0')) continue;
        const hit = seen.get(d);
        if (hit) hit.count++;
        else seen.set(d, { count: 1, order: seen.size });
      }
    }
    let best = '';
    let top = null;
    for (const [d, v] of seen) {
      if (!top || v.count > top.count || (v.count === top.count && v.order < top.order)) { best = d; top = v; }
    }
    return best;
  }

  const BARCODE_FORMATS = ['code_128', 'code_39', 'code_93', 'itf', 'codabar', 'ean_13'];

  // 폰 브라우저에 든 바코드 읽기(BarcodeDetector)로 라벨의 바코드를 읽는다. 서버·AI를 안 거친다.
  // 지원하지 않는 폰(아이폰 사파리 등)이거나 못 읽으면 '' — 그때는 글자 읽기로 넘어간다.
  async function barcodeInvoice(file) {
    const Detector = window.BarcodeDetector;
    if (typeof Detector !== 'function') return '';
    let image = null;
    try {
      let formats = BARCODE_FORMATS;
      if (typeof Detector.getSupportedFormats === 'function') {
        const supported = await Detector.getSupportedFormats();
        formats = BARCODE_FORMATS.filter(f => supported.includes(f));
        if (!formats.length) return '';
      }
      image = typeof createImageBitmap === 'function'
        ? await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file))
        : file;
      const found = await new Detector({ formats }).detect(image);
      return pickInvoice((found || []).map(b => b && b.rawValue));
    } catch (_) {
      return '';
    } finally {
      if (image && typeof image.close === 'function') image.close();
    }
  }

  // 바코드를 못 읽었을 때만: 사진을 서버 글자 읽기에 한 번 보낸다(상품 코드 읽기와 같은 길, 돌려 읽기는 안 함).
  async function textInvoice(file) {
    const image = await window.Scan.shrink(file);
    const res = await UI.api.post('/scan_code', { image_base64: image.image_base64, media_type: image.media_type });
    const texts = [];
    for (const c of (Array.isArray(res && res.candidates) ? res.candidates : [])) if (c && c.text) texts.push(c.text);
    for (const t of (Array.isArray(res && res.raw) ? res.raw : [])) if (t) texts.push(t);
    return pickInvoice(texts);
  }

  async function scanInvoice(button) {
    if (!window.Scan) { UI.toast('사진 읽기를 불러오지 못했습니다. 새로고침해 주세요.', 'error'); return; }
    const file = await window.Scan.pick();
    if (!file) return;
    const inv = await UI.busy(button, async () => {
      try {
        return (await barcodeInvoice(file)) || (await textInvoice(file));
      } catch (err) {
        if (!err || err.code !== 'AUTH_REQUIRED') UI.toast((err && err.message) || '사진을 읽지 못했습니다.', 'error');
        return null;
      }
    });
    if (inv === null || inv === undefined) return;
    if (!inv) { UI.toast('송장번호를 찾지 못했습니다. 바코드가 잘 보이게 다시 찍거나 직접 넣어 주세요', 'error'); return; }
    $('#prInvoice').value = inv;
    lookup($('[data-act="lookup"]'));
  }

  // 화면 시험용(번호 고르기 규칙만 밖에서 확인한다)
  window.__PACKREQ_PICK = pickInvoice;

  function addPhotos(files) {
    const list = Array.from(files || []).filter(f => f && (!f.type || f.type.startsWith('image/')));
    const room = MAX_PHOTOS - state.photos.length;
    if (list.length > room) UI.toast(`사진은 ${MAX_PHOTOS}장까지입니다`, 'error');
    for (const file of list.slice(0, Math.max(0, room))) state.photos.push({ file, url: URL.createObjectURL(file) });
    renderPhotos();
  }

  async function send(button) {
    if (blockReason() || !ready()) { syncSend(); return; }
    const c = state.comp;
    const single = c.kind === 'single';
    const invoice = c.invoice_no;
    const sku = c.sku || state.code;
    const res = await UI.busy(button, async () => {
      const paths = [];
      for (const p of state.photos) {
        const img = await window.Scan.shrink(p.file);
        const up = await PackReqApi.uploadPhoto(img.image_base64);
        if (!up || !up.path) throw new Error('사진을 올리지 못했습니다.');
        paths.push(up.path);
      }
      const body = {
        boxtype: state.box,
        carrier_type: effectiveCarrier(state.box, state.carrier),
        photo_paths: paths,
        note: state.note.trim(),
      };
      return single ? PackReqApi.submitSingle({ sku, ...body }) : PackReqApi.submit({ invoice_no: invoice, ...body });
    });
    if (res === undefined) { syncSend(); return; }   // 오류는 UI.busy 가 토스트로 알림
    const hadPhotos = state.photos.length > 0;
    if (res && res.duplicate) {
      // 단품 요청이 같은 상품 1개짜리 송장 요청과 합쳐지면 kind 가 invoice 로 온다(id·kind 가 null 일 수도 있음 — 글만 고른다).
      const head = single && res.kind === 'invoice' ? '같은 상품의 송장 요청이 이미 대기 중입니다' : '같은 요청이 이미 대기 중입니다';
      UI.toast(hadPhotos ? `${head} — 이번 사진은 붙지 않았습니다` : head, 'info');
    } else {
      UI.toast('요청을 보냈습니다. MOPS 승인 뒤 반영됩니다', 'ok');
    }
    state.phase = 'idle';
    resetForm(null);
    const input = $('#prInvoice');
    if (input) input.value = '';
    render();
    loadMine();
    if (single) lookupSingle();   // 대기 요청이 보이게 다시 조회
  }

  /* ---------- events ---------- */
  function onClick(ev) {
    const el = ev.target.closest('[data-act]');
    if (!el || !state.root.contains(el)) return;
    const act = el.dataset.act;
    if (act === 'lookup') lookup(el);
    else if (act === 'scan') scanInvoice(el);
    else if (act === 'to-invoice') {
      state.kind = 'invoice';
      state.seq++;
      state.phase = 'idle';
      resetForm(null);
      render();
      const input = $('#prInvoice');
      if (input) input.focus();
    }
    else if (act === 'photo-add') { const inp = $('[data-role="photo-input"]'); if (inp) { inp.value = ''; inp.click(); } }
    else if (act === 'photo-del') {
      const p = state.photos.splice(Number(el.dataset.idx), 1)[0];
      if (p) { try { URL.revokeObjectURL(p.url); } catch (_) {} }
      renderPhotos();
    } else if (act === 'send') send(el);
  }

  function onChange(ev) {
    const t = ev.target;
    if (t.matches('[data-role="photo-input"]')) { addPhotos(t.files); return; }
    if (t.id === 'prBox') { state.box = t.value; applyCarrierRule(); syncSend(); return; }
    if (t.id === 'prCarrier') { state.carrier = t.value; syncSend(); }
  }

  function onInput(ev) {
    if (ev.target.id === 'prNote') { state.note = ev.target.value; syncSend(); }
  }

  function onKeydown(ev) {
    if (ev.key === 'Enter' && !ev.isComposing && ev.target.id === 'prInvoice') {
      ev.preventDefault();
      lookup($('[data-act="lookup"]'));
    }
  }

  /* ---------- lifecycle ---------- */
  function mount(root) {
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.append(style);
    }
    state.root = root;
    root.classList.add('tab-packreq');
    root.innerHTML = `
      <div class="view-head"><h2>포장 변경 요청</h2></div>
      <div class="view-body">
        ${guideHtml()}
        <section class="pr-step" data-step="invoice">
          <h3 data-role="step1-title">1. 송장</h3>
          <div class="pr-single-box" data-role="single-box" hidden></div>
          <div class="pr-inv" data-role="inv-box">
            <input id="prInvoice" type="text" inputmode="numeric" enterkeyhint="search" autocomplete="off" placeholder="송장번호 (숫자 10~15자리)" aria-label="송장번호" />
            <button type="button" class="btn-sm" data-act="scan" title="사진으로 읽기" aria-label="사진으로 읽기">📷 사진으로 읽기</button>
            <button type="button" class="btn-primary" data-act="lookup">조회</button>
          </div>
          <p class="pr-from" data-role="from" hidden></p>
        </section>
        <div class="pr-body"></div>
        <section class="pr-step" data-role="mine"></section>
      </div>`;
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKeydown);
    render();
  }

  function onShow(params) {
    const p = params || {};
    const code = p.code ? String(p.code) : '';
    const fresh = code !== state.code || (code && state.kind !== 'single');
    state.code = code;
    state.discontinued = String(p.dis ?? '') === '1';
    // 상품검색에서 왔으면 단품 요청, 탭을 바로 열었으면 송장 요청
    if (code) {
      state.kind = 'single';
      if (fresh || state.phase !== 'ready') { lookupSingle(); }
      else render();
    } else {
      if (state.kind === 'single') { state.kind = 'invoice'; state.phase = 'idle'; resetForm(null); }
      render();
    }
    if (state.mine === null || state.mineError) loadMine();
    const input = $('#prInvoice');
    if (input && state.kind === 'invoice' && state.phase !== 'ready') input.focus();
  }

  function onHide() {
    state.seq++;   // 진행 중이던 조회 결과는 버린다
    if (state.phase === 'loading') { state.phase = 'idle'; }
  }

  Shell.register({ id: 'packreq', label: '포장변경요청', mount, onShow, onHide });
})();
