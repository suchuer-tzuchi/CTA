(() => {
  'use strict';

  const { $, money, escapeHtml, fetchJson, alert: openAlertModal, bindSelectAutoWidth, ReportHelper } = window.CTA;
  const { formatSettleDateTitle, getPaymentsInQuarter, formatRatio, syncHeqiReportFilterOptions } = ReportHelper;

  let baseIncomeMasterJson = null;
  let allDatasetList = [];
  const refreshLatestReportDatasets = () => {
    if (baseIncomeMasterJson) {
      allDatasetList = window.CTA.getLatestDatasets(baseIncomeMasterJson);
    }
  };
  let syncHeqiWidth = () => {};
  let syncQuarterWidth = () => {};
  let syncYearWidth = () => {};
  let syncUnitWidth = () => {};
  let syncPayerWidth = () => {};

  let lastHeqiStatContext = null;
  const getUnitValue = () => ($('heqi-stat-unit-select')?.value || '全部').trim();
  const setUnitValue = (val) => {
    const el = $('heqi-stat-unit-select');
    if (el && (val === '全部' || val === '隊' || val === '組')) {
      el.value = val;
      syncUnitWidth();
    }
  };
  const getPayerValue = () => ($('heqi-stat-payer-select')?.value || '個人').trim();
  const setPayerValue = (val) => {
    const el = $('heqi-stat-payer-select');
    if (el && (val === '個人' || val === '夫妻')) {
      el.value = val;
      syncPayerWidth();
    }
  };

  const syncFilterOptions = (preserveSelection = true) => syncHeqiReportFilterOptions({
    yearSel: $('heqi-stat-year-select'),
    quarterSel: $('heqi-stat-quarter-select'),
    heqiSel: $('heqi-stat-heqi-select'),
    allDatasetList,
    preserveSelection,
    syncQuarterWidth,
    syncHeqiWidth
  });


  const buildHeqiStatSummary = (year, quarterKey, heqi, unit, payerType = '個人') => {
    const yStr = String(year || '2026').trim();
    const isAllUnit = unit === '全部';
    const targetUnit = unit === '組' ? '組' : '隊';

    const matched = allDatasetList.filter(ds => {
      if (String(ds.year || '2026') !== yStr || String(ds.heqi || '').trim() !== heqi) return false;
      const dsUnit = String(ds.unit || '組').trim();
      return isAllUnit ? (dsUnit === '隊' || dsUnit === '組') : (dsUnit === targetUnit);
    });

    let totalPeople = 0, paidPeople = 0, ctaIncome = 0;
    let teamTotalPeople = 0, teamPaidPeople = 0, teamAmount = 0;
    let groupTotalPeople = 0, groupPaidPeople = 0, groupAmount = 0;
    const totalBreakdown = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };
    const teamBreakdown = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };
    const groupBreakdown = { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 };

    const totalCoupleKeys = new Set();
    const teamCoupleKeys = new Set();
    const groupCoupleKeys = new Set();

    matched.forEach(ds => {
      const dsUnit = String(ds.unit || '組').trim() === '隊' ? '隊' : '組';
      const rawRows = Array.isArray(ds.rows) ? ds.rows : [];
      let rows = rawRows.filter(r => {
        const isC = window.CTA.isEffectiveCoupleMember(r);
        return payerType === '夫妻' ? isC : !isC;
      });
      if (payerType === '夫妻') {
        const unitSet = dsUnit === '隊' ? teamCoupleKeys : groupCoupleKeys;
        const totalRows = window.CTA.dedupeCoupleRows(rows, totalCoupleKeys);
        rows = window.CTA.dedupeCoupleRows(rows, unitSet);
        const totalBd = window.CTA.calcHeadcountBreakdown(totalRows, year);
        totalPeople += totalBd.total;
        totalBreakdown.total += totalBd.total; totalBreakdown.deceased += totalBd.deceased; totalBreakdown.transferredOut += totalBd.transferredOut; totalBreakdown.transferredIn += totalBd.transferredIn; totalBreakdown.inactive += totalBd.inactive;
      }
      const bd = window.CTA.calcHeadcountBreakdown(rows, year);
      if (payerType !== '夫妻') {
        totalPeople += bd.total;
        totalBreakdown.total += bd.total; totalBreakdown.deceased += bd.deceased; totalBreakdown.transferredOut += bd.transferredOut; totalBreakdown.transferredIn += bd.transferredIn; totalBreakdown.inactive += bd.inactive;
      }
      if (dsUnit === '隊') {
        teamTotalPeople += bd.total;
        teamBreakdown.total += bd.total; teamBreakdown.deceased += bd.deceased; teamBreakdown.transferredOut += bd.transferredOut; teamBreakdown.transferredIn += bd.transferredIn; teamBreakdown.inactive += bd.inactive;
      } else {
        groupTotalPeople += bd.total;
        groupBreakdown.total += bd.total; groupBreakdown.deceased += bd.deceased; groupBreakdown.transferredOut += bd.transferredOut; groupBreakdown.transferredIn += bd.transferredIn; groupBreakdown.inactive += bd.inactive;
      }

      rows.forEach(r => {
        const pays = getPaymentsInQuarter(r, quarterKey);
        const amt = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
        if (pays.length > 0 && amt > 0) {
          paidPeople += 1;
          ctaIncome += amt;
          if (dsUnit === '隊') { teamPaidPeople += 1; teamAmount += amt; }
          else { groupPaidPeople += 1; groupAmount += amt; }
        }
      });
    });

    return {
      matchedCount: matched.length,
      totalPeople, totalPeopleDisplay: window.CTA.formatHeadcountDisplay(totalBreakdown), totalPeopleText: window.CTA.formatHeadcountText(totalBreakdown), paidPeople, ratioText: formatRatio(paidPeople, totalPeople), ctaIncome,
      teamTotalPeople, teamTotalPeopleDisplay: window.CTA.formatHeadcountDisplay(teamBreakdown), teamTotalPeopleText: window.CTA.formatHeadcountText(teamBreakdown), teamPaidPeople, teamRatioText: formatRatio(teamPaidPeople, teamTotalPeople), teamAmount,
      groupTotalPeople, groupTotalPeopleDisplay: window.CTA.formatHeadcountDisplay(groupBreakdown), groupTotalPeopleText: window.CTA.formatHeadcountText(groupBreakdown), groupPaidPeople, groupRatioText: formatRatio(groupPaidPeople, groupTotalPeople), groupAmount
    };
  };

  const renderStatReportHtml = ({ year, quarterKey, heqi, unit, payerType = '個人', stats }) => {
    const settleTitle = formatSettleDateTitle(year, quarterKey);
    const payerSuffix = payerType ? `｜${payerType}` : '';
  const totalLabel = payerType === '夫妻' ? '總對數' : '總人數';
    const fullHeader = `${settleTitle} ${heqi} 和氣區 和氣收入統計總表 (${unit}${payerSuffix})`;
    const isAllUnit = unit === '全部';

    const rightStatsHtml = isAllUnit
      ? `<span>(隊) 金額：<strong>${money(stats.teamAmount)}</strong></span><span class="heqi-stat-title-sep">│</span>
         <span>(組) 金額：<strong>${money(stats.groupAmount)}</strong></span><span class="heqi-stat-title-sep">│</span>
         <span>CTA收入：<strong class="heqi-stat-total-amt">${money(stats.ctaIncome)}</strong></span>`
      : `<span>總繳款 / ${totalLabel}：<strong>${stats.paidPeople} / ${stats.totalPeopleDisplay}</strong></span><span class="heqi-stat-title-sep">│</span>
         <span>CTA收入：<strong class="heqi-stat-total-amt">${money(stats.ctaIncome)}</strong></span>`;

    const tableHtml = isAllUnit
      ? `<table class="heqi-stat-table">
          <thead>
            <tr>
              <th class="u-s-d482b149">組 / 隊</th>
              <th class="u-s-832e23ed">${totalLabel}</th>
              <th class="u-s-434118da">總繳款</th>
              <th class="u-s-434118da">繳款比率</th>
              <th class="u-s-434118da">CTA收入</th>
            </tr>
          </thead>
          <tbody>
            <tr><td class="c stat-val">隊</td><td class="c stat-val">${stats.teamTotalPeopleDisplay}</td><td class="c stat-val">${stats.teamPaidPeople}</td><td class="c stat-val">${escapeHtml(stats.teamRatioText)}</td><td class="c stat-amt">${money(stats.teamAmount)}</td></tr>
            <tr><td class="c stat-val">組</td><td class="c stat-val">${stats.groupTotalPeopleDisplay}</td><td class="c stat-val">${stats.groupPaidPeople}</td><td class="c stat-val">${escapeHtml(stats.groupRatioText)}</td><td class="c stat-amt">${money(stats.groupAmount)}</td></tr>
            <tr class="heqi-stat-total-row"><td class="c">合計</td><td class="c">${stats.totalPeopleDisplay}</td><td class="c">${stats.paidPeople}</td><td class="c">${escapeHtml(stats.ratioText)}</td><td class="c stat-amt">${money(stats.ctaIncome)}</td></tr>
          </tbody>
        </table>`
      : `<table class="heqi-stat-table">
          <thead>
            <tr>
              <th class="u-s-c3541f41">${totalLabel}</th>
              <th class="u-s-5618f44d">總繳款</th>
              <th class="u-s-5618f44d">繳款比率</th>
              <th class="u-s-5618f44d">CTA收入</th>
            </tr>
          </thead>
          <tbody>
            <tr><td class="c stat-val">${stats.totalPeopleDisplay}</td><td class="c stat-val">${stats.paidPeople}</td><td class="c stat-val">${escapeHtml(stats.ratioText)}</td><td class="c stat-amt">${money(stats.ctaIncome)}</td></tr>
          </tbody>
        </table>`;

    return `
      <div class="heqi-stat-header-banner">
        <div class="heqi-stat-header-left">
          <span class="heqi-stat-main-title">和氣收入統計總表</span>
          <span class="heqi-stat-title-sep">│</span>
          <h1 class="heqi-stat-title">${escapeHtml(fullHeader)}</h1>
        </div>
        <div class="heqi-stat-header-right">
          ${rightStatsHtml}
          <span class="pill success">統計</span>
        </div>
      </div>
      <div class="heqi-stat-table-scroll">${tableHtml}</div><div class="headcount-footnote">註：${totalLabel}包含轉出、轉入、歿、停用。${payerType === '夫妻' ? '（已依實際同修配對去重計算，同一對夫妻僅計 1 對）' : ''}</div>`;
  };

  const hidePreview = () => {
    $('heqi-stat-preview-panel')?.classList.remove('hidden');
    $('heqi-stat-export-actions')?.classList.add('hidden');
    const container = $('heqi-stat-sheet-container');
    if (container) container.innerHTML = '<div class="empty">請選擇結帳年度、結帳日 (季) 與和氣組別進行查詢</div>';
    document.title = '收入管理｜和氣收入統計總表';
  };

  const executeQuery = () => {
    refreshLatestReportDatasets();
    const yearSel = $('heqi-stat-year-select');
    const quarterSel = $('heqi-stat-quarter-select');
    const heqiSel = $('heqi-stat-heqi-select');

    const year = yearSel.value.trim();
    const quarterKey = quarterSel.value.trim();
    const heqi = heqiSel.value.trim();
    const unit = getUnitValue();
    const payerType = getPayerValue();

    [yearSel, quarterSel, heqiSel].forEach(el => el.classList.remove('highlight-error'));

    const firstInvalid = !year ? yearSel : (!quarterKey ? quarterSel : (!heqi ? heqiSel : null));
    if (firstInvalid) {
      firstInvalid.classList.add('highlight-error');
      firstInvalid.focus();
      openAlertModal('請完整選擇「結帳年度」、「結帳日 (季)」與「和氣組別」！');
      return;
    }

    const stats = buildHeqiStatSummary(year, quarterKey, heqi, unit, payerType);
    if (!stats.matchedCount) {
      hidePreview();
      openAlertModal(`查無「${year} 年度｜${heqi}（${unit}）」的組隊資料！`);
      return;
    }

    const loading = $('table-loading');
    $('heqi-stat-preview-panel').classList.remove('hidden');
    loading.classList.remove('hidden');

    setTimeout(() => {
      lastHeqiStatContext = { year, quarterKey, heqi, unit, payerType, stats };
      $('heqi-stat-sheet-container').innerHTML = renderStatReportHtml(lastHeqiStatContext);
      $('heqi-stat-export-actions').classList.remove('hidden');
      document.title = `和氣收入統計總表_${window.CTA.getExportTimestamp()}`;
      loading.classList.add('hidden');
    }, 150);
  };

  const init = async () => {
    const dataRes = await fetchJson('json/data.json');
    baseIncomeMasterJson = dataRes;
    allDatasetList = window.CTA.getLatestDatasets(dataRes);

    if (typeof bindSelectAutoWidth === 'function') {
      syncYearWidth = bindSelectAutoWidth('heqi-stat-year-select', { minWidth: 120, extraPadding: 48 });
      syncQuarterWidth = bindSelectAutoWidth('heqi-stat-quarter-select', { minWidth: 195, extraPadding: 84 });
      syncHeqiWidth = bindSelectAutoWidth('heqi-stat-heqi-select', { minWidth: 185, extraPadding: 52 });
      syncUnitWidth = bindSelectAutoWidth('heqi-stat-unit-select', { minWidth: 120, extraPadding: 48 });
      syncPayerWidth = bindSelectAutoWidth('heqi-stat-payer-select', { minWidth: 120, extraPadding: 48 });
    }

    syncFilterOptions(false);

    const params = new URLSearchParams(window.location.search);
    const pYear = params.get('year'), pQuarter = params.get('quarter'), pHeqi = params.get('heqi'), pUnit = params.get('unit');

    if (pYear && [...$('heqi-stat-year-select').options].some(o => o.value === pYear)) {
      $('heqi-stat-year-select').value = pYear;
      syncYearWidth();
    }
    if (pUnit === '全部' || pUnit === '隊' || pUnit === '組') setUnitValue(pUnit);
    syncFilterOptions(false);

    if (pQuarter && [...$('heqi-stat-quarter-select').options].some(o => o.value === pQuarter)) {
      $('heqi-stat-quarter-select').value = pQuarter;
      syncFilterOptions(true);
    }
    if (pHeqi && [...$('heqi-stat-heqi-select').options].some(o => o.value === pHeqi)) {
      $('heqi-stat-heqi-select').value = pHeqi;
      syncHeqiWidth();
    }
    if ($('heqi-stat-quarter-select').value && $('heqi-stat-heqi-select').value) executeQuery();
  };

  $('heqi-stat-year-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncFilterOptions(false);
    hidePreview();
  });
  $('heqi-stat-quarter-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncFilterOptions(true);
  });
  $('heqi-stat-heqi-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncHeqiWidth();
  });
  $('heqi-stat-unit-select').addEventListener('change', () => {
    syncFilterOptions(true);
    hidePreview();
  });
  $('heqi-stat-payer-select')?.addEventListener('change', () => {
    syncPayerWidth();
    hidePreview();
  });
  $('btn-heqi-stat-query').addEventListener('click', executeQuery);
  $('btn-heqi-stat-reset').addEventListener('click', () => {
    const curYear = String(new Date().getFullYear());
    $('heqi-stat-year-select').value = [...$('heqi-stat-year-select').options].some(o => o.value === curYear) ? curYear : '2026';
    setUnitValue('全部');
    setPayerValue('個人');
    syncFilterOptions(false);
    ['heqi-stat-year-select', 'heqi-stat-quarter-select', 'heqi-stat-heqi-select'].forEach(id => $(id).classList.remove('highlight-error'));
    syncYearWidth();
    hidePreview();
  });
  const exportHeqiStatXlsx = () => {
    if (!lastHeqiStatContext || typeof window.CTA.exportStyledXlsx !== 'function') return;
    const { year, quarterKey, heqi, unit, payerType = '個人', stats } = lastHeqiStatContext;
    const settleTitle = formatSettleDateTitle(year, quarterKey);
    const payerSuffix = payerType ? `｜${payerType}` : '';
  const totalLabel = payerType === '夫妻' ? '總對數' : '總人數';
    const fullHeader = `${settleTitle} ${heqi} 和氣區 和氣收入統計總表 (${unit}${payerSuffix})`;
    const isAllUnit = unit === '全部';

    const formatPeopleCell = (disp) => (/^\d+$/.test(String(disp)) ? { v: Number(disp), fmt: 'int' } : { v: String(disp), fmt: 'text' });

    if (isAllUnit) {
      const xlsxRows = [
        {
          type: 'data',
          cells: [
            { v: '隊', fmt: 'text' },
            formatPeopleCell(stats.teamTotalPeopleText),
            { v: Number(stats.teamPaidPeople || 0), fmt: 'int' },
            { v: stats.teamTotalPeople > 0 ? (stats.teamPaidPeople / stats.teamTotalPeople) : 0, fmt: 'pct' },
            { v: Number(stats.teamAmount || 0), fmt: 'int' }
          ]
        },
        {
          type: 'data',
          cells: [
            { v: '組', fmt: 'text' },
            formatPeopleCell(stats.groupTotalPeopleText),
            { v: Number(stats.groupPaidPeople || 0), fmt: 'int' },
            { v: stats.groupTotalPeople > 0 ? (stats.groupPaidPeople / stats.groupTotalPeople) : 0, fmt: 'pct' },
            { v: Number(stats.groupAmount || 0), fmt: 'int' }
          ]
        },
        {
          type: 'grand',
          cells: [
            { v: '合計', fmt: 'text' },
            formatPeopleCell(stats.totalPeopleText),
            { v: Number(stats.paidPeople || 0), fmt: 'int' },
            { v: stats.totalPeople > 0 ? (stats.paidPeople / stats.totalPeople) : 0, fmt: 'pct' },
            { v: Number(stats.ctaIncome || 0), fmt: 'cta' }
          ]
        }
      ];
      const titleBanner = `和氣收入統計總表\n${fullHeader}\n(隊) 金額：${money(stats.teamAmount)} ｜ (組) 金額：${money(stats.groupAmount)} ｜ CTA收入：${money(stats.ctaIncome)}`;
      window.CTA.exportStyledXlsx({
        filename: `和氣收入統計總表_${window.CTA.getExportTimestamp()}.xlsx`,
        sheetName: '和氣收入統計總表',
        titleText: titleBanner,
        headers: ['組 / 隊', totalLabel, '總繳款', '繳款比率', 'CTA收入'],
        rows: xlsxRows,
        colWidths: [14, 30, 16, 16, 18],
        footerNote: `註：${totalLabel}包含轉出、轉入、歿、停用。${payerType === '夫妻' ? '（已依實際同修配對去重計算，同一對夫妻僅計 1 對）' : ''}`
      });
    } else {
      const xlsxRows = [
        {
          type: 'grand',
          cells: [
            formatPeopleCell(stats.totalPeopleText),
            { v: Number(stats.paidPeople || 0), fmt: 'int' },
            { v: stats.totalPeople > 0 ? (stats.paidPeople / stats.totalPeople) : 0, fmt: 'pct' },
            { v: Number(stats.ctaIncome || 0), fmt: 'cta' }
          ]
        }
      ];
      const titleBanner = `和氣收入統計總表\n${fullHeader}\n總繳款 / ${totalLabel}：${stats.paidPeople} / ${stats.totalPeopleText} ｜ CTA收入：${money(stats.ctaIncome)}`;
      window.CTA.exportStyledXlsx({
        filename: `和氣收入統計總表_${window.CTA.getExportTimestamp()}.xlsx`,
        sheetName: '和氣收入統計總表',
        titleText: titleBanner,
        headers: [totalLabel, '總繳款', '繳款比率', 'CTA收入'],
        rows: xlsxRows,
        colWidths: [32, 18, 18, 20],
        footerNote: `註：${totalLabel}包含轉出、轉入、歿、停用。${payerType === '夫妻' ? '（已依實際同修配對去重計算，同一對夫妻僅計 1 對）' : ''}`
      });
    }
  };

  $('btn-heqi-stat-excel')?.addEventListener('click', exportHeqiStatXlsx);
  $('btn-heqi-stat-print').addEventListener('click', () => {
    document.title = `和氣收入統計總表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });

  init();
})();
