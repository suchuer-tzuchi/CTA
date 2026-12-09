(() => {
  'use strict';

  const { $, money, escapeHtml, fetchJson, alert: openAlertModal, bindSelectAutoWidth, sortMembersByUnit } = window.CTA;
  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  let allDatasetList = [];
  let memberMasterList = [];
  let lastSummaryDisplayedGroups = [];
  let lastQueryContext = null;
  let filterPaidOnly = true;
  let drilldownTarget = null; // { xieliRaw, unit } 若從統計表點擊某協力「明細」，僅顯示該協力明細
  let syncHeqiWidth = () => {};
  let syncQuarterWidth = () => {};
  let syncYearWidth = () => {};
  let syncUnitWidth = () => {};
  let syncTypeWidth = () => {};

  const QUARTER_ORDER = ['Q1', 'Q2', 'Q3', 'Q4'];
  const QUARTER_META = {
    Q1: { label: '第一季 03/31', quarterLabel: '第一季', suffix: '03月31', months: [1, 2, 3] },
    Q2: { label: '第二季 06/30', quarterLabel: '第二季', suffix: '06月30', months: [4, 5, 6] },
    Q3: { label: '第三季 09/30', quarterLabel: '第三季', suffix: '09月30', months: [7, 8, 9] },
    Q4: { label: '第四季 12/31', quarterLabel: '第四季', suffix: '12月31', months: [10, 11, 12] }
  };

  // 依據目前日期取得當季結帳季（1~3月->Q1 03/31、4~6月->Q2 06/30、7~9月->Q3 09/30、10~12月->Q4 12/31）
  const getCurrentQuarterKey = () => {
    const m = new Date().getMonth() + 1;
    if (m <= 3) return 'Q1';
    if (m <= 6) return 'Q2';
    if (m <= 9) return 'Q3';
    return 'Q4';
  };

  // 從可用季度中挑選最接近當季的結帳季（優先當季，否則取索引距離最近者）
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
    const el = $('heqi-unit-select');
    return el && el.value ? el.value.trim() : '全部';
  };

  const setUnitValue = (val) => {
    const el = $('heqi-unit-select');
    if (el && (val === '全部' || val === '隊' || val === '組')) {
      el.value = val;
      syncUnitWidth();
    }
  };

  const getReportTypeValue = () => {
    const el = $('heqi-report-type-select');
    return el && el.value ? el.value.trim() : 'summary';
  };

  const setReportTypeValue = (val) => {
    const el = $('heqi-report-type-select');
    if (el && (val === 'summary' || val === 'detail')) {
      el.value = val;
      syncTypeWidth();
    }
  };

  const formatXieliWithSpace = (rawXieli) => {
    return String(rawXieli || '')
      .replace(/\s*\((?:隊|組)\)\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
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

  // 依據目前選擇的「結帳年度」，同步「結帳日 (季)」（預設選取最接近當季的結帳日）與「和氣組別」（顯示全部和氣）
  const syncFilterOptions = (preserveSelection = true) => {
    const yearSel = $('heqi-year-select');
    const quarterSel = $('heqi-quarter-select');
    const heqiSel = $('heqi-heqi-select');

    const year = yearSel.value.trim();
    const prevQuarter = preserveSelection ? quarterSel.value.trim() : '';
    const prevHeqi = preserveSelection ? heqiSel.value.trim() : '';

    const yearDatasets = allDatasetList.filter(ds => String(ds.year || '2026') === year);

    // 1. 和氣組別：顯示全部和氣（即便該和氣目前無繳款紀錄也保留顯示）
    const heqiSet = new Set(['三民和氣二', '三民和氣一']);
    allDatasetList.forEach(ds => {
      if (ds.heqi) heqiSet.add(String(ds.heqi).trim());
    });
    const allHeqis = Array.from(heqiSet).sort((a, b) => strokeCollator.compare(a, b));
    const validHeqi = allHeqis.includes(prevHeqi) ? prevHeqi : '';

    heqiSel.innerHTML = `<option value="" ${validHeqi ? '' : 'selected'} disabled>請選擇</option>` +
      allHeqis.map(h => `<option value="${escapeHtml(h)}" ${h === validHeqi ? 'selected' : ''}>${escapeHtml(h)}</option>`).join('');

    // 2. 結帳日 (季)：顯示該結帳年度有繳款紀錄的季度（若該年度全無資料則顯示四個結帳日），未指定時預設選取最接近當季的結帳日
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

  // 彙整指定年度、結帳季、和氣組別、組 / 隊（全部 / 隊 / 組）之各協力單位資料
  const buildHeqiGroups = (year, quarterKey, heqi, unit) => {
    const yStr = String(year || '2026').trim();
    const isAllUnit = unit === '全部';
    const targetUnit = unit === '組' ? '組' : '隊';

    const matchedFromData = allDatasetList
      .filter(ds => {
        if (String(ds.year || '2026') !== yStr) return false;
        if (String(ds.heqi || '').trim() !== heqi) return false;
        const dsUnit = String(ds.unit || '組').trim();
        return isAllUnit ? (dsUnit === '隊' || dsUnit === '組') : (dsUnit === targetUnit);
      })
      .sort((a, b) => {
        const cmpXieli = strokeCollator.compare(String(a.xieli || ''), String(b.xieli || ''));
        if (cmpXieli !== 0) return cmpXieli;
        const uA = String(a.unit || '').trim() === '隊' ? 0 : 1;
        const uB = String(b.unit || '').trim() === '隊' ? 0 : 1;
        return uA - uB;
      });

    const groups = matchedFromData.map(ds => {
      const dsUnit = String(ds.unit || '組').trim() === '組' ? '組' : '隊';
      const sortedRows = sortMembersByUnit(ds.rows || [], dsUnit);
      const formattedXieli = formatXieliWithSpace(ds.xieli);
      const groupTitle = `${formattedXieli} (${dsUnit})`;

      let paidPeople = 0;
      let groupAmount = 0;
      let committeePeople = 0;
      let committeeAmount = 0;
      let cichengPeople = 0;
      let cichengAmount = 0;

      const memberRows = sortedRows.map(r => {
        const pays = getPaymentsInQuarter(r, quarterKey);
        const times = pays.length;
        const amount = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
        const hasPaid = times > 0 && amount > 0;

        if (hasPaid) {
          paidPeople += 1;
          groupAmount += amount;
          if (dsUnit === '組') {
            committeePeople += 1;
            committeeAmount += amount;
          } else {
            cichengPeople += 1;
            cichengAmount += amount;
          }
        }

        const memCode = String(r.member || '').trim();
        const chaCode = String(r.charity || '').trim();
        const codes = dsUnit === '隊'
          ? [chaCode, memCode].filter(Boolean)
          : [memCode, chaCode].filter(Boolean);

        return {
          name: String(r.name || '').trim(),
          codes,
          times,
          amount
        };
      });

      return {
        xieliRaw: ds.xieli,
        unit: dsUnit,
        groupTitle,
        paidPeople,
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

  // 渲染「明細」報表（若 targetFilter 有值，僅顯示該協力當隊／當組明細）
  const renderDetailReportHtml = ({ year, quarterKey, heqi, unit, reportData, targetFilter = null }) => {
    const settleTitle = formatSettleDateTitle(year, quarterKey);
    const displayUnitLabel = targetFilter && targetFilter.unit ? targetFilter.unit : unit;
    const fullHeader = `${settleTitle} ${heqi} 和氣區 聯誼活動金收入明細 (${displayUnitLabel})`;
    const allGroups = reportData.groups || [];
    const targetGroups = targetFilter
      ? allGroups.filter(g => g.xieliRaw === targetFilter.xieliRaw && g.unit === targetFilter.unit)
      : allGroups;

    const isAllUnit = !targetFilter && unit === '全部';
    const totalPaidPeople = targetGroups.reduce((s, g) => s + g.paidPeople, 0);
    const totalAllPeople = targetGroups.reduce((s, g) => s + g.totalPeople, 0);
    const totalAllAmount = targetGroups.reduce((s, g) => s + g.groupAmount, 0);
    const teamGroups = targetGroups.filter(g => g.unit === '隊');
    const groupGroups = targetGroups.filter(g => g.unit === '組');
    const teamPaidPeople = teamGroups.reduce((s, g) => s + g.paidPeople, 0);
    const teamAllPeople = teamGroups.reduce((s, g) => s + g.totalPeople, 0);
    const teamPaidAmount = teamGroups.reduce((s, g) => s + g.groupAmount, 0);
    const groupPaidPeople = groupGroups.reduce((s, g) => s + g.paidPeople, 0);
    const groupAllPeople = groupGroups.reduce((s, g) => s + g.totalPeople, 0);
    const groupPaidAmount = groupGroups.reduce((s, g) => s + g.groupAmount, 0);

    const groupTablesHtml = targetGroups.map(g => {
      const visibleMembers = filterPaidOnly
        ? g.memberRows.filter(m => Number(m.amount || 0) > 0)
        : g.memberRows;
      const membersHtml = visibleMembers.length > 0
        ? visibleMembers.map((m, idx) => {
            const codeHtml = m.codes.length > 0
              ? `<span style="font-variant-numeric: tabular-nums;">${m.codes.map(c => escapeHtml(c)).join(' / ')}</span>`
              : '';
            return `
              <tr>
                <td class="c">${idx + 1}</td>
                <td class="l">${escapeHtml(m.name)}</td>
                <td class="c">${codeHtml}</td>
                <td class="r">${m.times}</td>
                <td class="r">${money(m.amount)}</td>
              </tr>
            `;
          }).join('')
        : `<tr><td colspan="5" class="c" style="color:#64748b; padding:16px;">查無繳款金額資料</td></tr>`;
      return `
        <div class="heqi-detail-group-box">
          <div class="heqi-group-subbanner">
            <div class="heqi-group-subbanner-title">${escapeHtml(g.groupTitle)}</div>
            <div class="heqi-group-subbanner-stats">
              <span>繳交人數 / 總人數：<strong>${g.paidPeople} / ${g.totalPeople}</strong></span>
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
              <tbody>
                ${membersHtml}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');

    const backBtnHtml = targetFilter
      ? `<button type="button" class="btn small no-print" id="btn-heqi-back-summary">返回統計</button>`
      : '';

    const detailRightStatsHtml = isAllUnit
      ? `
          <span>(隊) 總金額：<strong>${money(teamPaidAmount)}</strong></span>
          <span class="heqi-title-sep">│</span>
          <span>(組) 總金額：<strong>${money(groupPaidAmount)}</strong></span>
          <span class="heqi-title-sep">│</span>
          <span>合計：<strong class="heqi-total-amt">${money(totalAllAmount)}</strong></span>
        `
      : `
          <span>繳交人數 / 總人數：<strong>${totalPaidPeople} / ${totalAllPeople}</strong></span>
          <span class="heqi-title-sep">│</span>
          <span>合計：<strong class="heqi-total-amt">${money(totalAllAmount)}</strong></span>
        `;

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
          ${backBtnHtml}
        </div>
      </div>

      <div class="heqi-detail-groups-list">
        ${groupTablesHtml}
      </div>
    `;
  };

  // 渲染「統計」報表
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

    const teamGroups = groups.filter(g => g.unit === '隊');
    const groupGroups = groups.filter(g => g.unit === '組');
    const teamPaidPeople = teamGroups.reduce((s, g) => s + g.paidPeople, 0);
    const teamAllPeople = teamGroups.reduce((s, g) => s + g.totalPeople, 0);
    const groupPaidPeople = groupGroups.reduce((s, g) => s + g.paidPeople, 0);
    const groupAllPeople = groupGroups.reduce((s, g) => s + g.totalPeople, 0);
    const singlePaidPeople = groups.reduce((s, g) => s + g.paidPeople, 0);
    const singleAllPeople = groups.reduce((s, g) => s + g.totalPeople, 0);

    if (isAllUnit) {
      const sumCommitteePeople = groups.reduce((s, g) => s + g.committeePeople, 0);
      const sumCommitteeAmt = groups.reduce((s, g) => s + g.committeeAmount, 0);
      const sumCichengPeople = groups.reduce((s, g) => s + g.cichengPeople, 0);
      const sumCichengAmt = groups.reduce((s, g) => s + g.cichengAmount, 0);
      const sumTotalPeople = groups.reduce((s, g) => s + g.paidPeople, 0);
      const sumTotalAmt = groups.reduce((s, g) => s + g.groupAmount, 0);

      const rowsHtml = displayGroups.length > 0
        ? displayGroups.map((g, idx) => `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="l">${escapeHtml(g.groupTitle)}</td>
              <td class="r">${g.committeePeople}</td>
              <td class="r">${money(g.committeeAmount)}</td>
              <td class="r">${g.cichengPeople}</td>
              <td class="r">${money(g.cichengAmount)}</td>
              <td class="r">${g.paidPeople}</td>
              <td class="r">${money(g.groupAmount)}</td>
              <td class="c no-print"><button type="button" class="btn primary small btn-heqi-group-detail" data-idx="${idx}">明細</button></td>
            </tr>
          `).join('')
        : `<tr><td colspan="9" class="c" style="color:#64748b; padding:18px;">查無繳款金額資料</td></tr>`;

      const totalRowHtml = `
        <tr class="heqi-total-row">
          <td></td>
          <td class="c">合計</td>
          <td class="r">${sumCommitteePeople}</td>
          <td class="r">${money(sumCommitteeAmt)}</td>
          <td class="r">${sumCichengPeople}</td>
          <td class="r">${money(sumCichengAmt)}</td>
          <td class="r">${sumTotalPeople}</td>
          <td class="r">${money(sumTotalAmt)}</td>
          <td class="no-print"></td>
        </tr>
      `;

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
              ${totalRowHtml}
            </tbody>
          </table>
        </div>
      `;
    }

    const roleAmountHeader = isGroupUnit ? '委員金額' : '慈誠金額';
    const sumRolePeople = groups.reduce((s, g) => s + (isGroupUnit ? g.committeePeople : g.cichengPeople), 0);
    const sumRoleAmt = groups.reduce((s, g) => s + (isGroupUnit ? g.committeeAmount : g.cichengAmount), 0);
    const sumTotalPeople = groups.reduce((s, g) => s + g.paidPeople, 0);
    const sumTotalAmt = groups.reduce((s, g) => s + g.groupAmount, 0);

    const rowsHtml = displayGroups.length > 0
      ? displayGroups.map((g, idx) => {
          const rolePeople = isGroupUnit ? g.committeePeople : g.cichengPeople;
          const roleAmt = isGroupUnit ? g.committeeAmount : g.cichengAmount;
          return `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="l">${escapeHtml(g.groupTitle)}</td>
              <td class="r">${rolePeople}</td>
              <td class="r">${money(roleAmt)}</td>
              <td class="r">${g.paidPeople}</td>
              <td class="r">${money(g.groupAmount)}</td>
              <td class="c no-print"><button type="button" class="btn primary small btn-heqi-group-detail" data-idx="${idx}">明細</button></td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="7" class="c" style="color:#64748b; padding:18px;">查無繳款金額資料</td></tr>`;

    const totalRowHtml = `
      <tr class="heqi-total-row">
        <td></td>
        <td class="c">合計</td>
        <td class="r">${sumRolePeople}</td>
        <td class="r">${money(sumRoleAmt)}</td>
        <td class="r">${sumTotalPeople}</td>
        <td class="r">${money(sumTotalAmt)}</td>
        <td class="no-print"></td>
      </tr>
    `;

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
          <span>繳交人數 / 總人數：<strong>${singlePaidPeople} / ${singleAllPeople}</strong></span>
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
            ${totalRowHtml}
          </tbody>
        </table>
      </div>
    `;
  };

  const hidePreview = () => {
    drilldownTarget = null;
    const panel = $('heqi-preview-panel');
    const exportBox = $('heqi-export-actions');
    const container = $('heqi-sheet-container');
    if (panel) panel.classList.remove('hidden');
    if (exportBox) exportBox.classList.add('hidden');
    if (container) container.innerHTML = '<div class="empty">請選擇結帳年度、結帳日 (季) 與和氣組別進行查詢</div>';
    document.title = '收入管理｜和氣收入總表';
  };

  const executeQuery = (targetFilter = null) => {
    drilldownTarget = targetFilter && targetFilter.xieliRaw ? targetFilter : null;
    const yearSel = $('heqi-year-select');
    const quarterSel = $('heqi-quarter-select');
    const heqiSel = $('heqi-heqi-select');

    const year = yearSel.value.trim();
    const quarterKey = quarterSel.value.trim();
    const heqi = heqiSel.value.trim();
    const unit = getUnitValue();
    const reportType = getReportTypeValue();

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

    const reportData = buildHeqiGroups(year, quarterKey, heqi, unit);
    if (!reportData.groups.length) {
      hidePreview();
      openAlertModal(`查無「${year} 年度｜${heqi}（${unit}）」的組隊資料！`);
      return;
    }

    const panel = $('heqi-preview-panel');
    const exportBox = $('heqi-export-actions');
    const container = $('heqi-sheet-container');
    const loading = $('table-loading');

    panel.classList.remove('hidden');
    loading.classList.remove('hidden');

    lastQueryContext = { year, quarterKey, heqi, unit, reportType, reportData, targetFilter: drilldownTarget };

    const renderPreviewContent = () => {
      if (!lastQueryContext) return;
      container.innerHTML = lastQueryContext.reportType === 'summary'
        ? renderSummaryReportHtml(lastQueryContext)
        : renderDetailReportHtml(lastQueryContext);

      const paidChk = $('heqi-filter-paid-checkbox');
      if (paidChk) {
        paidChk.addEventListener('change', (e) => {
          filterPaidOnly = Boolean(e.target.checked);
          renderPreviewContent();
        });
      }

      container.querySelectorAll('.btn-heqi-group-detail').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const idx = Number(e.currentTarget.dataset.idx);
          const g = lastSummaryDisplayedGroups[idx];
          if (g) {
            setReportTypeValue('detail');
            executeQuery({ xieliRaw: g.xieliRaw, unit: g.unit });
          }
        });
      });

      const backBtn = $('btn-heqi-back-summary');
      if (backBtn) {
        backBtn.addEventListener('click', () => {
          setReportTypeValue('summary');
          executeQuery(null);
        });
      }
    };

    setTimeout(() => {
      renderPreviewContent();
      exportBox.classList.remove('hidden');
      document.title = `和氣收入總表_${window.CTA.getExportTimestamp()}`;
      loading.classList.add('hidden');
    }, 150);
  };

  const init = async () => {
    const [dataRes, mmRes] = await Promise.all([
      fetchJson('json/data.json'),
      fetchJson('json/member_master.json')
    ]);
    allDatasetList = Array.isArray(dataRes) ? dataRes : [];
    memberMasterList = (mmRes && Array.isArray(mmRes.members)) ? mmRes.members : [];

    // 補齊配偶姓名對照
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
          if ((!sp || sp === '—') && memNo && memberNoToName.has(memNo)) {
            return { ...r, spouseName: memberNoToName.get(memNo) };
          }
          return r;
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

    // 支援網址參數直接預覽
    const params = new URLSearchParams(window.location.search);
    const pYear = params.get('year');
    const pQuarter = params.get('quarter');
    const pHeqi = params.get('heqi');
    const pUnit = params.get('unit');
    const pType = params.get('type');

    if (pYear && [...$('heqi-year-select').options].some(o => o.value === pYear)) {
      $('heqi-year-select').value = pYear;
      syncYearWidth();
    }
    if (pUnit === '全部' || pUnit === '隊' || pUnit === '組') {
      setUnitValue(pUnit);
    }
    syncFilterOptions(false);

    if (pQuarter && [...$('heqi-quarter-select').options].some(o => o.value === pQuarter)) {
      $('heqi-quarter-select').value = pQuarter;
      syncFilterOptions(true);
    }
    if (pHeqi && [...$('heqi-heqi-select').options].some(o => o.value === pHeqi)) {
      $('heqi-heqi-select').value = pHeqi;
      syncFilterOptions(true);
    }
    if (pType === 'detail' || pType === 'summary') {
      setReportTypeValue(pType);
    }
    if ($('heqi-quarter-select').value && $('heqi-heqi-select').value) {
      executeQuery(null);
    }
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

    ['heqi-year-select', 'heqi-quarter-select', 'heqi-heqi-select'].forEach(id => {
      $(id).classList.remove('highlight-error');
    });
    syncYearWidth();
    hidePreview();
  });

  $('btn-heqi-print').addEventListener('click', () => {
    document.title = `和氣收入總表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });

  init();
})();
