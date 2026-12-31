(()=>{
'use strict';

// ==========================================
// 一、DOM 捷徑、常數設定與狀態管理
// ==========================================
const { $, cleanTrim, money, toast, escapeHtml, compareStroke, getCurrentYear } = window.CTA;
const renderMemberStatusBadges = (m, viewYear = '', ctx = null) => {
  if (window.CTA && typeof window.CTA.buildMemberStatusBadgesHtml === 'function') {
    return window.CTA.buildMemberStatusBadgesHtml(m, viewYear, ctx);
  }
  return '';
};


const DEFINITIONS_UNIT = [
  ['id', '序'],
  ['name', '姓名'],
  ['member', '委員號'],
  ['charity', '慈誠號'],
  ['paid', '已繳次數'],
  ['times', '本次繳交次數'],
  ['amount', '本次會費'],
  ['action', '詳細']
];

const DEFINITIONS_GLOBAL = [
  ['id', '序'],
  ['unitLabel', '組別'],
  ['name', '姓名'],
  ['member', '委員號'],
  ['charity', '慈誠號'],
  ['paid', '已繳次數'],
  ['times', '本次繳交次數'],
  ['amount', '本次會費'],
  ['action', '詳細']
];

const records = {};
const heqiMasterState = {};
let activeKey = '';
let filtered = [];
let currentPage = 1;


function persistIncomeDatasetsToWorkflow() {
  try {
    const wf = window.CTA.getMemberChangesWorkflowCache ? window.CTA.getMemberChangesWorkflowCache() : null;
    const dbDatasets = wf && Array.isArray(wf.dbDatasets) ? wf.dbDatasets : [];
    const currentFiscalYear = getCurrentYear();
    Object.keys(records).forEach(k => {
      const [y, h, x, u] = k.split('|');
      // 硬鎖：儲存時僅寫入當年度，徹底禁止覆蓋歷史年度資料
      if (String(y) !== String(currentFiscalYear)) return;
      const setObj = records[k];
      let target = dbDatasets.find(d =>
        String(d.year || '2026') === String(y) &&
        cleanTrim(d.heqi) === cleanTrim(h) &&
        cleanTrim(d.xieli) === cleanTrim(x) &&
        cleanTrim(d.unit) === cleanTrim(u)
      );
      const clonedRows = (setObj.rows || []).map(r => {
        const pays = Array.isArray(r.payments) ? r.payments.map(p => ({ ...p })) : [];
        const posted = pays.filter(p => Boolean(String(p.ledgerDate || '').trim())).length;
        return { ...r, paid: posted, payments: pays };
      });
      if (target) {
        target.rows = clonedRows;
        target.submitted = Boolean(setObj.submitted);
        target.rejected = Boolean(setObj.rejected);
      } else if (clonedRows.length > 0) {
        dbDatasets.push({
          year: String(y),
          heqi: cleanTrim(h),
          xieli: cleanTrim(x),
          unit: cleanTrim(u),
          submitted: Boolean(setObj.submitted),
          rejected: Boolean(setObj.rejected),
          rows: clonedRows
        });
      }
    });
    if (wf && window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.saveWorkflowState === 'function') {
      wf.dbDatasets = dbDatasets;
      window.CTA.MemberChangesWorkflow.saveWorkflowState(wf);
    } else {
      window.CTA.safeSetStorage('cta_member_changes_workflow_v4', {
        accountSeparationV1: true,
        applications: (wf && wf.applications) || [],
        dbDatasets,
        dbMembers: (wf && wf.dbMembers) || []
      });
    }
    const masterSnapshot = {};
    Object.keys(heqiMasterState).forEach(mk => {
      masterSnapshot[mk] = Object.assign({}, masterSnapshot[mk], heqiMasterState[mk]);
    });
    window.CTA.safeSetStorage('cta_income_master_state_v1', masterSnapshot);
  } catch (err) {
    console.error('同步繳款資料至共用儲存層失敗：', err);
  }
}

function initHeqiMasterFromRecords(year, heqi) {
  if (!year || !heqi) return null;
  const mKey = `${year}|${heqi}`;
  const prefix = `${mKey}|`;
  let teamAmount = 0;
  let groupAmount = 0;
  let paidCount = 0;
  let anySubmitted = false;
  let anyRejected = false;

  Object.keys(records).forEach(k => {
    if (!k.startsWith(prefix)) return;
    const unit = k.split('|')[3];
    const s = records[k];
    if (s.submitted) anySubmitted = true;
    if (s.rejected) anyRejected = true;
    (s.rows || []).forEach(r => {
      const unposted = (r.payments || []).filter(p => !p.ledgerDate);
      if (unposted.length > 0) {
        paidCount++;
        const amt = unposted.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        if (unit === '隊') teamAmount += amt;
        else if (unit === '組') groupAmount += amt;
      }
    });
  });

  const totalAmount = teamAmount + groupAmount;
  let status = '草稿中';
  if (anySubmitted) status = '待審核';
  else if (anyRejected) status = '待修正';

  heqiMasterState[mKey] = { status, totalAmount, teamAmount, groupAmount, paidCount };
  return heqiMasterState[mKey];
}

function getHeqiMaster(year, heqi) {
  const mKey = `${year}|${heqi}`;
  return heqiMasterState[mKey] || initHeqiMasterFromRecords(year, heqi);
}

function setHeqiStatusDirect(year, heqi, nextStatus) {
  const master = getHeqiMaster(year, heqi);
  if (!master) return null;
  if (nextStatus === '草稿中' && master.status === '待修正') {
    return master;
  }
  master.status = nextStatus;
  return master;
}

function adjustHeqiAmountDirect(year, heqi, unit, deltaAmount, deltaPaidCount = 0) {
  const master = getHeqiMaster(year, heqi);
  if (!master) return null;
  if (unit === '隊') master.teamAmount = Math.max(0, master.teamAmount + deltaAmount);
  else if (unit === '組') master.groupAmount = Math.max(0, master.groupAmount + deltaAmount);
  master.totalAmount = master.teamAmount + master.groupAmount;
  master.paidCount = Math.max(0, master.paidCount + deltaPaidCount);
  if (master.status !== '待修正') {
    master.status = '草稿中';
  }
  return master;
}

const getSelectedYear = () => {
  const el = $('current-year-display');
  return (el && el.value) ? String(el.value).trim() : getCurrentYear();
};
const isHistoryYear = (y) => String(y || getSelectedYear()) !== getCurrentYear();
const isGlobalSearch = () => activeKey.startsWith('GLOBAL|');
const getUnit = () => document.querySelector('input[name="unit"]:checked').value;
const getKey = () => [getSelectedYear(), $('heqi').value, $('xieli').value, getUnit()].join('|');

function getSet(customKey) {
  const key = customKey || getKey();
  if (!records[key]) {
    records[key] = { rows: [], submitted: false };
  }
  return records[key];
}

function getHeqiSets(year, heqi) {
  return Object.keys(records)
    .filter(k => k.startsWith(`${year}|${heqi}|`))
    .map(k => records[k]);
}

// ==========================================
// 二、資料格式化、計算與排序工具
// ==========================================

const isValidFeeMoney = (raw) => {
  if (window.CTA && typeof window.CTA.isValidFellowshipFeeAmount === 'function') {
    return window.CTA.isValidFellowshipFeeAmount(raw);
  }
  if (raw === null || raw === undefined) return false;
  const str = String(raw).trim();
  if (!str || !/^\d+$/.test(str)) return false;
  const n = Number(str);
  return Number.isFinite(n) && Number.isInteger(n) && n > 0;
};

const getSnapshotFellowshipFeeStatus = (year) => {
  if (window.CTA && typeof window.CTA.getFellowshipFeeStatus === 'function') {
    return window.CTA.getFellowshipFeeStatus(year);
  }
  return {
    ok: false,
    code: 'DATA_ANOMALY',
    amount: null,
    message: '資料異常：無法讀取聯誼金查詢層，請重新整理頁面或聯繫系統管理員。'
  };
};

const getSnapshotFellowshipFee = (year) => {
  const st = getSnapshotFellowshipFeeStatus(year);
  return st.ok ? st.amount : null;
};

const formatPaymentAmountCell = (val) => {
  if (isValidFeeMoney(val)) return String(Number(val));
  const label = (val === null || val === undefined || String(val).trim() === '') ? '空值' : String(val);
  return `<span style="color:#dc2626;font-weight:700;">資料異常（${escapeHtml(label)}）</span>`;
};

const validateHeqiPaymentsForSubmit = (year, heqi) => {
  const prefix = `${year}|${heqi}|`;
  let totalUnpostedAmt = 0;
  let checkedFeeStatus = null;

  const keys = Object.keys(records).filter(k => k.startsWith(prefix));
  for (const k of keys) {
    const rows = (records[k] && Array.isArray(records[k].rows)) ? records[k].rows : [];
    for (const row of rows) {
      const pays = Array.isArray(row.payments) ? row.payments : [];
      for (const p of pays) {
        if (!p || String(p.ledgerDate || '').trim()) continue;
        if (!isValidFeeMoney(p.amount)) {
          return {
            ok: false,
            message: `資料異常：${row.name || '會員'}（${p.month} 月）繳款金額無效（空值、0、負值或非整數），無法送審。`
          };
        }
        const amtNum = Number(p.amount);
        // 若尚未壓結帳日（代表還沒正式存檔快照），送審時必驗現行生效金額
        if (!String(p.settleDate || '').trim()) {
          if (!checkedFeeStatus) checkedFeeStatus = getSnapshotFellowshipFeeStatus(year);
          if (!checkedFeeStatus.ok) {
            return { ok: false, message: checkedFeeStatus.message };
          }
          if (amtNum !== checkedFeeStatus.amount) {
            return {
              ok: false,
              message: `金額驗證失敗：${row.name || '會員'}（${p.month} 月）未存檔金額（${amtNum} 元）與現行 ${year} 年度生效金額（${checkedFeeStatus.amount} 元）不符，無法送審。`
            };
          }
        }
        totalUnpostedAmt += amtNum;
      }
    }
  }

  if (totalUnpostedAmt <= 0) {
    return { ok: false, message: `「${heqi}」總額為 0，無法送審。` };
  }
  return { ok: true, totalUnpostedAmt };
};

const currentPayments = r => (r.payments || []).filter(p => !p.ledgerDate);
const total = r => currentPayments(r).reduce((sum, p) => sum + p.amount, 0);
const sortMembersByUnit = (list, unitType) => window.CTA.sortMembersByUnit(list, unitType);

function getTableState(customYear, customHeqi, customKey) {
  const keyParts = customKey ? String(customKey).split('|') : [];
  const y = customYear || keyParts[0] || getSelectedYear();
  const h = customHeqi || keyParts[1] || $('heqi').value;
  const master = getHeqiMaster(y, h);
  return master ? master.status : '草稿中';
}

function formatMonthsRange(monthsArr) {
  const sorted = [...new Set(monthsArr.map(Number).filter(n => n >= 1 && n <= 12))].sort((a, b) => a - b);
  if (sorted.length === 0) return '';
  if (sorted.length === 1) return `${sorted[0]} 月`;
  const ranges = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? `${start} 月` : `${start}～${prev} 月`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(start === prev ? `${start} 月` : `${start}～${prev} 月`);
  return ranges.join('、');
}

// 跨區比對該委員在「其他組隊」同年度的已登錄（含未列帳與已列帳）繳款明細
function collectExternalUnitPayments(year, person, currentDetailKey) {
  const extList = [];
  const seenKey = new Set();
  const prefix = `${year}|`;
  const personUnit = person.unitType || (person.gender === '女' ? '組' : (person.gender === '男' || person.charity ? '隊' : ''));

  const scanDatasetRows = (k, rowsArr) => {
    if (!k.startsWith(prefix) || k === currentDetailKey) return;
    const parts = k.split('|');
    const unitU = parts[3] || '';
    if (personUnit && unitU && personUnit !== unitU) return;
    const unitLabel = `${parts[1]} - ${parts[2]} (${unitU})`;
    (rowsArr || []).forEach(otherRow => {
      if (!otherRow) return;
      const samePerson =
        (person.memberId && otherRow.memberId && person.memberId === otherRow.memberId) ||
        (person.member && otherRow.member === person.member && person.name && otherRow.name === person.name) ||
        (person.charity && otherRow.charity === person.charity && person.name && otherRow.name === person.name) ||
        (!person.member && !person.charity && person.name && otherRow.name === person.name);
      if (!samePerson) return;
      (otherRow.payments || []).forEach(p => {
        const uLbl = p.paidUnit || unitLabel;
        const dedup = `${year}|${p.month}|${uLbl}|${p.date || ''}|${p.amount || 0}`;
        if (seenKey.has(dedup)) return;
        seenKey.add(dedup);
        extList.push({
          ...p,
          paidUnit: uLbl
        });
      });
    });
  };

  Object.keys(records).forEach(k => scanDatasetRows(k, records[k].rows));

  const wf = window.CTA.getMemberChangesWorkflowCache ? window.CTA.getMemberChangesWorkflowCache() : null;
  if (wf && Array.isArray(wf.dbDatasets)) {
    wf.dbDatasets.forEach(ds => {
      const k = [String(ds.year || '2026'), cleanTrim(ds.heqi), cleanTrim(ds.xieli), cleanTrim(ds.unit)].join('|');
      if (records[k]) return;
      scanDatasetRows(k, ds.rows);
    });
  }

  return extList;
}

// 即時反查同委員編號配偶的最新狀態（含資料異動已核可的「停用 / 往生 / 轉出」與同年度繳款明細）
function getLiveSpouseSnapshot(year, person) {
  const spNameRaw = cleanTrim(person && person.spouseName);
  const memNo = cleanTrim(person && person.member);
  const myId = cleanTrim(person && person.memberId);
  const myName = cleanTrim(person && person.name);
  // 直接 JOIN 同修關聯表 (cta_couple_bindings_v1 / cta_couple_disabled_sys_v1)
  const manualSpId = (window.CTA.findManualSpouseId && myId) ? window.CTA.findManualSpouseId(myId) : '';
  const hasSpouse = Boolean(person && window.CTA.hasSharedCommitteeSpouse && window.CTA.hasSharedCommitteeSpouse(person));

  let spName = (spNameRaw && spNameRaw !== '—') ? spNameRaw : '';
  let spDharma = cleanTrim(person && person.spouseDharma) || '—';
  let spMember = memNo;
  let spCharity = '';
  const _rawSpAlive = cleanTrim(person && person.spouseAlive);
  let spAlive = (_rawSpAlive === '存' || _rawSpAlive === '歿') ? _rawSpAlive : '存';
  let spInactive = false;
  let spTransferredOut = false;
  let changeTime = '';
  const spousePayments = [];
  const seenPayKey = new Set();

  const isSpouseRow = (row) => {
    if (!row || typeof row !== 'object') return false;
    const rId = cleanTrim(row.memberId);
    if (manualSpId && rId && rId === manualSpId) return true;
    const rMem = cleanTrim(row.member);
    if (!memNo || memNo === '—' || rMem !== memNo) return false;
    const rName = cleanTrim(row.name);
    if (myId && rId) return rId !== myId;
    if (myName && rName && rName === myName) return false;
    if (spName) return rName === spName;
    return true;
  };

  const collectFromDatasetList = (dsList, yearFilter) => {
    (Array.isArray(dsList) ? dsList : []).forEach(ds => {
      if (!ds || (yearFilter && String(ds.year || '2026') !== String(yearFilter))) return;
      const uLbl = `${cleanTrim(ds.heqi)} - ${cleanTrim(ds.xieli)} (${cleanTrim(ds.unit)})`;
      (ds.rows || []).forEach(row => {
        if (!isSpouseRow(row)) return;
        if (!spName && row.name) spName = cleanTrim(row.name);
        if (row.dharmaName && row.dharmaName !== '—') spDharma = cleanTrim(row.dharmaName);
        if (row.member) spMember = cleanTrim(row.member);
        if (row.charity) spCharity = cleanTrim(row.charity);
        if (String(row.alive || '').trim() === '歿') spAlive = '歿';
        if (window.CTA.isMemberInactive(row)) spInactive = true;
        (row.payments || []).forEach(p => {
          const m = Number(p.month || 0);
          if (m < 1 || m > 12) return;
          const pk = `${m}|${Number(p.amount || 0)}|${cleanTrim(p.date)}|${cleanTrim(p.ledgerDate)}`;
          if (seenPayKey.has(pk)) return;
          seenPayKey.add(pk);
          spousePayments.push({ ...p, paidUnit: p.paidUnit || uLbl });
        });
      });
    });
  };

  // 1. 同時讀取最新 localStorage 工作流與記憶體 records（不跳過任何一邊，以 pk 去重）
  //    確保即使兩個瀏覽器分頁同時開啟，A 先儲存後（寫入 localStorage 並壓上結帳日），B 按「批次新增」與「儲存」時兩次檢核都能立即讀到最新狀態
  const wf = window.CTA.getMemberChangesWorkflowCache ? window.CTA.getMemberChangesWorkflowCache() : null;
  if (wf && Array.isArray(wf.dbDatasets)) {
    collectFromDatasetList(wf.dbDatasets, year);
  }
  Object.keys(records).forEach(k => {
    const [y, h, x, u] = k.split('|');
    if (String(y) !== String(year)) return;
    collectFromDatasetList([{ year: y, heqi: h, xieli: x, unit: u, rows: records[k].rows }], year);
  });

  // 配偶同修資格統一以【同修設定】狀態為準，不直接反查【資料異動】申請表

  if ((spAlive === '歿' || spInactive) && !changeTime) {
    changeTime = window.CTA.getNowMsRecord().display;
  }

  const effectiveHasSpouse = Boolean(hasSpouse);
  // 規則：優先採用委員自身 isCouple 狀態，且配偶仍健在未停用時才具夫妻同修資格（依年度生效聯誼金單價）
  const eligibleCouple = Boolean(effectiveHasSpouse && spAlive === '存' && !spInactive);

  const reasons = [];
  if (spInactive) reasons.push('停用');
  if (spAlive === '歿') reasons.push('往生');
  const statusChangeLabel = reasons.join('及');

  return {
    hasSpouse: effectiveHasSpouse,
    name: spName || '—',
    dharmaName: spDharma || '—',
    member: spMember || '',
    charity: spCharity || '',
    alive: effectiveHasSpouse ? spAlive : '—',
    inactive: spInactive,
    transferredOut: spTransferredOut,
    eligibleCouple,
    statusChangeLabel,
    changeTime,
    payments: spousePayments
  };
}

function formatCompactMonths(monthsArr) {
  const sorted = Array.from(new Set((monthsArr || []).map(Number).filter(n => n >= 1 && n <= 12))).sort((a, b) => a - b);
  return sorted.join(',');
}

// 檢核同年度同月份夫妻重複繳款或入帳衝突
function validateSpouseMonthConflict(spSnap, targetMonths, targetAmt) {
  if (!spSnap || !spSnap.hasSpouse || !Array.isArray(targetMonths) || targetMonths.length === 0) {
    return { ok: true };
  }
  const monthSet = new Set(targetMonths.map(Number));
  const matched = (spSnap.payments || []).filter(p => monthSet.has(Number(p.month)));
  if (matched.length === 0) return { ok: true };

  // 配偶在目標月份已有繳款紀錄（夫妻同修共繳免重複繳款）
  const spSavedMonths = matched.filter(p => Boolean(String(p.settleDate || '').trim())).map(p => Number(p.month));
  if (spSavedMonths.length > 0) {
    const mStr = formatCompactMonths(spSavedMonths);
    return {
      ok: false,
      message: `配偶（${spSnap.name}）${mStr}月已儲存繳款，請勿重複繳款！`
    };
  }
  const spDraftMonths = matched.filter(p => !String(p.settleDate || '').trim()).map(p => Number(p.month));
  if (spDraftMonths.length > 0) {
    const mStr = formatCompactMonths(spDraftMonths);
    return {
      ok: false,
      message: `配偶（${spSnap.name}，${mStr}月）已登錄繳款，無需重複繳款！`
    };
  }

  return { ok: true };
}

// ==========================================
// 三、外部資料載入 (json/data.json + Workflow 初始化)
// ==========================================
const dataReady = (async () => {
  try {
    if (window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.loadWorkflowState === 'function') {
      await window.CTA.MemberChangesWorkflow.loadWorkflowState();
    }
    const list = await window.CTA.fetchJson('json/data.json');
    const entries = window.CTA.getLatestDatasets(list);
    entries.forEach(item => {
      const y = String(item.year || '2026');
      const key = [y, item.heqi, item.xieli, item.unit].join('|');
      const rows = Array.isArray(item.rows) ? item.rows : [];
      const unitFull = `${item.heqi} - ${item.xieli} (${item.unit})`;
      rows.forEach(r => {
        if (!Array.isArray(r.payments)) r.payments = [];
        r.payments.forEach(p => {
          if (!p.paidUnit) p.paidUnit = unitFull;
        });
      });

      records[key] = {
        rows: sortMembersByUnit(rows, item.unit),
        submitted: Boolean(item.submitted),
        rejected: Boolean(item.rejected)
      };
    });
    const seenHeqi = new Set();
    Object.keys(records).forEach(k => {
      const [y, h] = k.split('|');
      const yh = `${y}|${h}`;
      if (!seenHeqi.has(yh)) {
        seenHeqi.add(yh);
        initHeqiMasterFromRecords(y, h);
      }
    });
    const revList = (list && list.reviewData && Array.isArray(list.reviewData.heqiList)) ? list.reviewData.heqiList : [];
    revList.forEach(item => {
      const yStr = String(item.year || '2026');
      const hStr = cleanTrim(item.name);
      const yh = `${yStr}|${hStr}`;
      const st = cleanTrim(item.statusText);
      if (heqiMasterState[yh] && ['待審核', '待修正', '待列帳'].includes(st)) {
        heqiMasterState[yh].status = st;
        if (item.date) heqiMasterState[yh].updatedAtStr = cleanTrim(item.date);
        if (item.remark) {
          heqiMasterState[yh].remark = cleanTrim(item.remark);
        } else if (st === '待修正') {
          const dStr = cleanTrim(item.date || item.updatedAtStr || '').slice(0, 16);
          heqiMasterState[yh].remark = dStr
            ? `${dStr} 已由${window.CTA.getOperatorName()}退回修正。`
            : `已由${window.CTA.getOperatorName()}退回修正。`;
        }
        Object.keys(records).forEach(rk => {
          if (rk.startsWith(`${yh}|`)) {
            records[rk].submitted = (st === '待審核');
            records[rk].rejected = (st === '待修正');
          }
        });
      }
    });
    try {
      const savedMasterRaw = localStorage.getItem('cta_income_master_state_v1');
      if (savedMasterRaw) {
        const savedMaster = JSON.parse(savedMasterRaw);
        Object.keys(savedMaster || {}).forEach(mk => {
          if (heqiMasterState[mk] && savedMaster[mk] && savedMaster[mk].status) {
            const st = savedMaster[mk].status;
            heqiMasterState[mk].status = (st === '已列帳') ? '草稿中' : st;
            if (savedMaster[mk].remark) heqiMasterState[mk].remark = cleanTrim(savedMaster[mk].remark);
          }
        });
      }
    } catch (_) {}
  } catch (err) {
    console.error('讀取 json/data.json 失敗：', err);
    $('tbody').innerHTML = '<tr><td colspan="8" class="empty">無法讀取資料 (請使用 Live Server 或伺服器環境開啟)</td></tr>';
  }

if (window.CTA && typeof window.CTA.ensureFellowshipFeeSeedLoaded === 'function') {
  window.CTA.ensureFellowshipFeeSeedLoaded().then(() => {
    try {
      if (localStorage.getItem('cta_fellowship_fee_settings_v5') === null) {
        if (typeof render === 'function') render();
      }
    } catch (_) {}
  });
}
})();

// ==========================================
// 四、通用 UI 互動、Loading 與彈窗元件
// ==========================================
function modal(name, body, foot = '') {
  $('modal-title').textContent = name;
  $('modal-content').innerHTML = body;
  $('modal-foot').innerHTML = foot;
  $('overlay').classList.remove('hidden');
}

function hideModal() {
  $('overlay').classList.add('hidden');
}

function withButtonLoading(buttonId, asyncTask) {
  const btn = $(buttonId);
  if (!btn || btn.classList.contains('loading')) return;
  btn.classList.add('loading');
  btn.disabled = true;

  setTimeout(() => {
    try {
      asyncTask();
    } finally {
      btn.classList.remove('loading');
      btn.disabled = false;
    }
  }, 600);
}

function withTableLoading(asyncTask, delay = 700) {
  $('table-loading').classList.remove('hidden');

  setTimeout(() => {
    try {
      asyncTask();
    } finally {
      $('table-loading').classList.add('hidden');
    }
  }, delay);
}

function setupCustomSelect(triggerId, optionsId, hiddenInputId, textId) {
  const trigger = $(triggerId);
  const options = $(optionsId);
  const hidden = $(hiddenInputId);
  const text = $(textId);
  if (!trigger || !options) return;

  trigger.onclick = e => {
    if (trigger.classList.contains('disabled')) return;
    e.stopPropagation();
    document.querySelectorAll('.elegant-select-options').forEach(el => {
      if (el !== options) el.classList.add('hidden');
    });
    options.classList.toggle('hidden');
  };

  options.querySelectorAll('.elegant-option').forEach(opt => {
    opt.onclick = e => {
      e.stopPropagation();
      options.querySelectorAll('.elegant-option').forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');
      hidden.value = opt.dataset.value;
      text.textContent = opt.textContent;
      options.classList.add('hidden');
    };
  });
}

// ==========================================
// 五、主畫面狀態列、分頁與表格渲染
// ==========================================
function ensureInactiveStatusControls() {
  const paidCb = $('filter-paid-checkbox');
  if (paidCb && !$('show-inactive-checkbox')) {
    const paidLabel = paidCb.closest('label');
    if (paidLabel && paidLabel.parentElement) {
      const wrapLabel = document.createElement('label');
      wrapLabel.className = `${paidLabel.className || ''} inactive-filter-label`.trim();
      wrapLabel.innerHTML = '<input class="u-s-cd2010ed" type="checkbox" id="show-inactive-checkbox">顯示停用';
      paidLabel.insertAdjacentElement('afterend', wrapLabel);
      const cb = $('show-inactive-checkbox');
      if (cb) {
        cb.addEventListener('change', () => {
          currentPage = 1;
          withTableLoading(render, 150);
        });
      }
    }
  }
  const statusBar = $('income-status');
  if (statusBar) {
    const walker = document.createTreeWalker(statusBar, NodeFilter.SHOW_TEXT, null);
    let n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue) {
        n.nodeValue = n.nodeValue
          .replace('總人數（含歿、轉出、轉入、停用）', '總人數')
          .replace('總人數（含歿、轉出、轉入）', '總人數');
      }
    }
  }
  const tblPanel = document.querySelector('.table-panel');
  if (tblPanel && !tblPanel.querySelector('.headcount-footnote')) {
    tblPanel.insertAdjacentHTML('beforeend', '<div class="headcount-footnote">註：總人數包含轉出、轉入、歿、停用。</div>');
  }
}

