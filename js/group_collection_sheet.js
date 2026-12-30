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
    const y = String(year || new Date().getFullYear()).trim();
    const h = String(heqi || '').trim();
    const x = String(xieli || '').trim();
    const u = String(unit || '組').trim();
    return x ? `${y}年 - ${h} - ${x} (${u})` : `${y}年 - ${h} (${u})`;
  };

  const sortRowsByUnit = (rows, unit) => window.CTA.sortMembersByUnit(rows, unit);

  const formatMemberCodeLabel = (memberNo, charityNo, fallbackCode) => {
    const m = String(memberNo || '').trim();
    const c = String(charityNo || '').trim();
    const fb = String(fallbackCode || '').trim();
    if (m && c) return `委員號 / 慈誠號：${m} / ${c}`;
    if (m) return `委員號：${m}`;
    if (c) return `慈誠號：${c}`;
    if (fb) return `編號：${fb}`;
    return '';
  };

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
            const codeVal = formatMemberCodeLabel(app.member, app.charity, app.code);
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
                  detail: app.detailOut || `${prefixNote}轉出至：${inUnitLabel}`
                });
              }
              if (inH === hStr && (!xStr || inX === xStr)) {
                matched.push({
                  status: '轉入',
                  time: app.requestedDate || app.effectiveDate || '',
                  name: app.name || '',
                  code: codeVal,
                  detail: app.detailIn || `${prefixNote}自：${outUnitLabel} 轉入`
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
        rows: sortRowsByUnit((Array.isArray(item.rows) ? item.rows : []).filter(r => {
          const y = item.year || year;
          const alive = window.CTA.getMemberAliveStatusForYear ? window.CTA.getMemberAliveStatusForYear(r, y).alive : '存';
          const tSt = window.CTA.getMemberTransferStatusForYear ? window.CTA.getMemberTransferStatusForYear(r, y, { heqi: item.heqi, xieli: item.xieli, unit: targetUnit }) : { isOut: false };
          const inact = window.CTA.getMemberInactiveStatusForYear ? window.CTA.getMemberInactiveStatusForYear(r, y) : false;
          return alive !== '歿' && !tSt.isOut && !inact;
        }), targetUnit),
        changeLogs: (() => {
          const baseLogs = managedLogs !== null ? managedLogs : (Array.isArray(item.changeLogs) ? item.changeLogs : []);
          const y = item.year || year;
          const loggedNames = new Set(baseLogs.filter(l => l && (l.status === '停用' || l.status === '停用異動')).map(l => String(l.name || '').trim()));
          const extraInactiveLogs = (Array.isArray(item.rows) ? item.rows : [])
            .filter(r => {
              const inact = window.CTA.getMemberInactiveStatusForYear ? window.CTA.getMemberInactiveStatusForYear(r, y) : false;
              const nm = String(r && r.name || '').trim();
              return inact && nm && !loggedNames.has(nm);
            })
            .map(r => ({
              status: '停用',
              time: '',
              name: String(r.name || '').trim(),
              code: formatMemberCodeLabel(r.member, r.charity, r.code),
              detail: '停用（名單已排除）'
            }));
          return [...baseLogs, ...extraInactiveLogs];
        })()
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
          const hasActiveSpouse = window.CTA.hasSharedCommitteeSpouse ? window.CTA.hasSharedCommitteeSpouse(r) : false;
          const spouseName = (hasActiveSpouse && r.spouseName && r.spouseName !== '—') ? r.spouseName : '';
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
                <td colspan="${summaryTotalColspan}" rowspan="2" class="c">合計</td>
                <td colspan="${summaryLabelColspan}" class="c">人數</td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td><td></td>
                <td></td><td></td><td></td>
              </tr>
              <tr>
                <td colspan="${summaryLabelColspan}" class="c">${(() => { const st = (window.CTA && typeof window.CTA.getFellowshipFeeStatus === 'function') ? window.CTA.getFellowshipFeeStatus(sheet.year) : { ok: false, amount: null, message: '資料異常：無法讀取聯誼金設定' }; return st.ok ? `${Number(st.amount)} 元` : `<span style="color:#dc2626;font-weight:700;" title="${esc(st.message)}">資料異常</span>`; })()}</td>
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
                const status = esc(rawStatus === '新增' ? '新加入' : (rawStatus === '停用異動' ? '停用' : rawStatus));
                const time = esc(log.time || '');
                const name = esc(log.name || '');
                const code = esc(log.code || '');
                const detail = esc(log.detail || '');
                const codePart = code ? `（${code}）` : '';
                const subjectPart = name ? `${name}${codePart}` : '';
                const bodyPart = subjectPart && detail ? `${subjectPart}，${detail}` : (subjectPart || detail);
                return `<li><strong>【${status}】</strong>${time}${bodyPart ? (time ? ` － ${bodyPart}` : ` ${bodyPart}`) : ''}</li>`;
              }).join('')}</ul>`
            : `<div class="sheet-notes-empty">本單位近期無新加入、轉入、轉出、往生、停用或其他資料異動事項。</div>`;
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
          const hasActiveSpouse = window.CTA.hasSharedCommitteeSpouse ? window.CTA.hasSharedCommitteeSpouse(r) : false;
          if (hasActiveSpouse && (!sp || sp === '—') && memNo && lookupMap.has(memNo)) {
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

    const resolvedYear = String(new Date().getFullYear());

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

  // =========================================================================
  // 專屬多工作表 Excel (.xlsx) 匯出引擎（不依賴共用 xlsx_export.js）
  // 每個協力組隊獨立一張工作表，完整對齊網頁/PDF 版面與合併儲存格
  // =========================================================================
  const xmlEsc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

  const colIdxToLetter = (idx) => {
    let n = idx + 1;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  };

  const crc32 = (u8) => {
    let crc = 0xffffffff;
    for (let i = 0; i < u8.length; i++) {
      crc ^= u8[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  const buildZipBlob = (entries) => {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    entries.forEach(({ name, content }) => {
      const nameBytes = enc.encode(name);
      const dataBytes = content instanceof Uint8Array ? content : enc.encode(content);
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 bytes + name)
      const lfh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lfh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true);      // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x21, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lfh.set(nameBytes, 30);

      localParts.push(lfh, dataBytes);

      // Central directory header (46 bytes + name)
      const cdh = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cdh.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cdh.set(nameBytes, 46);

      centralParts.push(cdh);
      offset += lfh.length + dataBytes.length;
    });

    const cdOffset = offset;
    let cdSize = 0;
    centralParts.forEach(p => { cdSize += p.length; });

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, cdOffset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  };

  // Styles index:
  // 0: default
  // 1: title banner (bold 14pt, #EAF2F8 bg, left/center, border)
  // 2: table header (bold 10pt, #D9E2EC bg, center, thin border)
  // 3: data center (10pt, center, thin border)
  // 4: data left (10pt, left, thin border)
  // 5: data empty / blank input cell (10pt, center, thin border)
  // 6: summary label (bold 10pt, #F4F6F8 bg, center, thin border)
  // 7: notes header (bold 10pt, #F4F6F8 bg, left, thin border)
  // 8: notes body (10pt, left, center, wrapText, thin border)
  // 9: footnote (9pt, #555555, left, no border)
  const buildCollectionStylesXml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="5">
    <font><sz val="10"/><color rgb="FF1F2937"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="13"/><color rgb="FF0F3D5E"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="10"/><color rgb="FF1F2937"/><name val="Microsoft JhengHei"/></font>
    <font><sz val="9"/><color rgb="FF555555"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="11"/><color rgb="FF1F2937"/><name val="Microsoft JhengHei"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF2F8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD9E2EC"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF4F6F8"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="thin"><color rgb="FF94A3B8"/></top>
      <bottom style="thin"><color rgb="FF94A3B8"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
  </cellXfs>
</styleSheet>`;

  const makeSafeSheetName = (rawName, usedNames) => {
    // Excel sheet name rules: max 31 chars, disallow : \ / ? * [ ]
    let base = String(rawName || '工作表').replace(/[:\\/?*\[\]]/g, '_').trim();
    if (!base) base = '工作表';
    if (base.length > 28) base = base.slice(0, 28);
    let name = base;
    let counter = 2;
    while (usedNames.has(name)) {
      const suffix = `_${counter}`;
      name = base.slice(0, 31 - suffix.length) + suffix;
      counter++;
    }
    usedNames.add(name);
    return name;
  };

  const buildSingleWorksheetXml = (sheet) => {
    const isTeam = sheet.unit === '隊';
    const headers = isTeam
      ? ['序', '慈誠編號', '委員編號', '慈誠姓名', '同修姓名', '收款金額', '1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月', '小計', '繳款方式', '收據編號']
      : ['序', '委員編號', '委員姓名', '收款金額', '1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月', '小計', '繳款方式', '收據編號'];
    const colWidths = isTeam
      ? [6, 12, 12, 13, 13, 11, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 11, 11, 13]
      : [6, 12, 13, 11, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 11, 11, 13];
    const totalCols = headers.length;
    const lastColLetter = colIdxToLetter(totalCols - 1);

    const rowsXml = [];
    const merges = [];
    let rIdx = 1;

    const makeTextCell = (col, row, text, style) =>
      `<c r="${colIdxToLetter(col)}${row}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(text)}</t></is></c>`;
    const makeNumCell = (col, row, num, style) =>
      `<c r="${colIdxToLetter(col)}${row}" s="${style}"><v>${Number(num)}</v></c>`;
    const makeEmptyCell = (col, row, style) =>
      `<c r="${colIdxToLetter(col)}${row}" s="${style}"/>`;

    // Row 1: Title Banner
    const titleCells = [makeTextCell(0, rIdx, `聯誼金收款表 │ ${sheet.title}`, 1)];
    for (let c = 1; c < totalCols; c++) titleCells.push(makeEmptyCell(c, rIdx, 1));
    rowsXml.push(`<row r="${rIdx}" ht="32" customHeight="1">${titleCells.join('')}</row>`);
    merges.push(`A${rIdx}:${lastColLetter}${rIdx}`);
    rIdx++;

    // Row 2: Column Headers
    const headerCells = headers.map((h, c) => makeTextCell(c, rIdx, h, 2));
    rowsXml.push(`<row r="${rIdx}" ht="28" customHeight="1">${headerCells.join('')}</row>`);
    rIdx++;

    // Member Data Rows
    const memberRows = Array.isArray(sheet.rows) ? sheet.rows : [];
    memberRows.forEach((m, idx) => {
      const cells = [];
      if (isTeam) {
        const hasActiveSpouse = window.CTA.hasSharedCommitteeSpouse ? window.CTA.hasSharedCommitteeSpouse(m) : false;
        const spouseName = (hasActiveSpouse && m.spouseName && m.spouseName !== '—') ? m.spouseName : '';
        cells.push(makeNumCell(0, rIdx, idx + 1, 3));
        cells.push(makeTextCell(1, rIdx, m.charity || '', 3));
        cells.push(makeTextCell(2, rIdx, m.member || '', 3));
        cells.push(makeTextCell(3, rIdx, m.name || '', 4));
        cells.push(makeTextCell(4, rIdx, spouseName, 4));
        for (let c = 5; c < totalCols; c++) cells.push(makeEmptyCell(c, rIdx, 5));
      } else {
        cells.push(makeNumCell(0, rIdx, idx + 1, 3));
        cells.push(makeTextCell(1, rIdx, m.member || '', 3));
        cells.push(makeTextCell(2, rIdx, m.name || '', 4));
        for (let c = 3; c < totalCols; c++) cells.push(makeEmptyCell(c, rIdx, 5));
      }
      rowsXml.push(`<row r="${rIdx}" ht="24" customHeight="1">${cells.join('')}</row>`);
      rIdx++;
    });

    // 2 Blank rows for handwritten entries
    for (let b = 0; b < 2; b++) {
      const cells = [];
      for (let c = 0; c < totalCols; c++) cells.push(makeEmptyCell(c, rIdx, 5));
      rowsXml.push(`<row r="${rIdx}" ht="24" customHeight="1">${cells.join('')}</row>`);
      rIdx++;
    }

    // Summary block (2 rows): 合計 merged vertically across 2 rows & horizontally across totalSpan cols
    const totalSpan = isTeam ? 4 : 2;
    const labelStartCol = totalSpan;
    const labelEndCol = totalSpan + 1;
    const summaryStartRow = rIdx;
    const summaryEndRow = rIdx + 1;
    const feeSt = (window.CTA && typeof window.CTA.getFellowshipFeeStatus === 'function') ? window.CTA.getFellowshipFeeStatus(sheet.year) : { ok: false, amount: null };
    const feeLabel = feeSt.ok ? `${Number(feeSt.amount)} 元` : '資料異常';
    const summaryLabels = ['人數', feeLabel];

    summaryLabels.forEach((lbl, sIdx) => {
      const cells = [];
      for (let c = 0; c < totalSpan; c++) {
        cells.push(sIdx === 0 && c === 0 ? makeTextCell(c, rIdx, '合計', 6) : makeEmptyCell(c, rIdx, 6));
      }
      cells.push(makeTextCell(labelStartCol, rIdx, lbl, 6));
      cells.push(makeEmptyCell(labelEndCol, rIdx, 6));
      for (let c = labelEndCol + 1; c < totalCols; c++) cells.push(makeEmptyCell(c, rIdx, 5));
      rowsXml.push(`<row r="${rIdx}" ht="22" customHeight="1">${cells.join('')}</row>`);
      merges.push(`${colIdxToLetter(labelStartCol)}${rIdx}:${colIdxToLetter(labelEndCol)}${rIdx}`);
      rIdx++;
    });
    merges.push(`A${summaryStartRow}:${colIdxToLetter(totalSpan - 1)}${summaryEndRow}`);

    // Spacer row before notes
    rowsXml.push(`<row r="${rIdx}" ht="8" customHeight="1"/>`);
    rIdx++;

    // 資料異動與注意事項 Header
    const noteHdrCells = [makeTextCell(0, rIdx, '資料異動與注意事項', 7)];
    for (let c = 1; c < totalCols; c++) noteHdrCells.push(makeEmptyCell(c, rIdx, 7));
    rowsXml.push(`<row r="${rIdx}" ht="24" customHeight="1">${noteHdrCells.join('')}</row>`);
    merges.push(`A${rIdx}:${lastColLetter}${rIdx}`);
    rIdx++;

    // 資料異動與注意事項 Body
    const logs = Array.isArray(sheet.changeLogs) ? sheet.changeLogs : [];
    const noteLines = logs.length > 0
      ? logs.map(log => {
          const rawStatus = String(log.status || '').trim();
          const status = rawStatus === '新增' ? '新加入' : (rawStatus === '停用異動' ? '停用' : rawStatus);
          const time = String(log.time || '').trim();
          const name = String(log.name || '').trim();
          const code = String(log.code || '').trim();
          const detail = String(log.detail || '').trim();
          const codePart = code ? `（${code}）` : '';
          const subjectPart = name ? `${name}${codePart}` : '';
          const bodyPart = subjectPart && detail ? `${subjectPart}，${detail}` : (subjectPart || detail);
          return `• 【${status}】${time}${bodyPart ? (time ? ` － ${bodyPart}` : ` ${bodyPart}`) : ''}`;
        })
      : ['本單位近期無新加入、轉入、轉出、往生、停用或其他資料異動事項。'];

    const noteBodyText = noteLines.join('\n');
    const noteHeight = Math.max(28, noteLines.length * 20 + 10);
    const noteBodyCells = [makeTextCell(0, rIdx, noteBodyText, 8)];
    for (let c = 1; c < totalCols; c++) noteBodyCells.push(makeEmptyCell(c, rIdx, 8));
    rowsXml.push(`<row r="${rIdx}" ht="${noteHeight}" customHeight="1">${noteBodyCells.join('')}</row>`);
    merges.push(`A${rIdx}:${lastColLetter}${rIdx}`);
    rIdx++;

    // Footer note
    const footCells = [makeTextCell(0, rIdx, '註：名單已排除往生、轉出及停用人員。', 9)];
    rowsXml.push(`<row r="${rIdx}" ht="18" customHeight="1">${footCells.join('')}</row>`);
    merges.push(`A${rIdx}:${lastColLetter}${rIdx}`);

    const colsXml = `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
    const mergeXml = merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  ${colsXml}
  <sheetData>${rowsXml.join('')}</sheetData>
  ${mergeXml}
  <pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.15" footer="0.15"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
  };

  const exportGroupCollectionXlsx = async () => {
    if (!renderedSheets || renderedSheets.length === 0) return;

    const usedNames = new Set();
    const sheetEntries = renderedSheets.map((sheet, idx) => {
      const rawTabName = sheet.xieli
        ? `${sheet.xieli}(${sheet.unit})`
        : `${sheet.heqi}(${sheet.unit})`;
      return {
        idx: idx + 1,
        rId: `rId${idx + 1}`,
        name: makeSafeSheetName(rawTabName, usedNames),
        xml: buildSingleWorksheetXml(sheet)
      };
    });

    const stylesRId = `rId${sheetEntries.length + 1}`;
    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetEntries.map(s => `<Override PartName="/xl/worksheets/sheet${s.idx}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheetEntries.map(s => `<sheet name="${xmlEsc(s.name)}" sheetId="${s.idx}" r:id="${s.rId}"/>`).join('\n    ')}
  </sheets>
</workbook>`;

    const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheetEntries.map(s => `<Relationship Id="${s.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.idx}.xml"/>`).join('\n  ')}
  <Relationship Id="${stylesRId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const entries = [
      { name: '[Content_Types].xml', content: contentTypesXml },
      { name: '_rels/.rels', content: rootRelsXml },
      { name: 'xl/workbook.xml', content: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
      { name: 'xl/styles.xml', content: buildCollectionStylesXml() },
      ...sheetEntries.map(s => ({ name: `xl/worksheets/sheet${s.idx}.xml`, content: s.xml }))
    ];

    const blob = buildZipBlob(entries);
    const filename = `聯誼金收款表_${window.CTA.getExportTimestamp()}.xlsx`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    if (!e.key || e.key === 'cta_member_changes_workflow_v4' || e.key === 'cta_fellowship_fee_settings_v5' || e.key === 'cta_fellowship_fee_test_delay_ms') {
      refreshIfActive();
    }
  });
  window.addEventListener('focus', refreshIfActive);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshIfActive();
  });

  init();

if (window.CTA && typeof window.CTA.ensureFellowshipFeeSeedLoaded === 'function') {
  window.CTA.ensureFellowshipFeeSeedLoaded().then(() => {
    try {
      if (localStorage.getItem('cta_fellowship_fee_settings_v5') === null) {
        if (typeof refreshIfActive === 'function') refreshIfActive();
      }
    } catch (_) {}
  });
}
})();
