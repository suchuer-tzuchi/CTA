(() => {
  'use strict';

  const STORAGE_KEY = 'cta_member_changes_workflow_v1';
  const LEGACY_KEY = 'cta_member_changes_v1';
  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  const {
    cleanTrim, escapeHtml, escapeAttr,
    toHyphenDate, toSlashDate, getTodayDates, getNowMsRecord
  } = window.CTA;

  const getBadgeClass = (status) => {
    const s = cleanTrim(status);
    if (s === '新申請') return 'new-apply';
    if (s === '待審核') return 'pending';
    if (s === '待修正' || s === '退回') return 'revise';
    if (s === '已核可') return 'approved';
    return 'pending';
  };

  const getChangeCategory = (type) => {
    const t = cleanTrim(type);
    if (t === '存歿異動' || t === '往生' || t === '存' || t === '歿') return '存歿異動';
    return '組隊異動';
  };

  const getChangeTypeBadgeHtml = (type) => {
    const t = cleanTrim(type);
    if (t === '轉入') return '<span class="status-badge new-apply">轉入</span>';
    if (t === '轉出' || t === '組隊異動') return '<span class="status-badge remit-wait">轉出</span>';
    if (t === '存' || t === '健在') return '<span class="status-badge approved">健在</span>';
    if (t === '往生' || t === '歿' || t === '存歿異動') return '<span class="status-badge draft">往生</span>';
    return `<span class="status-badge revise">${escapeHtml(t || '組隊異動')}</span>`;
  };

  const formatUnitFull = (heqi, xieli, unit) => {
    const h = cleanTrim(heqi);
    const x = cleanTrim(xieli);
    const u = cleanTrim(unit);
    const base = [h, x].filter(Boolean).join(' - ');
    return u ? `${base} (${u})` : base;
  };

  const resolveFullXieli = (baseDatasets, heqi, unitType, rawTeamName, name, memberNo, charityNo) => {
    const h = cleanTrim(heqi);
    const u = cleanTrim(unitType) || '隊';
    const t = cleanTrim(rawTeamName);

    const foundDs = (baseDatasets || []).find(ds => {
      if (cleanTrim(ds.heqi) !== h) return false;
      if (u && cleanTrim(ds.unit) !== u) return false;
      return (Array.isArray(ds.rows) ? ds.rows : []).some(r =>
        (memberNo && cleanTrim(r.member) === memberNo) ||
        (charityNo && cleanTrim(r.charity) === charityNo) ||
        (name && cleanTrim(r.name) === name)
      );
    });
    if (foundDs && foundDs.xieli) return cleanTrim(foundDs.xieli);

    const sameHeqiDs = (baseDatasets || []).filter(ds => cleanTrim(ds.heqi) === h && (!u || cleanTrim(ds.unit) === u));
    if (t) {
      const suffixMatch = sameHeqiDs.find(ds => cleanTrim(ds.xieli).endsWith(t) || cleanTrim(ds.xieli).includes(t));
      if (suffixMatch && suffixMatch.xieli) return cleanTrim(suffixMatch.xieli);
    }
    if (h === '仁德和氣' && t && !t.includes('互愛')) {
      return `仁愛互愛 ${t}`;
    }
    return t || (sameHeqiDs[0] ? cleanTrim(sameHeqiDs[0].xieli) : '');
  };

  const buildUnitCatalog = (baseDatasets, masterMembers) => {
    // Returns array of { key, heqi, xieli, unit, label }
    const map = new Map();
    const addUnit = (heqi, xieli, unit) => {
      const h = cleanTrim(heqi);
      const x = cleanTrim(xieli);
      const u = cleanTrim(unit) || '隊';
      if (!h || !x) return;
      const key = `${h}|${x}|${u}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          heqi: h,
          xieli: x,
          unit: u,
          label: `${h} - ${x} (${u})`
        });
      }
    };

    (baseDatasets || []).forEach(ds => addUnit(ds.heqi, ds.xieli, ds.unit));
    (masterMembers || []).forEach(m => {
      const u = cleanTrim(m.unitType) || (cleanTrim(m.charity) ? '隊' : '組');
      const fullX = resolveFullXieli(baseDatasets, m.heqi, u, m.teamName, m.name, m.member, m.charity);
      addUnit(m.heqi, fullX, u);
    });

    return Array.from(map.values()).sort((a, b) =>
      strokeCollator.compare(a.heqi, b.heqi) ||
      strokeCollator.compare(a.xieli, b.xieli) ||
      strokeCollator.compare(a.unit, b.unit)
    );
  };

  const buildUnifiedMemberDirectory = (baseDatasets, masterMembers) => {
    const dir = [];
    const seen = new Set();
    const pushUnique = (item) => {
      const key = `${item.name}|${item.member}|${item.charity}|${item.unitType}|${item.heqi}|${item.xieli}`;
      if (seen.has(key)) return;
      seen.add(key);
      dir.push(item);
    };

    (masterMembers || []).forEach(m => {
      const name = cleanTrim(m.name);
      const member = cleanTrim(m.member);
      const charity = cleanTrim(m.charity);
      const unitType = cleanTrim(m.unitType) || (charity ? '隊' : '組');
      const heqi = cleanTrim(m.heqi);
      const xieli = resolveFullXieli(baseDatasets, heqi, unitType, m.teamName, name, member, charity);
      pushUnique({
        name,
        dharmaName: cleanTrim(m.dharmaName) || '—',
        member,
        charity,
        unitType,
        alive: cleanTrim(m.alive) || '存',
        heqi,
        xieli,
        teamName: formatUnitFull(heqi, xieli, unitType)
      });
    });

    (baseDatasets || []).forEach(ds => {
      const heqi = cleanTrim(ds.heqi);
      const xieli = cleanTrim(ds.xieli);
      const unitType = cleanTrim(ds.unit) || '隊';
      (Array.isArray(ds.rows) ? ds.rows : []).forEach(r => {
        const name = cleanTrim(r.name);
        const member = cleanTrim(r.member);
        const charity = cleanTrim(r.charity);
        if (!name || (!member && !charity)) return;
        pushUnique({
          name,
          dharmaName: cleanTrim(r.dharmaName) || '—',
          member,
          charity,
          unitType,
          heqi,
          xieli,
          teamName: formatUnitFull(heqi, xieli, unitType)
        });
      });
    });

    return dir;
  };

  const seedInitialApplications = (baseDatasets, directory) => {
    const apps = [];
    let autoId = 2000;

    // Seed approved historical records from data.json changeLogs (deduplicating paired transfer logs by id)
    const seenSeedIds = new Set();
    (baseDatasets || []).forEach(ds => {
      const logs = Array.isArray(ds.changeLogs) ? ds.changeLogs : [];
      logs.forEach(log => {
        const logIdNum = Number(log.id);
        if (logIdNum && seenSeedIds.has(logIdNum)) return;
        if (logIdNum) seenSeedIds.add(logIdNum);
        const rawCode = cleanTrim(log.code);
        const name = cleanTrim(log.name);
        const unit = cleanTrim(ds.unit) || '隊';
        const heqi = cleanTrim(ds.heqi);
        const xieli = cleanTrim(ds.xieli);
        const matched = directory.find(m =>
          (rawCode && (m.member === rawCode || m.charity === rawCode) && (!name || m.name === name)) ||
          (name && m.name === name && m.unitType === unit)
        );
        const memberNo = matched ? matched.member : (unit === '組' ? rawCode : '');
        const charityNo = matched ? matched.charity : (unit === '隊' ? rawCode : '');
        const cType = (() => {
          const st = cleanTrim(log.status) || '';
          return st === '資料警示' ? '其他' : (st === '新增' ? '新加入' : st);
        })();
        if (!cType || cType === '新加入') return;

        // For 轉入 / 轉出 seed records, populate counterpart unit (same unitType: 隊轉隊 / 組轉組)
        let fromHeqi = heqi, fromXieli = xieli, toHeqi = heqi, toXieli = xieli;
        if (cType === '轉入') {
          fromHeqi = heqi === '三民和氣二' ? '三民和氣一' : '永康和氣';
          fromXieli = fromHeqi === '三民和氣一' ? '互愛一 協力一' : '大灣互愛 東灣協力';
        } else if (cType === '轉出') {
          toHeqi = '三民和氣一';
          toXieli = '互愛一 協力一';
        }
        const mainH = cType === '轉出' ? toHeqi : toHeqi;
        const mainX = cType === '轉出' ? toXieli : toXieli;

        apps.push({
          id: Number(log.id) || autoId++,
          year: String(ds.year || '2026'),
          changeType: cType,
          unit,
          heqi,
          xieli,
          fromHeqi,
          fromXieli,
          toHeqi,
          toXieli,
          effectiveDate: toSlashDate(log.time || '2026/01/15'),
          applyDate: toSlashDate(log.time || '2026/01/15'),
          reviewDate: toSlashDate(log.time || '2026/01/16'),
          name,
          dharmaName: matched ? matched.dharmaName : '—',
          code: rawCode || memberNo || charityNo,
          member: memberNo,
          charity: charityNo,
          detail: cleanTrim(log.detail),
          status: '已核可',
          applicant: '蘇2',
          reviewer: '王4',
          rejectReason: ''
        });
      });
    });

    // Add realistic pending / draft / revise sample applications so 申請編輯 & 異動作業 have immediate test cases
    apps.unshift(
      {
        id: 9101,
        year: '2026',
        changeType: '轉出',
        unit: '隊',
        heqi: '三民和氣二',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣二',
        fromXieli: '互愛一 協力一',
        toHeqi: '三民和氣一',
        toXieli: '互愛一 協力二',
        requestedDate: '2026/12/01',
        effectiveDate: '',
        applyDate: '2026/12/01',
        reviewDate: '',
        name: '慈濟人16',
        dharmaName: '—',
        code: '06818',
        member: '16717',
        charity: '06818',
        detail: '因工作調動申請由 三民和氣二 - 互愛一 協力一 (隊) 轉出至 三民和氣一 - 互愛一 協力二 (隊)',
        status: '待審核',
        applicant: '蘇2',
        reviewer: '',
        rejectReason: ''
      },
      {
        id: 9102,
        year: '2026',
        changeType: '轉出',
        unit: '組',
        heqi: '三民和氣一',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣一',
        fromXieli: '互愛一 協力一',
        toHeqi: '三民和氣二',
        toXieli: '互愛一 協力一',
        requestedDate: '2026/12/02',
        effectiveDate: '',
        applyDate: '2026/12/02',
        reviewDate: '',
        name: '王2',
        dharmaName: '慈慧',
        code: '05412',
        member: '05412',
        charity: '03125',
        detail: '隨同修申請由 三民和氣一 - 互愛一 協力一 (組) 轉出至 三民和氣二 - 互愛一 協力一 (組)，待對方確認轉入',
        status: '待審核',
        applicant: '蘇2',
        reviewer: '',
        rejectReason: ''
      },
      {
        id: 9103,
        year: '2026',
        changeType: '轉出',
        unit: '隊',
        heqi: '三民和氣二',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣二',
        fromXieli: '互愛一 協力一',
        toHeqi: '仁德和氣',
        toXieli: '仁愛互愛 一甲協力',
        requestedDate: '2026/12/03',
        effectiveDate: '',
        applyDate: '2026/12/03',
        reviewDate: '2026/12/04',
        name: '慈濟人23',
        dharmaName: '濟明',
        code: '04125',
        member: '',
        charity: '04125',
        detail: '申請由 三民和氣二 - 互愛一 協力一 (隊) 轉出至 仁德和氣 - 仁愛互愛 一甲協力 (隊)',
        status: '待修正',
        applicant: '蘇2',
        reviewer: '王4',
        rejectReason: '轉入協力組別有誤，請確認為「仁愛互愛 仁中協力」後重新送審。'
      }
    );

    return apps;
  };

  // Expand an approved transfer record into paired (轉出 + 轉入) rows for 異動查詢 & 聯誼金收款表
  const expandApprovedRecordsForDisplay = (approvedApps) => {
    const rows = [];
    (approvedApps || []).forEach(app => {
      if (app.status !== '已核可') return;
      if (app.autoGenerated) return;
      if (app.changeType === '轉出' || app.changeType === '轉入') {
        const outH = cleanTrim(app.fromHeqi || app.heqi);
        const outX = cleanTrim(app.fromXieli || app.xieli);
        const inH = cleanTrim(app.toHeqi || app.heqi);
        const inX = cleanTrim(app.toXieli || app.xieli);
        const inUnitStr = formatUnitFull(inH, inX, app.unit);
        const outUnitStr = formatUnitFull(outH, outX, app.unit);
        const rawNote = cleanTrim(app.detail);
        const prefixNote = rawNote && !rawNote.includes('轉出至') && !rawNote.includes('轉入') ? `${rawNote}，` : '';

        if (outH) {
          rows.push({
            ...app,
            displayId: `${app.id}-out`,
            displayType: '轉出',
            displayHeqi: outH,
            displayXieli: outX,
            counterpartUnit: inUnitStr,
            displayDetail: app.detailOut || `${prefixNote}由 ${outUnitStr} 轉出至 ${inUnitStr}`
          });
        }
        if (inH) {
          rows.push({
            ...app,
            displayId: `${app.id}-in`,
            displayType: '轉入',
            displayHeqi: inH,
            displayXieli: inX,
            counterpartUnit: outUnitStr,
            displayDetail: app.detailIn || `${prefixNote}自 ${outUnitStr} 轉入 ${inUnitStr}`
          });
        }
      } else {
        rows.push({
          ...app,
          displayId: `${app.id}-single`,
          displayType: app.changeType,
          displayHeqi: app.heqi,
          displayXieli: app.xieli,
          counterpartUnit: '—',
          displayDetail: app.detail
        });
      }
    });
    return rows;
  };

  // Sync approved records to legacy key so group_collection_sheet.html reflects approved changes automatically
  const syncApprovedToLegacyCollectionSheet = (applications) => {
    const expanded = expandApprovedRecordsForDisplay(applications);
    const legacyRecords = expanded.map((r, i) => ({
      id: Number(r.id) * 10 + (r.displayType === '轉入' ? 2 : 1) + i,
      year: r.year,
      heqi: r.displayHeqi,
      xieli: r.displayXieli,
      unit: r.unit,
      status: r.displayType,
      time: r.effectiveDate,
      name: r.name,
      code: r.code || r.member || r.charity,
      member: r.member,
      charity: r.charity,
      detail: r.displayDetail
    }));
    window.CTA.safeSetStorage(LEGACY_KEY, { records: legacyRecords });
  };

  // Apply approved change directly to the simulated DB roster (state.dbDatasets & state.dbMembers)
  const applyApprovedChangeToDatabase = (state, app) => {
    if (!state || !app || app.dbApplied) return;
    const year = String(app.year || '2026');
    const unit = cleanTrim(app.unit) || '隊';
    const cType = cleanTrim(app.changeType);

    const findOrCreateDataset = (heqi, xieli, unitType) => {
      let ds = state.dbDatasets.find(d =>
        String(d.year) === year &&
        cleanTrim(d.heqi) === cleanTrim(heqi) &&
        cleanTrim(d.xieli) === cleanTrim(xieli) &&
        cleanTrim(d.unit) === cleanTrim(unitType)
      );
      if (!ds) {
        ds = {
          year,
          heqi: cleanTrim(heqi),
          xieli: cleanTrim(xieli),
          unit: cleanTrim(unitType),
          submitted: false,
          rows: []
        };
        state.dbDatasets.push(ds);
      }
      if (!Array.isArray(ds.rows)) ds.rows = [];
      return ds;
    };

    const matchPersonRow = (r) =>
      (app.member && cleanTrim(r.member) === app.member && cleanTrim(r.name) === app.name) ||
      (app.charity && cleanTrim(r.charity) === app.charity && cleanTrim(r.name) === app.name) ||
      (cleanTrim(r.name) === app.name && (!app.code || cleanTrim(r.member) === app.code || cleanTrim(r.charity) === app.code));

    if (cType === '轉出' || cType === '轉入') {
      const fromDs = findOrCreateDataset(app.fromHeqi, app.fromXieli, unit);
      const toDs = findOrCreateDataset(app.toHeqi, app.toXieli, unit);

      // 審核通過後，原申請單本身直接由「轉出」更新為「轉入」（不額外新增重複紀錄）
      if (cType === '轉出' && app.toHeqi && app.toXieli) {
        app.changeType = '轉入';
        app.heqi = cleanTrim(app.toHeqi);
        app.xieli = cleanTrim(app.toXieli);
      }
      let movedRow = null;
      const idx = fromDs.rows.findIndex(matchPersonRow);
      if (idx !== -1) {
        [movedRow] = fromDs.rows.splice(idx, 1);
      }
      const existsInTo = toDs.rows.some(matchPersonRow);
      if (!existsInTo) {
        const nextId = toDs.rows.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
        toDs.rows.push(movedRow ? { ...movedRow, id: nextId } : {
          id: nextId,
          name: app.name,
          member: app.member || '',
          charity: app.charity || '',
          paid: 0,
          certYear: '2010',
          dharmaName: app.dharmaName || '—',
          alive: '存',
          spouseId: '—',
          spouseName: '—',
          spouseDharma: '—',
          spouseAlive: '—',
          payments: [],
          year
        });
      }
      // Update master directory unit
      state.dbMembers.forEach(m => {
        if (m.name === app.name && m.unitType === unit &&
            ((app.member && m.member === app.member) || (app.charity && m.charity === app.charity))) {
          m.heqi = cleanTrim(app.toHeqi);
          m.xieli = cleanTrim(app.toXieli);
          m.teamName = formatUnitFull(m.heqi, m.xieli, unit);
        }
      });
    } else if (cType === '新加入') {
      const targetDs = findOrCreateDataset(app.toHeqi || app.heqi, app.toXieli || app.xieli, unit);
      if (!targetDs.rows.some(matchPersonRow)) {
        const nextId = targetDs.rows.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
        targetDs.rows.push({
          id: nextId,
          name: app.name,
          member: app.member || '',
          charity: app.charity || '',
          paid: 0,
          certYear: year,
          dharmaName: app.dharmaName || '—',
          alive: '存',
          spouseId: '—',
          spouseName: '—',
          spouseDharma: '—',
          spouseAlive: '—',
          payments: [],
          year
        });
      }
    } else if (cType === '往生' || cType === '存歿異動' || cType === '存' || cType === '歿') {
      const nextAlive = cleanTrim(app.aliveStatus) || (cType === '存' ? '存' : '歿');
      const targetDs = findOrCreateDataset(app.heqi, app.xieli, unit);
      const row = targetDs.rows.find(matchPersonRow);
      if (row) {
        row.alive = nextAlive;
        row.remark = app.detail || (nextAlive === '歿' ? `已於 ${app.effectiveDate} 往生` : `存歿狀態更新為「存」`);
      }
      state.dbMembers.forEach(m => {
        if (m.name === app.name && m.unitType === unit &&
            ((app.member && m.member === app.member) || (app.charity && m.charity === app.charity))) {
          m.alive = nextAlive;
        }
      });
    }

    app.dbApplied = true;
  };

  let cachedState = null;

  const loadWorkflowState = async (forceReload = false) => {
    if (cachedState && !forceReload) return cachedState;

    const [dataRes, masterRes] = await Promise.all([
      window.CTA.fetchJson('json/data.json'),
      window.CTA.fetchJson('json/member_master.json')
    ]);
    const baseDatasets = Array.isArray(dataRes) ? dataRes : [];
    const masterMembers = (masterRes && Array.isArray(masterRes.members)) ? masterRes.members : [];
    const directory = buildUnifiedMemberDirectory(baseDatasets, masterMembers);
    const unitCatalog = buildUnitCatalog(baseDatasets, masterMembers);

    let stored = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.applications)) {
          stored = parsed;
        }
      }
    } catch (_) {}

    if (stored) {
      stored.applications = stored.applications.filter(a => a && !a.autoGenerated);
      stored.applications.forEach(a => {
        if (a && a.status === '新申請') a.status = '待審核';
      });
      cachedState = {
        applications: stored.applications,
        dbDatasets: Array.isArray(stored.dbDatasets) ? stored.dbDatasets : JSON.parse(JSON.stringify(baseDatasets)),
        dbMembers: Array.isArray(stored.dbMembers) ? stored.dbMembers : directory,
        unitCatalog
      };
    } else {
      const initialApps = seedInitialApplications(baseDatasets, directory);
      cachedState = {
        applications: initialApps,
        dbDatasets: JSON.parse(JSON.stringify(baseDatasets)),
        dbMembers: directory,
        unitCatalog
      };
      initialApps.filter(a => a.status === '已核可').forEach(a => applyApprovedChangeToDatabase(cachedState, a));
      saveWorkflowState(cachedState);
    }

    syncApprovedToLegacyCollectionSheet(cachedState.applications);
    return cachedState;
  };

  const saveWorkflowState = (state) => {
    if (!state) return;
    cachedState = state;
    window.CTA.safeSetStorage(STORAGE_KEY, {
      applications: state.applications,
      dbDatasets: state.dbDatasets,
      dbMembers: state.dbMembers
    });
    syncApprovedToLegacyCollectionSheet(state.applications);
  };

  window.CTA.MemberChangesWorkflow = {
    STORAGE_KEY,
    getBadgeClass,
    getChangeCategory,
    getChangeTypeBadgeHtml,
    formatUnitFull,
    buildUnitCatalog,
    expandApprovedRecordsForDisplay,
    applyApprovedChangeToDatabase,
    loadWorkflowState,
    saveWorkflowState
  };
})();
