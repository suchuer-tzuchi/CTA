(() => {
  'use strict';

  const { $, cleanTrim, escapeHtml, escapeAttr, toast, alert, confirm, createPagination, safeSetStorage } = window.CTA;
  const COUPLE_STORAGE_KEY = 'cta_couple_bindings_v1';
  const COUPLE_DISABLED_SYS_KEY = 'cta_couple_disabled_sys_v1';
  const COUPLE_SYS_REMARKS_KEY = 'cta_couple_sys_remarks_v1';

  let allMembers = [];
  let manualBindings = [];
  let disabledSysIds = new Set();
  let sysRemarksMap = {};
  let activeDetailItem = null;
  let activeDetailInitialRemark = '';
  let combinedList = [];
  let filteredList = [];

  const pager = createPagination({
    containerId: 'couple-pagination',
    perPageId: 'couple-per-page-select',
    prevId: 'couple-page-prev',
    nextId: 'couple-page-next',
    numbersId: 'couple-page-numbers',
    totalPagesId: 'couple-total-pages',
    totalItemsId: 'couple-total-items',
    onChange: () => renderTable()
  });

  const padCode = (raw) => {
    const s = cleanTrim(raw);
    const digits = s.replace(/\D/g, '');
    return (digits && digits.length < 5) ? digits.padStart(5, '0') : s;
  };
  const getMemberDeceasedOrInactiveInfo = (m) => {
    if (!m) return { blocked: false, reason: '', time: '' };
    const isDead = (window.CTA.getMemberAliveStatusForYear ? window.CTA.getMemberAliveStatusForYear(m).alive : cleanTrim(m.alive)) === '歿';
    const isInact = window.CTA.getMemberInactiveStatusForYear ? window.CTA.getMemberInactiveStatusForYear(m) : (window.CTA.isMemberInactive ? window.CTA.isMemberInactive(m) : false);
    if (!isDead && !isInact) return { blocked: false, reason: '', time: '' };

    const reason = isDead && isInact ? '往生 / 停用' : (isDead ? '往生' : '停用');
    let time = cleanTrim(window.CTA.getMemberAliveStatusForYear ? window.CTA.getMemberAliveStatusForYear(m).deceasedDate : '');

    // 寫入時同步、讀取時單一來源：直接採用委員本身的 deceasedDate，不再跨模組掃描 applications

    if (!time) time = window.CTA.getNowMsRecord().display;
    return { blocked: true, isDead, isInact, reason, time };
  };


  const findMembersByCharity = (code) => {
    const key = padCode(code);
    if (!key) return [];
    return allMembers.filter(m => padCode(m.charity) === key);
  };

  const findMembersByCommittee = (code) => {
    const c = padCode(code);
    if (!c) return [];
    return allMembers.filter(m => cleanTrim(m.member) === c);
  };

  const formatMemberLabel = (m) => {
    if (!m) return '—';
    const parts = [m.name || '—'];
    if (m.member) parts.push(m.member);
    return parts.join(' / ');
  };

  const hasUnpostedPaymentForCouple = async (coupleItem) => {
    if (!coupleItem) return false;
    const members = [coupleItem.memberA, coupleItem.memberB].filter(Boolean);
    const bindType = cleanTrim(coupleItem.bindType);
    const coupleId = cleanTrim(coupleItem.coupleId);
    const sharedComm = bindType === 'shared_committee'
      ? (cleanTrim(coupleItem.memberA && coupleItem.memberA.member) ||
         cleanTrim(coupleItem.memberB && coupleItem.memberB.member) ||
         (coupleId.startsWith('SYS-') ? coupleId.slice(4) : ''))
      : '';
    if (members.length === 0 && !sharedComm) return false;

    const matchMember = (m, row) => {
      if (!m || !row || typeof row !== 'object') return false;
      const mId = cleanTrim(m.memberId);
      const rId = cleanTrim(row.memberId);
      if (mId && rId && mId === rId) return true;
      const mMem = cleanTrim(m.member);
      const mCha = cleanTrim(m.charity);
      const mName = cleanTrim(m.name);
      const rName = cleanTrim(row.name);
      if (mMem && cleanTrim(row.member) === mMem && (!mName || rName === mName)) return true;
      if (mCha && cleanTrim(row.charity) === mCha && (!mName || rName === mName)) return true;
      return false;
    };

    const hasUnpostedInRows = (rows) => (Array.isArray(rows) ? rows : []).some(row => {
      if (!row || typeof row !== 'object') return false;
      const hitMember = members.some(m => matchMember(m, row));
      const hitSharedComm = Boolean(sharedComm && cleanTrim(row.member) === sharedComm);
      if (!hitMember && !hitSharedComm) return false;
      const pays = Array.isArray(row.payments) ? row.payments : [];
      return pays.some(p => p && !cleanTrim(p.ledgerDate));
    });

    const isLatestDataset = (ds, list) => {
      if (!ds || typeof ds !== 'object') return true;
      const y = String(ds.year || '2026');
      const h = cleanTrim(ds.heqi);
      const x = cleanTrim(ds.xieli);
      const u = cleanTrim(ds.unit);
      const sameKey = list.filter(item =>
        item &&
        String(item.year || '2026') === y &&
        cleanTrim(item.heqi) === h &&
        cleanTrim(item.xieli) === x &&
        cleanTrim(item.unit) === u
      );
      if (sameKey.length <= 1) return true;
      return sameKey[sameKey.length - 1] === ds;
    };

    try {
      if (window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.loadWorkflowState === 'function') {
        await window.CTA.MemberChangesWorkflow.loadWorkflowState();
      }
      const wf = window.CTA.getMemberChangesWorkflowCache ? window.CTA.getMemberChangesWorkflowCache() : null;
      const wfList = (wf && Array.isArray(wf.dbDatasets)) ? wf.dbDatasets : [];
      if (wfList.some(ds => ds && isLatestDataset(ds, wfList) && hasUnpostedInRows(ds.rows))) {
        return true;
      }
      const rawWf = localStorage.getItem('cta_member_changes_workflow_v4');
      if (rawWf) {
        const parsedWf = JSON.parse(rawWf);
        const stList = (parsedWf && Array.isArray(parsedWf.dbDatasets)) ? parsedWf.dbDatasets : [];
        if (stList.some(ds => ds && isLatestDataset(ds, stList) && hasUnpostedInRows(ds.rows))) {
          return true;
        }
      }
    } catch (_) {}

    try {
      const dataJson = await window.CTA.fetchJson('json/data.json');
      const datasets = window.CTA.extractIncomeDatasets
        ? window.CTA.extractIncomeDatasets(dataJson)
        : ((dataJson && dataJson.datasets) || []);
      if (datasets.some(ds => ds && isLatestDataset(ds, datasets) && hasUnpostedInRows(ds.rows))) return true;
    } catch (_) {}

    return false;
  };

  const loadManualBindings = async () => {
    if (window.CTA && window.CTA.getMasterLookupContext) {
      await window.CTA.getMasterLookupContext();
    }
    try {
      const raw = localStorage.getItem(COUPLE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.couples)) return parsed.couples;
      }
    } catch (_) {}
    return [];
  };

  const saveManualBindings = (list) => {
    manualBindings = Array.isArray(list) ? list : [];
    safeSetStorage(COUPLE_STORAGE_KEY, { couples: manualBindings });
  };

  const loadDisabledSysIds = () => {
    try {
      const raw = localStorage.getItem(COUPLE_DISABLED_SYS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.disabledIds)) return new Set(parsed.disabledIds);
      }
    } catch (_) {}
    return new Set();
  };

  const saveDisabledSysIds = (set) => {
    disabledSysIds = set instanceof Set ? set : new Set();
    safeSetStorage(COUPLE_DISABLED_SYS_KEY, { disabledIds: Array.from(disabledSysIds) });
  };

  const loadSysRemarksMap = () => {
    try {
      const raw = localStorage.getItem(COUPLE_SYS_REMARKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  };

  const saveSysRemarksMap = (mapObj) => {
    sysRemarksMap = (mapObj && typeof mapObj === 'object') ? mapObj : {};
    safeSetStorage(COUPLE_SYS_REMARKS_KEY, sysRemarksMap);
  };

  const buildCombinedList = () => {
    const rows = [];
    const seenPair = new Set();
    const byId = new Map(allMembers.map(m => [m.memberId, m]));

    // 1. 系統（共用委員號）
    const byComm = new Map();
    allMembers.forEach(m => {
      const comm = cleanTrim(m.member);
      if (!comm || comm === '—') return;
      if (!byComm.has(comm)) byComm.set(comm, []);
      byComm.get(comm).push(m);
    });
    byComm.forEach((group, comm) => {
      if (group.length >= 2) {
        const a = group[0];
        const b = group[1];
        const pk = (a.memberId && b.memberId)
          ? [a.memberId, b.memberId].sort().join('|')
          : `SYS-${comm}`;
        if (!seenPair.has(pk)) {
          seenPair.add(pk);
          const sysId = `SYS-${comm}`;
          const isDisabled = disabledSysIds.has(sysId);
          const baseRemark = sysRemarksMap[sysId] !== undefined ? sysRemarksMap[sysId] : `共用委員號 ${comm}`;
          rows.push({
            coupleId: sysId,
            bindType: 'shared_committee',
            sourceLabel: '系統',
            memberA: a,
            memberB: b,
            status: isDisabled ? '已解除' : '啟用',
            remark: baseRemark,
            isManual: false,
            isSysDisabled: isDisabled
          });
        }
      }
    });

    // 2. 人工設定（委員號 + 慈誠號綁定）
    manualBindings.forEach(b => {
      if (!b || !b.memberAId || !b.memberBId) return;
      const mA = byId.get(b.memberAId);
      const mB = byId.get(b.memberBId);
      if (!mA || !mB) return;
      const pk = [mA.memberId, mB.memberId].sort().join('|');
      if (seenPair.has(pk)) return;
      seenPair.add(pk);
      const effStatus = b.status || '啟用';
      rows.push({
        coupleId: b.coupleId || pk,
        bindType: 'separate_committee',
        sourceLabel: '人工',
        memberA: mA,
        memberB: mB,
        status: effStatus,
        remark: b.remark || '委員號 + 慈誠號綁定',
        isManual: true,
        isSysDisabled: effStatus === '已解除'
      });
    });

    combinedList = rows;
  };

  const applyFilter = () => {
    const src = $('couple-filter-source') ? $('couple-filter-source').value : 'ALL';
    const kw = cleanTrim($('couple-filter-keyword') ? $('couple-filter-keyword').value : '').toLowerCase();

    filteredList = combinedList.filter(item => {
      if (src !== 'ALL' && item.bindType !== src) return false;
      if (!kw) return true;
      const a = item.memberA || {};
      const b = item.memberB || {};
      const hay = [
        a.name, a.member, a.charity, a.dharmaName, a.heqi, a.teamName,
        b.name, b.member, b.charity, b.dharmaName, b.heqi, b.teamName,
        item.remark, item.sourceLabel
      ].map(v => String(v || '').toLowerCase()).join(' ');
      return hay.includes(kw);
    });

    pager.setPage(1);
    renderTable();
  };

  const renderTable = () => {
    const tbody = $('couple-list-tbody');
    const countEl = $('couple-total-count');
    if (countEl) countEl.textContent = String(filteredList.length);
    if (!tbody) return;

    const perPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(filteredList.length / perPage));
    const page = Math.min(Math.max(1, pager.getPage()), totalPages);
    const start = (page - 1) * perPage;
    const pageData = filteredList.slice(start, start + perPage);
    pager.render(filteredList.length, totalPages, page);

    if (pageData.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty">查無符合條件的同修資料</td></tr>';
      return;
    }

    tbody.innerHTML = pageData.map((item, idx) => {
      const badgeCls = item.isManual ? 'new-apply' : 'pending';
      const statusBadgeCls = item.isSysDisabled ? 'revise' : 'approved';
      let actionHtml = '';
      if (item.isManual) {
        const toggleBtn = item.isSysDisabled
          ? `<button type="button" class="btn primary small btn-restore-manual" data-id="${escapeAttr(item.coupleId)}">同修</button>`
          : `<button type="button" class="btn btn-danger-solid small btn-disable-manual" data-id="${escapeAttr(item.coupleId)}">解除</button>`;
        const delBtn = `<button type="button" class="btn btn-outline-danger small btn-del-couple" data-id="${escapeAttr(item.coupleId)}">刪除</button>`;
        actionHtml = `<div style="display:inline-flex;gap:6px;align-items:center;justify-content:center;">${toggleBtn}${delBtn}</div>`;
      } else if (item.isSysDisabled) {
        actionHtml = `<button type="button" class="btn primary small btn-restore-sys" data-id="${escapeAttr(item.coupleId)}">同修</button>`;
      } else {
        actionHtml = `<button type="button" class="btn btn-danger-solid small btn-disable-sys" data-id="${escapeAttr(item.coupleId)}">解除</button>`;
      }
      return `
        <tr>
          <td class="center">${start + idx + 1}</td>
          <td class="center"><span class="status-badge ${badgeCls}">${escapeHtml(item.sourceLabel)}</span></td>
          <td>${escapeHtml(formatMemberLabel(item.memberA))}</td>
          <td>${escapeHtml(formatMemberLabel(item.memberB))}</td>
          <td class="center"><span class="status-badge ${statusBadgeCls}">${escapeHtml(item.status)}</span></td>
          <td>${escapeHtml(item.remark || '—')}</td>
          <td class="center"><button type="button" class="btn primary small btn-detail-couple" data-id="${escapeAttr(item.coupleId)}">詳細</button></td>
          <td class="center">${actionHtml}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-disable-manual').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cid = btn.dataset.id;
        const targetItem = combinedList.find(x => String(x.coupleId) === String(cid));
        if (await hasUnpostedPaymentForCouple(targetItem)) {
          alert('目前有未入帳的繳費紀錄，請於入帳後或刪除此筆繳費資料，才可以解除。');
          return;
        }
        confirm('確定解除此筆人工綁定同修嗎？（可再點擊「同修」恢復）', { title: '解除同修確認', okClass: 'btn btn-danger-solid', okText: '確定解除' }, () => {
          const next = manualBindings.map(b => String(b.coupleId) === String(cid) ? { ...b, status: '已解除' } : b);
          saveManualBindings(next);
          buildCombinedList();
          applyFilter();
          toast('已解除人工綁定同修關係');
        });
      });
    });

    tbody.querySelectorAll('.btn-restore-manual').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.id;
        const targetItem = combinedList.find(x => String(x.coupleId) === String(cid));
        if (targetItem) {
          const infoA = getMemberDeceasedOrInactiveInfo(targetItem.memberA);
          if (infoA.blocked) {
            alert(`「${targetItem.memberA.name}」目前為【${infoA.reason}】狀態，無法恢復同修關係。`);
            return;
          }
          const infoB = getMemberDeceasedOrInactiveInfo(targetItem.memberB);
          if (infoB.blocked) {
            alert(`「${targetItem.memberB.name}」目前為【${infoB.reason}】狀態，無法恢復同修關係。`);
            return;
          }
        }
        confirm('確定要恢復此筆人工綁定的同修關係嗎？', { title: '恢復同修確認', okClass: 'btn primary', okText: '確定恢復' }, () => {
          const next = manualBindings.map(b => String(b.coupleId) === String(cid) ? { ...b, status: '啟用' } : b);
          saveManualBindings(next);
          buildCombinedList();
          applyFilter();
          toast('已恢復人工綁定同修關係');
        });
      });
    });

    tbody.querySelectorAll('.btn-del-couple').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.id;
        confirm('確定要永久刪除此筆人工同修設定嗎？（刪除後無法恢復）', { title: '刪除確認', okClass: 'btn btn-danger-solid', okText: '確定刪除' }, () => {
          const next = manualBindings.filter(b => String(b.coupleId) !== String(cid));
          saveManualBindings(next);
          buildCombinedList();
          applyFilter();
          toast('已刪除人工同修設定');
        });
      });
    });

    tbody.querySelectorAll('.btn-disable-sys').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sid = btn.dataset.id;
        const targetItem = combinedList.find(x => String(x.coupleId) === String(sid));
        if (await hasUnpostedPaymentForCouple(targetItem)) {
          alert('目前有未入帳的繳費紀錄，請於入帳後或刪除此筆繳費資料，才可以解除。');
          return;
        }
        confirm('確定解除此筆系統配對同修嗎？（可再點擊「同修」恢復）', { title: '解除同修確認', okClass: 'btn btn-danger-solid', okText: '確定解除' }, () => {
          const next = new Set(disabledSysIds);
          next.add(sid);
          saveDisabledSysIds(next);

          buildCombinedList();
          applyFilter();
          toast('已解除系統配對同修關係');
        });
      });
    });

    tbody.querySelectorAll('.btn-restore-sys').forEach(btn => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.id;
        const targetItem = combinedList.find(x => String(x.coupleId) === String(sid));
        if (targetItem) {
          const infoA = getMemberDeceasedOrInactiveInfo(targetItem.memberA);
          if (infoA.blocked) {
            alert(`「${targetItem.memberA.name}」目前為【${infoA.reason}】狀態，無法恢復同修關係。`);
            return;
          }
          const infoB = getMemberDeceasedOrInactiveInfo(targetItem.memberB);
          if (infoB.blocked) {
            alert(`「${targetItem.memberB.name}」目前為【${infoB.reason}】狀態，無法恢復同修關係。`);
            return;
          }
        }
        confirm('確定要恢復此筆系統配對的同修關係嗎？', { title: '恢復同修確認', okClass: 'btn primary', okText: '確定恢復' }, () => {
          const next = new Set(disabledSysIds);
          next.delete(sid);
          saveDisabledSysIds(next);

          buildCombinedList();
          applyFilter();
          toast('已恢復系統配對同修關係');
        });
      });
    });

    tbody.querySelectorAll('.btn-detail-couple').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.id;
        const item = combinedList.find(x => String(x.coupleId) === String(cid));
        if (item) openDetailModal(item);
      });
    });
  };

  const buildMemberInfoCardGrid = (m, titleLabel) => {
    if (!m) return '';
    const isFemale = m.gender === '女' || m.unitType === '組' || (!m.charity && Boolean(m.member));
    const genderDisplay = m.gender || (isFemale ? '女' : '男');
    const selfCodes = [m.member, isFemale ? '' : m.charity].map(v => String(v || '').trim()).filter(Boolean).join(' / ') || '—';
    const unitDisplay = m.teamName || '—';
    return `
      <div class="member-section-title" style="margin-top:${titleLabel.includes('B') ? '14px' : '0'};">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4a6b9c" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
        ${escapeHtml(titleLabel)}
      </div>
      <div class="detail-grid member-info-grid">
        <div class="member-info-card"><small>受證年度</small><div class="member-info-val">${escapeHtml(m.certYear || '2010')}</div></div>
        <div class="member-info-card"><small>和氣名稱</small><div class="member-info-val">${escapeHtml(m.heqi || '—')}</div></div>
        <div class="detail-grid-span-2 member-info-card"><small>組別名稱</small><div class="member-info-val">${escapeHtml(unitDisplay)}</div></div>
        <div class="member-info-card"><small>委員 / 慈誠號</small><div class="member-info-val">${escapeHtml(selfCodes)}</div></div>
        <div class="member-info-card"><small>姓名（性別）</small><div class="member-info-val">${escapeHtml(m.name || '—')}（${escapeHtml(genderDisplay)}）</div></div>
        <div class="member-info-card"><small>法號</small><div class="member-info-val">${escapeHtml(m.dharmaName || '—')}</div></div>
        <div class="member-info-card"><small>存歿</small><div class="member-info-val">${escapeHtml(m.alive || '存')}</div></div>
      </div>
    `;
  };

  const openDetailModal = (item) => {
    activeDetailItem = item;
    activeDetailInitialRemark = cleanTrim(item.remark || '');
    const body = $('couple-detail-modal-body');
    if (body) {
      body.innerHTML = `
        ${buildMemberInfoCardGrid(item.memberA, '基本資料（同修 A）')}
        ${buildMemberInfoCardGrid(item.memberB, '基本資料（同修 B）')}
        <div class="u-s-0d457351" style="margin-top:16px;">
          <label class="u-s-137275e7" for="couple-detail-remark-input">備註：</label>
          <input type="text" id="couple-detail-remark-input" class="remark-input" autocomplete="off" placeholder="請輸入備註內容..." value="${escapeAttr(item.remark || '')}">
        </div>
      `;
    }
    $('couple-detail-modal').classList.remove('hidden');
  };

  const closeDetailModalDirect = () => {
    $('couple-detail-modal').classList.add('hidden');
    activeDetailItem = null;
    activeDetailInitialRemark = '';
  };

  const isDetailModalDirty = () => {
    const ov = $('couple-detail-modal');
    if (!ov || ov.classList.contains('hidden') || !activeDetailItem) return false;
    const input = $('couple-detail-remark-input');
    const curRemark = input ? cleanTrim(input.value) : activeDetailInitialRemark;
    return curRemark !== activeDetailInitialRemark;
  };

  const requestCloseDetailModal = () => {
    if (isDetailModalDirty()) {
      confirm('你的資料尚未儲存，確定要離開嗎？', '確定', () => {
        closeDetailModalDirect();
      });
    } else {
      closeDetailModalDirect();
    }
  };

  const handleDetailSave = () => {
    if (!activeDetailItem) return;
    const input = $('couple-detail-remark-input');
    const nextRemark = input ? cleanTrim(input.value) : '';
    const cid = activeDetailItem.coupleId;
    if (activeDetailItem.isManual) {
      const nextList = manualBindings.map(b =>
        String(b.coupleId) === String(cid) ? { ...b, remark: nextRemark, updatedAt: window.CTA.getNowMsRecord().display } : b
      );
      saveManualBindings(nextList);
    } else {
      const nextMap = { ...sysRemarksMap, [cid]: nextRemark };
      saveSysRemarksMap(nextMap);
    }
    buildCombinedList();
    applyFilter();
    closeDetailModalDirect();
    toast('已儲存更新');
  };

  const openAddModal = () => {
    $('couple-input-a').value = '';
    $('couple-input-b').value = '';
    $('couple-input-remark').value = '';
    $('couple-preview-a').textContent = '';
    $('couple-preview-b').textContent = '';
    $('couple-add-modal').classList.remove('hidden');
    setTimeout(() => $('couple-input-a').focus(), 0);
  };

  const closeAddModal = () => {
    $('couple-add-modal').classList.add('hidden');
  };

  const updatePreview = (inputId, previewId) => {
    const val = $(inputId).value;
    const prev = $(previewId);
    if (!cleanTrim(val)) {
      prev.textContent = '';
      return;
    }
    const isCharity = inputId === 'couple-input-b';
    const hits = isCharity ? findMembersByCharity(val) : findMembersByCommittee(val);
    if (hits.length === 0) {
      prev.style.color = '#c0392b';
      prev.textContent = isCharity ? '查無此慈誠號資料' : '查無此委員號資料';
    } else {
      const blockedAny = hits.some(m => getMemberDeceasedOrInactiveInfo(m).blocked);
      prev.style.color = blockedAny ? '#c0392b' : '#4a6b9c';
      prev.textContent = hits.map(m => {
        const uRole = (cleanTrim(m.unitType) === '隊' || cleanTrim(m.unitType) === '組') ? cleanTrim(m.unitType) : (cleanTrim(m.gender) === '女' ? '組' : '隊');
        const gLabel = uRole === '隊' ? '隊 / 男' : '組 / 女';
        const info = getMemberDeceasedOrInactiveInfo(m);
        const tag = info.blocked ? `【${info.reason}，無法綁定】` : '';
        return `${m.name}（${gLabel}｜${m.heqi || ''} ${m.teamName || ''}）${tag}`;
      }).join('、');
    }
  };

  const handleSave = () => {
    const codeA = padCode($('couple-input-a').value);
    const codeB = padCode($('couple-input-b').value);
    const remark = cleanTrim($('couple-input-remark').value);

    if (!codeA || !codeB) {
      alert('請輸入委員號與慈誠號！');
      return;
    }
    const hitsA = findMembersByCommittee(codeA);
    const hitsB = findMembersByCharity(codeB);
    if (hitsA.length === 0) {
      alert(`查無委員號「${codeA}」之資料！`);
      return;
    }
    if (hitsB.length === 0) {
      alert(`查無慈誠號「${codeB}」之資料！`);
      return;
    }
    const mA = hitsA[0];
    const mB = hitsB[0];
    if (mA.memberId === mB.memberId) {
      alert('不可綁定同一人！');
      return;
    }
    const infoA = getMemberDeceasedOrInactiveInfo(mA);
    if (infoA.blocked) {
      alert(`「${mA.name}」目前為【${infoA.reason}】狀態，無法新增同修設定。`);
      return;
    }
    const infoB = getMemberDeceasedOrInactiveInfo(mB);
    if (infoB.blocked) {
      alert(`「${mB.name}」目前為【${infoB.reason}】狀態，無法新增同修設定。`);
      return;
    }
    const getUnitRole = (m) => {
      const u = cleanTrim(m.unitType);
      if (u === '隊' || u === '組') return u;
      return cleanTrim(m.gender) === '女' ? '組' : '隊';
    };
    const roleA = getUnitRole(mA);
    const roleB = getUnitRole(mB);
    if (roleA === roleB) {
      const roleLabel = roleA === '隊' ? '隊（男）' : '組（女）';
      alert(`同修須為「隊（男）＋組（女）」，不可皆為「${roleLabel}」。`);
      return;
    }
    const pk = [mA.memberId, mB.memberId].sort().join('|');
    const exists = combinedList.some(item => [item.memberA.memberId, item.memberB.memberId].sort().join('|') === pk);
    if (exists) {
      alert('此組同修關係已存在，請勿重複設定！');
      return;
    }

    // 防呆：若同修 A 或同修 B 目前已在其他「啟用中」的同修關係裡，不可再進行人工綁定
    const findActiveCoupleForMember = (memberId) => combinedList.find(item => {
      if (!item || item.isSysDisabled || item.status !== '啟用') return false;
      const aId = item.memberA && item.memberA.memberId;
      const bId = item.memberB && item.memberB.memberId;
      return aId === memberId || bId === memberId;
    });
    const activeA = findActiveCoupleForMember(mA.memberId);
    if (activeA) {
      const spNameA = (activeA.memberA.memberId === mA.memberId ? activeA.memberB.name : activeA.memberA.name) || '—';
      alert(`「${mA.name}」目前已與「${spNameA}」同修，不可重複綁定。`);
      return;
    }
    const activeB = findActiveCoupleForMember(mB.memberId);
    if (activeB) {
      const spNameB = (activeB.memberA.memberId === mB.memberId ? activeB.memberB.name : activeB.memberA.name) || '—';
      alert(`「${mB.name}」目前已與「${spNameB}」同修，不可重複綁定。`);
      return;
    }

    const next = [...manualBindings, {
      coupleId: `C-${Date.now()}`,
      bindType: 'separate_committee',
      memberAId: mA.memberId,
      memberBId: mB.memberId,
      status: '啟用',
      effectiveDate: window.CTA.getTodayDates().slash,
      remark: remark || `委員號 ${codeA} + 慈誠號 ${codeB}`,
      updatedAt: window.CTA.getNowMsRecord().display
    }];
    saveManualBindings(next);

    buildCombinedList();
    applyFilter();
    closeAddModal();
    toast('已新增同修綁定設定');
  };

  let hasLoaded = false;
  let hasSearched = false;

  const ensureDataLoaded = async () => {
    if (hasLoaded) return;
    $('couple-loading').classList.remove('hidden');
    try {
      const [rawMembers, dataJson] = await Promise.all([
        window.CTA.loadUnifiedMemberDirectory ? window.CTA.loadUnifiedMemberDirectory() : window.CTA.fetchJson('json/member_master.json').then(j => (j && j.members) || []),
        window.CTA.fetchJson('json/data.json')
      ]);
      const datasets = window.CTA.extractIncomeDatasets ? window.CTA.extractIncomeDatasets(dataJson) : ((dataJson && dataJson.datasets) || []);
      const fullTeamById = new Map();
      datasets.forEach(ds => {
        const h = cleanTrim(ds.heqi);
        const x = cleanTrim(ds.xieli);
        if (!h && !x) return;
        (ds.rows || []).forEach(r => {
          if (r && r.memberId && !fullTeamById.has(r.memberId)) {
            fullTeamById.set(r.memberId, { heqi: h, xieli: x });
          }
        });
      });
      allMembers = rawMembers.map(m => {
        const info = fullTeamById.get(m.memberId);
        if (!info) return m;
        return {
          ...m,
          heqi: info.heqi || m.heqi,
          teamName: info.xieli || m.teamName
        };
      });
      manualBindings = await loadManualBindings();
      disabledSysIds = loadDisabledSysIds();
      sysRemarksMap = loadSysRemarksMap();
      buildCombinedList();
      hasLoaded = true;
    } finally {
      $('couple-loading').classList.add('hidden');
    }
  };

  const handleSearch = async () => {
    await ensureDataLoaded();
    hasSearched = true;
    applyFilter();
  };

  const init = () => {
    // 預設進入頁面不自動讀取，待點擊「查詢」後再顯示內容
    const tbody = $('couple-list-tbody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty">請選擇條件後點擊「查詢」</td></tr>';
    }
    const countEl = $('couple-total-count');
    if (countEl) countEl.textContent = '0';
  };

  $('btn-couple-search').addEventListener('click', handleSearch);
  $('btn-couple-reset').addEventListener('click', () => {
    $('couple-filter-source').value = 'ALL';
    $('couple-filter-keyword').value = '';
    hasSearched = false;
    filteredList = [];
    pager.render(0, 1, 1);
    const tbody = $('couple-list-tbody');
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty">請選擇條件後點擊「查詢」</td></tr>';
    }
    const countEl = $('couple-total-count');
    if (countEl) countEl.textContent = '0';
  });
  $('couple-filter-keyword').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); handleSearch(); }
  });
  $('btn-open-add-couple').addEventListener('click', async () => {
    await ensureDataLoaded();
    openAddModal();
  });
  $('close-couple-add-modal').addEventListener('click', closeAddModal);
  $('btn-couple-modal-cancel').addEventListener('click', closeAddModal);
  $('btn-couple-modal-save').addEventListener('click', handleSave);
  $('couple-input-a').addEventListener('input', () => updatePreview('couple-input-a', 'couple-preview-a'));
  $('couple-input-b').addEventListener('input', () => updatePreview('couple-input-b', 'couple-preview-b'));
  $('close-couple-detail-modal').addEventListener('click', requestCloseDetailModal);
  $('btn-couple-detail-close').addEventListener('click', requestCloseDetailModal);
  $('btn-couple-detail-save').addEventListener('click', handleDetailSave);
  window.CTA.registerModalEsc('couple-add-modal', closeAddModal);
  window.CTA.registerModalEsc('couple-detail-modal', requestCloseDetailModal);
  window.CTA.bindFormLeaveGuard({ isActive: isDetailModalDirty });

  init();
})();
