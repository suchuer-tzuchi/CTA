(() => {
  'use strict';

  const { $, money, escapeHtml, fetchJson, alert: openAlertModal, bindSelectAutoWidth, mergeIncomeDatasets, buildHeqiMappings: buildSharedHeqiMappings } = window.CTA;
  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  let allDatasetList = [];
  let sharedMaster = {};
  let setupWorkData = {};
  let heqiToCodeMap = new Map();
  let codeToHeqiMap = new Map();
  let lastQueryContext = null;
  let filterPaidOnly = true;

  let syncYearWidth = () => {};
  let syncQuarterWidth = () => {};
  let syncAreaWidth = () => {};
  let syncRegionWidth = () => {};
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
    const el = $('hexin-stat-unit-select');
    return el && el.value === '組' ? '組' : '隊';
  };

  const setUnitValue = (val) => {
    const el = $('hexin-stat-unit-select');
    if (el && (val === '隊' || val === '組')) {
      el.value = val;
      syncUnitWidth();
    }
  };


  const isListedOnlyChecked = () => {
    const el = $('hexin-stat-listed-checkbox');
    return Boolean(el && el.checked);
  };

  const getPaymentsInQuarter = (memberObj, quarterKey, listedOnly = false) => {
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    const allowedMonths = new Set(meta.months);
    const payments = Array.isArray(memberObj && memberObj.payments) ? memberObj.payments : [];
    return payments.filter(p => {
      const m = Number(p.month || 0);
      if (!allowedMonths.has(m) || Number(p.amount || 0) <= 0) return false;
      if (listedOnly) {
        return Boolean(String(p.ledgerDate || '').trim());
      }
      return true;
    });
  };

  const datasetHasPaidInQuarter = (ds, quarterKey) => {
    const rows = Array.isArray(ds && ds.rows) ? ds.rows : [];
    return rows.some(r => getPaymentsInQuarter(r, quarterKey).length > 0);
  };

  const formatRatio = (paid, total) => (
    total > 0 ? `${((paid / total) * 100).toFixed(2)}%` : '0.00%'
  );

  const buildHeqiMappings = () => {
    ({ heqiToCodeMap, codeToHeqiMap } = buildSharedHeqiMappings(sharedMaster));
  };

  const getEffectiveAreaAssignments = () => {
    let assignments = (setupWorkData && setupWorkData.areaAssignments && typeof setupWorkData.areaAssignments === 'object')
      ? JSON.parse(JSON.stringify(setupWorkData.areaAssignments))
      : {};
    try {
      const raw = localStorage.getItem('cta_setupwork_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.areaAssignments && typeof parsed.areaAssignments === 'object') {
          assignments = parsed.areaAssignments;
        }
      }
    } catch (_) {}

    if (!Array.isArray(assignments['高雄'])) assignments['高雄'] = [];
    ['KHH01', 'KHH02'].forEach(c => {
      if (!assignments['高雄'].includes(c)) assignments['高雄'].unshift(c);
    });
    if (!Array.isArray(assignments['台南'])) assignments['台南'] = [];
    if (!assignments['台南'].includes('ETE04')) assignments['台南'].unshift('ETE04');

    return assignments;
  };

  const populateScopeDropdowns = () => {
    const areaSel = $('hexin-stat-area-select');
    const regSel = $('hexin-stat-region-select');

    const areaByRelay = (sharedMaster && sharedMaster.areaWarehousesByRelay && typeof sharedMaster.areaWarehousesByRelay === 'object')
      ? sharedMaster.areaWarehousesByRelay
      : {
          '北': ['台北', '大安', '蘆洲'],
          '中': ['台中'],
          '南': ['(大林)嘉義', '台南', '高雄', '屏東'],
          '東': ['職志', '玉里', '花蓮', '宜蘭', '台東', '澎湖']
        };
    const regions = Array.isArray(sharedMaster.regionalWarehouses) && sharedMaster.regionalWarehouses.length > 0
      ? sharedMaster.regionalWarehouses
      : ['北', '中', '南', '東'];

    const allAreas = [];
    regions.forEach(rg => {
      (areaByRelay[rg] || []).forEach(a => {
        if (!allAreas.includes(a)) allAreas.push(a);
      });
    });

    areaSel.innerHTML = `<option value="" selected>請選擇</option>` +
      allAreas.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');

    regSel.innerHTML = `<option value="" selected>請選擇</option>` +
      regions.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');

    syncAreaWidth();
    syncRegionWidth();
  };

  const syncQuarterOptions = (preserveSelection = true) => {
    const yearSel = $('hexin-stat-year-select');
    const quarterSel = $('hexin-stat-quarter-select');
    const year = yearSel.value.trim();
    const prevQuarter = preserveSelection ? quarterSel.value.trim() : '';

    const yearDatasets = allDatasetList.filter(ds => String(ds.year || '2026') === year);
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
  };

  // 依據「作業區」或「管理作業區」解析出分組清單 [{ areaName, heqis: [{ code, name }] }]
  const resolveGroupedAreas = ({ area, region }) => {
    const areaAssignments = getEffectiveAreaAssignments();
    const areaByRelay = (sharedMaster && sharedMaster.areaWarehousesByRelay) || {};

    let targetAreas = [];
    if (area) {
      targetAreas = [area];
    } else if (region) {
      targetAreas = Array.isArray(areaByRelay[region]) ? [...areaByRelay[region]] : [];
    }

    const groups = [];
    const seenCodes = new Set();

    targetAreas.forEach(aName => {
      const codes = Array.isArray(areaAssignments[aName]) ? areaAssignments[aName] : [];
      const heqis = [];
      codes.forEach(code => {
        const cleanCode = String(code || '').trim();
        if (!cleanCode || seenCodes.has(cleanCode)) return;
        seenCodes.add(cleanCode);
        const heqiName = codeToHeqiMap.get(cleanCode) || cleanCode;
        heqis.push({ code: cleanCode, name: heqiName });
      });
      if (heqis.length > 0) {
        heqis.sort((a, b) => strokeCollator.compare(a.code, b.code));
        groups.push({ areaName: aName, heqis });
      }
    });

    return groups;
  };

  const buildHexinStatSections = (year, quarterKey, areaGroups, listedOnly = false) => {
    const yStr = String(year || '2026').trim();

    return areaGroups.map(grp => {
      const items = grp.heqis.map(hq => {
        const matchedDatasets = allDatasetList.filter(ds =>
          String(ds.year || '2026') === yStr &&
          String(ds.heqi || '').trim() === hq.name
        );

        let teamTotalPeople = 0;
        let teamPaidPeople = 0;
        let teamAmount = 0;
        let groupTotalPeople = 0;
        let groupPaidPeople = 0;
        let groupAmount = 0;

        matchedDatasets.forEach(ds => {
          const dsUnit = String(ds.unit || '組').trim() === '隊' ? '隊' : '組';
          const rows = Array.isArray(ds.rows) ? ds.rows : [];
          if (dsUnit === '隊') {
            teamTotalPeople += rows.length;
          } else {
            groupTotalPeople += rows.length;
          }

          rows.forEach(r => {
            const pays = getPaymentsInQuarter(r, quarterKey, listedOnly);
            const amt = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
            if (pays.length > 0 && amt > 0) {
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

        const displayLabel = hq.code && hq.code !== hq.name
          ? `${hq.code} ${hq.name}`
          : hq.name;

        return {
          code: hq.code,
          heqiName: hq.name,
          displayLabel,
          teamTotalPeople,
          teamPaidPeople,
          teamAmount,
          groupTotalPeople,
          groupPaidPeople,
          groupAmount
        };
      });

      return {
        areaName: grp.areaName,
        items
      };
    });
  };

  const renderHexinStatHtml = ({ year, quarterKey, scopeLabel, grandLabel, isRegionMode, unit, listedOnly = false, sections }) => {
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    const settleTitle = `${year}年 ${meta.quarterLabel}`;
    const listedSuffix = listedOnly ? '｜列帳完成' : '';
    const fullHeader = `${settleTitle} ${scopeLabel} 合心收入統計總表 (${unit}${listedSuffix})`;
    const isGroupOnly = unit === '組';

    const getMetrics = (item) => (
      isGroupOnly
        ? {
            total: item.groupTotalPeople,
            paid: item.groupPaidPeople,
            amt: item.groupAmount
          }
        : {
            total: item.teamTotalPeople,
            paid: item.teamPaidPeople,
            amt: item.teamAmount
          }
    );

    let grandTotalPeople = 0;
    let grandPaidPeople = 0;
    let grandAmount = 0;

    const bodyBlocksHtml = [];

    sections.forEach(sec => {
      let subTotalPeople = 0;
      let subPaidPeople = 0;
      let subAmount = 0;

      const visibleItems = [];
      sec.items.forEach(item => {
        const m = getMetrics(item);
        subTotalPeople += m.total;
        subPaidPeople += m.paid;
        subAmount += m.amt;

        grandTotalPeople += m.total;
        grandPaidPeople += m.paid;
        grandAmount += m.amt;

        if (!filterPaidOnly || m.amt > 0) {
          visibleItems.push({ item, m });
        }
      });

      if (filterPaidOnly && visibleItems.length === 0) return;

      const rowsHtml = visibleItems.length > 0
        ? visibleItems.map(({ item, m }) => `
            <tr>
              <td class="l">${escapeHtml(item.displayLabel)}</td>
              <td class="r">${money(m.total)}</td>
              <td class="r">${money(m.paid)}</td>
              <td class="r">${formatRatio(m.paid, m.total)}</td>
              <td class="r">${money(m.amt)}</td>
            </tr>
          `).join('')
        : `<tr><td colspan="5" class="c" style="color:#64748b; padding:14px;">查無資料</td></tr>`;

      const subtotalRowHtml = `
        <tr class="hexin-stat-subtotal-row">
          <td class="c">${escapeHtml(sec.areaName)} 小計</td>
          <td class="r">${money(subTotalPeople)}</td>
          <td class="r">${money(subPaidPeople)}</td>
          <td class="r">${formatRatio(subPaidPeople, subTotalPeople)}</td>
          <td class="r">${money(subAmount)}</td>
        </tr>
      `;

      bodyBlocksHtml.push(rowsHtml + subtotalRowHtml);
    });

    const contentRowsHtml = bodyBlocksHtml.length > 0
      ? bodyBlocksHtml.join('')
      : `<tr><td colspan="5" class="c" style="color:#64748b; padding:18px;">查無繳款金額資料</td></tr>`;

    const grandRowHtml = isRegionMode
      ? `
        <tr class="hexin-stat-grand-row">
          <td class="c">${escapeHtml(grandLabel)}</td>
          <td class="r">${money(grandTotalPeople)}</td>
          <td class="r">${money(grandPaidPeople)}</td>
          <td class="r">${formatRatio(grandPaidPeople, grandTotalPeople)}</td>
          <td class="r stat-amt">${money(grandAmount)}</td>
        </tr>
      `
      : '';

    const rightStatsHtml = `
      <span>總繳款 / 總人數：<strong>${money(grandPaidPeople)} / ${money(grandTotalPeople)}</strong></span>
      <span class="hexin-stat-title-sep">│</span>
      <span>CTA收入：<strong class="hexin-stat-total-amt">${money(grandAmount)}</strong></span>
    `;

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
          ${rightStatsHtml}
          <span class="pill success">統計</span>
        </div>
      </div>

      <div class="hexin-stat-table-scroll">
        <table class="hexin-stat-table">
          <thead>
            <tr>
              <th style="width: 32%;">組別名稱</th>
              <th style="width: 17%;">總人數</th>
              <th style="width: 17%;">總繳款</th>
              <th style="width: 17%;">繳款比率</th>
              <th style="width: 17%;">CTA收入</th>
            </tr>
          </thead>
          <tbody>
            ${contentRowsHtml}
            ${grandRowHtml}
          </tbody>
        </table>
      </div>
    `;
  };

  const hidePreview = () => {
    const panel = $('hexin-stat-preview-panel');
    const exportBox = $('hexin-stat-export-actions');
    const container = $('hexin-stat-sheet-container');
    if (panel) panel.classList.remove('hidden');
    if (exportBox) exportBox.classList.add('hidden');
    if (container) container.innerHTML = '<div class="empty">請選擇結帳年度、結帳日 (季) 與作業區條件進行查詢</div>';
    document.title = '收入管理｜合心收入統計總表';
  };

  const executeQuery = () => {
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

    [yearSel, quarterSel, areaSel, regionSel].forEach(el => el.classList.remove('highlight-error'));

    let firstInvalid = null;
    if (!year) {
      yearSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || yearSel;
    }
    if (!quarterKey) {
      quarterSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || quarterSel;
    }
    if (!area && !region) {
      areaSel.classList.add('highlight-error');
      regionSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || regionSel;
    }
    if (firstInvalid) {
      firstInvalid.focus();
      if (!year || !quarterKey) {
        openAlertModal('請完整選擇「結帳年度」與「結帳日 (季)」！');
      } else {
        openAlertModal('「管理作業區」與「作業區」請擇一選擇！');
      }
      return;
    }

    const isRegionMode = Boolean(region && !area);
    const scopeLabel = area ? `${area}作業區` : `${region}區管理作業區`;
    const grandLabel = isRegionMode ? `${region}區總計` : `${area}總計`;
    const areaGroups = resolveGroupedAreas({ area, region });

    if (!areaGroups.length) {
      hidePreview();
      openAlertModal(`查無「${scopeLabel}」所屬的和氣組隊資料！`);
      return;
    }

    const sections = buildHexinStatSections(year, quarterKey, areaGroups, listedOnly);

    const panel = $('hexin-stat-preview-panel');
    const exportBox = $('hexin-stat-export-actions');
    const container = $('hexin-stat-sheet-container');
    const loading = $('table-loading');

    panel.classList.remove('hidden');
    loading.classList.remove('hidden');

    lastQueryContext = {
      year,
      quarterKey,
      scopeLabel,
      grandLabel,
      isRegionMode,
      unit,
      listedOnly,
      sections
    };

    const renderPreviewContent = () => {
      if (!lastQueryContext) return;
      container.innerHTML = renderHexinStatHtml(lastQueryContext);

      const paidChk = $('hexin-stat-filter-paid-checkbox');
      if (paidChk) {
        paidChk.addEventListener('change', (e) => {
          filterPaidOnly = Boolean(e.target.checked);
          renderPreviewContent();
        });
      }
    };

    setTimeout(() => {
      renderPreviewContent();
      exportBox.classList.remove('hidden');
      document.title = `合心收入統計總表_${window.CTA.getExportTimestamp()}`;
      loading.classList.add('hidden');
    }, 150);
  };

  const init = async () => {
    const [dataRes, inquireRes, sharedRes, workRes] = await Promise.all([
      fetchJson('json/data.json'),
      fetchJson('json/inquire_data.json'),
      fetchJson('json/shared_master.json'),
      fetchJson('json/setup_work_data.json')
    ]);
    allDatasetList = mergeIncomeDatasets(dataRes, inquireRes);
    sharedMaster = (sharedRes && typeof sharedRes === 'object') ? sharedRes : {};
    setupWorkData = (workRes && typeof workRes === 'object') ? workRes : {};

    buildHeqiMappings();

    if (typeof bindSelectAutoWidth === 'function') {
      syncYearWidth = bindSelectAutoWidth('hexin-stat-year-select', { minWidth: 120, extraPadding: 48 });
      syncQuarterWidth = bindSelectAutoWidth('hexin-stat-quarter-select', { minWidth: 195, extraPadding: 84 });
      syncAreaWidth = bindSelectAutoWidth('hexin-stat-area-select', { minWidth: 135, extraPadding: 48 });
      syncRegionWidth = bindSelectAutoWidth('hexin-stat-region-select', { minWidth: 135, extraPadding: 48 });
      syncUnitWidth = bindSelectAutoWidth('hexin-stat-unit-select', { minWidth: 120, extraPadding: 48 });
    }

    populateScopeDropdowns();
    syncQuarterOptions(false);
  };

  $('hexin-stat-year-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncQuarterOptions(false);
    hidePreview();
  });

  $('hexin-stat-quarter-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
  });

  $('hexin-stat-area-select').addEventListener('change', (e) => {
    $('hexin-stat-area-select').classList.remove('highlight-error');
    $('hexin-stat-region-select').classList.remove('highlight-error');
    if (e.target.value) {
      $('hexin-stat-region-select').value = '';
      syncRegionWidth();
    }
    syncAreaWidth();
  });

  $('hexin-stat-region-select').addEventListener('change', (e) => {
    $('hexin-stat-area-select').classList.remove('highlight-error');
    $('hexin-stat-region-select').classList.remove('highlight-error');
    if (e.target.value) {
      $('hexin-stat-area-select').value = '';
      syncAreaWidth();
    }
    syncRegionWidth();
  });

  $('hexin-stat-unit-select').addEventListener('change', () => {
    syncUnitWidth();
    hidePreview();
  });

  $('hexin-stat-listed-checkbox').addEventListener('change', () => {
    hidePreview();
  });

  $('btn-hexin-stat-query').addEventListener('click', executeQuery);

  $('btn-hexin-stat-reset').addEventListener('click', () => {
    const curYear = String(new Date().getFullYear());
    $('hexin-stat-year-select').value = [...$('hexin-stat-year-select').options].some(o => o.value === curYear) ? curYear : '2026';
    filterPaidOnly = true;
    $('hexin-stat-area-select').value = '';
    $('hexin-stat-region-select').value = '';
    setUnitValue('隊');
    if ($('hexin-stat-listed-checkbox')) $('hexin-stat-listed-checkbox').checked = false;
    syncQuarterOptions(false);

    ['hexin-stat-year-select', 'hexin-stat-quarter-select', 'hexin-stat-area-select', 'hexin-stat-region-select'].forEach(id => {
      $(id).classList.remove('highlight-error');
    });
    syncYearWidth();
    syncAreaWidth();
    syncRegionWidth();
    hidePreview();
  });

  $('btn-hexin-stat-print').addEventListener('click', () => {
    document.title = `合心收入統計總表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });

  init();
})();
