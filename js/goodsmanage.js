// 物品管理主控模組 (Goods Management Core Controller)
document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, money, getTodayDates, getNowMsRecord, getRecordTimeMs, toast, alert: openAlertModal, confirm: openConfirmModal, escapeHtml, escapeAttr } = window.CTA;

  const state = {
    currentRole: '', // '' | 'hq' | 'region' | 'area'
    myPermittedWarehouses: [],
    warehouses: [],
    regionalWarehouses: [],
    areaWarehouses: [],
    areaWarehouseRegions: {},
    goodsItems: [],
    diffReasons: [],
    inventoryDatasets: {},
    regionalInventoryDatasets: {},
    areaInventoryDatasets: {},
    vendorInRecords: [],
    signInRecords: [],
    transferOutRecords: [],
    diffRecords: [],
    nextVendorRecordId: 100,
    editingVendorRecordId: null,
    nextSignInRecordId: 100,
    nextTransferRecordId: 100,
    editingTransferRecordId: null,
    nextDiffRecordId: 100,
    editingDiffRecordId: null,
    nextMovementId: 500,
    currentMovements: [],
    dataReady: null
  };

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
      if (state.currentRole) {
        sessionStorage.setItem(GOODS_MANAGE_ROLE_KEY, state.currentRole);
      } else {
        sessionStorage.removeItem(GOODS_MANAGE_ROLE_KEY);
      }
      const activeBtn = document.querySelector('#manage-sub-tabs .sub-tab-btn.active');
      const resolvedTab = tabKey || (activeBtn ? activeBtn.dataset.tab : '');
      if (state.currentRole && resolvedTab) {
        sessionStorage.setItem(GOODS_MANAGE_TAB_KEY, resolvedTab);
      } else if (!state.currentRole) {
        sessionStorage.removeItem(GOODS_MANAGE_TAB_KEY);
      }
    } catch (_) {}
  };

  const modules = {
    vendor: null,
    transfer: null,
    diff: null,
    transferHelpers: {}
  };

  const resetUnsavedFieldsOnLoad = () => {
    if (modules.vendor) modules.vendor.resetForm();
    if (modules.transfer) modules.transfer.resetForm();
    if (modules.diff) modules.diff.resetForm();
  };

  const getWarehouseItemStock = (wh, item) => {
    if (!wh || !item) return 0;
    const hqRec = state.inventoryDatasets[wh] && state.inventoryDatasets[wh][item];
    if (hqRec) {
      const opening = Number(hqRec.openingStock || 0);
      const netMov = (Array.isArray(hqRec.movements) ? hqRec.movements : []).reduce((sum, m) => {
        return sum + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.diffQty || 0);
      }, 0);
      return Math.max(0, opening + netMov);
    }
    const regRec = state.regionalInventoryDatasets[wh] && state.regionalInventoryDatasets[wh][item];
    if (regRec) {
      const opening = Number(regRec.openingStock || 0);
      const netMov = (Array.isArray(regRec.movements) ? regRec.movements : []).reduce((sum, m) => {
        return sum + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.transferQty || 0) + Number(m.diffQty || 0);
      }, 0);
      return Math.max(0, opening + netMov);
    }
    const areaRec = state.areaInventoryDatasets[wh] && state.areaInventoryDatasets[wh][item];
    if (areaRec) {
      const opening = Number(areaRec.openingStock || 0);
      const netMov = (Array.isArray(areaRec.movements) ? areaRec.movements : []).reduce((sum, m) => {
        return sum + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.transferQty || 0) + Number(m.diffQty || 0);
      }, 0);
      return Math.max(0, opening + netMov);
    }
    return 0;
  };

  const populateQuerySelectOptions = () => {
    // 1. 庫存查詢：物品 *（不含「全部」）
    const queryItemSel = $('filter-item');
    if (queryItemSel) {
      const prevQueryItem = queryItemSel.value;
      queryItemSel.innerHTML = `<option value="" ${prevQueryItem ? '' : 'selected'} disabled>請選擇</option>` +
        state.goodsItems.map(item => `<option value="${escapeAttr(item)}" ${item === prevQueryItem ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('');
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
        state.goodsItems.map(item => `<option value="${escapeAttr(item)}" ${item === prev ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('');
    });
  };

  const populateSelectOptions = () => {
    populateQuerySelectOptions();
    if (modules.vendor) modules.vendor.populateOptions();
    if (modules.transfer) modules.transfer.populateOptions();
    if (modules.diff) modules.diff.populateOptions();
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

  const numericSortKeys = new Set(['inQty', 'outQty', 'diffQty', 'receiveQty', 'transferQty', 'stockQty']);
  const { sortRows: sortRowsByState, buildSortableTh, cycleSortState } = window.CTA.createTableSorter({
    numericKeys: Array.from(numericSortKeys),
    fixedOrderMap: { warehouse: REGIONAL_WAREHOUSE_ORDER }
  });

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
      getOptions: () => state.myPermittedWarehouses,
      beforeOpen: () => state.dataReady,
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
        openAlertModal('起始日需早於或等於結束日，請重新選擇。');
        return;
      }

      combo.close();
      $(loadingId).classList.remove('hidden');
      await state.dataReady;

      setTimeout(() => {
        const matchedWarehouse = rawWarehouse
          ? window.CTA.resolveOptionKey(rawWarehouse, state.myPermittedWarehouses)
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

  const createGoodsPager = (prefix, onChange) => window.CTA.createPagination({
    containerId: `${prefix}-pagination`,
    perPageId: `${prefix}-per-page-select`,
    prevId: `${prefix}-page-prev`,
    nextId: `${prefix}-page-next`,
    numbersId: `${prefix}-page-numbers`,
    totalPagesId: `${prefix}-total-pages`,
    totalItemsId: `${prefix}-total-items`,
    onChange
  });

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
    if (!state.currentRole) return;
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

    if (targetTab !== 'vendor-in' && state.editingVendorRecordId != null) {
      modules.vendor && modules.vendor.exitEditMode();
    }
    if (targetTab !== 'transfer-out' && state.editingTransferRecordId != null) {
      modules.transfer && modules.transfer.exitEditMode();
    }
    if (targetTab !== 'diff' && state.editingDiffRecordId != null) {
      modules.diff && modules.diff.exitEditMode();
    }
    if (targetTab === 'transfer-out') {
      modules.transfer && modules.transfer.updateStockDisplay();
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

  // ==================== 分頁一：庫存查詢 ====================
  const bindAccordion = (btnId, panelId) => {
    const btn = $(btnId);
    const panel = $(panelId);
    if (!btn || !panel) return;
    btn.addEventListener('click', () => {
      const willCollapse = !panel.classList.contains('is-collapsed');
      panel.classList.toggle('is-collapsed', willCollapse);
      btn.setAttribute('aria-expanded', willCollapse ? 'false' : 'true');
    });
  };
  bindAccordion('toggle-stock-detail', 'panel-stock-detail');
  bindAccordion('toggle-regional-detail', 'panel-regional-detail');

  const warehouseInput = $('filter-warehouse');
  const warehouseCombo = window.CTA.createComboSelect({
    inputId: 'filter-warehouse',
    wrapId: 'warehouse-combo-wrap',
    menuId: 'warehouse-combo-menu',
    clearBtnId: 'btn-clear-warehouse',
    toggleBtnId: 'btn-toggle-warehouse',
    getOptions: () => state.myPermittedWarehouses,
    beforeOpen: () => state.dataReady,
    emptyText: '無相符倉庫',
    onEnter: () => executeSearch()
  });

  ['filter-item', 'filter-start-date', 'filter-end-date'].forEach(fid => {
    $(fid).addEventListener('change', (e) => e.target.classList.remove('highlight-error'));
    $(fid).addEventListener('input', (e) => e.target.classList.remove('highlight-error'));
  });

  let activeSummaryTotals = { inQty: 0, outQty: 0, transferQty: 0, diffQty: 0 };
  let rawQueriedMovements = [];
  let rawQueriedRegional = [];
  let stockSortState = { key: 'date', dir: 'desc' };
  let regionalSortState = { key: '', dir: '' };

  const syncQueryTableHeaders = () => {
    const showTransferCol = state.currentRole !== 'hq';
    $('stock-detail-thead').innerHTML = `<tr>
      <th class="center u-s-43ae34e7">序</th>
      ${buildSortableTh('日期', 'date', stockSortState)}
      ${buildSortableTh('倉庫', 'warehouse', stockSortState)}
      ${buildSortableTh('入庫數量', 'inQty', stockSortState, 'num-col')}
      ${buildSortableTh('出庫數量', 'outQty', stockSortState, 'num-col')}
      ${showTransferCol ? buildSortableTh('調貨', 'transferQty', stockSortState, 'num-col') : ''}
      ${buildSortableTh('盤差', 'diffQty', stockSortState, 'num-col')}
      ${buildSortableTh('盤差原因', 'diffReason', stockSortState)}
    </tr>`;

    const regionWarehouseTh = state.currentRole === 'hq'
      ? '<th>倉庫</th>'
      : buildSortableTh('倉庫', 'warehouse', regionalSortState);

    $('regional-detail-thead').innerHTML = `<tr>
      <th class="center u-s-43ae34e7">序</th>
      ${regionWarehouseTh}
      ${buildSortableTh('入庫數量', 'inQty', regionalSortState, 'num-col')}
      ${buildSortableTh('領用量', 'receiveQty', regionalSortState, 'num-col')}
      ${buildSortableTh('調貨', 'transferQty', regionalSortState, 'num-col')}
      ${buildSortableTh('盤差', 'diffQty', regionalSortState, 'num-col')}
      ${buildSortableTh('庫存量', 'stockQty', regionalSortState, 'num-col')}
    </tr>`;
  };

  const pager = window.CTA.createPagination({
    onChange: () => renderStockDetailTable(state.currentMovements, activeSummaryTotals)
  });

  const renderStockDetailTable = (movements, totals) => {
    const tbody = $('stock-detail-tbody');
    const showTransferCol = state.currentRole !== 'hq';
    const colCount = showTransferCol ? 8 : 7;
    state.currentMovements = Array.isArray(movements) ? movements : [];
    activeSummaryTotals = totals || { inQty: 0, outQty: 0, transferQty: 0, diffQty: 0 };

    if (state.currentMovements.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colCount}" class="empty">查無符合條件的資料</td></tr>`;
      pager.render(0, 1, 1);
      return;
    }

    const itemsPerPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(state.currentMovements.length / itemsPerPage));
    const currentPage = Math.min(Math.max(1, pager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const pageData = state.currentMovements.slice(startIndex, startIndex + itemsPerPage);
    pager.render(state.currentMovements.length, totalPages, currentPage);

    const rowsHtml = pageData.map((row, idx) => `
      <tr class="${row.id === state.editingDiffRecordId ? 'is-editing-row' : ''}">
        <td class="center">${startIndex + idx + 1}</td>
        <td>${escapeHtml(row.date || '')}</td>
        <td>${escapeHtml(row.warehouse || '')}</td>
        <td class="num-col">${money(row.inQty)}</td>
        <td class="num-col">${money(row.outQty)}</td>
        ${showTransferCol ? `<td class="num-col">${money(row.transferQty || 0)}</td>` : ''}
        <td class="num-col">${money(row.diffQty)}</td>
        <td>${escapeHtml(row.diffReason || '')}</td>
      </tr>
    `).join('');

    const summaryHtml = `
      <tr class="table-summary-row">
        <td class="center"></td>
        <td>合計</td>
        <td></td>
        <td class="num-col">${money(activeSummaryTotals.inQty)}</td>
        <td class="num-col">${money(activeSummaryTotals.outQty)}</td>
        ${showTransferCol ? `<td class="num-col">${money(activeSummaryTotals.transferQty || 0)}</td>` : ''}
        <td class="num-col">${money(activeSummaryTotals.diffQty)}</td>
        <td></td>
      </tr>
    `;

    tbody.innerHTML = rowsHtml + summaryHtml;
  };

  const renderRegionalDetailTable = (regionalRows) => {
    const tbody = $('regional-detail-tbody');
    const list = Array.isArray(regionalRows) ? regionalRows : [];

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty">查無符合條件的資料</td></tr>`;
      $('regional-stock-total-row').classList.add('hidden');
      $('regional-stock-total-val').textContent = '0';
      return 0;
    }

    tbody.innerHTML = list.map((row, idx) => `
      <tr>
        <td class="center">${idx + 1}</td>
        <td>${escapeHtml(row.warehouse || '')}</td>
        <td class="num-col">${money(row.inQty)}</td>
        <td class="num-col">${money(row.receiveQty)}</td>
        <td class="num-col">${money(row.transferQty)}</td>
        <td class="num-col">${money(row.diffQty)}</td>
        <td class="num-col">${money(row.stockQty)}</td>
      </tr>
    `).join('');

    const totalRegional = list.reduce((sum, r) => sum + Number(r.stockQty || 0), 0);
    $('regional-stock-total-val').textContent = money(totalRegional);
    $('regional-stock-total-row').classList.remove('hidden');
    return totalRegional;
  };

  const applyStockSortAndRender = () => {
    syncQueryTableHeaders();
    if (rawQueriedMovements.length === 0) {
      renderStockDetailTable([], activeSummaryTotals);
      return;
    }
    const sorted = sortRowsByState(rawQueriedMovements, stockSortState, true);
    renderStockDetailTable(sorted, activeSummaryTotals);
  };

  const applyRegionalSortAndRender = () => {
    syncQueryTableHeaders();
    if (rawQueriedRegional.length === 0) {
      return renderRegionalDetailTable([]);
    }
    const sorted = sortRowsByState(rawQueriedRegional, regionalSortState, false);
    return renderRegionalDetailTable(sorted);
  };

  $('stock-detail-thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable[data-sort]');
    if (!th) return;
    stockSortState = cycleSortState(stockSortState, th.dataset.sort, ['inQty', 'outQty', 'transferQty', 'diffQty']);
    if (rawQueriedMovements.length > 0) {
      pager.setPage(1);
      applyStockSortAndRender();
    } else {
      syncQueryTableHeaders();
    }
  });

  $('regional-detail-thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable[data-sort]');
    if (!th) return;
    const key = th.dataset.sort;
    const isNum = numericSortKeys.has(key);

    if (regionalSortState.key !== key) {
      regionalSortState = { key, dir: isNum ? 'desc' : 'asc' };
    } else {
      const firstDir = isNum ? 'desc' : 'asc';
      const secondDir = firstDir === 'desc' ? 'asc' : 'desc';
      if (regionalSortState.dir === firstDir) {
        regionalSortState = { key, dir: secondDir };
      } else {
        regionalSortState = { key: '', dir: '' };
      }
    }

    if (rawQueriedRegional.length > 0) {
      applyRegionalSortAndRender();
    } else {
      syncQueryTableHeaders();
    }
  });

  const executeSearch = async () => {
    const rawWarehouse = cleanTrim(warehouseInput.value);
    const itemVal = $('filter-item').value.trim();
    const startVal = $('filter-start-date').value.trim();
    const endVal = $('filter-end-date').value.trim();

    warehouseInput.value = rawWarehouse;
    ['filter-warehouse', 'filter-item', 'filter-start-date', 'filter-end-date'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });

    let firstInvalid = null;
    if (!rawWarehouse) {
      $('filter-warehouse').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('filter-warehouse');
    }
    if (!itemVal) {
      $('filter-item').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('filter-item');
    }
    if (!startVal) {
      $('filter-start-date').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('filter-start-date');
    }
    if (!endVal) {
      $('filter-end-date').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('filter-end-date');
    }

    if (firstInvalid) {
      firstInvalid.focus();
      openAlertModal('請完整填寫必填查詢條件（倉庫、物品、起始日、結束日）！');
      return;
    }

    if (startVal > endVal) {
      $('filter-start-date').classList.add('highlight-error');
      $('filter-end-date').classList.add('highlight-error');
      $('filter-start-date').focus();
      openAlertModal('起始日需早於或等於結束日，請重新選擇。');
      return;
    }

    warehouseCombo.close();
    $('table-loading').classList.remove('hidden');
    await state.dataReady;

    setTimeout(() => {
      reloadGoodsStateFromLocalStorage();
      pager.setPage(1);
      const matchedWarehouse = rawWarehouse
        ? window.CTA.resolveOptionKey(rawWarehouse, state.myPermittedWarehouses)
        : '';
      if (matchedWarehouse) {
        warehouseCombo.setValue(matchedWarehouse);
      }

      stockSortState = { key: 'date', dir: 'desc' };
      regionalSortState = { key: '', dir: '' };

      $('panel-regional-detail').classList.toggle('hidden', state.currentRole === 'area');
      if (state.currentRole === 'hq') {
        $('accordion-region-title').textContent = '管理作業區倉庫庫存明細';
      } else if (state.currentRole === 'region') {
        $('accordion-region-title').textContent = '作業區庫存明細';
      }

      if (rawWarehouse && !matchedWarehouse) {
        rawQueriedMovements = [];
        rawQueriedRegional = [];
        activeSummaryTotals = { inQty: 0, outQty: 0, transferQty: 0, diffQty: 0 };
        $('kpi-safety-stock').textContent = '0';
        $('kpi-opening-stock').textContent = '0';
        $('kpi-total-stock').textContent = '0';
        $('inventory-kpi-bar').classList.remove('hidden');
        $('current-warehouse-stock-row').classList.add('hidden');
        applyStockSortAndRender();
        if (state.currentRole !== 'area') applyRegionalSortAndRender();
        $('table-loading').classList.add('hidden');
        return;
      }

      const tierDatasets = state.currentRole === 'hq'
        ? state.inventoryDatasets
        : (state.currentRole === 'region' ? state.regionalInventoryDatasets : state.areaInventoryDatasets);

      const targetWarehouses = matchedWarehouse
        ? [matchedWarehouse]
        : [...state.myPermittedWarehouses];

      let safetyStock = 0;
      let openingStock = 0;
      let combinedMovements = [];
      let foundAnyRecord = false;

      targetWarehouses.forEach(whName => {
        const warehouseBook = tierDatasets[whName] || {};
        const itemRecord = warehouseBook[itemVal] || null;
        safetyStock += getConfiguredSafetyStock(whName, itemVal, itemRecord ? itemRecord.safetyStock : 0);
        if (!itemRecord) return;
        foundAnyRecord = true;
        const baseOpening = Number(itemRecord.openingStock || 0);
        const allMovs = Array.isArray(itemRecord.movements) ? itemRecord.movements : [];
        const priorDelta = allMovs.reduce((acc, m) => {
          const d = String(m.date || '').trim();
          if (startVal && d < startVal) {
            return acc + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.transferQty || 0) + Number(m.diffQty || 0);
          }
          return acc;
        }, 0);
        openingStock += Math.max(0, baseOpening + priorDelta);

        allMovs.forEach(m => {
          const d = String(m.date || '').trim();
          if ((!startVal || d >= startVal) && (!endVal || d <= endVal)) {
            combinedMovements.push({
              ...m,
              warehouse: matchedWarehouse ? (m.warehouse || whName) : (m.warehouse || whName)
            });
          }
        });
      });

      const totals = combinedMovements.reduce((acc, m) => {
        acc.inQty += Number(m.inQty || 0);
        acc.outQty += Number(m.outQty || 0);
        acc.transferQty += Number(m.transferQty || 0);
        acc.diffQty += Number(m.diffQty || 0);
        return acc;
      }, { inQty: 0, outQty: 0, transferQty: 0, diffQty: 0 });

      rawQueriedMovements = combinedMovements;
      activeSummaryTotals = totals;

      // 當前倉庫存量 = 入庫數量 - 出庫數量 + 調貨 + 盤差（保留正負值，如前期 31、本期出庫 1 則當前為 -1）
      const currentWarehouseStock = totals.inQty - totals.outQty + totals.transferQty + totals.diffQty;
      let subTableTotal = 0;

      const isInQueryRange = (dStr) => {
        const d = String(dStr || '').trim();
        if (startVal && d < startVal) return false;
        if (endVal && d > endVal) return false;
        return true;
      };
      const isUpToEndDate = (dStr) => {
        const d = String(dStr || '').trim();
        if (endVal && d > endVal) return false;
        return true;
      };

      if (state.currentRole === 'hq') {
        // 固定顯示「北、中、南、東」四個管理作業區倉庫明細，並依查詢日期區間（startVal ~ endVal）動態彙整期間異動與截至結束日的結存量
        const regList = (state.regionalWarehouses.length > 0 ? state.regionalWarehouses : ['北', '中', '南', '東']);
        const mergedRegions = regList.map(rgName => {
          const baseRow = {
            warehouse: rgName,
            inQty: 0,
            receiveQty: 0,
            transferQty: 0,
            diffQty: 0,
            stockQty: 0
          };
          const regBook = state.regionalInventoryDatasets[rgName] && state.regionalInventoryDatasets[rgName][itemVal];
          const childAreas = state.areaWarehouses.filter(a => state.areaWarehouseRegions[a] === rgName);

          // 期間領用量（receiveQty）：統計查詢區間內（startVal ~ endVal）該管理作業區下轄所有作業區的實際領取數量
          const periodAreaReceived = childAreas.reduce((sum, areaName) => {
            const aBook = state.areaInventoryDatasets[areaName] && state.areaInventoryDatasets[areaName][itemVal];
            if (aBook && Array.isArray(aBook.movements)) {
              return sum + aBook.movements.reduce((s, m) => (isInQueryRange(m.date) ? s + Number(m.outQty || 0) : s), 0);
            }
            return sum;
          }, 0);

          // 截至結束日（<= endVal）各下轄作業區的結存總和
          const endAreaStockSum = childAreas.reduce((sum, areaName) => {
            const aBook = state.areaInventoryDatasets[areaName] && state.areaInventoryDatasets[areaName][itemVal];
            if (!aBook) return sum;
            const aOpen = Number(aBook.openingStock || 0);
            const aMovsUpToEnd = (Array.isArray(aBook.movements) ? aBook.movements : []).filter(m => isUpToEndDate(m.date));
            const aNet = aMovsUpToEnd.reduce((s, m) => s + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.transferQty || 0) + Number(m.diffQty || 0), 0);
            return sum + Math.max(0, aOpen + aNet);
          }, 0);

          if (regBook) {
            const allRegMovs = Array.isArray(regBook.movements) ? regBook.movements : [];
            const periodMovs = allRegMovs.filter(m => isInQueryRange(m.date));
            const upToEndMovs = allRegMovs.filter(m => isUpToEndDate(m.date));

            const periodSums = periodMovs.reduce((acc, m) => {
              if (!state.areaWarehouses.includes(m.warehouse)) {
                acc.inQty += Number(m.inQty || 0);
                acc.transferQty += Number(m.transferQty || 0);
                acc.diffQty += Number(m.diffQty || 0);
              }
              return acc;
            }, { inQty: 0, transferQty: 0, diffQty: 0 });

            const endNetMov = upToEndMovs.reduce((acc, m) => {
              return acc + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.transferQty || 0) + Number(m.diffQty || 0);
            }, 0);

            const openQty = Number(regBook.openingStock || 0);
            const regionSelfEndStock = Math.max(0, openQty + endNetMov);

            baseRow.inQty = periodSums.inQty;
            baseRow.receiveQty = periodAreaReceived;
            baseRow.transferQty = periodSums.transferQty;
            baseRow.diffQty = periodSums.diffQty;
            baseRow.stockQty = Math.max(0, regionSelfEndStock + endAreaStockSum);
          } else {
            baseRow.receiveQty = periodAreaReceived;
            baseRow.stockQty = Math.max(0, endAreaStockSum);
          }
          return baseRow;
        });
        rawQueriedRegional = sortRegionalStocksFixedOrder(mergedRegions);
        subTableTotal = applyRegionalSortAndRender();
      } else if (state.currentRole === 'region') {
        const targetRegions = matchedWarehouse ? [matchedWarehouse] : [...state.regionalWarehouses];
        const mergedAreas = [];
        targetRegions.forEach(rg => {
          const childAreas = state.areaWarehouses.filter(a => state.areaWarehouseRegions[a] === rg);
          childAreas.forEach(areaName => {
            const baseRow = {
              warehouse: areaName,
              inQty: 0,
              receiveQty: 0,
              transferQty: 0,
              diffQty: 0,
              stockQty: 0
            };
            const areaBook = state.areaInventoryDatasets[areaName] && state.areaInventoryDatasets[areaName][itemVal];
            if (areaBook) {
              const allAreaMovs = Array.isArray(areaBook.movements) ? areaBook.movements : [];
              const periodMovs = allAreaMovs.filter(m => isInQueryRange(m.date));
              const upToEndMovs = allAreaMovs.filter(m => isUpToEndDate(m.date));

              const periodSums = periodMovs.reduce((acc, m) => {
                acc.inQty += Number(m.inQty || 0);
                acc.receiveQty += Number(m.outQty || 0);
                acc.transferQty += Number(m.transferQty || 0);
                acc.diffQty += Number(m.diffQty || 0);
                return acc;
              }, { inQty: 0, receiveQty: 0, transferQty: 0, diffQty: 0 });

              const endNetMov = upToEndMovs.reduce((acc, m) => {
                return acc + Number(m.inQty || 0) - Number(m.outQty || 0) + Number(m.transferQty || 0) + Number(m.diffQty || 0);
              }, 0);

              const openQty = Number(areaBook.openingStock || 0);
              baseRow.inQty = periodSums.inQty;
              baseRow.receiveQty = periodSums.receiveQty;
              baseRow.transferQty = periodSums.transferQty;
              baseRow.diffQty = periodSums.diffQty;
              baseRow.stockQty = Math.max(0, openQty + endNetMov);
            }
            mergedAreas.push(baseRow);
          });
        });
        rawQueriedRegional = mergedAreas;
        subTableTotal = applyRegionalSortAndRender();
      } else {
        rawQueriedRegional = [];
      }

      // 查詢期間總庫存量 = 前期庫存量 + 當前倉庫存量 + 下轄倉庫明細合計（本會含管理作業區合計、管理作業區含作業區合計、作業區則無下轄）
      const grandTotalStock = Math.max(0, openingStock + currentWarehouseStock + subTableTotal);

      $('kpi-safety-stock').textContent = money(safetyStock);
      $('kpi-opening-stock').textContent = money(openingStock);
      $('kpi-total-stock').textContent = money(grandTotalStock);
      $('inventory-kpi-bar').classList.remove('hidden');

      $('current-warehouse-stock-val').textContent = money(currentWarehouseStock);
      $('current-warehouse-stock-row').classList.toggle('hidden', combinedMovements.length === 0);

      applyStockSortAndRender();
      $('table-loading').classList.add('hidden');
    }, 220);
  };

  $('btn-search').addEventListener('click', executeSearch);

  const applyQueryDefaultTodayDates = () => {
    const todayHyphen = getTodayDates().hyphen;
    if ($('filter-start-date')) $('filter-start-date').value = todayHyphen;
    if ($('filter-end-date')) $('filter-end-date').value = todayHyphen;
  };
  applyQueryDefaultTodayDates();

  $('btn-reset').addEventListener('click', () => {
    warehouseCombo.setValue('');
    warehouseCombo.close();
    $('filter-item').value = '';
    applyQueryDefaultTodayDates();
    ['filter-warehouse', 'filter-item', 'filter-start-date', 'filter-end-date'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });

    rawQueriedMovements = [];
    rawQueriedRegional = [];
    state.currentMovements = [];
    stockSortState = { key: 'date', dir: 'desc' };
    regionalSortState = { key: '', dir: '' };
    syncQueryTableHeaders();
    pager.setPage(1);
    pager.render(0, 1, 1);

    $('kpi-safety-stock').textContent = '0';
    $('kpi-opening-stock').textContent = '0';
    $('kpi-total-stock').textContent = '0';
    $('inventory-kpi-bar').classList.remove('hidden');
    $('current-warehouse-stock-row').classList.add('hidden');
    $('regional-stock-total-row').classList.add('hidden');
    const stockColSpan = state.currentRole === 'hq' ? 7 : 8;
    $('stock-detail-tbody').innerHTML = `<tr><td colspan="${stockColSpan}" class="empty">請選擇條件搜尋</td></tr>`;
    $('regional-detail-tbody').innerHTML = `<tr><td colspan="8" class="empty">請選擇條件搜尋</td></tr>`;
  });

  const ALL_ROLE_OPTIONS = [
    { key: 'hq', label: '本會倉庫' },
    { key: 'region', label: '管理作業區倉庫 (北、中、南、東)' },
    { key: 'area', label: '作業區倉庫' }
  ];

  const getAllowedRoleOptions = () => {
    if (window.CTA && window.CTA.Permissions && typeof window.CTA.Permissions.getActiveRoleObj === 'function') {
      const activeRole = window.CTA.Permissions.getActiveRoleObj();
      const allowedTiers = window.CTA.Permissions.getAllowedWarehouseTiers(activeRole);
      if (Array.isArray(allowedTiers) && allowedTiers.length > 0) {
        return ALL_ROLE_OPTIONS.filter(r => allowedTiers.includes(r.key));
      }
      if (activeRole && !activeRole.isSuperAdmin) {
        return [];
      }
    }
    return [...ALL_ROLE_OPTIONS];
  };

  const ROLE_OPTIONS = ALL_ROLE_OPTIONS;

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
    wrapEl.classList.add('auto-w-box');
    wrapEl.style.setProperty('--auto-w', `${measureRoleTextWidth(cleaned, inputEl)}px`);
    if ($('btn-clear-role')) $('btn-clear-role').classList.add('hidden');
  };

  const applyRoleUI = () => {
    const roleInput = $('simulated-role');
    if (roleInput && state.currentRole) {
      const targetLabel = getRoleLabelFromKey(state.currentRole);
      if (targetLabel && roleInput.value !== targetLabel) {
        roleInput.value = targetLabel;
      }
    }
    if ($('btn-clear-role')) $('btn-clear-role').classList.add('hidden');
    syncSimulatedRoleWidth();

    if (!state.currentRole) {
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

    $('tab-btn-vendor-in').classList.toggle('hidden', state.currentRole !== 'hq');
    $('tab-btn-transfer-out').classList.toggle('hidden', state.currentRole === 'area');
    const diffTabBtn = $('tab-btn-diff');
    if (diffTabBtn) {
      diffTabBtn.textContent = state.currentRole === 'hq' ? '盤差作業' : '盤差查詢';
    }
    $('diff-edit-box').classList.toggle('hidden', state.currentRole !== 'hq');
    $('diff-split-wrap').classList.toggle('no-editor', state.currentRole !== 'hq');

    if (state.currentRole === 'hq') {
      state.myPermittedWarehouses = [...state.warehouses];
    } else if (state.currentRole === 'region') {
      state.myPermittedWarehouses = [...state.regionalWarehouses];
    } else if (state.currentRole === 'area') {
      state.myPermittedWarehouses = [...state.areaWarehouses];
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

    if (state.editingVendorRecordId != null) modules.vendor && modules.vendor.exitEditMode();
    if (state.editingTransferRecordId != null) modules.transfer && modules.transfer.exitEditMode();
    if (state.editingDiffRecordId != null) modules.diff && modules.diff.exitEditMode();

    populateSelectOptions();
    modules.transfer && modules.transfer.setPage1();
    modules.transfer && modules.transfer.renderSignIn();
    modules.transfer && modules.transfer.renderTransfer();

    // Reset all queries to fit permitted state.warehouses
    if (modules.vendor) modules.vendor.resetFilter();
    if (modules.transfer) modules.transfer.resetFilters();
    
    warehouseCombo.setValue('');
    warehouseCombo.close();
    $('filter-item').value = '';
    rawQueriedMovements = [];
    rawQueriedRegional = [];
    state.currentMovements = [];
    $('kpi-safety-stock').textContent = '0';
    $('kpi-opening-stock').textContent = '0';
    $('kpi-total-stock').textContent = '0';
    const stockColSpan = state.currentRole === 'hq' ? 7 : 8;
    syncQueryTableHeaders();
    $('current-warehouse-stock-row').classList.add('hidden');
    $('regional-stock-total-row').classList.add('hidden');
    $('stock-detail-tbody').innerHTML = `<tr><td colspan="${stockColSpan}" class="empty">請選擇條件搜尋</td></tr>`;
    $('regional-detail-tbody').innerHTML = `<tr><td colspan="8" class="empty">請選擇條件搜尋</td></tr>`;

    const regPanel = $('panel-regional-detail');
    const regTitle = $('accordion-region-title');
    if (state.currentRole === 'area') {
      regPanel.classList.add('hidden');
    } else {
      regPanel.classList.remove('hidden');
      if (regTitle) {
        regTitle.textContent = state.currentRole === 'region' ? '作業區庫存明細' : '管理作業區倉庫庫存明細';
      }
    }

    if (modules.diff) modules.diff.resetFilter();
  };

  const roleCombo = window.CTA.createComboSelect({
    inputId: 'simulated-role',
    wrapId: 'role-combo-wrap',
    menuId: 'role-combo-menu',
    clearBtnId: 'btn-clear-role',
    toggleBtnId: 'btn-toggle-role',
    getOptions: () => getAllowedRoleOptions().map(r => r.label),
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
      const isRoleChanged = state.currentRole !== selectedVal;
      state.currentRole = selectedVal;
      if (isRoleChanged) {
        try { sessionStorage.removeItem(GOODS_MANAGE_TAB_KEY); } catch (_) {}
      }
      applyRoleUI();
      saveGoodsManageSessionUI();
    });
  }

  // ==================== localStorage 持久化與 API 設定（V351） ====================
  const GOODS_API_CONFIG = window.GOODS_API_CONFIG || {
    enableApi: Boolean(window.CTA.CONFIG && window.CTA.CONFIG.enableApi),
    baseUrl: `${(window.CTA.CONFIG && window.CTA.CONFIG.apiBaseUrl) || '/api'}/goods-manage`,
    fallbackJsonUrl: window.CTA.jsonUrl('json/goods_manage_data.json'),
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
    warehouses: [...state.warehouses],
    regionalWarehouses: [...state.regionalWarehouses],
    areaWarehouses: [...state.areaWarehouses],
    areaWarehouseRegions: { ...state.areaWarehouseRegions },
    goodsItems: [...state.goodsItems],
    diffReasons: [...state.diffReasons],
    inventoryDatasets: JSON.parse(JSON.stringify(state.inventoryDatasets || {})),
    regionalInventoryDatasets: JSON.parse(JSON.stringify(state.regionalInventoryDatasets || {})),
    areaInventoryDatasets: JSON.parse(JSON.stringify(state.areaInventoryDatasets || {})),
    vendorInRecords: state.vendorInRecords.map(r => ({ ...r })),
    signInRecords: state.signInRecords.map(r => ({ ...r })),
    transferOutRecords: state.transferOutRecords.map(r => ({ ...r })),
    diffRecords: state.diffRecords.map(r => ({ ...r })),
    counters: {
      nextVendorRecordId: state.nextVendorRecordId,
      nextSignInRecordId: state.nextSignInRecordId,
      nextTransferRecordId: state.nextTransferRecordId,
      nextDiffRecordId: state.nextDiffRecordId,
      nextMovementId: state.nextMovementId
    }
  });

  const applyGoodsStateFromPayload = (json) => {
    if (!json || typeof json !== 'object') return false;
    if (Array.isArray(json.warehouses)) state.warehouses = json.warehouses;
    if (Array.isArray(json.regionalWarehouses)) state.regionalWarehouses = json.regionalWarehouses;
    if (Array.isArray(json.areaWarehouses)) state.areaWarehouses = json.areaWarehouses;
    if (json.areaWarehouseRegions && typeof json.areaWarehouseRegions === 'object') {
      state.areaWarehouseRegions = json.areaWarehouseRegions;
    }
    if (Array.isArray(json.goodsItems)) state.goodsItems = json.goodsItems;
    if (Array.isArray(json.diffReasons)) state.diffReasons = json.diffReasons;
    if (json.inventoryDatasets && typeof json.inventoryDatasets === 'object') {
      state.inventoryDatasets = json.inventoryDatasets;
      Object.values(state.inventoryDatasets).forEach(whBook => {
        Object.values(whBook || {}).forEach(itemRec => {
          if (itemRec && Array.isArray(itemRec.regionalStocks)) {
            itemRec.regionalStocks = sortRegionalStocksFixedOrder(itemRec.regionalStocks);
          }
        });
      });
    }
    if (json.regionalInventoryDatasets && typeof json.regionalInventoryDatasets === 'object') {
      state.regionalInventoryDatasets = json.regionalInventoryDatasets;
    }
    if (json.areaInventoryDatasets && typeof json.areaInventoryDatasets === 'object') {
      const legacyHeqiMap = {
        '台北': '大同和氣二',
        '大安': '大安和氣一',
        '中和': '中和和氣一',
        '中山': '中山和氣一',
        '萬華': '萬華和氣一',
        '信義': '信義和氣一',
        '蘆洲': '蘆洲和氣一',
        '台中': '北屯和氣二',
        '彰化': '彰化市和氣一',
        '南投': '草屯和氣一',
        '苗栗': '苗栗和氣一',
        '雲林': '斗六和氣一',
        '台南': '仁德和氣',
        '高雄': '三民和氣二',
        '屏東': '屏東和氣一',
        '(大林)嘉義': '大林和氣',
        '嘉義': '嘉義和氣一',
        '花蓮': '花蓮和氣一',
        '玉里': '玉里和氣',
        '台東': '台東和氣一',
        '宜蘭': '宜蘭和氣一',
        '澎湖': '澎湖和氣',
        '金門': '金門和氣',
        '職志': '花蓮和氣一'
      };
      let migratedLegacyReceive = false;
      Object.entries(json.areaInventoryDatasets).forEach(([areaKey, itemsObj]) => {
        if (!itemsObj || typeof itemsObj !== 'object') return;
        Object.values(itemsObj).forEach(book => {
          if (!book || !Array.isArray(book.movements)) return;
          book.movements.forEach(m => {
            if (m && m.warehouse === '聯誼領取') {
              m.warehouse = legacyHeqiMap[areaKey] || areaKey;
              migratedLegacyReceive = true;
            }
          });
        });
      });
      state.areaInventoryDatasets = json.areaInventoryDatasets;
      if (migratedLegacyReceive) {
        try {
          window.CTA.safeSetStorage(GOODS_MANAGE_STORAGE_KEY, {
            ...json,
            areaInventoryDatasets: state.areaInventoryDatasets
          });
        } catch (_) {}
      }
    }
    if (Array.isArray(json.vendorInRecords)) {
      state.vendorInRecords = json.vendorInRecords.map(r => ({ ...r }));
      state.nextVendorRecordId = state.vendorInRecords.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
    }
    if (Array.isArray(json.signInRecords)) {
      state.signInRecords = json.signInRecords.map(r => ({ ...r }));
      state.nextSignInRecordId = state.signInRecords.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
    }
    if (Array.isArray(json.transferOutRecords)) {
      state.transferOutRecords = json.transferOutRecords.map(r => ({ ...r }));
      state.nextTransferRecordId = state.transferOutRecords.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
    }
    if (Array.isArray(json.diffRecords)) {
      state.diffRecords = json.diffRecords.map(r => ({ ...r }));
      state.nextDiffRecordId = state.diffRecords.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;
    }
    if (json.counters && typeof json.counters === 'object') {
      if (Number.isFinite(Number(json.counters.nextMovementId))) {
        state.nextMovementId = Math.max(state.nextMovementId, Number(json.counters.nextMovementId));
      }
    }
    return true;
  };

  const goodsStorageSaver = window.CTA.createDebouncedStorageSaver(
    GOODS_MANAGE_STORAGE_KEY,
    () => buildGoodsStateSnapshot(),
    150
  );

  const saveGoodsStateToLocalStorage = (snapshot, immediate = true) => {
    const dataToSave = snapshot || buildGoodsStateSnapshot();
    return immediate ? goodsStorageSaver.flush(dataToSave) : (goodsStorageSaver.schedule(dataToSave), true);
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
    const result = await window.CTA.requestApiOrStorage({
      endpoint: `${GOODS_API_CONFIG.baseUrl}${endpointPath}`,
      method,
      payload: { ...payload, _snapshot: snapshot },
      saveLocal: () => {
        if (endpointPath === GOODS_API_CONFIG.endpoints.clearAll) clearGoodsStateLocalStorage();
        else saveGoodsStateToLocalStorage(snapshot);
        return snapshot;
      }
    });
    if (result.mode === 'api' && result.data && typeof result.data === 'object') {
      const nextState = result.data.state || result.data.data || (result.data.warehouses ? result.data : null);
      if (nextState && applyGoodsStateFromPayload(nextState)) {
        saveGoodsStateToLocalStorage();
        populateSelectOptions();
        modules.vendor && modules.vendor.render();
        modules.transfer && modules.transfer.renderSignIn();
        modules.transfer && modules.transfer.renderTransfer();
        modules.diff && modules.diff.render();
        modules.transfer && modules.transfer.updateStockDisplay();
      }
    }
    return result;
  };

  // ==================== 資料載入（優先讀取 localStorage，無資料時載入初始 JSON，並同步最新主檔） ====================
  const loadInitialGoodsState = async () => {
    const sharedJson = await window.CTA.loadUnifiedSharedMaster().catch(() => null);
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
        const manageJson = await window.CTA.fetchJson('json/goods_manage_data.json');
        if (sharedJson || manageJson) {
          const s = sharedJson || {};
          const m = manageJson || {};
          loadedJson = Object.assign({}, m, {
            warehouses: Array.isArray(m.warehouses) ? m.warehouses : (s.hqWarehouses || []),
            regionalWarehouses: Array.isArray(m.regionalWarehouses) ? m.regionalWarehouses : (s.regionalWarehouses || []),
            goodsItems: Array.isArray(m.goodsItems) ? m.goodsItems : (s.goodsItems || [])
          });
        }
      } catch (err) {
        console.error('讀取初始資料失敗：', err);
      }
    } else if (sharedJson && typeof sharedJson === 'object') {
      if (Array.isArray(sharedJson.hqWarehouses) && sharedJson.hqWarehouses.length > 0) {
        loadedJson.warehouses = sharedJson.hqWarehouses;
      }
      if (Array.isArray(sharedJson.regionalWarehouses) && sharedJson.regionalWarehouses.length > 0) {
        loadedJson.regionalWarehouses = sharedJson.regionalWarehouses;
      }
      if (Array.isArray(sharedJson.goodsItems) && sharedJson.goodsItems.length > 0) {
        loadedJson.goodsItems = sharedJson.goodsItems;
      }
      if (sharedJson.areaWarehousesByRelay && typeof sharedJson.areaWarehousesByRelay === 'object') {
        const mergedAreas = [];
        const mergedRegions = Object.assign({}, loadedJson.areaWarehouseRegions || {});
        Object.entries(sharedJson.areaWarehousesByRelay).forEach(([rg, list]) => {
          (Array.isArray(list) ? list : []).forEach(a => {
            if (!mergedAreas.includes(a)) mergedAreas.push(a);
            mergedRegions[a] = rg;
          });
        });
        if (mergedAreas.length > 0) {
          loadedJson.areaWarehouses = mergedAreas;
          loadedJson.areaWarehouseRegions = mergedRegions;
        }
      }
    }

    if (loadedJson && typeof loadedJson === 'object') {
      applyGoodsStateFromPayload(loadedJson);
    }

    if (typeof window.CTA.syncRecordedFloorMs === 'function') {
      window.CTA.syncRecordedFloorMs([
        ...state.vendorInRecords,
        ...state.signInRecords,
        ...state.transferOutRecords,
        ...state.diffRecords
      ]);
    }
    populateSelectOptions();
    modules.vendor && modules.vendor.render();
    modules.transfer && modules.transfer.renderSignIn();
    modules.transfer && modules.transfer.renderTransfer();
    modules.diff && modules.diff.render();
  };

  function reloadGoodsStateFromLocalStorage() {
    const latest = loadGoodsStateFromLocalStorage();
    if (latest && typeof latest === 'object') {
      applyGoodsStateFromPayload(latest);
      if (typeof window.CTA.syncRecordedFloorMs === 'function') {
        window.CTA.syncRecordedFloorMs([
          ...state.vendorInRecords,
          ...state.signInRecords,
          ...state.transferOutRecords,
          ...state.diffRecords
        ]);
      }
      return true;
    }
    return false;
  }

  window.addEventListener('storage', (e) => {
    if (e.key === GOODS_MANAGE_STORAGE_KEY && reloadGoodsStateFromLocalStorage()) {
      populateSelectOptions();
      modules.vendor && modules.vendor.render();
      modules.transfer && modules.transfer.renderSignIn();
      modules.transfer && modules.transfer.renderTransfer();
      modules.diff && modules.diff.render();
      modules.transfer && modules.transfer.updateStockDisplay();
    }
  });

  const moduleCtx = {
    $, cleanTrim, money, getTodayDates, getNowMsRecord, getRecordTimeMs, toast,
    alert: openAlertModal, confirm: openConfirmModal, escapeHtml, escapeAttr,
    sortRowsByState, buildSortableTh, cycleSortState, bindRecordQueryFilter, createGoodsPager,
    state,
    helpers: { getWarehouseItemStock },
    getApiConfig: () => GOODS_API_CONFIG,
    syncGoodsApi,
    modules
  };

  modules.transfer = window.CTA.createGoodsTransferModule(moduleCtx);
  modules.vendor = window.CTA.createGoodsVendorModule(moduleCtx);
  modules.diff = window.CTA.createGoodsDiffModule(moduleCtx);

  state.dataReady = loadInitialGoodsState();

  state.dataReady.then(() => {
    resetUnsavedFieldsOnLoad();
    try {
      sessionStorage.removeItem(GOODS_MANAGE_ROLE_KEY);
      sessionStorage.removeItem(GOODS_MANAGE_TAB_KEY);
    } catch (_) {}
    state.currentRole = '';
    const permittedRoles = getAllowedRoleOptions();
    roleCombo.setValue(permittedRoles.length > 0 ? permittedRoles[0].label : '');
    if ($('btn-clear-role')) $('btn-clear-role').classList.add('hidden');
    syncSimulatedRoleWidth();
    applyRoleUI();
  });
});
