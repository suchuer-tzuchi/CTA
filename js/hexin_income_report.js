(() => {
  'use strict';

  const { $, money, escapeHtml, fetchJson, alert: openAlertModal, bindSelectAutoWidth, mergeIncomeDatasets, buildHeqiMappings, ReportHelper } = window.CTA;
  const { QUARTER_META, getPaymentsInQuarter, populateScopeDropdowns, syncQuarterDropdownOptions, resolveGroupedAreas } = ReportHelper;

  let baseIncomeMasterJson = null;
  let allDatasetList = [];
  const refreshLatestReportDatasets = () => {
    if (baseIncomeMasterJson) {
      allDatasetList = window.CTA.getLatestDatasets(baseIncomeMasterJson);
    }
  };
  let sharedMaster = {};
  let setupWorkData = {};
  let codeToHeqiMap = new Map();
  let lastQueryContext = null;
  let filterPaidOnly = true;

  let syncYearWidth = () => {};
  let syncQuarterWidth = () => {};
  let syncAreaWidth = () => {};
  let syncRegionWidth = () => {};
  let syncUnitWidth = () => {};

  const getUnitValue = () => ($('hexin-unit-select')?.value || '全部').trim();
  const setUnitValue = (val) => {
    const el = $('hexin-unit-select');
    if (el && (val === '全部' || val === '隊' || val === '組')) {
      el.value = val;
      syncUnitWidth();
    }
  };

  const syncQuarterOptions = (preserveSelection = true) => syncQuarterDropdownOptions({
    yearSel: $('hexin-year-select'),
    quarterSel: $('hexin-quarter-select'),
    allDatasetList,
    preserveSelection,
    syncQuarterWidth
  });

  const buildHexinSummaryRows = (year, quarterKey, targetHeqis) => {
    const yStr = String(year || '2026').trim();

    return targetHeqis.map(hq => {
      const formStatus = ReportHelper.getHeqiFormStatus
        ? ReportHelper.getHeqiFormStatus(yStr, hq.name, baseIncomeMasterJson, allDatasetList)
        : '待列帳';

      const matchedDatasets = (formStatus === '待列帳')
        ? allDatasetList.filter(ds =>
            String(ds.year || '2026') === yStr && String(ds.heqi || '').trim() === hq.name
          )
        : [];

      let groupPeople = 0, groupAmount = 0;
      let teamPeople = 0, teamAmount = 0;
      const groupPaidRows = [];
      const teamPaidRows = [];

      matchedDatasets.forEach(ds => {
        const dsUnit = String(ds.unit || '組').trim() === '隊' ? '隊' : '組';
        const rows = Array.isArray(ds.rows) ? ds.rows : [];

        rows.forEach(r => {
          const pays = getPaymentsInQuarter(r, quarterKey);
          const amt = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
          if (pays.length > 0 && amt > 0) {
            if (dsUnit === '組') { groupPeople += 1; groupAmount += amt; groupPaidRows.push(r); }
            else { teamPeople += 1; teamAmount += amt; teamPaidRows.push(r); }
          }
        });
      });

      const groupBd = window.CTA.calcHeadcountBreakdown(groupPaidRows, year);
      const teamBd = window.CTA.calcHeadcountBreakdown(teamPaidRows, year);
      const groupTotalHeadcount = groupBd.total;
      const teamTotalHeadcount = teamBd.total;

      const totalBd = {
        total: groupBd.total + teamBd.total,
        deceased: groupBd.deceased + teamBd.deceased,
        transferredOut: groupBd.transferredOut + teamBd.transferredOut,
        transferredIn: groupBd.transferredIn + teamBd.transferredIn,
        inactive: groupBd.inactive + teamBd.inactive
      };

      return {
        code: hq.code,
        heqiName: hq.name,
        displayLabel: hq.code && hq.code !== hq.name ? `${hq.code} ${hq.name}` : hq.name,
        groupPeople, groupAmount, groupTotalHeadcount, groupBd,
        teamPeople, teamAmount, teamTotalHeadcount, teamBd,
        totalPaidPeople: groupPeople + teamPeople,
        totalPeople: groupTotalHeadcount + teamTotalHeadcount,
        totalBd,
        totalAmount: groupAmount + teamAmount
      };
    });
  };

  const renderHexinReportHtml = ({ year, quarterKey, scopeLabel, unit, rows }) => {
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    const fullHeader = `${year}年 ${meta.quarterLabel} ${scopeLabel} 聯誼活動金收入彙總表 (${unit})`;
    const isTeamOnly = unit === '隊';
    const isGroupOnly = unit === '組';

    const emptyBd = () => ({ total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 });
    const addBd = (t, s) => {
      if (!s) return;
      t.total += Number(s.total || 0);
      t.deceased += Number(s.deceased || 0);
      t.transferredOut += Number(s.transferredOut || 0);
      t.transferredIn += Number(s.transferredIn || 0);
      t.inactive += Number(s.inactive || 0);
    };

    const normalizedRows = rows.map(r => {
      const gPeople = isTeamOnly ? 0 : r.groupPeople;
      const gAmt = isTeamOnly ? 0 : r.groupAmount;
      const tPeople = isGroupOnly ? 0 : r.teamPeople;
      const tAmt = isGroupOnly ? 0 : r.teamAmount;
      const rowBd = emptyBd();
      if (!isTeamOnly) addBd(rowBd, r.groupBd);
      if (!isGroupOnly) addBd(rowBd, r.teamBd);
      return {
        ...r,
        groupPeople: gPeople, groupAmount: gAmt,
        teamPeople: tPeople, teamAmount: tAmt,
        totalPaidPeople: gPeople + tPeople,
        totalPeople: rowBd.total,
        rowBd,
        totalAmount: gAmt + tAmt
      };
    });

    const displayRows = filterPaidOnly ? normalizedRows.filter(r => r.totalAmount > 0) : normalizedRows;
    const sumGroupPeople = normalizedRows.reduce((s, r) => s + r.groupPeople, 0);
    const sumGroupAmt = normalizedRows.reduce((s, r) => s + r.groupAmount, 0);
    const sumTeamPeople = normalizedRows.reduce((s, r) => s + r.teamPeople, 0);
    const sumTeamAmt = normalizedRows.reduce((s, r) => s + r.teamAmount, 0);
    const sumAllPeople = normalizedRows.reduce((s, r) => s + r.totalPeople, 0);
    const sumAllAmt = normalizedRows.reduce((s, r) => s + r.totalAmount, 0);
    const sumAllBd = emptyBd();
    normalizedRows.forEach(r => addBd(sumAllBd, r.rowBd));

    const rowsHtml = displayRows.length > 0
      ? displayRows.map((r, idx) => `
          <tr>
            <td class="c">${idx + 1}</td>
            <td class="c">${escapeHtml(r.displayLabel)}</td>
            <td class="c">${r.teamPeople}</td>
            <td class="c">${money(r.teamAmount)}</td>
            <td class="c">${r.groupPeople}</td>
            <td class="c">${money(r.groupAmount)}</td>
            <td class="c">${window.CTA.formatHeadcountDisplay(r.rowBd)}</td>
            <td class="c">${money(r.totalAmount)}</td>
          </tr>`).join('')
      : `<tr><td colspan="8" class="c" style="color:#64748b; padding:18px;">查無繳款金額資料</td></tr>`;

    return `
      <div class="hexin-header-banner">
        <div class="hexin-header-left">
          <span class="hexin-main-title">合心收入彙總表</span>
          <span class="hexin-title-sep">│</span>
          <h1 class="hexin-title">${escapeHtml(fullHeader)}</h1>
        </div>
        <div class="hexin-header-right">
          <label class="hexin-filter-paid-label no-print"><input type="checkbox" id="hexin-filter-paid-checkbox" ${filterPaidOnly ? 'checked' : ''}>顯示繳款金額</label>
          <span class="hexin-title-sep no-print">│</span>
          ${isGroupOnly ? '' : `<span>(隊) 金額：<strong>${money(sumTeamAmt)}</strong></span><span class="hexin-title-sep">│</span>`}
          ${isTeamOnly ? '' : `<span>(組) 金額：<strong>${money(sumGroupAmt)}</strong></span><span class="hexin-title-sep">│</span>`}
          <span>總金額：<strong class="hexin-total-amt">${money(sumAllAmt)}</strong></span>
          <span class="pill success">彙總</span>
        </div>
      </div>
      <div class="hexin-table-scroll">
        <table class="hexin-summary-table">
          <thead>
            <tr>
              <th style="width: 8%;">序號</th>
              <th style="width: 26%;">和氣組隊別</th>
              <th style="width: 10%;">人數</th>
              <th style="width: 12%;">(隊) 金額</th>
              <th style="width: 10%;">人數</th>
              <th style="width: 12%;">(組) 金額</th>
              <th style="width: 10%;">總人數</th>
              <th style="width: 12%;">總金額</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr class="hexin-total-row">
              <td></td><td class="c">合計</td>
              <td class="c">${sumTeamPeople}</td><td class="c">${money(sumTeamAmt)}</td>
              <td class="c">${sumGroupPeople}</td><td class="c">${money(sumGroupAmt)}</td>
              <td class="c">${window.CTA.formatHeadcountDisplay(sumAllBd)}</td><td class="c">${money(sumAllAmt)}</td>
            </tr>
          </tbody>
        </table>
      </div><div class="headcount-footnote">註：總人數包含轉出、轉入、歿、停用。</div>`;
  };

  const hidePreview = () => {
    $('hexin-preview-panel')?.classList.remove('hidden');
    $('hexin-export-actions')?.classList.add('hidden');
    const container = $('hexin-sheet-container');
    if (container) container.innerHTML = '<div class="empty">請選擇結帳年度、結帳日 (季) 與作業區條件進行查詢</div>';
    document.title = '收入管理｜合心收入彙總表';
  };

  const executeQuery = () => {
    refreshLatestReportDatasets();
    const yearSel = $('hexin-year-select');
    const quarterSel = $('hexin-quarter-select');
    const areaSel = $('hexin-area-select');
    const regionSel = $('hexin-region-select');

    const year = yearSel.value.trim();
    const quarterKey = quarterSel.value.trim();
    const area = areaSel.value.trim();
    const region = regionSel.value.trim();
    const unit = getUnitValue();

    [yearSel, quarterSel, areaSel, regionSel].forEach(el => el.classList.remove('highlight-error'));

    if (!year || !quarterKey || (!area && !region)) {
      if (!year) yearSel.classList.add('highlight-error');
      if (!quarterKey) quarterSel.classList.add('highlight-error');
      if (!area && !region) {
        areaSel.classList.add('highlight-error');
        regionSel.classList.add('highlight-error');
      }
      (!year ? yearSel : (!quarterKey ? quarterSel : regionSel)).focus();
      openAlertModal(!year || !quarterKey ? '請完整選擇「結帳年度」與「結帳日 (季)」！' : '「管理作業區」與「作業區」請擇一選擇！');
      return;
    }

    const scopeLabel = area ? `${area}作業區` : `${region}區管理作業區`;
    const areaGroups = resolveGroupedAreas({ area, region, sharedMaster, setupWorkData, codeToHeqiMap });
    const targetHeqis = areaGroups.flatMap(g => g.heqis).sort((a, b) =>
      ReportHelper.compareHeqiByRegionAndStroke
        ? ReportHelper.compareHeqiByRegionAndStroke(a.name, b.name, sharedMaster)
        : window.CTA.compareStroke(a.name, b.name)
    );

    if (!targetHeqis.length) {
      hidePreview();
      openAlertModal(`查無「${scopeLabel}」所屬的和氣組隊資料！`);
      return;
    }

    const summaryRows = buildHexinSummaryRows(year, quarterKey, targetHeqis);
    const loading = $('table-loading');
    $('hexin-preview-panel').classList.remove('hidden');
    loading.classList.remove('hidden');

    lastQueryContext = { year, quarterKey, scopeLabel, unit, rows: summaryRows };

    const renderPreviewContent = () => {
      if (!lastQueryContext) return;
      $('hexin-sheet-container').innerHTML = renderHexinReportHtml(lastQueryContext);
      $('hexin-filter-paid-checkbox')?.addEventListener('change', (e) => {
        filterPaidOnly = Boolean(e.target.checked);
        renderPreviewContent();
      });
    };

    setTimeout(() => {
      renderPreviewContent();
      $('hexin-export-actions').classList.remove('hidden');
      document.title = `合心收入彙總表_${window.CTA.getExportTimestamp()}`;
      loading.classList.add('hidden');
    }, 150);
  };

  const init = async () => {
    const [dataRes, sharedRes] = await Promise.all([
      fetchJson('json/data.json'),
      window.CTA.loadUnifiedSharedMaster()
    ]);
    baseIncomeMasterJson = dataRes;
    allDatasetList = window.CTA.getLatestDatasets(dataRes);
    sharedMaster = (sharedRes && typeof sharedRes === 'object') ? sharedRes : {};
    setupWorkData = sharedMaster;
    ({ codeToHeqiMap } = buildHeqiMappings(sharedMaster));

    if (typeof bindSelectAutoWidth === 'function') {
      syncYearWidth = bindSelectAutoWidth('hexin-year-select', { minWidth: 120, extraPadding: 48 });
      syncQuarterWidth = bindSelectAutoWidth('hexin-quarter-select', { minWidth: 195, extraPadding: 84 });
      syncAreaWidth = bindSelectAutoWidth('hexin-area-select', { minWidth: 135, extraPadding: 48 });
      syncRegionWidth = bindSelectAutoWidth('hexin-region-select', { minWidth: 135, extraPadding: 48 });
      syncUnitWidth = bindSelectAutoWidth('hexin-unit-select', { minWidth: 120, extraPadding: 48 });
    }

    populateScopeDropdowns({
      areaSel: $('hexin-area-select'),
      regSel: $('hexin-region-select'),
      sharedMaster,
      syncAreaWidth,
      syncRegionWidth
    });
    syncQuarterOptions(false);
  };

  $('hexin-year-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncQuarterOptions(false);
    hidePreview();
  });
  $('hexin-quarter-select').addEventListener('change', (e) => e.target.classList.remove('highlight-error'));
  $('hexin-area-select').addEventListener('change', (e) => {
    $('hexin-area-select').classList.remove('highlight-error');
    $('hexin-region-select').classList.remove('highlight-error');
    if (e.target.value) { $('hexin-region-select').value = ''; syncRegionWidth(); }
    syncAreaWidth();
  });
  $('hexin-region-select').addEventListener('change', (e) => {
    $('hexin-area-select').classList.remove('highlight-error');
    $('hexin-region-select').classList.remove('highlight-error');
    if (e.target.value) { filterPaidOnly = true; $('hexin-area-select').value = ''; syncAreaWidth(); }
    syncRegionWidth();
  });
  $('hexin-unit-select').addEventListener('change', () => { syncUnitWidth(); hidePreview(); });
  $('btn-hexin-query').addEventListener('click', executeQuery);
  $('btn-hexin-reset').addEventListener('click', () => {
    const curYear = String(new Date().getFullYear());
    $('hexin-year-select').value = [...$('hexin-year-select').options].some(o => o.value === curYear) ? curYear : '2026';
    filterPaidOnly = true;
    $('hexin-area-select').value = '';
    $('hexin-region-select').value = '';
    setUnitValue('全部');
    syncQuarterOptions(false);
    ['hexin-year-select', 'hexin-quarter-select', 'hexin-area-select', 'hexin-region-select'].forEach(id => $(id).classList.remove('highlight-error'));
    syncYearWidth();
    syncAreaWidth();
    syncRegionWidth();
    hidePreview();
  });
  const exportHexinSummaryXlsx = () => {
    if (!lastQueryContext || typeof window.CTA.exportStyledXlsx !== 'function') return;
    const { year, quarterKey, scopeLabel, unit, rows } = lastQueryContext;
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    const fullHeader = `${year}年 ${meta.quarterLabel} ${scopeLabel} 聯誼活動金收入彙總表 (${unit})`;
    const isTeamOnly = unit === '隊';
    const isGroupOnly = unit === '組';

    const emptyBd = () => ({ total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 });
    const addBd = (t, s) => {
      if (!s) return;
      t.total += Number(s.total || 0);
      t.deceased += Number(s.deceased || 0);
      t.transferredOut += Number(s.transferredOut || 0);
      t.transferredIn += Number(s.transferredIn || 0);
      t.inactive += Number(s.inactive || 0);
    };
    const formatPeopleCell = (bd) => {
      const disp = window.CTA.formatHeadcountText(bd);
      return /^\d+$/.test(disp) ? { v: Number(disp), fmt: 'int' } : { v: disp, fmt: 'text' };
    };

    const normalizedRows = rows.map(r => {
      const gPeople = isTeamOnly ? 0 : r.groupPeople;
      const gAmt = isTeamOnly ? 0 : r.groupAmount;
      const tPeople = isGroupOnly ? 0 : r.teamPeople;
      const tAmt = isGroupOnly ? 0 : r.teamAmount;
      const rowBd = emptyBd();
      if (!isTeamOnly) addBd(rowBd, r.groupBd);
      if (!isGroupOnly) addBd(rowBd, r.teamBd);
      return {
        ...r,
        groupPeople: gPeople, groupAmount: gAmt,
        teamPeople: tPeople, teamAmount: tAmt,
        rowBd, totalAmount: gAmt + tAmt
      };
    });

    const displayRows = filterPaidOnly ? normalizedRows.filter(r => r.totalAmount > 0) : normalizedRows;
    const sumGroupPeople = normalizedRows.reduce((s, r) => s + r.groupPeople, 0);
    const sumGroupAmt = normalizedRows.reduce((s, r) => s + r.groupAmount, 0);
    const sumTeamPeople = normalizedRows.reduce((s, r) => s + r.teamPeople, 0);
    const sumTeamAmt = normalizedRows.reduce((s, r) => s + r.teamAmount, 0);
    const sumAllAmt = normalizedRows.reduce((s, r) => s + r.totalAmount, 0);
    const sumAllBd = emptyBd();
    normalizedRows.forEach(r => addBd(sumAllBd, r.rowBd));

    const xlsxRows = displayRows.map((r, idx) => ({
      type: 'data',
      cells: [
        { v: idx + 1, fmt: 'int' },
        { v: r.displayLabel, fmt: 'text' },
        { v: Number(r.teamPeople || 0), fmt: 'int' },
        { v: Number(r.teamAmount || 0), fmt: 'int' },
        { v: Number(r.groupPeople || 0), fmt: 'int' },
        { v: Number(r.groupAmount || 0), fmt: 'int' },
        formatPeopleCell(r.rowBd),
        { v: Number(r.totalAmount || 0), fmt: 'int' }
      ]
    }));

    xlsxRows.push({
      type: 'grand',
      cells: [
        { v: '', fmt: 'text' },
        { v: '合計', fmt: 'text' },
        { v: Number(sumTeamPeople || 0), fmt: 'int' },
        { v: Number(sumTeamAmt || 0), fmt: 'int' },
        { v: Number(sumGroupPeople || 0), fmt: 'int' },
        { v: Number(sumGroupAmt || 0), fmt: 'int' },
        formatPeopleCell(sumAllBd),
        { v: Number(sumAllAmt || 0), fmt: 'cta' }
      ]
    });

    const titleBanner = `合心收入彙總表\n${fullHeader}\n(隊) 金額：${money(sumTeamAmt)} ｜ (組) 金額：${money(sumGroupAmt)} ｜ 總金額：${money(sumAllAmt)}`;
    window.CTA.exportStyledXlsx({
      filename: `合心收入彙總表_${window.CTA.getExportTimestamp()}.xlsx`,
      sheetName: '合心收入彙總表',
      titleText: titleBanner,
      headers: ['序號', '和氣組隊別', '人數', '(隊) 金額', '人數', '(組) 金額', '總人數', '總金額'],
      rows: xlsxRows,
      colWidths: [10, 26, 12, 16, 12, 16, 26, 18],
      footerNote: '註：總人數包含轉出、轉入、歿、停用。'
    });
  };

  $('btn-hexin-excel')?.addEventListener('click', exportHexinSummaryXlsx);
  $('btn-hexin-print').addEventListener('click', () => {
    document.title = `合心收入彙總表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });

  init();
})();