function renderStatusAndSubmit() {
  ensureInactiveStatusControls();
  const pill = $('status-label');
  const currentYear = getSelectedYear();
  const historyMode = isHistoryYear(currentYear);

  if (isGlobalSearch()) {
    if ($('revise-reason-banner')) $('revise-reason-banner').classList.add('hidden');
    const parts = activeKey.split('|');
    const kw = parts[2] || '';
    const scopeTag = parts[3] || '';
    $('section-title').textContent = scopeTag
      ? `${currentYear} 年度｜${scopeTag}｜快速搜尋「${kw}」`
      : `${currentYear} 年度｜快速搜尋「${kw}」`;
    pill.textContent = `共 ${filtered.length} 筆`;
    pill.className = 'pill new-apply';
    pill.removeAttribute('href');
    pill.classList.add('cursor-default');
    pill.removeAttribute('title');
    pill.onclick = null;

    $('paid-count').innerHTML = `${filtered.filter(r => currentPayments(r).length > 0).length} / ${window.CTA.formatHeadcountDisplay(filtered, currentYear)}`;
    $('paid-sum').textContent = money(filtered.reduce((sum, r) => sum + total(r), 0));

    $('submit').disabled = true;
    $('submit').classList.add('hidden');
    return;
  }

  const set = getSet();
  const currentState = getTableState();
  const currentHeqi = $('heqi').value;
  const masterObj = getHeqiMaster(currentYear, currentHeqi);
  $('section-title').textContent = `${currentYear} 年度｜${currentHeqi} - ${$('xieli').value} (${getUnit()})`;
  if (historyMode) {
    pill.textContent = '歷史年度（唯讀）';
    pill.className = 'pill draft';
  } else {
    pill.textContent = currentState;
    pill.className = 'pill ' + (
      currentState === '草稿中' ? 'remit-wait' :
      currentState === '待修正' ? 'warning' :
      currentState === '待審核' ? 'info' :
      currentState === '待列帳' ? 'new-apply' : ''
    );
  }

  pill.removeAttribute('href');
  pill.classList.add('cursor-default');
  pill.removeAttribute('title');
  pill.onclick = null;

  const statusBar = $('income-status');
  if (statusBar) {
    let revBanner = $('revise-reason-banner');
    let reviseRemark = '';
    if (currentState === '待修正') {
      reviseRemark = (masterObj && masterObj.remark) ? cleanTrim(masterObj.remark) : '';
      if (!reviseRemark) {
        const dStr = (masterObj && masterObj.updatedAtStr) ? cleanTrim(masterObj.updatedAtStr).slice(0, 16) : '';
        reviseRemark = dStr
          ? `${dStr} 已由${window.CTA.getOperatorName()}退回修正。`
          : `已由${window.CTA.getOperatorName()}退回修正。`;
      } else if (!/^\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(reviseRemark) && masterObj && masterObj.updatedAtStr) {
        reviseRemark = `${cleanTrim(masterObj.updatedAtStr).slice(0, 16)} ${reviseRemark}`;
      }
      reviseRemark = reviseRemark
        .replace(/^(\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2})\s+已由([^：]+)(退回修正|核可)：(.+)$/, '$1 $4 - 由$2$3')
        .replace(/^(\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2})\s+(.+?)\(由([^)]+?)(退回修正|核可)\)$/, '$1 $2 - 由$3$4');
    }
    if (reviseRemark) {
      if (!revBanner) {
        statusBar.insertAdjacentHTML('afterend', '<div class="u-s-83a6f0d7" id="revise-reason-banner"></div>');
        revBanner = $('revise-reason-banner');
      }
      revBanner.innerHTML = `<span class="u-s-9fa7080a">待修正</span><span>${escapeHtml(reviseRemark)}</span>`;
      revBanner.classList.remove('hidden');
    } else if (revBanner) {
      revBanner.classList.add('hidden');
    }
  }

  $('paid-count').innerHTML = `${set.rows.filter(r => currentPayments(r).length > 0).length} / ${window.CTA.formatHeadcountDisplay(set.rows, currentYear)}`;
  $('paid-sum').textContent = money(set.rows.reduce((sum, r) => sum + total(r), 0));

  const canShowSubmit = !historyMode && Boolean(currentHeqi) && (currentState === '草稿中' || currentState === '待修正');
  $('submit').disabled = !canShowSubmit;
  $('submit').classList.toggle('hidden', !canShowSubmit);
}

