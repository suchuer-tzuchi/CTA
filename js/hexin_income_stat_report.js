(() => {
  'use strict';

  const { $, money, escapeHtml, fetchJson, alert: openAlertModal, bindSelectAutoWidth, mergeIncomeDatasets, buildHeqiMappings, ReportHelper } = window.CTA;
  const { QUARTER_META, getPaymentsInQuarter, formatRatio, populateScopeDropdowns, syncQuarterDropdownOptions, resolveGroupedAreas } = ReportHelper;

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
  let syncPayerWidth = () => {};

  const getUnitValue = () => ($('hexin-stat-unit-select')?.value === '組' ? '組' : '隊');
  const setUnitValue = (val) => {
    const el = $('hexin-stat-unit-select');
    if (el && (val === '隊' || val === '組')) {
      el.value = val;
      syncUnitWidth();
    }
  };
  const getPayerValue = () => ($('hexin-stat-payer-select')?.value || '個人').trim();
  const setPayerValue = (val) => {
    const el = $('hexin-stat-payer-select');
    if (el && (val === '個人' || val === '夫妻')) {
      el.value = val;
      syncPayerWidth();
    }
  };
  const isListedOnlyChecked = () => Boolean($('hexin-stat-listed-checkbox')?.checked);

  const syncQuarterOptions = (preserveSelection = true) => syncQuarterDropdownOptions({
    yearSel: $('hexin-stat-year-select'),
    quarterSel: $('hexin-stat-quarter-select'),
    allDatasetList,
    preserveSelection,
    syncQuarterWidth
  });


  const buildHexinStatSections = (year, quarterKey, areaGroups, listedOnly = false, payerType = '個人') => {
    const yStr = String(year || '2026').trim();

    return areaGroups.map(grp => ({
      areaName: grp.areaName,
      items: grp.heqis.map(hq => {
        const matchedDatasets = allDatasetList.filter(ds =>
          String(ds.year || '2026') === yStr && String(ds.heqi || '').trim() === hq.name
        );

        let teamTotalPeople = 0, teamPaidPeople = 0, teamAmount = 0;
        let groupTotalPeople = 0, groupPaidPeople = 0, groupAmount = 0;
        const teamBd = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };
        const groupBd = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };

        const teamCoupleKeys = new Set();
        const groupCoupleKeys = new Set();

        matchedDatasets.forEach(ds => {
          const dsUnit = String(ds.unit || '組').trim() === '隊' ? '隊' : '組';
          const rawRows = Array.isArray(ds.rows) ? ds.rows : [];
          let rows = rawRows.filter(r => {
            const isC = window.CTA.isEffectiveCoupleMember(r);
            return payerType === '夫妻' ? isC : !isC;
          });
          if (payerType === '夫妻') {
            rows = window.CTA.dedupeCoupleRows(rows, dsUnit === '隊' ? teamCoupleKeys : groupCoupleKeys);
          }
          const bd = window.CTA.calcHeadcountBreakdown(rows, year);
          if (dsUnit === '隊') {
            teamTotalPeople += bd.total;
            teamBd.total += bd.total; teamBd.deceased += bd.deceased; teamBd.transferredOut += bd.transferredOut; teamBd.transferredIn += bd.transferredIn; teamBd.inactive += bd.inactive;
          } else {
            groupTotalPeople += bd.total;
            groupBd.total += bd.total; groupBd.deceased += bd.deceased; groupBd.transferredOut += bd.transferredOut; groupBd.transferredIn += bd.transferredIn; groupBd.inactive += bd.inactive;
          }

          rows.forEach(r => {
            const pays = getPaymentsInQuarter(r, quarterKey, listedOnly);
            const amt = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
            if (pays.length > 0 && amt > 0) {
              if (dsUnit === '隊') { teamPaidPeople += 1; teamAmount += amt; }
              else { groupPaidPeople += 1; groupAmount += amt; }
            }
          });
        });

        return {
          code: hq.code,
          heqiName: hq.name,
          displayLabel: hq.code && hq.code !== hq.name ? `${hq.code} ${hq.name}` : hq.name,
          teamTotalPeople, teamBd, teamPaidPeople, teamAmount,
          groupTotalPeople, groupBd, groupPaidPeople, groupAmount
        };
      })
    }));
  };

  const renderHexinStatHtml = ({ year, quarterKey, scopeLabel, grandLabel, isRegionMode, unit, listedOnly = false, payerType = '個人', sections }) => {
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    const listedSuffix = listedOnly ? '｜列帳完成' : '';
    const payerSuffix = payerType ? `｜${payerType}` : '';
  const totalLabel = payerType === '夫妻' ? '總對數' : '總人數';
    const fullHeader = `${year}年 ${meta.quarterLabel} ${scopeLabel} 合心收入統計總表 (${unit}${listedSuffix}${payerSuffix})`;
    const isGroupOnly = unit === '組';

    const getMetrics = (item) => (
      isGroupOnly
        ? { total: item.groupTotalPeople, bd: item.groupBd || { total: item.groupTotalPeople, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 }, paid: item.groupPaidPeople, amt: item.groupAmount }
        : { total: item.teamTotalPeople, bd: item.teamBd || { total: item.teamTotalPeople, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 }, paid: item.teamPaidPeople, amt: item.teamAmount }
    );

    const addBd = (target, src) => {
      target.total += Number(src.total || 0);
      target.deceased += Number(src.deceased || 0);
      target.transferredOut += Number(src.transferredOut || 0);
      target.transferredIn += Number(src.transferredIn || 0);
      target.inactive += Number(src.inactive || 0);
    };

    let grandTotalPeople = 0, grandPaidPeople = 0, grandAmount = 0;
    const grandBd = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };
    const bodyBlocksHtml = [];

    sections.forEach(sec => {
      let subTotalPeople = 0, subPaidPeople = 0, subAmount = 0;
      const subBd = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };
      const visibleItems = [];

      sec.items.forEach(item => {
        const m = getMetrics(item);
        if (!filterPaidOnly || m.amt > 0) {
          visibleItems.push({ item, m });
          subTotalPeople += m.total; subPaidPeople += m.paid; subAmount += m.amt; addBd(subBd, m.bd);
          grandTotalPeople += m.total; grandPaidPeople += m.paid; grandAmount += m.amt; addBd(grandBd, m.bd);
        }
      });

      if (filterPaidOnly && visibleItems.length === 0) return;

      const rowsHtml = visibleItems.length > 0
        ? visibleItems.map(({ item, m }) => `
            <tr>
              <td class="c">${escapeHtml(item.displayLabel)}</td>
              <td class="c">${window.CTA.formatHeadcountDisplay(m.bd)}</td>
              <td class="c">${money(m.paid)}</td>
              <td class="c">${formatRatio(m.paid, m.total)}</td>
              <td class="c">${money(m.amt)}</td>
            </tr>`).join('')
        : `<tr><td colspan="5" class="c u-s-a9614a4f">查無資料</td></tr>`;

      const subtotalRowHtml = `
        <tr class="hexin-stat-subtotal-row">
          <td class="c">${escapeHtml(sec.areaName)} 小計</td>
          <td class="c">${window.CTA.formatHeadcountDisplay(subBd)}</td>
          <td class="c">${money(subPaidPeople)}</td>
          <td class="c">${formatRatio(subPaidPeople, subTotalPeople)}</td>
          <td class="c">${money(subAmount)}</td>
        </tr>`;

      bodyBlocksHtml.push(rowsHtml + subtotalRowHtml);
    });

    const contentRowsHtml = bodyBlocksHtml.length > 0
      ? bodyBlocksHtml.join('')
      : `<tr><td colspan="5" class="c u-s-80549292">查無繳款金額資料</td></tr>`;

    const grandRowHtml = isRegionMode
      ? `<tr class="hexin-stat-grand-row">
          <td class="c">${escapeHtml(grandLabel)}</td>
          <td class="c">${window.CTA.formatHeadcountDisplay(grandBd)}</td>
          <td class="c">${money(grandPaidPeople)}</td>
          <td class="c">${formatRatio(grandPaidPeople, grandTotalPeople)}</td>
          <td class="c stat-amt">${money(grandAmount)}</td>
        </tr>`
      : '';

    return `
      <div class="hexin-stat-header-banner">
        <div class="hexin-stat-header-left">
          <span class="hexin-stat-main-title">合心收入統計總表</span>
          <span class="hexin-stat-title-sep">│</span>
          <h1 class="hexin-stat-title">${escapeHtml(fullHeader)}</h1>
        </div>
        <div class="hexin-stat-header-right">
          <label class="hexin-stat-filter-paid-label no-print"><input type="checkbox" id="hexin-stat-filter-paid-checkbox" ${filterPaidOnly ? 'checked' : ''}>顯示繳款金額</label>
          <span class="hexin-stat-title-sep no-print">│</span>
          <span>總繳款 / ${totalLabel}：<strong>${money(grandPaidPeople)} / ${window.CTA.formatHeadcountDisplay(grandBd)}</strong></span>
          <span class="hexin-stat-title-sep">│</span>
          <span>CTA收入：<strong class="hexin-stat-total-amt">${money(grandAmount)}</strong></span>
          <span class="pill success">統計</span>
        </div>
      </div>
      <div class="hexin-stat-table-scroll">
        <table class="hexin-stat-table">
          <thead>
            <tr>
              <th class="u-s-116a4e3a">組別名稱</th>
              <th class="u-s-7868a798">${totalLabel}</th>
              <th class="u-s-f7c4e501">總繳款</th>
              <th class="u-s-f7c4e501">繳款比率</th>
              <th class="u-s-f7c4e501">CTA收入</th>
            </tr>
          </thead>
          <tbody>
            ${contentRowsHtml}
            ${grandRowHtml}
          </tbody>
        </table>
      </div><div class="headcount-footnote">註：${totalLabel}包含轉出、轉入、歿、停用。${payerType === '夫妻' ? '（已依實際同修配對去重計算，同一對夫妻僅計 1 對）' : ''}</div>`;
  };

  const hidePreview = () => {
    $('hexin-stat-preview-panel')?.classList.remove('hidden');
    $('hexin-stat-export-actions')?.classList.add('hidden');
    const container = $('hexin-stat-sheet-container');
    if (container) container.innerHTML = '<div class="empty">請選擇結帳年度、結帳日 (季) 與作業區條件進行查詢</div>';
    document.title = '收入管理｜合心收入統計總表';
  };

  const executeQuery = () => {
    refreshLatestReportDatasets();
    const yearSel = $('hexin-stat-year-select');
    const quarterSel = $('hexin-stat-quarter-select');
    const areaSel = $('hexin-stat-area-select');
    const regionSel = $('hexin-stat-region-select');

    const year = yearSel.value.trim();
    const quarterKey = quarterSel.value.trim();
    const area = areaSel.value.trim();
    const region = regionSel.value.trim();
    const unit = getUnitValue();
    const listedOnly = isListedOnlyChecked();
    const payerType = getPayerValue();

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

    const isRegionMode = Boolean(region && !area);
    const scopeLabel = area ? `${area}作業區` : `${region}區管理作業區`;
    const grandLabel = isRegionMode ? `${region}區總計` : `${area}總計`;
    const areaGroups = resolveGroupedAreas({ area, region, sharedMaster, setupWorkData, codeToHeqiMap });

    if (!areaGroups.length) {
      hidePreview();
      openAlertModal(`查無「${scopeLabel}」所屬的和氣組隊資料！`);
      return;
    }

    const sections = buildHexinStatSections(year, quarterKey, areaGroups, listedOnly, payerType);
    const loading = $('table-loading');
    $('hexin-stat-preview-panel').classList.remove('hidden');
    loading.classList.remove('hidden');

    lastQueryContext = { year, quarterKey, scopeLabel, grandLabel, isRegionMode, unit, listedOnly, payerType, sections };

    const renderPreviewContent = () => {
      if (!lastQueryContext) return;
      $('hexin-stat-sheet-container').innerHTML = renderHexinStatHtml(lastQueryContext);
      $('hexin-stat-filter-paid-checkbox')?.addEventListener('change', (e) => {
        filterPaidOnly = Boolean(e.target.checked);
        renderPreviewContent();
      });
    };

    setTimeout(() => {
      renderPreviewContent();
      $('hexin-stat-export-actions').classList.remove('hidden');
      document.title = `合心收入統計總表_${window.CTA.getExportTimestamp()}`;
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
      syncYearWidth = bindSelectAutoWidth('hexin-stat-year-select', { minWidth: 120, extraPadding: 48 });
      syncQuarterWidth = bindSelectAutoWidth('hexin-stat-quarter-select', { minWidth: 195, extraPadding: 84 });
      syncAreaWidth = bindSelectAutoWidth('hexin-stat-area-select', { minWidth: 135, extraPadding: 48 });
      syncRegionWidth = bindSelectAutoWidth('hexin-stat-region-select', { minWidth: 135, extraPadding: 48 });
      syncUnitWidth = bindSelectAutoWidth('hexin-stat-unit-select', { minWidth: 120, extraPadding: 48 });
      syncPayerWidth = bindSelectAutoWidth('hexin-stat-payer-select', { minWidth: 120, extraPadding: 48 });
    }

    populateScopeDropdowns({
      areaSel: $('hexin-stat-area-select'),
      regSel: $('hexin-stat-region-select'),
      sharedMaster,
      syncAreaWidth,
      syncRegionWidth
    });
    syncQuarterOptions(false);
  };

  $('hexin-stat-year-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncQuarterOptions(false);
    hidePreview();
  });
  $('hexin-stat-quarter-select').addEventListener('change', (e) => e.target.classList.remove('highlight-error'));
  $('hexin-stat-area-select').addEventListener('change', (e) => {
    $('hexin-stat-area-select').classList.remove('highlight-error');
    $('hexin-stat-region-select').classList.remove('highlight-error');
    if (e.target.value) { $('hexin-stat-region-select').value = ''; syncRegionWidth(); }
    syncAreaWidth();
  });
  $('hexin-stat-region-select').addEventListener('change', (e) => {
    $('hexin-stat-area-select').classList.remove('highlight-error');
    $('hexin-stat-region-select').classList.remove('highlight-error');
    if (e.target.value) { $('hexin-stat-area-select').value = ''; syncAreaWidth(); }
    syncRegionWidth();
  });
  $('hexin-stat-unit-select').addEventListener('change', () => { syncUnitWidth(); hidePreview(); });
  $('hexin-stat-payer-select')?.addEventListener('change', () => { syncPayerWidth(); hidePreview(); });
  $('hexin-stat-listed-checkbox').addEventListener('change', hidePreview);
  $('btn-hexin-stat-query').addEventListener('click', executeQuery);
  $('btn-hexin-stat-reset').addEventListener('click', () => {
    const curYear = String(new Date().getFullYear());
    $('hexin-stat-year-select').value = [...$('hexin-stat-year-select').options].some(o => o.value === curYear) ? curYear : '2026';
    filterPaidOnly = true;
    $('hexin-stat-area-select').value = '';
    $('hexin-stat-region-select').value = '';
    setUnitValue('隊');
    setPayerValue('個人');
    if ($('hexin-stat-listed-checkbox')) $('hexin-stat-listed-checkbox').checked = false;
    syncQuarterOptions(false);
    ['hexin-stat-year-select', 'hexin-stat-quarter-select', 'hexin-stat-area-select', 'hexin-stat-region-select'].forEach(id => $(id).classList.remove('highlight-error'));
    syncYearWidth();
    syncAreaWidth();
    syncRegionWidth();
    hidePreview();
  });
  const exportHexinStatXlsx = () => {
    if (!lastQueryContext || typeof window.CTA.exportStyledXlsx !== 'function') return;
    const { year, quarterKey, scopeLabel, grandLabel, isRegionMode, unit, listedOnly, payerType = '個人', sections } = lastQueryContext;
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    const listedSuffix = listedOnly ? '｜列帳完成' : '';
    const payerSuffix = payerType ? `｜${payerType}` : '';
  const totalLabel = payerType === '夫妻' ? '總對數' : '總人數';
    const fullHeader = `${year}年 ${meta.quarterLabel} ${scopeLabel} 合心收入統計總表 (${unit}${listedSuffix}${payerSuffix})`;
    const isGroupOnly = unit === '組';

    const getMetrics = (item) => (
      isGroupOnly
        ? { total: item.groupTotalPeople, bd: item.groupBd || { total: item.groupTotalPeople, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 }, paid: item.groupPaidPeople, amt: item.groupAmount }
        : { total: item.teamTotalPeople, bd: item.teamBd || { total: item.teamTotalPeople, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 }, paid: item.teamPaidPeople, amt: item.teamAmount }
    );

    const addBd = (target, src) => {
      target.total += Number(src.total || 0);
      target.deceased += Number(src.deceased || 0);
      target.transferredOut += Number(src.transferredOut || 0);
      target.transferredIn += Number(src.transferredIn || 0);
      target.inactive += Number(src.inactive || 0);
    };

    const formatPeopleCell = (bd) => {
      const disp = window.CTA.formatHeadcountText(bd);
      return /^\d+$/.test(disp) ? { v: Number(disp), fmt: 'int' } : { v: disp, fmt: 'text' };
    };

    const xlsxRows = [];
    let grandTotalPeople = 0, grandPaidPeople = 0, grandAmount = 0;
    const grandBd = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };

    sections.forEach(sec => {
      let subTotalPeople = 0, subPaidPeople = 0, subAmount = 0;
      const subBd = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };
      const visibleItems = [];

      sec.items.forEach(item => {
        const m = getMetrics(item);
        if (!filterPaidOnly || m.amt > 0) {
          visibleItems.push({ item, m });
          subTotalPeople += m.total; subPaidPeople += m.paid; subAmount += m.amt; addBd(subBd, m.bd);
          grandTotalPeople += m.total; grandPaidPeople += m.paid; grandAmount += m.amt; addBd(grandBd, m.bd);
        }
      });

      if (filterPaidOnly && visibleItems.length === 0) return;

      visibleItems.forEach(({ item, m }) => {
        xlsxRows.push({
          type: 'data',
          cells: [
            { v: item.displayLabel, fmt: 'text' },
            formatPeopleCell(m.bd),
            { v: Number(m.paid || 0), fmt: 'int' },
            { v: m.total > 0 ? (m.paid / m.total) : 0, fmt: 'pct' },
            { v: Number(m.amt || 0), fmt: 'int' }
          ]
        });
      });

      xlsxRows.push({
        type: 'subtotal',
        cells: [
          { v: `${sec.areaName} 小計`, fmt: 'text' },
          formatPeopleCell(subBd),
          { v: Number(subPaidPeople || 0), fmt: 'int' },
          { v: subTotalPeople > 0 ? (subPaidPeople / subTotalPeople) : 0, fmt: 'pct' },
          { v: Number(subAmount || 0), fmt: 'int' }
        ]
      });
    });

    if (isRegionMode && xlsxRows.length > 0) {
      xlsxRows.push({
        type: 'grand',
        cells: [
          { v: grandLabel, fmt: 'text' },
          formatPeopleCell(grandBd),
          { v: Number(grandPaidPeople || 0), fmt: 'int' },
          { v: grandTotalPeople > 0 ? (grandPaidPeople / grandTotalPeople) : 0, fmt: 'pct' },
          { v: Number(grandAmount || 0), fmt: 'cta' }
        ]
      });
    }

    const titleBanner = `合心收入統計總表\n${fullHeader}\n總繳款 / ${totalLabel}：${money(grandPaidPeople)} / ${window.CTA.formatHeadcountText(grandBd)}\nCTA收入：${money(grandAmount)}`;
    window.CTA.exportStyledXlsx({
      filename: `合心收入統計總表_${window.CTA.getExportTimestamp()}.xlsx`,
      sheetName: '合心收入統計總表',
      titleText: titleBanner,
      headers: ['組別名稱', totalLabel, '總繳款', '繳款比率', 'CTA收入'],
      rows: xlsxRows,
      colWidths: [28, 30, 16, 16, 18],
      footerNote: `註：${totalLabel}包含轉出、轉入、歿、停用。${payerType === '夫妻' ? '（已依實際同修配對去重計算，同一對夫妻僅計 1 對）' : ''}`
    });
  };

  $('btn-hexin-stat-excel')?.addEventListener('click', exportHexinStatXlsx);
  $('btn-hexin-stat-print').addEventListener('click', () => {
    document.title = `合心收入統計總表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });

  init();
})();
