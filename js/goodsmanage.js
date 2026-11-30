document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, money, getTodayDates, getNowMsRecord, getRecordTimeMs, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;

  let currentRole = ''; // '' | 'hq' | 'region' | 'area'
  let myPermittedWarehouses = [];

  let warehouses = [];
  let regionalWarehouses = [];
  let areaWarehouses = [];
  let areaWarehouseRegions = {};
  let goodsItems = [];
  let diffReasons = [];

  let inventoryDatasets = {};
  let regionalInventoryDatasets = {};
  let areaInventoryDatasets = {};
  let vendorInRecords = [];
  let signInRecords = [];
  let transferOutRecords = [];
  let diffRecords = [];

  let nextVendorRecordId = 100;
  let editingVendorRecordId = null;
  let nextSignInRecordId = 100;
  let nextTransferRecordId = 100;
  let editingTransferRecordId = null;
  let nextDiffRecordId = 100;
  let editingDiffRecordId = null;
  let nextMovementId = 500;
  let currentMovements = [];
  const GOODS_MANAGE_ROLE_KEY = 'cta_goodsmanage_role';
  const GOODS_MANAGE_TAB_KEY = 'cta_goodsmanage_active_tab';
  const GOODS_MANAGE_STORAGE_KEY = 'cta_goodsmanage_state_v1';
  const GOODS_STOCK_STORAGE_KEY = 'cta_goodsstock_state_v1';

  const getConfiguredSafetyStock = (whName, itemName, fallbackVal = 0) => {
    try {
      const raw = localStorage.getItem(GOODS_STOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const map = parsed && parsed.safetyStocksByWarehouse;
        if (map && map[whName] && Object.prototype.hasOwnProperty.call(map[whName], itemName)) {
          const v = Number(map[whName][itemName]);
          if (Number.isFinite(v) && v >= 0) return Math.floor(v);
        }
      }
    } catch (_) {}
    return Number(fallbackVal || 0);
  };

  const saveGoodsManageSessionUI = (tabKey = '') => {
    try {
      if (currentRole) {
        sessionStorage.setItem(GOODS_MANAGE_ROLE_KEY, currentRole);
      } else {
        sessionStorage.removeItem(GOODS_MANAGE_ROLE_KEY);
      }
      const activeBtn = document.querySelector('#manage-sub-tabs .sub-tab-btn.active');
      const resolvedTab = tabKey || (activeBtn ? activeBtn.dataset.tab : '');
      if (currentRole && resolvedTab) {
        sessionStorage.setItem(GOODS_MANAGE_TAB_KEY, resolvedTab);
      } else if (!currentRole) {
        sessionStorage.removeItem(GOODS_MANAGE_TAB_KEY);
      }
    } catch (_) {}
  };

  const resetUnsavedFieldsOnLoad = () => {
    editingVendorRecordId = null;
    editingTransferRecordId = null;
    editingDiffRecordId = null;

    ['vendor-warehouse', 'vendor-item', 'vendor-qty'].forEach(fid => {
      const el = $(fid);
      if (el) {
        el.value = '';
        el.classList.remove('highlight-error');
      }
    });
    if ($('vendor-edit-actions')) $('vendor-edit-actions').classList.add('hidden');
    if ($('btn-vendor-add')) $('btn-vendor-add').classList.remove('hidden');
    if ($('btn-vendor-reset')) $('btn-vendor-reset').classList.remove('hidden');

    const defaultTransferRadio = document.querySelector('input[name="transfer-mode"][value="出庫"]');
    if (defaultTransferRadio) defaultTransferRadio.checked = true;
    ['transfer-out-warehouse', 'transfer-item', 'transfer-in-warehouse', 'transfer-qty'].forEach(fid => {
      const el = $(fid);
      if (el) {
        el.value = '';
        el.classList.remove('highlight-error');
      }
    });
    if ($('transfer-edit-actions')) $('transfer-edit-actions').classList.add('hidden');
    if ($('btn-transfer-add')) $('btn-transfer-add').classList.remove('hidden');
    if ($('btn-transfer-reset')) $('btn-transfer-reset').classList.remove('hidden');
    if (typeof syncTransferWarehouseDropdowns === 'function') syncTransferWarehouseDropdowns(false);

    const defaultDiffRadio = document.querySelector('input[name="diff-wh-tier"][value="hq"]');
    if (defaultDiffRadio) defaultDiffRadio.checked = true;
    if (typeof syncDiffWarehouseTierUI === 'function') syncDiffWarehouseTierUI(false);
    ['diff-item', 'diff-qty', 'diff-reason'].forEach(fid => {
      const el = $(fid);
      if (el) {
        el.value = '';
        el.classList.remove('highlight-error');
      }
    });
    if ($('diff-edit-actions')) $('diff-edit-actions').classList.add('hidden');
    if ($('btn-diff-add')) $('btn-diff-add').classList.remove('hidden');
    if ($('btn-diff-reset')) $('btn-diff-reset').classList.remove('hidden');
  };

  let vendorSortState = { key: 'date', dir: 'desc' };
  let hasActiveVendorFilter = false;
  let filteredVendorRows = [];

  let signInSortState = { key: 'date', dir: 'desc' };
  let hasActiveSignInFilter = false;
  let filteredSignInRows = [];

  let transferSortState = { key: 'date', dir: 'desc' };
  let hasActiveTransferFilter = false;
  let filteredTransferRows = [];
  let diffSortState = { key: 'date', dir: 'desc' };
  let hasActiveDiffFilter = false;
  let filteredDiffRows = [];

  const getTransferMode = () => {
    const checked = document.querySelector('input[name="transfer-mode"]:checked');
    return checked ? checked.value : '出庫';
  };

  const getWarehouseItemStock = (wh, item) => {
    if (!wh || !item) return 0;
    const hqRec = inventoryDatasets[wh] && inventoryDatasets[wh][item];
    if (hqRec) {
      const opening = Number(hqRec.openingStock || 0);
      const netMov = (Array.isArray(hqRec.movements) ? hqRec.movements : []).reduce((sum, m) => {
        return sum + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.diffQty || 0);
      }, 0);
      return Math.max(0, opening + netMov);
    }
    const regRec = regionalInventoryDatasets[wh] && regionalInventoryDatasets[wh][item];
    if (regRec) {
      const opening = Number(regRec.openingStock || 0);
      const netMov = (Array.isArray(regRec.movements) ? regRec.movements : []).reduce((sum, m) => {
        return sum + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.transferQty || 0) + Number(m.diffQty || 0);
      }, 0);
      return Math.max(0, opening + netMov);
    }
    const areaRec = areaInventoryDatasets[wh] && areaInventoryDatasets[wh][item];
    if (areaRec) {
      const opening = Number(areaRec.openingStock || 0);
      const netMov = (Array.isArray(areaRec.movements) ? areaRec.movements : []).reduce((sum, m) => {
        return sum + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.transferQty || 0) + Number(m.diffQty || 0);
      }, 0);
      return Math.max(0, opening + netMov);
    }
    return 0;
  };

  const getPendingTransferOutQty = (wh, item, excludeTransferId = null) => {
    if (!wh || !item) return 0;
    return transferOutRecords.reduce((sum, r) => {
      if (excludeTransferId != null && r.id === excludeTransferId) return sum;
      if (r.signed || r.returned || r.status === '已簽收' || r.status === '退回') return sum;
      if (r.outWarehouse === wh && r.goodsItem === item) {
        return sum + Number(r.outQty || 0);
      }
      return sum;
    }, 0);
  };

  const getSignedTransferOutQty = (wh, item) => {
    if (!wh || !item) return 0;
    return transferOutRecords.reduce((sum, r) => {
      if ((r.signed || r.status === '已簽收') && r.outWarehouse === wh && r.goodsItem === item) {
        return sum + Number(r.outQty || 0);
      }
      return sum;
    }, 0);
  };

  const formatShippedOutSummary = (signedQty, pendingQty) => {
    if (signedQty > 0 && pendingQty > 0) {
      return `已出貨 ${money(signedQty)} 件、待簽收 ${money(pendingQty)} 件（合計 ${money(signedQty + pendingQty)} 件）`;
    }
    if (signedQty > 0) {
      return `已出貨 ${money(signedQty)} 件`;
    }
    if (pendingQty > 0) {
      return `待簽收出貨 ${money(pendingQty)} 件`;
    }
    return '';
  };

  const updateTransferCurrentStockDisplay = () => {
    const outWh = $('transfer-out-warehouse').value.trim();
    const item = $('transfer-item').value.trim();
    const bookStock = getWarehouseItemStock(outWh, item);
    const pendingQty = getPendingTransferOutQty(outWh, item, editingTransferRecordId);
    const availableStock = Math.max(0, bookStock - pendingQty);
    $('transfer-current-stock').textContent = money(availableStock);
    const pendingEl = $('transfer-pending-stock');
    if (pendingEl) pendingEl.textContent = money(pendingQty);
  };

  const syncTransferWarehouseDropdowns = (preserveSelection = false) => {
    const mode = getTransferMode();
    const outSel = $('transfer-out-warehouse');
    const inSel = $('transfer-in-warehouse');
    const prevOut = preserveSelection ? outSel.value : '';
    const prevIn = preserveSelection ? inSel.value : '';

    let outOptions = [];
    if (currentRole === 'region') {
      outOptions = [...myPermittedWarehouses];
    } else {
      outOptions = mode === '調貨' ? [...regionalWarehouses] : [...warehouses];
    }

    const validOut = outOptions.includes(prevOut) ? prevOut : '';
    outSel.innerHTML = `<option value="" ${validOut ? '' : 'selected'} disabled>請選擇</option>` +
      outOptions.map(wh => `<option value="${wh}" ${wh === validOut ? 'selected' : ''}>${wh}</option>`).join('');

    let rawInOptions = [];
    if (currentRole === 'region') {
      if (mode === '調貨') {
        rawInOptions = regionalWarehouses.filter(wh => wh !== validOut);
      } else {
        rawInOptions = validOut
          ? areaWarehouses.filter(a => areaWarehouseRegions[a] === validOut)
          : [];
      }
    } else {
      rawInOptions = mode === '調貨'
        ? regionalWarehouses.filter(wh => wh !== validOut)
        : [...regionalWarehouses];
    }

    const validIn = rawInOptions.includes(prevIn) ? prevIn : '';
    inSel.innerHTML = `<option value="" ${validIn ? '' : 'selected'} disabled>請選擇</option>` +
      rawInOptions.map(wh => `<option value="${wh}" ${wh === validIn ? 'selected' : ''}>${wh}</option>`).join('');

    $('btn-transfer-add').textContent = mode === '調貨' ? '新增調貨物品' : '新增出庫物品';
    updateTransferCurrentStockDisplay();
  };

  const getDiffWarehouseTier = () => {
    const checked = document.querySelector('input[name="diff-wh-tier"]:checked');
    return checked ? checked.value : 'hq';
  };

  const syncDiffAreaOptions = (regionFilter = '', preserveArea = false) => {
    const areaSel = $('diff-wh-area');
    const prevArea = preserveArea ? areaSel.value : '';
    const hasRegion = Boolean(regionFilter);
    const candidates = hasRegion
      ? areaWarehouses.filter(a => areaWarehouseRegions[a] === regionFilter)
      : [];
    const validArea = candidates.includes(prevArea) ? prevArea : '';
    areaSel.disabled = !hasRegion;
    areaSel.innerHTML = `<option value="" ${validArea ? '' : 'selected'} disabled>請選擇</option>` +
      candidates.map(a => `<option value="${a}" ${a === validArea ? 'selected' : ''}>${a}</option>`).join('');
  };

  const triggerDiffBluePulse = (el) => {
    if (!el || el.disabled || el.classList.contains('hidden')) return;
    el.classList.remove('blue-pulse');
    void el.offsetWidth;
    el.classList.add('blue-pulse');
  };

  const syncDiffWarehouseTierUI = (preserveValues = false) => {
    const tier = getDiffWarehouseTier();
    const hqSel = $('diff-wh-hq');
    const regSel = $('diff-wh-region');
    const areaSel = $('diff-wh-area');

    [hqSel, regSel, areaSel].forEach(el => el.classList.remove('highlight-error'));

    if (!preserveValues) {
      hqSel.value = '';
      regSel.value = '';
      syncDiffAreaOptions('', false);
    }

    hqSel.classList.toggle('hidden', tier !== 'hq');
    regSel.classList.toggle('hidden', tier === 'hq');
    areaSel.classList.toggle('hidden', tier !== 'area');

    if (tier === 'area') {
      syncDiffAreaOptions(regSel.value.trim(), preserveValues);
    }

    if (!preserveValues) {
      if (tier === 'hq') {
        triggerDiffBluePulse(hqSel);
      } else {
        triggerDiffBluePulse(regSel);
      }
    }
  };

  const populateSelectOptions = () => {
    // 1. 庫存查詢：物品 *（不含「全部」）
    const queryItemSel = $('filter-item');
    if (queryItemSel) {
      const prevQueryItem = queryItemSel.value;
      queryItemSel.innerHTML = `<option value="" ${prevQueryItem ? '' : 'selected'} disabled>請選擇</option>` +
        goodsItems.map(item => `<option value="${item}" ${item === prevQueryItem ? 'selected' : ''}>${item}</option>`).join('');
    }

    // 2. 廠商入庫、簽收入庫、出庫 / 調貨、盤差作業：查詢條件物品選項（含「全部」）
    const defaultAllItemIds = new Set(['vendor-query-item', 'signin-query-item', 'transfer-query-item', 'diff-query-item']);
    ['vendor-query-item', 'signin-query-item', 'transfer-query-item', 'diff-query-item'].forEach(selId => {
      const sel = $(selId);
      if (!sel) return;
      const isDefaultAll = defaultAllItemIds.has(selId);
      const prev = sel.value || (isDefaultAll ? '全部' : '');
      const placeholderHtml = isDefaultAll
        ? ''
        : `<option value="" ${prev ? '' : 'selected'} disabled>請選擇</option>`;
      sel.innerHTML = `${placeholderHtml}
        <option value="全部" ${prev === '全部' ? 'selected' : ''}>全部</option>` +
        goodsItems.map(item => `<option value="${item}" ${item === prev ? 'selected' : ''}>${item}</option>`).join('');
    });

    // 2. 廠商入庫：入庫倉庫 * & 物品 *
    const vendorWhSel = $('vendor-warehouse');
    const prevVendorWh = vendorWhSel.value;
    vendorWhSel.innerHTML = `<option value="" ${prevVendorWh ? '' : 'selected'} disabled>請選擇</option>` +
      warehouses.map(wh => `<option value="${wh}" ${wh === prevVendorWh ? 'selected' : ''}>${wh}</option>`).join('');

    const vendorItemSel = $('vendor-item');
    const prevVendorItem = vendorItemSel.value;
    vendorItemSel.innerHTML = `<option value="" ${prevVendorItem ? '' : 'selected'} disabled>請選擇</option>` +
      goodsItems.map(item => `<option value="${item}" ${item === prevVendorItem ? 'selected' : ''}>${item}</option>`).join('');

    // 3. 出庫 / 調貨：物品 * & 倉庫
    const transferItemSel = $('transfer-item');
    const prevTransferItem = transferItemSel.value;
    transferItemSel.innerHTML = `<option value="" ${prevTransferItem ? '' : 'selected'} disabled>請選擇</option>` +
      goodsItems.map(item => `<option value="${item}" ${item === prevTransferItem ? 'selected' : ''}>${item}</option>`).join('');
    syncTransferWarehouseDropdowns(true);

    // 4. 盤差維護：三層倉庫、物品 *、盤差原因 *
    const diffHqSel = $('diff-wh-hq');
    const prevDiffHq = diffHqSel.value;
    diffHqSel.innerHTML = `<option value="" ${prevDiffHq ? '' : 'selected'} disabled>請選擇</option>` +
      warehouses.map(wh => `<option value="${wh}" ${wh === prevDiffHq ? 'selected' : ''}>${wh}</option>`).join('');

    const diffRegSel = $('diff-wh-region');
    const prevDiffReg = diffRegSel.value;
    diffRegSel.innerHTML = `<option value="" ${prevDiffReg ? '' : 'selected'} disabled>請選擇</option>` +
      regionalWarehouses.map(rg => `<option value="${rg}" ${rg === prevDiffReg ? 'selected' : ''}>${rg}</option>`).join('');

    syncDiffWarehouseTierUI(true);

    const diffItemSel = $('diff-item');
    const prevDiffItem = diffItemSel.value;
    diffItemSel.innerHTML = `<option value="" ${prevDiffItem ? '' : 'selected'} disabled>請選擇</option>` +
      goodsItems.map(item => `<option value="${item}" ${item === prevDiffItem ? 'selected' : ''}>${item}</option>`).join('');

    const diffReasonSel = $('diff-reason');
    const prevDiffReason = diffReasonSel.value;
    diffReasonSel.innerHTML = `<option value="" ${prevDiffReason ? '' : 'selected'} disabled>請選擇</option>` +
      diffReasons.map(rs => `<option value="${rs}" ${rs === prevDiffReason ? 'selected' : ''}>${rs}</option>`).join('');
  };

  const REGIONAL_WAREHOUSE_ORDER = ['北', '中', '南', '東'];

  const sortRegionalStocksFixedOrder = (rows) => {
    const list = Array.isArray(rows) ? [...rows] : [];
    return list.sort((a, b) => {
      const ia = REGIONAL_WAREHOUSE_ORDER.indexOf(String(a && a.warehouse || '').trim());
      const ib = REGIONAL_WAREHOUSE_ORDER.indexOf(String(b && b.warehouse || '').trim());
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });
  };

  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  const numericSortKeys = new Set(['inQty', 'outQty', 'diffQty', 'receiveQty', 'transferQty', 'stockQty']);

  const sortRowsByState = (rows, sortState, fallbackDateDesc = false) => {
    const list = Array.isArray(rows) ? [...rows] : [];
    const { key, dir } = sortState || {};
    if (!key || !dir) return list;
    const factor = dir === 'asc' ? 1 : -1;

    return list.sort((a, b) => {
      let cmp = 0;
      if (numericSortKeys.has(key)) {
        cmp = Number(a[key] || 0) - Number(b[key] || 0);
      } else if (key === 'date') {
        cmp = String(a.date || '').localeCompare(String(b.date || ''));
        if (cmp === 0) {
          cmp = getRecordTimeMs(a) - getRecordTimeMs(b);
        }
      } else {
        const sa = String(a[key] || '').trim();
        const sb = String(b[key] || '').trim();
        if (!sa && !sb) {
          cmp = 0;
        } else if (!sa) {
          return 1;
        } else if (!sb) {
          return -1;
        } else {
          const ia = REGIONAL_WAREHOUSE_ORDER.indexOf(sa);
          const ib = REGIONAL_WAREHOUSE_ORDER.indexOf(sb);
          if (ia !== -1 && ib !== -1) {
            cmp = ia - ib;
          } else {
            cmp = strokeCollator.compare(sa, sb);
          }
        }
      }
      if (cmp !== 0) return cmp * factor;
      if (fallbackDateDesc && key !== 'date') {
        const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (dateCmp !== 0) return dateCmp;
        const msCmp = getRecordTimeMs(b) - getRecordTimeMs(a);
        if (msCmp !== 0) return msCmp;
      }
      if (fallbackDateDesc) {
        return Number(b.id || 0) - Number(a.id || 0);
      }
      return 0;
    });
  };

  const buildSortableTh = (label, sortKey, currentState, extraClass = '') => {
    const isActive = currentState && currentState.key === sortKey && Boolean(currentState.dir);
    const dir = isActive ? currentState.dir : '';
    const icon = dir === 'asc' ? '▲' : (dir === 'desc' ? '▼' : '⇅');
    const ariaSort = dir === 'asc' ? 'ascending' : (dir === 'desc' ? 'descending' : 'none');
    const cls = [extraClass, 'sortable', isActive ? 'is-sorted' : ''].filter(Boolean).join(' ');
    return `<th class="${cls}" data-sort="${sortKey}" aria-sort="${ariaSort}" title="點擊排序">${label}<span class="sort-icon" aria-hidden="true">${icon}</span></th>`;
  };

  const cycleSortState = (currentState, clickedKey, numericKeys = []) => {
    if (clickedKey === 'date') {
      return {
        key: 'date',
        dir: (currentState.key === 'date' && currentState.dir === 'desc') ? 'asc' : 'desc'
      };
    }
    const isNumeric = numericKeys.includes(clickedKey);
    const firstDir = isNumeric ? 'desc' : 'asc';
    const secondDir = isNumeric ? 'asc' : 'desc';
    if (currentState.key !== clickedKey) {
      return { key: clickedKey, dir: firstDir };
    }
    if (currentState.dir === firstDir) {
      return { key: clickedKey, dir: secondDir };
    }
    return { key: 'date', dir: 'desc' };
  };

  const bindRecordQueryFilter = ({
    inputId, wrapId, menuId, clearBtnId, toggleBtnId,
    itemId, startId, endId, searchBtnId, resetBtnId, loadingId,
    warehouseLabel = '倉庫',
    requireWarehouse = true,
    onSearch, onReset
  }) => {
    const whInput = $(inputId);
    const combo = window.CTA.createComboSelect({
      inputId, wrapId, menuId, clearBtnId, toggleBtnId,
      getOptions: () => myPermittedWarehouses,
      beforeOpen: () => dataReady,
      emptyText: '無相符倉庫',
      onEnter: () => execute()
    });

    [itemId, startId, endId].forEach(fid => {
      const el = $(fid);
      if(el) {
        el.addEventListener('change', (e) => e.target.classList.remove('highlight-error'));
        el.addEventListener('input', (e) => e.target.classList.remove('highlight-error'));
      }
    });

    const execute = async () => {
      const rawWarehouse = cleanTrim(whInput.value);
      const itemVal = $(itemId).value.trim();
      const startVal = $(startId).value.trim();
      const endVal = $(endId).value.trim();

      whInput.value = rawWarehouse;
      [inputId, itemId, startId, endId].forEach(fid => $(fid).classList.remove('highlight-error'));

      let firstInvalid = null;
      if (requireWarehouse && !rawWarehouse) { $(inputId).classList.add('highlight-error'); firstInvalid = firstInvalid || $(inputId); }
      if (!itemVal) { $(itemId).classList.add('highlight-error'); firstInvalid = firstInvalid || $(itemId); }
      if (!startVal) { $(startId).classList.add('highlight-error'); firstInvalid = firstInvalid || $(startId); }
      if (!endVal) { $(endId).classList.add('highlight-error'); firstInvalid = firstInvalid || $(endId); }

      if (firstInvalid) {
        firstInvalid.focus();
        const reqFieldsText = requireWarehouse
          ? `${warehouseLabel}、物品、起始日、結束日`
          : '物品、起始日、結束日';
        openAlertModal(`請完整填寫必填查詢條件（${reqFieldsText}）！`);
        return;
      }
      if (startVal > endVal) {
        $(startId).classList.add('highlight-error');
        $(endId).classList.add('highlight-error');
        $(startId).focus();
        openAlertModal('起始日不可大於結束日！');
        return;
      }

      combo.close();
      $(loadingId).classList.remove('hidden');
      await dataReady;

      setTimeout(() => {
        const matchedWarehouse = rawWarehouse
          ? window.CTA.resolveOptionKey(rawWarehouse, myPermittedWarehouses)
          : '';
        if (matchedWarehouse) combo.setValue(matchedWarehouse);
        onSearch({ rawWarehouse, matchedWarehouse, itemVal, startVal, endVal });
        $(loadingId).classList.add('hidden');
      }, 220);
    };

    const applyDefaultTodayDates = () => {
      const todayHyphen = getTodayDates().hyphen;
      if ($(startId)) $(startId).value = todayHyphen;
      if ($(endId)) $(endId).value = todayHyphen;
    };
    applyDefaultTodayDates();

    const reset = () => {
      combo.setValue('');
      combo.close();
      const defaultAllItemIds = new Set(['vendor-query-item', 'signin-query-item', 'transfer-query-item', 'diff-query-item']);
      $(itemId).value = defaultAllItemIds.has(itemId) ? '全部' : '';
      applyDefaultTodayDates();
      [inputId, itemId, startId, endId].forEach(fid => $(fid).classList.remove('highlight-error'));
      onReset();
    };

    $(searchBtnId).addEventListener('click', execute);
    $(resetBtnId).addEventListener('click', reset);
    return { combo, reset };
  };

  // ==================== localStorage 持久化與 API 設定（V351） ====================
  const GOODS_API_CONFIG = window.GOODS_API_CONFIG || {
    enableApi: false,
    baseUrl: '/api/goods-manage',
    fallbackJsonUrl: 'json/goods_manage_data.json?v=429',
    endpoints: {
      state: '/state',
      vendorIn: '/vendor-in',
      transferOut: '/transfer-out',
      signInConfirm: '/sign-in/confirm',
      signInReturn: '/sign-in/return',
      diff: '/diff',
      clearAll: '/clear-all'
    }
  };

  const buildGoodsStateSnapshot = () => ({
    warehouses: [...warehouses],
    regionalWarehouses: [...regionalWarehouses],
    areaWarehouses: [...areaWarehouses],
    areaWarehouseRegions: { ...areaWarehouseRegions },
    goodsItems: [...goodsItems],
    diffReasons: [...diffReasons],
    inventoryDatasets: JSON.parse(JSON.stringify(inventoryDatasets || {})),
    regionalInventoryDatasets: JSON.parse(JSON.stringify(regionalInventoryDatasets || {})),
    areaInventoryDatasets: JSON.parse(JSON.stringify(areaInventoryDatasets || {})),
    vendorInRecords: vendorInRecords.map(r => ({ ...r })),
    signInRecords: signInRecords.map(r => ({ ...r })),
    transferOutRecords: transferOutRecords.map(r => ({ ...r })),
    diffRecords: diffRecords.map(r => ({ ...r })),
    counters: {
      nextVendorRecordId,
      nextSignInRecordId,
      nextTransferRecordId,
      nextDiffRecordId,
      nextMovementId
    }
  });

  const applyGoodsStateFromPayload = (json) => {
    if (!json || typeof json !== 'object') return false;
    if (Array.isArray(json.warehouses)) warehouses = json.warehouses;
    if (Array.isArray(json.regionalWarehouses)) regionalWarehouses = json.regionalWarehouses;
    if (Array.isArray(json.areaWarehouses)) areaWarehouses = json.areaWarehouses;
    if (json.areaWarehouseRegions && typeof json.areaWarehouseRegions === 'object') {
      areaWarehouseRegions = json.areaWarehouseRegions;
    }
    if (Array.isArray(json.goodsItems)) goodsItems = json.goodsItems;
    if (Array.isArray(json.diffReasons)) diffReasons = json.diffReasons;
    if (json.inventoryDatasets && typeof json.inventoryDatasets === 'object') {
      inventoryDatasets = json.inventoryDatasets;
      Object.values(inventoryDatasets).forEach(whBook => {
        Object.values(whBook || {}).forEach(itemRec => {
          if (itemRec && Array.isArray(itemRec.regionalStocks)) {
            itemRec.regionalStocks = sortRegionalStocksFixedOrder(itemRec.regionalStocks);
          }
        });
      });
    }
    if (json.regionalInventoryDatasets && typeof json.regionalInventoryDatasets === 'object') {
      regionalInventoryDatasets = json.regionalInventoryDatasets;
    }
    if (json.areaInventoryDatasets && typeof json.areaInventoryDatasets === 'object') {
      areaInventoryDatasets = json.areaInventoryDatasets;
    }
    if (Array.isArray(json.vendorInRecords)) {
      vendorInRecords = json.vendorInRecords.map(r => ({ ...r }));
      nextVendorRecordId = vendorInRecords.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
    }
    if (Array.isArray(json.signInRecords)) {
      signInRecords = json.signInRecords.map(r => ({ ...r }));
      nextSignInRecordId = signInRecords.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
    }
    if (Array.isArray(json.transferOutRecords)) {
      transferOutRecords = json.transferOutRecords.map(r => ({ ...r }));
      nextTransferRecordId = transferOutRecords.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
    }
    if (Array.isArray(json.diffRecords)) {
      diffRecords = json.diffRecords.map(r => ({ ...r }));
      nextDiffRecordId = diffRecords.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
    }
    if (json.counters && typeof json.counters === 'object') {
      if (Number.isFinite(Number(json.counters.nextMovementId))) {
        nextMovementId = Math.max(nextMovementId, Number(json.counters.nextMovementId));
      }
    }
    return true;
  };

  const saveGoodsStateToLocalStorage = (snapshot) => {
    try {
      const dataToSave = snapshot || buildGoodsStateSnapshot();
      localStorage.setItem(GOODS_MANAGE_STORAGE_KEY, JSON.stringify(dataToSave));
      return true;
    } catch (err) {
      console.error('寫入 localStorage 失敗：', err);
      return false;
    }
  };

  const loadGoodsStateFromLocalStorage = () => {
    try {
      const raw = localStorage.getItem(GOODS_MANAGE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (err) {
      console.error('讀取 localStorage 失敗：', err);
      return null;
    }
  };

  const clearGoodsStateLocalStorage = () => {
    try {
      localStorage.removeItem(GOODS_MANAGE_STORAGE_KEY);
      localStorage.removeItem('cta_goodsreceive_state_v1');
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith('cta_goods')) {
          localStorage.removeItem(k);
        }
      });
    } catch (_) {}
  };

  const syncGoodsApi = async (endpointPath, method = 'POST', payload = {}) => {
    const snapshot = buildGoodsStateSnapshot();
    if (endpointPath === GOODS_API_CONFIG.endpoints.clearAll) {
      clearGoodsStateLocalStorage();
    } else {
      saveGoodsStateToLocalStorage(snapshot);
    }

    if (!GOODS_API_CONFIG.enableApi) {
      return { ok: true, mode: 'local-storage', data: snapshot };
    }

    const url = `${GOODS_API_CONFIG.baseUrl}${endpointPath}`;
    const bodyObj = {
      ...payload,
      _snapshot: snapshot
    };
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyObj)
      });
      if (res && res.ok) {
        const data = await res.json().catch(() => null);
        if (data && typeof data === 'object') {
          const nextState = data.state || data.data || (data.warehouses ? data : null);
          if (nextState && applyGoodsStateFromPayload(nextState)) {
            saveGoodsStateToLocalStorage();
            populateSelectOptions();
            renderVendorInTable();
            renderSignInTable();
            renderTransferOutTable();
            renderDiffTable();
            updateTransferCurrentStockDisplay();
          }
        }
        return { ok: true, mode: 'api', data };
      }
      return { ok: true, mode: 'local-storage', status: res ? res.status : 0 };
    } catch (err) {
      return { ok: true, mode: 'local-storage', error: err };
    }
  };

  // ==================== 資料載入（優先讀取 localStorage，無資料時載入初始 JSON） ====================
  const loadInitialGoodsState = async () => {
    let loadedJson = loadGoodsStateFromLocalStorage();

    if (!loadedJson && GOODS_API_CONFIG.enableApi) {
      try {
        const apiRes = await fetch(`${GOODS_API_CONFIG.baseUrl}${GOODS_API_CONFIG.endpoints.state}`, {
          method: 'GET',
          cache: 'no-store'
        });
        if (apiRes && apiRes.ok) {
          const apiData = await apiRes.json().catch(() => null);
          loadedJson = (apiData && (apiData.state || apiData.data || (apiData.warehouses ? apiData : null))) || null;
        }
      } catch (_) {}
    }

    if (!loadedJson) {
      try {
        const fallbackRes = await fetch(GOODS_API_CONFIG.fallbackJsonUrl, { cache: 'no-store' });
        if (fallbackRes && fallbackRes.ok) {
          loadedJson = await fallbackRes.json();
        }
      } catch (err) {
        console.error('讀取初始資料失敗：', err);
      }
    }

    if (loadedJson && typeof loadedJson === 'object') {
      applyGoodsStateFromPayload(loadedJson);
    }

    if (typeof window.CTA.syncRecordedFloorMs === 'function') {
      window.CTA.syncRecordedFloorMs([
        ...vendorInRecords,
        ...signInRecords,
        ...transferOutRecords,
        ...diffRecords
      ]);
    }
    populateSelectOptions();
    renderVendorInTable();
    renderSignInTable();
    renderTransferOutTable();
    renderDiffTable();
  };

  const reloadGoodsStateFromLocalStorage = () => {
    const latest = loadGoodsStateFromLocalStorage();
    if (latest && typeof latest === 'object') {
      applyGoodsStateFromPayload(latest);
      if (typeof window.CTA.syncRecordedFloorMs === 'function') {
        window.CTA.syncRecordedFloorMs([
          ...vendorInRecords,
          ...signInRecords,
          ...transferOutRecords,
          ...diffRecords
        ]);
      }
      return true;
    }
    return false;
  };

  window.addEventListener('storage', (e) => {
    if (e.key === GOODS_MANAGE_STORAGE_KEY && reloadGoodsStateFromLocalStorage()) {
      populateSelectOptions();
      renderVendorInTable();
      renderSignInTable();
      renderTransferOutTable();
      renderDiffTable();
      updateTransferCurrentStockDisplay();
    }
  });

  const dataReady = loadInitialGoodsState();


  // ==================== 次分頁頁籤切換 ====================
  const tabViewIds = {
    'query': 'tab-query-view',
    'vendor-in': 'tab-vendor-in-view',
    'sign-in': 'tab-sign-in-view',
    'transfer-out': 'tab-transfer-out-view',
    'diff': 'tab-diff-view'
  };
  const formTabs = new Set(['vendor-in', 'transfer-out']);

  const switchManageTab = (tabKey) => {
    if (!currentRole) return;
    const targetTab = tabViewIds[tabKey] ? tabKey : 'query';
    const tabsBar = $('manage-sub-tabs');
    let activeBtn = null;
    document.querySelectorAll('#manage-sub-tabs .sub-tab-btn').forEach(b => {
      const isTarget = b.dataset.tab === targetTab;
      b.classList.toggle('active', isTarget);
      b.setAttribute('aria-selected', isTarget ? 'true' : 'false');
      if (isTarget) activeBtn = b;
    });
    if (tabsBar && activeBtn && tabsBar.scrollWidth > tabsBar.clientWidth) {
      const targetLeft = activeBtn.offsetLeft - (tabsBar.clientWidth - activeBtn.offsetWidth) / 2;
      tabsBar.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }

    Object.entries(tabViewIds).forEach(([key, viewId]) => {
      const el = $(viewId);
      if (el) el.classList.toggle('hidden', key !== targetTab);
    });

    if (targetTab !== 'vendor-in' && editingVendorRecordId != null) {
      exitVendorEditMode();
    }
    if (targetTab !== 'transfer-out' && editingTransferRecordId != null) {
      exitTransferEditMode();
    }
    if (targetTab !== 'diff' && editingDiffRecordId != null) {
      exitDiffEditMode();
    }
    if (targetTab === 'transfer-out') {
      updateTransferCurrentStockDisplay();
    }

    saveGoodsManageSessionUI(targetTab);
  };

  document.querySelectorAll('#manage-sub-tabs .sub-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchManageTab(btn.dataset.tab));
  });

  window.CTA.bindFormLeaveGuard({
    isActive: () => {
      return Array.from(formTabs).some(tabKey => {
        const el = $(tabViewIds[tabKey]);
        return Boolean(el && !el.classList.contains('hidden'));
      });
    },
    onClearState: () => {
      resetUnsavedFieldsOnLoad();
    }
  });

  // ==================== 模組共用狀態橋接 (GM Context) ====================
  const gm = {
    get currentRole() { return currentRole; },
    set currentRole(v) { currentRole = v; },
    get myPermittedWarehouses() { return myPermittedWarehouses; },
    set myPermittedWarehouses(v) { myPermittedWarehouses = v; },
    get warehouses() { return warehouses; },
    set warehouses(v) { warehouses = v; },
    get regionalWarehouses() { return regionalWarehouses; },
    set regionalWarehouses(v) { regionalWarehouses = v; },
    get areaWarehouses() { return areaWarehouses; },
    set areaWarehouses(v) { areaWarehouses = v; },
    get areaWarehouseRegions() { return areaWarehouseRegions; },
    set areaWarehouseRegions(v) { areaWarehouseRegions = v; },
    get goodsItems() { return goodsItems; },
    set goodsItems(v) { goodsItems = v; },
    get diffReasons() { return diffReasons; },
    set diffReasons(v) { diffReasons = v; },
    get inventoryDatasets() { return inventoryDatasets; },
    set inventoryDatasets(v) { inventoryDatasets = v; },
    get regionalInventoryDatasets() { return regionalInventoryDatasets; },
    set regionalInventoryDatasets(v) { regionalInventoryDatasets = v; },
    get areaInventoryDatasets() { return areaInventoryDatasets; },
    set areaInventoryDatasets(v) { areaInventoryDatasets = v; },
    get vendorInRecords() { return vendorInRecords; },
    set vendorInRecords(v) { vendorInRecords = v; },
    get signInRecords() { return signInRecords; },
    set signInRecords(v) { signInRecords = v; },
    get transferOutRecords() { return transferOutRecords; },
    set transferOutRecords(v) { transferOutRecords = v; },
    get diffRecords() { return diffRecords; },
    set diffRecords(v) { diffRecords = v; },
    get nextVendorRecordId() { return nextVendorRecordId; },
    set nextVendorRecordId(v) { nextVendorRecordId = v; },
    get editingVendorRecordId() { return editingVendorRecordId; },
    set editingVendorRecordId(v) { editingVendorRecordId = v; },
    get nextSignInRecordId() { return nextSignInRecordId; },
    set nextSignInRecordId(v) { nextSignInRecordId = v; },
    get nextTransferRecordId() { return nextTransferRecordId; },
    set nextTransferRecordId(v) { nextTransferRecordId = v; },
    get editingTransferRecordId() { return editingTransferRecordId; },
    set editingTransferRecordId(v) { editingTransferRecordId = v; },
    get nextDiffRecordId() { return nextDiffRecordId; },
    set nextDiffRecordId(v) { nextDiffRecordId = v; },
    get editingDiffRecordId() { return editingDiffRecordId; },
    set editingDiffRecordId(v) { editingDiffRecordId = v; },
    get nextMovementId() { return nextMovementId; },
    set nextMovementId(v) { nextMovementId = v; },
    get currentMovements() { return currentMovements; },
    set currentMovements(v) { currentMovements = v; },
    get vendorSortState() { return vendorSortState; },
    set vendorSortState(v) { vendorSortState = v; },
    get hasActiveVendorFilter() { return hasActiveVendorFilter; },
    set hasActiveVendorFilter(v) { hasActiveVendorFilter = v; },
    get filteredVendorRows() { return filteredVendorRows; },
    set filteredVendorRows(v) { filteredVendorRows = v; },
    get signInSortState() { return signInSortState; },
    set signInSortState(v) { signInSortState = v; },
    get hasActiveSignInFilter() { return hasActiveSignInFilter; },
    set hasActiveSignInFilter(v) { hasActiveSignInFilter = v; },
    get filteredSignInRows() { return filteredSignInRows; },
    set filteredSignInRows(v) { filteredSignInRows = v; },
    get transferSortState() { return transferSortState; },
    set transferSortState(v) { transferSortState = v; },
    get hasActiveTransferFilter() { return hasActiveTransferFilter; },
    set hasActiveTransferFilter(v) { hasActiveTransferFilter = v; },
    get filteredTransferRows() { return filteredTransferRows; },
    set filteredTransferRows(v) { filteredTransferRows = v; },
    get diffSortState() { return diffSortState; },
    set diffSortState(v) { diffSortState = v; },
    get hasActiveDiffFilter() { return hasActiveDiffFilter; },
    set hasActiveDiffFilter(v) { hasActiveDiffFilter = v; },
    get filteredDiffRows() { return filteredDiffRows; },
    set filteredDiffRows(v) { filteredDiffRows = v; },
    get dataReady() { return dataReady; },
    helpers: {
      GOODS_API_CONFIG, syncGoodsApi, reloadGoodsStateFromLocalStorage, getConfiguredSafetyStock,
      getTransferMode, getWarehouseItemStock, getPendingTransferOutQty, getSignedTransferOutQty,
      formatShippedOutSummary, updateTransferCurrentStockDisplay, syncTransferWarehouseDropdowns,
      getDiffWarehouseTier, syncDiffAreaOptions, triggerDiffBluePulse, syncDiffWarehouseTierUI,
      sortRegionalStocksFixedOrder, sortRowsByState, buildSortableTh, cycleSortState,
      numericSortKeys, bindRecordQueryFilter
    }
  };

  const mods = window.CTA.GMModules || {};
  const queryMod = mods.initQuery ? mods.initQuery(gm) : {};
  const vendorMod = mods.initVendor ? mods.initVendor(gm) : {};
  const transferMod = mods.initTransfer ? mods.initTransfer(gm) : {};
  const signInMod = mods.initSignIn ? mods.initSignIn(gm) : {};
  const diffMod = mods.initDiff ? mods.initDiff(gm) : {};

  const { warehouseCombo, syncQueryTableHeaders, renderStockDetailTable, renderRegionalDetailTable, executeSearch } = queryMod;
  const { vendorFilter, renderVendorInTable, exitVendorEditMode } = vendorMod;
  const { transferPager, transferFilter, renderTransferOutTable, exitTransferEditMode } = transferMod;
  const { signInPager, signinFilter, renderSignInTable } = signInMod;
  const { diffFilter, renderDiffTable, exitDiffEditMode } = diffMod;

  gm.renderVendorInTable = renderVendorInTable;
  gm.renderTransferOutTable = renderTransferOutTable;
  gm.renderSignInTable = renderSignInTable;
  gm.renderDiffTable = renderDiffTable;
  gm.exitVendorEditMode = exitVendorEditMode;
  gm.exitTransferEditMode = exitTransferEditMode;
  gm.exitDiffEditMode = exitDiffEditMode;

  const applyRoleUI = () => {
    const roleInput = $('simulated-role');
    if (roleInput && currentRole) {
      const targetLabel = getRoleLabelFromKey(currentRole);
      if (targetLabel && roleInput.value !== targetLabel) {
        roleInput.value = targetLabel;
      }
    }
    if ($('btn-clear-role')) $('btn-clear-role').classList.add('hidden');
    syncSimulatedRoleWidth();

    if (!currentRole) {
      $('manage-sub-tabs').classList.add('hidden');
      if ($('tab-empty-view')) $('tab-empty-view').classList.add('hidden');
      Object.values(tabViewIds).forEach(viewId => {
        const el = $(viewId);
        if (el) el.classList.add('hidden');
      });
      return;
    } else {
      $('manage-sub-tabs').classList.remove('hidden');
      if ($('tab-empty-view')) $('tab-empty-view').classList.add('hidden');
    }

    $('tab-btn-vendor-in').classList.toggle('hidden', currentRole !== 'hq');
    $('tab-btn-transfer-out').classList.toggle('hidden', currentRole === 'area');
    const diffTabBtn = $('tab-btn-diff');
    if (diffTabBtn) {
      diffTabBtn.textContent = currentRole === 'hq' ? '盤差作業' : '盤差查詢';
    }
    $('diff-edit-box').classList.toggle('hidden', currentRole !== 'hq');
    $('diff-split-wrap').classList.toggle('no-editor', currentRole !== 'hq');

    if (currentRole === 'hq') {
      myPermittedWarehouses = [...warehouses];
    } else if (currentRole === 'region') {
      myPermittedWarehouses = [...regionalWarehouses];
    } else if (currentRole === 'area') {
      myPermittedWarehouses = [...areaWarehouses];
    }

    let preferredTab = '';
    try {
      preferredTab = sessionStorage.getItem(GOODS_MANAGE_TAB_KEY) || '';
    } catch (_) {}
    const activeBtn = document.querySelector('#manage-sub-tabs .sub-tab-btn.active');
    const candidateTab = preferredTab || (activeBtn ? activeBtn.dataset.tab : 'query');
    const candidateBtn = document.querySelector(`#manage-sub-tabs .sub-tab-btn[data-tab="${candidateTab}"]`);
    if (!candidateBtn || candidateBtn.classList.contains('hidden')) {
      switchManageTab('query');
    } else {
      switchManageTab(candidateTab);
    }

    if (editingVendorRecordId != null) exitVendorEditMode();
    if (editingTransferRecordId != null) exitTransferEditMode();
    if (editingDiffRecordId != null) exitDiffEditMode();

    populateSelectOptions();
    signInPager.setPage(1);
    transferPager.setPage(1);
    renderSignInTable();
    renderTransferOutTable();

    // Reset all queries to fit permitted warehouses
    if (vendorFilter) vendorFilter.reset();
    if (signinFilter) signinFilter.reset();
    if (transferFilter) transferFilter.reset();
    warehouseCombo.setValue('');
    warehouseCombo.close();
    $('filter-item').value = '';
    rawQueriedMovements = [];
    rawQueriedRegional = [];
    currentMovements = [];
    $('kpi-safety-stock').textContent = '0';
    $('kpi-opening-stock').textContent = '0';
    $('kpi-total-stock').textContent = '0';
    const stockColSpan = currentRole === 'hq' ? 7 : 8;
    syncQueryTableHeaders();
    $('current-warehouse-stock-row').classList.add('hidden');
    $('regional-stock-total-row').classList.add('hidden');
    $('stock-detail-tbody').innerHTML = `<tr><td colspan="${stockColSpan}" class="empty">請選擇條件搜尋</td></tr>`;
    $('regional-detail-tbody').innerHTML = `<tr><td colspan="8" class="empty">請選擇條件搜尋</td></tr>`;

    const regPanel = $('panel-regional-detail');
    const regTitle = $('accordion-region-title');
    if (currentRole === 'area') {
      regPanel.classList.add('hidden');
    } else {
      regPanel.classList.remove('hidden');
      if (regTitle) {
        regTitle.textContent = currentRole === 'region' ? '作業區庫存明細' : '中繼倉庫庫存明細';
      }
    }

    if (typeof diffFilter !== 'undefined') diffFilter.reset();
  };

  const cleanCacheBtn = $('btn-clean-obsolete-cache');
  if (cleanCacheBtn) {
    cleanCacheBtn.addEventListener('click', () => {
      openConfirmModal(
        '確定要清除瀏覽器中所有 <strong>cta_*</strong> 暫存資料嗎？<br>清除後所有模組的暫存快取將清空，並恢復為預設初始資料。',
        { title: '清除全部快取確認', okClass: 'btn btn-danger-solid', okText: '確定清除' },
        () => {
          const count = typeof window.CTA.clearAllCtaStorage === 'function'
            ? window.CTA.clearAllCtaStorage()
            : 0;
          try {
            Object.keys(sessionStorage).forEach(k => {
              if (k.toLowerCase().startsWith('cta_')) sessionStorage.removeItem(k);
            });
          } catch (_) {}
          toast(`已清除 ${count} 筆 cta_* 快取資料，即將重新載入頁面。`);
          setTimeout(() => window.location.reload(), 650);
        }
      );
    });
  }

  $('btn-clear-all-inventory').addEventListener('click', () => {
    openConfirmModal(
      '確定要清空所有庫存與單據紀錄嗎？<br>清空後所有倉庫存量與入庫、出庫、簽收、盤差紀錄皆會歸零。',
      { title: '清空庫存確認', okClass: 'btn btn-danger-solid', okText: '確定清空' },
      () => {
        inventoryDatasets = {};
        regionalInventoryDatasets = {};
        areaInventoryDatasets = {};
        vendorInRecords = [];
        signInRecords = [];
        transferOutRecords = [];
        diffRecords = [];

        nextVendorRecordId = 1;
        nextSignInRecordId = 1;
        nextTransferRecordId = 1;
        nextDiffRecordId = 1;
        nextMovementId = 1;

        if (editingVendorRecordId != null) exitVendorEditMode();
        if (editingTransferRecordId != null) exitTransferEditMode();
        if (editingDiffRecordId != null) exitDiffEditMode();

    
        if (vendorFilter) vendorFilter.reset();
        if (signinFilter) signinFilter.reset();
        if (transferFilter) transferFilter.reset();
        if (typeof diffFilter !== 'undefined') diffFilter.reset();

        const queryResetBtn = $('btn-reset');
        if (queryResetBtn) queryResetBtn.click();

            renderVendorInTable();
        renderSignInTable();
        renderTransferOutTable();
        renderDiffTable();
        updateTransferCurrentStockDisplay();

        clearGoodsStateLocalStorage();
        syncGoodsApi(GOODS_API_CONFIG.endpoints.clearAll, 'POST', { action: 'clearAll' });
        toast('已清空所有庫存與單據紀錄，並清除 localStorage。');
      }
    );
  });

  // ==================== 觀看範例：預設倉庫庫存總表（嚴格勾稽計算，含多日歷史明細與作業區期初） ====================
  const buildDefaultSampleDataset = () => {
    const shiftDaysHyphen = (offsetDays) => {
      const d = new Date();
      d.setDate(d.getDate() + offsetDays);
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    const day0 = shiftDaysHyphen(0);   // 今天（例如 2026-11-27）
    const day1 = shiftDaysHyphen(-1);  // 昨天（例如 2026-11-26）
    const day2 = shiftDaysHyphen(-2);  // 前天（例如 2026-11-25）
    const day3 = shiftDaysHyphen(-3);  // 3天前（例如 2026-11-24）
    const todayHyphen = day0;
    const sampleTs = `${todayHyphen} 09:00:00.000`;
    const sampleMs = Date.now();

    // 多日流水帳規劃（每一天、每一倉、每一筆單據皆嚴格勾稽）：
    // 【飛天】
    //   1. 本會倉庫：
    //      - 花蓮本會：期初 80
    //        * day3 (3天前)：廠商入庫 +30
    //        * day2 (前天)：出庫至北 -10、出庫至南 -10
    //        * day1 (昨天)：廠商入庫 +20、盤差 -1（包裝不完整有瑕疵）
    //        * day0 (今天)：出庫至北 -15、出庫至南 -15
    //        => 截至 day2 結存：80 + 30 - 20 = 90；截至 day1 結存：90 + 20 - 1 = 109；截至 day0 結存：109 - 30 = 79
    //      - 內湖倉儲：期初 60
    //        * day2 (前天)：廠商入庫 +35
    //        * day1 (昨天)：出庫至中 -15
    //        * day0 (今天)：出庫至東(待簽收, 未扣帳) -10
    //        => 截至 day0 帳面結存：60 + 35 - 15 = 80（另有待簽收 10）
    //   2. 中繼倉庫（北、中、南、東）：
    //      - 北中繼：期初 90
    //        * day2：花蓮本會入庫 +10、出庫至台北 -8
    //        * day1：調貨至中 -6
    //        * day0：花蓮本會入庫 +15、出庫至台北 -10
    //        => 北中繼自身結存：day2 = 92，day1 = 86，day0 = 91
    //      - 中中繼：期初 80
    //        * day1：內湖倉儲入庫 +15、北調入 +6、出庫至台中 -10
    //        * day0：出庫至台中 -8
    //        => 中中繼自身結存：day2 = 80，day1 = 91，day0 = 83
    //      - 南中繼：期初 85
    //        * day2：花蓮本會入庫 +10、出庫至台南 -12
    //        * day1：出庫至高雄 -8
    //        * day0：花蓮本會入庫 +15、出庫至台南 -10
    //        => 南中繼自身結存：day2 = 83，day1 = 75，day0 = 80
    //      - 東中繼：期初 50
    //        * day1：盤差 +2（到貨點收誤差）
    //        * day0：內湖出庫 10 件待簽收（尚未入帳）
    //        => 東中繼自身結存：day2 = 50，day1 = 52，day0 = 52
    //   3. 作業區倉庫（皆設定期初庫存，並分佈在 day2 / day1 / day0）：
    //      - 台北（北）：期初 20；day2 北撥入 +8、聯誼領取 -2；day0 北撥入 +10、聯誼領取 -3 => day2=26, day1=26, day0=33
    //      - 台中（中）：期初 18；day1 中撥入 +10、聯誼領取 -2；day0 中撥入 +8、聯誼領取 -2 => day2=18, day1=26, day0=32
    //      - 台南（南）：期初 25；day2 南撥入 +12、聯誼領取 -3；day0 南撥入 +10、聯誼領取 -4 => day2=34, day1=34, day0=40
    //      - 高雄（南）：期初 15；day1 南撥入 +8、聯誼領取 -2 => day2=15, day1=21, day0=21
    //      - (大林)嘉義（南）：期初 10 => 維持 10（南區下轄作業區合計：day2=59, day1=65, day0=71）

    const sampleVendorIn = [
      { id: 1, movementId: 101, date: day3, warehouse: '花蓮本會', goodsItem: '飛天', inQty: 30, operator: '蘇2', createdAtStr: `${day3} 09:00:00.000`, createdAtMs: sampleMs - 259200000, updatedAtStr: `${day3} 09:00:00.000`, updatedAtMs: sampleMs - 259200000 },
      { id: 2, movementId: 102, date: day2, warehouse: '內湖倉儲', goodsItem: '飛天', inQty: 35, operator: '蘇2', createdAtStr: `${day2} 09:30:00.000`, createdAtMs: sampleMs - 172800000, updatedAtStr: `${day2} 09:30:00.000`, updatedAtMs: sampleMs - 172800000 },
      { id: 3, movementId: 103, date: day1, warehouse: '花蓮本會', goodsItem: '飛天', inQty: 20, operator: '蘇2', createdAtStr: `${day1} 10:00:00.000`, createdAtMs: sampleMs - 86400000, updatedAtStr: `${day1} 10:00:00.000`, updatedAtMs: sampleMs - 86400000 },
      { id: 4, movementId: 104, date: day1, warehouse: '三重國際倉儲', goodsItem: '生育禮盒', inQty: 25, operator: '蘇2', createdAtStr: `${day1} 11:00:00.000`, createdAtMs: sampleMs - 82800000, updatedAtStr: `${day1} 11:00:00.000`, updatedAtMs: sampleMs - 82800000 },
      { id: 5, movementId: 105, date: day0, warehouse: '台中清水', goodsItem: '賀匾', inQty: 20, operator: '蘇2', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 6, movementId: 106, date: day0, warehouse: '花蓮本會', goodsItem: '法船', inQty: 15, operator: '蘇2', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
    ];

    const sampleTransfers = [
      { id: 1, signInId: 1, date: day2, mode: '出庫', outWarehouse: '花蓮本會', inWarehouse: '北', goodsItem: '飛天', outQty: 10, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day2} 10:00:00.000`, createdAtMs: sampleMs - 170000000, updatedAtStr: `${day2} 10:00:00.000`, updatedAtMs: sampleMs - 170000000 },
      { id: 2, signInId: 2, date: day2, mode: '出庫', outWarehouse: '花蓮本會', inWarehouse: '南', goodsItem: '飛天', outQty: 10, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day2} 10:15:00.000`, createdAtMs: sampleMs - 169000000, updatedAtStr: `${day2} 10:15:00.000`, updatedAtMs: sampleMs - 169000000 },
      { id: 3, signInId: 3, date: day2, mode: '出庫', outWarehouse: '北', inWarehouse: '台北', goodsItem: '飛天', outQty: 8, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day2} 14:00:00.000`, createdAtMs: sampleMs - 155000000, updatedAtStr: `${day2} 14:00:00.000`, updatedAtMs: sampleMs - 155000000 },
      { id: 4, signInId: 4, date: day2, mode: '出庫', outWarehouse: '南', inWarehouse: '台南', goodsItem: '飛天', outQty: 12, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day2} 14:30:00.000`, createdAtMs: sampleMs - 153000000, updatedAtStr: `${day2} 14:30:00.000`, updatedAtMs: sampleMs - 153000000 },
      { id: 5, signInId: 5, date: day1, mode: '出庫', outWarehouse: '內湖倉儲', inWarehouse: '中', goodsItem: '飛天', outQty: 15, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 09:30:00.000`, createdAtMs: sampleMs - 85000000, updatedAtStr: `${day1} 09:30:00.000`, updatedAtMs: sampleMs - 85000000 },
      { id: 6, signInId: 6, date: day1, mode: '調貨', outWarehouse: '北', inWarehouse: '中', goodsItem: '飛天', outQty: 6, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 11:20:00.000`, createdAtMs: sampleMs - 79000000, updatedAtStr: `${day1} 11:20:00.000`, updatedAtMs: sampleMs - 79000000 },
      { id: 7, signInId: 7, date: day1, mode: '出庫', outWarehouse: '中', inWarehouse: '台中', goodsItem: '飛天', outQty: 10, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 15:00:00.000`, createdAtMs: sampleMs - 65000000, updatedAtStr: `${day1} 15:00:00.000`, updatedAtMs: sampleMs - 65000000 },
      { id: 8, signInId: 8, date: day1, mode: '出庫', outWarehouse: '南', inWarehouse: '高雄', goodsItem: '飛天', outQty: 8, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 15:30:00.000`, createdAtMs: sampleMs - 63000000, updatedAtStr: `${day1} 15:30:00.000`, updatedAtMs: sampleMs - 63000000 },
      { id: 9, signInId: 9, date: day0, mode: '出庫', outWarehouse: '花蓮本會', inWarehouse: '北', goodsItem: '飛天', outQty: 15, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 10, signInId: 10, date: day0, mode: '出庫', outWarehouse: '花蓮本會', inWarehouse: '南', goodsItem: '飛天', outQty: 15, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 11, signInId: 11, date: day0, mode: '出庫', outWarehouse: '北', inWarehouse: '台北', goodsItem: '飛天', outQty: 10, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 12, signInId: 12, date: day0, mode: '出庫', outWarehouse: '中', inWarehouse: '台中', goodsItem: '飛天', outQty: 8, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 13, signInId: 13, date: day0, mode: '出庫', outWarehouse: '南', inWarehouse: '台南', goodsItem: '飛天', outQty: 10, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 14, signInId: 14, date: day0, mode: '出庫', outWarehouse: '內湖倉儲', inWarehouse: '東', goodsItem: '飛天', outQty: 10, operator: '蘇2', signed: false, returned: false, status: '待簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 15, signInId: 15, date: day1, mode: '出庫', outWarehouse: '三重國際倉儲', inWarehouse: '北', goodsItem: '生育禮盒', outQty: 12, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 14:00:00.000`, createdAtMs: sampleMs - 68000000, updatedAtStr: `${day1} 14:00:00.000`, updatedAtMs: sampleMs - 68000000 },
      { id: 16, signInId: 16, date: day0, mode: '出庫', outWarehouse: '北', inWarehouse: '大安', goodsItem: '生育禮盒', outQty: 8, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 17, signInId: 17, date: day0, mode: '出庫', outWarehouse: '台中清水', inWarehouse: '中', goodsItem: '賀匾', outQty: 10, operator: '蘇2', signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
    ];

    const sampleSignIns = sampleTransfers.map(t => ({
      id: t.signInId,
      transferId: t.id,
      date: t.date,
      outWarehouse: t.outWarehouse,
      goodsItem: t.goodsItem,
      outQty: t.outQty,
      operator: t.operator,
      inWarehouse: t.inWarehouse,
      signed: t.signed,
      returned: false,
      status: t.status,
      createdAtStr: t.createdAtStr,
      createdAtMs: t.createdAtMs,
      updatedAtStr: t.updatedAtStr,
      updatedAtMs: t.updatedAtMs
    }));

    const sampleDiffs = [
      { id: 1, movementId: 201, date: day1, warehouse: '花蓮本會', goodsItem: '飛天', diffQty: -1, diffReason: '包裝不完整有瑕疵', operator: '蘇2', createdAtStr: `${day1} 16:00:00.000`, createdAtMs: sampleMs - 60000000, updatedAtStr: `${day1} 16:00:00.000`, updatedAtMs: sampleMs - 60000000 },
      { id: 2, movementId: 202, date: day1, warehouse: '東', goodsItem: '飛天', diffQty: 2, diffReason: '到貨點收誤差', operator: '蘇2', createdAtStr: `${day1} 16:10:00.000`, createdAtMs: sampleMs - 59000000, updatedAtStr: `${day1} 16:10:00.000`, updatedAtMs: sampleMs - 59000000 }
    ];

    const sampleInv = {
      '花蓮本會': {
        '飛天': {
          safetyStock: 5,
          openingStock: 80,
          movements: [
            { id: 101, date: day3, warehouse: '廠商', inQty: 30, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day3} 09:00:00.000`, createdAtMs: sampleMs - 259200000, updatedAtStr: `${day3} 09:00:00.000`, updatedAtMs: sampleMs - 259200000 },
            { id: 111, date: day2, warehouse: '北', inQty: 0, outQty: 10, diffQty: 0, diffReason: '', createdAtStr: `${day2} 10:00:00.000`, createdAtMs: sampleMs - 170000000, updatedAtStr: `${day2} 10:00:00.000`, updatedAtMs: sampleMs - 170000000 },
            { id: 112, date: day2, warehouse: '南', inQty: 0, outQty: 10, diffQty: 0, diffReason: '', createdAtStr: `${day2} 10:15:00.000`, createdAtMs: sampleMs - 169000000, updatedAtStr: `${day2} 10:15:00.000`, updatedAtMs: sampleMs - 169000000 },
            { id: 103, date: day1, warehouse: '廠商', inQty: 20, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 10:00:00.000`, createdAtMs: sampleMs - 86400000, updatedAtStr: `${day1} 10:00:00.000`, updatedAtMs: sampleMs - 86400000 },
            { id: 201, date: day1, warehouse: '花蓮本會', inQty: 0, outQty: 0, diffQty: -1, diffReason: '包裝不完整有瑕疵', createdAtStr: `${day1} 16:00:00.000`, createdAtMs: sampleMs - 60000000, updatedAtStr: `${day1} 16:00:00.000`, updatedAtMs: sampleMs - 60000000 },
            { id: 113, date: day0, warehouse: '北', inQty: 0, outQty: 15, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 114, date: day0, warehouse: '南', inQty: 0, outQty: 15, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          regionalStocks: []
        },
        '法船': {
          safetyStock: 3,
          openingStock: 50,
          movements: [
            { id: 106, date: day0, warehouse: '廠商', inQty: 15, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          regionalStocks: []
        }
      },
      '內湖倉儲': {
        '飛天': {
          safetyStock: 5,
          openingStock: 60,
          movements: [
            { id: 102, date: day2, warehouse: '廠商', inQty: 35, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 09:30:00.000`, createdAtMs: sampleMs - 172800000, updatedAtStr: `${day2} 09:30:00.000`, updatedAtMs: sampleMs - 172800000 },
            { id: 115, date: day1, warehouse: '中', inQty: 0, outQty: 15, diffQty: 0, diffReason: '', createdAtStr: `${day1} 09:30:00.000`, createdAtMs: sampleMs - 85000000, updatedAtStr: `${day1} 09:30:00.000`, updatedAtMs: sampleMs - 85000000 }
          ],
          regionalStocks: []
        }
      },
      '三重國際倉儲': {
        '生育禮盒': {
          safetyStock: 4,
          openingStock: 60,
          movements: [
            { id: 104, date: day1, warehouse: '廠商', inQty: 25, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 11:00:00.000`, createdAtMs: sampleMs - 82800000, updatedAtStr: `${day1} 11:00:00.000`, updatedAtMs: sampleMs - 82800000 },
            { id: 116, date: day1, warehouse: '北', inQty: 0, outQty: 12, diffQty: 0, diffReason: '', createdAtStr: `${day1} 14:00:00.000`, createdAtMs: sampleMs - 68000000, updatedAtStr: `${day1} 14:00:00.000`, updatedAtMs: sampleMs - 68000000 }
          ],
          regionalStocks: []
        }
      },
      '台中清水': {
        '賀匾': {
          safetyStock: 4,
          openingStock: 55,
          movements: [
            { id: 105, date: day0, warehouse: '廠商', inQty: 20, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 117, date: day0, warehouse: '中', inQty: 0, outQty: 10, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          regionalStocks: []
        }
      }
    };

    const sampleRegionalInv = {
      '北': {
        '飛天': {
          safetyStock: 2,
          openingStock: 90,
          movements: [
            { id: 121, date: day2, warehouse: '花蓮本會', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 10:00:00.000`, createdAtMs: sampleMs - 170000000, updatedAtStr: `${day2} 10:00:00.000`, updatedAtMs: sampleMs - 170000000 },
            { id: 122, date: day2, warehouse: '台北', inQty: 0, outQty: 8, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 14:00:00.000`, createdAtMs: sampleMs - 155000000, updatedAtStr: `${day2} 14:00:00.000`, updatedAtMs: sampleMs - 155000000 },
            { id: 123, date: day1, warehouse: '中', inQty: 0, outQty: 0, transferQty: -6, diffQty: 0, diffReason: '', createdAtStr: `${day1} 11:20:00.000`, createdAtMs: sampleMs - 79000000, updatedAtStr: `${day1} 11:20:00.000`, updatedAtMs: sampleMs - 79000000 },
            { id: 124, date: day0, warehouse: '花蓮本會', inQty: 15, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 125, date: day0, warehouse: '台北', inQty: 0, outQty: 10, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '生育禮盒': {
          safetyStock: 2,
          openingStock: 45,
          movements: [
            { id: 126, date: day1, warehouse: '三重國際倉儲', inQty: 12, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 14:00:00.000`, createdAtMs: sampleMs - 68000000, updatedAtStr: `${day1} 14:00:00.000`, updatedAtMs: sampleMs - 68000000 },
            { id: 127, date: day0, warehouse: '大安', inQty: 0, outQty: 8, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '賀匾': { safetyStock: 2, openingStock: 35, movements: [], areaStocks: [] },
        '法船': { safetyStock: 1, openingStock: 30, movements: [], areaStocks: [] }
      },
      '中': {
        '飛天': {
          safetyStock: 2,
          openingStock: 80,
          movements: [
            { id: 128, date: day1, warehouse: '內湖倉儲', inQty: 15, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 09:30:00.000`, createdAtMs: sampleMs - 85000000, updatedAtStr: `${day1} 09:30:00.000`, updatedAtMs: sampleMs - 85000000 },
            { id: 129, date: day1, warehouse: '北', inQty: 0, outQty: 0, transferQty: 6, diffQty: 0, diffReason: '', createdAtStr: `${day1} 11:20:00.000`, createdAtMs: sampleMs - 79000000, updatedAtStr: `${day1} 11:20:00.000`, updatedAtMs: sampleMs - 79000000 },
            { id: 130, date: day1, warehouse: '台中', inQty: 0, outQty: 10, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 15:00:00.000`, createdAtMs: sampleMs - 65000000, updatedAtStr: `${day1} 15:00:00.000`, updatedAtMs: sampleMs - 65000000 },
            { id: 131, date: day0, warehouse: '台中', inQty: 0, outQty: 8, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '生育禮盒': { safetyStock: 2, openingStock: 40, movements: [], areaStocks: [] },
        '賀匾': {
          safetyStock: 2,
          openingStock: 40,
          movements: [
            { id: 132, date: day0, warehouse: '台中清水', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '法船': { safetyStock: 1, openingStock: 30, movements: [], areaStocks: [] }
      },
      '南': {
        '飛天': {
          safetyStock: 2,
          openingStock: 85,
          movements: [
            { id: 133, date: day2, warehouse: '花蓮本會', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 10:15:00.000`, createdAtMs: sampleMs - 169000000, updatedAtStr: `${day2} 10:15:00.000`, updatedAtMs: sampleMs - 169000000 },
            { id: 134, date: day2, warehouse: '台南', inQty: 0, outQty: 12, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 14:30:00.000`, createdAtMs: sampleMs - 153000000, updatedAtStr: `${day2} 14:30:00.000`, updatedAtMs: sampleMs - 153000000 },
            { id: 135, date: day1, warehouse: '高雄', inQty: 0, outQty: 8, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 15:30:00.000`, createdAtMs: sampleMs - 63000000, updatedAtStr: `${day1} 15:30:00.000`, updatedAtMs: sampleMs - 63000000 },
            { id: 136, date: day0, warehouse: '花蓮本會', inQty: 15, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 137, date: day0, warehouse: '台南', inQty: 0, outQty: 10, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '生育禮盒': { safetyStock: 2, openingStock: 45, movements: [], areaStocks: [] },
        '賀匾': { safetyStock: 2, openingStock: 35, movements: [], areaStocks: [] },
        '法船': { safetyStock: 1, openingStock: 30, movements: [], areaStocks: [] }
      },
      '東': {
        '飛天': {
          safetyStock: 2,
          openingStock: 50,
          movements: [
            { id: 202, date: day1, warehouse: '東', inQty: 0, outQty: 0, transferQty: 0, diffQty: 2, diffReason: '到貨點收誤差', createdAtStr: `${day1} 16:10:00.000`, createdAtMs: sampleMs - 59000000, updatedAtStr: `${day1} 16:10:00.000`, updatedAtMs: sampleMs - 59000000 }
          ],
          areaStocks: []
        },
        '生育禮盒': { safetyStock: 1, openingStock: 30, movements: [], areaStocks: [] },
        '賀匾': { safetyStock: 1, openingStock: 25, movements: [], areaStocks: [] },
        '法船': { safetyStock: 1, openingStock: 20, movements: [], areaStocks: [] }
      }
    };

    const sampleAreaInv = {
      '台北': {
        '飛天': {
          safetyStock: 2,
          openingStock: 20,
          movements: [
            { id: 141, date: day2, warehouse: '北', inQty: 8, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 14:00:00.000`, createdAtMs: sampleMs - 155000000, updatedAtStr: `${day2} 14:00:00.000`, updatedAtMs: sampleMs - 155000000 },
            { id: 142, date: day2, warehouse: '聯誼領取', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 16:00:00.000`, createdAtMs: sampleMs - 148000000, updatedAtStr: `${day2} 16:00:00.000`, updatedAtMs: sampleMs - 148000000 },
            { id: 143, date: day0, warehouse: '北', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 144, date: day0, warehouse: '聯誼領取', inQty: 0, outQty: 3, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ]
        }
      },
      '大安': {
        '生育禮盒': {
          safetyStock: 2,
          openingStock: 12,
          movements: [
            { id: 145, date: day0, warehouse: '北', inQty: 8, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 146, date: day0, warehouse: '聯誼領取', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ]
        }
      },
      '台中': {
        '飛天': {
          safetyStock: 2,
          openingStock: 18,
          movements: [
            { id: 147, date: day1, warehouse: '中', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 15:00:00.000`, createdAtMs: sampleMs - 65000000, updatedAtStr: `${day1} 15:00:00.000`, updatedAtMs: sampleMs - 65000000 },
            { id: 148, date: day1, warehouse: '聯誼領取', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 16:30:00.000`, createdAtMs: sampleMs - 58000000, updatedAtStr: `${day1} 16:30:00.000`, updatedAtMs: sampleMs - 58000000 },
            { id: 149, date: day0, warehouse: '中', inQty: 8, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 150, date: day0, warehouse: '聯誼領取', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ]
        }
      },
      '(大林)嘉義': {
        '飛天': {
          safetyStock: 2,
          openingStock: 10,
          movements: []
        }
      },
      '台南': {
        '飛天': {
          safetyStock: 2,
          openingStock: 25,
          movements: [
            { id: 151, date: day2, warehouse: '南', inQty: 12, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 14:30:00.000`, createdAtMs: sampleMs - 153000000, updatedAtStr: `${day2} 14:30:00.000`, updatedAtMs: sampleMs - 153000000 },
            { id: 152, date: day2, warehouse: '聯誼領取', inQty: 0, outQty: 3, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 16:15:00.000`, createdAtMs: sampleMs - 147000000, updatedAtStr: `${day2} 16:15:00.000`, updatedAtMs: sampleMs - 147000000 },
            { id: 153, date: day0, warehouse: '南', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 154, date: day0, warehouse: '聯誼領取', inQty: 0, outQty: 4, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ]
        }
      },
      '高雄': {
        '飛天': {
          safetyStock: 2,
          openingStock: 15,
          movements: [
            { id: 155, date: day1, warehouse: '南', inQty: 8, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 15:30:00.000`, createdAtMs: sampleMs - 63000000, updatedAtStr: `${day1} 15:30:00.000`, updatedAtMs: sampleMs - 63000000 },
            { id: 156, date: day1, warehouse: '聯誼領取', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 17:00:00.000`, createdAtMs: sampleMs - 55000000, updatedAtStr: `${day1} 17:00:00.000`, updatedAtMs: sampleMs - 55000000 }
          ]
        }
      }
    };

    return {
      todayHyphen,
      dateRangeText: `${day3} ～ ${day0}`,
      inventoryDatasets: sampleInv,
      regionalInventoryDatasets: sampleRegionalInv,
      areaInventoryDatasets: sampleAreaInv,
      vendorInRecords: sampleVendorIn,
      signInRecords: sampleSignIns,
      transferOutRecords: sampleTransfers,
      diffRecords: sampleDiffs
    };
  };

  const renderSampleInventoryModal = () => {
    const sample = buildDefaultSampleDataset();
    const hqList = warehouses.length > 0 ? warehouses : ['花蓮本會', '內湖倉儲', '三重國際倉儲', '台中清水'];
    const regList = regionalWarehouses.length > 0 ? regionalWarehouses : ['北', '中', '南', '東'];
    const areaList = ['台北', '大安', '台中', '(大林)嘉義', '台南', '高雄'];
    const items = goodsItems.length > 0 ? goodsItems : ['飛天', '生育禮盒', '賀匾', '法船'];

    const hqRows = [];
    hqList.forEach(wh => {
      items.forEach(it => {
        const rec = sample.inventoryDatasets[wh] && sample.inventoryDatasets[wh][it];
        if (!rec) return;
        const opening = Number(rec.openingStock || 0);
        const sums = (rec.movements || []).reduce((acc, m) => {
          acc.inQty += Number(m.inQty || 0);
          acc.outQty += Number(m.outQty || 0);
          acc.diffQty += Number(m.diffQty || 0);
          return acc;
        }, { inQty: 0, outQty: 0, diffQty: 0 });
        const pendingOut = sample.transferOutRecords.reduce((s, t) => (!t.signed && t.outWarehouse === wh && t.goodsItem === it ? s + Number(t.outQty || 0) : s), 0);
        const stockQty = opening + sums.inQty - sums.outQty + sums.diffQty;
        hqRows.push({ warehouse: wh, item: it, opening, ...sums, pendingOut, stockQty });
      });
    });

    const regRows = [];
    regList.forEach(rg => {
      items.forEach(it => {
        const rec = sample.regionalInventoryDatasets[rg] && sample.regionalInventoryDatasets[rg][it];
        if (!rec) return;
        const opening = Number(rec.openingStock || 0);
        const sums = (rec.movements || []).reduce((acc, m) => {
          acc.inQty += Number(m.inQty || 0);
          acc.transferQty += Number(m.transferQty || 0);
          acc.diffQty += Number(m.diffQty || 0);
          return acc;
        }, { inQty: 0, transferQty: 0, diffQty: 0 });
        const outToArea = sample.transferOutRecords.reduce((s, t) => (t.signed && t.outWarehouse === rg && t.goodsItem === it && areaWarehouses.includes(t.inWarehouse) ? s + Number(t.outQty || 0) : s), 0);
        const stockQty = opening + sums.inQty + sums.transferQty - outToArea + sums.diffQty;
        regRows.push({ warehouse: rg, item: it, opening, ...sums, outToArea, stockQty });
      });
    });

    const areaRows = [];
    areaList.forEach(ar => {
      items.forEach(it => {
        const rec = sample.areaInventoryDatasets[ar] && sample.areaInventoryDatasets[ar][it];
        if (!rec) return;
        const opening = Number(rec.openingStock || 0);
        const sums = (rec.movements || []).reduce((acc, m) => {
          acc.inQty += Number(m.inQty || 0);
          acc.receiveQty += Number(m.outQty || 0);
          return acc;
        }, { inQty: 0, receiveQty: 0 });
        const stockQty = opening + sums.inQty - sums.receiveQty;
        areaRows.push({ region: areaWarehouseRegions[ar] || '', warehouse: ar, item: it, opening, ...sums, stockQty });
      });
    });

    const feitianHqTotal = hqRows.filter(r => r.item === '飛天').reduce((s, r) => s + r.stockQty, 0);
    const feitianRegTotal = regRows.filter(r => r.item === '飛天').reduce((s, r) => s + r.stockQty, 0);
    const feitianAreaTotal = areaRows.filter(r => r.item === '飛天').reduce((s, r) => s + r.stockQty, 0);

    const bodyEl = $('sample-inventory-modal-body');
    bodyEl.innerHTML = `
      <div style="background: #eef5ff; border: 1px solid #c9ddf8; border-radius: 8px; padding: 12px 16px; margin-bottom: 18px; color: #14264b; font-size: 14px; line-height: 1.65;">
        <strong>多日範例帳務說明（涵蓋日期區間：${sample.dateRangeText}）：</strong><br>
        • 範例資料已包含 <strong>近 4 天</strong>（前 3 天、前 2 天、昨天、今天）的入庫、出庫、調貨、領用與盤差流水帳，且 <strong>作業區倉庫皆設有期初庫存</strong>。<br>
        • 查詢任意「起始日 ～ 結束日」時，上下兩張明細表的入庫、領用、調貨、盤差皆會依日期區間即時重算，「前期庫存量」與「查詢期間總庫存量」亦同步連動。<br>
        • 以「<strong>飛天</strong>」截至 ${sample.todayHyphen} 為例：本會現存 <strong>${feitianHqTotal}</strong> ＋ 中繼現存 <strong>${feitianRegTotal}</strong> ＋ 作業區現存 <strong>${feitianAreaTotal}</strong> ＝ 全系統總庫存 <strong>${feitianHqTotal + feitianRegTotal + feitianAreaTotal}</strong> 件。
      </div>

      <h3 style="margin: 0 0 10px; font-size: 16px; color: #14264b;">一、本會倉庫庫存預設表（截至 ${sample.todayHyphen}）</h3>
      <div class="table-scroll" style="margin-bottom: 20px; background: #fff;">
        <table class="detail-table" style="min-width: 780px;">
          <thead>
            <tr>
              <th>倉庫</th>
              <th>物品</th>
              <th class="num-col">期初庫存</th>
              <th class="num-col">廠商入庫</th>
              <th class="num-col">已簽收出庫</th>
              <th class="num-col">盤差</th>
              <th class="num-col">待簽收(未扣帳)</th>
              <th class="num-col">當前庫存量</th>
            </tr>
          </thead>
          <tbody>
            ${hqRows.map(r => `
              <tr>
                <td>${r.warehouse}</td>
                <td>${r.item}</td>
                <td class="num-col">${money(r.opening)}</td>
                <td class="num-col">${money(r.inQty)}</td>
                <td class="num-col">${money(r.outQty)}</td>
                <td class="num-col">${r.diffQty > 0 ? '+' + money(r.diffQty) : money(r.diffQty)}</td>
                <td class="num-col" style="color: #d97706;">${money(r.pendingOut)}</td>
                <td class="num-col" style="font-weight: 700; color: #0869ed;">${money(r.stockQty)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <h3 style="margin: 0 0 10px; font-size: 16px; color: #14264b;">二、中繼倉庫庫存預設表（北、中、南、東，截至 ${sample.todayHyphen}）</h3>
      <div class="table-scroll" style="margin-bottom: 20px; background: #fff;">
        <table class="detail-table" style="min-width: 780px;">
          <thead>
            <tr>
              <th>中繼倉庫</th>
              <th>物品</th>
              <th class="num-col">期初庫存</th>
              <th class="num-col">本會入庫</th>
              <th class="num-col">區間調貨</th>
              <th class="num-col">撥出作業區</th>
              <th class="num-col">盤差</th>
              <th class="num-col">當前庫存量</th>
            </tr>
          </thead>
          <tbody>
            ${regRows.map(r => `
              <tr>
                <td>${r.warehouse}</td>
                <td>${r.item}</td>
                <td class="num-col">${money(r.opening)}</td>
                <td class="num-col">${money(r.inQty)}</td>
                <td class="num-col">${r.transferQty > 0 ? '+' + money(r.transferQty) : money(r.transferQty)}</td>
                <td class="num-col">${money(r.outToArea)}</td>
                <td class="num-col">${r.diffQty > 0 ? '+' + money(r.diffQty) : money(r.diffQty)}</td>
                <td class="num-col" style="font-weight: 700; color: #0869ed;">${money(r.stockQty)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <h3 style="margin: 0 0 10px; font-size: 16px; color: #14264b;">三、作業區倉庫庫存預設表（含期初庫存，截至 ${sample.todayHyphen}）</h3>
      <div class="table-scroll" style="background: #fff;">
        <table class="detail-table" style="min-width: 680px;">
          <thead>
            <tr>
              <th>所屬中繼</th>
              <th>作業區倉庫</th>
              <th>物品</th>
              <th class="num-col">期初庫存</th>
              <th class="num-col">中繼撥入</th>
              <th class="num-col">聯誼領用量</th>
              <th class="num-col">當前庫存量</th>
            </tr>
          </thead>
          <tbody>
            ${areaRows.map(r => `
              <tr>
                <td>${r.region}</td>
                <td>${r.warehouse}</td>
                <td>${r.item}</td>
                <td class="num-col">${money(r.opening)}</td>
                <td class="num-col">${money(r.inQty)}</td>
                <td class="num-col">${money(r.receiveQty)}</td>
                <td class="num-col" style="font-weight: 700; color: #0869ed;">${money(r.stockQty)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    $('sample-inventory-modal').classList.remove('hidden');
  };

  const closeSampleInventoryModal = () => {
    $('sample-inventory-modal').classList.add('hidden');
  };

  $('btn-view-sample').addEventListener('click', async () => {
    await dataReady;
    renderSampleInventoryModal();
  });
  $('close-sample-modal').addEventListener('click', closeSampleInventoryModal);
  $('btn-sample-modal-close').addEventListener('click', closeSampleInventoryModal);
  window.CTA.registerModalEsc('sample-inventory-modal', closeSampleInventoryModal);

  $('btn-load-sample-data').addEventListener('click', () => {
    clearGoodsStateLocalStorage();
    const sample = buildDefaultSampleDataset();
    inventoryDatasets = sample.inventoryDatasets;
    regionalInventoryDatasets = sample.regionalInventoryDatasets;
    areaInventoryDatasets = sample.areaInventoryDatasets;
    vendorInRecords = sample.vendorInRecords;
    signInRecords = sample.signInRecords;
    transferOutRecords = sample.transferOutRecords;
    diffRecords = sample.diffRecords;

    nextVendorRecordId = vendorInRecords.length + 1;
    nextSignInRecordId = signInRecords.length + 1;
    nextTransferRecordId = transferOutRecords.length + 1;
    nextDiffRecordId = diffRecords.length + 1;
    nextMovementId = 300;

    saveGoodsStateToLocalStorage();
    closeSampleInventoryModal();

    if (!currentRole) {
      currentRole = 'hq';
      roleCombo.setValue('本會倉庫');
      applyRoleUI();
      saveGoodsManageSessionUI();
    } else {
      renderVendorInTable();
      renderSignInTable();
      renderTransferOutTable();
      renderDiffTable();
      updateTransferCurrentStockDisplay();
    }
    toast('已清除舊快取並套用預設範例庫存資料，可直接進行查詢與單據操作。');
  });

  const ROLE_OPTIONS = [
    { key: 'hq', label: '本會倉庫' },
    { key: 'region', label: '中繼倉庫 (北、中、南、東)' },
    { key: 'area', label: '作業區倉庫' }
  ];

  const getRoleKeyFromInput = () => {
    const raw = cleanTrim($('simulated-role') ? $('simulated-role').value : '');
    const found = ROLE_OPTIONS.find(r => r.label === raw || r.key === raw);
    return found ? found.key : '';
  };

  const getRoleLabelFromKey = (key) => {
    const found = ROLE_OPTIONS.find(r => r.key === key);
    return found ? found.label : '';
  };

  const measureRoleTextWidth = (text, inputEl) => {
    if (!text) return 185;
    const canvas = measureRoleTextWidth._canvas || (measureRoleTextWidth._canvas = document.createElement('canvas'));
    const ctx = canvas.getContext('2d');
    const style = window.getComputedStyle(inputEl);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const textWidth = Math.ceil(ctx.measureText(text).width);
    return Math.max(185, textWidth + 56);
  };

  const syncSimulatedRoleWidth = () => {
    const inputEl = $('simulated-role');
    const wrapEl = $('role-combo-wrap');
    if (!inputEl || !wrapEl) return;
    const cleaned = cleanTrim(inputEl.value);
    inputEl.title = cleaned;
    wrapEl.style.width = `${measureRoleTextWidth(cleaned, inputEl)}px`;
    if ($('btn-clear-role')) $('btn-clear-role').classList.add('hidden');
  };

  const roleCombo = window.CTA.createComboSelect({
    inputId: 'simulated-role',
    wrapId: 'role-combo-wrap',
    menuId: 'role-combo-menu',
    clearBtnId: 'btn-clear-role',
    toggleBtnId: 'btn-toggle-role',
    getOptions: () => ROLE_OPTIONS.map(r => r.label),
    emptyText: '無相符倉庫',
    onChange: () => {
      if ($('btn-clear-role')) $('btn-clear-role').classList.add('hidden');
      syncSimulatedRoleWidth();
    },
    onEnter: () => {
      if ($('btn-confirm-role')) $('btn-confirm-role').click();
    }
  });

  const confirmRoleBtn = $('btn-confirm-role');
  if (confirmRoleBtn) {
    confirmRoleBtn.addEventListener('click', () => {
      const roleInput = $('simulated-role');
      const selectedVal = getRoleKeyFromInput();
      if (!selectedVal) {
        if (roleInput) {
          roleInput.classList.add('highlight-error');
          roleInput.focus();
        }
        openAlertModal('請先選擇「作業倉庫」！');
        return;
      }
      if (roleInput) roleInput.classList.remove('highlight-error');
      roleCombo.close();
      const isRoleChanged = currentRole !== selectedVal;
      currentRole = selectedVal;
      if (isRoleChanged) {
        try { sessionStorage.removeItem(GOODS_MANAGE_TAB_KEY); } catch (_) {}
      }
      applyRoleUI();
      saveGoodsManageSessionUI();
    });
  }

  dataReady.then(() => {
    resetUnsavedFieldsOnLoad();
    try {
      sessionStorage.removeItem(GOODS_MANAGE_ROLE_KEY);
      sessionStorage.removeItem(GOODS_MANAGE_TAB_KEY);
    } catch (_) {}
    currentRole = '';
    roleCombo.setValue('本會倉庫');
    if ($('btn-clear-role')) $('btn-clear-role').classList.add('hidden');
    syncSimulatedRoleWidth();
    applyRoleUI();
  });
});