function renderPagination(totalCount, totalPages) {
  if (totalCount === 0) {
    $('pagination').classList.add('hidden');
    return;
  }

  $('pagination').classList.remove('hidden');
  $('total-items').textContent = totalCount;
  $('total-pages').textContent = totalPages;

  $('page-numbers').innerHTML = Array.from({ length: totalPages }, (_, i) => {
    const page = i + 1;
    return `<button class="page-btn ${page === currentPage ? 'active' : ''}" data-page="${page}">${page}</button>`;
  }).join('');

  document.querySelectorAll('#page-numbers .page-btn').forEach(btn => {
    btn.onclick = () => {
      currentPage = parseInt(btn.dataset.page, 10);
      render();
    };
  });

  $('page-prev').classList.toggle('disabled', currentPage === 1);
  $('page-next').classList.toggle('disabled', currentPage === totalPages);
}

function render() {
  const globalMode = isGlobalSearch();
  const defs = globalMode ? DEFINITIONS_GLOBAL : DEFINITIONS_UNIT;
  const hasTeamFilter = Boolean(
    ($('heqi') && cleanTrim($('heqi').value)) &&
    ($('xieli') && cleanTrim($('xieli').value))
  );
  const hasSearchedUnit = Boolean(activeKey) && (!isGlobalSearch() || hasTeamFilter);
  if ($('table-action-toolbar')) {
    $('table-action-toolbar').classList.toggle('hidden', !hasSearchedUnit);
  }
  const visible = Boolean(activeKey && filtered.length);
  $('income-status').classList.toggle('hidden', !visible);

  if (visible) {
    renderStatusAndSubmit();
  } else {
    $('submit').classList.add('hidden');
    if ($('revise-reason-banner')) $('revise-reason-banner').classList.add('hidden');
  }

  const itemsPerPage = parseInt($('per-page-select').value, 10) || 20;
  const isFilterPaid = !globalMode && $('filter-paid-checkbox').checked;
  const isShowInactive = !$('show-inactive-checkbox') || $('show-inactive-checkbox').checked;
  const activeUnit = globalMode ? '組' : (activeKey ? activeKey.split('|')[3] : getUnit());
  const sortedFiltered = globalMode
    ? [...filtered].sort((a, b) =>
        compareStroke(String(a.unitLabel || ''), String(b.unitLabel || '')) ||
        window.CTA.compareIdAsc(a.member || a.charity, b.member || b.charity)
      )
    : sortMembersByUnit(filtered, activeUnit);

  const isDeceasedInPriorYear = (r, viewYear) => {
    const aliveInfo = window.CTA.getMemberAliveStatusForYear
      ? window.CTA.getMemberAliveStatusForYear(r, viewYear)
      : { alive: String(r.alive || '').trim(), deceasedDate: String(r.deceasedDate || '').trim() };
    if (aliveInfo.alive !== '歿') return false;
    const dMatch = String(aliveInfo.deceasedDate || '').match(/^(\d{4})/);
    if (!dMatch) return false;
    const deceasedYear = Number(dMatch[1]);
    const vYear = Number(viewYear);
    return Number.isFinite(deceasedYear) && Number.isFinite(vYear) && vYear > deceasedYear;
  };

  const displayData = sortedFiltered.filter(r => {
    const rowSetParts = (r._setKey || activeKey || '').split('|');
    const rowYear = rowSetParts[0] || getSelectedYear();
    if (isDeceasedInPriorYear(r, rowYear)) return false;
    if (!isShowInactive && (window.CTA.getMemberInactiveStatusForYear ? window.CTA.getMemberInactiveStatusForYear(r, rowYear) : window.CTA.isMemberInactive(r))) return false;
    const hasUnposted = total(r) > 0;
    if (isFilterPaid && !hasUnposted) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(displayData.length / itemsPerPage));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);

  const startIndex = (currentPage - 1) * itemsPerPage;
  const pageData = displayData.slice(startIndex, startIndex + itemsPerPage);

  renderPagination(displayData.length, totalPages);

  $('headers').innerHTML = defs
    .map(([key, label]) => `<th class="${['id', 'paid', 'times', 'amount', 'action'].includes(key) ? 'center' : ''}">${label}</th>`)
    .join('');

  $('tbody').innerHTML = pageData.map((r, idx) => {
    const activeRowSetParts = (r._setKey || activeKey || '').split('|');
    const rowYear = activeRowSetParts[0] || getSelectedYear();
    const rowCtx = {
      heqi: activeRowSetParts[1] || '',
      xieli: activeRowSetParts[2] || '',
      unit: activeRowSetParts[3] || ''
    };
    const isDeceasedRow = window.CTA.getMemberAliveStatusForYear
      ? window.CTA.getMemberAliveStatusForYear(r, rowYear).alive === '歿'
      : String(r.alive || '').trim() === '歿';
    const rowTransfer = window.CTA.getMemberTransferStatusForYear(r, rowYear, rowCtx);
    const isTransferredOutRow = rowTransfer.isOut;
    const isTransferredInRow = rowTransfer.isIn;
    const isInactiveRow = window.CTA.getMemberInactiveStatusForYear
      ? window.CTA.getMemberInactiveStatusForYear(r, rowYear)
      : window.CTA.isMemberInactive(r);
    const trClass = (isDeceasedRow || isTransferredOutRow || isInactiveRow) ? ' class="row-muted-inactive"' : '';

    const badgesHtml = renderMemberStatusBadges(r, rowYear, rowCtx);

    return `<tr${trClass}>${defs.map(([key]) => {
      const setAttr = r._setKey ? ` data-set-key="${escapeHtml(r._setKey)}"` : '';
      const postedCount = Array.isArray(r.payments)
        ? r.payments.filter(p => Boolean(String(p.ledgerDate || '').trim())).length
        : (Number(r.paid) || 0);
      let v = key === 'id' ? (startIndex + idx + 1) :
              key === 'unitLabel' ? `<a href="#" class="goto-unit-link" data-set-key="${escapeHtml(r._setKey || '')}" title="點擊進入該組隊" style="color:#0869ed;font-weight:600;text-decoration:none;">${escapeHtml(r[key])}</a>` :
              key === 'name' ? `${escapeHtml(r.name)}${badgesHtml}` :
              key === 'paid' ? (postedCount > 0 ? postedCount : '') :
              key === 'times' ? currentPayments(r).length :
              key === 'amount' ? money(total(r)) :
              key === 'action' ? `<button class="btn primary small payment" data-id="${r.id}"${setAttr}>詳細</button>` :
              escapeHtml(r[key]);
      if (((key === 'member' || key === 'charity') && !v) || (key === 'paid' && !v)) {
        v = '<span class="blank">—</span>';
      }
      return `<td class="${['id', 'paid', 'times', 'amount', 'action'].includes(key) ? 'center' : ''}">${v}</td>`;
    }).join('')}</tr>`;
  }).join('') || `<tr><td class="empty" colspan="${defs.length}">${activeKey ? '查無符合條件的資料' : '請選擇條件搜尋'}</td></tr>`;

  document.querySelectorAll('.goto-unit-link').forEach(link => {
    link.onclick = (e) => {
      e.preventDefault();
      const setKey = link.dataset.setKey || '';
      if (!setKey) return;
      const [y, h, x, u] = setKey.split('|');
      if (y && $('current-year-display')) $('current-year-display').value = y;
      if (h) {
        $('heqi').value = h;
        syncXieliOptionsForHeqi(h, false);
        syncHeqiWidth();
      }
      if (x) {
        $('xieli').value = x;
        syncXieliWidth();
      }
      const unitRadio = u ? document.querySelector(`input[name="unit"][value="${u}"]`) : null;
      if (unitRadio) unitRadio.checked = true;
      if ($('quick-search')) $('quick-search').value = '';
      $('heqi').classList.remove('highlight-error');
      $('xieli').classList.remove('highlight-error');
      activeKey = setKey;
      filtered = getSet(setKey).rows;
      currentPage = 1;
      withTableLoading(render, 300);
    };
  });

  document.querySelectorAll('.payment').forEach(btn => {
    btn.onclick = () => {
      btn.classList.add('loading');
      btn.disabled = true;
      const targetId = Number(btn.dataset.id);
      const targetSetKey = btn.dataset.setKey || '';
      setTimeout(() => {
        btn.classList.remove('loading');
        btn.disabled = false;
        payment(targetId, undefined, targetSetKey);
      }, 400);
    };
  });
}

