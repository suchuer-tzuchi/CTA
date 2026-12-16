(() => {
  'use strict';

  const { $, money, escapeHtml, fetchJson, alert: openAlertModal, bindSelectAutoWidth, sortMembersByUnit, ReportHelper } = window.CTA;
  const { formatSettleDateTitle, getPaymentsInQuarter, syncHeqiReportFilterOptions } = ReportHelper;

  let baseIncomeMasterJson = null;
  let allDatasetList = [];
  const refreshLatestReportDatasets = () => {
    if (baseIncomeMasterJson) {
      allDatasetList = window.CTA.getLatestDatasets(baseIncomeMasterJson);
    }
  };
  let lastSummaryDisplayedGroups = [];
  let lastQueryContext = null;
  let filterPaidOnly = true;
  let drilldownTarget = null;
  let syncHeqiWidth = () => {};
  let syncQuarterWidth = () => {};
  let syncYearWidth = () => {};
  let syncUnitWidth = () => {};
  let syncTypeWidth = () => {};

  const getUnitValue = () => ($('heqi-unit-select')?.value || '全部').trim();
  const setUnitValue = (val) => {
    const el = $('heqi-unit-select');
    if (el && (val === '全部' || val === '隊' || val === '組')) {
      el.value = val;
      syncUnitWidth();
    }
  };

  const getReportTypeValue = () => ($('heqi-report-type-select')?.value || 'summary').trim();
  const setReportTypeValue = (val) => {
    const el = $('heqi-report-type-select');
    if (el && (val === 'summary' || val === 'detail')) {
      el.value = val;
      syncTypeWidth();
    }
  };

  const formatXieliWithSpace = (rawXieli) =>
    String(rawXieli || '').replace(/\s*\((?:隊|組)\)\s*$/, '').replace(/\s+/g, ' ').trim();

  const syncFilterOptions = (preserveSelection = true) => syncHeqiReportFilterOptions({
    yearSel: $('heqi-year-select'),
    quarterSel: $('heqi-quarter-select'),
    heqiSel: $('heqi-heqi-select'),
    allDatasetList,
    preserveSelection,
    syncQuarterWidth,
    syncHeqiWidth
  });

  const buildHeqiGroups = (year, quarterKey, heqi, unit) => {
    const yStr = String(year || '2026').trim();
    const isAllUnit = unit === '全部';
    const targetUnit = unit === '組' ? '組' : '隊';
    const formStatus = ReportHelper.getHeqiFormStatus
      ? ReportHelper.getHeqiFormStatus(yStr, heqi, baseIncomeMasterJson, allDatasetList)
      : '待審核';

    if (formStatus !== '待審核') {
      return { groups: [] };
    }

    const matchedFromData = allDatasetList
      .filter(ds => {
        if (String(ds.year || '2026') !== yStr || String(ds.heqi || '').trim() !== heqi) return false;
        const dsUnit = String(ds.unit || '組').trim();
        return isAllUnit ? (dsUnit === '隊' || dsUnit === '組') : (dsUnit === targetUnit);
      })
      .sort((a, b) => {
        const cmpXieli = window.CTA.compareStroke(String(a.xieli || ''), String(b.xieli || ''));
        if (cmpXieli !== 0) return cmpXieli;
        return (String(a.unit || '').trim() === '隊' ? 0 : 1) - (String(b.unit || '').trim() === '隊' ? 0 : 1);
      });

    const groups = matchedFromData.map(ds => {
      const dsUnit = String(ds.unit || '組').trim() === '組' ? '組' : '隊';
      const sortedRows = sortMembersByUnit(ds.rows || [], dsUnit);
      const groupTitle = `${formatXieliWithSpace(ds.xieli)} (${dsUnit})`;

      let paidPeople = 0, groupAmount = 0;
      let committeePeople = 0, committeeAmount = 0;
      let cichengPeople = 0, cichengAmount = 0;
      const paidRows = [];

      const memberRows = sortedRows.map(r => {
        const pays = getPaymentsInQuarter(r, quarterKey);
        const times = pays.length;
        const amount = pays.reduce((s, p) => s + Number(p.amount || 0), 0);

        if (times > 0 && amount > 0) {
          paidPeople += 1;
          paidRows.push(r);
          groupAmount += amount;
          if (dsUnit === '組') { committeePeople += 1; committeeAmount += amount; }
          else { cichengPeople += 1; cichengAmount += amount; }
        }

        const memCode = String(r.member || '').trim();
        const chaCode = String(r.charity || '').trim();
        const codes = (dsUnit === '隊' ? [chaCode, memCode] : [memCode, chaCode]).filter(Boolean);
        return { name: String(r.name || '').trim(), codes, times, amount };
      });

      return {
        xieliRaw: ds.xieli,
        unit: dsUnit,
        groupTitle,
        paidPeople,
        paidHeadcountStats: window.CTA.calcHeadcountBreakdown(paidRows, year),
        headcountStats: window.CTA.calcHeadcountBreakdown(sortedRows, year),
        totalPeople: sortedRows.length,
        groupAmount,
        committeePeople,
        committeeAmount,
        cichengPeople,
        cichengAmount,
        memberRows
      };
    });

    return { groups };
  };

  const sumHeadcountStats = (list) => (Array.isArray(list) ? list : []).reduce((acc, g) => {
    const st = g.headcountStats || { total: g.totalPeople || 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };
    acc.total += Number(st.total || 0);
    acc.deceased += Number(st.deceased || 0);
    acc.transferredOut += Number(st.transferredOut || 0);
    acc.transferredIn += Number(st.transferredIn || 0);
    acc.inactive += Number(st.inactive || 0);
    return acc;
  }, { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 });

  const sumPaidHeadcountStats = (list) => (Array.isArray(list) ? list : []).reduce((acc, g) => {
    const st = g.paidHeadcountStats || { total: g.paidPeople || 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };
    acc.total += Number(st.total || 0);
    acc.deceased += Number(st.deceased || 0);
    acc.transferredOut += Number(st.transferredOut || 0);
    acc.transferredIn += Number(st.transferredIn || 0);
    acc.inactive += Number(st.inactive || 0);
    return acc;
  }, { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 });

  const renderDetailReportHtml = ({ year, quarterKey, heqi, unit, reportData, targetFilter = null }) => {
    const settleTitle = formatSettleDateTitle(year, quarterKey);
    const displayUnitLabel = targetFilter?.unit || unit;
    const fullHeader = `${settleTitle} ${heqi} 和氣區 聯誼活動金收入明細 (${displayUnitLabel})`;
    const allGroups = reportData.groups || [];
    const targetGroups = targetFilter
      ? allGroups.filter(g => g.xieliRaw === targetFilter.xieliRaw && g.unit === targetFilter.unit)
      : allGroups;

    const isAllUnit = !targetFilter && unit === '全部';
    const totalPaidPeople = targetGroups.reduce((s, g) => s + g.paidPeople, 0);
    const totalAllPeopleDisplay = window.CTA.formatHeadcountDisplay(sumHeadcountStats(targetGroups));
    const totalAllAmount = targetGroups.reduce((s, g) => s + g.groupAmount, 0);
    const teamPaidAmount = targetGroups.filter(g => g.unit === '隊').reduce((s, g) => s + g.groupAmount, 0);
    const groupPaidAmount = targetGroups.filter(g => g.unit === '組').reduce((s, g) => s + g.groupAmount, 0);

    const groupTablesHtml = targetGroups.map(g => {
      const visibleMembers = filterPaidOnly ? g.memberRows.filter(m => Number(m.amount || 0) > 0) : g.memberRows;
      const membersHtml = visibleMembers.length > 0
        ? visibleMembers.map((m, idx) => `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c">${escapeHtml(m.name)}</td>
              <td class="c">${m.codes.length ? `<span style="font-variant-numeric: tabular-nums;">${m.codes.map(escapeHtml).join(' / ')}</span>` : ''}</td>
              <td class="c">${m.times}</td>
              <td class="c">${money(m.amount)}</td>
            </tr>`).join('')
        : `<tr><td colspan="5" class="c" style="color:#64748b; padding:16px;">查無繳款金額資料</td></tr>`;

      return `
        <div class="heqi-detail-group-box">
          <div class="heqi-group-subbanner">
            <div class="heqi-group-subbanner-title">${escapeHtml(g.groupTitle)}</div>
            <div class="heqi-group-subbanner-stats">
              <span>繳交人數 / 總人數：<strong>${g.paidPeople} / ${window.CTA.formatHeadcountDisplay(g.headcountStats)}</strong></span>
              <span class="heqi-title-sep">│</span>
              <span>總額：<strong class="heqi-total-amt">${money(g.groupAmount)}</strong></span>
            </div>
          </div>
          <div class="heqi-table-scroll">
            <table class="heqi-detail-table">
              <thead>
                <tr>
                  <th style="width: 10%;">序</th>
                  <th style="width: 28%;">姓名</th>
                  <th style="width: 26%;">委員號 / 慈誠號</th>
                  <th style="width: 16%;">次數</th>
                  <th style="width: 20%;">金額</th>
                </tr>
              </thead>
              <tbody>${membersHtml}</tbody>
            </table>
          </div>
        </div>`;
    }).join('');

    const detailRightStatsHtml = isAllUnit
      ? `<span>(隊) 總金額：<strong>${money(teamPaidAmount)}</strong></span><span class="heqi-title-sep">│</span>
         <span>(組) 總金額：<strong>${money(groupPaidAmount)}</strong></span><span class="heqi-title-sep">│</span>
         <span>合計：<strong class="heqi-total-amt">${money(totalAllAmount)}</strong></span>`
      : `<span>繳交人數 / 總人數：<strong>${totalPaidPeople} / ${totalAllPeopleDisplay}</strong></span><span class="heqi-title-sep">│</span>
         <span>合計：<strong class="heqi-total-amt">${money(totalAllAmount)}</strong></span>`;

    return `
      <div class="heqi-header-banner">
        <div class="heqi-header-left">
          <span class="heqi-main-title">和氣收入總表</span>
          <span class="heqi-title-sep">│</span>
          <h1 class="heqi-title">${escapeHtml(fullHeader)}</h1>
        </div>
        <div class="heqi-header-right">
          <label class="heqi-filter-paid-label no-print"><input type="checkbox" id="heqi-filter-paid-checkbox" ${filterPaidOnly ? 'checked' : ''}>顯示繳款金額</label>
          <span class="heqi-title-sep no-print">│</span>
          ${detailRightStatsHtml}
          <span class="pill new-apply">明細</span>
          ${targetFilter ? `<button type="button" class="btn small no-print" id="btn-heqi-back-summary">返回統計</button>` : ''}
        </div>
      </div>
      <div class="heqi-detail-groups-list">${groupTablesHtml}</div><div class="headcount-footnote">註：總人數包含轉出、轉入、歿、停用。</div>`;
  };

  const renderSummaryReportHtml = ({ year, quarterKey, heqi, unit, reportData }) => {
    const settleTitle = formatSettleDateTitle(year, quarterKey);
    const fullHeader = `${settleTitle} ${heqi} 和氣區 聯誼活動金收入彙總表 (${unit})`;
    const { groups } = reportData;
    const isAllUnit = unit === '全部';
    const isGroupUnit = unit === '組';

    const displayGroups = filterPaidOnly
      ? groups.filter(g => (isAllUnit ? g.groupAmount : (isGroupUnit ? g.committeeAmount : g.cichengAmount)) > 0)
      : groups;
    lastSummaryDisplayedGroups = displayGroups;

    const singlePaidPeople = groups.reduce((s, g) => s + g.paidPeople, 0);
    const singleAllPeopleDisplay = window.CTA.formatHeadcountDisplay(sumHeadcountStats(groups));
    const sumPaidStats = sumPaidHeadcountStats(groups);
    const sumTotalPeopleDisplay = window.CTA.formatHeadcountDisplay(sumPaidStats);
    const sumTotalAmt = groups.reduce((s, g) => s + g.groupAmount, 0);

    if (isAllUnit) {
      const sumCommitteePeople = groups.reduce((s, g) => s + g.committeePeople, 0);
      const sumCommitteeAmt = groups.reduce((s, g) => s + g.committeeAmount, 0);
      const sumCichengPeople = groups.reduce((s, g) => s + g.cichengPeople, 0);
      const sumCichengAmt = groups.reduce((s, g) => s + g.cichengAmount, 0);

      const rowsHtml = displayGroups.length > 0
        ? displayGroups.map((g, idx) => `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c">${escapeHtml(g.groupTitle)}</td>
              <td class="c">${g.committeePeople}</td>
              <td class="c">${money(g.committeeAmount)}</td>
              <td class="c">${g.cichengPeople}</td>
              <td class="c">${money(g.cichengAmount)}</td>
              <td class="c">${window.CTA.formatHeadcountDisplay(g.paidHeadcountStats)}</td>
              <td class="c">${money(g.groupAmount)}</td>
              <td class="c no-print"><button type="button" class="btn primary small btn-heqi-group-detail" data-idx="${idx}">明細</button></td>
            </tr>`).join('')
        : `<tr><td colspan="9" class="c" style="color:#64748b; padding:18px;">查無繳款金額資料</td></tr>`;

      return `
        <div class="heqi-header-banner">
          <div class="heqi-header-left">
            <span class="heqi-main-title">和氣收入總表</span>
            <span class="heqi-title-sep">│</span>
            <h1 class="heqi-title">${escapeHtml(fullHeader)}</h1>
          </div>
          <div class="heqi-header-right">
            <label class="heqi-filter-paid-label no-print"><input type="checkbox" id="heqi-filter-paid-checkbox" ${filterPaidOnly ? 'checked' : ''}>顯示繳款金額</label>
            <span class="heqi-title-sep no-print">│</span>
            <span>(隊) 總金額：<strong>${money(sumCichengAmt)}</strong></span>
            <span class="heqi-title-sep">│</span>
            <span>(組) 總金額：<strong>${money(sumCommitteeAmt)}</strong></span>
            <span class="heqi-title-sep">│</span>
            <span>合計：<strong class="heqi-total-amt">${money(sumTotalAmt)}</strong></span>
            <span class="pill success">統計</span>
          </div>
        </div>
        <div class="heqi-table-scroll">
          <table class="heqi-summary-table">
            <thead>
              <tr>
                <th style="width: 7%;">序</th>
                <th style="width: 23%;">協力組隊別</th>
                <th style="width: 9%;">人數</th>
                <th style="width: 12%;">委員金額</th>
                <th style="width: 9%;">人數</th>
                <th style="width: 12%;">慈誠金額</th>
                <th style="width: 9%;">總人數</th>
                <th style="width: 12%;">總金額</th>
                <th class="no-print" style="width: 7%;">明細</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
              <tr class="heqi-total-row">
                <td></td><td class="c">合計</td>
                <td class="c">${sumCommitteePeople}</td><td class="c">${money(sumCommitteeAmt)}</td>
                <td class="c">${sumCichengPeople}</td><td class="c">${money(sumCichengAmt)}</td>
                <td class="c">${sumTotalPeopleDisplay}</td><td class="c">${money(sumTotalAmt)}</td>
                <td class="no-print"></td>
              </tr>
            </tbody>
          </table>
        </div><div class="headcount-footnote">註：總人數包含轉出、轉入、歿、停用。</div>`;
    }

    const roleAmountHeader = isGroupUnit ? '委員金額' : '慈誠金額';
    const sumRolePeople = groups.reduce((s, g) => s + (isGroupUnit ? g.committeePeople : g.cichengPeople), 0);
    const sumRoleAmt = groups.reduce((s, g) => s + (isGroupUnit ? g.committeeAmount : g.cichengAmount), 0);

    const rowsHtml = displayGroups.length > 0
      ? displayGroups.map((g, idx) => `
          <tr>
            <td class="c">${idx + 1}</td>
            <td class="c">${escapeHtml(g.groupTitle)}</td>
            <td class="c">${isGroupUnit ? g.committeePeople : g.cichengPeople}</td>
            <td class="c">${money(isGroupUnit ? g.committeeAmount : g.cichengAmount)}</td>
            <td class="c">${window.CTA.formatHeadcountDisplay(g.paidHeadcountStats)}</td>
            <td class="c">${money(g.groupAmount)}</td>
            <td class="c no-print"><button type="button" class="btn primary small btn-heqi-group-detail" data-idx="${idx}">明細</button></td>
          </tr>`).join('')
      : `<tr><td colspan="7" class="c" style="color:#64748b; padding:18px;">查無繳款金額資料</td></tr>`;

    return `
      <div class="heqi-header-banner">
        <div class="heqi-header-left">
          <span class="heqi-main-title">和氣收入總表</span>
          <span class="heqi-title-sep">│</span>
          <h1 class="heqi-title">${escapeHtml(fullHeader)}</h1>
        </div>
        <div class="heqi-header-right">
          <label class="heqi-filter-paid-label no-print"><input type="checkbox" id="heqi-filter-paid-checkbox" ${filterPaidOnly ? 'checked' : ''}>顯示繳款金額</label>
          <span class="heqi-title-sep no-print">│</span>
          <span>繳交人數 / 總人數：<strong>${singlePaidPeople} / ${singleAllPeopleDisplay}</strong></span>
          <span class="heqi-title-sep">│</span>
          <span>合計：<strong class="heqi-total-amt">${money(sumTotalAmt)}</strong></span>
          <span class="pill success">統計</span>
        </div>
      </div>
      <div class="heqi-table-scroll">
        <table class="heqi-summary-table">
          <thead>
            <tr>
              <th style="width: 9%;">序</th>
              <th style="width: 27%;">協力組隊別</th>
              <th style="width: 14%;">人數</th>
              <th style="width: 16%;">${roleAmountHeader}</th>
              <th style="width: 12%;">總人數</th>
              <th style="width: 14%;">總金額</th>
              <th class="no-print" style="width: 8%;">明細</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr class="heqi-total-row">
              <td></td><td class="c">合計</td>
              <td class="c">${sumRolePeople}</td><td class="c">${money(sumRoleAmt)}</td>
              <td class="c">${sumTotalPeopleDisplay}</td><td class="c">${money(sumTotalAmt)}</td>
              <td class="no-print"></td>
            </tr>
          </tbody>
        </table>
      </div><div class="headcount-footnote">註：總人數包含轉出、轉入、歿、停用。</div>`;
  };

  const hidePreview = () => {
    drilldownTarget = null;
    $('heqi-preview-panel')?.classList.remove('hidden');
    $('heqi-export-actions')?.classList.add('hidden');
    const container = $('heqi-sheet-container');
    if (container) container.innerHTML = '<div class="empty">請選擇結帳年度、結帳日 (季) 與和氣組別進行查詢</div>';
    document.title = '收入管理｜和氣收入總表';
  };

  const executeQuery = (targetFilter = null) => {
    refreshLatestReportDatasets();
    drilldownTarget = targetFilter?.xieliRaw ? targetFilter : null;
    const yearSel = $('heqi-year-select');
    const quarterSel = $('heqi-quarter-select');
    const heqiSel = $('heqi-heqi-select');

    const year = yearSel.value.trim();
    const quarterKey = quarterSel.value.trim();
    const heqi = heqiSel.value.trim();
    const unit = getUnitValue();
    const reportType = getReportTypeValue();

    [yearSel, quarterSel, heqiSel].forEach(el => el.classList.remove('highlight-error'));

    const firstInvalid = !year ? yearSel : (!quarterKey ? quarterSel : (!heqi ? heqiSel : null));
    if (firstInvalid) {
      firstInvalid.classList.add('highlight-error');
      firstInvalid.focus();
      openAlertModal('請完整選擇「結帳年度」、「結帳日 (季)」與「和氣組別」！');
      return;
    }

    const reportData = buildHeqiGroups(year, quarterKey, heqi, unit);
    if (!reportData.groups.length) {
      hidePreview();
      openAlertModal(`查無「${year} 年度｜${heqi}（${unit}）」的「待審核」表單資料！`);
      return;
    }

    const container = $('heqi-sheet-container');
    const loading = $('table-loading');
    $('heqi-preview-panel').classList.remove('hidden');
    loading.classList.remove('hidden');

    lastQueryContext = { year, quarterKey, heqi, unit, reportType, reportData, targetFilter: drilldownTarget };

    const renderPreviewContent = () => {
      if (!lastQueryContext) return;
      container.innerHTML = lastQueryContext.reportType === 'summary'
        ? renderSummaryReportHtml(lastQueryContext)
        : renderDetailReportHtml(lastQueryContext);

      $('heqi-filter-paid-checkbox')?.addEventListener('change', (e) => {
        filterPaidOnly = Boolean(e.target.checked);
        renderPreviewContent();
      });

      container.querySelectorAll('.btn-heqi-group-detail').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const g = lastSummaryDisplayedGroups[Number(e.currentTarget.dataset.idx)];
          if (g) {
            setReportTypeValue('detail');
            executeQuery({ xieliRaw: g.xieliRaw, unit: g.unit });
          }
        });
      });

      $('btn-heqi-back-summary')?.addEventListener('click', () => {
        setReportTypeValue('summary');
        executeQuery(null);
      });
    };

    setTimeout(() => {
      renderPreviewContent();
      $('heqi-export-actions').classList.remove('hidden');
      document.title = `和氣收入總表_${window.CTA.getExportTimestamp()}`;
      loading.classList.add('hidden');
    }, 150);
  };

  const init = async () => {
    const [dataRes, mmRes] = await Promise.all([
      fetchJson('json/data.json'),
      fetchJson('json/member_master.json')
    ]);
    baseIncomeMasterJson = dataRes;
    allDatasetList = window.CTA.getLatestDatasets(dataRes);
    const wfCache = window.CTA.getMemberChangesWorkflowCache();
    const memberMasterList = (wfCache && Array.isArray(wfCache.dbMembers) && wfCache.dbMembers.length > 0)
      ? wfCache.dbMembers
      : ((mmRes && Array.isArray(mmRes.members)) ? mmRes.members : []);

    const memberNoToName = new Map();
    memberMasterList.forEach(m => {
      const memNo = String(m.member || '').trim();
      if (memNo && m.unitType === '組') memberNoToName.set(memNo, String(m.name || '').trim());
    });
    allDatasetList.forEach(ds => {
      if ((ds.unit || '組') === '隊' && Array.isArray(ds.rows)) {
        ds.rows = ds.rows.map(r => {
          const sp = String(r.spouseName || '').trim();
          const memNo = String(r.member || '').trim();
          return ((!sp || sp === '—') && memNo && memberNoToName.has(memNo))
            ? { ...r, spouseName: memberNoToName.get(memNo) }
            : r;
        });
      }
    });

    if (typeof bindSelectAutoWidth === 'function') {
      syncYearWidth = bindSelectAutoWidth('heqi-year-select', { minWidth: 120, extraPadding: 48 });
      syncQuarterWidth = bindSelectAutoWidth('heqi-quarter-select', { minWidth: 195, extraPadding: 84 });
      syncHeqiWidth = bindSelectAutoWidth('heqi-heqi-select', { minWidth: 185, extraPadding: 52 });
      syncUnitWidth = bindSelectAutoWidth('heqi-unit-select', { minWidth: 120, extraPadding: 48 });
      syncTypeWidth = bindSelectAutoWidth('heqi-report-type-select', { minWidth: 120, extraPadding: 48 });
    }

    syncFilterOptions(false);

    const params = new URLSearchParams(window.location.search);
    const pYear = params.get('year'), pQuarter = params.get('quarter'), pHeqi = params.get('heqi');
    const pUnit = params.get('unit'), pType = params.get('type');

    if (pYear && [...$('heqi-year-select').options].some(o => o.value === pYear)) {
      $('heqi-year-select').value = pYear;
      syncYearWidth();
    }
    if (pUnit === '全部' || pUnit === '隊' || pUnit === '組') setUnitValue(pUnit);
    syncFilterOptions(false);

    if (pQuarter && [...$('heqi-quarter-select').options].some(o => o.value === pQuarter)) {
      $('heqi-quarter-select').value = pQuarter;
      syncFilterOptions(true);
    }
    if (pHeqi && [...$('heqi-heqi-select').options].some(o => o.value === pHeqi)) {
      $('heqi-heqi-select').value = pHeqi;
      syncHeqiWidth();
    }
    if (pType === 'detail' || pType === 'summary') setReportTypeValue(pType);
    if ($('heqi-quarter-select').value && $('heqi-heqi-select').value) executeQuery(null);
  };

  $('heqi-year-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncFilterOptions(false);
    hidePreview();
  });
  $('heqi-quarter-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncFilterOptions(true);
  });
  $('heqi-heqi-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncHeqiWidth();
  });
  $('heqi-unit-select').addEventListener('change', () => {
    syncFilterOptions(true);
    hidePreview();
  });
  $('btn-heqi-query').addEventListener('click', () => executeQuery(null));
  $('btn-heqi-reset').addEventListener('click', () => {
    const curYear = String(new Date().getFullYear());
    $('heqi-year-select').value = [...$('heqi-year-select').options].some(o => o.value === curYear) ? curYear : '2026';
    filterPaidOnly = true;
    setUnitValue('全部');
    setReportTypeValue('summary');
    syncFilterOptions(false);
    ['heqi-year-select', 'heqi-quarter-select', 'heqi-heqi-select'].forEach(id => $(id).classList.remove('highlight-error'));
    syncYearWidth();
    hidePreview();
  });
  const exportHeqiReportXlsx = () => {
    if (!lastQueryContext || typeof window.CTA.exportStyledXlsx !== 'function') return;
    const { year, quarterKey, heqi, unit, reportType, reportData, targetFilter } = lastQueryContext;
    const settleTitle = formatSettleDateTitle(year, quarterKey);

    if (reportType === 'detail') {
      const displayUnitLabel = targetFilter?.unit || unit;
      const fullHeader = `${settleTitle} ${heqi} 和氣區 聯誼活動金收入明細 (${displayUnitLabel})`;
      const allGroups = reportData.groups || [];
      const targetGroups = targetFilter
        ? allGroups.filter(g => g.xieliRaw === targetFilter.xieliRaw && g.unit === targetFilter.unit)
        : allGroups;

      const totalPaidPeople = targetGroups.reduce((s, g) => s + g.paidPeople, 0);
      const totalAllPeopleDisplay = window.CTA.formatHeadcountText(sumHeadcountStats(targetGroups));
      const totalAllAmount = targetGroups.reduce((s, g) => s + g.groupAmount, 0);

      const xlsxRows = [];
      targetGroups.forEach(g => {
        xlsxRows.push({
          type: 'subtotal',
          cells: [
            { v: g.groupTitle, fmt: 'text' },
            { v: `繳交人數 / 總人數：${g.paidPeople} / ${window.CTA.formatHeadcountText(g.headcountStats)}`, fmt: 'text' },
            { v: '', fmt: 'text' },
            { v: '小計', fmt: 'text' },
            { v: Number(g.groupAmount || 0), fmt: 'int' }
          ]
        });
        const visibleMembers = filterPaidOnly ? g.memberRows.filter(m => Number(m.amount || 0) > 0) : g.memberRows;
        visibleMembers.forEach((m, idx) => {
          xlsxRows.push({
            type: 'data',
            cells: [
              { v: idx + 1, fmt: 'int' },
              { v: m.name, fmt: 'text' },
              { v: m.codes.join(' / '), fmt: 'text' },
              { v: Number(m.times || 0), fmt: 'int' },
              { v: Number(m.amount || 0), fmt: 'int' }
            ]
          });
        });
      });

      xlsxRows.push({
        type: 'grand',
        cells: [
          { v: '', fmt: 'text' },
          { v: '合計', fmt: 'text' },
          { v: `${totalPaidPeople} / ${totalAllPeopleDisplay}`, fmt: 'text' },
          { v: '', fmt: 'text' },
          { v: Number(totalAllAmount || 0), fmt: 'cta' }
        ]
      });

      const titleBanner = `和氣收入總表（明細）\n${fullHeader}\n繳交人數 / 總人數：${totalPaidPeople} / ${totalAllPeopleDisplay} ｜ 合計：${money(totalAllAmount)}`;
      window.CTA.exportStyledXlsx({
        filename: `和氣收入明細總表_${window.CTA.getExportTimestamp()}.xlsx`,
        sheetName: '和氣收入明細總表',
        titleText: titleBanner,
        headers: ['序', '姓名', '委員號 / 慈誠號', '次數', '金額'],
        rows: xlsxRows,
        colWidths: [10, 24, 26, 14, 18],
        footerNote: '註：總人數包含轉出、轉入、歿、停用。'
      });
      return;
    }

    const fullHeader = `${settleTitle} ${heqi} 和氣區 聯誼活動金收入彙總表 (${unit})`;
    const { groups } = reportData;
    const isAllUnit = unit === '全部';
    const isGroupUnit = unit === '組';
    const displayGroups = filterPaidOnly
      ? groups.filter(g => (isAllUnit ? g.groupAmount : (isGroupUnit ? g.committeeAmount : g.cichengAmount)) > 0)
      : groups;
    const sumPaidStats = sumPaidHeadcountStats(groups);
    const formatPaidCell = (stats) => {
      const disp = window.CTA.formatHeadcountText(stats);
      return /^\d+$/.test(disp) ? { v: Number(disp), fmt: 'int' } : { v: disp, fmt: 'text' };
    };
    const sumTotalAmt = groups.reduce((s, g) => s + g.groupAmount, 0);

    if (isAllUnit) {
      const sumCommitteePeople = groups.reduce((s, g) => s + g.committeePeople, 0);
      const sumCommitteeAmt = groups.reduce((s, g) => s + g.committeeAmount, 0);
      const sumCichengPeople = groups.reduce((s, g) => s + g.cichengPeople, 0);
      const sumCichengAmt = groups.reduce((s, g) => s + g.cichengAmount, 0);

      const xlsxRows = displayGroups.map((g, idx) => ({
        type: 'data',
        cells: [
          { v: idx + 1, fmt: 'int' },
          { v: g.groupTitle, fmt: 'text' },
          { v: Number(g.committeePeople || 0), fmt: 'int' },
          { v: Number(g.committeeAmount || 0), fmt: 'int' },
          { v: Number(g.cichengPeople || 0), fmt: 'int' },
          { v: Number(g.cichengAmount || 0), fmt: 'int' },
          formatPaidCell(g.paidHeadcountStats),
          { v: Number(g.groupAmount || 0), fmt: 'int' }
        ]
      }));
      xlsxRows.push({
        type: 'grand',
        cells: [
          { v: '', fmt: 'text' },
          { v: '合計', fmt: 'text' },
          { v: Number(sumCommitteePeople || 0), fmt: 'int' },
          { v: Number(sumCommitteeAmt || 0), fmt: 'int' },
          { v: Number(sumCichengPeople || 0), fmt: 'int' },
          { v: Number(sumCichengAmt || 0), fmt: 'int' },
          formatPaidCell(sumPaidStats),
          { v: Number(sumTotalAmt || 0), fmt: 'cta' }
        ]
      });

      const titleBanner = `和氣收入總表（統計）\n${fullHeader}\n(隊) 總金額：${money(sumCichengAmt)} ｜ (組) 總金額：${money(sumCommitteeAmt)} ｜ 合計：${money(sumTotalAmt)}`;
      window.CTA.exportStyledXlsx({
        filename: `和氣收入總表_${window.CTA.getExportTimestamp()}.xlsx`,
        sheetName: '和氣收入總表',
        titleText: titleBanner,
        headers: ['序', '協力組隊別', '人數', '委員金額', '人數', '慈誠金額', '總人數', '總金額'],
        rows: xlsxRows,
        colWidths: [10, 26, 12, 16, 12, 16, 26, 18],
        footerNote: '註：總人數包含轉出、轉入、歿、停用。'
      });
    } else {
      const roleAmountHeader = isGroupUnit ? '委員金額' : '慈誠金額';
      const sumRolePeople = groups.reduce((s, g) => s + (isGroupUnit ? g.committeePeople : g.cichengPeople), 0);
      const sumRoleAmt = groups.reduce((s, g) => s + (isGroupUnit ? g.committeeAmount : g.cichengAmount), 0);
      const singlePaidPeople = groups.reduce((s, g) => s + g.paidPeople, 0);
      const singleAllPeopleDisplay = window.CTA.formatHeadcountText(sumHeadcountStats(groups));

      const xlsxRows = displayGroups.map((g, idx) => ({
        type: 'data',
        cells: [
          { v: idx + 1, fmt: 'int' },
          { v: g.groupTitle, fmt: 'text' },
          { v: Number(isGroupUnit ? g.committeePeople : g.cichengPeople), fmt: 'int' },
          { v: Number(isGroupUnit ? g.committeeAmount : g.cichengAmount), fmt: 'int' },
          formatPaidCell(g.paidHeadcountStats),
          { v: Number(g.groupAmount || 0), fmt: 'int' }
        ]
      }));
      xlsxRows.push({
        type: 'grand',
        cells: [
          { v: '', fmt: 'text' },
          { v: '合計', fmt: 'text' },
          { v: Number(sumRolePeople || 0), fmt: 'int' },
          { v: Number(sumRoleAmt || 0), fmt: 'int' },
          formatPaidCell(sumPaidStats),
          { v: Number(sumTotalAmt || 0), fmt: 'cta' }
        ]
      });

      const titleBanner = `和氣收入總表（統計）\n${fullHeader}\n繳交人數 / 總人數：${singlePaidPeople} / ${singleAllPeopleDisplay} ｜ 合計：${money(sumTotalAmt)}`;
      window.CTA.exportStyledXlsx({
        filename: `和氣收入總表_${window.CTA.getExportTimestamp()}.xlsx`,
        sheetName: '和氣收入總表',
        titleText: titleBanner,
        headers: ['序', '協力組隊別', '人數', roleAmountHeader, '總人數', '總金額'],
        rows: xlsxRows,
        colWidths: [10, 28, 14, 18, 26, 18],
        footerNote: '註：總人數包含轉出、轉入、歿、停用。'
      });
    }
  };

  $('btn-heqi-excel')?.addEventListener('click', exportHeqiReportXlsx);
  $('btn-heqi-print').addEventListener('click', () => {
    document.title = `和氣收入總表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });

  init();
})();
