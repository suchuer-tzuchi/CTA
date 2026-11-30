document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, escapeAttr, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;

  const SETUP_WORKSTOCK_STORAGE_KEY = 'cta_setupworkstock_state_v2';

  let relayWarehouses = [];            // ['北', '中', '南', '東']
  let areaWarehousesByRelay = {};      // { '南': ['(大林)嘉義', '台南', '高雄', '屏東'], ... }
  let allTeams = [];                   // [{ code, name }]
  let savedWarehouseAssignments = {};  // { '台南': ['ETE01', ...], ... }

  let activeRelay = '';
  let activeWarehouse = '';
  let draftAssignedCodes = [];

  let shuttleBox = null;

  const saveStateToLocalStorage = () => {
    try {
      localStorage.setItem(SETUP_WORKSTOCK_STORAGE_KEY, JSON.stringify({
        relayWarehouses,
        areaWarehousesByRelay,
        allTeams,
        warehouseAssignments: savedWarehouseAssignments
      }));
    } catch (err) {
      console.error('儲存作業區倉庫設定失敗：', err);
    }
  };

  const loadInitialData = async () => {
    let loaded = null;
    try {
      const raw = localStorage.getItem(SETUP_WORKSTOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.relayWarehouses) && Array.isArray(parsed.allTeams)) {
          loaded = parsed;
        }
      }
    } catch (_) {}

    if (!loaded) {
      try {
        const [sharedRes, res] = await Promise.all([
          fetch('json/shared_master.json?v=429', { cache: 'no-store' }),
          fetch('json/setup_workstock_data.json?v=429', { cache: 'no-store' })
        ]);
        const sharedJson = (sharedRes && sharedRes.ok) ? await sharedRes.json() : {};
        const pageJson = (res && res.ok) ? await res.json() : {};
        loaded = Object.assign({}, sharedJson, pageJson);
      } catch (err) {
        console.error('讀取 setup_workstock_data.json 失敗：', err);
      }
    }

    if (loaded && typeof loaded === 'object') {
      relayWarehouses = Array.isArray(loaded.relayWarehouses) ? loaded.relayWarehouses : ['北', '中', '南', '東'];
      areaWarehousesByRelay = (loaded.areaWarehousesByRelay && typeof loaded.areaWarehousesByRelay === 'object')
        ? loaded.areaWarehousesByRelay
        : {};
      allTeams = Array.isArray(loaded.allTeams) ? loaded.allTeams : [];
      savedWarehouseAssignments = (loaded.warehouseAssignments && typeof loaded.warehouseAssignments === 'object')
        ? loaded.warehouseAssignments
        : {};
    }

    activeRelay = '';
    activeWarehouse = '';
    if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
  };

  const relayInput = $('relay-warehouse-select');
  const relayWrap = $('relay-combo-wrap');
  const areaWhInput = $('area-warehouse-select');
  const areaWhWrap = $('area-wh-combo-wrap');

  const measureComboTextWidth = (text, inputEl) => {
    if (!text) return 185;
    const canvas = measureComboTextWidth._canvas || (measureComboTextWidth._canvas = document.createElement('canvas'));
    const ctx = canvas.getContext('2d');
    const style = window.getComputedStyle(inputEl);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const textWidth = Math.ceil(ctx.measureText(text).width);
    return Math.max(185, textWidth + 68);
  };

  const syncRelayComboWidth = (val) => {
    if (!relayWrap || !relayInput) return;
    const cleaned = cleanTrim(val != null ? val : relayInput.value);
    relayInput.title = cleaned;
    relayWrap.style.width = `${measureComboTextWidth(cleaned, relayInput)}px`;
  };

  const syncAreaWhComboWidth = (val) => {
    if (!areaWhWrap || !areaWhInput) return;
    const cleaned = cleanTrim(val != null ? val : areaWhInput.value);
    areaWhInput.title = cleaned;
    areaWhWrap.style.width = `${measureComboTextWidth(cleaned, areaWhInput)}px`;
  };

  const getAvailableAreaWarehouses = () => {
    const rawRelay = cleanTrim(relayInput.value);
    const matchedRelay = window.CTA.resolveOptionKey(rawRelay, relayWarehouses);
    if (matchedRelay && Array.isArray(areaWarehousesByRelay[matchedRelay])) {
      return areaWarehousesByRelay[matchedRelay];
    }
    if (!rawRelay) {
      return Object.values(areaWarehousesByRelay).flat();
    }
    return [];
  };

  const findRelayByAreaWarehouse = (whName) => {
    if (!whName) return '';
    for (const [relay, list] of Object.entries(areaWarehousesByRelay)) {
      if (Array.isArray(list) && list.includes(whName)) return relay;
    }
    return '';
  };

  const relayCombo = window.CTA.createComboSelect({
    inputId: 'relay-warehouse-select',
    wrapId: 'relay-combo-wrap',
    menuId: 'relay-combo-menu',
    clearBtnId: 'btn-clear-relay',
    toggleBtnId: 'btn-toggle-relay',
    getOptions: () => relayWarehouses,
    beforeOpen: () => dataReady,
    emptyText: '無相符中繼倉庫',
    onSelect: (val) => {
      syncRelayComboWidth(val);
      const allowedAreas = Array.isArray(areaWarehousesByRelay[val]) ? areaWarehousesByRelay[val] : [];
      const curArea = cleanTrim(areaWhInput.value);
      if (curArea && !allowedAreas.includes(curArea)) {
        areaWhCombo.setValue('');
        syncAreaWhComboWidth('');
      }
      areaWhInput.placeholder = '請選擇作業區倉庫';
      areaWhInput.classList.remove('highlight-error');
    },
    onInput: (val) => {
      syncRelayComboWidth(val);
      const matched = window.CTA.resolveOptionKey(cleanTrim(val), relayWarehouses);
      areaWhInput.placeholder = matched ? '請選擇作業區倉庫' : '請先選擇中繼倉庫';
    },
    onClear: () => {
      syncRelayComboWidth('');
      areaWhCombo.setValue('');
      syncAreaWhComboWidth('');
      areaWhInput.placeholder = '請先選擇中繼倉庫';
    },
    onEnter: () => {
      if (!cleanTrim(areaWhInput.value)) {
        areaWhInput.focus();
      } else {
        executeSearch();
      }
    }
  });

  const areaWhCombo = window.CTA.createComboSelect({
    inputId: 'area-warehouse-select',
    wrapId: 'area-wh-combo-wrap',
    menuId: 'area-wh-combo-menu',
    clearBtnId: 'btn-clear-area-wh',
    toggleBtnId: 'btn-toggle-area-wh',
    getOptions: () => getAvailableAreaWarehouses(),
    beforeOpen: () => dataReady,
    emptyText: '請先選擇中繼倉庫',
    onSelect: (val) => {
      syncAreaWhComboWidth(val);
      if (!cleanTrim(relayInput.value)) {
        const inferredRelay = findRelayByAreaWarehouse(val);
        if (inferredRelay) {
          relayCombo.setValue(inferredRelay);
          syncRelayComboWidth(inferredRelay);
          relayInput.classList.remove('highlight-error');
        }
      }
    },
    onInput: (val) => syncAreaWhComboWidth(val),
    onClear: () => syncAreaWhComboWidth(''),
    onEnter: () => executeSearch()
  });

  const getSavedCodesForWarehouse = (whName) => {
    const raw = savedWarehouseAssignments[whName];
    return Array.isArray(raw) ? [...raw] : [];
  };

  const isWarehouseDirty = () => {
    if (!activeWarehouse) return false;
    const saved = getSavedCodesForWarehouse(activeWarehouse);
    if (saved.length !== draftAssignedCodes.length) return true;
    const savedSet = new Set(saved);
    return draftAssignedCodes.some(c => !savedSet.has(c));
  };

  const syncDirtyStatusUI = () => {
    const dirty = isWarehouseDirty();
    const hintEl = $('dirty-status-hint');
    const resetBtn = $('btn-reset-warehouse');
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

  const loadWarehouseIntoDraft = (relayName, whName) => {
    if (!whName) {
      activeRelay = '';
      activeWarehouse = '';
      if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
      return;
    }
    activeRelay = relayName;
    activeWarehouse = whName;
    if ($('shuttle-panel')) $('shuttle-panel').classList.remove('hidden');
    draftAssignedCodes = getSavedCodesForWarehouse(whName);
    if (shuttleBox) shuttleBox.clearSelectionAndFilters();
    $('notice-warehouse-name').textContent = `${relayName} - ${whName}`;
    $('right-warehouse-label').textContent = whName;
    renderBothTables();
  };

  // 取得其他作業區倉庫已認領的組隊（避免同一和氣組隊重複歸屬多個作業區倉庫）
  const getClaimedByOtherWarehousesSet = () => {
    const claimed = new Set();
    Object.entries(savedWarehouseAssignments).forEach(([wh, codes]) => {
      if (wh === activeWarehouse || !Array.isArray(codes)) return;
      codes.forEach(c => claimed.add(c));
    });
    return claimed;
  };

  shuttleBox = window.CTA.createShuttleBox({
    getAllItems: () => allTeams,
    getAssignedCodes: () => draftAssignedCodes,
    setAssignedCodes: (next) => { draftAssignedCodes = next; },
    getExtraExcludedCodes: getClaimedByOtherWarehousesSet,
    onAfterChange: syncDirtyStatusUI
  });

  const renderBothTables = () => shuttleBox.render();

  const executeSearch = async () => {
    await dataReady;
    const rawRelay = cleanTrim(relayInput.value);
    const rawAreaWh = cleanTrim(areaWhInput.value);
    relayInput.value = rawRelay;
    areaWhInput.value = rawAreaWh;
    relayInput.classList.remove('highlight-error');
    areaWhInput.classList.remove('highlight-error');

    if (!rawRelay) {
      relayInput.classList.add('highlight-error');
      openAlertModal('請先選擇或輸入「中繼倉庫」！', () => relayInput.focus());
      return;
    }

    const matchedRelay = window.CTA.resolveOptionKey(rawRelay, relayWarehouses);
    if (!matchedRelay) {
      relayInput.classList.add('highlight-error');
      openAlertModal(`查無中繼倉庫「${rawRelay}」，請從下拉選單選擇有效的中繼倉庫！`, () => relayInput.focus());
      return;
    }

    const candidateAreas = Array.isArray(areaWarehousesByRelay[matchedRelay])
      ? areaWarehousesByRelay[matchedRelay]
      : [];

    if (!rawAreaWh) {
      areaWhInput.classList.add('highlight-error');
      openAlertModal('請先選擇或輸入「作業區倉庫」！', () => areaWhInput.focus());
      return;
    }

    const matchedAreaWh = window.CTA.resolveOptionKey(rawAreaWh, candidateAreas);
    if (!matchedAreaWh) {
      areaWhInput.classList.add('highlight-error');
      openAlertModal(`中繼倉庫「${matchedRelay}」下查無作業區倉庫「${rawAreaWh}」，請從下拉選單選擇有效的作業區倉庫！`, () => areaWhInput.focus());
      return;
    }

    const runQuery = () => {
      relayCombo.close();
      areaWhCombo.close();
      relayCombo.setValue(matchedRelay);
      syncRelayComboWidth(matchedRelay);
      areaWhCombo.setValue(matchedAreaWh);
      syncAreaWhComboWidth(matchedAreaWh);
      $('table-loading').classList.remove('hidden');
      setTimeout(() => {
        loadWarehouseIntoDraft(matchedRelay, matchedAreaWh);
        $('table-loading').classList.add('hidden');
      }, 150);
    };

    if (isWarehouseDirty() && activeWarehouse && activeWarehouse !== matchedAreaWh) {
      openConfirmModal(
        `「${escapeAttr(activeRelay)} - ${escapeAttr(activeWarehouse)}」的組隊變更尚未儲存，確定要切換查詢「${escapeAttr(matchedRelay)} - ${escapeAttr(matchedAreaWh)}」嗎？`,
        { title: '切換作業區倉庫確認', okClass: 'btn primary', okText: '確定' },
        runQuery
      );
    } else {
      runQuery();
    }
  };

  $('btn-search').addEventListener('click', executeSearch);

  $('btn-reset').addEventListener('click', () => {
    const runReset = () => {
      relayCombo.setValue('');
      syncRelayComboWidth('');
      relayCombo.close();
      areaWhCombo.setValue('');
      syncAreaWhComboWidth('');
      areaWhCombo.close();
      areaWhInput.placeholder = '請先選擇中繼倉庫';
      relayInput.classList.remove('highlight-error');
      areaWhInput.classList.remove('highlight-error');
      activeRelay = '';
      activeWarehouse = '';
      draftAssignedCodes = [];
      if (shuttleBox) shuttleBox.clearSelectionAndFilters();
      if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
    };

    if (isWarehouseDirty()) {
      openConfirmModal(
        `「${escapeAttr(activeRelay)} - ${escapeAttr(activeWarehouse)}」的組隊變更尚未儲存，確定要清除嗎？`,
        { title: '清除確認', okClass: 'btn primary', okText: '確定' },
        runReset
      );
    } else {
      runReset();
    }
  });

  $('btn-reset-warehouse').addEventListener('click', () => {
    if (!isWarehouseDirty()) return;
    openConfirmModal(
      `確定要還原「<strong>${escapeAttr(activeRelay)} - ${escapeAttr(activeWarehouse)}</strong>」尚未儲存的組隊變更嗎？`,
      { title: '還原確認', okClass: 'btn primary', okText: '確定' },
      () => {
        loadWarehouseIntoDraft(activeRelay, activeWarehouse);
        toast(`已還原「${activeRelay} - ${activeWarehouse}」的組隊設定`);
      }
    );
  });

  $('btn-save-warehouse').addEventListener('click', () => {
    if (!activeWarehouse) return;
    openConfirmModal(
      `確定要儲存「<strong>${escapeAttr(activeRelay)} - ${escapeAttr(activeWarehouse)}</strong>」的所屬組隊設定（共 ${draftAssignedCodes.length} 筆）嗎？`,
      { title: '儲存確認', okClass: 'btn primary', okText: '確定' },
      () => {
        savedWarehouseAssignments[activeWarehouse] = [...draftAssignedCodes];
        saveStateToLocalStorage();
        syncDirtyStatusUI();
        toast(`已成功儲存「${activeRelay} - ${activeWarehouse}」的所屬組隊設定（共 ${draftAssignedCodes.length} 筆）。`);
      }
    );
  });

  window.CTA.bindFormLeaveGuard({
    isActive: () => isWarehouseDirty()
  });

  const dataReady = loadInitialData();
});