// ==========================================
// 六、詳細明細彈窗 (Payment Detail Modal - 人帳分離＋異動警示＋可收合歷年異動表)
// ==========================================
function payment(id, detailYear, customSetKey, existingSession = null) {
  const baseKey = customSetKey || (isGlobalSearch() ? '' : getKey());
  const set = getSet(baseKey);
  const r = set.rows.find(row => row.id === id);
  if (!r) return;

  const keyParts = baseKey.split('|');
  const activeYear = keyParts[0] || detailYear || getSelectedYear();
  const currentDetailYear = activeYear;
  const isHistoryMode = isHistoryYear(currentDetailYear);
  const heqi = keyParts[1] || $('heqi').value;
  const xieli = keyParts[2] || $('xieli').value;
  const unit = keyParts[3] || getUnit();
  const unitName = `${xieli} (${unit})`;
  const currentUnitFull = `${heqi} - ${xieli} (${unit})`;

  const certYear = r.certYear || (r.charity === '02410' ? '1997' : '2010');
  const dharmaName = r.dharmaName || (r.charity === '02410' ? '本馨' : '—');
  const aliveStatusObj = window.CTA.getMemberAliveStatusForYear(r, currentDetailYear);
  const isAlive = aliveStatusObj.alive;
  const isDeceased = isAlive === '歿';
  const deceasedDateDisplay = aliveStatusObj.deceasedDate || '';
  const isInactive = window.CTA.getMemberInactiveStatusForYear ? window.CTA.getMemberInactiveStatusForYear(r, currentDetailYear) : window.CTA.isMemberInactive(r);
  const detailTransferObj = window.CTA.getMemberTransferStatusForYear(r, currentDetailYear, { heqi, xieli, unit });
  const isTransferredOut = detailTransferObj.isOut;
  const isFemale = r.gender === '女' || unit === '組' || (!r.charity && Boolean(r.member));
  const genderDisplay = r.gender || (isFemale ? '女' : '男');
  const selfCodesDisplay = [r.member, isFemale ? '' : r.charity]
    .map(v => String(v || '').trim())
    .filter(Boolean)
    .join(' / ') || '—';
  const liveSpouse = getLiveSpouseSnapshot(currentDetailYear, r);
  const spouseName = liveSpouse.name || r.spouseName || '—';
  const hasSpouse = liveSpouse.hasSpouse;
  const spCodesRaw = [
    liveSpouse.member && liveSpouse.member !== '—' ? liveSpouse.member : '',
    liveSpouse.charity && liveSpouse.charity !== '—' ? liveSpouse.charity : ''
  ].map(v => String(v || '').trim()).filter(Boolean).join(' / ');
  const spouseCodesDisplay = hasSpouse
    ? (spCodesRaw || (r.spouseId && r.spouseId !== '—' ? r.spouseId : (r.member || '—')))
    : '—';
  const spouseDharma = hasSpouse ? (liveSpouse.dharmaName || r.spouseDharma || '—') : '—';
  const spouseAlive = hasSpouse ? (liveSpouse.alive || r.spouseAlive || '存') : '—';
  const isSpouseEligibleAtOpen = liveSpouse.eligibleCouple;

  const detailKey = [currentDetailYear, heqi, xieli, unit].join('|');
  const detailSet = records[detailKey];
  const detailRow = detailSet ? detailSet.rows.find(row =>
    (r.memberId && row.memberId === r.memberId) ||
    (r.charity && row.charity === r.charity && (!r.name || row.name === r.name)) ||
    (r.member && row.member === r.member && (!r.name || row.name === r.name)) ||
    row.id === r.id
  ) : null;
  const detailPayments = detailRow ? detailRow.payments : [];

  const heqiState = getTableState(currentDetailYear, heqi, detailKey);
  // 舊區已轉出時：不可再新增，但若尚有「無列帳日」的未列帳款項，仍允許刪除或退件
  const hasUnpostedLocal = detailPayments.some(p => !p.ledgerDate);
  const allowInactivePay = Boolean(isInactive && window.CTA.isInactiveMemberPaymentAllowed && window.CTA.isInactiveMemberPaymentAllowed(r));
  const isClosedAll = isHistoryMode || heqiState === '待審核' || heqiState === '待列帳' || isDeceased || (isInactive && !allowInactivePay);
  const canDeleteHere = !isClosedAll && (!isTransferredOut || hasUnpostedLocal);

  // 跨區比對：檢查同年度在「其他組隊」已登錄（含未列帳與已列帳）的繳款月份
  const externalPayments = collectExternalUnitPayments(currentDetailYear, r, detailKey);
  const externalByUnit = new Map();
  externalPayments.forEach(p => {
    const uLbl = p.paidUnit || '原組隊';
    if (!externalByUnit.has(uLbl)) externalByUnit.set(uLbl, []);
    externalByUnit.get(uLbl).push(Number(p.month));
  });

  const liveSpousePaidMonths = (hasSpouse && !isDeceased && liveSpouse && liveSpouse.eligibleCouple)
    ? (liveSpouse.payments || []).filter(p => Number(p.amount) > 0).map(p => Number(p.month))
    : [];
  const allOccupiedMonthsSet = new Set([
    ...detailPayments.map(p => Number(p.month)),
    ...externalPayments.map(p => Number(p.month)),
    ...liveSpousePaidMonths
  ].filter(m => m >= 1 && m <= 12));

  const hasAnyOccupiedMonth = allOccupiedMonthsSet.size > 0;
  const maxOccupiedMonth = Array.from(allOccupiedMonthsSet).reduce((mx, m) => Math.max(mx, m), 0);
  const autoNextStartMonth = maxOccupiedMonth + 1;

  let maxCount = (isClosedAll || isTransferredOut)
    ? 0
    : (hasAnyOccupiedMonth ? Math.max(0, 12 - autoNextStartMonth + 1) : 12);
  const feeStatus = getSnapshotFellowshipFeeStatus(currentDetailYear);
  const snapshotFee = feeStatus.ok ? feeStatus.amount : null;
  const hasValidFee = feeStatus.ok;
  const feeDisplayText = hasValidFee ? `${snapshotFee} / 月` : '資料異常';
  const feeHintText = hasValidFee ? `${snapshotFee} / 月` : '資料異常（請確認聯誼金設定）';
  const canBatchAdd = !isClosedAll && !isTransferredOut && maxCount > 0 && hasValidFee;

  const startMonthOptionsHtml = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    return `<div class="elegant-option" data-value="${m}">${m} 月</div>`;
  }).join('');

  const startMonthFieldHtml = `<div class="inline-underline-field custom-select-group ${!canBatchAdd ? 'disabled' : ''}">
          <label>起始月份：</label>
          <div class="elegant-select" id="wrapper-start-month">
            <input type="hidden" id="payment-start-month" value="${canBatchAdd ? (hasAnyOccupiedMonth ? autoNextStartMonth : '') : ''}">
            <div class="elegant-select-trigger ${!canBatchAdd ? 'disabled' : ''}" id="trigger-start-month">
              <span id="text-start-month">${canBatchAdd && hasAnyOccupiedMonth ? `${autoNextStartMonth} 月` : ''}</span>
              <span class="elegant-select-arrow">▾</span>
            </div>
            <div class="elegant-select-options hidden" id="options-start-month">
              ${startMonthOptionsHtml}
            </div>
          </div>
        </div>`;

  // 彈窗最下方：僅保留往生委員提示；帳務鎖定與異動轉入橫幅已移除
  const bannerList = [];
  if (isDeceased) {
    bannerList.push(`<div class="u-s-e952dde2">此委員已往生${deceasedDateDisplay ? `（${escapeHtml(deceasedDateDisplay)}）` : ''}，僅供查閱歷史繳款紀錄，不可進行任何繳款、修改或刪除作業。</div>`);
  }
  if (isInactive) {
    if (allowInactivePay) {
      bannerList.push(`<div class="u-s-8cdc18e0">此委員目前已停用（同修關係已同步解除），因「進階設定（停用委員）」已開啟，僅開放個人 ${feeHintText} 繳款。</div>`);
    } else {
      bannerList.push(`<div class="u-s-e952dde2">此委員已停用，僅供查閱歷史繳款紀錄，不可進行任何繳款、修改或刪除作業。</div>`);
    }
  }
  const hasFrozenRows = !isTransferredOut && externalPayments.length > 0;
  const frozenFootnoteHtml = hasFrozenRows
    ? `<div class="u-s-ba2de285"><strong>鎖定：</strong>因組隊異動採「人帳分離」，原組隊紀錄已鎖定留存；如需查詢原單位明細，請展開下方「歷年資料異動紀錄」至原組隊查詢。</div>`
    : '';

  // 彈窗最下方：可收合（縮合）的歷年資料異動紀錄表（支援10年以上多次搬家與存歿紀錄）
  const historyRecords = (window.CTA && typeof window.CTA.getMemberChangeHistory === 'function')
    ? window.CTA.getMemberChangeHistory(r)
    : [];
  const historySectionHtml = `
    <div class="u-s-c012df53">
      <button class="u-s-04285b0c" type="button" id="toggle-member-change-history">
        <span>歷年資料異動紀錄（共 ${historyRecords.length} 筆）</span>
        <span class="u-s-561e8018" id="toggle-member-change-history-arrow">▶ 展開</span>
      </button>
      <div id="member-change-history-body" class="hidden u-s-79dacf49">
        <div class="table-scroll u-s-eb3d8c8a">
          <table class="detail-table u-s-6ce2e8e1">
            <thead>
              <tr>
                <th class="u-s-9c41f609">異動日期</th>
                <th class="u-s-c78f4943">異動類別</th>
                <th>原單位（和氣／組隊）</th>
                <th>新單位／異動說明</th>
                <th>備註</th>
              </tr>
            </thead>
            <tbody>
              ${historyRecords.length > 0
                ? historyRecords.map(h => `
                  <tr>
                    <td class="u-s-f77025cf">${escapeHtml(h.date || '—')}</td>
                    <td>${escapeHtml(h.type || '組隊異動')}</td>
                    <td>${escapeHtml(h.fromUnit || '—')}</td>
                    <td>${escapeHtml(h.toUnit || '—')}</td>
                    <td>${escapeHtml(h.detail || '—')}</td>
                  </tr>
                `).join('')
                : '<tr><td colspan="5" class="empty u-s-80c0530b">尚無歷年資料異動紀錄</td></tr>'
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const bottomNoticesHtml = (bannerList.length > 0 || historyRecords.length > 0)
    ? `<div class="u-s-d9372313">${bannerList.join('')}${historySectionHtml}</div>`
    : `<div class="u-s-4a909ea7">${historySectionHtml}</div>`;

  const form = `
    <div class="member-section-title">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4a6b9c" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
      基本資料${r.memberId ? `（${escapeHtml(r.memberId)}）` : ''}
    </div>
    <div class="detail-grid member-info-grid">
      <div class="member-info-card"><small>受證年度</small><div class="member-info-val">${certYear}</div></div>
      <div class="member-info-card"><small>和氣名稱</small><div class="member-info-val">${heqi}</div></div>
      <div class="detail-grid-span-2 member-info-card"><small>組別名稱</small><div class="member-info-val">${unitName}</div></div>

      <div class="member-info-card"><small>委員 / 慈誠號</small><div class="member-info-val">${escapeHtml(selfCodesDisplay)}</div></div>
      <div class="member-info-card"><small>姓名（性別）</small><div class="member-info-val">${escapeHtml(r.name)}（${escapeHtml(genderDisplay)}）</div></div>
      <div class="member-info-card"><small>法號</small><div class="member-info-val">${escapeHtml(dharmaName)}</div></div>
      <div class="member-info-card"><small>存歿</small><div class="member-info-val">${isAlive}</div></div>

      <div class="member-info-card"><small>配偶委員 / 慈誠號</small><div class="member-info-val">${escapeHtml(spouseCodesDisplay)}</div></div>
      <div class="member-info-card"><small>配偶姓名</small><div class="member-info-val">${escapeHtml(hasSpouse ? spouseName : '—')}</div></div>
      <div class="member-info-card"><small>配偶法號</small><div class="member-info-val">${escapeHtml(spouseDharma)}</div></div>
      <div class="member-info-card"><small>配偶存歿</small><div class="member-info-val">${escapeHtml(spouseAlive)}</div></div>
    </div>

    <div class="u-s-0d457351">
      <label class="u-s-137275e7">備註：</label>
      <input type="text" id="remark-input" class="remark-input" placeholder="${(isDeceased || (isInactive && !allowInactivePay) || isHistoryMode) ? '無備註內容' : '請輸入備註內容...'}" value="${escapeHtml(r.remark || '')}" ${(isDeceased || (isInactive && !allowInactivePay) || isHistoryMode) ? 'disabled' : ''}>
    </div>

    <div class="bottom-split-grid">
      <div>
        <div class="member-section-title has-toolbar">
          <div class="u-s-597f459d">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5a4291" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
            ${currentDetailYear} 年繳款明細
          </div>
        </div>
        <div class="table-scroll u-s-fd9b23d1">
          <table class="detail-table member-payments-table">
            <thead>
              <tr>
                <th>繳款月份</th>
                <th>作業日</th>
                <th>結帳日</th>
                <th>列帳日</th>
                <th class="num-col">金額</th>
              </tr>
            </thead>
            <tbody>${[
              ...detailPayments.map(p => ({ ...p, _isFrozenExternal: false })),
              ...(!isTransferredOut ? externalPayments.map(p => ({ ...p, _isFrozenExternal: true })) : [])
            ].sort((a, b) => Number(b.month) - Number(a.month)).map(p => p._isFrozenExternal
              ? `<tr class="u-s-fff7e9fc" title="此筆為原單位【${escapeHtml(p.paidUnit || '')}】繳納紀錄，已鎖定不可異動">
                  <td class="u-s-d2abea56">${escapeHtml(p.month)} 月 <span class="status-badge member-tag draft">鎖定</span></td>
                  <td class="pay-date-cell u-s-d2abea56">${escapeHtml(p.date)}</td>
                  <td class="pay-date-cell u-s-d2abea56">${escapeHtml(p.settleDate || '')}</td>
                  <td class="pay-date-cell u-s-d2abea56">${escapeHtml(p.ledgerDate || '')}</td>
                  <td class="num-col u-s-d2abea56">${formatPaymentAmountCell(p.amount)}</td>
                </tr>`
              : `<tr>
                  <td>${escapeHtml(p.month)} 月${(hasSpouse && (p.isCouple || p.couple || p.fromCouple || p.sharedWithSpouse || isSpouseEligibleAtOpen)) ? ' <span class="status-badge member-tag">同修</span>' : ''}</td>
                  <td class="pay-date-cell">${escapeHtml(p.date)}</td>
                  <td class="pay-date-cell">${escapeHtml(p.settleDate || '')}</td>
                  <td class="pay-date-cell">${escapeHtml(p.ledgerDate || '')}</td>
                  <td class="num-col">${formatPaymentAmountCell(p.amount)}</td>
                </tr>`
            ).join('') || '<tr><td colspan="5" class="empty u-s-c8537b5c">目前尚無繳款紀錄</td></tr>'}</tbody>
          </table>
        </div>
        ${frozenFootnoteHtml}
      </div>

      <div class="u-s-a334ca4b">
        ${startMonthFieldHtml}

        <div class="inline-underline-field ${!canBatchAdd ? 'disabled' : ''}">
          <label for="payment-count">次數：</label>
          <input id="payment-count" type="number" min="${canBatchAdd ? 1 : 0}" max="${maxCount}" step="1" value="" class="elegant-input" ${!canBatchAdd ? 'disabled' : ''}>
        </div>

        <div class="inline-underline-field ${!canBatchAdd ? 'disabled' : ''}">
          <label>金額：</label>
          <input type="hidden" id="payment-amount" value="${hasValidFee ? snapshotFee : ''}">
          <div class="elegant-input" style="display:flex;align-items:center;pointer-events:none;background:transparent;${hasValidFee ? '' : 'color:#dc2626;font-weight:700;'}">${feeDisplayText}</div>
        </div>
        ${(!isClosedAll && !isTransferredOut && maxCount > 0 && !hasValidFee)
          ? `<div style="margin-top:6px;background:#fef2f2;border-left:4px solid #dc2626;color:#991b1b;font-weight:600;font-size:13.5px;line-height:1.5;padding:8px 12px;border-radius:4px;">${escapeHtml(feeStatus.message)}</div>`
          : ''}
        ${(() => {
          if (!hasSpouse || isDeceased) return '';
          const spPaidMonths = (liveSpouse.payments || []).filter(p => Number(p.amount) > 0).map(p => Number(p.month));
          const spHints = [];
          if (spPaidMonths.length > 0) {
            spHints.push(`<div class="u-s-ba2de285"><strong>配偶已繳款提醒：</strong>配偶（${escapeHtml(spouseName)}，${escapeHtml(formatMonthsRange(spPaidMonths))}）已登錄繳款，該月份不可重複繳款。</div>`);
          }
          if (isSpouseEligibleAtOpen && canBatchAdd) {
            spHints.unshift(`<div class="u-s-8cdc18e0">符合夫妻同修共繳資格</div>`);
          } else if (liveSpouse.inactive && canBatchAdd) {
            spHints.unshift(`<div class="u-s-8a7c9370">配偶（${escapeHtml(spouseName)}）目前已停用，夫妻同修暫停，僅可個人繳納 ${feeHintText}。</div>`);
          }
          return spHints.join('');
        })()}

        <div class="u-s-01195d1f">
          <button class="btn elegant-btn-add" id="savepay" ${!canBatchAdd ? 'disabled' : ''}>批次新增</button>
          <button class="btn elegant-btn-del" id="deletepay" ${!canDeleteHere ? 'disabled' : ''}>刪除</button>
        </div>
      </div>
    </div>

    ${bottomNoticesHtml}
  `;

  const hideSaveBtn = isClosedAll && !canDeleteHere;
  const saveBtnHtml = hideSaveBtn ? '' : '<button class="btn primary u-s-6deb9b30" id="modal-save">儲存</button>';

  modal('收入管理 / 編輯收入明細 / 詳細', form, `
    <button class="btn btn-shortcut" id="history">歷史繳款紀錄</button>
    <button class="btn" id="modal-leave">關閉</button>
    ${saveBtnHtml}
  `);

  const toggleHistBtn = $('toggle-member-change-history');
  if (toggleHistBtn) {
    toggleHistBtn.onclick = () => {
      const bodyEl = $('member-change-history-body');
      const arrowEl = $('toggle-member-change-history-arrow');
      if (!bodyEl) return;
      const isHidden = bodyEl.classList.toggle('hidden');
      if (arrowEl) arrowEl.textContent = isHidden ? '▶ 展開' : '▼ 收合';
    };
  }

  const activeTargetList = detailRow ? detailRow.payments : r.payments;
  const session = existingSession || {
    initialPaymentsJson: JSON.stringify(activeTargetList),
    initialMasterState: JSON.parse(JSON.stringify(getHeqiMaster(activeYear, heqi) || {}))
  };

  const computeQuarterSettleDate = (dateStr) => window.CTA.ReportHelper.computeQuarterSettleDate(dateStr, activeYear);

  const initialRemark = (r.remark || '').trim();
  const isDetailModalDirty = () => {
    const ov = $('overlay');
    const saveBtn = $('modal-save');
    if (!ov || ov.classList.contains('hidden') || !saveBtn || saveBtn.disabled) return false;
    const curRemark = $('remark-input') ? $('remark-input').value.trim() : initialRemark;
    const curStartMonth = !hasAnyOccupiedMonth && $('payment-start-month') ? $('payment-start-month').value.trim() : '';
    const curCount = $('payment-count') ? $('payment-count').value.trim() : '';
    const curAmount = $('payment-amount') ? $('payment-amount').value.trim() : '';
    const paymentsChanged = JSON.stringify(activeTargetList) !== session.initialPaymentsJson;
    return curRemark !== initialRemark || paymentsChanged || Boolean(curStartMonth) || Boolean(curCount) || Boolean(curAmount);
  };

  const rollbackUnsavedSession = () => {
    if (JSON.stringify(activeTargetList) !== session.initialPaymentsJson) {
      const restored = JSON.parse(session.initialPaymentsJson);
      activeTargetList.splice(0, activeTargetList.length, ...restored);
      if (session.initialMasterState && session.initialMasterState.status) {
        heqiMasterState[`${activeYear}|${heqi}`] = JSON.parse(JSON.stringify(session.initialMasterState));
      }
    }
  };

  const requestCloseDetailModal = () => {
    if (isDetailModalDirty()) {
      window.CTA.confirm('你的資料尚未儲存，確定要離開嗎？', '確定', () => {
        rollbackUnsavedSession();
        hideModal();
        render();
      });
    } else {
      hideModal();
    }
  };

  window.__searchIncomeRequestClose = requestCloseDetailModal;
  window.__searchIncomeIsModalDirty = isDetailModalDirty;

  $('modal-leave').onclick = requestCloseDetailModal;
  if ($('modal-save')) {
    $('modal-save').onclick = () => {
      // 二次檢核：按下「儲存」時再次驗證金額完整性、禁止竄改既有金額與核對新增金額
      const initialPaymentsList = (() => {
        try { return JSON.parse(session.initialPaymentsJson || '[]'); } catch (_) { return []; }
      
if (window.CTA && typeof window.CTA.ensureFellowshipFeeSeedLoaded === 'function') {
  window.CTA.ensureFellowshipFeeSeedLoaded().then(() => {
    try {
      if (localStorage.getItem('cta_fellowship_fee_settings_v5') === null) {
        if (typeof render === 'function') render();
      }
    } catch (_) {}
  });
}
})();
      const initialByMonth = new Map();
      initialPaymentsList.forEach(ip => {
        if (ip && ip.month != null) initialByMonth.set(Number(ip.month), ip);
      });
      const unpostedRows = activeTargetList.filter(p => p && !String(p.ledgerDate || '').trim());
      let checkedModalFeeStatus = null;

      for (const p of unpostedRows) {
        if (!isValidFeeMoney(p.amount)) {
          window.CTA.alert(`資料異常：${p.month} 月繳款金額無效（空值、0、負值或非整數），無法儲存。`);
          return;
        }
        const mNum = Number(p.month);
        if (initialByMonth.has(mNum)) {
          const orig = initialByMonth.get(mNum);
          if (!isValidFeeMoney(orig.amount) || Number(p.amount) !== Number(orig.amount)) {
            window.CTA.alert(`資料異常：${p.month} 月既有繳款金額遭異動（原 ${orig.amount} 元，現為 ${p.amount} 元），無法儲存。`);
            return;
          }
        } else {
          if (!checkedModalFeeStatus) checkedModalFeeStatus = getSnapshotFellowshipFeeStatus(activeYear);
          if (!checkedModalFeeStatus.ok) {
            window.CTA.alert(checkedModalFeeStatus.message);
            return;
          }
          if (Number(p.amount) !== checkedModalFeeStatus.amount) {
            window.CTA.alert(`金額驗證失敗：${p.month} 月新增繳款金額（${p.amount} 元）與現行 ${activeYear} 年度生效金額（${checkedModalFeeStatus.amount} 元）不符，無法儲存。`);
            return;
          }
        }
      }

      // 二次檢核：按下「儲存」時再次讀取最新資料異動表與配偶狀態
      const latestSpouse = getLiveSpouseSnapshot(activeYear, r);

      // 儲存前再次比對未列帳月份是否與配偶最新已登錄／已入帳月份衝突（僅「夫妻」共繳項目檢查）
      for (const p of unpostedRows) {
        if (p.payerType === '夫妻') {
          const conflictCheck = validateSpouseMonthConflict(latestSpouse, [Number(p.month)], Number(p.amount));
          if (!conflictCheck.ok) {
            window.CTA.alert(conflictCheck.message);
            return;
          }
        }
      }

      if ($('remark-input')) {
        const nextRemark = $('remark-input').value.trim();
        if (nextRemark !== initialRemark) {
          r.remark = nextRemark;
        }
      }
      // 只要繳款單【儲存】後，不論目前是否仍為「草稿中」，一律為所有尚未印上結帳日的繳款紀錄押上結帳日
      activeTargetList.forEach(p => {
        if (p && !String(p.settleDate || '').trim()) {
          p.settleDate = computeQuarterSettleDate(p.date);
        }
      });
      setHeqiStatusDirect(activeYear, heqi, '草稿中');
      persistIncomeDatasetsToWorkflow();
      toast('已儲存更新');
      hideModal();
      render();
    };
  }
  $('savepay').onclick = () => {
    if (isDeceased) {
      window.CTA.alert('此委員已往生，不可進行繳款作業！');
      return;
    }
    if (isInactive && !allowInactivePay) {
      window.CTA.alert('此委員已停用，不可進行繳款作業！');
      return;
    }
    if (isTransferredOut) {
      window.CTA.alert('此委員已轉出，不可於原單位新增繳款。');
      return;
    }
    if (!canBatchAdd) return;
    const startM = parseInt($('payment-start-month') ? $('payment-start-month').value : '', 10) || (hasAnyOccupiedMonth ? autoNextStartMonth : NaN);
    if (!Number.isFinite(startM) || startM < 1 || startM > 12) {
      window.CTA.alert('請先選擇起始月份！');
      return;
    }
    if (hasAnyOccupiedMonth && startM < autoNextStartMonth) {
      window.CTA.alert(`1～${maxOccupiedMonth} 月已於原單位登錄，本單位僅能自 ${autoNextStartMonth} 月起新增。`);
      return;
    }
    const allowedMax = Math.max(1, 12 - startM + 1);
    const cnt = parseInt($('payment-count') ? $('payment-count').value : '', 10);
    const rawAmtStr = $('payment-amount') ? String($('payment-amount').value ?? '').trim() : '';
    if (!Number.isFinite(cnt) || cnt < 1 || cnt > allowedMax) {
      window.CTA.alert(`請輸入有效的繳款次數（1 ~ ${allowedMax} 次）！`);
      if ($('payment-count')) $('payment-count').focus();
      return;
    }
    const feeCheck = getSnapshotFellowshipFeeStatus(activeYear);
    if (!feeCheck.ok) {
      window.CTA.alert(feeCheck.message);
      return;
    }
    const expectedFee = feeCheck.amount;
    if (!isValidFeeMoney(rawAmtStr)) {
      window.CTA.alert('資料異常：繳款金額為空值、0、負值或非整數，無法新增。', () => {
        payment(id, activeYear, baseKey, session);
      });
      return;
    }
    const amt = Number(rawAmtStr);
    if (amt !== expectedFee) {
      window.CTA.alert(`金額驗證失敗：送出金額（${amt} 元）與現行 ${activeYear} 年度生效聯誼金（${expectedFee} 元／月）不符，無法新增。`, () => {
        payment(id, activeYear, baseKey, session);
      });
      return;
    }
    const latestSpouseOnAdd = getLiveSpouseSnapshot(activeYear, r);

    const candidateMonths = [];
    for (let i = 0; i < cnt; i++) {
      const m = startM + i;
      if (m <= 12 && !allOccupiedMonthsSet.has(m)) {
        candidateMonths.push(m);
      }
    }
    const useCouplePay = Boolean(latestSpouseOnAdd.eligibleCouple);
    if (useCouplePay) {
      const monthConflict = validateSpouseMonthConflict(latestSpouseOnAdd, candidateMonths, amt);
      if (!monthConflict.ok) {
        window.CTA.alert(monthConflict.message);
        return;
      }
    }

    const todaySlash = window.CTA.getTodayDates().slash;
    const wasUnpaid = activeTargetList.filter(p => !p.ledgerDate).length === 0;
    let addedTotal = 0;
    for (const m of candidateMonths) {
      activeTargetList.push({
        month: m,
        amount: expectedFee,
        date: todaySlash,
        settleDate: '',
        ledgerDate: '',
        paidUnit: currentUnitFull,
        payerType: useCouplePay ? '夫妻' : '個人'
      });
      addedTotal += expectedFee;
    }
    if (addedTotal > 0) {
      adjustHeqiAmountDirect(activeYear, heqi, unit, addedTotal, wasUnpaid ? 1 : 0);
      toast(`已新增 ${cnt} 筆（共 ${money(addedTotal)} 元），請點擊「儲存」存檔。`);
    }
    payment(id, activeYear, baseKey, session);
    render();
  };
  $('deletepay').onclick = () => {
    if (!canDeleteHere) return;
    let targetIdx = -1;
    let maxUnpostedMonth = -1;
    activeTargetList.forEach((p, idx) => {
      if (!p.ledgerDate && Number(p.month) >= maxUnpostedMonth) {
        maxUnpostedMonth = Number(p.month);
        targetIdx = idx;
      }
    });
    if (targetIdx === -1) {
      window.CTA.alert('無可刪除的未列帳紀錄（已列帳不可刪除）。');
      return;
    }
    const removedMonth = activeTargetList[targetIdx].month;
    const removedAmt = Number(activeTargetList[targetIdx].amount || 0);
    activeTargetList.splice(targetIdx, 1);
    const nowUnpaid = activeTargetList.filter(p => !p.ledgerDate).length === 0;
    adjustHeqiAmountDirect(activeYear, heqi, unit, -removedAmt, nowUnpaid ? -1 : 0);
    toast(`已刪除 ${removedMonth} 月未列帳紀錄，請點擊「儲存」存檔。`);
    payment(id, activeYear, baseKey, session);
    render();
  };
  $('history').onclick = () => {
    if (JSON.stringify(activeTargetList) === session.initialPaymentsJson) {
      persistIncomeDatasetsToWorkflow();
    }
    const curYear = getCurrentYear();
    const qs = new URLSearchParams({
      code: r.member || r.charity || '',
      member: r.member || '',
      charity: r.charity || '',
      name: r.name || '',
      startYear: curYear,
      endYear: curYear,
      auto: '1'
    });
    window.open(`historypayment.html?${qs.toString()}`, '_blank');
  };

  const countInput = $('payment-count');
  const clampCount = () => {
    if (!countInput) return;
    if (maxCount === 0) {
      countInput.value = '';
      return;
    }
    const raw = countInput.value.trim();
    if (raw === '') return;
    const val = parseInt(raw, 10);
    if (!Number.isFinite(val) || val < 1) countInput.value = 1;
    else if (val > maxCount) countInput.value = maxCount;
  };
  if (countInput) {
    countInput.addEventListener('input', clampCount);
    countInput.addEventListener('change', clampCount);
    countInput.addEventListener('blur', clampCount);
  }

  setupCustomSelect('trigger-start-month', 'options-start-month', 'payment-start-month', 'text-start-month');

  const startMonthOptions = $('options-start-month');
  if (startMonthOptions && countInput) {
    startMonthOptions.querySelectorAll('.elegant-option').forEach(opt => {
      opt.addEventListener('click', () => {
        const startMonth = parseInt(opt.dataset.value, 10) || 1;
        maxCount = Math.max(1, 12 - startMonth + 1);
        countInput.max = String(maxCount);
        clampCount();
      });
    });
  }
}

// ==========================================
// 七、事件綁定與初始化啟動
// ==========================================
const syncHeqiWidth = window.CTA.bindSelectAutoWidth('heqi');
const syncXieliWidth = window.CTA.bindSelectAutoWidth('xieli');

const populateYearSelect = () => {
  const yrSel = $('current-year-display');
  if (!yrSel) return;
  const curY = getCurrentYear();
  const years = new Set([curY]);
  Object.keys(records).forEach(k => {
    const ry = k.split('|')[0];
    if (ry && /^\d{4}$/.test(ry)) years.add(ry);
  });
  const sortedYears = Array.from(years).sort((a, b) => Number(b) - Number(a));
  const prevVal = yrSel.value && years.has(yrSel.value) ? yrSel.value : curY;
  yrSel.innerHTML = sortedYears.map(y => `<option value="${y}" ${y === prevVal ? 'selected' : ''}>${y}</option>`).join('');
  yrSel.value = prevVal;
  yrSel.disabled = false;
};

const heqiXieliMap = new Map();
const rebuildHeqiXieliSelects = () => {
  const y = getSelectedYear();
  heqiXieliMap.clear();
  Object.keys(records).forEach(k => {
    const [ry, rh, rx] = k.split('|');
    if (ry !== y || !rh || !rx) return;
    if (!heqiXieliMap.has(rh)) heqiXieliMap.set(rh, new Set());
    heqiXieliMap.get(rh).add(rx);
  });

  const heqiSel = $('heqi');
  const prevHeqi = heqiSel.value;
  const compareHeqiOrder = (window.CTA && window.CTA.ReportHelper && window.CTA.ReportHelper.compareHeqiByRegionAndStroke)
    ? (a, b) => window.CTA.ReportHelper.compareHeqiByRegionAndStroke(a, b)
    : (a, b) => compareStroke(a, b);
  const heqiList = Array.from(heqiXieliMap.keys()).sort(compareHeqiOrder);
  heqiSel.innerHTML = `<option value="" ${prevHeqi && heqiList.includes(prevHeqi) ? '' : 'selected'} disabled>請選擇</option>` +
    heqiList.map(h => `<option value="${escapeHtml(h)}" ${h === prevHeqi ? 'selected' : ''}>${escapeHtml(h)}</option>`).join('');
  syncHeqiWidth();
  syncXieliOptionsForHeqi(heqiSel.value, true);
};

const syncXieliOptionsForHeqi = (selectedHeqi, preservePrev = false) => {
  const xieliSel = $('xieli');
  const prevXieli = preservePrev ? xieliSel.value : '';
  const xSet = selectedHeqi && heqiXieliMap.has(selectedHeqi) ? heqiXieliMap.get(selectedHeqi) : new Set();
  const xList = Array.from(xSet).sort((a, b) => compareStroke(a, b));
  const validX = xList.includes(prevXieli) ? prevXieli : '';
  xieliSel.innerHTML = `<option value="" ${validX ? '' : 'selected'} disabled>請選擇</option>` +
    xList.map(x => `<option value="${escapeHtml(x)}" ${x === validX ? 'selected' : ''}>${escapeHtml(x)}</option>`).join('');
  syncXieliWidth();
};

dataReady.then(() => {
  populateYearSelect();
  rebuildHeqiXieliSelects();
  const yrSel = $('current-year-display');
  if (yrSel && !yrSel.dataset.historyBound) {
    yrSel.dataset.historyBound = '1';
    yrSel.addEventListener('change', () => {
      activeKey = '';
      filtered = [];
      currentPage = 1;
      rebuildHeqiXieliSelects();
      render();
    });
  }
});

$('search').onclick = () => {
  const heqi = $('heqi');
  const xieli = $('xieli');
  const kwRaw = cleanTrim($('quick-search') ? $('quick-search').value : '');
  if ($('quick-search')) $('quick-search').value = kwRaw;

  heqi.classList.remove('highlight-error');
  xieli.classList.remove('highlight-error');

  if (kwRaw) {
    const filterHeqi = heqi.value.trim();
    const filterXieli = xieli.value.trim();
    const checkedUnitEl = document.querySelector('input[name="unit"]:checked');
    const filterUnit = checkedUnitEl ? checkedUnitEl.value : '';

    withButtonLoading('search', () => {
      dataReady.then(async () => {
        const y = getSelectedYear();
        const kw = kwRaw.toLowerCase();
        const matches = [];
        const seenMemberIds = new Set();
        Object.keys(records).forEach(k => {
          const [ry, rh, rx, ru] = k.split('|');
          if (ry !== y) return;
          (records[k].rows || []).forEach(r => {
            if (r.memberId) seenMemberIds.add(String(r.memberId).trim());
          });
          if (filterHeqi && rh !== filterHeqi) return;
          if (filterXieli && rx !== filterXieli) return;
          if (filterUnit && ru !== filterUnit) return;
          (records[k].rows || []).forEach(r => {
            const hit =
              String(r.name || '').toLowerCase().includes(kw) ||
              String(r.member || '').toLowerCase().includes(kw) ||
              String(r.charity || '').toLowerCase().includes(kw);
            if (hit) {
              matches.push({
                ...r,
                _setKey: k,
                unitLabel: `${rh} - ${rx} (${ru})`
              });
            }
          });
        });
        // LEFT JOIN 人員主檔 (member_master.json)：僅限當年度及未來年度 (>= 2026)，歷史年度嚴格讀取 data.json 封存快照
        if (Number(y) >= 2026 && window.CTA && typeof window.CTA.loadUnifiedMemberDirectory === 'function') {
          try {
            const dir = await window.CTA.loadUnifiedMemberDirectory();
            const masterList = (dir && Array.isArray(dir.members)) ? dir.members : (Array.isArray(dir) ? dir : []);
            masterList.forEach(m => {
              const mid = String(m.memberId || '').trim();
              if (!mid || seenMemberIds.has(mid)) return;
              const rh = String(m.heqi || '').trim();
              let rx = String(m.teamName || '').trim();
              const ru = String(m.unitType || (m.gender === '女' ? '組' : '隊')).trim();
              // 若 loadUnifiedMemberDirectory 回傳的 teamName/unitLabel 已含和氣名稱或 (隊)/(組)，先行清理避免重複組裝
              if (rh && rx.startsWith(`${rh} - `)) rx = rx.slice(rh.length + 3).trim();
              rx = rx.replace(/\s*\((?:隊|組)\)\s*$/, '').trim();
              if (filterHeqi && rh !== filterHeqi) return;
              if (filterXieli && rx !== filterXieli) return;
              if (filterUnit && ru !== filterUnit) return;
              const hit =
                String(m.name || '').toLowerCase().includes(kw) ||
                String(m.member || '').toLowerCase().includes(kw) ||
                String(m.charity || '').toLowerCase().includes(kw);
              if (hit) {
                const k = `${y}|${rh}|${rx}|${ru}`;
                matches.push({
                  ...m,
                  year: y,
                  paid: false,
                  payments: [],
                  remark: '',
                  _setKey: k,
                  _fromMasterOnly: true,
                  unitLabel: `${rh} - ${rx} (${ru})`
                });
              }
            });
          } catch (_) {}
        }
        const scopeTag = [filterHeqi, filterXieli, filterUnit ? `(${filterUnit})` : ''].filter(Boolean).join(' ');
        activeKey = `GLOBAL|${y}|${kwRaw}|${scopeTag}`;
        filtered = matches;
        currentPage = 1;
        withTableLoading(render);
      });
    });
    return;
  }

  let hasError = false;
  if (!heqi.value) { heqi.classList.add('highlight-error'); hasError = true; }
  if (!xieli.value) { xieli.classList.add('highlight-error'); hasError = true; }
  if (hasError) {
    (!heqi.value ? heqi : xieli).focus();
    return;
  }

  withButtonLoading('search', () => {
    dataReady.then(() => {
      activeKey = getKey();
      const paidCb = $('filter-paid-checkbox');
      if (paidCb) paidCb.checked = Number(getSelectedYear()) >= 2026;
      filtered = getSet().rows;
      currentPage = 1;
      withTableLoading(render);
    });
  });
};

$('reset').onclick = () => {
  withButtonLoading('reset', () => {
    $('heqi').value = '';
    syncXieliOptionsForHeqi('', false);
    syncHeqiWidth();
    $('heqi').classList.remove('highlight-error');
    $('xieli').classList.remove('highlight-error');
    document.querySelectorAll('input[name="unit"]').forEach(r => { delete r.dataset.userTouched; });
    document.querySelector('input[value="隊"]').checked = true;
    if ($('quick-search')) $('quick-search').value = '';
    $('filter-paid-checkbox').checked = false;
    if ($('show-inactive-checkbox')) $('show-inactive-checkbox').checked = false;
    activeKey = '';
    filtered = [];
    render();
  });
};

$('group-sheet').onclick = () => {
  const heqiEl = $('heqi');
  const heqiOptionsList = Array.from(heqiEl.options)
    .map(opt => opt.value.trim())
    .filter(Boolean);

  dataReady.then(() => {
    const currentYear = String(new Date().getFullYear());
    const selectedHeqi = heqiEl.value.trim();
    const unitVal = getUnit() || '隊';

    try {
      sessionStorage.setItem('cta_group_collection_sheet', JSON.stringify({
        year: currentYear,
        heqi: selectedHeqi,
        heqiOptions: heqiOptionsList,
        unit: unitVal
      }));
    } catch (_) {}

    const url = selectedHeqi
      ? `group_collection_sheet.html?heqi=${encodeURIComponent(selectedHeqi)}&unit=${encodeURIComponent(unitVal)}`
      : 'group_collection_sheet.html';
    window.open(url, '_blank');
  });
};

$('total').onclick = () => {
  const heqi = $('heqi');
  const year = getSelectedYear();
  if (!heqi.value) {
    heqi.classList.add('highlight-error');
    heqi.focus();
    return;
  }

  withButtonLoading('total', () => {
    dataReady.then(() => {
      const heqiValue = heqi.value;
      const summary = {
        隊: { total: 0, subgroups: [] },
        組: { total: 0, subgroups: [] }
      };

      Object.keys(records).forEach(k => {
        const [y, h, xieli, unit] = k.split('|');
        if (y === year && h === heqiValue && summary[unit]) {
          const amount = records[k].rows.reduce((sum, r) => sum + total(r), 0);
          if (amount > 0) {
            summary[unit].total += amount;
            const existing = summary[unit].subgroups.find(s => s.name === xieli);
            if (existing) existing.amount += amount;
            else summary[unit].subgroups.push({ name: xieli, amount });
          }
        }
      });

      const buildSubSection = unit => {
        const subs = summary[unit].subgroups;
        if (!subs.length) return '';
        const itemsHtml = subs.map(sub => `<a class="sub-link u-s-50b39283" data-unit="${unit}" data-xieli="${escapeHtml(sub.name)}"><span class="bullet u-s-4cb4383e">•</span><span class="sub-name">${escapeHtml(sub.name)}</span><strong class="sub-amt u-s-401ac766">${money(sub.amount)}</strong></a>`).join('');
        return `<div class="summary-sub-container u-s-fd95f0a9"><div class="sub-list u-s-23908f4c">${itemsHtml}</div></div>`;
      };

      const content = `
        <div class="total-summary">
          <div class="summary-item">
            <div class="summary-header u-s-a2fdec55">
              <span class="summary-label">和氣 (隊) 總額：</span>
              <strong class="summary-amount">${money(summary['隊'].total)}</strong>
            </div>
            ${buildSubSection('隊')}
          </div>
          <div class="summary-item u-s-b0043ef4">
            <div class="summary-header u-s-a2fdec55">
              <span class="summary-label">和氣 (組) 總額：</span>
              <strong class="summary-amount">${money(summary['組'].total)}</strong>
            </div>
            ${buildSubSection('組')}
          </div>
        </div>
      `;

      const heqiTotal = summary['隊'].total + summary['組'].total;
      const heqiState = getTableState(year, heqiValue);
      const canSubmitInTotal = (heqiState === '草稿中' || heqiState === '待修正') && heqiTotal > 0;
      const totalFootHtml = canSubmitInTotal
        ? '<button class="btn" id="total-close">關閉</button><button class="btn primary" id="total-submit">送審</button>'
        : '<button class="btn" id="total-close">關閉</button>';

      modal('和氣總金額', content, totalFootHtml);
      $('total-close').onclick = hideModal;

      if ($('total-submit')) {
        $('total-submit').onclick = () => {
          const preCheck = validateHeqiPaymentsForSubmit(year, heqiValue);
          if (!preCheck.ok) {
            window.CTA.alert(preCheck.message);
            return;
          }
          const targetSets = getHeqiSets(year, heqiValue);
          window.CTA.confirm(
            `確定送審「${escapeHtml(heqiValue)}」嗎？<br>送審後將轉為「待審核」。`,
            { title: '確認送審', okClass: 'btn primary', okText: '確認送審' },
            () => {
              const finalCheck = validateHeqiPaymentsForSubmit(year, heqiValue);
              if (!finalCheck.ok) {
                window.CTA.alert(finalCheck.message);
                return;
              }
              targetSets.forEach(s => { s.submitted = true; s.rejected = false; s.draft = false; });
              setHeqiStatusDirect(year, heqiValue, '待審核');
              persistIncomeDatasetsToWorkflow();
              hideModal();
              toast(`已送審「${heqiValue}」`);
              if (activeKey && !isGlobalSearch() && $('heqi').value === heqiValue) {
                withTableLoading(render);
              } else if (activeKey) {
                render();
              }
            }
          );
        };
      }

      document.querySelectorAll('.sub-link').forEach(link => {
        link.onclick = e => {
          e.preventDefault();
          syncXieliOptionsForHeqi(heqiValue, false);
          $('xieli').value = link.dataset.xieli;
          syncXieliWidth();
          document.querySelector(`input[name="unit"][value="${link.dataset.unit}"]`).checked = true;
          hideModal();
          $('search').click();
        };
      });
    });
  });
};

window.CTA.registerModalEsc('overlay', () => {
  if (typeof window.__searchIncomeRequestClose === 'function') {
    window.__searchIncomeRequestClose();
  } else {
    hideModal();
  }
});

window.CTA.bindFormLeaveGuard({
  isActive: () => {
    return typeof window.__searchIncomeIsModalDirty === 'function'
      ? Boolean(window.__searchIncomeIsModalDirty())
      : false;
  }
});

$('submit').onclick = () => {
  const y = getSelectedYear();
  const h = $('heqi').value;
  if (!h) {
    $('heqi').classList.add('highlight-error');
    $('heqi').focus();
    return;
  }
  const master = getHeqiMaster(y, h);
  if (master.status === '待審核') {
    window.CTA.alert(`「${h}」目前待審核，無需重複送審。`);
    return;
  }
  if (master.status === '待列帳') {
    window.CTA.alert(`「${h}」目前待列帳，無需重複送審。`);
    return;
  }
  const preSubmitCheck = validateHeqiPaymentsForSubmit(y, h);
  if (!preSubmitCheck.ok) {
    window.CTA.alert(preSubmitCheck.message);
    return;
  }

  const heqiSets = getHeqiSets(y, h);
  window.CTA.confirm(
    `確定送審「${h}」嗎？<br>送審後將轉為「待審核」。`,
    { title: '確認送審', okClass: 'btn primary', okText: '確認送審' },
    () => {
      const finalSubmitCheck = validateHeqiPaymentsForSubmit(y, h);
      if (!finalSubmitCheck.ok) {
        window.CTA.alert(finalSubmitCheck.message);
        return;
      }
      heqiSets.forEach(s => { s.submitted = true; s.rejected = false; s.draft = false; });
      setHeqiStatusDirect(y, h, '待審核');
      persistIncomeDatasetsToWorkflow();
      toast(`已送審「${h}」`);
      if (activeKey && !isGlobalSearch()) {
        withTableLoading(render);
      }
    }
  );
};

$('heqi').addEventListener('change', e => {
  e.target.classList.remove('highlight-error');
  const hVal = e.target.value;
  syncXieliOptionsForHeqi(hVal, false);
  const hState = hVal ? getTableState(getSelectedYear(), hVal) : '';
  const canShowSubmit = !isHistoryYear(getSelectedYear()) && Boolean(hVal) && (hState === '草稿中' || hState === '待修正');
  $('submit').disabled = !canShowSubmit;
  $('submit').classList.toggle('hidden', !canShowSubmit);
  const xieli = $('xieli');
  if (!xieli.value && !cleanTrim($('quick-search') ? $('quick-search').value : '')) {
    xieli.classList.add('highlight-error');
    xieli.focus();
  }
});

$('xieli').addEventListener('change', e => {
  e.target.classList.remove('highlight-error');
});

if ($('quick-search')) {
  $('quick-search').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('search').click();
    }
  });
}

document.querySelectorAll('input[name="unit"]').forEach(radio => {
  radio.onchange = () => {
    document.querySelectorAll('input[name="unit"]').forEach(r => { r.dataset.userTouched = '1'; });
  };
});

$('page-prev').onclick = () => {
  if (currentPage > 1) {
    currentPage--;
    render();
  }
};

$('page-next').onclick = () => {
  const itemsPerPage = parseInt($('per-page-select').value, 10) || 20;
  const isFilterPaid = !isGlobalSearch() && $('filter-paid-checkbox').checked;
  const isShowInactive = !$('show-inactive-checkbox') || $('show-inactive-checkbox').checked;
  const displayCount = filtered.filter(r => {
    const rowSetParts = (r._setKey || activeKey || '').split('|');
    const rowYear = rowSetParts[0] || getSelectedYear();
    const aliveInfo = window.CTA.getMemberAliveStatusForYear
      ? window.CTA.getMemberAliveStatusForYear(r, rowYear)
      : { alive: String(r.alive || '').trim(), deceasedDate: String(r.deceasedDate || '').trim() };
    if (aliveInfo.alive === '歿') {
      const dMatch = String(aliveInfo.deceasedDate || '').match(/^(\d{4})/);
      if (dMatch && Number(rowYear) > Number(dMatch[1])) return false;
    }
    if (!isShowInactive && (window.CTA.getMemberInactiveStatusForYear ? window.CTA.getMemberInactiveStatusForYear(r, rowYear) : window.CTA.isMemberInactive(r))) return false;
    if (isFilterPaid && total(r) <= 0) return false;
    return true;
  }).length;
  const totalPages = Math.ceil(displayCount / itemsPerPage);
  if (currentPage < totalPages) {
    currentPage++;
    render();
  }
};

$('filter-paid-checkbox').addEventListener('change', () => {
  currentPage = 1;
  withTableLoading(render, 150);
});

$('per-page-select').onchange = () => {
  currentPage = 1;
  withTableLoading(render, 300);
};

$('leave').onclick = () => { window.location.href = 'index.html'; };
$('close').onclick = () => {
  if (typeof window.__searchIncomeRequestClose === 'function') {
    window.__searchIncomeRequestClose();
  } else {
    hideModal();
  }
};

document.addEventListener('click', () => {
  document.querySelectorAll('.elegant-select-options').forEach(el => el.classList.add('hidden'));
});

// ==========================================
// 八、接收從「查詢收入明細」前往繳款之自動定位與開啟詳細彈窗
// ==========================================
(function initFromInquireGotoPay() {
  const params = new URLSearchParams(window.location.search);
  let payload = null;
  try {
    const raw = sessionStorage.getItem('cta_goto_edit_income_detail');
    if (raw) {
      payload = JSON.parse(raw);
      sessionStorage.removeItem('cta_goto_edit_income_detail');
    }
  } catch (_) {}

  if (!payload && params.get('openDetail') === '1') {
    payload = {
      year: params.get('year') || '2026',
      heqi: params.get('heqi') || '',
      xieli: params.get('xieli') || '',
      unit: params.get('unit') || '隊',
      member: params.get('member') || '',
      charity: params.get('charity') || '',
      name: params.get('name') || ''
    };
  }

  if (!payload || !payload.heqi || !payload.xieli) return;

  dataReady.then(() => {
    const y = String(payload.year || '2026');
    const h = String(payload.heqi || '').trim();
    const x = String(payload.xieli || '').trim();
    const u = (payload.unit === '組') ? '組' : '隊';

    const ensureOption = (sel, val) => {
      if (!val) return;
      if (![...sel.options].some(o => o.value === val)) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val;
        sel.appendChild(opt);
      }
      sel.value = val;
    };

    ensureOption($('heqi'), h);
    syncXieliOptionsForHeqi(h, false);
    ensureOption($('xieli'), x);
    syncHeqiWidth();
    syncXieliWidth();
    $('heqi').classList.remove('highlight-error');
    $('xieli').classList.remove('highlight-error');

    const unitRadio = document.querySelector(`input[name="unit"][value="${u}"]`);
    if (unitRadio) unitRadio.checked = true;

    const targetKey = [y, h, x, u].join('|');
    const set = getSet(targetKey);

    const findMatch = (rows) => rows.find(row =>
      (payload.member && row.member === payload.member && row.name === payload.name) ||
      (payload.charity && row.charity === payload.charity && row.name === payload.name) ||
      (payload.member && row.member === payload.member) ||
      (payload.charity && row.charity === payload.charity) ||
      (payload.name && row.name === payload.name)
    );

    let matchedRow = findMatch(set.rows);
    if (!matchedRow && payload.memberRecord) {
      const nextId = set.rows.reduce((mx, r) => Math.max(mx, Number(r.id) || 0), 0) + 1;
      matchedRow = {
        id: nextId,
        year: y,
        paid: Array.isArray(payload.memberRecord.payments) ? payload.memberRecord.payments.filter(p => Boolean(String(p.ledgerDate || '').trim())).length : 0,
        ...payload.memberRecord
      };
      set.rows.push(matchedRow);
      set.rows = sortMembersByUnit(set.rows, u);
    }

    activeKey = targetKey;
    filtered = set.rows;
    currentPage = 1;
    render();

    if (matchedRow) {
      payment(matchedRow.id, y, targetKey);
    }
  });

if (window.CTA && typeof window.CTA.ensureFellowshipFeeSeedLoaded === 'function') {
  window.CTA.ensureFellowshipFeeSeedLoaded().then(() => {
    try {
      if (localStorage.getItem('cta_fellowship_fee_settings_v5') === null) {
        if (typeof render === 'function') render();
      }
    } catch (_) {}
  });
}
})();

render();

if (window.CTA && typeof window.CTA.ensureFellowshipFeeSeedLoaded === 'function') {
  window.CTA.ensureFellowshipFeeSeedLoaded().then(() => {
    try {
      if (localStorage.getItem('cta_fellowship_fee_settings_v5') === null) {
        if (typeof render === 'function') render();

// ==========================================
// 九、多人批次繳款（組隊名單勾選／全選 + 批次新增與儲存）
// ==========================================
(function initBatchPayModal() {
  const batchOverlay = $('batch-pay-overlay');
  const batchBtn = $('batch-pay');
  if (!batchOverlay || !batchBtn) return;

  let batchSelectedIds = new Set();
  let batchInitialSnapshot = '';
  let batchContext = null;

  const getBatchContext = () => {
    if (!activeKey) return null;
    const parts = activeKey.split('|');
    let year, heqi, xieli, unit;
    if (isGlobalSearch()) {
      year = parts[1] || getSelectedYear();
      heqi = $('heqi') ? cleanTrim($('heqi').value) : '';
      xieli = $('xieli') ? cleanTrim($('xieli').value) : '';
      unit = getUnit();
    } else {
      year = parts[0] || getSelectedYear();
      heqi = parts[1] || ($('heqi') ? cleanTrim($('heqi').value) : '');
      xieli = parts[2] || ($('xieli') ? cleanTrim($('xieli').value) : '');
      unit = parts[3] || getUnit();
    }
    if (!heqi || !xieli || !unit) return null;
    const setKey = [year, heqi, xieli, unit].join('|');
    const setObj = getSet(setKey);
    return { year, heqi, xieli, unit, setKey, setObj };
  };

  const isRowSelectableForBatch = (row, year, ctx) => {
    if (!row) return { ok: false, reason: '無效資料' };
    const aliveInfo = window.CTA.getMemberAliveStatusForYear
      ? window.CTA.getMemberAliveStatusForYear(row, year)
      : { alive: String(row.alive || '').trim() };
    if (aliveInfo.alive === '歿') return { ok: false, reason: '往生' };
    const transferObj = window.CTA.getMemberTransferStatusForYear
      ? window.CTA.getMemberTransferStatusForYear(row, year, ctx)
      : { isOut: false };
    if (transferObj.isOut) return { ok: false, reason: '已轉出' };
    const isInactiveRow = window.CTA.getMemberInactiveStatusForYear
      ? window.CTA.getMemberInactiveStatusForYear(row, year)
      : window.CTA.isMemberInactive(row);
    const allowInactivePay = Boolean(isInactiveRow && window.CTA.isInactiveMemberPaymentAllowed && window.CTA.isInactiveMemberPaymentAllowed(row));
    if (isInactiveRow && !allowInactivePay) return { ok: false, reason: '停用' };
    return { ok: true, reason: '' };
  };

  const getRowOccupiedMonths = (row, year, setKey) => {
    const occupied = new Set();
    (row.payments || []).forEach(p => {
      const m = Number(p && p.month);
      if (m >= 1 && m <= 12) occupied.add(m);
    });
    collectExternalUnitPayments(year, row, setKey).forEach(p => {
      const m = Number(p && p.month);
      if (m >= 1 && m <= 12) occupied.add(m);
    });
    return occupied;
  };

  const updateBatchSummary = () => {
    if (!batchContext) return;
    const { year, setKey, setObj } = batchContext;
    const feeSt = getSnapshotFellowshipFeeStatus(year);
    const feeDisplay = $('batch-fee-display');
    const feeHidden = $('batch-payment-amount');
    const warnBox = $('batch-warning-box');
    const addBtn = $('batch-add-btn');

    if (feeSt.ok) {
      feeDisplay.textContent = `${feeSt.amount} / 月`;
      feeDisplay.classList.remove('is-error');
      feeHidden.value = String(feeSt.amount);
    } else {
      feeDisplay.textContent = '資料異常';
      feeDisplay.classList.add('is-error');
      feeHidden.value = '';
    }

    const startM = parseInt($('batch-start-month').value, 10) || 1;
    const cnt = parseInt($('batch-payment-count').value, 10) || 0;
    const rows = Array.isArray(setObj.rows) ? setObj.rows : [];
    const selectedRows = rows.filter(r => batchSelectedIds.has(r.id));

    let estItems = 0;
    let blockedByMonth = 0;
    selectedRows.forEach(r => {
      const occ = getRowOccupiedMonths(r, year, setKey);
      let addedForRow = 0;
      for (let i = 0; i < Math.max(0, cnt); i++) {
        const m = startM + i;
        if (m > 12) break;
        if (!occ.has(m)) addedForRow++;
      }
      if (cnt > 0 && addedForRow === 0) blockedByMonth++;
      estItems += addedForRow;
    });

    const estAmt = feeSt.ok ? estItems * feeSt.amount : 0;
    $('batch-selected-count').textContent = `已勾選 ${selectedRows.length} 人`;
    if ($('batch-est-items')) $('batch-est-items').textContent = String(estItems);
    if ($('batch-est-amount')) $('batch-est-amount').textContent = money(estAmt);

    const warnings = [];
    if (!feeSt.ok) warnings.push(feeSt.message);
    if (blockedByMonth > 0) {
      warnings.push(`有 ${blockedByMonth} 位已勾選人員在所選月份區間已有繳款紀錄，將自動略過重複月份。`);
    }
    if (warnings.length > 0) {
      warnBox.innerHTML = warnings.map(escapeHtml).join('<br>');
      warnBox.classList.remove('hidden');
    } else {
      warnBox.classList.add('hidden');
    }

    const canSubmit = !isHistoryYear(year) && getTableState(year, batchContext.heqi, setKey) !== '待審核' && getTableState(year, batchContext.heqi, setKey) !== '待列帳';
    addBtn.disabled = !feeSt.ok || !canSubmit;
    if ($('batch-save')) $('batch-save').disabled = !canSubmit;
  };

  const renderBatchMemberList = () => {
    if (!batchContext) return;
    const { year, heqi, xieli, unit, setKey, setObj } = batchContext;
    const rows = sortMembersByUnit(Array.isArray(setObj.rows) ? setObj.rows : [], unit);
    const tbody = $('batch-member-tbody');
    const checkAllEl = $('batch-check-all');

    const selectableRows = rows.filter(r => isRowSelectableForBatch(r, year, { heqi, xieli, unit }).ok);
    const validSelectedCount = selectableRows.filter(r => batchSelectedIds.has(r.id)).length;

    if (checkAllEl) {
      checkAllEl.disabled = selectableRows.length === 0;
      checkAllEl.checked = selectableRows.length > 0 && validSelectedCount === selectableRows.length;
      checkAllEl.indeterminate = validSelectedCount > 0 && validSelectedCount < selectableRows.length;
    }

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty">此組隊尚無名單資料</td></tr>';
      updateBatchSummary();
      return;
    }

    tbody.innerHTML = rows.map((r, idx) => {
      const check = isRowSelectableForBatch(r, year, { heqi, xieli, unit });
      const codes = [r.member, r.charity].map(v => String(v || '').trim()).filter(Boolean).join(' / ') || '—';
      const extPays = collectExternalUnitPayments(year, r, setKey);
      const spSnap = getLiveSpouseSnapshot(year, r);
      const spPays = (spSnap && spSnap.eligibleCouple && Array.isArray(spSnap.payments)) ? spSnap.payments : [];
      const ownPays = Array.isArray(r.payments) ? r.payments : [];
      const mergedPays = [...ownPays, ...extPays, ...spPays];
      const lockedCount = mergedPays.filter(p => Boolean(String((p && p.settleDate) || '').trim())).length;
      const postedCount = mergedPays.filter(p => Boolean(String((p && p.ledgerDate) || '').trim())).length;
      const draftCount = mergedPays.filter(p => p && !String(p.ledgerDate || '').trim()).length;
      const paidMonths = Array.from(new Set(
        mergedPays
          .map(p => Number(p && p.month))
          .filter(m => Number.isFinite(m) && m >= 1 && m <= 12)
      )).sort((a, b) => a - b);
      const statusText = paidMonths.length > 0
        ? `<span class="u-s-f77025cf">${escapeHtml(paidMonths.join(','))}</span>`
        : '';
      const isChecked = check.ok && batchSelectedIds.has(r.id);

      return `
        <tr class="${check.ok ? '' : 'is-blocked'}">
          <td class="center"><input type="checkbox" class="submit-row-checkbox batch-row-chk" data-id="${r.id}" ${isChecked ? 'checked' : ''} ${check.ok ? '' : 'disabled'}></td>
          <td class="center">${idx + 1}</td>
          <td>${escapeHtml(r.name || '')}${renderMemberStatusBadges(r, year, { heqi, xieli, unit })}</td>
          <td>${escapeHtml(codes)}</td>
          <td class="center">${draftCount}</td>
          <td class="center">${postedCount}</td>
          <td class="center">${statusText}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.batch-row-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const rid = Number(e.currentTarget.dataset.id);
        if (e.currentTarget.checked) batchSelectedIds.add(rid);
        else batchSelectedIds.delete(rid);
        renderBatchMemberList();
      });
    });

    updateBatchSummary();
  };

  const initBatchMonthOptions = () => {
    const optBox = $('options-batch-start-month');
    const trigger = $('trigger-batch-start-month');
    const hidden = $('batch-start-month');
    const text = $('text-batch-start-month');
    if (!optBox || !trigger || !hidden || !text) return;

    optBox.innerHTML = Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      return `<div class="elegant-option ${String(m) === hidden.value ? 'selected' : ''}" data-value="${m}">${m} 月</div>`;
    }).join('');

    trigger.onclick = (e) => {
      e.stopPropagation();
      optBox.classList.toggle('hidden');
    };

    optBox.querySelectorAll('.elegant-option').forEach(opt => {
      opt.onclick = (e) => {
        e.stopPropagation();
        hidden.value = opt.dataset.value;
        text.textContent = opt.textContent;
        optBox.querySelectorAll('.elegant-option').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        optBox.classList.add('hidden');
        updateBatchSummary();
      };
    });
  };
  initBatchMonthOptions();

  const openBatchPayModal = () => {
    const ctx = getBatchContext();
    if (!ctx) {
      window.CTA.alert('請先選擇年份、合心和氣、互愛協力與單位並點擊「搜尋」後，再使用多人批次繳款。');
      return;
    }
    batchContext = ctx;
    batchSelectedIds = new Set();
    batchInitialSnapshot = JSON.stringify(ctx.setObj.rows || []);
    $('batch-modal-title').textContent = `收入管理 / 多人批次繳款｜${ctx.year} 年度 ${ctx.heqi} - ${ctx.xieli} (${ctx.unit})`;
    $('batch-start-month').value = '1';
    $('text-batch-start-month').textContent = '1 月';
    $('batch-payment-count').value = '1';
    renderBatchMemberList();
    batchOverlay.classList.remove('hidden');
  };

  const closeBatchPayModal = (forceRollback = false) => {
    if (forceRollback && batchContext) {
      const restored = JSON.parse(batchInitialSnapshot || '[]');
      batchContext.setObj.rows.splice(0, batchContext.setObj.rows.length, ...restored);
      initHeqiMasterFromRecords(batchContext.year, batchContext.heqi);
      filtered = batchContext.setObj.rows;
      render();
    }
    batchOverlay.classList.add('hidden');
    batchContext = null;
  };

  const isBatchDirty = () => {
    if (batchOverlay.classList.contains('hidden') || !batchContext) return false;
    return JSON.stringify(batchContext.setObj.rows || []) !== batchInitialSnapshot;
  };

  const requestCloseBatch = () => {
    if (isBatchDirty()) {
      window.CTA.confirm('你的批次繳款資料尚未儲存，確定要離開嗎？', '確定', () => {
        closeBatchPayModal(true);
      });
    } else {
      closeBatchPayModal(false);
    }
  };

  batchBtn.addEventListener('click', openBatchPayModal);
  $('batch-close').addEventListener('click', requestCloseBatch);
  $('batch-cancel').addEventListener('click', requestCloseBatch);
  window.CTA.registerModalEsc('batch-pay-overlay', requestCloseBatch);

  $('batch-check-all').addEventListener('change', (e) => {
    if (!batchContext) return;
    const { year, heqi, xieli, unit, setObj } = batchContext;
    const rows = Array.isArray(setObj.rows) ? setObj.rows : [];
    if (e.target.checked) {
      rows.forEach(r => {
        if (isRowSelectableForBatch(r, year, { heqi, xieli, unit }).ok) {
          batchSelectedIds.add(r.id);
        }
      });
    } else {
      batchSelectedIds.clear();
    }
    renderBatchMemberList();
  });

  const resetBatchDraft = () => {
    if (!batchContext) {
      batchSelectedIds.clear();
      return;
    }
    const restored = JSON.parse(batchInitialSnapshot || '[]');
    batchContext.setObj.rows.splice(0, batchContext.setObj.rows.length, ...restored);
    batchSelectedIds.clear();
    if ($('batch-start-month')) $('batch-start-month').value = '1';
    if ($('batch-payment-count')) $('batch-payment-count').value = '1';
    initHeqiMasterFromRecords(batchContext.year, batchContext.heqi);
    filtered = batchContext.setObj.rows;
    render();
    renderBatchMemberList();
    updateBatchSummary();
  };

  $('batch-clear-btn').addEventListener('click', () => {
    if (!batchContext) return;
    const msg = '確定重設並捨棄未儲存的變更？';
    const performReset = () => {
      resetBatchDraft();
      if (typeof window.CTA.toast === 'function') {
        window.CTA.toast('已重新設定為未儲存狀態');
      }
    };
    if (window.CTA && typeof window.CTA.confirm === 'function') {
      window.CTA.confirm(msg, '確定', performReset);
    } else if (window.confirm(msg)) {
      performReset();
    }
  });

  $('batch-payment-count').addEventListener('input', updateBatchSummary);
  $('batch-payment-count').addEventListener('change', updateBatchSummary);

  $('batch-add-btn').addEventListener('click', () => {
    if (!batchContext) return;
    const { year, heqi, xieli, unit, setKey, setObj } = batchContext;
    const feeSt = getSnapshotFellowshipFeeStatus(year);
    if (!feeSt.ok) {
      window.CTA.alert(feeSt.message);
      return;
    }
    const startM = parseInt($('batch-start-month').value, 10) || 1;
    const cnt = parseInt($('batch-payment-count').value, 10);
    if (!Number.isFinite(cnt) || cnt < 1 || cnt > 12) {
      window.CTA.alert('請輸入有效的繳款次數（1 ~ 12 次）！');
      return;
    }
    const selectedRows = (setObj.rows || []).filter(r => batchSelectedIds.has(r.id));
    if (selectedRows.length === 0) {
      window.CTA.alert('請先勾選至少一位組隊人員！');
      return;
    }

    const todaySlash = window.CTA.getTodayDates().slash;
    const unitFull = `${heqi} - ${xieli} (${unit})`;
    let addedPeople = 0;
    let addedItems = 0;
    let addedAmount = 0;
    const skippedMessages = [];

    selectedRows.forEach(r => {
      const check = isRowSelectableForBatch(r, year, { heqi, xieli, unit });
      if (!check.ok) {
        skippedMessages.push(`${r.name}（${check.reason}）`);
        return;
      }
      const spSnap = getLiveSpouseSnapshot(year, r);
      const occ = getRowOccupiedMonths(r, year, setKey);
      const candMonths = [];
      for (let i = 0; i < cnt; i++) {
        const m = startM + i;
        if (m <= 12 && !occ.has(m)) candMonths.push(m);
      }
      if (candMonths.length === 0) return;

      const useCouple = Boolean(spSnap.eligibleCouple);
      let finalMonths = candMonths;
      if (useCouple) {
        const conflict = validateSpouseMonthConflict(spSnap, candMonths, feeSt.amount);
        if (!conflict.ok) {
          const spMonths = new Set((spSnap.payments || []).map(p => Number(p.month)));
          finalMonths = candMonths.filter(m => !spMonths.has(m));
          if (finalMonths.length === 0) {
            skippedMessages.push(`${r.name}（配偶已繳款）`);
            return;
          }
        }
      }

      if (!Array.isArray(r.payments)) r.payments = [];
      const wasUnpaid = currentPayments(r).length === 0;
      let rowAdded = 0;
      finalMonths.forEach(m => {
        r.payments.push({
          month: m,
          amount: feeSt.amount,
          date: todaySlash,
          settleDate: '',
          ledgerDate: '',
          paidUnit: unitFull,
          payerType: useCouple ? '夫妻' : '個人'
        });
        rowAdded += feeSt.amount;
        addedItems++;
      });
      if (rowAdded > 0) {
        r.paid = r.payments.filter(p => Boolean(String(p.ledgerDate || '').trim())).length;
        addedPeople++;
        addedAmount += rowAdded;
        adjustHeqiAmountDirect(year, heqi, unit, rowAdded, wasUnpaid ? 1 : 0);
      }
    });

    if (addedItems === 0) {
      window.CTA.alert('所選人員在指定月份皆已有繳款紀錄或不可繳款，未新增任何明細。');
      return;
    }

    let msg = `已批次新增 ${addedPeople} 人、共 ${addedItems} 筆（${money(addedAmount)} 元），請按「儲存」存檔。`;
    if (skippedMessages.length > 0) {
      msg += ` 已略過：${skippedMessages.join('、')}`;
    }
    toast(msg, 3800);
    renderBatchMemberList();
    filtered = setObj.rows;
    render();
  });

  $('batch-save').addEventListener('click', () => {
    if (!batchContext) return;
    const { year, heqi, setObj } = batchContext;
    const rows = Array.isArray(setObj.rows) ? setObj.rows : [];
    for (const r of rows) {
      for (const p of (r.payments || [])) {
        if (!p || String(p.ledgerDate || '').trim()) continue;
        if (!isValidFeeMoney(p.amount)) {
          window.CTA.alert(`資料異常：${r.name || '會員'}（${p.month} 月）繳款金額無效，無法儲存。`);
          return;
        }
      }
    }
    const settleDateFn = window.CTA.ReportHelper.computeQuarterSettleDate;
    rows.forEach(r => {
      (r.payments || []).forEach(p => {
        if (p && !String(p.settleDate || '').trim()) {
          p.settleDate = settleDateFn(p.date, year);
        }
      });
    });
    setHeqiStatusDirect(year, heqi, '草稿中');
    persistIncomeDatasetsToWorkflow();
    batchInitialSnapshot = JSON.stringify(rows);
    toast('已儲存多人批次繳款資料');
    closeBatchPayModal(false);
    filtered = rows;
    render();
  });
})();

render();
      }
    } catch (_) {}
  });
}
})();
