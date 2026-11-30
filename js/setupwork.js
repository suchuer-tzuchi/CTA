document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, escapeAttr, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;

  const SETUP_WORK_STORAGE_KEY = 'cta_setupwork_state_v1';

  let workAreas = [];
  let allTeams = [];               // [{ code, name }]
  let savedAreaAssignments = {};   // { '台北': ['NTN35', ...], ... }
  let activeArea = '';
  let draftAssignedCodes = [];     // 目前作業區右側的組隊代碼陣列

  let shuttleBox = null;

  const saveStateToLocalStorage = () => {
    try {
      localStorage.setItem(SETUP_WORK_STORAGE_KEY, JSON.stringify({
        workAreas,
        allTeams,
        areaAssignments: savedAreaAssignments
      }));
    } catch (err) {
      console.error('儲存作業區設定失敗：', err);
    }
  };

  const loadInitialData = async () => {
    let loaded = null;
    try {
      const raw = localStorage.getItem(SETUP_WORK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.workAreas) && Array.isArray(parsed.allTeams)) {
          loaded = parsed;
        }
      }
    } catch (_) {}

    if (!loaded) {
      try {
        const [sharedRes, res] = await Promise.all([
          fetch('json/shared_master.json?v=429', { cache: 'no-store' }),
          fetch('json/setup_work_data.json?v=429', { cache: 'no-store' })
        ]);
        const sharedJson = (sharedRes && sharedRes.ok) ? await sharedRes.json() : {};
        const pageJson = (res && res.ok) ? await res.json() : {};
        loaded = Object.assign({}, sharedJson, pageJson);
      } catch (err) {
        console.error('讀取 setup_work_data.json 失敗：', err);
      }
    }

    if (loaded && typeof loaded === 'object') {
      workAreas = Array.isArray(loaded.workAreas) ? loaded.workAreas : ['台北'];
      allTeams = Array.isArray(loaded.allTeams) ? loaded.allTeams : [];
      savedAreaAssignments = (loaded.areaAssignments && typeof loaded.areaAssignments === 'object')
        ? loaded.areaAssignments
        : {};
    }

    activeArea = '';
    if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
  };

  const areaInput = $('work-area-select');
  const areaWrap = $('area-combo-wrap');

  const measureAreaTextWidth = (text, inputEl) => {
    if (!text) return 185;
    const canvas = measureAreaTextWidth._canvas || (measureAreaTextWidth._canvas = document.createElement('canvas'));
    const ctx = canvas.getContext('2d');
    const style = window.getComputedStyle(inputEl);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const textWidth = Math.ceil(ctx.measureText(text).width);
    return Math.max(185, textWidth + 56);
  };

  const syncAreaComboWidth = (val) => {
    if (!areaWrap || !areaInput) return;
    const cleaned = cleanTrim(val != null ? val : areaInput.value);
    areaInput.title = cleaned;
    areaWrap.style.width = `${measureAreaTextWidth(cleaned, areaInput)}px`;
  };

  const areaCombo = window.CTA.createComboSelect({
    inputId: 'work-area-select',
    wrapId: 'area-combo-wrap',
    menuId: 'area-combo-menu',
    toggleBtnId: 'btn-toggle-area',
    getOptions: () => workAreas,
    beforeOpen: () => dataReady,
    emptyText: '無相符作業區',
    onSelect: (val) => syncAreaComboWidth(val),
    onInput: (val) => syncAreaComboWidth(val),
    onClear: () => syncAreaComboWidth(''),
    onEnter: () => executeSearch()
  });

  const getSavedCodesForArea = (areaName) => {
    const raw = savedAreaAssignments[areaName];
    return Array.isArray(raw) ? [...raw] : [];
  };

  const isAreaDirty = () => {
    if (!activeArea) return false;
    const saved = getSavedCodesForArea(activeArea);
    if (saved.length !== draftAssignedCodes.length) return true;
    const savedSet = new Set(saved);
    return draftAssignedCodes.some(c => !savedSet.has(c));
  };

  const syncDirtyStatusUI = () => {
    const dirty = isAreaDirty();
    const hintEl = $('dirty-status-hint');
    const resetBtn = $('btn-reset-area');
    if (hintEl) {
      hintEl.textContent = dirty
        ? '您已調整組隊配置，請點擊「儲存」生效。'
        : '目前尚未有未儲存的變更';
      hintEl.style.color = dirty ? '#0869ed' : '#64748b';
      hintEl.style.fontWeight = dirty ? '600' : '400';
    }
    if (resetBtn) {
      resetBtn.disabled = !dirty;
    }
  };

  const loadAreaIntoDraft = (areaName) => {
    if (!areaName) {
      activeArea = '';
      if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
      return;
    }
    activeArea = areaName;
    if ($('shuttle-panel')) $('shuttle-panel').classList.remove('hidden');
    draftAssignedCodes = getSavedCodesForArea(areaName);
    if (shuttleBox) shuttleBox.clearSelectionAndFilters();
    $('notice-area-name').textContent = areaName;
    $('right-area-label').textContent = areaName;
    renderBothTables();
  };

  // 取得其他作業區已認領的組隊（避免同一個和氣組隊重複歸屬多個作業區）
  const getClaimedByOtherAreasSet = () => {
    const claimed = new Set();
    Object.entries(savedAreaAssignments).forEach(([area, codes]) => {
      if (area === activeArea || !Array.isArray(codes)) return;
      codes.forEach(c => claimed.add(c));
    });
    return claimed;
  };

  shuttleBox = window.CTA.createShuttleBox({
    getAllItems: () => allTeams,
    getAssignedCodes: () => draftAssignedCodes,
    setAssignedCodes: (next) => { draftAssignedCodes = next; },
    getExtraExcludedCodes: getClaimedByOtherAreasSet,
    onAfterChange: syncDirtyStatusUI
  });

  const renderBothTables = () => shuttleBox.render();

  // 查詢作業區所屬組隊（與全站查詢條件列操作邏輯一致）
  const executeSearch = async () => {
    await dataReady;
    const rawVal = cleanTrim(areaInput.value);
    areaInput.value = rawVal;
    areaInput.classList.remove('highlight-error');

    if (!rawVal) {
      areaInput.classList.add('highlight-error');
      openAlertModal('請先選擇或輸入「作業區」！', () => areaInput.focus());
      return;
    }

    const matchedArea = window.CTA.resolveOptionKey(rawVal, workAreas);
    if (!matchedArea) {
      areaInput.classList.add('highlight-error');
      openAlertModal(`查無作業區「${rawVal}」，請從下拉選單選擇有效的作業區！`, () => areaInput.focus());
      return;
    }

    const runQuery = () => {
      areaCombo.close();
      areaCombo.setValue(matchedArea);
      syncAreaComboWidth(matchedArea);
      $('table-loading').classList.remove('hidden');
      setTimeout(() => {
        loadAreaIntoDraft(matchedArea);
        $('table-loading').classList.add('hidden');
      }, 150);
    };

    if (isAreaDirty() && activeArea && activeArea !== matchedArea) {
      openConfirmModal(
        `「${escapeAttr(activeArea)}」的組隊變更尚未儲存，確定要切換查詢「${escapeAttr(matchedArea)}」嗎？`,
        { title: '切換作業區確認', okClass: 'btn primary', okText: '確定' },
        runQuery
      );
    } else {
      runQuery();
    }
  };

  $('btn-search').addEventListener('click', executeSearch);

  $('btn-reset').addEventListener('click', () => {
    const runReset = () => {
      areaCombo.setValue('');
      syncAreaComboWidth('');
      areaCombo.close();
      areaInput.classList.remove('highlight-error');
      activeArea = '';
      draftAssignedCodes = [];
      if (shuttleBox) shuttleBox.clearSelectionAndFilters();
      if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
    };

    if (isAreaDirty()) {
      openConfirmModal(
        `「${escapeAttr(activeArea)}」的組隊變更尚未儲存，確定要清除嗎？`,
        { title: '清除確認', okClass: 'btn primary', okText: '確定' },
        runReset
      );
    } else {
      runReset();
    }
  });

  // 還原變更
  $('btn-reset-area').addEventListener('click', () => {
    if (!isAreaDirty()) return;
    openConfirmModal(
      `確定要還原「<strong>${escapeAttr(activeArea)}</strong>」尚未儲存的組隊變更嗎？`,
      { title: '還原確認', okClass: 'btn primary', okText: '確定' },
      () => {
        loadAreaIntoDraft(activeArea);
        toast(`已還原「${activeArea}」的組隊設定`);
      }
    );
  });

  // 儲存作業區組隊設定
  $('btn-save-area').addEventListener('click', () => {
    openConfirmModal(
      `確定要儲存「<strong>${escapeAttr(activeArea)}</strong>」的所屬組隊設定（共 ${draftAssignedCodes.length} 筆）嗎？`,
      { title: '儲存確認', okClass: 'btn primary', okText: '確定' },
      () => {
        savedAreaAssignments[activeArea] = [...draftAssignedCodes];
        saveStateToLocalStorage();
        syncDirtyStatusUI();
        toast(`已成功儲存「${activeArea}」的所屬組隊設定（共 ${draftAssignedCodes.length} 筆）。`);
      }
    );
  });

  window.CTA.bindFormLeaveGuard({
    isActive: () => isAreaDirty()
  });

  const dataReady = loadInitialData();
});
