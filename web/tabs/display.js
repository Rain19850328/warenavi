// tabs/display.js — 진열보충 탭
// 스토리지렉에서 꺼내 진열 위치를 채워 달라는 요청 목록.
// 렉 앞에 한 번 서서 그 위치의 상품을 모두 꺼낼 수 있도록, 가져올 곳(스토리지렉 위치)별로 묶어 보여 준다.
// 가져올 곳과 수량을 고르고 완료하면 그 위치 재고가 차감된다. 되돌리면 같은 위치에 다시 채운다.
(function () {
  'use strict';

  const STYLE_ID = 'tab-display-style';
  const CSS = `
.tab-display .dp-toolbar .seg{ flex: 1 1 100%; }
.tab-display .dp-cnt{ margin-left: 4px; font-weight: 500; opacity: .75; }
.tab-display .dp-summary{ margin: 0 0 8px; font-size: 12px; color: #64748b; }
.tab-display .dp-top{ display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.tab-display .dp-name{
  appearance: none; display: block; width: 100%; margin-top: 6px; padding: 0;
  border: 0; background: none; cursor: pointer; text-align: left; font-family: inherit;
}
.tab-display .dp-stock{ display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; margin-top: 8px; font-size: 13px; color: #64748b; }
.tab-display .dp-stock__title{ font-weight: 700; color: #334155; }
.tab-display .dp-stock b{ margin-left: 4px; font-size: 16px; color: #0f172a; }
.tab-display .dp-total{ display: flex; flex-direction: column; align-items: flex-end; min-width: 64px; line-height: 1.1; }
.tab-display .dp-total__label{ font-size: 12px; font-weight: 600; color: #64748b; }
.tab-display .dp-total__num{ font-size: 30px; font-weight: 800; color: #0f172a; }
.tab-display .dp-total__num.is-zero{ color: #b91c1c; }
.tab-display .dp-group{
  display: flex; align-items: baseline; gap: 8px; margin: 18px 0 6px; padding: 4px 0 4px 10px;
  border-left: 5px solid #0f172a; color: #0f172a; font-size: 18px; font-weight: 800; letter-spacing: .3px;
}
.tab-display .dp-summary + .dp-group{ margin-top: 0; }
.tab-display .dp-group span{ font-size: 12px; font-weight: 600; color: #64748b; }
.tab-display .dp-group--plain{ border-left-color: #cbd5e1; color: #64748b; font-size: 15px; }
.tab-display .dp-loc{ margin-right: 2px; font-size: 16px; font-weight: 800; color: #0f172a; }
.tab-display .dp-racks{ display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
.tab-display .dp-rack{
  appearance: none; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 10px;
  border: 1px solid #bae6fd; border-radius: 10px; background: #e0f2fe; color: #075985;
  font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
}
.tab-display .dp-rack b{ font-size: 14px; color: #0369a1; }
.tab-display .dp-rack.is-active{ background: #0ea5e9; border-color: #0284c7; color: #fff; }
.tab-display .dp-rack.is-active b{ color: #fff; }
.tab-display .dp-take{
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  margin-top: 8px; padding: 10px 12px; border: 1px solid #bae6fd; border-radius: 12px; background: #f0f9ff;
  font-size: 13px; font-weight: 600; color: #334155;
}
.tab-display .dp-take label{ display: inline-flex; align-items: center; gap: 8px; min-height: 40px; }
.tab-display .dp-take input[type="checkbox"]{ width: 20px; height: 20px; }
.tab-display .dp-take input[type="text"]{
  width: 84px; height: 40px; padding: 0 8px; border: 1px solid #cbd5e1; border-radius: 10px;
  background: #fff; color: #0f172a; font: inherit; font-size: 16px; text-align: right;
}
.tab-display .dp-take input[type="text"]:focus{ outline: none; border-color: #38bdf8; box-shadow: 0 0 0 3px rgba(56,189,248,.25); }
.tab-display .dp-take .btn-sm{ min-height: 40px; }
.tab-display .dp-taken{
  margin-top: 6px; padding: 6px 8px; border-radius: 8px;
  background: #ecfdf5; border: 1px solid #a7f3d0; font-size: 13px; font-weight: 600; color: #065f46;
}
.tab-display .dp-note{
  margin-top: 6px; padding: 6px 8px; border-radius: 8px;
  background: #f1f5f9; font-size: 13px; line-height: 1.4; color: #334155; word-break: break-word;
}
.tab-display .dp-reqs{
  margin-top: 6px; padding: 6px 8px; border-radius: 8px; min-width: 0;
  background: #f1f5f9; font-size: 13px; line-height: 1.4; color: #334155; overflow-wrap: anywhere;
}
.tab-display .dp-reqs__title{ font-size: 12px; font-weight: 700; color: #64748b; }
.tab-display .dp-reqs ul{ margin: 0; padding: 0; list-style: none; }
.tab-display .dp-reqs li{ min-width: 0; padding: 4px 0; }
.tab-display .dp-reqs li + li{ border-top: 1px solid #e2e8f0; }
.tab-display .dp-reqs li:last-child{ padding-bottom: 0; }
.tab-display .dp-reqs__who{ margin-right: 4px; font-size: 12px; color: #64748b; }
.tab-display .dp-reqs__note{ font-weight: 600; color: #0f172a; }
.tab-display .dp-head{ display: flex; align-items: flex-start; gap: 8px 12px; }
.tab-display .dp-head__main{ flex: 1 1 0; min-width: 0; }
.tab-display .dp-head .wl-side{ max-width: 96px; }
.tab-display .wl-row.is-done{ opacity: 1; }
.tab-display .wl-row.is-done .dp-head, .tab-display .wl-row.is-done .dp-stock, .tab-display .wl-row.is-done .dp-racks,
.tab-display .wl-row.is-done .dp-reqs, .tab-display .wl-row.is-done .dp-note, .tab-display .wl-row.is-done .wl-meta{ opacity: .55; }
.tab-display .dp-done-who{ font-weight: 500; color: #047857; white-space: nowrap; }
.tab-display .dp-zone{
  margin: 26px 0 2px; padding: 0 2px 6px; border-bottom: 3px solid #0f172a;
  font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: .3px;
}
.tab-display .dp-summary + .dp-zone{ margin-top: 4px; }
.tab-display .wl-actions .dp-act-main{ flex: 1 1 120px; min-height: 40px; font-size: 15px; }
.tab-display .dp-state{ display: grid; justify-items: center; gap: 4px; padding-bottom: 20px; }
@media (min-width: 640px){
  .tab-display .dp-toolbar .seg{ flex: 0 1 auto; }
}`;

  const STATUS_OPTS = [['all', '전체'], ['open', '미완료'], ['done', '완료']];
  const SOURCE_LABEL = {
    item: ['상품검색 요청', 'info'],
    irregular: ['이형포장 요청', 'info'],
  };

  const state = {
    root: null,
    bodyEl: null,
    dateBar: null,
    date: '',
    items: [],
    index: new Map(),         // String(id) -> row
    loadedDate: null,
    phase: 'idle',            // loading | error | ready
    errorMsg: '',
    seq: 0,
    filter: 'all',
    sticky: new Set(),        // 방금 처리한 행: 필터에 안 맞아도 제자리에 둔다
    pick: new Map(),          // String(id) -> {rack, qty(입력 중인 글자)} : 고른 가져올 곳
    groupKey: new Map(),      // String(id) -> 묶음 키(가져올 렉 코드). 방금 완료한 줄이 다른 묶음으로 튀지 않게 기억해 둔다
  };

  const esc = v => UI.esc(v);

  function today() {
    try { if (typeof todayYmd === 'function') return todayYmd(); } catch (_) {}
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function isYmd(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }

  /* ---------- row helpers ---------- */
  function sourcesOf(r) {
    return Array.isArray(r.sources) && r.sources.length ? r.sources : (r.source ? [r.source] : []);
  }
  function numOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  function locText(code) {
    const s = String(code ?? '').trim();
    return !s || s === '00' ? '위치 미지정' : s;
  }
  function hasRacks(r) { return Array.isArray(r.racks) && r.racks.some(x => x && x.rack_code); }
  function rackList(r) { return Array.isArray(r.racks) ? r.racks.filter(x => x && x.rack_code) : []; }
  function rackQty(r, code) {
    const hit = rackList(r).find(x => String(x.rack_code) === String(code));
    return hit ? (numOrNull(hit.qty) ?? 0) : 0;
  }
  // 목록이 새로 왔을 때 그 위치에 재고가 더 없으면 선택을 버린다.
  function pickOf(r) {
    const id = String(r.id);
    const pick = state.pick.get(id);
    if (!pick) return null;
    if (r.status !== 'open' || rackQty(r, pick.rack) <= 0) { state.pick.delete(id); return null; }
    return pick;
  }
  function statusTone(s) {
    if (s === '안정') return 'ok';
    if (s === '주문필요') return 'warn';
    if (s === '주문완료') return 'info';
    if (s === '품절') return 'danger';
    if (s === '단종') return 'muted';
    if (String(s || '').includes('보류')) return 'warn';
    return 'muted';
  }

  // 영어(A~Z) 다음에 한글(가나다) 순(재고실사 탭과 같은 규칙).
  const cmp = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'en', { numeric: true });
  const GROUP_NONE = '(none)';   // 스토리지렉 재고 없음: 렉 묶음들 뒤
  const GROUP_DONE = '(done)';   // 완료: 맨 뒤
  // SR2·SR3 은 아래 구역. 그 밖(SR1 등)은 위 구역.
  const isLowerZone = code => /^SR[23]-/i.test(String(code || '').trim());
  // 순서: 위 구역(SR1) → 스토리지렉 재고 없음 → 아래 구역(SR2·SR3) → 완료
  const groupRank = key => (key === GROUP_DONE ? 3 : key === GROUP_NONE ? 1 : isLowerZone(key) ? 2 : 0);

  // 가져올 곳이 여러 군데면 위 구역(SR1 등) 렉 중 번호가 가장 큰 곳의 묶음에 넣는다.
  // 위 구역 렉이 없으면 아래 구역(SR2·SR3) 렉 중 가장 큰 곳. 묶음끼리는 렉 번호 내림차순.
  function rackKeyOf(r) {
    const codes = rackList(r).map(x => String(x.rack_code));
    const upper = codes.filter(c => !isLowerZone(c));
    const pool = upper.length ? upper : codes;
    return pool.length ? pool.sort(cmp)[pool.length - 1] : GROUP_NONE;
  }
  // 방금 처리한 행은 원래 묶음에 그대로 둔다(완료하면 렉 재고가 줄어 묶음이 바뀔 수 있으므로 기억해 둔 키를 쓴다).
  function groupOf(r) {
    const id = String(r.id);
    if (state.sticky.has(id)) return state.groupKey.get(id) || rackKeyOf(r);
    return r.status === 'done' ? GROUP_DONE : rackKeyOf(r);
  }
  function rememberGroups() {
    for (const r of state.items) {
      const id = String(r.id);
      if (!state.sticky.has(id) || !state.groupKey.has(id)) state.groupKey.set(id, r.status === 'done' ? GROUP_DONE : rackKeyOf(r));
    }
  }
  function groupLabel(key) {
    if (key === GROUP_DONE) return '완료';
    if (key === GROUP_NONE) return '스토리지렉 재고 없음';
    return key;
  }

  function sortRows(rows) {
    return rows.slice().sort((a, b) => {
      const ga = groupOf(a);
      const gb = groupOf(b);
      if (ga !== gb) return groupRank(ga) - groupRank(gb) || cmp(gb, ga);
      return cmp(a.location_code, b.location_code) || cmp(a.item_code, b.item_code);
    });
  }

  function isVisible(r) {
    if (state.sticky.has(String(r.id))) return true;
    return state.filter === 'all' || r.status === state.filter;
  }

  function updateCounts() {
    const c = { all: 0, open: 0, done: 0 };
    for (const r of state.items) {
      c.all++;
      if (c[r.status] !== undefined) c[r.status]++;
    }
    state.root.querySelectorAll('[data-cnt]').forEach(el => {
      el.textContent = state.phase === 'ready' ? String(c[el.dataset.cnt] ?? 0) : '';
    });
  }

  function syncToolbar() {
    state.root.querySelectorAll('[data-act="filter"]').forEach(b => b.classList.toggle('is-active', b.dataset.val === state.filter));
    updateCounts();
  }

  /* ---------- rendering ---------- */
  // 재고가 이상하면 재고실사 탭(오늘 날짜)에 이 상품을 올린다. 품절 여부는 재고실사 → 실사반영에서 정해진다.
  function stockReqHtml(r) {
    if (r.stock_requested) return UI.chip('재고실사 요청됨', 'muted');
    const urgent = !hasRacks(r) && numOrNull(r.stock_today) === 0;
    return `<button type="button" class="${urgent ? 'btn-danger' : 'btn-ghost btn-sm'}" data-act="stockreq">재고실사 요청</button>`;
  }

  // 이 카드에 쌓인 진열 요청을 한 줄씩(서버가 최신순으로 준다). 서버가 아직 안 주면 '' → 예전 두 줄을 쓴다.
  function requestsHtml(r) {
    const list = Array.isArray(r.requests) ? r.requests.filter(x => x && typeof x === 'object') : [];
    if (!list.length) return '';
    const lines = list.map((x, i) => {
      const who = [UI.fmtDateTime(x.at), String(x.name ?? '').trim()].filter(Boolean).join(' · ');
      const note = String(x.note ?? '').trim() || '진열 요청';
      return `<li>${i === 0 && list.length > 1 ? `${UI.chip('최신', 'info')} ` : ''}${
        who ? `<span class="dp-reqs__who">${esc(who)}</span> ` : ''}<span class="dp-reqs__note">${esc(note)}</span></li>`;
    }).join('');
    return `<div class="dp-reqs"><div class="dp-reqs__title">요청 ${esc(UI.num(list.length))}건</div><ul>${lines}</ul></div>`;
  }

  function rowHtml(r) {
    const id = String(r.id);
    const done = r.status === 'done';

    const chips = [];
    for (const s of sourcesOf(r)) {
      const def = SOURCE_LABEL[s];
      chips.push(UI.chip(def ? def[0] : s, def ? def[1] : 'muted'));
    }
    if (r.stock_status) chips.push(UI.chip(r.stock_status, statusTone(r.stock_status)));

    // 재고실사 탭과 같은 재고정보 표기: SR1은 수량(없으면 '없음'), SR2는 있음/없음.
    const rowQty = row => rackList(r)
      .filter(x => String(x.rack_code).toUpperCase().startsWith(`${row}-`))
      .reduce((sum, x) => sum + (Number(x.qty) || 0), 0);
    const sr1 = rowQty('SR1');
    const sr3 = rowQty('SR3');
    const stockInfo = `<div class="dp-stock"><span class="dp-stock__title">재고정보</span>
            <span>SR1:<b>${sr1 > 0 ? esc(UI.num(sr1)) : '없음'}</b></span>
            <span>SR2:<b>${rackList(r).some(x => UI.isPresenceRack(x.rack_code)) ? '있음' : '없음'}</b></span>
            ${sr3 > 0 ? `<span>SR3:<b>${esc(UI.num(sr3))}</b></span>` : ''}</div>`;

    const pick = done ? null : pickOf(r);
    let racks;
    if (!hasRacks(r)) {
      racks = `<div class="dp-racks">${UI.chip('스토리지렉 재고 없음', 'muted')}</div>`;
    } else if (done) {
      racks = `<div class="dp-racks">${UI.rackChips(r.racks)}</div>`;
    } else {
      const buttons = rackList(r).map(x => {
        const on = !!pick && String(pick.rack) === String(x.rack_code);
        return `<button type="button" class="dp-rack${on ? ' is-active' : ''}" data-act="pick-rack" data-rack="${esc(x.rack_code)}" aria-pressed="${on ? 'true' : 'false'}">${esc(x.rack_code)}<b>${UI.isPresenceRack(x.rack_code) ? '있음' : `${esc(UI.num(x.qty))}개`}</b></button>`;
      }).join('');
      // SR2는 수량을 세지 않는다. 가져올 수량 대신 '칸이 비었는지'만 받는다.
      const take = pick && UI.isPresenceRack(pick.rack)
        ? `<div class="dp-take">
             <label><input type="checkbox" data-role="take-empty"${pick.empty ? ' checked' : ''} /> 다 가져와서 이 칸이 비었음</label>
           </div>`
        : pick
        ? `<div class="dp-take">
             <label for="dpQty-${esc(id)}">가져올 수량</label>
             <input type="text" id="dpQty-${esc(id)}" data-role="take-qty" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" value="${esc(pick.qty)}" />
             <span>/ ${esc(UI.num(rackQty(r, pick.rack)))}개</span>
             <button type="button" class="btn-sm" data-act="take-all">전체</button>
           </div>`
        : '';
      racks = `<div class="dp-racks">${buttons}</div>${take}`;
    }
    const takenQty = numOrNull(r.taken_qty);
    // 완료한 사람·시각은 오른쪽 칸이 아니라 본문 초록 줄에 둔다(오른쪽 칸 폭이 완료 전후 같게).
    const doneWho = done ? [r.done_by_name, UI.fmtDateTime(r.done_at)].filter(Boolean).join(' ') : '';
    const doneSpan = doneWho ? `<span class="dp-done-who">완료 ${esc(doneWho)}</span>` : '';
    const taken = done && r.taken_rack_code && takenQty
      ? `<div class="dp-taken">가져온 곳 ${esc(r.taken_rack_code)} · ${UI.isPresenceRack(r.taken_rack_code) ? '칸 비움' : `${esc(UI.num(takenQty))}개 차감`}${doneSpan ? ` · ${doneSpan}` : ''}</div>`
      : doneSpan ? `<div class="dp-taken">${doneSpan}</div>` : '';

    const who = [r.requested_by_name, UI.fmtDateTime(r.created_at)].filter(Boolean).join(' · ');

    const total = numOrNull(r.stock_today);
    let side = `<div class="dp-total"><span class="dp-total__label">총 재고</span><span class="dp-total__num${total === 0 ? ' is-zero' : ''}">${esc(UI.num(total))}</span></div>`;
    side += done ? UI.chip('완료', 'ok') : UI.chip('미완료', 'warn');

    const actions = (done
      ? '<button type="button" class="btn-ghost btn-sm" data-act="reopen">되돌리기</button>'
      : `<button type="button" class="btn-primary dp-act-main" data-act="done">${pick && !UI.isPresenceRack(pick.rack) ? '완료 · 재고 차감' : '완료'}</button>`) + stockReqHtml(r);

    return `
      <li class="wl-row${done ? ' is-done' : ''}" data-id="${esc(id)}">
        <div class="wl-main">
          <div class="dp-head">
            <div class="dp-head__main">
              <div class="dp-top"><span class="dp-loc">${esc(locText(r.location_code))}</span>${chips.join('')}</div>
              <button type="button" class="wl-name dp-name" data-act="open-item" title="상품검색에서 보기">${esc(r.item_name || r.item_code)}</button>
            </div>
            <div class="wl-side">${side}</div>
          </div>
          ${stockInfo}
          ${racks}
          ${taken}
          ${requestsHtml(r) || `${r.request_note ? `<div class="dp-note">요청 메모: ${esc(r.request_note)}</div>` : ''}
          ${who ? `<div class="wl-meta">요청: ${esc(who)}</div>` : ''}`}
        </div>
        <div class="wl-actions">${actions}</div>
      </li>`;
  }

  function stateHtml(text, sub, btnAct, btnLabel) {
    return `<div class="dp-state"><p class="empty">${esc(text)}${sub ? `<br><small>${esc(sub)}</small>` : ''}</p>${
      btnAct ? `<button type="button" class="btn-ghost" data-act="${btnAct}">${esc(btnLabel)}</button>` : ''}</div>`;
  }

  function renderBody() {
    const body = state.bodyEl;
    if (state.phase === 'loading') { body.innerHTML = stateHtml('불러오는 중…'); return; }
    if (state.phase === 'error') { body.innerHTML = stateHtml('불러오지 못했습니다', state.errorMsg, 'retry', '다시 시도'); return; }
    if (state.phase !== 'ready') { body.innerHTML = ''; return; }

    if (!state.items.length) {
      body.innerHTML = stateHtml(`${state.date} 에는 진열보충 요청이 없습니다.`);
      return;
    }
    const rows = sortRows(state.items.filter(isVisible));
    if (!rows.length) {
      body.innerHTML = stateHtml(state.filter === 'open' ? '미완료 요청이 없습니다.' : '완료된 요청이 없습니다.', `전체 ${state.items.length}건`, 'show-all', '전체 보기');
      return;
    }
    const groups = [];
    for (const r of rows) {
      const key = groupOf(r);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.rows.push(r);
      else groups.push({ key, rows: [r] });
    }
    let zone = -1;
    body.innerHTML =
      `<p class="dp-summary">표시 ${esc(UI.num(rows.length))}건 / 전체 ${esc(UI.num(state.items.length))}건 · 가져올 곳 순</p>` +
      groups.map(g => {
        // 구역 제목: 위 구역 첫 묶음 위 'SR1', 아래 구역 첫 묶음 위 'SR2 · SR3'(그 구역 카드가 없으면 제목도 없다)
        const rank = groupRank(g.key);
        let head = '';
        if ((rank === 0 || rank === 2) && rank !== zone) head = `<h2 class="dp-zone">${rank === 0 ? 'SR1' : 'SR2 · SR3'}</h2>`;
        zone = rank;
        return `${head}
        <h3 class="dp-group${g.key === GROUP_DONE || g.key === GROUP_NONE ? ' dp-group--plain' : ''}">${esc(groupLabel(g.key))}<span>${esc(UI.num(g.rows.length))}건</span></h3>
        <ul class="wl-list">${g.rows.map(rowHtml).join('')}</ul>`;
      }).join('');
  }

  // 한 행만 다시 그린다(스크롤·필터 유지)
  function replaceRow(id) {
    const r = state.index.get(String(id));
    if (!r) return;
    for (const li of state.bodyEl.querySelectorAll('li.wl-row')) {
      if (li.dataset.id !== String(id)) continue;
      const tpl = document.createElement('template');
      tpl.innerHTML = rowHtml(r).trim();
      li.replaceWith(tpl.content.firstElementChild);
      return;
    }
  }

  /* ---------- data ---------- */
  // keep: 다른 곳에서 바뀐 내용을 반영할 때. 방금 완료해 화면에 남겨 둔 줄(sticky)을 지우지 않는다.
  async function load({ keep = false } = {}) {
    const date = state.date;
    const seq = ++state.seq;
    if (!keep) state.sticky.clear();
    if (state.loadedDate !== date) { state.pick.clear(); state.groupKey.clear(); }
    // 같은 날짜를 다시 불러올 때는 화면을 비우지 않는다(스크롤 유지)
    if (!(state.phase === 'ready' && state.loadedDate === date)) {
      state.phase = 'loading';
      state.items = [];
      state.index = new Map();
      state.loadedDate = null;
      renderBody();
      updateCounts();
    }
    try {
      const res = await UI.api.get('/display_requests', { date });
      if (seq !== state.seq) return;
      state.items = Array.isArray(res && res.items) ? res.items : [];
      state.index = new Map(state.items.map(r => [String(r.id), r]));
      state.loadedDate = date;
      state.phase = 'ready';
      rememberGroups();
    } catch (err) {
      if (seq !== state.seq) return;
      state.items = [];
      state.index = new Map();
      state.loadedDate = null;
      state.phase = 'error';
      state.errorMsg = (err && err.message) || '';
    }
    renderBody();
    updateCounts();
  }

  function applyItem(item) {
    if (!item || item.id === undefined || item.id === null) { load(); return; }
    const id = String(item.id);
    if (!state.index.has(id)) return;           // 그 사이 다른 날짜로 바뀜
    const i = state.items.findIndex(r => String(r.id) === id);
    if (i >= 0) state.items[i] = item;
    state.index.set(id, item);
    state.sticky.add(id);
    replaceRow(id);
    updateCounts();
    Shell.refreshBadges();
  }

  // 스토리지렉 재고가 바뀌었으면 창고네비도 최신으로 맞춘다(실패해도 이 탭에는 영향 없음).
  function refreshMap() {
    try {
      if (typeof loadCells === 'function') Promise.resolve(loadCells()).catch(() => {});
      if (typeof loadMovements === 'function') Promise.resolve(loadMovements()).catch(() => {});
    } catch (_) {}
  }

  async function setStatus(btn, r, status, extra) {
    const body = Object.assign({ id: r.id, status }, extra || {});
    const res = await UI.busy(btn, () => UI.api.post('/display_requests/status', body));
    if (res === undefined) return false;
    state.pick.delete(String(r.id));
    applyItem(res && res.item);
    return true;
  }

  async function completeRow(btn, r) {
    const pick = pickOf(r);
    if (!pick) {
      if (hasRacks(r) && !(await UI.confirm(
        `${r.item_code}\n가져올 곳을 고르지 않았습니다.\n스토리지렉 재고를 차감하지 않고 완료할까요?`))) return;
      await setStatus(btn, r, 'done');
      return;
    }
    const max = rackQty(r, pick.rack);
    if (UI.isPresenceRack(pick.rack)) {
      // 칸이 비었다고 했을 때만 그 위치에서 상품을 뺀다. 남아 있으면 '있음' 그대로 둔다.
      const rack = pick.rack;
      if (!pick.empty) {
        if (await setStatus(btn, r, 'done')) UI.toast(`완료 · ${rack}은 있음 그대로 둡니다`, 'ok');
        return;
      }
      if (await setStatus(btn, r, 'done', { rack_code: rack, qty: max })) {
        UI.toast(`완료 · ${rack}을 비웠습니다`, 'ok');
        refreshMap();
      }
      return;
    }
    const raw = String(pick.qty ?? '').trim();
    if (!/^\d{1,6}$/.test(raw) || Number(raw) < 1) {
      UI.toast('가져올 수량을 1 이상의 숫자로 입력해 주세요', 'error');
      focusQty(r.id);
      return;
    }
    const qty = Number(raw);
    if (qty > max) {
      UI.toast(`${pick.rack} 위치에는 ${UI.num(max)}개만 있습니다`, 'error');
      focusQty(r.id);
      return;
    }
    const rack = pick.rack;
    if (await setStatus(btn, r, 'done', { rack_code: rack, qty })) {
      UI.toast(`완료 · ${rack}에서 ${UI.num(qty)}개 차감했습니다`, 'ok');
      refreshMap();
    }
  }

  async function reopenRow(btn, r) {
    const qty = numOrNull(r.taken_qty);
    const restore = !!(r.taken_rack_code && qty);
    const presence = UI.isPresenceRack(r.taken_rack_code);
    if (restore && !(await UI.confirm(presence
      ? `${r.item_code}\n비웠던 ${r.taken_rack_code}을 다시 있음으로 되돌리고 미완료로 바꿀까요?`
      : `${r.item_code}\n차감했던 ${UI.num(qty)}개를 ${r.taken_rack_code}에 되돌리고 미완료로 바꿀까요?`))) return;
    if (await setStatus(btn, r, 'open') && restore) {
      UI.toast(presence
        ? `${r.taken_rack_code}을 다시 있음으로 되돌렸습니다`
        : `${r.taken_rack_code}에 ${UI.num(qty)}개를 되돌렸습니다`, 'info');
      refreshMap();
    }
  }

  function rowLi(id) {
    for (const li of state.bodyEl.querySelectorAll('li.wl-row')) {
      if (li.dataset.id === String(id)) return li;
    }
    return null;
  }
  function focusQty(id) {
    const li = rowLi(id);
    const input = li && li.querySelector('input[data-role="take-qty"]');
    if (input) { try { input.focus({ preventScroll: true }); input.select(); } catch (_) {} }
  }

  /* ---------- events ---------- */
  async function onClick(ev) {
    const btn = ev.target.closest('[data-act]');
    if (!btn || !state.root.contains(btn)) return;
    const act = btn.dataset.act;

    if (act === 'filter' || act === 'show-all') {
      state.filter = act === 'show-all' ? 'all' : btn.dataset.val;
      state.sticky.clear();
      syncToolbar();
      renderBody();
      return;
    }
    if (act === 'retry') { load(); return; }

    const li = btn.closest('li.wl-row');
    if (!li) return;
    const id = li.dataset.id;
    const r = state.index.get(id);
    if (!r) return;

    if (act === 'open-item') { Shell.show('items', { code: r.item_code }); return; }
    if (act === 'pick-rack') {
      const rack = btn.dataset.rack;
      const cur = state.pick.get(id);
      if (cur && String(cur.rack) === String(rack)) state.pick.delete(id);
      else state.pick.set(id, { rack, qty: '' });
      replaceRow(id);
      if (state.pick.has(id)) focusQty(id);
      return;
    }
    if (act === 'take-all') {
      const cur = pickOf(r);
      if (!cur) return;
      cur.qty = String(rackQty(r, cur.rack));
      const input = li.querySelector('input[data-role="take-qty"]');
      if (input) input.value = cur.qty;
      return;
    }
    if (act === 'done') { await completeRow(btn, r); return; }
    if (act === 'reopen') { await reopenRow(btn, r); return; }
    if (act === 'stockreq') {
      const res = await UI.busy(btn, () => UI.api.post('/stock_checks/request', {
        item_code: r.item_code, source: 'display', note: '진열보충 중 요청',
      }));
      if (res === undefined) return;
      const existed = !!res && res.created === false;
      // 서버가 돌려준 재고실사 줄의 live_stock = 요청할 때 읽은 MOPS 장부 실재고(장부에 없으면 null → 표시 안 함)
      // (지금 요청 RPC는 { ok, id, created }만 돌려주므로 item이 없으면 최상위 live_stock도 본다.)
      const liveStock = !res ? null : res.item && res.item.live_stock !== undefined ? res.item.live_stock : res.live_stock;
      const live = liveStock !== null && liveStock !== undefined && liveStock !== '' && Number.isFinite(Number(liveStock))
        ? ` · MOPS 장부 실재고 ${UI.num(Number(liveStock))}개` : '';
      UI.toast(`${existed ? '이미 오늘 재고실사 목록에 있는 상품입니다' : '재고실사 목록에 추가했습니다'}${live}`, existed ? 'info' : 'ok');
      const cur = state.index.get(id);
      if (cur) { cur.stock_requested = true; replaceRow(id); }
      Shell.refreshBadges();
    }
  }

  function onInput(ev) {
    const input = ev.target;
    if (!input || !input.matches) return;
    const li = input.closest('li.wl-row');
    const pick = li && state.pick.get(li.dataset.id);
    if (!pick) return;
    if (input.matches('input[data-role="take-empty"]')) pick.empty = input.checked;
    else if (input.matches('input[data-role="take-qty"]')) pick.qty = input.value;
  }

  function onKeyDown(ev) {
    const input = ev.target;
    if (ev.key !== 'Enter' || ev.isComposing || !input || !input.matches || !input.matches('input[data-role="take-qty"]')) return;
    ev.preventDefault();
    const li = input.closest('li.wl-row');
    const btn = li && li.querySelector('[data-act="done"]');
    if (btn) btn.click();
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
    state.date = today();
    root.classList.add('tab-display');
    root.innerHTML = `
      <div class="view-head"><h2>진열보충</h2><div class="dp-datebar"></div></div>
      <div class="view-toolbar dp-toolbar">
        <div class="seg" role="group">${STATUS_OPTS.map(([val, label]) =>
          `<button type="button" data-act="filter" data-val="${val}">${label}<span class="dp-cnt" data-cnt="${val}"></span></button>`).join('')}</div>
      </div>
      <div class="view-body"></div>`;
    state.bodyEl = root.querySelector('.view-body');
    state.dateBar = UI.dateBar(root.querySelector('.dp-datebar'), {
      value: state.date,
      onChange: ymd => { state.date = ymd; load(); },
    });
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKeyDown);
    syncToolbar();
  }

  function onShow(params) {
    const p = params || {};
    if (isYmd(p.date)) {
      state.date = p.date;
      state.dateBar.set(p.date);
    }
    load();
  }

  function onHide() {
    state.seq++;                 // 진행 중이던 조회 결과는 버린다
    if (state.phase === 'loading') state.phase = 'idle';
  }

  function onRemoteChange() {
    if (state.phase === 'ready') load({ keep: true });
    return true;
  }

  Shell.register({ id: 'display', label: '진열보충', mount, onShow, onHide, onRemoteChange });
})();
