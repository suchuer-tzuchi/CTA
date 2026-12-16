(() => {
  'use strict';

  const esc = (s) => (window.CTA && window.CTA.escapeHtml ? window.CTA.escapeHtml(s) : String(s || ''));

  let allDatasetList = [];
  let heqiOptionsList = [];
  let baseContext = {
    year: '2026',
    heqi: '',
    unit: '隊'
  };
  let renderedSheets = [];

  // Title format: 2026年 - 三民和氣二 - 互愛一 協力一 (隊)
  const formatSheetTitle = (year, heqi, xieli, unit) => {
    const y = String(year || '2026').trim();
    const h = String(heqi || '').trim();
    const x = String(xieli || '').trim();
    const u = String(unit || '組').trim();
    return x ? `${y}年 - ${h} - ${x} (${u})` : `${y}年 - ${h} (${u})`;
  };

  const sortRowsByUnit = (rows, unit) => window.CTA.sortMembersByUnit(rows, unit);

  const getManagedChangeLogs = (year, heqi, xieli, unit) => {
    const yStr = String(year || '2026').trim();
    const hStr = String(heqi || '').trim();
    const xStr = String(xieli || '').trim();
    const uStr = String(unit || '隊').trim();

    try {
      const wfRaw = localStorage.getItem('cta_member_changes_workflow_v4');
      if (wfRaw) {
        const wfParsed = JSON.parse(wfRaw);
        if (wfParsed && Array.isArray(wfParsed.applications)) {
          const matched = [];
          wfParsed.applications.forEach(app => {
            if (app.status !== '已核可') return;
            if (String(app.year || '2026') !== yStr) return;
            if (String(app.unit || '隊').trim() !== uStr) return;

            const cType = String(app.changeType || '').trim();
            const codeVal = String(app.code || app.member || app.charity || '').trim();
            if (cType === '轉出' || cType === '轉入') {
              const outH = String(app.fromHeqi || app.heqi || '').trim();
              const outX = String(app.fromXieli || app.xieli || '').trim();
              const inH = String(app.toHeqi || app.heqi || '').trim();
              const inX = String(app.toXieli || app.xieli || '').trim();
              const inUnitLabel = [inH, inX].filter(Boolean).join(' - ') + (uStr ? ` (${uStr})` : '');
              const outUnitLabel = [outH, outX].filter(Boolean).join(' - ') + (uStr ? ` (${uStr})` : '');

              const rawNote = String(app.detail || '').trim();
              const prefixNote = rawNote && !rawNote.includes('轉出至') && !rawNote.includes('轉入') ? `${rawNote}，` : '';

              if (outH === hStr && (!xStr || outX === xStr)) {
                matched.push({
                  status: '轉出',
                  time: app.requestedDate || app.effectiveDate || '',
                  name: app.name || '',
                  code: codeVal,
                  detail: app.detailOut || `${prefixNote}轉出至 ${inUnitLabel}`
                });
              }
              if (inH === hStr && (!xStr || inX === xStr)) {
                matched.push({
                  status: '轉入',
                  time: app.requestedDate || app.effectiveDate || '',
                  name: app.name || '',
                  code: codeVal,
                  detail: app.detailIn || `${prefixNote}自 ${outUnitLabel} 轉入`
                });
              }
            } else {
              const appH = String(app.heqi || '').trim();
              const appX = String(app.xieli || '').trim();
              if (appH === hStr && (!xStr || appX === xStr)) {
                matched.push({
                  status: cType,
                  time: app.requestedDate || app.effectiveDate || '',
                  name: app.name || '',
                  code: codeVal,
                  detail: app.detail || ''
                });
              }
            }
          });
          return matched.sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
        }
      }
    } catch (_) {}

    try {
      const raw = localStorage.getItem('cta_member_changes_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.records)) {
          return parsed.records
            .filter(r =>
              String(r.year || '2026') === yStr &&
              String(r.heqi || '').trim() === hStr &&
              String(r.xieli || '').trim() === xStr &&
              String(r.unit || '隊').trim() === uStr
            )
            .sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
        }
      }
    } catch (_) {}
    return null;
  };

  const buildSheetsForSelection = (year, heqi, unit) => {
    const targetUnit = unit === '隊' ? '隊' : '組';
    const matchedList = allDatasetList
      .filter(item =>
        String(item.year || '2026') === String(year) &&
        item.heqi === heqi &&
        (item.unit || '組') === targetUnit
      )
      .sort((a, b) => window.CTA.compareStroke(String(a.xieli || ''), String(b.xieli || '')));

    if (matchedList.length === 0) {
      const fallbackLogs = getManagedChangeLogs(year, heqi, '', targetUnit) || [];
      return [{
        year: String(year),
        heqi,
        xieli: '',
        unit: targetUnit,
        title: formatSheetTitle(year, heqi, '', targetUnit),
        rows: [],
        changeLogs: fallbackLogs
      }];
    }

    return matchedList.map(item => {
      const managedLogs = getManagedChangeLogs(item.year || year, item.heqi, item.xieli, targetUnit);
      return {
        year: String(item.year || year),
        heqi: item.heqi,
        xieli: item.xieli,
        unit: targetUnit,
        title: formatSheetTitle(item.year || year, item.heqi, item.xieli, targetUnit),
        rows: sortRowsByUnit((Array.isArray(item.rows) ? item.rows : []).filter(r => String(r && r.alive || '').trim() !== '歿' && !(r && r.transferredOut) && !window.CTA.isMemberInactive(r)), targetUnit),
        changeLogs: managedLogs !== null ? managedLogs : (Array.isArray(item.changeLogs) ? item.changeLogs : [])
      };
    });
  };

  const buildSingleSheetHtml = (sheet, idx) => {
    const isTeam = sheet.unit === '隊';
    const minRows = sheet.rows.length + 2;
    const bodyHtml = [];

    for (let i = 0; i < minRows; i++) {
      const r = sheet.rows[i];
      if (isTeam) {
        if (r) {
          const spouseName = (r.spouseName && r.spouseName !== '—') ? r.spouseName : '';
          bodyHtml.push(`
            <tr>
              <td class="c">${i + 1}</td>
              <td class="c">${esc(r.charity || '')}</td>
              <td class="c">${esc(r.member || '')}</td>
              <td class="l">${esc(r.name || '')}</td>
              <td class="l">${esc(spouseName)}</td>
              <td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td>
              <td></td>
              <td></td>
            </tr>
          `);
        } else {
          bodyHtml.push(`
            <tr class="blank-row">
              <td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td>
            </tr>
          `);
        }
      } else {
        // 組收款表：僅有 序 | 委員編號 | 委員姓名
        if (r) {
          bodyHtml.push(`
            <tr>
              <td class="c">${i + 1}</td>
              <td class="c">${esc(r.member || '')}</td>
              <td class="l">${esc(r.name || '')}</td>
              <td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td>
              <td></td>
              <td></td>
            </tr>
          `);
        } else {
          bodyHtml.push(`
            <tr class="blank-row">
              <td>&nbsp;</td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td>
            </tr>
          `);
        }
      }
    }

    const colgroupHtml = isTeam
      ? `
          <colgroup>
            <col class="col-seq">
            <col class="col-id1">
            <col class="col-id2">
            <col class="col-name1">
            <col class="col-name2">
            <col class="col-pay">
            <col class="col-m"><col class="col-m"><col class="col-m"><col class="col-m">
            <col class="col-m"><col class="col-m"><col class="col-m"><col class="col-m">
            <col class="col-m"><col class="col-m"><col class="col-m"><col class="col-m">
            <col class="col-sub">
            <col class="col-method">
            <col class="col-payno">
          </colgroup>
        `
      : `
          <colgroup>
            <col class="u-s-55386770">
            <col class="u-s-16c513ae">
            <col class="u-s-2bb8645a">
            <col class="u-s-61b9235d">
            <col class="u-s-43d7e827"><col class="u-s-43d7e827"><col class="u-s-43d7e827"><col class="u-s-43d7e827">
            <col class="u-s-43d7e827"><col class="u-s-43d7e827"><col class="u-s-43d7e827"><col class="u-s-43d7e827">
            <col class="u-s-43d7e827"><col class="u-s-43d7e827"><col class="u-s-43d7e827"><col class="u-s-43d7e827">
            <col class="u-s-c6287576">
            <col class="u-s-b4f3afc3">
            <col class="u-s-b4f3afc3">
          </colgroup>
        `;

    const theadHtml = isTeam
      ? `
          <thead>
            <tr>
              <th>序</th>
              <th>慈誠編號</th>
              <th>委員編號</th>
              <th>慈誠姓名</th>
              <th>同修姓名</th>
              <th>收款金額</th>
              <th>1月</th><th>2月</th><th>3月</th><th>4月</th>
              <th>5月</th><th>6月</th><th>7月</th><th>8月</th>
              <th>9月</th><th>10月</th><th>11月</th><th>12月</th>
              <th>小計</th>
              <th>繳款方式</th>
              <th>收據編號</th>
            </tr>
          </thead>
        `
      : `
          <thead>
            <tr>
              <th>序</th>
              <th>委員編號</th>
              <th>委員姓名</th>
              <th>收款金額</th>
              <th>1月</th><th>2月</th><th>3月</th><th>4月</th>
              <th>5月</th><th>6月</th><th>7月</th><th>8月</th>
              <th>9月</th><th>10月</th><th>11月</th><th>12月</th>
              <th>小計</th>
              <th>繳款方式</th>
              <th>收據編號</th>
            </tr>
          </thead>
        `;

    const summaryTotalColspan = isTeam ? 4 : 2;
    const summaryLabelColspan = 2;

    return `
      <div class="sheet-wrap" data-sheet-idx="${idx}">
        <div class="sheet-header-banner">
          <div class="sheet-header-left">
            <span class="sheet-main-title">聯誼金收款表</span>
            <span class="sheet-title-sep">│</span>
            <h1 class="sheet-title">${esc(sheet.title)}</h1>
          </div>
        </div>

        <div class="gcs-table-scroll">
          <table class="sheet-table">
            ${colgroupHtml}
            ${theadHtml}
            <tbody>${bodyHtml.join('')}</tbody>
          </table>

          <table class="summary-table">
            ${colgroupHtml}
            <tbody>
              <tr>
                <td colspan="${summaryTotalColspan}" rowspan="4" class="c">合計</td>
                <td colspan="${summaryLabelColspan}" class="c">人數</td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td>
              </tr>
              <tr>
                <td colspan="${summaryLabelColspan}" class="c">300 元</td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td>
              </tr>
              <tr>
                <td colspan="${summaryLabelColspan}" class="c">人數</td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td>
              </tr>
              <tr>
                <td colspan="${summaryLabelColspan}" class="c">200 元</td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td>
              </tr>
            </tbody>
          </table>
        </div>

        ${(() => {
          const logs = Array.isArray(sheet.changeLogs) ? sheet.changeLogs : [];
          const contentHtml = logs.length > 0
            ? `<ul class="sheet-notes-list">${logs.map(log => {
                const rawStatus = String(log.status || '').trim();
                const status = esc(rawStatus === '新增' ? '新加入' : rawStatus);
                const time = esc(log.time || '');
                const name = esc(log.name || '');
                const code = esc(log.code || '');
                const detail = esc(log.detail || '');
                const codePart = code ? `（編號：${code}）` : '';
                const subjectPart = name ? `${name}${codePart}` : '';
                const bodyPart = subjectPart && detail ? `${subjectPart}，${detail}` : (subjectPart || detail);
                return `<li><strong>【${status}】</strong>${time}${bodyPart ? ` － ${bodyPart}` : ''}</li>`;
              }).join('')}</ul>`
            : `<div class="sheet-notes-empty">本單位近期無新加入、轉入、轉出、往生或其他資料異動事項。</div>`;
          return `
            <table class="sheet-notes-table">
              <thead>
                <tr><th class="l">資料異動與注意事項</th></tr>
              </thead>
              <tbody>
                <tr><td class="notes-body-cell">${contentHtml}</td></tr>
              </tbody>
            </table>
          `;
        })()}
      </div>
    `;
  };

  const hidePreviewPanel = () => {
    renderedSheets = [];
    const panel = document.getElementById('gcs-preview-panel');
    const exportBox = document.getElementById('export-actions');
    const container = document.getElementById('sheets-container');
    if (panel) panel.classList.add('hidden');
    if (exportBox) exportBox.classList.add('hidden');
    if (container) container.innerHTML = '';
    document.title = '收入管理｜聯誼金收款表';
  };

  const syncLatestDbDatasets = () => {
    try {
      const updated = window.CTA.getLatestDatasets(allDatasetList);
      if (Array.isArray(updated) && updated.length > 0) {
        allDatasetList = updated;
      }
    } catch (_) {}
  };

  const renderSheets = () => {
    syncLatestDbDatasets();
    const { year, heqi, unit } = baseContext;
    const panel = document.getElementById('gcs-preview-panel');
    const exportBox = document.getElementById('export-actions');
    const container = document.getElementById('sheets-container');

    if (!heqi || !unit) {
      hidePreviewPanel();
      return;
    }

    const sheets = buildSheetsForSelection(year, heqi, unit);
    const hasData = sheets.some(s =>
      (Array.isArray(s.rows) && s.rows.length > 0) ||
      (Array.isArray(s.changeLogs) && s.changeLogs.length > 0)
    );
    if (!hasData) {
      hidePreviewPanel();
      if (window.CTA && typeof window.CTA.alert === 'function') {
        window.CTA.alert(`查無「${heqi}（${unit}）」的收款表名單資料！`);
      } else {
        alert(`查無「${heqi}（${unit}）」的收款表名單資料！`);
      }
      return;
    }

    renderedSheets = sheets;
    document.title = `聯誼金收款表_${window.CTA.getExportTimestamp()}`;
    container.innerHTML = renderedSheets
      .map((s, idx) => buildSingleSheetHtml(s, idx))
      .join('');
    if (panel) panel.classList.remove('hidden');
    if (exportBox) exportBox.classList.remove('hidden');
  };

  let syncHeqiWidth = () => {};
  let syncUnitWidth = () => {};

  const init = async () => {
    const params = new URLSearchParams(window.location.search);
    const paramYear = params.get('year') || '';
    const paramHeqi = params.get('heqi') || '';
    const paramUnit = params.get('unit') || '';
    const hasExplicitParams = Boolean(paramHeqi && paramUnit);

    let sessionPayload = null;
    try {
      const raw = sessionStorage.getItem('cta_group_collection_sheet');
      if (raw) {
        sessionPayload = JSON.parse(raw);
      }
    } catch (_) {}

    let memberMasterList = [];
    try {
      const [list, mmData] = await Promise.all([
        window.CTA.fetchJson('json/data.json'),
        window.CTA.fetchJson('json/member_master.json')
      ]);
      allDatasetList = window.CTA.extractIncomeDatasets(list);
      if (window.CTA && window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.loadWorkflowState === 'function') {
        const wfState = await window.CTA.MemberChangesWorkflow.loadWorkflowState();
        if (wfState && Array.isArray(wfState.dbDatasets) && wfState.dbDatasets.length > 0) {
          allDatasetList = wfState.dbDatasets;
        }
      }
      
      memberMasterList = Array.isArray(mmData.members) ? mmData.members : [];
    } catch (_) {
      allDatasetList = [];
    }

    const groupMemberNoToName = new Map();
    const teamMemberNoToName = new Map();
    memberMasterList.forEach(m => {
      const memNo = String(m.member || '').trim();
      const nm = String(m.name || '').trim();
      if (!memNo || !nm) return;
      if (m.unitType === '組' && !groupMemberNoToName.has(memNo)) groupMemberNoToName.set(memNo, nm);
      if (m.unitType === '隊' && !teamMemberNoToName.has(memNo)) teamMemberNoToName.set(memNo, nm);
    });
    allDatasetList.forEach(ds => {
      const u = ds.unit || '組';
      (ds.rows || []).forEach(r => {
        const memNo = String(r.member || '').trim();
        const nm = String(r.name || '').trim();
        if (!memNo || !nm) return;
        if (u === '組' && !groupMemberNoToName.has(memNo)) groupMemberNoToName.set(memNo, nm);
        if (u === '隊' && !teamMemberNoToName.has(memNo)) teamMemberNoToName.set(memNo, nm);
      });
    });
    allDatasetList.forEach(ds => {
      const u = ds.unit || '組';
      if (Array.isArray(ds.rows)) {
        ds.rows = ds.rows.map(r => {
          const sp = String(r.spouseName || '').trim();
          const memNo = String(r.member || '').trim();
          const lookupMap = u === '隊' ? groupMemberNoToName : teamMemberNoToName;
          if ((!sp || sp === '—') && memNo && lookupMap.has(memNo)) {
            return { ...r, spouseName: lookupMap.get(memNo) };
          }
          return r;
        });
      }
    });

    const heqiSet = new Set();
    if (sessionPayload && Array.isArray(sessionPayload.heqiOptions)) {
      sessionPayload.heqiOptions.forEach(h => { if (h) heqiSet.add(String(h).trim()); });
    }
    allDatasetList.forEach(item => {
      if (item.heqi) heqiSet.add(String(item.heqi).trim());
    });
    const compareHeqiOrder = (window.CTA && window.CTA.ReportHelper && window.CTA.ReportHelper.compareHeqiByRegionAndStroke)
      ? (a, b) => window.CTA.ReportHelper.compareHeqiByRegionAndStroke(a, b)
      : (a, b) => window.CTA.compareStroke(a, b);
    heqiOptionsList = Array.from(heqiSet).sort(compareHeqiOrder);

    const heqiSelect = document.getElementById('heqi-select');
    heqiSelect.innerHTML = `<option value="" selected disabled>請選擇</option>` +
      heqiOptionsList.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join('');

    const unitSelect = document.getElementById('unit-select');
    unitSelect.value = '隊';

    if (window.CTA && typeof window.CTA.bindSelectAutoWidth === 'function') {
      syncHeqiWidth = window.CTA.bindSelectAutoWidth('heqi-select');
      syncUnitWidth = window.CTA.bindSelectAutoWidth('unit-select', { minWidth: 120, extraPadding: 52 });
    }

    const resolvedYear = paramYear || (sessionPayload && sessionPayload.year) || '2026';

    if (hasExplicitParams && heqiOptionsList.includes(paramHeqi) && (paramUnit === '組' || paramUnit === '隊')) {
      heqiSelect.value = paramHeqi;
      unitSelect.value = paramUnit;
      syncHeqiWidth();
      syncUnitWidth();
      baseContext = { year: resolvedYear, heqi: paramHeqi, unit: paramUnit };
      renderSheets();
    } else {
      unitSelect.value = '隊';
      syncHeqiWidth();
      syncUnitWidth();
      baseContext = { year: resolvedYear, heqi: '', unit: '隊' };
      hidePreviewPanel();
    }
  };

  document.getElementById('heqi-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
  });

  document.getElementById('unit-select').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
  });

  document.getElementById('btn-confirm-sheet').addEventListener('click', () => {
    const heqiSelect = document.getElementById('heqi-select');
    const unitSelect = document.getElementById('unit-select');
    const heqiVal = heqiSelect.value.trim();
    const unitVal = unitSelect.value.trim();

    heqiSelect.classList.remove('highlight-error');
    unitSelect.classList.remove('highlight-error');

    let firstInvalid = null;
    if (!heqiVal) {
      heqiSelect.classList.add('highlight-error');
      firstInvalid = firstInvalid || heqiSelect;
    }
    if (!unitVal) {
      unitSelect.classList.add('highlight-error');
      firstInvalid = firstInvalid || unitSelect;
    }
    if (firstInvalid) {
      firstInvalid.focus();
      if (window.CTA && typeof window.CTA.alert === 'function') {
        window.CTA.alert('請先選擇「合心和氣」與「單位」！');
      }
      return;
    }

    baseContext.heqi = heqiVal;
    baseContext.unit = unitVal;
    renderSheets();
  });

  document.getElementById('btn-reset-sheet').addEventListener('click', () => {
    const heqiSelect = document.getElementById('heqi-select');
    const unitSelect = document.getElementById('unit-select');
    heqiSelect.value = '';
    unitSelect.value = '隊';
    heqiSelect.classList.remove('highlight-error');
    unitSelect.classList.remove('highlight-error');
    syncHeqiWidth();
    syncUnitWidth();
    baseContext.heqi = '';
    baseContext.unit = '隊';
    hidePreviewPanel();
  });

  const ensureXlsxExporterLoaded = () => new Promise((resolve) => {
    if (window.CTA && typeof window.CTA.exportStyledXlsx === 'function') {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src*="xlsx_export.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.CTA && window.CTA.exportStyledXlsx)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const sc = document.createElement('script');
    const ver = (window.CTA && window.CTA.ASSET_VERSION) || '1963';
    sc.src = `js/xlsx_export.js?v=${ver}`;
    sc.onload = () => resolve(Boolean(window.CTA && window.CTA.exportStyledXlsx));
    sc.onerror = () => resolve(false);
    document.head.appendChild(sc);
  });

  const exportGroupCollectionXlsx = async () => {
    if (!renderedSheets || renderedSheets.length === 0) return;
    const ready = await ensureXlsxExporterLoaded();
    if (!ready || typeof window.CTA.exportStyledXlsx !== 'function') return;

    const isTeam = baseContext.unit === '隊';
    const headers = isTeam
      ? ['協力組隊別', '序', '慈誠編號', '委員編號', '慈誠姓名', '同修姓名', '收款金額', '1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月', '小計', '繳款方式', '收據編號']
      : ['協力組隊別', '序', '委員編號', '委員姓名', '收款金額', '1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月', '小計', '繳款方式', '收據編號'];

    const xlsxRows = [];
    renderedSheets.forEach(sheet => {
      const unitLabel = sheet.xieli ? `${sheet.xieli} (${sheet.unit})` : `${sheet.heqi} (${sheet.unit})`;
      const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
      rows.forEach((r, idx) => {
        if (isTeam) {
          const spouseName = (r.spouseName && r.spouseName !== '—') ? r.spouseName : '';
          xlsxRows.push({
            type: 'data',
            cells: [
              { v: unitLabel, fmt: 'text' },
              { v: idx + 1, fmt: 'int' },
              { v: r.charity || '', fmt: 'text' },
              { v: r.member || '', fmt: 'text' },
              { v: r.name || '', fmt: 'text' },
              { v: spouseName, fmt: 'text' },
              '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''
            ]
          });
        } else {
          xlsxRows.push({
            type: 'data',
            cells: [
              { v: unitLabel, fmt: 'text' },
              { v: idx + 1, fmt: 'int' },
              { v: r.member || '', fmt: 'text' },
              { v: r.name || '', fmt: 'text' },
              '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''
            ]
          });
        }
      });
    });

    const colWidths = isTeam
      ? [22, 6, 12, 12, 14, 14, 12, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 12, 12, 14]
      : [22, 6, 12, 14, 12, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 12, 12, 14];

    window.CTA.exportStyledXlsx({
      filename: `聯誼金收款表_${window.CTA.getExportTimestamp()}.xlsx`,
      sheetName: '聯誼金收款表',
      titleText: `聯誼金收款表｜${baseContext.year}年 - ${baseContext.heqi} (${baseContext.unit})`,
      headers,
      rows: xlsxRows,
      colWidths,
      footerNote: '註：名單已排除往生、轉出及停用人員。'
    });
  };

  const ensureGroupSheetExcelButton = () => {
    const printBtn = document.getElementById('btn-print-pdf');
    if (printBtn && printBtn.parentElement && !document.getElementById('btn-export-excel')) {
      const excelBtn = document.createElement('button');
      excelBtn.type = 'button';
      excelBtn.id = 'btn-export-excel';
      excelBtn.className = 'btn';
      excelBtn.textContent = '匯出 Excel';
      excelBtn.addEventListener('click', exportGroupCollectionXlsx);
      printBtn.parentElement.insertBefore(excelBtn, printBtn);
    }
  };
  ensureGroupSheetExcelButton();

  document.getElementById('btn-print-pdf').addEventListener('click', () => {
    document.title = `聯誼金收款表_${window.CTA.getExportTimestamp()}`;
    window.print();
  });



  const refreshIfActive = () => {
    syncLatestDbDatasets();
    if (baseContext.heqi && baseContext.unit && renderedSheets.length > 0) {
      renderSheets();
    }
  };

  window.addEventListener('storage', (e) => {
    if (!e.key || e.key === 'cta_member_changes_workflow_v4' || e.key === 'cta_member_changes_v1') {
      refreshIfActive();
    }
  });
  window.addEventListener('focus', refreshIfActive);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshIfActive();
  });

  init();
})();
