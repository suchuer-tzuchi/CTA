(() => {
  'use strict';

  const { $, money, escapeHtml, fetchJson, alert: openAlertModal, bindSelectAutoWidth } = window.CTA;
  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  let allDatasetList = [];
  let syncHeqiWidth = () => {};
  let syncQuarterWidth = () => {};
  let syncYearWidth = () => {};
  let syncUnitWidth = () => {};

  const QUARTER_ORDER = ['Q1', 'Q2', 'Q3', 'Q4'];
  const QUARTER_META = {
    Q1: { label: '第一季 03/31', quarterLabel: '第一季', suffix: '03-31', months: [1, 2, 3] },
    Q2: { label: '第二季 06/30', quarterLabel: '第二季', suffix: '06-30', months: [4, 5, 6] },
    Q3: { label: '第三季 09/30', quarterLabel: '第三季', suffix: '09-30', months: [7, 8, 9] },
    Q4: { label: '第四季 12/31', quarterLabel: '第四季', suffix: '12-31', months: [10, 11, 12] }
  };

  const getCurrentQuarterKey = () => {
    const m = new Date().getMonth() + 1;
    if (m <= 3) return 'Q1';
    if (m <= 6) return 'Q2';
    if (m <= 9) return 'Q3';
    return 'Q4';
  };

  const pickNearestQuarterKey = (availableQuarters) => {
    if (!Array.isArray(availableQuarters) || availableQuarters.length === 0) return '';
    const curKey = getCurrentQuarterKey();
    if (availableQuarters.includes(curKey)) return curKey;
    const curIdx = QUARTER_ORDER.indexOf(curKey);
    let best = availableQuarters[0];
    let bestDiff = 99;
    availableQuarters.forEach(q => {
      const diff = Math.abs(QUARTER_ORDER.indexOf(q) - curIdx);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = q;
      }
    });
    return best;
  };

  const getUnitValue = () => {
    const el = $('heqi-stat-unit-select');
    return el && el.value ? el.value.trim() : '全部';
  };

  const setUnitValue = (val) => {
    const el = $('heqi-stat-unit-select');
    if (el && (val === '全部' || val === '隊' || val === '組')) {
      el.value = val;
      syncUnitWidth();
    }
  };

  const formatSettleDateTitle = (year, quarterKey) => {
    const y = String(year || '2026').trim();
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    return `${y}年 ${meta.quarterLabel}`;
  };

  const getPaymentsInQuarter = (memberObj, quarterKey) => {
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    const allowedMonths = new Set(meta.months);
    const payments = Array.isArray(memberObj && memberObj.payments) ? memberObj.payments : [];
    return payments.filter(p => {
      const m = Number(p.month || 0);
      return allowedMonths.has(m) && Number(p.amount || 0) > 0;
    });
  };

  const datasetHasPaidInQuarter = (ds, quarterKey) => {
    const rows = Array.isArray(ds && ds.rows) ? ds.rows : [];
    return rows.some(r => getPaymentsInQuarter(r, quarterKey).length > 0);
  };

  const syncFilterOptions = (preserveSelection = true) => {
    const yearSel = $('heqi-stat-year-select');
    const quarterSel = $('heqi-stat-quarter-select');
    const heqiSel = $('heqi-stat-heqi-select');

    const year = yearSel.value.trim();
    const prevQuarter = preserveSelection ? quarterSel.value.trim() : '';
    const prevHeqi = preserveSelection ? heqiSel.value.trim() : '';

    const yearDatasets = allDatasetList.filter(ds => String(ds.year || '2026') === year);

    const heqiSet = new Set(['三民和氣二', '三民和氣一']);
    allDatasetList.forEach(ds => {
      if (ds.heqi) heqiSet.add(String(ds.heqi).trim());
    });
    const allHeqis = Array.from(heqiSet).sort((a, b) => strokeCollator.compare(a, b));
    const validHeqi = allHeqis.includes(prevHeqi) ? prevHeqi : '';

    heqiSel.innerHTML = `<option value="" ${validHeqi ? '' : 'selected'} disabled>請選擇</option>` +
      allHeqis.map(h => `<option value="${escapeHtml(h)}" ${h === validHeqi ? 'selected' : ''}>${escapeHtml(h)}</option>`).join('');

    let availableQuarters = QUARTER_ORDER.filter(qKey =>
      yearDatasets.some(ds => datasetHasPaidInQuarter(ds, qKey))
    );
    if (availableQuarters.length === 0) {
      availableQuarters = [...QUARTER_ORDER];
    }

    const validQuarter = (preserveSelection && availableQuarters.includes(prevQuarter))
      ? prevQuarter
      : pickNearestQuarterKey(availableQuarters);

    quarterSel.innerHTML = `<option value="" ${validQuarter ? '' : 'selected'} disabled>請選擇</option>` +
      availableQuarters.map(qKey => `<option value="${qKey}" ${qKey === validQuarter ? 'selected' : ''}>${QUARTER_META[qKey].label}</option>`).join('');

    syncQuarterWidth();
    syncHeqiWidth();
  };

  const formatRatio = (paid, total) => (
    total > 0 ? `${((paid / total) * 100).toFixed(2)}%` : '0.00%'
  );

  const buildHeqiStatSummary = (year, quarterKey, heqi, unit) => {
    const yStr = String(year || '2026').trim();
    const isAllUnit = unit === '全部';
    const targetUnit = unit === '組' ? '組' : '隊';

    const matched = allDatasetList.filter(ds => {
      if (String(ds.year || '2026') !== yStr) return false;
      if (String(ds.heqi || '').trim() !== heqi) return false;
      const dsUnit = String(ds.unit || '組').trim();
      return isAllUnit ? (dsUnit === '隊' || dsUnit === '組') : (dsUnit === targetUnit);
    });

    let totalPeople = 0;
    let paidPeople = 0;
    let ctaIncome = 0;
    let teamTotalPeople = 0;
    let teamPaidPeople = 0;
    let teamAmount = 0;
    let groupTotalPeople = 0;
    let groupPaidPeople = 0;
    let groupAmount = 0;

    matched.forEach(ds => {
      const dsUnit = String(ds.unit || '組').trim() === '隊' ? '隊' : '組';
      const rows = Array.isArray(ds.rows) ? ds.rows : [];
      totalPeople += rows.length;
      if (dsUnit === '隊') {
        teamTotalPeople += rows.length;
      } else {
        groupTotalPeople += rows.length;
      }

      rows.forEach(r => {
        const pays = getPaymentsInQuarter(r, quarterKey);
        const amt = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
        if (pays.length > 0 && amt > 0) {
          paidPeople += 1;
          ctaIncome += amt;
          if (dsUnit === '隊') {
            teamPaidPeople += 1;
            teamAmount += amt;
          } else {
            groupPaidPeople += 1;
            groupAmount += amt;
          }
        }
      });
    });

    return {
      matchedCount: matched.length,
      totalPeople,
      paidPeople,
      ratioText: formatRatio(paidPeople, totalPeople),
      ctaIncome,
      teamTotalPeople,
      teamPaidPeople,
      teamRatioText: formatRatio(teamPaidPeople, teamTotalPeople),
      teamAmount,
      groupTotalPeople,
      groupPaidPeople,
      groupRatioText: formatRatio(groupPaidPeople, groupTotalPeople),
      groupAmount
    };
  };

  const renderStatReportHtml = ({ year, quarterKey, heqi, unit, stats }) => {
    const settleTitle = formatSettleDateTitle(year, quarterKey);
    const fullHeader = `${settleTitle} ${heqi} 和氣區 和氣收入統計總表 (${unit})`;
    const isAllUnit = unit === '全部';

    const rightStatsHtml = isAllUnit
      ? `
          <span>(隊) 金額：<strong>${money(stats.teamAmount)}</strong></span>
          <span class="heqi-stat-title-sep">│</span>
          <span>(組) 金額：<strong>${money(stats.groupAmount)}</strong></span>
          <span class="heqi-stat-title-sep">│</span>
          <span>CTA收入：<strong class="heqi-stat-total-amt">${money(stats.ctaIncome)}</strong></span>
        `
      : `
          <span>總繳款 / 總人數：<strong>${stats.paidPeople} / ${stats.totalPeople}</strong></span>
          <span class="heqi-stat-title-sep">│</span>
          <span>CTA收入：<strong class="heqi-stat-total-amt">${money(stats.ctaIncome)}</strong></span>
        `;

    const tableHtml = isAllUnit
      ? `
        <table class="heqi-stat-table">
          <thead>
            <tr>
              <th style="width: 16%;">組 / 隊</th>
              <th style="width: 21%;">總人數</th>
              <th style="width: 21%;">總繳款</th>
              <th style="width: 21%;">繳款比率</th>
              <th style="width: 21%;">CTA收入</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="c stat-val">隊</td>
              <td class="c stat-val">${stats.teamTotalPeople}</td>
              <td class="c stat-val">${stats.teamPaidPeople}</td>
              <td class="c stat-val">${escapeHtml(stats.teamRatioText)}</td>
              <td class="c stat-amt">${money(stats.teamAmount)}</td>
            </tr>
            <tr>
              <td class="c stat-val">組</td>
              <td class="c stat-val">${stats.groupTotalPeople}</td>
              <td class="c stat-val">${stats.groupPaidPeople}</td>
              <td class="c stat-val">${escapeHtml(stats.groupRatioText)}</td>
              <td class="c stat-amt">${money(stats.groupAmount)}</td>
            </tr>
            <tr class="heqi-stat-total-row">
              <td class="c">合計</td>
              <td class="c">${stats.totalPeople}</td>
              <td class="c">${stats.paidPeople}</td>
              <td class="c">${escapeHtml(stats.ratioText)}</td>
              <td class="c stat-amt">${money(stats.ctaIncome)}</td>
            </tr>
          </tbody>
        </table>
      `
      : `
        <table class="heqi-stat-table">
          <thead>
            <tr>
              <th style="width: 25%;">總人數</th>
              <th style="width: 25%;">總繳款</th>
              <th style="width: 25%;">繳款比率</th>
              <th style="width: 25%;">CTA收入</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="c stat-val">${stats.totalPeople}</td>
              <td class="c stat-val">${stats.paidPeople}</td>
              <td class="c stat-val">${escapeHtml(stats.ratioText)}</td>
              <td class="c stat-amt">${money(stats.ctaIncome)}</td>
            </tr>
          </tbody>
        </table>
      `;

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

      <div class="heqi-stat-table-scroll">
        ${tableHtml}
      </div>
    `;
  };

  const hidePreview = () => {
    const panel = $('heqi-stat-preview-panel');
    const exportBox = $('heqi-stat-export-actions');
    const container = $('heqi-stat-sheet-container');
    if (panel) panel.classList.remove('hidden');
    if (exportBox) exportBox.classList.add('hidden');
    if (container) container.innerHTML = '<div class="empty">請選擇結帳年度、結帳日 (季) 與和氣組別進行查詢</div>';
    document.title = '收入管理｜和氣收入統計總表';
  };

  const executeQuery = () => {
    const yearSel = $('heqi-stat-year-select');
    const quarterSel = $('heqi-stat-quarter-select');
    const heqiSel = $('heqi-stat-heqi-select');

    const year = yearSel.value.trim();
    const quarterKey = quarterSel.value.trim();
    const heqi = heqiSel.value.trim();
    const unit = getUnitValue();

    [yearSel, quarterSel, heqiSel].forEach(el => el.classList.remove('highlight-error'));

    let firstInvalid = null;
    if (!year) {
      yearSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || yearSel;
    }
    if (!quarterKey) {
      quarterSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || quarterSel;
    }
    if (!heqi) {
      heqiSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || heqiSel;
    }
    if (firstInvalid) {
      firstInvalid.focus();
      openAlertModal('請完整選擇「結帳年度」、「結帳日 (季)」與「和氣組別」！');
      return;
    }

    const stats = buildHeqiStatSummary(year, quarterKey, heqi, unit);
    if (!stats.matchedCount) {
      hidePreview();
      openAlertModal(`查無「${year} 年度｜${heqi}（${unit}）」的組隊資料！`);
      return;
    }

    const panel = $('heqi-stat-preview-panel');
    const exportBox = $('heqi-stat-export-actions');
    const container = $('heqi-stat-sheet-container');
    const loading = $('table-loading');

    panel.classList.remove('hidden');
    loading.classList.remove('hidden');

    setTimeout(() => {
      container.innerHTML = renderStatReportHtml({ year, quarterKey, heqi, unit, stats });
      exportBox.classList.remove('hidden');
      document.title = `和氣收入統計總表_${window.CTA.getExportTimestamp()}`;
      loading.classList.add('hidden');
    }, 150);
  };

  const init = async () => {
    const dataRes = await fetchJson('json/data.json');
    allDatasetList = Array.isArray(dataRes) ? dataRes : [];

    if (typeof bindSelectAutoWidth === 'function') {
      syncYearWidth = bindSelectAutoWidth('heqi-stat-year-select', { minWidth: 120, extraPadding: 48 });
      syncQuarterWidth = bindSelectAutoWidth('heqi-stat-quarter-select', { minWidth: 195, extraPadding: 84 });
      syncHeqiWidth = bindSelectAutoWidth('heqi-stat-heqi-select', { minWidth: 185, extraPadding: 52 });
      syncUnitWidth = bindSelectAutoWidth('heqi-stat-unit-select', { minWidth: 120, extraPadding: 48 });
    }

    syncFilterOptions(false);

    const params = new URLSearchParams(window.location.search);
    const pYear = params.get('year');
    const pQuarter = params.get('quarter');
    const pHeqi = params.get('heqi');
    const pUnit = params.get('unit');

    if (pYear && [...$('heqi-stat-year-select').options].some(o => o.value === pYear)) {
      $('heqi-stat-year-select').value = pYear;
      syncYearWidth();
    }
    if (pUnit === '全部' || pUnit === '隊' || pUnit === '組') {
      setUnitValue(pUnit);
    }
    syncFilterOptions(false);

    if (pQuarter && [...$('heqi-stat-quarter-select').options].some(o => o.value === pQuarter)) {
      $('heqi-stat-quarter-select').value = pQuarter;
      syncFilterOptions(true);
    }
    if (pHeqi && [...$('heqi-stat-heqi-select').options].some(o => o.value === pHeqi)) {
      $('heqi-stat-heqi-select').value = pHeqi;
      syncFilterOptions(true);
    }
    if ($('heqi-stat-quarter-select').value && $('heqi-stat-heqi-select').value) {
      executeQuery();
    }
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

  $('btn-heqi-stat-query').addEventListener('click', executeQuery);

  $('btn-heqi-stat-reset').addEventListener('click', () => {
    const curYear = String(new Date().getFullYear());
    $('heqi-stat-year-select').value = [...$('heqi-stat-year-select').options].some(o => o.value === curYear) ? curYear : '2026';
    setUnitValue('全部');
    syncFilterOptions(false);

    ['heqi-stat-year-select', 'heqi-stat-quarter-select', 'heqi-stat-heqi-select'].forEach(id => {
      $(id).classList.remove('highlight-error');
    });
    syncYearWidth();
    hidePreview();
  });

  $('btn-heqi-stat-print').addEventListener('click', () => {
    document.title = `和氣收入統計總表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });

  init();
})();
