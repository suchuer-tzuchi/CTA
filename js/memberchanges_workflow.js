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
    if (t === '停用異動' || t === '停用' || t === '正常' || t === '復用' || t === '啟用') return '停用異動';
    if (t === '存歿異動' || t === '往生' || t === '存' || t === '歿') return '存歿異動';
    return '組隊異動';
  };

  const getChangeTypeBadgeHtml = (type) => {
    const t = cleanTrim(type);
    if (t === '轉入') return '<span class="status-badge new-apply">轉入</span>';
    if (t === '轉出' || t === '組隊異動') return '<span class="status-badge remit-wait">轉出</span>';
    if (t === '存' || t === '健在') return '<span class="status-badge approved">健在</span>';
    if (t === '往生' || t === '歿' || t === '存歿異動') return '<span class="status-badge draft">往生</span>';
    if (t === '停用' || t === '停用異動') return '<span class="status-badge inactive">停用</span>';
    if (t === '正常' || t === '復用' || t === '啟用') return '<span class="status-badge approved">正常</span>';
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
      const isInact = window.CTA.isMemberInactive(m);
      pushUnique({
        memberId: cleanTrim(m.memberId),
        name,
        dharmaName: cleanTrim(m.dharmaName) || '—',
        member,
        charity,
        unitType,
        alive: cleanTrim(m.alive) || '存',
        inactive: isInact,
        memberStatus: isInact ? '停用' : '正常',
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
        if (r.transferredOut) return;
        const name = cleanTrim(r.name);
        const member = cleanTrim(r.member);
        const charity = cleanTrim(r.charity);
        if (!name || (!member && !charity)) return;
        const isInactRow = window.CTA.isMemberInactive(r);
        pushUnique({
          memberId: cleanTrim(r.memberId),
          name,
          dharmaName: cleanTrim(r.dharmaName) || '—',
          member,
          charity,
          unitType,
          alive: cleanTrim(r.alive) || '存',
          inactive: isInactRow,
          memberStatus: isInactRow ? '停用' : '正常',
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
      {
        id: 3055,
        year: '2025',
        changeCategory: '停用異動',
        changeType: '停用',
        inactiveStatus: '停用',
        prevInactive: '正常',
        unit: '隊',
        heqi: '三民和氣一',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣一',
        fromXieli: '互愛一 協力一',
        toHeqi: '',
        toXieli: '',
        applyDate: '2025/06/28',
        requestedDate: '2025/07/01',
        effectiveDate: '2025/07/01',
        reviewDate: '2025/06/30',
        name: '張6',
        dharmaName: '濟安',
        code: '07341',
        member: '',
        charity: '07341',
        detail: '因個人因素暫停參與，自 2025/07/01 起停用',
        status: '已核可',
        applicant: '蘇2',
        reviewer: '王4',
        rejectReason: ''
      },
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
        id: 2501,
        year: '2025',
        changeCategory: '組隊異動',
        changeType: '轉出',
        unit: '隊',
        heqi: '三民和氣二',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣二',
        fromXieli: '互愛一 協力一',
        toHeqi: '三民和氣一',
        toXieli: '互愛一 協力一',
        applyDate: '2025/08/10',
        requestedDate: '2025/08/15',
        effectiveDate: '2025/08/15',
        reviewDate: '2025/08/18',
        name: '慈濟人14',
        dharmaName: '—',
        code: '06799',
        member: '',
        charity: '06799',
        detail: '2025年度測試：跨年度轉出／轉入（2025顯示、2026不顯示）',
        status: '已核可',
        applicant: '蘇2',
        reviewer: '王4',
        rejectReason: ''
      },
      {
        id: 2502,
        year: '2025',
        changeCategory: '組隊異動',
        changeType: '轉出',
        unit: '隊',
        heqi: '三民和氣一',
        xieli: '互愛一 協力一',
        fromHeqi: '三民和氣一',
        fromXieli: '互愛一 協力一',
        toHeqi: '三民和氣二',
        toXieli: '互愛一 協力一',
        applyDate: '2025/09/05',
        requestedDate: '2025/09/10',
        effectiveDate: '2025/09/10',
        reviewDate: '2025/09/12',
        name: '陳5',
        dharmaName: '濟宏',
        code: '04218',
        member: '08912',
        charity: '04218',
        detail: '2025年度測試：跨年度轉出／轉入（2025顯示、2026不顯示）',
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

  // ==================== 核心：人帳分離（金流不動、帳留原地）異動核可寫入 ====================
  // 當【資料異動】核可為往生或停用時，主動更新【同修設定】解除關係並寫入紀錄警示
  const syncCoupleBindingOnMemberChange = (state, app, statusReason) => {
    if (!app || !statusReason) return;
    const mMem = cleanTrim(app.member);
    const mCha = cleanTrim(app.charity);
    const mName = cleanTrim(app.name);
    const mUnit = cleanTrim(app.unit);
    const nowTime = cleanTrim(app.reviewedAtStr || app.updatedAtStr || '').slice(0, 16) || window.CTA.getNowMsRecord().display;
    const alertRemark = `${nowTime} 狀態轉為【${statusReason}】狀態，系統同步解除。`;

    // 0. 直接將狀態寫回 dbMembers 與 dbDatasets 中的 isCouple = false（含同委員號配偶）
    const matchedMemberIds = new Set();
    if (state && Array.isArray(state.dbMembers)) {
      state.dbMembers.forEach(m => {
        if (!m) return;
        const hitSelf = (mMem && cleanTrim(m.member) === mMem && (!mName || cleanTrim(m.name) === mName)) ||
                        (mCha && cleanTrim(m.charity) === mCha && (!mName || cleanTrim(m.name) === mName));
        const hitSharedComm = Boolean(mMem && mMem !== '—' && cleanTrim(m.member) === mMem);
        if (hitSelf || hitSharedComm) {
          m.isCouple = false;
        }
      });
    }
    if (state && Array.isArray(state.dbDatasets)) {
      state.dbDatasets.forEach(ds => {
        (ds.rows || []).forEach(r => {
          if (!r) return;
          const hitSelf = (mMem && cleanTrim(r.member) === mMem && (!mName || cleanTrim(r.name) === mName)) ||
                          (mCha && cleanTrim(r.charity) === mCha && (!mName || cleanTrim(r.name) === mName));
          const hitSharedComm = Boolean(mMem && mMem !== '—' && cleanTrim(r.member) === mMem);
          if (hitSelf || hitSharedComm) {
            r.isCouple = false;
          }
        });
      });
    }
    // 找出該員在 dbMembers 中的 memberId
    if (state && Array.isArray(state.dbMembers)) {
      state.dbMembers.forEach(m => {
        if (!m || !m.memberId) return;
        const hit =
          (mMem && cleanTrim(m.member) === mMem && (!mName || cleanTrim(m.name) === mName)) ||
          (mCha && cleanTrim(m.charity) === mCha && (!mName || cleanTrim(m.name) === mName));
        if (hit && (!mUnit || cleanTrim(m.unitType) === mUnit)) {
          matchedMemberIds.add(cleanTrim(m.memberId));
        }
      });
    }

    // 1. 若有共用委員號，主動解除系統配對 (cta_couple_disabled_sys_v1 & cta_couple_sys_remarks_v1)
    if (mMem && mMem !== '—') {
      const sysId = `SYS-${mMem}`;
      try {
        let disabledIds = [];
        const rawDis = localStorage.getItem('cta_couple_disabled_sys_v1');
        if (rawDis) {
          const parsed = JSON.parse(rawDis);
          if (parsed && Array.isArray(parsed.disabledIds)) disabledIds = parsed.disabledIds;
        }
        if (!disabledIds.includes(sysId)) {
          disabledIds.push(sysId);
          window.CTA.safeSetStorage('cta_couple_disabled_sys_v1', { disabledIds });
        }

        let remarksMap = {};
        const rawRem = localStorage.getItem('cta_couple_sys_remarks_v1');
        if (rawRem) {
          const parsedRem = JSON.parse(rawRem);
          if (parsedRem && typeof parsedRem === 'object') remarksMap = parsedRem;
        }
        remarksMap[sysId] = alertRemark;
        window.CTA.safeSetStorage('cta_couple_sys_remarks_v1', remarksMap);
      } catch (_) {}
    }

    // 2. 若有人工配對，主動將狀態改為「已解除」並寫入備註 (cta_couple_bindings_v1)
    try {
      const rawMan = localStorage.getItem('cta_couple_bindings_v1');
      if (rawMan) {
        const parsedMan = JSON.parse(rawMan);
        if (parsedMan && Array.isArray(parsedMan.couples)) {
          let changed = false;
          const nextCouples = parsedMan.couples.map(b => {
            if (!b) return b;
            const aId = cleanTrim(b.memberAId);
            const bId = cleanTrim(b.memberBId);
            if (matchedMemberIds.has(aId) || matchedMemberIds.has(bId)) {
              changed = true;
              return { ...b, status: '已解除', remark: alertRemark, updatedAt: nowTime };
            }
            return b;
          });
          if (changed) {
            window.CTA.safeSetStorage('cta_couple_bindings_v1', { couples: nextCouples });
          }
        }
      }
    } catch (_) {}
  };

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
      if (cType === '轉入') {
        app.changeType = '轉出';
      }
      if (app.fromHeqi && app.fromXieli) {
        app.heqi = cleanTrim(app.fromHeqi);
        app.xieli = cleanTrim(app.fromXieli);
      }

      const fromUnitFull = formatUnitFull(app.heqi, app.xieli, unit);
      const toUnitFull = formatUnitFull(app.toHeqi, app.toXieli, unit);
      const effectiveDateStr = app.requestedDate || app.effectiveDate || '';

      const historyEntry = {
        id: app.id,
        date: effectiveDateStr,
        type: '組隊異動',
        fromUnit: fromUnitFull,
        toUnit: toUnitFull,
        detail: app.detail || ''
      };

      let sourceProfile = null;
      let existingHistory = [];

      // 1. 原單位（轉出方）：人帳分離 — 不刪除歷史帳務列，完整保留 payments 在原地並標記 transferredOut = true
      state.dbDatasets.forEach(ds => {
        if (cleanTrim(ds.unit) !== unit) return;
        if (cleanTrim(ds.heqi) === cleanTrim(app.toHeqi) && cleanTrim(ds.xieli) === cleanTrim(app.toXieli)) return;
        if (!Array.isArray(ds.rows)) return;
        const dsUnitFull = formatUnitFull(ds.heqi, ds.xieli, ds.unit);

        ds.rows.forEach(row => {
          if (!matchPersonRow(row)) return;
          if (!Array.isArray(row.payments)) row.payments = [];
          row.payments.forEach(p => {
            if (!p.paidUnit) p.paidUnit = dsUnitFull;
          });
          if (!Array.isArray(row.changeHistory)) row.changeHistory = [];
          if (!row.changeHistory.some(h => h.id === app.id)) {
            row.changeHistory.unshift({ ...historyEntry });
          }
          if (row.changeHistory.length > existingHistory.length) {
            existingHistory = row.changeHistory.map(h => ({ ...h }));
          }

          if (String(ds.year) === year && cleanTrim(ds.heqi) === cleanTrim(app.heqi) && cleanTrim(ds.xieli) === cleanTrim(app.xieli)) {
            row.transferredOut = true;
            row.transferToUnit = toUnitFull;
            row.transferDate = effectiveDateStr;
            sourceProfile = row;
          }
        });
      });

      // 2. 新單位（轉入方）：建立該年度全新帳務列（payments 空白，僅承接後續月份繳款），並附帶轉入來源與歷年異動軌跡
      const toExistingIdx = toDs.rows.findIndex(matchPersonRow);
      if (toExistingIdx === -1) {
        const nextId = toDs.rows.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
        toDs.rows.push({
          id: nextId,
          name: app.name,
          member: app.member || (sourceProfile ? sourceProfile.member : '') || '',
          charity: app.charity || (sourceProfile ? sourceProfile.charity : '') || '',
          paid: 0,
          certYear: (sourceProfile && sourceProfile.certYear) || '2010',
          dharmaName: app.dharmaName || (sourceProfile && sourceProfile.dharmaName) || '—',
          alive: '存',
          spouseId: (sourceProfile && sourceProfile.spouseId) || '—',
          spouseName: (sourceProfile && sourceProfile.spouseName) || '—',
          spouseDharma: (sourceProfile && sourceProfile.spouseDharma) || '—',
          spouseAlive: (sourceProfile && sourceProfile.spouseAlive) || '—',
          payments: [],
          year,
          transferredOut: false,
          transferredInFromUnit: fromUnitFull,
          transferDate: effectiveDateStr,
          changeHistory: existingHistory.length > 0 ? existingHistory : [{ ...historyEntry }]
        });
      } else {
        const targetRow = toDs.rows[toExistingIdx];
        targetRow.transferredOut = false;
        targetRow.transferredInFromUnit = fromUnitFull;
        targetRow.transferDate = effectiveDateStr;
        if (!Array.isArray(targetRow.changeHistory)) targetRow.changeHistory = [];
        if (!targetRow.changeHistory.some(h => h.id === app.id)) {
          targetRow.changeHistory.unshift({ ...historyEntry });
        }
      }

      // 3. 更新人員主檔目前所屬組別
      state.dbMembers.forEach(m => {
        if (m.name === app.name && m.unitType === unit &&
            ((app.member && m.member === app.member) || (app.charity && m.charity === app.charity))) {
          m.heqi = cleanTrim(app.toHeqi);
          m.xieli = cleanTrim(app.toXieli);
          m.teamName = toUnitFull;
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
          year,
          changeHistory: [{
            id: app.id,
            date: app.requestedDate || app.effectiveDate || '',
            type: '新加入',
            fromUnit: '—',
            toUnit: formatUnitFull(app.toHeqi || app.heqi, app.toXieli || app.xieli, unit),
            detail: app.detail || ''
          }]
        });
      }
    } else if (cType === '往生' || cType === '存歿異動' || cType === '存' || cType === '歿') {
      const nextAlive = cleanTrim(app.aliveStatus) || (cType === '存' ? '存' : '歿');
      const targetDs = findOrCreateDataset(app.heqi, app.xieli, unit);
      const idx = targetDs.rows.findIndex(matchPersonRow);
      const effectiveDateStr = app.requestedDate || app.effectiveDate || '';
      const unitFullStr = formatUnitFull(app.heqi, app.xieli, unit);
      const aliveHistory = {
        id: app.id,
        date: effectiveDateStr,
        type: '存歿異動',
        fromUnit: unitFullStr,
        toUnit: nextAlive === '歿' ? '狀態變更：往生' : '狀態變更：健在',
        detail: app.detail || ''
      };

      let anyAliveUpdated = false;
      state.dbDatasets.forEach(ds => {
        if (cleanTrim(ds.unit) !== unit) return;
        const rIdx = (ds.rows || []).findIndex(matchPersonRow);
        if (rIdx !== -1) {
          anyAliveUpdated = true;
          ds.rows[rIdx].alive = nextAlive;
          ds.rows[rIdx].deceasedDate = nextAlive === '歿' ? effectiveDateStr : '';
          if (app.detail) ds.rows[rIdx].remark = app.detail;
          if (!Array.isArray(ds.rows[rIdx].changeHistory)) ds.rows[rIdx].changeHistory = [];
          if (!ds.rows[rIdx].changeHistory.some(h => h.id === app.id)) {
            ds.rows[rIdx].changeHistory.unshift(aliveHistory);
          }
        }
      });
      if (nextAlive === '歿') {
        if (idx !== -1 && !anyAliveUpdated) {
          targetDs.rows[idx].alive = '歿';
          targetDs.rows[idx].deceasedDate = effectiveDateStr;
          if (app.detail) targetDs.rows[idx].remark = app.detail;
          if (!Array.isArray(targetDs.rows[idx].changeHistory)) targetDs.rows[idx].changeHistory = [];
          if (!targetDs.rows[idx].changeHistory.some(h => h.id === app.id)) {
            targetDs.rows[idx].changeHistory.unshift(aliveHistory);
          }
        }
      } else {
        if (idx !== -1 && !anyAliveUpdated) {
          targetDs.rows[idx].alive = '存';
          targetDs.rows[idx].deceasedDate = '';
          targetDs.rows[idx].remark = app.detail || '存歿狀態更新為「存」';
          if (!Array.isArray(targetDs.rows[idx].changeHistory)) targetDs.rows[idx].changeHistory = [];
          if (!targetDs.rows[idx].changeHistory.some(h => h.id === app.id)) {
            targetDs.rows[idx].changeHistory.unshift(aliveHistory);
          }
        } else if (!anyAliveUpdated) {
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
            year,
            changeHistory: [aliveHistory]
          });
        }
      }
      state.dbMembers.forEach(m => {
        if (m.name === app.name && m.unitType === unit &&
            ((app.member && m.member === app.member) || (app.charity && m.charity === app.charity))) {
          m.alive = nextAlive;
        }
      });
      if (nextAlive === '歿') {
        syncCoupleBindingOnMemberChange(state, app, '往生');
      }
    } else if (cType === '停用異動' || cType === '停用' || cType === '正常' || cType === '復用' || cType === '啟用') {
      const nextStatus = cleanTrim(app.inactiveStatus) || ((cType === '正常' || cType === '復用' || cType === '啟用') ? '正常' : '停用');
      const nextInactive = nextStatus === '停用';
      const targetDs = findOrCreateDataset(app.heqi, app.xieli, unit);
      const idx = targetDs.rows.findIndex(matchPersonRow);
      const effectiveDateStr = app.requestedDate || app.effectiveDate || '';
      const unitFullStr = formatUnitFull(app.heqi, app.xieli, unit);
      const inactiveHistory = {
        id: app.id,
        date: effectiveDateStr,
        type: '停用異動',
        fromUnit: unitFullStr,
        toUnit: nextInactive ? '狀態變更：停用' : '狀態變更：正常',
        detail: app.detail || ''
      };

      state.dbDatasets.forEach(ds => {
        if (cleanTrim(ds.unit) !== unit) return;
        const rIdx = (ds.rows || []).findIndex(matchPersonRow);
        if (rIdx !== -1) {
          ds.rows[rIdx].inactive = nextInactive;
          ds.rows[rIdx].memberStatus = nextInactive ? '停用' : '正常';
          if (app.detail) ds.rows[rIdx].remark = app.detail;
          if (!Array.isArray(ds.rows[rIdx].changeHistory)) ds.rows[rIdx].changeHistory = [];
          if (!ds.rows[rIdx].changeHistory.some(h => h.id === app.id)) {
            ds.rows[rIdx].changeHistory.unshift(inactiveHistory);
          }
        }
      });
      state.dbMembers.forEach(m => {
        if (m.name === app.name && m.unitType === unit &&
            ((app.member && m.member === app.member) || (app.charity && m.charity === app.charity))) {
          m.inactive = nextInactive;
          m.memberStatus = nextInactive ? '停用' : '正常';
        }
      });
      if (nextInactive) {
        syncCoupleBindingOnMemberChange(state, app, '停用');
      }
    }

    app.dbApplied = true;
  };

  let cachedState = null;

  const loadWorkflowState = async (forceReload = false) => {
    if (cachedState && !forceReload) return cachedState;

    // 寫入時同步、讀取時單一來源：若 localStorage 已有完整模擬資料庫，直接讀取，跳過靜態 JSON 與 hydrate
    let stored = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.applications) && Array.isArray(parsed.dbDatasets) && Array.isArray(parsed.dbMembers) && parsed.accountSeparationV1) {
          stored = parsed;
        }
      }
    } catch (_) {}

    if (stored) {
      stored.applications = stored.applications.filter(a => a && !a.autoGenerated);
      const unitCatalog = buildUnitCatalog(stored.dbDatasets, stored.dbMembers);
      cachedState = {
        applications: stored.applications,
        dbDatasets: stored.dbDatasets,
        dbMembers: stored.dbMembers,
        unitCatalog
      };
      syncApprovedToLegacyCollectionSheet(cachedState.applications);
      return cachedState;
    }

    const [dataRes, masterRes] = await Promise.all([
      window.CTA.fetchJson('json/data.json'),
      window.CTA.fetchJson('json/member_master.json')
    ]);
    const baseDatasets = window.CTA.extractIncomeDatasets(dataRes);
    const masterMembers = (masterRes && Array.isArray(masterRes.members)) ? masterRes.members : [];
    const directory = buildUnifiedMemberDirectory(baseDatasets, masterMembers);
    const unitCatalog = buildUnitCatalog(baseDatasets, masterMembers);

    const initialApps = seedInitialApplications();
    cachedState = {
      applications: initialApps,
      dbDatasets: JSON.parse(JSON.stringify(baseDatasets)),
      dbMembers: directory,
      unitCatalog
    };
    initialApps.filter(a => a.status === '已核可').forEach(a => applyApprovedChangeToDatabase(cachedState, a));
    saveWorkflowState(cachedState);

    syncApprovedToLegacyCollectionSheet(cachedState.applications);
    return cachedState;
  };

  const saveWorkflowState = (state) => {
    if (!state) return;
    cachedState = state;
    window.CTA.safeSetStorage(STORAGE_KEY, {
      accountSeparationV1: true,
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
