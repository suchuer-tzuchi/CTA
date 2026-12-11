(() => {
  'use strict';

  const STORAGE_KEY = 'cta_member_changes_workflow_v4';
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
    if (t === '其他異動' || t === '其他') return '其他異動';
    if (t === '存歿異動' || t === '往生' || t === '存' || t === '歿') return '存歿異動';
    return '組隊異動';
  };

  const getChangeTypeBadgeHtml = (type) => {
    const t = cleanTrim(type);
    if (t === '轉入') return '<span class="status-badge new-apply">轉入</span>';
    if (t === '轉出' || t === '組隊異動') return '<span class="status-badge remit-wait">轉出</span>';
    if (t === '存' || t === '健在') return '<span class="status-badge approved">健在</span>';
    if (t === '往生' || t === '歿' || t === '存歿異動') return '<span class="status-badge draft">往生</span>';
    if (t === '其他異動' || t === '其他') return '<span class="status-badge pending">其他異動</span>';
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
      const key = `${item.name}|${item.member}|${item.charity}|${item.unitType}`;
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

  const seedInitialApplications = () => {
    return [
      // ==================== 待審核 / 待修正（作業日 = 填表日；申請日 = 想要異動日；審核日 = 管理員審核日） ====================
      {
        id: 9101,
        year: '2026',
        changeCategory: '組隊異動',
        changeType: '轉出',
        unit: '隊',
        heqi: '三民和氣二',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣二',
        fromXieli: '互愛一 協力一',
        toHeqi: '三民和氣一',
        toXieli: '互愛一 協力二',
        applyDate: '2026/12/01',
        requestedDate: '2026/12/15',
        effectiveDate: '',
        reviewDate: '',
        name: '慈濟人16',
        dharmaName: '—',
        code: '06818',
        member: '16717',
        charity: '06818',
        detail: '因工作調動',
        status: '待審核',
        applicant: '蘇2',
        reviewer: '',
        rejectReason: ''
      },
      {
        id: 9102,
        year: '2026',
        changeCategory: '組隊異動',
        changeType: '轉出',
        unit: '組',
        heqi: '三民和氣一',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣一',
        fromXieli: '互愛一 協力一',
        toHeqi: '三民和氣二',
        toXieli: '互愛一 協力一',
        applyDate: '2026/12/02',
        requestedDate: '2026/12/20',
        effectiveDate: '',
        reviewDate: '',
        name: '王2',
        dharmaName: '慈慧',
        code: '05412',
        member: '05412',
        charity: '24343',
        detail: '隨同修轉入',
        status: '待審核',
        applicant: '蘇2',
        reviewer: '',
        rejectReason: ''
      },
      {
        id: 9103,
        year: '2026',
        changeCategory: '組隊異動',
        changeType: '轉出',
        unit: '隊',
        heqi: '三民和氣二',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣二',
        fromXieli: '互愛一 協力一',
        toHeqi: '仁德和氣',
        toXieli: '仁愛互愛 一甲協力',
        applyDate: '2026/12/03',
        requestedDate: '2026/12/10',
        effectiveDate: '',
        reviewDate: '',
        rejectTime: '2026/12/05 14:30',
        name: '慈濟人17',
        dharmaName: '—',
        code: '06889',
        member: '',
        charity: '06889',
        detail: '因職務調整申請轉組',
        status: '待修正',
        applicant: '蘇2',
        reviewer: '王4',
        rejectReason: '轉入協力組別有誤，請確認為「仁愛互愛 仁中協力」後重新送審。'
      },

      // ==================== 已核可（作業日 / 申請日 / 審核日 明確錯開，真正異動日以「申請日」為準） ====================
      {
        id: 3049,
        year: '2026',
        changeCategory: '存歿異動',
        changeType: '往生',
        aliveStatus: '歿',
        prevAlive: '存',
        unit: '組',
        heqi: '三民和氣二',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣二',
        fromXieli: '互愛一 協力一',
        toHeqi: '',
        toXieli: '',
        applyDate: '2026/07/10',
        requestedDate: '2026/07/12',
        effectiveDate: '2026/07/12',
        reviewDate: '2026/07/15',
        name: '慈濟人30',
        dharmaName: '慈安',
        code: '01982',
        member: '01982',
        charity: '',
        detail: '已於 2026/07/12 往生，自 8 月起停止收款',
        status: '已核可',
        applicant: '蘇2',
        reviewer: '王4',
        rejectReason: ''
      },
      {
        id: 7274,
        year: '2026',
        changeCategory: '組隊異動',
        changeType: '轉出',
        unit: '隊',
        heqi: '三民和氣二',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣二',
        fromXieli: '互愛一 協力一',
        toHeqi: '三民和氣一',
        toXieli: '互愛一 協力一',
        applyDate: '2026/05/05',
        requestedDate: '2026/05/08',
        effectiveDate: '2026/05/08',
        reviewDate: '2026/05/11',
        name: '慈濟人22',
        dharmaName: '濟宏',
        code: '11890',
        member: '',
        charity: '11890',
        detail: '因戶籍遷移',
        status: '已核可',
        applicant: '蘇2',
        reviewer: '王4',
        rejectReason: ''
      },
      {
        id: 4101,
        year: '2026',
        changeCategory: '組隊異動',
        changeType: '轉出',
        unit: '隊',
        heqi: '永康和氣',
        xieli: '大灣互愛 東灣協力',
        fromHeqi: '永康和氣',
        fromXieli: '大灣互愛 東灣協力',
        toHeqi: '三民和氣一',
        toXieli: '互愛一 協力一',
        applyDate: '2026/04/10',
        requestedDate: '2026/04/12',
        effectiveDate: '2026/04/12',
        reviewDate: '2026/04/15',
        name: '李1',
        dharmaName: '濟明',
        code: '24343',
        member: '05412',
        charity: '24343',
        detail: '夫妻同修',
        status: '已核可',
        applicant: '蘇2',
        reviewer: '王4',
        rejectReason: ''
      },
      {
        id: 8509,
        year: '2026',
        changeCategory: '組隊異動',
        changeType: '轉出',
        unit: '組',
        heqi: '三民和氣一',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣一',
        fromXieli: '互愛一 協力一',
        toHeqi: '三民和氣二',
        toXieli: '互愛一 協力一',
        applyDate: '2026/03/08',
        requestedDate: '2026/03/10',
        effectiveDate: '2026/03/10',
        reviewDate: '2026/03/13',
        name: '慈濟人8',
        dharmaName: '—',
        code: '08495',
        member: '08495',
        charity: '',
        detail: '因工作調動',
        status: '已核可',
        applicant: '蘇2',
        reviewer: '王4',
        rejectReason: ''
      }
    ];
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
            displayDetail: app.detailOut || `${prefixNote}轉出至 ${inUnitStr}`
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
            displayDetail: app.detailIn || `${prefixNote}自 ${outUnitStr} 轉入`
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
      time: r.requestedDate || r.effectiveDate,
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
      const toDs = findOrCreateDataset(app.toHeqi, app.toXieli, unit);

      // 原申請單本身一律維持「轉出」（僅在檢視表單與聯誼金收款表／異動查詢的「轉入」列顯示轉入）
      if (cType === '轉入') {
        app.changeType = '轉出';
      }
      if (app.fromHeqi && app.fromXieli) {
        app.heqi = cleanTrim(app.fromHeqi);
        app.xieli = cleanTrim(app.fromXieli);
      }
      let movedRow = null;
      state.dbDatasets.forEach(ds => {
        if (cleanTrim(ds.unit) !== unit) return;
        if (cleanTrim(ds.heqi) === cleanTrim(app.toHeqi) && cleanTrim(ds.xieli) === cleanTrim(app.toXieli)) return;
        if (!Array.isArray(ds.rows)) return;
        for (let i = ds.rows.length - 1; i >= 0; i--) {
          if (matchPersonRow(ds.rows[i])) {
            const [removed] = ds.rows.splice(i, 1);
            if (!movedRow && String(ds.year) === year) movedRow = removed;
          }
        }
      });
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
      const idx = targetDs.rows.findIndex(matchPersonRow);
      if (nextAlive === '歿') {
        if (idx !== -1) {
          targetDs.rows[idx].alive = '歿';
          targetDs.rows[idx].deceasedDate = app.requestedDate || app.effectiveDate || '';
          if (app.detail) targetDs.rows[idx].remark = app.detail;
        }
      } else {
        if (idx !== -1) {
          targetDs.rows[idx].alive = '存';
          targetDs.rows[idx].deceasedDate = '';
          targetDs.rows[idx].remark = app.detail || '存歿狀態更新為「存」';
        } else {
          const nextId = targetDs.rows.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
          targetDs.rows.push({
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
    const baseDatasets = window.CTA.extractIncomeDatasets(dataRes);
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
        if (!a) return;
        if (a.status === '新申請') a.status = '待審核';
        if (a.status === '待修正') {
          if (!a.rejectTime && a.reviewDate) a.rejectTime = a.reviewDate;
          a.reviewDate = '';
        }
        if (a.changeType === '轉入') {
          a.changeType = '轉出';
          if (a.fromHeqi && a.fromXieli) {
            a.heqi = cleanTrim(a.fromHeqi);
            a.xieli = cleanTrim(a.fromXieli);
          }
        }
      });
      const cleanedDbDatasets = Array.isArray(stored.dbDatasets) ? stored.dbDatasets : JSON.parse(JSON.stringify(baseDatasets));
      // 若舊快取曾將往生者從名冊移除，從 baseDatasets 還原其歷史帳務列並標記 alive='歿'，確保歷史報表與對帳完整
      baseDatasets.forEach(bDs => {
        const tDs = cleanedDbDatasets.find(d =>
          String(d.year) === String(bDs.year) &&
          cleanTrim(d.heqi) === cleanTrim(bDs.heqi) &&
          cleanTrim(d.xieli) === cleanTrim(bDs.xieli) &&
          cleanTrim(d.unit) === cleanTrim(bDs.unit)
        );
        if (!tDs || !Array.isArray(tDs.rows)) return;
        (bDs.rows || []).forEach(bRow => {
          const exists = tDs.rows.some(r =>
            (bRow.member && cleanTrim(r.member) === cleanTrim(bRow.member) && cleanTrim(r.name) === cleanTrim(bRow.name)) ||
            (bRow.charity && cleanTrim(r.charity) === cleanTrim(bRow.charity) && cleanTrim(r.name) === cleanTrim(bRow.name))
          );
          if (!exists) {
            const restored = JSON.parse(JSON.stringify(bRow));
            restored.alive = '歿';
            tDs.rows.push(restored);
          }
        });
      });
      stored.applications.filter(a => a && a.status === '已核可' && !a.autoGenerated).forEach(app => {
        const cType = cleanTrim(app.changeType);
        if (cType === '往生' || cType === '存歿異動' || cType === '存' || cType === '歿') {
          const nextAlive = cleanTrim(app.aliveStatus) || (cType === '存' ? '存' : '歿');
          cleanedDbDatasets.forEach(ds => {
            if (cleanTrim(ds.unit) !== cleanTrim(app.unit || '隊')) return;
            (ds.rows || []).forEach(r => {
              const hit = (app.member && cleanTrim(r.member) === cleanTrim(app.member) && cleanTrim(r.name) === cleanTrim(app.name)) ||
                          (app.charity && cleanTrim(r.charity) === cleanTrim(app.charity) && cleanTrim(r.name) === cleanTrim(app.name));
              if (hit) {
                r.alive = nextAlive;
                if (nextAlive === '歿') r.deceasedDate = app.requestedDate || app.effectiveDate || '';
              }
            });
          });
        }
      });
      cachedState = {
        applications: stored.applications,
        dbDatasets: cleanedDbDatasets,
        dbMembers: Array.isArray(stored.dbMembers) ? stored.dbMembers : directory,
        unitCatalog
      };
    } else {
      const initialApps = seedInitialApplications();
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

  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      cachedState = null;
    }
  });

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
