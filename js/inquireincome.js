document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, money, escapeAttr , escapeHtml } = window.CTA;
const renderMemberStatusBadges = (m) => {
  if (window.CTA && typeof window.CTA.buildMemberStatusBadgesHtml === 'function') {
    return window.CTA.buildMemberStatusBadgesHtml(m);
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

  const { sortMembersByUnit } = window.CTA;
  const formatXieliLabel = (u) => {
    if (!u) return '';
    const unitType = u.unitType || '隊';
    const heqi = String(u.heqi || '').trim();
    let raw = String(u.xieli || u.unitLabel || '').trim();
    if (heqi && raw.startsWith(heqi)) {
      raw = raw.slice(heqi.length).trim();
    }
    if (raw.endsWith(` (${unitType})`)) return raw;
    if (raw.endsWith(`(${unitType})`)) return `${raw.slice(0, -(`(${unitType})`.length)).trim()} (${unitType})`;
    if (raw.endsWith(unitType)) return `${raw.slice(0, -unitType.length).trim()} (${unitType})`;
    return raw ? `${raw} (${unitType})` : '';
  };
  const formatFullUnitTitle = (u) => {
    if (!u) return '';
    const heqi = String(u.heqi || '').trim();
    const xieli = formatXieliLabel(u);
    return [heqi, xieli].filter(Boolean).join(' - ');
  };
  let inquireData = [];
  let filteredUnits = [];
  let currentUnitObj = null;

  // 和氣組別：可下拉選擇亦可輸入文字篩選的 Combo-box
  const heqiInput = $('filter-heqi');
  let comboOptions = [];

  const closeUnitDetailModal = () => $('unit-detail-modal').classList.add('hidden');
  $('close-unit-detail').addEventListener('click', closeUnitDetailModal);
  $('btn-unit-detail-ok').addEventListener('click', closeUnitDetailModal);
  window.CTA.registerModalEsc('unit-detail-modal', closeUnitDetailModal);

  const ensureUnitDetailFilterControls = () => {
    const kpiPeopleEl = $('kpi-people');
    const kpiRow = kpiPeopleEl ? kpiPeopleEl.closest('.kpi-row') : null;
    if (kpiRow && !$('inquire-show-inactive-checkbox')) {
      const choiceHtml = `
        <div class="choice" style="margin-left:auto; display:inline-flex; align-items:center; gap:12px;">
          <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer; font-size:14px; font-weight:600; color:#334155;">
            <input type="checkbox" id="inquire-filter-paid-checkbox" style="width:17px;height:17px;accent-color:#0869ed;cursor:pointer;margin:0;">顯示本次繳款
          </label>
          <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer; font-size:14px; font-weight:600; color:#334155;">
            <input type="checkbox" id="inquire-show-inactive-checkbox" checked style="width:17px;height:17px;accent-color:#0869ed;cursor:pointer;margin:0;">顯示停用
          </label>
        </div>
      `;
      kpiRow.style.display = 'flex';
      kpiRow.style.alignItems = 'center';
      kpiRow.style.flexWrap = 'wrap';
      kpiRow.insertAdjacentHTML('beforeend', choiceHtml);
      $('inquire-filter-paid-checkbox')?.addEventListener('change', renderMemberTable);
      $('inquire-show-inactive-checkbox')?.addEventListener('change', renderMemberTable);
    }
  };

  const openUnitDetailModal = (unitObj) => {
    currentUnitObj = unitObj;
    ensureUnitDetailFilterControls();
    if ($('inquire-filter-paid-checkbox')) $('inquire-filter-paid-checkbox').checked = false;
    if ($('inquire-show-inactive-checkbox')) $('inquire-show-inactive-checkbox').checked = true;
    renderMemberTable();
    $('unit-detail-modal').classList.remove('hidden');
  };

  const getUnitTotalAmount = (u) => {
    const members = Array.isArray(u && u.members) ? u.members : [];
    return members.reduce((sum, m) => {
      const payments = Array.isArray(m.payments) ? m.payments : [];
      return sum + payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    }, 0);
  };

  const buildComboOptions = () => {
    const yearVal = $('filter-year').value;
    const unitVal = getUnit();
    const heqiSet = new Set();
    const xieliSet = new Set();

    inquireData.forEach(item => {
      if (String(item.year) !== yearVal) return;
      if (unitVal !== '全部' && item.unitType !== unitVal) return;
      if (getUnitTotalAmount(item) <= 0) return;

      if (item.heqi) heqiSet.add(item.heqi);
      const xLbl = formatXieliLabel(item);
      if (xLbl) xieliSet.add(xLbl);
    });

    const compareHeqiOrder = (window.CTA && window.CTA.ReportHelper && window.CTA.ReportHelper.compareHeqiByRegionAndStroke)
      ? (a, b) => window.CTA.ReportHelper.compareHeqiByRegionAndStroke(a, b)
      : (a, b) => window.CTA.compareStroke(a, b);
    const list = [];
    Array.from(heqiSet).sort(compareHeqiOrder).forEach(h => list.push({ value: h, tag: '組別' }));
    Array.from(xieliSet).sort(compareHeqiOrder).forEach(x => list.push({ value: x, tag: '互愛協力' }));
    comboOptions = list;
  };

  const heqiCombo = window.CTA.createComboSelect({
    inputId: 'filter-heqi',
    autoWidth: true,
    wrapId: 'heqi-combo-wrap',
    menuId: 'heqi-combo-menu',
    clearBtnId: 'btn-clear-heqi',
    toggleBtnId: 'btn-toggle-heqi',
    getOptions: () => comboOptions,
    beforeOpen: async () => { await dataReady; buildComboOptions(); },
    emptyText: '無相符組別，可直接按「搜尋」比對關鍵字',
    filterOptions: (all, kw) => kw
      ? all.filter(opt => opt.value.toLowerCase().includes(kw))
      : all.filter(opt => opt.tag === '組別'),
    renderOption: (opt, { kw, isSelected, isHighlighted, idx, val }) => {
      const tagHtml = kw ? `<span class="combo-option-tag">${opt.tag}</span>` : '';
      return `<div class="combo-option-item ${isSelected ? 'selected' : ''} ${isHighlighted ? 'highlighted' : ''}" role="option" data-idx="${idx}" data-val="${escapeAttr(val)}"><span>${escapeHtml(val)}</span>${tagHtml}</div>`;
    },
    onEnter: () => executeSearch()
  });

  let baseIncomeMasterJson = null;
  const refreshInquireData = () => {
    if (!baseIncomeMasterJson) return;
    inquireData = window.CTA.extractInquireDatasets(window.CTA.getLatestDatasets(baseIncomeMasterJson));
    buildComboOptions();
  };

  // 從唯一收入帳務總表 json/data.json 載入資料（並即時合併跨頁異動快取）
  const dataReady = (async () => {
    if (window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.loadWorkflowState === 'function') {
      await window.CTA.MemberChangesWorkflow.loadWorkflowState();
    }
    return window.CTA.fetchJson('json/data.json');
  })().then(incomeMaster => {
      baseIncomeMasterJson = incomeMaster;
      refreshInquireData();
    })
    .catch(err => {
      console.error('讀取 json/data.json 失敗：', err);
      inquireData = [];
      buildComboOptions();
    });

  window.addEventListener('storage', (e) => {
    if (e.key === 'cta_member_changes_workflow_v4' || e.key === 'cta_income_master_state_v1' || e.key === 'cta_income_ledger_state_v1') {
      refreshInquireData();
    }
  });

  const openAlertModal = (msg) => window.CTA.alert(msg, () => heqiInput.focus());

  // 關閉會員詳細彈窗（僅透過 ✕ / 關閉按鈕 或 Esc）
  const closeMemberDetail = () => $('member-detail-modal').classList.add('hidden');
  $('close-member-detail').addEventListener('click', closeMemberDetail);
  $('btn-member-detail-ok').addEventListener('click', closeMemberDetail);
  window.CTA.registerModalEsc('member-detail-modal', closeMemberDetail);

  const calcMemberStats = (m) => {
    const payments = Array.isArray(m.payments) ? m.payments : [];
    const times = payments.length;
    const totalAmount = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    return { times, totalAmount };
  };

  const openMemberDetailModal = (member, unitObj) => {
    const stats = calcMemberStats(member);
    $('member-detail-title').textContent = `${unitObj.year} 年度｜${formatFullUnitTitle(unitObj)}（${escapeHtml(member.name)}）`;

    const payments = Array.isArray(member.payments) ? member.payments : [];
    $('member-detail-body').innerHTML = window.CTA.buildMemberDetailHtml(member, {
      year: unitObj.year,
      heqiName: unitObj.heqi || '',
      unitLabel: formatXieliLabel(unitObj),
      heqiFieldLabel: '和氣名稱',
      unitFieldLabel: '組別名稱',
      subheaderHtml: `<span style="font-size: 14px; color: #556477; font-weight: 500;">繳交 ${stats.times} 次 ／ 合計 NT$ ${money(stats.totalAmount)}</span>`
    });
    const historyBtn = $('btn-member-history');
    if (historyBtn) {
      historyBtn.onclick = () => {
        const qs = new URLSearchParams({
          code: member.member || member.charity || '',
          member: String(member.member || '').trim(),
          charity: String(member.charity || '').trim(),
          name: String(member.name || '').trim(),
          startYear: String(unitObj.year || $('filter-year').value || new Date().getFullYear()),
          endYear: String(unitObj.year || $('filter-year').value || new Date().getFullYear()),
          auto: '1'
        });
        window.open(`historypayment.html?${qs.toString()}`, '_blank');
      };
    }
    $('member-detail-modal').classList.remove('hidden');
  };

  const renderMemberTable = () => {
    const tbody = $('member-list-tbody');
    const unitObj = currentUnitObj;
    if (!unitObj) return;

    const qKeyword = cleanTrim($('filter-member-keyword').value).toLowerCase();
    const hasMemberFilter = Boolean(qKeyword);

    const allMembers = sortMembersByUnit(Array.isArray(unitObj.members) ? unitObj.members : [], unitObj.unitType);
    const isActiveMember = (m) => !m.transferredOut && String(m.alive || '').trim() !== '歿';
    const totalUnitPeople = allMembers.filter(isActiveMember).length;
    const totalUnitAmount = allMembers.reduce((sum, m) => sum + calcMemberStats(m).totalAmount, 0);

    $('selected-unit-title').textContent = `${unitObj.year} 年度｜${formatFullUnitTitle(unitObj)}`;

    const isShowInactive = !$('inquire-show-inactive-checkbox') || $('inquire-show-inactive-checkbox').checked;
    const isFilterPaidOnly = Boolean($('inquire-filter-paid-checkbox') && $('inquire-filter-paid-checkbox').checked);

    let displayMembers = allMembers;
    if (hasMemberFilter) {
      displayMembers = displayMembers.filter(m => 
        (m.name || '').toLowerCase().includes(qKeyword) ||
        (m.member || '').toLowerCase().includes(qKeyword) ||
        (m.charity || '').toLowerCase().includes(qKeyword)
      );
    }
    if (!isShowInactive) {
      displayMembers = displayMembers.filter(m => !window.CTA.isMemberInactive(m));
    }
    if (isFilterPaidOnly) {
      displayMembers = displayMembers.filter(m => calcMemberStats(m).totalAmount > 0);
    }
    
    // Update KPI inside modal to reflect the displayed (filtered) members with headcount breakdown
    const filteredPeopleDisplay = window.CTA.formatHeadcountDisplay(displayMembers, unitObj.year);
    const filteredAmount = displayMembers.reduce((sum, m) => sum + calcMemberStats(m).totalAmount, 0);
    $('kpi-people').innerHTML = filteredPeopleDisplay;
    $('kpi-amount').textContent = money(filteredAmount);

    if (displayMembers.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty">查無符合條件的資料</td></tr>';
      return;
    }

    tbody.innerHTML = displayMembers.map((m, idx) => {
      const stats = calcMemberStats(m);
      const isMatched = hasMemberFilter && (
        (m.name || '').toLowerCase().includes(qKeyword) ||
        (m.member || '').toLowerCase().includes(qKeyword) ||
        (m.charity || '').toLowerCase().includes(qKeyword)
      );
      const origIdx = allMembers.indexOf(m);
      return `
        <tr class="${isMatched ? 'matched-member' : ''}">
          <td class="center">${idx + 1}</td>
          <td>${escapeHtml(m.name)}${renderMemberStatusBadges(m)}</td>
          <td>${escapeHtml(m.member || '')}</td>
          <td>${escapeHtml(m.charity || '')}</td>
          <td class="center">${stats.times}</td>
          <td class="num-col">${stats.totalAmount > 0 ? money(stats.totalAmount) : '<span class="blank">0</span>'}</td>
          <td class="center"><button type="button" class="btn primary small btn-detail" data-m-idx="${origIdx}">詳細</button></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-detail').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const mIdx = parseInt(e.currentTarget.dataset.mIdx, 10);
        const member = allMembers[mIdx];
        if (member) openMemberDetailModal(member, unitObj);
      });
    });
  };

  const normalizeInquireHeadcountLabels = () => {
    document.querySelectorAll('th, .kpi-item, .kpi-row, label, span, div').forEach(el => {
      if (el.childNodes && el.childNodes.length) {
        el.childNodes.forEach(node => {
          if (node.nodeType === Node.TEXT_NODE && node.nodeValue && /總人數[（(]含[^）)]*[）)]/.test(node.nodeValue)) {
            node.nodeValue = node.nodeValue.replace(/總人數[（(]含[^）)]*[）)]/g, '總人數');
          }
        });
      }
    });
  };

  const ensureInquireHeadcountNotes = () => {
    normalizeInquireHeadcountLabels();
    const sumTbl = $('unit-summary-table');
    const sumPanel = sumTbl ? sumTbl.closest('.panel') : null;
    if (sumPanel && !sumPanel.querySelector('.headcount-footnote')) {
      sumPanel.insertAdjacentHTML('beforeend', '<div class="headcount-footnote">註：總人數包含轉出、轉入、歿、停用。</div>');
    }
    const modalBody = $('unit-detail-modal') ? $('unit-detail-modal').querySelector('.modal-body') : null;
    if (modalBody && !modalBody.querySelector('.headcount-footnote')) {
      modalBody.insertAdjacentHTML('beforeend', '<div class="headcount-footnote in-modal">註：總人數包含轉出、轉入、歿、停用。</div>');
    }
  };
  ensureInquireHeadcountNotes();

  const pager = window.CTA.createPagination({
    onChange: () => renderUnitSummaryTable()
  });

  const renderUnitSummaryTable = () => {
    const tbody = $('unit-summary-tbody');
    const unitVal = getUnit();
    $('unit-count-pill').textContent = `查詢結果，${filteredUnits.length} 筆`;

    const totalSum = filteredUnits.reduce((acc, u) => acc + getUnitTotalAmount(u), 0);
    const totalPill = $('unit-total-pill');
    if (filteredUnits.length > 0) {
      totalPill.textContent = `總金額 NT$ ${money(totalSum)}`;
      totalPill.style.display = 'inline-block';
    } else {
      totalPill.style.display = 'none';
    }

    if (filteredUnits.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty">查無符合條件的資料</td></tr>`;
      pager.render(0, 1, 1);
      return;
    }

    const itemsPerPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(filteredUnits.length / itemsPerPage));
    const currentPage = Math.min(Math.max(1, pager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const pageUnits = filteredUnits.slice(startIndex, startIndex + itemsPerPage);
    pager.render(filteredUnits.length, totalPages, currentPage);

    tbody.innerHTML = pageUnits.map((u, idx) => {
      const members = Array.isArray(u.members) ? u.members : [];
      const totalPeopleDisplay = window.CTA.formatHeadcountDisplay(members, u.year);
      const totalAmt = members.reduce((sum, m) => sum + calcMemberStats(m).totalAmount, 0);

      return `
        <tr>
          <td class="center">${startIndex + idx + 1}</td>
          <td>${escapeHtml(u.heqi || '')}</td>
          <td>${escapeHtml(formatXieliLabel(u))}</td>
          <td class="center">${totalPeopleDisplay}</td>
          <td class="num-col">${money(totalAmt)}</td>
          <td class="center"><button type="button" class="btn primary small btn-unit-detail" data-unit-idx="${startIndex + idx}">詳細</button></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-unit-detail').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const uIdx = parseInt(e.currentTarget.dataset.unitIdx, 10);
        const unitObj = filteredUnits[uIdx];
        if (unitObj) openUnitDetailModal(unitObj);
      });
    });
  };

  const getUnit = () => {
    const checked = document.querySelector('input[name="unit"]:checked');
    return checked ? checked.value : '全部';
  };

  const executeSearch = async () => {
    const qHeqiRaw = cleanTrim($('filter-heqi').value);
    const qKeywordRaw = cleanTrim($('filter-member-keyword').value);
    $('filter-heqi').value = qHeqiRaw;
    $('filter-member-keyword').value = qKeywordRaw;
    if (!qHeqiRaw && !qKeywordRaw) {
      openAlertModal('請選擇「和氣組別」或輸入「快速搜尋」再按搜尋！');
      return;
    }

    await dataReady;
    refreshInquireData();

    $('left-loading').classList.remove('hidden');

    setTimeout(() => {
      const yearVal = $('filter-year').value;
      const unitVal = getUnit();
      const qHeqi = qHeqiRaw.toLowerCase();
      const qKeyword = qKeywordRaw.toLowerCase();
      const hasMemberFilter = Boolean(qKeyword);

      filteredUnits = inquireData.filter(u => {
        if (String(u.year) !== yearVal) return false;
        if (unitVal !== '全部' && u.unitType !== unitVal) return false;
        if (getUnitTotalAmount(u) <= 0) return false;
        if (qHeqi) {
          const hay = `${escapeHtml(u.heqi || '')} ${formatXieliLabel(u)}`.toLowerCase();
          if (!hay.includes(qHeqi)) return false;
        }
        if (hasMemberFilter) {
          const members = Array.isArray(u.members) ? u.members : [];
          const anyMatch = members.some(m =>
            (m.name || '').toLowerCase().includes(qKeyword) ||
            (m.member || '').toLowerCase().includes(qKeyword) ||
            (m.charity || '').toLowerCase().includes(qKeyword)
          );
          if (!anyMatch) return false;
        }
        return true;
      });

      sortFilteredUnits();
      pager.setPage(1);
      renderUnitSummaryTable();
      $('left-loading').classList.add('hidden');
    }, 250);
  };

  const getXieliBaseText = (u) => {
    return formatXieliLabel(u).replace(/\s*\((?:隊|組)\)\s*$/, '').trim();
  };

  const sortFilteredUnits = () => {
    filteredUnits.sort((a, b) => {
      const rankA = a.unitType === '隊' ? 0 : 1;
      const rankB = b.unitType === '隊' ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;

      const compareHeqiOrder = (window.CTA && window.CTA.ReportHelper && window.CTA.ReportHelper.compareHeqiByRegionAndStroke)
        ? (x, y) => window.CTA.ReportHelper.compareHeqiByRegionAndStroke(x, y)
        : (x, y) => window.CTA.compareStroke(x, y);
      const heqiCmp = compareHeqiOrder(String(a.heqi || ''), String(b.heqi || ''));
      if (heqiCmp !== 0) return heqiCmp;

      return window.CTA.compareStroke(getXieliBaseText(a), getXieliBaseText(b));
    });
  };

  $('btn-search').addEventListener('click', executeSearch);

  // 所有篩選條件（年份、和氣組別、隊/組、快速搜尋）皆於點擊「搜尋」按鈕後才更新畫面內容

  // 支援在文字欄位按 Enter 直接搜尋
  ['filter-member-keyword'].forEach(id => {
    const el = $(id);
    if (el) {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          executeSearch();
        }
      });
    }
  });

  // 清除功能
  $('btn-reset').addEventListener('click', () => {
    $('filter-year').value = '2026';
    heqiCombo.setValue('');
    document.querySelector('input[name="unit"][value="全部"]').checked = true;
    $('filter-member-keyword').value = '';

    filteredUnits = [];
    currentUnitObj = null;
    pager.setPage(1);
    pager.render(0, 1, 1);
    buildComboOptions();
    $('unit-count-pill').textContent = '查詢結果，0 筆';
    $('unit-total-pill').style.display = 'none';
    $('unit-summary-tbody').innerHTML = '<tr><td colspan="6" class="empty">請選擇條件搜尋</td></tr>';
  });
});
