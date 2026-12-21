document.addEventListener("DOMContentLoaded", () => {
  const { $, toast, escapeHtml, sortMembersByUnit, getCurrentYear } = window.CTA;
const renderMemberStatusBadges = (m, viewYear = '', ctx = null) => {
  if (window.CTA && typeof window.CTA.buildMemberStatusBadgesHtml === 'function') {
    return window.CTA.buildMemberStatusBadgesHtml(m, viewYear, ctx);
  }
  if (!m || typeof m !== 'object') return '';
  const badges = [];
  if (String(m.alive || '').trim() === '歿') badges.push('<span class="status-badge member-tag draft">往生</span>');
  if (window.CTA && typeof window.CTA.isMemberInactive === 'function' && window.CTA.isMemberInactive(m)) badges.push('<span class="status-badge member-tag inactive">停用</span>');
  if (m.transferredOut) badges.push('<span class="status-badge member-tag remit-wait">已轉出</span>');
  else if (m.transferredInFromUnit || (Array.isArray(m.changeHistory) && m.changeHistory.some(h => h && h.type === '轉入'))) badges.push('<span class="status-badge member-tag new-apply">轉入</span>');
  const memNo = String(m.member || '').trim();
  const spName = String(m.spouseName || '').trim();
  if (memNo && memNo !== '—' && spName && spName !== '—') {
    const chars = Array.from(spName);
    const maskedSp = chars.length === 1 ? 'X' : chars.slice(0, -1).join('') + 'X';
    badges.push(`<span class="status-badge member-tag pending" title="配偶：${escapeHtml(maskedSp)}">同修</span>`);
  }
  return badges.join('');
};

  const money = n => 'NT$ ' + window.CTA.money(n);
  const normalizeRemarkFormat = (rawRem) => String(rawRem || '')
    .replace(/^(\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2})\s+已由([^：]+)(退回修正|核可)：(.+)$/, '$1 $4 - 由$2$3')
    .replace(/^(\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2})\s+(.+?)\(由([^)]+?)(退回修正|核可)\)$/, '$1 $2 - 由$3$4');
  
  const toTimestampMs = window.CTA.parseTimestampMs;

  let heqiData = [];
  let unitOverridesMap = {};

  const syncGroupSpouseCharity = (memberObj) => {
    if (!memberObj) return;
    if (memberObj.gender === '女' || memberObj.unitType === '組') {
      memberObj.charity = '';
    }
  };

  const unitRecordsMap = {};
  const indexUnitRecords = (list) => {
    const entries = Array.isArray(list) ? list : [];
    const teamByYearHeqi = {};
    entries.forEach(entry => {
      if (entry.unit === '隊') {
        const yh = `${String(entry.year || '2026')}|${entry.heqi}`;
        if (!teamByYearHeqi[yh]) teamByYearHeqi[yh] = [];
        teamByYearHeqi[yh].push(...(Array.isArray(entry.rows) ? entry.rows : []));
      }
    });
    entries.forEach(entry => {
      const y = String(entry.year || '2026');
      const key = `${y}|${entry.heqi}|${entry.xieli}|${entry.unit}`;
      const rows = Array.isArray(entry.rows) ? entry.rows : [];

      unitRecordsMap[key] = rows;
    });
  };
  const reviewDataReady = (async () => {
    if (window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.loadWorkflowState === 'function') {
      await window.CTA.MemberChangesWorkflow.loadWorkflowState();
    }
    return window.CTA.fetchJson('json/data.json');
  })().then((incomeMaster) => {
      const revJson = (incomeMaster && incomeMaster.reviewData) ? incomeMaster.reviewData : {};
      if (revJson && Array.isArray(revJson.heqiList)) {
        heqiData = revJson.heqiList.map(item => ({
          ...item,
          updatedAt: item.updatedAtStr ? toTimestampMs(item.updatedAtStr) : (item.updatedAt || 0)
        }));
      }
      if (revJson && revJson.unitOverrides && typeof revJson.unitOverrides === 'object') {
        unitOverridesMap = revJson.unitOverrides;
      }
      const latestDatasets = window.CTA.getLatestDatasets(incomeMaster);
      indexUnitRecords(latestDatasets);

      let savedMaster = {};
      try {
        const rawM = localStorage.getItem('cta_income_master_state_v1');
        if (rawM) savedMaster = JSON.parse(rawM) || {};
      } catch (_) {}

      const dynamicStatsByYH = {};
      latestDatasets.forEach(ds => {
        const y = String(ds.year || '2026');
        const h = String(ds.heqi || '').trim();
        const u = String(ds.unit || '組').trim();
        if (!h) return;
        const yh = `${y}|${h}`;
        if (!dynamicStatsByYH[yh]) {
          dynamicStatsByYH[yh] = { people: 0, teamAmount: 0, groupAmount: 0, amount: 0, hasDataset: true };
        }
        (ds.rows || []).forEach(r => {
          const unp = (r.payments || []).filter(p => !String(p.ledgerDate || '').trim());
          if (unp.length > 0) {
            const amt = unp.reduce((s, p) => s + Number(p.amount || 0), 0);
            dynamicStatsByYH[yh].people += 1;
            if (u === '隊') dynamicStatsByYH[yh].teamAmount += amt;
            else dynamicStatsByYH[yh].groupAmount += amt;
            dynamicStatsByYH[yh].amount += amt;
          }
        });
      });

      heqiData.forEach(item => {
        const yh = `${item.year}|${item.name}`;
        const st = dynamicStatsByYH[yh];
        if (st) {
          item.people = st.people;
          item.teamAmount = st.teamAmount;
          item.groupAmount = st.groupAmount;
          item.amount = st.amount;
        }
        const mState = savedMaster[yh];
        if (mState && mState.status) {
          if (mState.status === '待審核') { item.status = 'pending'; item.statusText = '待審核'; }
          else if (mState.status === '待修正') { item.status = 'revise'; item.statusText = '待修正'; }
          else if (mState.status === '待列帳') { item.status = 'approved'; item.statusText = '待列帳'; }
          else if (mState.status === '草稿中') { item.status = 'draft'; item.statusText = '草稿中'; }
        }
        if (mState && mState.remark) {
          item.remark = normalizeRemarkFormat(mState.remark);
        }
        if (mState && mState.updatedAtStr) {
          item.date = mState.updatedAtStr;
          item.updatedAt = toTimestampMs(mState.updatedAtStr) || item.updatedAt;
        }
      });

      Object.keys(dynamicStatsByYH).forEach((yh, idx) => {
        const [y, h] = yh.split('|');
        const st = dynamicStatsByYH[yh];
        const mState = savedMaster[yh];
        if (!heqiData.some(d => d.year === y && d.name === h) && st.amount > 0) {
          const statusLabel = (mState && mState.status) ? mState.status : '草稿中';
          const statusCode = statusLabel === '待審核' ? 'pending' : (statusLabel === '待修正' ? 'revise' : (statusLabel === '待列帳' ? 'approved' : 'draft'));
          const savedDateStr = (mState && mState.updatedAtStr) ? mState.updatedAtStr : window.CTA.getTodayDates().display;
          heqiData.push({
            id: 900 + idx,
            year: y,
            name: h,
            status: statusCode,
            statusText: statusLabel,
            date: savedDateStr,
            updatedAt: toTimestampMs(savedDateStr) || Date.now(),
            remark: (mState && mState.remark) ? normalizeRemarkFormat(mState.remark) : '',
            people: st.people,
            teamAmount: st.teamAmount,
            groupAmount: st.groupAmount,
            amount: st.amount
          });
        }
      });
    });

  let currentMasterRecords = [];
  const pager = window.CTA.createPagination({
    onChange: () => renderTable(currentMasterRecords)
  });

  const renderTable = (data) => {
    const tbody = $('master-tbody');
    const visibleData = (Array.isArray(data) ? data : []).filter(r => r.status !== 'draft');
    if (visibleData.length === 0) {
      currentMasterRecords = [];
      tbody.innerHTML = `<tr><td colspan="9" class="empty">查無符合條件的資料</td></tr>`;
      pager.render(0, 1, 1);
      return;
    }

    // 依更新時間（精確至毫秒）由新到舊排序，無更新時間者排在最下面
    visibleData.sort((a, b) => {
      const ta = a.updatedAt || 0;
      const tb = b.updatedAt || 0;
      if (!ta && !tb) return 0;
      if (!ta) return 1;
      if (!tb) return -1;
      return tb - ta;
    });

    currentMasterRecords = visibleData;
    const itemsPerPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(visibleData.length / itemsPerPage));
    const currentPage = Math.min(Math.max(1, pager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const pageData = visibleData.slice(startIndex, startIndex + itemsPerPage);
    pager.render(visibleData.length, totalPages, currentPage);

    tbody.innerHTML = pageData.map((r, idx) => `
      <tr>
        <td class="center">${startIndex + idx + 1}</td>
        <td class="center">${escapeHtml(r.name)}</td>
        <td class="center"><span class="status-badge ${window.CTA.getStatusBadgeClass(r.statusText)}">${escapeHtml(r.statusText)}</span></td>
        <td class="center u-s-9964cf53">${r.date || '<span class="blank">—</span>'}</td>
        <td class="center">${r.people > 0 ? r.people : '<span class="blank">0</span>'}</td>
        <td class="center">${r.teamAmount > 0 ? money(r.teamAmount) : '<span class="blank">NT$ 0</span>'}</td>
        <td class="center">${r.groupAmount > 0 ? money(r.groupAmount) : '<span class="blank">NT$ 0</span>'}</td>
        <td class="center">${r.amount > 0 ? money(r.amount) : '<span class="blank">NT$ 0</span>'}</td>
        <td class="center">
          <button type="button" class="btn primary small review-btn" data-id="${r.id}" data-name="${escapeHtml(r.name)}" data-status="${r.status}" data-statustext="${escapeHtml(r.statusText)}">詳細</button>
        </td>
      </tr>
    `).join('');

    // 綁定審核按鈕
    document.querySelectorAll('.review-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        openReviewModal(e.target.dataset);
      });
    });
  };

  // 初始渲染 (預設不載入資料，需等待選擇)
  $('master-tbody').innerHTML = `<tr><td colspan="9" class="empty">請選擇條件搜尋</td></tr>`;

  reviewDataReady.then(() => {
    // 若從編輯頁點擊「待審核」導轉過來，同步最新送審資訊並自動依網址參數撈出對應狀態資料
    try {
      const syncRaw = sessionStorage.getItem('cta_pending_sync');
      if (syncRaw) {
        const syncData = JSON.parse(syncRaw);
        const targetItem = heqiData.find(d => d.year === String(syncData.year) && d.name === syncData.name);
        if (targetItem && syncData.amount > 0) {
          targetItem.status = 'pending';
          targetItem.statusText = '待審核';
          targetItem.people = syncData.people;
          targetItem.teamAmount = syncData.teamAmount;
          targetItem.groupAmount = syncData.groupAmount;
          targetItem.amount = syncData.amount;
        }
        sessionStorage.removeItem('cta_pending_sync');
      }
    } catch (_) {}

    const urlParams = new URLSearchParams(window.location.search);
    const paramStatus = urlParams.get('status');

    if (paramStatus && Array.from($('filter-status').options).some(o => o.value === paramStatus)) {
      $('filter-status').value = paramStatus;
      $('filter-status').classList.remove('highlight-error');
      const yearFilter = getCurrentYear();
      let initialFiltered = heqiData.filter(d => d.year === yearFilter && d.status !== 'draft');
      if (paramStatus !== 'all') {
        initialFiltered = initialFiltered.filter(d => d.status === paramStatus);
      }
      pager.setPage(1);
      renderTable(initialFiltered);
    }
  });

  // 搜尋功能
  $('btn-search').addEventListener('click', async () => {
    const statusSelect = $('filter-status');
    if (!statusSelect.value) {
      statusSelect.classList.add('highlight-error');
      statusSelect.focus();
      return;
    }
    await reviewDataReady;
    
    $('table-loading').classList.remove('hidden');
    setTimeout(() => {
      const statusFilter = statusSelect.value;
      const yearFilter = getCurrentYear();
      let filtered = heqiData.filter(d => d.year === yearFilter && d.status !== 'draft');
      if(statusFilter && statusFilter !== 'all') {
        filtered = filtered.filter(d => d.status === statusFilter);
      }
      pager.setPage(1);
      renderTable(filtered);
      $('table-loading').classList.add('hidden');
    }, 300);
  });

  // 選擇改變時，移除紅框
  $('filter-status').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
  });

  // 清除功能
  $('btn-reset').addEventListener('click', () => {
    $('filter-status').value = 'all';
    $('filter-status').classList.remove('highlight-error');
    if (window.location.search && window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    
    // 預設清空後，表格資料呈現清空狀態 (直到使用者再次選擇並搜尋)
    currentMasterRecords = [];
    pager.setPage(1);
    pager.render(0, 1, 1);
    $('master-tbody').innerHTML = `<tr><td colspan="9" class="empty">請選擇條件搜尋</td></tr>`;
  });

  // ========== 審核彈窗邏輯 ==========
  let currentReviewId = null;
  let activeDetailTab = 'team';

  const tabs = document.querySelectorAll('.tab');
  const tableGroup = $('tbody-group');
  const tableTeam = $('tbody-team');
  const filterCheckbox = $('filter-paid');

  const updateKpiDisplay = () => {
    const item = heqiData.find(d => d.id === currentReviewId);
    $('kpi-total').textContent = money(item ? item.amount : 0);
    $('kpi-team-amount').textContent = money(item ? item.teamAmount : 0);
    $('kpi-group-amount').textContent = money(item ? item.groupAmount : 0);
  };

  const toggleRows = () => {
    const isChecked = filterCheckbox.checked;
    [tableTeam, tableGroup].forEach(tbl => {
      tbl.querySelectorAll('.no-payment').forEach(row => {
        row.classList.toggle('hidden', isChecked);
      });
      tbl.querySelectorAll('.has-payment').forEach(row => {
        row.classList.remove('hidden');
      });
      let seq = 1;
      tbl.querySelectorAll('tr:not(.empty-row):not(.hidden)').forEach(row => {
        if (row.cells[0]) row.cells[0].textContent = String(seq++);
      });
      const emptyRow = tbl.querySelector('.empty-row');
      if (emptyRow) {
        const visibleDataRows = tbl.querySelectorAll('tr:not(.empty-row):not(.hidden)').length;
        emptyRow.classList.toggle('hidden', visibleDataRows > 0);
      }
    });
  };
  filterCheckbox.addEventListener('change', toggleRows);

  const setRowState = (row, count, amount, members = []) => {
    if (!row) return;
    row.cells[2].textContent = String(count);
    row.cells[4].textContent = money(amount);
    row.dataset.members = JSON.stringify(members);
    if (amount > 0) {
      row.classList.remove('no-payment');
      row.classList.add('has-payment');
      row.cells[4].classList.add('has-pay-text');
      row.cells[4].classList.remove('no-pay-text');
    } else {
      row.classList.remove('has-payment');
      row.classList.add('no-payment');
      row.cells[4].classList.add('no-pay-text');
      row.cells[4].classList.remove('has-pay-text');
    }
  };

  const parseUnitLabel = (label) => {
    const unitPattern = new RegExp('^(.+?)\\s*\\(([隊組])\\)$');
    const m = label.match(unitPattern);
    return m ? { xieli: m[1].trim(), unit: m[2] } : { xieli: label, unit: '組' };
  };

  const buildUnitMembersList = (year, heqiName, unitLabel, totalCount, paidOverrides) => {
    const { xieli, unit } = parseUnitLabel(unitLabel);
    const key = `${year}|${heqiName}|${xieli}|${unit}`;
    const sourceRows = unitRecordsMap[key];

    if (Array.isArray(sourceRows) && sourceRows.length > 0) {
      return sortMembersByUnit(sourceRows.map((r, idx) => {
        const payments = Array.isArray(r.payments) ? r.payments : [];
        const unposted = payments.filter(p => !p.ledgerDate);
        const postedCount = payments.filter(p => Boolean(String(p.ledgerDate || '').trim())).length;
        const paidCount = postedCount;
        const currentTimes = unposted.length;
        const currentAmt = unposted.reduce((s, p) => s + Number(p.amount || 0), 0);
        const isFemaleRow = r.gender === '女' || unit === '組' || (!r.charity && Boolean(r.member));
        return {
          id: r.id || (idx + 1),
          memberId: r.memberId || '',
          gender: r.gender || (isFemaleRow ? '女' : '男'),
          unitType: unit,
          name: r.name || `慈濟人${idx + 1}`,
          member: r.member || '',
          charity: isFemaleRow ? '' : (r.charity || ''),
          paid: paidCount,
          times: currentTimes,
          amount: currentAmt,
          certYear: r.certYear || (r.charity === '02410' ? '1997' : '2010'),
          dharmaName: r.dharmaName || (r.charity === '02410' ? '本馨' : '—'),
          alive: r.alive || '存',
          ...(r.deceasedDate ? { deceasedDate: r.deceasedDate } : {}),
          ...(r.transferredOut ? { transferredOut: true } : {}),
          ...(r.transferredInFromUnit ? { transferredInFromUnit: r.transferredInFromUnit } : {}),
          ...(Array.isArray(r.changeHistory) ? { changeHistory: r.changeHistory } : {}),
          spouseMember: r.spouseMember || '',
          spouseCharity: r.spouseCharity || '',
          spouseId: r.spouseId || '—',
          spouseName: r.spouseName || '—',
          spouseDharma: r.spouseDharma || '—',
          spouseAlive: r.spouseAlive || '—',
          remark: r.remark || '',
          payments: payments.map(p => (
            (p && !String(p.settleDate || '').trim() && p.date)
              ? { ...p, settleDate: window.CTA.ReportHelper.computeQuarterSettleDate(p.date, year) }
              : p
          ))
        };
      }), unit);
    }

    // 其他模擬單位：依總人數與已繳明細補足完整會員列表
    const count = Math.max(Number(totalCount) || 20, paidOverrides.length);
    const list = [];
    const baseCode = (heqiName.charCodeAt(0) * 100 + xieli.charCodeAt(xieli.length - 1) * 10) % 70000 + 10000;

    paidOverrides.forEach((ov, i) => {
      const monthlyFee = ov.times > 0 ? Math.round(ov.amount / ov.times) : 200;
      const startM = 12 - ov.times + 1;
      const genPayments = Array.from({ length: ov.times }, (_, k) => ({
        month: Math.max(1, startM + k),
        amount: monthlyFee,
        date: ov.date || `${year}/11/10`,
        settleDate: `${year}/12/31`,
        ledgerDate: ''
      }));
      list.push({
        id: i + 1,
        name: ov.name || `慈濟人${i + 1}`,
        member: ov.member || '',
        charity: ov.charity || '',
        paid: 0,
        times: ov.times || 0,
        amount: ov.amount || 0,
        certYear: '2010',
        dharmaName: '—',
        alive: '存',
        spouseId: '—',
        spouseName: '—',
        spouseDharma: '—',
        spouseAlive: '—',
        remark: '',
        payments: genPayments
      });
    });

    for (let i = paidOverrides.length; i < count; i++) {
      const seq = i + 1;
      const codeStr = String(baseCode + seq).padStart(5, '0');
      list.push({
        id: seq,
        name: `慈濟人${seq}`,
        member: unit === '組' ? codeStr : '',
        charity: unit === '隊' ? codeStr : '',
        paid: 0,
        times: 0,
        amount: 0,
        certYear: '2010',
        dharmaName: '—',
        alive: '存',
        spouseId: '—',
        spouseName: '—',
        spouseDharma: '—',
        spouseAlive: '—',
        remark: '',
        payments: []
      });
    }
    return sortMembersByUnit(list, unit);
  };

  const openMemberDetailModal = (member, ctx) => {
    $('member-detail-title').textContent = `${ctx.year} 年度｜${ctx.heqiName} - ${ctx.unitLabel}（${member.name}）`;
    $('member-detail-body').innerHTML = window.CTA.buildMemberDetailHtml(member, {
      year: ctx.year,
      heqiName: ctx.heqiName,
      unitLabel: ctx.unitLabel,
      subheaderHtml: `<span class="u-s-22a11feb">已繳 ${member.paid} 次 ／ 本次繳交 ${member.times} 次</span>`
    });
    $('member-detail-modal').classList.remove('hidden');
  };

  const closeMemberDetail = () => $('member-detail-modal').classList.add('hidden');
  $('close-member-detail').addEventListener('click', closeMemberDetail);
  $('btn-member-detail-ok').addEventListener('click', closeMemberDetail);

  let currentUnitMembers = [];
  let currentUnitContext = null;

  const renderUnitMembersTable = () => {
    const onlyPaid = $('unit-filter-paid').checked;
    const list = onlyPaid ? currentUnitMembers.filter(m => m.amount > 0) : currentUnitMembers;
    const tbody = $('unit-detail-tbody');

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="9" class="empty">查無符合條件的資料</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((m, idx) => {
      const origIndex = currentUnitMembers.indexOf(m);
      const amtCls = m.amount > 0 ? 'center has-pay-text' : 'center no-pay-text';
      return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td class="center">${escapeHtml(m.name)}${renderMemberStatusBadges(m, currentUnitContext ? currentUnitContext.year : getCurrentYear(), currentUnitContext ? { heqi: currentUnitContext.heqiName, xieli: parseUnitLabel(currentUnitContext.unitLabel).xieli, unit: parseUnitLabel(currentUnitContext.unitLabel).unit } : null)}</td>
          <td class="center">${m.member ? escapeHtml(m.member) : '<span class="blank">—</span>'}</td>
          <td class="center">${m.charity ? escapeHtml(m.charity) : '<span class="blank">—</span>'}</td>
          <td class="center">${m.paid}</td>
          <td class="center">${m.times}</td>
          <td class="${amtCls}">${money(m.amount)}</td>
          <td class="center"><button type="button" class="btn primary small member-detail-btn" data-index="${origIndex}">詳細</button></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.member-detail-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const memberIdx = parseInt(e.currentTarget.dataset.index, 10);
        const member = currentUnitMembers[memberIdx];
        if (member && currentUnitContext) {
          openMemberDetailModal(member, currentUnitContext);
        }
      });
    });
  };

  $('unit-filter-paid').addEventListener('change', renderUnitMembersTable);

  const openUnitDetailModal = (row) => {
    const item = heqiData.find(d => d.id === currentReviewId);
    const year = item ? item.year : getCurrentYear();
    const heqiName = item ? item.name : '';
    const unitLabel = row.cells[1].textContent.trim();
    const paidCount = row.cells[2].textContent.trim();
    const totalCount = row.cells[3].textContent.trim();
    const amtText = row.cells[4].textContent.trim();
    const paidOverrides = JSON.parse(row.dataset.members || '[]');

    currentUnitContext = { year, heqiName, unitLabel };
    currentUnitMembers = buildUnitMembersList(year, heqiName, unitLabel, totalCount, paidOverrides);

    $('unit-detail-title').textContent = `${year} 年度｜${heqiName} - ${unitLabel}`;
    $('unit-detail-people').innerHTML = `${paidCount} / ${window.CTA.formatHeadcountDisplay(currentUnitMembers, year)}`;
    $('unit-detail-amount').textContent = amtText;
    $('unit-filter-paid').checked = false;

    renderUnitMembersTable();
    $('unit-detail-modal').classList.remove('hidden');
  };

  const closeUnitDetail = () => $('unit-detail-modal').classList.add('hidden');
  $('close-unit-detail').addEventListener('click', closeUnitDetail);
  $('btn-unit-detail-ok').addEventListener('click', closeUnitDetail);

  [tableTeam, tableGroup].forEach(tbl => {
    tbl.querySelectorAll('tr:not(.empty-row) button').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const row = e.target.closest('tr');
        if (row) openUnitDetailModal(row);
      });
    });
  });

  const openReviewModal = (dataset) => {
    currentReviewId = parseInt(dataset.id, 10);
    const item = heqiData.find(d => d.id === currentReviewId);
    const modalYear = item ? item.year : getCurrentYear();
    $('modal-title').textContent = `${modalYear} 年度｜${dataset.name} - 收入明細審核`;
    
    const badge = $('modal-status-badge');
    badge.className = `status-badge ${window.CTA.getStatusBadgeClass(dataset.statustext)}`;
    badge.textContent = dataset.statustext;

    // 預設切回「隊」頁籤
    activeDetailTab = 'team';
    tabs.forEach(t => t.classList.toggle('active', t.dataset.target === 'team'));
    tableTeam.classList.remove('hidden');
    tableGroup.classList.add('hidden');

    const btnApprove = $('btn-modal-approve');
    const btnReject = $('btn-modal-reject');
    const remark = $('remark');
    const tDate = $('transfer-date');
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    tDate.value = `${yyyy}-${mm}-${dd}`;
    
    const isDraft = dataset.status === 'draft';
    updateKpiDisplay();

    // 依各單位實際隊/組動態產生互愛協力明細列（總和與外層列表及 KPI 完全一致）
    const renderDynamicUnitRows = (tbodyEl, unitType) => {
      const strokeCol = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });
      const entries = [];
      if (!isDraft && item) {
        const prefix = `${item.year}|${item.name}|`;
        const suffix = `|${unitType}`;
        const matchingKeys = Object.keys(unitRecordsMap)
          .filter(k => k.startsWith(prefix) && k.endsWith(suffix))
          .sort((a, b) => strokeCol.compare(a.split('|')[2] || '', b.split('|')[2] || ''));
        if (matchingKeys.length > 0) {
          matchingKeys.forEach(k => {
            const xieliName = k.split('|')[2] || '';
            const rows = unitRecordsMap[k] || [];
            let pCount = 0;
            let amtSum = 0;
            rows.forEach(r => {
              const unp = (r.payments || []).filter(p => !String(p.ledgerDate || '').trim());
              if (unp.length > 0) {
                pCount += 1;
                amtSum += unp.reduce((s, p) => s + Number(p.amount || 0), 0);
              }
            });
            entries.push({
              label: `${xieliName} (${unitType})`,
              paidCount: pCount,
              totalHeadcount: rows.length > 0 ? window.CTA.formatHeadcountDisplay(rows, item.year) : '0',
              amount: amtSum,
              members: []
            });
          });
        } else {
          const ov = unitOverridesMap[`${item.year}|${item.name}`];
          const ovList = ov ? (unitType === '隊' ? (ov.team || []) : (ov.group || [])) : [];
          if (ovList.length > 0) {
            ovList.forEach((entry, i) => {
              entries.push({
                label: `互愛一 協力${i + 1} (${unitType})`,
                paidCount: entry.people || 0,
                totalHeadcount: String(Math.max(Number(entry.people) || 0, (entry.members || []).length || 10)),
                amount: entry.amount || 0,
                members: entry.members || []
              });
            });
          } else {
            const amt = unitType === '隊' ? (item.teamAmount || 0) : (item.groupAmount || 0);
            const ppl = unitType === '隊' ? (item.people || 0) : (amt > 0 ? 1 : 0);
            if (amt > 0 || ppl > 0) {
              entries.push({
                label: `互愛一 協力 (${unitType})`,
                paidCount: ppl,
                totalHeadcount: String(Math.max(ppl, 10)),
                amount: amt,
                members: []
              });
            }
          }
        }
      }

      const rowsHtml = entries.map((ent, idx) => {
        const hasPay = ent.amount > 0;
        const amtCellCls = hasPay ? 'center has-pay-text' : 'center no-pay-text';
        return `
          <tr class="${hasPay ? 'has-payment' : 'no-payment hidden'}" data-members='${escapeHtml(JSON.stringify(ent.members))}'>
            <td class="center">${idx + 1}</td>
            <td>${escapeHtml(ent.label)}</td>
            <td class="center">${ent.paidCount}</td>
            <td class="center">${String(ent.totalHeadcount)}</td>
            <td class="${amtCellCls}">${money(ent.amount)}</td>
            <td class="center"><button type="button" class="btn primary small">詳細</button></td>
          </tr>
        `;
      }).join('');

      tbodyEl.innerHTML = `${rowsHtml}
        <tr class="empty-row ${entries.some(e => e.amount > 0) ? 'hidden' : ''}">
          <td colspan="6" class="empty">查無符合條件的資料</td>
        </tr>`;

      tbodyEl.querySelectorAll('tr:not(.empty-row) button').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const row = e.target.closest('tr');
          if (row) openUnitDetailModal(row);
        });
      });
      return entries.length;
    };

    const teamTabCount = renderDynamicUnitRows(tableTeam, '隊');
    const groupTabCount = renderDynamicUnitRows(tableGroup, '組');
    tabs.forEach(t => {
      if (t.dataset.target === 'team') t.textContent = `隊 (${teamTabCount})`;
      if (t.dataset.target === 'group') t.textContent = `組 (${groupTabCount})`;
    });
    toggleRows();

    if(dataset.status === 'pending') {
      btnApprove.classList.remove('hidden');
      btnReject.classList.remove('hidden');
      remark.value = '';
      remark.placeholder = '可選填備註...';
      remark.disabled = false;
    } else if (dataset.status === 'approved') {
      btnApprove.classList.add('hidden');
      btnReject.classList.add('hidden');
      const rawDate = item ? (item.date || item.updatedAtStr || '') : '';
      const approvedDate = rawDate ? rawDate.slice(0, 16) : '';
      remark.value = (item && item.remark)
        ? normalizeRemarkFormat(item.remark)
        : (approvedDate ? `${approvedDate} 已由${window.CTA.getOperatorName()}核可。` : `已由${window.CTA.getOperatorName()}核可。`);
      remark.disabled = true;
    } else if (dataset.status === 'revise') {
      btnApprove.classList.add('hidden');
      btnReject.classList.add('hidden');
      const rawDate = item ? (item.date || item.updatedAtStr || '') : '';
      const reviseDate = rawDate ? rawDate.slice(0, 16) : '';
      remark.value = (item && item.remark)
        ? normalizeRemarkFormat(item.remark)
        : (reviseDate ? `${reviseDate} 已由${window.CTA.getOperatorName()}退回修正。` : `已由${window.CTA.getOperatorName()}退回修正。`);
      remark.disabled = true;
    } else {
      btnApprove.classList.add('hidden');
      btnReject.classList.add('hidden');
      remark.value = '';
      remark.placeholder = '尚未送出編輯資料';
      remark.disabled = true;
    }

    $('review-modal').classList.remove('hidden');
    document.body.classList.add('modal-open-lock'); // 防止背景滾動
  };

  const closeReviewModal = () => {
    $('review-modal').classList.add('hidden');
    document.body.classList.remove('modal-open-lock');
  };
  $('close-review').addEventListener('click', closeReviewModal);
  $('btn-modal-close').addEventListener('click', closeReviewModal);

  // 頁籤切換（同步更新 (隊) 總金額 / (組) 總金額）
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeDetailTab = tab.dataset.target;
      if(activeDetailTab === 'group') {
        tableGroup.classList.remove('hidden');
        tableTeam.classList.add('hidden');
      } else {
        tableTeam.classList.remove('hidden');
        tableGroup.classList.add('hidden');
      }
      updateKpiDisplay();
      toggleRows();
    });
  });


  const syncMasterStatusStorage = async (year, heqiName, statusText, amount = 0, remark = '', actionDateStr = '') => {
    try {
      const raw = localStorage.getItem('cta_income_master_state_v1');
      const map = raw ? (JSON.parse(raw) || {}) : {};
      const yh = `${year}|${heqiName}`;
      const tsStr = actionDateStr || window.CTA.getNowMsRecord().display;
      map[yh] = Object.assign({}, map[yh], { status: statusText, totalAmount: amount, remark, updatedAtStr: tsStr });
      window.CTA.safeSetStorage('cta_income_master_state_v1', map);
    } catch (_) {}
    if (window.CTA && typeof window.CTA.syncIncomeApprovalToLedger === 'function') {
      await window.CTA.syncIncomeApprovalToLedger({ year, heqiName, amount, statusText, remark });
    }
  };

  const getNowRecord = () => {
    window.CTA.syncRecordedFloorMs(heqiData);
    const rec = window.CTA.getNowMsRecord();
    return { display: rec.display, fullMs: rec.fullMs, updatedAt: rec.ms };
  };

  window.CTA.registerModalEsc('review-modal', closeReviewModal);
  window.CTA.registerModalEsc('unit-detail-modal', closeUnitDetail);
  window.CTA.registerModalEsc('member-detail-modal', closeMemberDetail);

  // 核可
  $('btn-modal-approve').addEventListener('click', () => {
    const item = heqiData.find(d => d.id === currentReviewId);
    if (!item) return;

    window.CTA.confirm(
      `您確定核可「${item.name}」嗎？<br>核可後，表單將送往「待列帳」。`,
      { title: '確認核可', okClass: 'btn btn-approve', okText: '✓ 核可' },
      () => {
        const remarkVal = $('remark').value.trim();
        const nowRec = getNowRecord();
        const opName = window.CTA.getOperatorName();
        item.status = 'approved';
        item.statusText = '待列帳';
        item.date = nowRec.display;
        item.fullDate = nowRec.fullMs;
        item.updatedAt = nowRec.updatedAt;
        item.remark = remarkVal ? `${item.date} ${remarkVal} - 由${opName}核可` : `${item.date} 已由${opName}核可。`;
        syncMasterStatusStorage(item.year, item.name, '待列帳', item.amount, item.remark, item.date);

        toast('已成功核可該筆收入明細並送交列帳。');
        closeReviewModal();
        $('btn-search').click();
      }
    );
  });

  // 退回 (不核可)
  $('btn-modal-reject').addEventListener('click', () => {
    const item = heqiData.find(d => d.id === currentReviewId);
    if (!item) return;

    window.CTA.confirm(
      `您確定不核可「${item.name}」嗎？<br>不核可後，表單將退回「待修正」。`,
      { title: '確認不核可', okClass: 'btn btn-reject', okText: '✕ 不核可' },
      () => {
        const remarkVal = $('remark').value.trim();
        const nowRec = getNowRecord();
        const opName = window.CTA.getOperatorName();
        item.status = 'revise';
        item.statusText = '待修正';
        item.date = nowRec.display;
        item.fullDate = nowRec.fullMs;
        item.updatedAt = nowRec.updatedAt;
        item.remark = remarkVal ? `${item.date} ${remarkVal} - 由${opName}退回修正` : `${item.date} 已由${opName}退回修正。`;
        syncMasterStatusStorage(item.year, item.name, '待修正', item.amount, item.remark, item.date);

        toast('已將該筆明細退回修正。');
        closeReviewModal();
        $('btn-search').click();
      }
    );
  });

});
