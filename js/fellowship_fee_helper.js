(() => {
  'use strict';
  if (!window.CTA) window.CTA = {};

  const STORAGE_KEY = 'cta_fellowship_fee_settings_v5';
  const TEST_OVERRIDE_KEY = 'cta_fellowship_fee_test_delay_ms';

  // 初始範例資料（僅在 localStorage 尚未建立設定鍵值時使用）
  const INITIAL_SEED_RECORDS = [
    {
      id: 'fee_2010',
      effectiveYear: 2010,
      manager: '蔡1',
      updatedAt: '2009/12/15 10:00',
      editedAt: '2009/12/20 15:20',
      amount: 100
    },
    {
      id: 'fee_2023',
      effectiveYear: 2023,
      manager: '張1',
      updatedAt: '2022/11/20 14:30',
      editedAt: '2022/11/28 09:45',
      amount: 200
    }
  ];

  const isValidFeeAmount = (raw) => {
    if (raw === null || raw === undefined) return false;
    const str = String(raw).trim();
    if (!str) return false;
    if (!/^\d+$/.test(str)) return false;
    const n = Number(str);
    return Number.isFinite(n) && Number.isInteger(n) && n > 0;
  };

  const getTestDelayMs = () => {
    try {
      const v = localStorage.getItem(TEST_OVERRIDE_KEY);
      if (v === null || v === '') return 60000;
      const n = Number(v);
      return Number.isFinite(n) ? n : 60000;
    } catch (_) {
      return 60000;
    }
  };

  const isTestModeEnabled = () => getTestDelayMs() >= 0;

  const readFeeRecordsState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        return { ok: true, records: INITIAL_SEED_RECORDS.slice(), isSeed: true, code: 'OK', message: '' };
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return {
          ok: false,
          records: [],
          isSeed: false,
          code: 'DATA_ANOMALY',
          message: '資料異常：聯誼金設定資料格式錯誤，請聯繫系統管理員。'
        };
      }
      if (parsed.length === 0) {
        return {
          ok: false,
          records: [],
          isSeed: false,
          code: 'DATA_ANOMALY',
          message: '資料異常：聯誼金設定表無任何紀錄（空值），請聯繫系統管理員。'
        };
      }
      return { ok: true, records: parsed, isSeed: false, code: 'OK', message: '' };
    } catch (_) {
      return {
        ok: false,
        records: [],
        isSeed: false,
        code: 'DATA_ANOMALY',
        message: '資料異常：聯誼金設定資料無法解析，請聯繫系統管理員。'
      };
    }
  };

  const loadFellowshipFeeRecords = () => readFeeRecordsState().records;

  const getItemEffectiveAtMs = (item) => {
    if (!item) return 0;
    const eff = Number(item.effectiveAtMs);
    if (Number.isFinite(eff) && eff > 0) return eff;
    const delayMs = getTestDelayMs();
    const created = Number(item.createdAtMs);
    if (delayMs >= 0 && Number.isFinite(created) && created > 0) return created + delayMs;
    return 0;
  };

  const isFellowshipFeeEffective = (item, nowMs = Date.now()) => {
    if (!item) return false;
    const delayMs = getTestDelayMs();
    const effMs = getItemEffectiveAtMs(item);
    if (delayMs >= 0 && effMs > 0) {
      return nowMs >= effMs;
    }
    const curYear = new Date(nowMs).getFullYear();
    return Number(item.effectiveYear) <= curYear;
  };

  const isEffectiveForTargetYear = (item, targetYear, curYear, nowMs, testMode) => {
    if (!isFellowshipFeeEffective(item, nowMs)) return false;
    const itemYear = Number(item.effectiveYear);
    if (itemYear <= targetYear) return true;
    // 測試模式（delayMs >= 0）：當年度或未來年度的新單，只要 1 分鐘倒數已到期（effMs > 0），立即啟用套用
    if (testMode && targetYear >= curYear && getItemEffectiveAtMs(item) > 0) {
      return true;
    }
    return false;
  };

  const getFellowshipFeeStatus = (targetYear = null, nowMs = Date.now()) => {
    const state = readFeeRecordsState();
    if (!state.ok) {
      return { ok: false, code: 'DATA_ANOMALY', amount: null, record: null, message: state.message };
    }

    const curYear = new Date(nowMs).getFullYear();
    const year = Number(targetYear) || curYear;
    const testMode = isTestModeEnabled();

    const effectiveList = state.records
      .filter(r => isEffectiveForTargetYear(r, year, curYear, nowMs, testMode))
      .sort((a, b) => {
        const effA = getItemEffectiveAtMs(a);
        const effB = getItemEffectiveAtMs(b);
        const testActiveA = (testMode && year >= curYear && effA > 0) ? 1 : 0;
        const testActiveB = (testMode && year >= curYear && effB > 0) ? 1 : 0;
        if (testActiveA !== testActiveB) return testActiveB - testActiveA;
        if (testActiveA && testActiveB && effA !== effB) return effB - effA;
        const yearDiff = Number(b.effectiveYear) - Number(a.effectiveYear);
        if (yearDiff !== 0) return yearDiff;
        return Number(effB || b.createdAtMs || 0) - Number(effA || a.createdAtMs || 0);
      });

    if (effectiveList.length === 0) {
      return {
        ok: false,
        code: 'DATA_ANOMALY',
        amount: null,
        record: null,
        message: `資料異常：查無 ${year} 年度可溯源的已生效聯誼金設定，請聯繫系統管理員。`
      };
    }

    const latest = effectiveList[0];
    const rawAmt = latest ? latest.amount : undefined;
    if (!isValidFeeAmount(rawAmt)) {
      let detail = '金額無效';
      if (rawAmt === null || rawAmt === undefined || String(rawAmt).trim() === '') {
        detail = '金額為空值';
      } else if (Number(rawAmt) === 0) {
        detail = '金額為 0';
      } else if (Number(rawAmt) < 0) {
        detail = `金額為負值（${rawAmt}）`;
      } else {
        detail = `金額格式異常（${rawAmt}）`;
      }
      return {
        ok: false,
        code: 'DATA_ANOMALY',
        amount: null,
        record: latest,
        message: `資料異常：${year} 年度生效聯誼金${detail}，請聯繫系統管理員。`
      };
    }

    return {
      ok: true,
      code: 'OK',
      amount: Number(rawAmt),
      record: latest,
      message: ''
    };
  };

  const getEffectiveFellowshipFee = (targetYear = null, nowMs = Date.now()) => {
    const st = getFellowshipFeeStatus(targetYear, nowMs);
    return st.ok ? st.amount : null;
  };

  window.CTA.isValidFellowshipFeeAmount = isValidFeeAmount;
  window.CTA.getFellowshipFeeTestDelayMs = getTestDelayMs;
  window.CTA.setFellowshipFeeTestMode = (enabled) => {
    try {
      localStorage.setItem(TEST_OVERRIDE_KEY, enabled ? '60000' : '-1');
    } catch (_) {}
  };
  window.CTA.loadFellowshipFeeRecords = loadFellowshipFeeRecords;
  window.CTA.getFellowshipFeeEffectiveAtMs = getItemEffectiveAtMs;
  window.CTA.isFellowshipFeeEffective = isFellowshipFeeEffective;
  window.CTA.getFellowshipFeeStatus = getFellowshipFeeStatus;
  window.CTA.getEffectiveFellowshipFee = getEffectiveFellowshipFee;
})();
