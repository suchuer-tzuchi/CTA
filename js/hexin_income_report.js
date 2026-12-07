(() => {
  'use strict';

  const { $, money, escapeHtml, fetchJson, alert: openAlertModal, bindSelectAutoWidth } = window.CTA;
  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  let allDatasetList = [];
  let sharedMaster = {};
  let setupWorkData = {};
  let heqiToCodeMap = new Map();
  let codeToHeqiMap = new Map();
  let lastDisplayedHeqiRows = [];
  let lastQueryContext = null;
  let filterPaidOnly = true;

  let syncYearWidth = () => {};
  let syncQuarterWidth = () => {};
  let syncAreaWidth = () => {};
  let syncRegionWidth = () => {};
  let syncUnitWidth = () => {};

  const QUARTER_ORDER = ['Q1', 'Q2', 'Q3', 'Q4'];
  const QUARTER_META = {
    Q1: { label: '第一季 03/31', quarterLabel: '第一季', suffix: '03月31', quarterNum: 1, months: [1, 2, 3] },
    Q2: { label: '第二季 06/30', quarterLabel: '第二季', suffix: '06月30', quarterNum: 2, months: [4, 5, 6] },
    Q3: { label: '第三季 09/30', quarterLabel: '第三季', suffix: '09月30', quarterNum: 3, months: [7, 8, 9] },
    Q4: { label: '第四季 12/31', quarterLabel: '第四季', suffix: '12月31', quarterNum: 4, months: [10, 11, 12] }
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
    const el = $('hexin-unit-select');
    return el && el.value ? el.value.trim() : '全部';
  };

  const setUnitValue = (val) => {
    const el = $('hexin-unit-select');
    if (el && (val === '全部' || val === '隊' || val === '組')) {
      el.value = val;
      syncUnitWidth();
    }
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

  // 建立和氣名稱 <-> 和氣代碼對照（支援 localStorage 中最新作業區設定與預設 JSON）
  const buildHeqiMappings = () => {
    heqiToCodeMap = new Map([
      ['三民和氣一', 'KHH01'],
      ['三民和氣二', 'KHH02'],
      ['永康和氣', 'ETE04'],
      ['仁德和氣', 'ETE05']
    ]);
    codeToHeqiMap = new Map();

    const allTeams = Array.isArray(sharedMaster.allTeams) ? sharedMaster.allTeams : [];
    allTeams.forEach(t => {
      if (t && t.code && t.name) {
        heqiToCodeMap.set(String(t.name).trim(), String(t.code).trim());
        codeToHeqiMap.set(String(t.code).trim(), String(t.name).trim());
      }
    });

    heqiToCodeMap.forEach((code, name) => {
      if (!codeToHeqiMap.has(code)) codeToHeqiMap.set(code, name);
    });
  };

  // 取得目前有效的作業區 -> 和氣代碼清單（優先讀取 localStorage 中已儲存的作業區設定）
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

    // 確保範例資料中的三民和氣一、三民和氣二歸屬高雄作業區，永康和氣歸屬台南作業區
    if (!Array.isArray(assignments['高雄'])) assignments['高雄'] = [];
    ['KHH01', 'KHH02'].forEach(c => {
      if (!assignments['高雄'].includes(c)) assignments['高雄'].unshift(c);
    });
    if (!Array.isArray(assignments['台南'])) assignments['台南'] = [];
    if (!assignments['台南'].includes('ETE04')) assignments['台南'].unshift('ETE04');

    return assignments;
  };

  const populateScopeDropdowns = () => {
    const areaSel = $('hexin-area-select');
    const regSel = $('hexin-region-select');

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
    const yearSel = $('hexin-year-select');
    const quarterSel = $('hexin-quarter-select');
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

  // 依據「作業區」或「管理作業區」解析出要彙總的和氣清單 [{ code, name }]
  const resolveTargetHeqiList = ({ area, region }) => {
    const areaAssignments = getEffectiveAreaAssignments();
    const areaByRelay = (sharedMaster && sharedMaster.areaWarehousesByRelay) || {};

    let targetAreas = [];
    if (area) {
      targetAreas = [area];
    } else if (region) {
      targetAreas = Array.isArray(areaByRelay[region]) ? [...areaByRelay[region]] : [];
    }

    const codeSet = new Set();
    const heqiItems = [];

    targetAreas.forEach(aName => {
      const codes = Array.isArray(areaAssignments[aName]) ? areaAssignments[aName] : [];
      codes.forEach(code => {
        const cleanCode = String(code || '').trim();
        if (!cleanCode || codeSet.has(cleanCode)) return;
        codeSet.add(cleanCode);
        const heqiName = codeToHeqiMap.get(cleanCode) || cleanCode;
        heqiItems.push({ code: cleanCode, name: heqiName });
      });
    });

    // 排序：有資料的和氣優先或依筆畫排序
    heqiItems.sort((a, b) => strokeCollator.compare(a.name, b.name));
    return heqiItems;
  };

  // 彙整各和氣在指定年度與季度的（組）人數／金額 與（隊）人數／金額
  const buildHexinSummaryRows = (year, quarterKey, targetHeqis) => {
    const yStr = String(year || '2026').trim();

    return targetHeqis.map(hq => {
      const matchedDatasets = allDatasetList.filter(ds =>
        String(ds.year || '2026') === yStr &&
        String(ds.heqi || '').trim() === hq.name
      );

      let groupPeople = 0;   // (組) 委員繳交人數
      let groupAmount = 0;   // (組) 委員金額
      let groupTotalHeadcount = 0;
      let teamPeople = 0;    // (隊) 慈誠繳交人數
      let teamAmount = 0;    // (隊) 慈誠金額
      let teamTotalHeadcount = 0;

      matchedDatasets.forEach(ds => {
        const dsUnit = String(ds.unit || '組').trim() === '隊' ? '隊' : '組';
        const rows = Array.isArray(ds.rows) ? ds.rows : [];
        if (dsUnit === '組') {
          groupTotalHeadcount += rows.length;
        } else {
          teamTotalHeadcount += rows.length;
        }

        rows.forEach(r => {
          const pays = getPaymentsInQuarter(r, quarterKey);
          const amt = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
          if (pays.length > 0 && amt > 0) {
            if (dsUnit === '組') {
              groupPeople += 1;
              groupAmount += amt;
            } else {
              teamPeople += 1;
              teamAmount += amt;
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
        groupPeople,
        groupAmount,
        groupTotalHeadcount,
        teamPeople,
        teamAmount,
        teamTotalHeadcount,
        totalPeople: groupPeople + teamPeople,
        totalAmount: groupAmount + teamAmount
      };
    });
  };

  const renderHexinReportHtml = ({ year, quarterKey, scopeLabel, unit, rows }) => {
    const meta = QUARTER_META[quarterKey] || QUARTER_META.Q4;
    const settleTitle = `${year}年 ${meta.quarterLabel}`;
    const fullHeader = `${settleTitle} ${scopeLabel} 聯誼活動金收入彙總表 (${unit})`;
    const isTeamOnly = unit === '隊';
    const isGroupOnly = unit === '組';

    const normalizedRows = rows.map(r => {
      const gPeople = isTeamOnly ? 0 : r.groupPeople;
      const gAmt = isTeamOnly ? 0 : r.groupAmount;
      const tPeople = isGroupOnly ? 0 : r.teamPeople;
      const tAmt = isGroupOnly ? 0 : r.teamAmount;
      return {
        ...r,
        groupPeople: gPeople,
        groupAmount: gAmt,
        teamPeople: tPeople,
        teamAmount: tAmt,
        totalPeople: gPeople + tPeople,
        totalAmount: gAmt + tAmt
      };
    });

    const displayRows = filterPaidOnly
      ? normalizedRows.filter(r => r.totalAmount > 0)
      : normalizedRows;

    lastDisplayedHeqiRows = displayRows;

    const sumGroupPeople = normalizedRows.reduce((s, r) => s + r.groupPeople, 0);
    const sumGroupAmt = normalizedRows.reduce((s, r) => s + r.groupAmount, 0);
    const sumTeamPeople = normalizedRows.reduce((s, r) => s + r.teamPeople, 0);
    const sumTeamAmt = normalizedRows.reduce((s, r) => s + r.teamAmount, 0);
    const sumAllPeople = normalizedRows.reduce((s, r) => s + r.totalPeople, 0);
    const sumAllAmt = normalizedRows.reduce((s, r) => s + r.totalAmount, 0);

    const rowsHtml = displayRows.length > 0
      ? displayRows.map((r, idx) => `
          <tr>
            <td class="c">${idx + 1}</td>
            <td class="l">${escapeHtml(r.displayLabel)}</td>
            <td class="r">${r.teamPeople}</td>
            <td class="r">${money(r.teamAmount)}</td>
            <td class="r">${r.groupPeople}</td>
            <td class="r">${money(r.groupAmount)}</td>
            <td class="r">${r.totalPeople}</td>
            <td class="r">${money(r.totalAmount)}</td>
          </tr>
        `).join('')
      : `<tr><td colspan="8" class="c" style="color:#64748b; padding:18px;">查無繳款金額資料</td></tr>`;

    const totalRowHtml = `
      <tr class="hexin-total-row">
        <td></td>
        <td class="c">合計</td>
        <td class="r">${sumTeamPeople}</td>
        <td class="r">${money(sumTeamAmt)}</td>
        <td class="r">${sumGroupPeople}</td>
        <td class="r">${money(sumGroupAmt)}</td>
        <td class="r">${sumAllPeople}</td>
        <td class="r">${money(sumAllAmt)}</td>
      </tr>
    `;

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
            ${totalRowHtml}
          </tbody>
        </table>
      </div>
    `;
  };

  const hidePreview = () => {
    const panel = $('hexin-preview-panel');
    const exportBox = $('hexin-export-actions');
    const container = $('hexin-sheet-container');
    if (panel) panel.classList.add('hidden');
    if (exportBox) exportBox.classList.add('hidden');
    if (container) container.innerHTML = '';
    document.title = '收入管理｜合心收入彙總表';
  };

  const executeQuery = () => {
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
      firstInvalid = firstInvalid || regSel;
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

    const scopeLabel = area ? `${area}作業區` : `${region}區管理作業區`;
    const targetHeqis = resolveTargetHeqiList({ area, region });

    if (!targetHeqis.length) {
      hidePreview();
      openAlertModal(`查無「${scopeLabel}」所屬的和氣組隊資料！`);
      return;
    }

    const summaryRows = buildHexinSummaryRows(year, quarterKey, targetHeqis);

    const panel = $('hexin-preview-panel');
    const exportBox = $('hexin-export-actions');
    const container = $('hexin-sheet-container');
    const loading = $('table-loading');

    panel.classList.remove('hidden');
    loading.classList.remove('hidden');

    lastQueryContext = {
      year,
      quarterKey,
      scopeLabel,
      unit,
      rows: summaryRows
    };

    const renderPreviewContent = () => {
      if (!lastQueryContext) return;
      container.innerHTML = renderHexinReportHtml(lastQueryContext);

      const paidChk = $('hexin-filter-paid-checkbox');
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
      document.title = `合心收入彙總表_${window.CTA.getExportTimestamp()}`;
      loading.classList.add('hidden');
    }, 150);
  };

  const init = async () => {
    const [dataRes, sharedRes, workRes] = await Promise.all([
      fetchJson('json/data.json'),
      fetchJson('json/shared_master.json'),
      fetchJson('json/setup_work_data.json')
    ]);
    allDatasetList = Array.isArray(dataRes) ? dataRes : [];
    sharedMaster = (sharedRes && typeof sharedRes === 'object') ? sharedRes : {};
    setupWorkData = (workRes && typeof workRes === 'object') ? workRes : {};

    buildHeqiMappings();

    if (typeof bindSelectAutoWidth === 'function') {
      syncYearWidth = bindSelectAutoWidth('hexin-year-select', { minWidth: 120, extraPadding: 48 });
      syncQuarterWidth = bindSelectAutoWidth('hexin-quarter-select', { minWidth: 165, extraPadding: 64 });
      syncAreaWidth = bindSelectAutoWidth('hexin-area-select', { minWidth: 135, extraPadding: 48 });
      syncRegionWidth = bindSelectAutoWidth('hexin-region-select', { minWidth: 135, extraPadding: 48 });
      syncUnitWidth = bindSelectAutoWidth('hexin-unit-select', { minWidth: 120, extraPadding: 48 });
    }

    populateScopeDropdowns();
    syncQuarterOptions(false);
  };

  $('hexin-year-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    syncQuarterOptions(false);
    hidePreview();
  });

  $('hexin-quarter-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
  });

  // 「作業區」與「管理作業區」互斥擇一選擇
  $('hexin-area-select').addEventListener('change', (e) => {
    $('hexin-area-select').classList.remove('highlight-error');
    $('hexin-region-select').classList.remove('highlight-error');
    if (e.target.value) {
      $('hexin-region-select').value = '';
      syncRegionWidth();
    }
    syncAreaWidth();
  });

  $('hexin-region-select').addEventListener('change', (e) => {
    $('hexin-area-select').classList.remove('highlight-error');
    $('hexin-region-select').classList.remove('highlight-error');
    if (e.target.value) {
      filterPaidOnly = true;
    $('hexin-area-select').value = '';
      syncAreaWidth();
    }
    syncRegionWidth();
  });

  $('hexin-unit-select').addEventListener('change', () => {
    syncUnitWidth();
    hidePreview();
  });

  $('btn-hexin-query').addEventListener('click', executeQuery);

  $('btn-hexin-reset').addEventListener('click', () => {
    const curYear = String(new Date().getFullYear());
    $('hexin-year-select').value = [...$('hexin-year-select').options].some(o => o.value === curYear) ? curYear : '2026';
    filterPaidOnly = true;
    $('hexin-area-select').value = '';
    $('hexin-region-select').value = '';
    setUnitValue('全部');
    syncQuarterOptions(false);

    ['hexin-year-select', 'hexin-quarter-select', 'hexin-area-select', 'hexin-region-select'].forEach(id => {
      $(id).classList.remove('highlight-error');
    });
    syncYearWidth();
    syncAreaWidth();
    syncRegionWidth();
    hidePreview();
  });

  $('btn-hexin-print').addEventListener('click', () => {
    document.title = `合心收入彙總表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });

  init();
})();
