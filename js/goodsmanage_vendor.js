// 物品管理子模組：廠商進貨 (Vendor In Module)
window.CTA = window.CTA || {};
window.CTA.createGoodsVendorModule = (ctx) => {
  const {
    $, money, getNowMsRecord, toast, alert: openAlertModal, confirm: openConfirmModal,
    escapeHtml, escapeAttr, sortRowsByState, buildSortableTh, cycleSortState,
    bindRecordQueryFilter, createGoodsPager, state, helpers, getApiConfig, syncGoodsApi, modules
  } = ctx;

  const { getWarehouseItemStock } = helpers;
  const { getPendingTransferOutQty, getSignedTransferOutQty, formatShippedOutSummary } = modules.transferHelpers;
  const GOODS_API_CONFIG = getApiConfig();

  let vendorSortState = { key: 'date', dir: 'desc' };
  let hasActiveVendorFilter = false;
  let filteredVendorRows = [];

  const vendorPager = createGoodsPager('vendor', () => renderVendorInTable());

  const syncVendorTableHeaders = () => {
    const thead = $('vendor-in-thead');
    if (!thead) return;
    thead.innerHTML = `<tr>
      <th class="center" style="width: 68px;">序</th>
      ${buildSortableTh('入庫日期', 'date', vendorSortState)}
      ${buildSortableTh('入庫倉庫', 'warehouse', vendorSortState)}
      ${buildSortableTh('物品', 'goodsItem', vendorSortState)}
      ${buildSortableTh('入庫數量', 'inQty', vendorSortState, 'num-col')}
      ${buildSortableTh('入庫人員', 'operator', vendorSortState)}
      <th class="center" style="width: 80px;">編輯</th>
    </tr>`;
  };

  const enterVendorEditMode = (record) => {
    if (!record) return;
    state.editingVendorRecordId = record.id;
    ['vendor-warehouse', 'vendor-item', 'vendor-qty'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });
    $('vendor-warehouse').value = record.warehouse || '';
    $('vendor-item').value = record.goodsItem || '';
    $('vendor-qty').value = record.inQty != null ? record.inQty : '';

    $('btn-vendor-add').classList.add('hidden');
    $('btn-vendor-reset').classList.add('hidden');
    $('vendor-edit-actions').classList.remove('hidden');
    renderVendorInTable();
  };

  const exitVendorEditMode = () => {
    state.editingVendorRecordId = null;
    ['vendor-warehouse', 'vendor-item', 'vendor-qty'].forEach(fid => {
      const el = $(fid);
      el.value = '';
      el.classList.remove('highlight-error');
    });
    $('vendor-edit-actions').classList.add('hidden');
    $('btn-vendor-add').classList.remove('hidden');
    $('btn-vendor-reset').classList.remove('hidden');
    renderVendorInTable();
  };

  const vendorFilter = bindRecordQueryFilter({
    inputId: 'vendor-query-warehouse', wrapId: 'vendor-wh-combo-wrap', menuId: 'vendor-wh-combo-menu',
    clearBtnId: 'btn-clear-vendor-wh', toggleBtnId: 'btn-toggle-vendor-wh',
    itemId: 'vendor-query-item', startId: 'vendor-query-start-date', endId: 'vendor-query-end-date',
    searchBtnId: 'btn-vendor-search', resetBtnId: 'btn-vendor-query-reset', loadingId: 'vendor-loading',
    warehouseLabel: '倉庫入庫',
    requireWarehouse: false,
    onSearch: ({ rawWarehouse, matchedWarehouse, itemVal, startVal, endVal }) => {
      hasActiveVendorFilter = true;
      filteredVendorRows = state.vendorInRecords.filter(r => {
        if (rawWarehouse && (!matchedWarehouse || r.warehouse !== matchedWarehouse)) return false;
        if (itemVal !== '全部' && r.goodsItem !== itemVal) return false;
        const d = String(r.date || '').trim();
        if (startVal && d < startVal) return false;
        if (endVal && d > endVal) return false;
        return true;
      });
      vendorPager.setPage(1);
      renderVendorInTable();
    },
    onReset: () => {
      hasActiveVendorFilter = false;
      filteredVendorRows = [];
      vendorPager.setPage(1);
      renderVendorInTable();
    }
  });

  const renderVendorInTable = () => {
    const tbody = $('vendor-in-tbody');
    syncVendorTableHeaders();

    if (!hasActiveVendorFilter) {
      $('vendor-count-display').textContent = '0';
      tbody.innerHTML = `<tr><td colspan="7" class="empty">請選擇條件搜尋</td></tr>`;
      vendorPager.render(0, 1, 1);
      return;
    }

    const list = sortRowsByState(filteredVendorRows, vendorSortState, true);
    $('vendor-count-display').textContent = String(list.length);

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty">查無符合條件的資料</td></tr>`;
      vendorPager.render(0, 1, 1);
      return;
    }

    const itemsPerPage = vendorPager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(list.length / itemsPerPage));
    const currentPage = Math.min(Math.max(1, vendorPager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const pageData = list.slice(startIndex, startIndex + itemsPerPage);
    vendorPager.render(list.length, totalPages, currentPage);

    tbody.innerHTML = pageData.map((row, idx) => `
      <tr class="${row.id === state.editingVendorRecordId ? 'is-editing-row' : ''}">
        <td class="center">${startIndex + idx + 1}</td>
        <td>${escapeHtml(row.date || '')}</td>
        <td>${escapeHtml(row.warehouse || '')}</td>
        <td>${escapeHtml(row.goodsItem || '')}</td>
        <td class="num-col">${money(row.inQty)}</td>
        <td>${escapeHtml(row.operator || window.CTA.getOperatorName())}</td>
        <td class="center"><button type="button" class="btn primary small btn-vendor-edit" data-id="${row.id}">編輯</button></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.btn-vendor-edit').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const rec = state.vendorInRecords.find(r => r.id === id);
        if (rec) enterVendorEditMode(rec);
      });
    });
  };

  $('vendor-in-thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable[data-sort]');
    if (!th) return;
    vendorSortState = cycleSortState(vendorSortState, th.dataset.sort, ['inQty']);
    vendorPager.setPage(1);
    renderVendorInTable();
  });

  ['vendor-warehouse', 'vendor-item'].forEach(fid => {
    $(fid).addEventListener('change', (e) => e.currentTarget.classList.remove('highlight-error'));
  });

  $('vendor-qty').addEventListener('input', (e) => {
    const el = e.currentTarget;
    el.classList.remove('highlight-error');
    if (el.value !== '' && Number(el.value) < 1) {
      el.value = '';
    }
  });

  $('vendor-qty').addEventListener('keydown', (e) => {
    if (['-', '+', '.', 'e', 'E'].includes(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (state.editingVendorRecordId != null) {
        $('btn-vendor-save').click();
      } else {
        $('btn-vendor-add').click();
      }
    }
  });

  const validateVendorForm = () => {
    const whSel = $('vendor-warehouse');
    const itemSel = $('vendor-item');
    const qtyInput = $('vendor-qty');

    const whVal = whSel.value.trim();
    const itemVal = itemSel.value.trim();
    const qtyNum = Number(qtyInput.value);

    [whSel, itemSel, qtyInput].forEach(el => el.classList.remove('highlight-error'));

    let firstInvalid = null;
    if (!whVal) {
      whSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || whSel;
    }
    if (!itemVal) {
      itemSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || itemSel;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      qtyInput.classList.add('highlight-error');
      firstInvalid = firstInvalid || qtyInput;
    }

    if (firstInvalid) {
      openAlertModal('欄位填寫不完整！', () => firstInvalid.focus());
      return null;
    }

    return { whVal, itemVal, intQty: Math.floor(qtyNum) };
  };

  const removeLinkedVendorMovement = (rec) => {
    if (!rec) return;
    const book = state.inventoryDatasets[rec.warehouse] && state.inventoryDatasets[rec.warehouse][rec.goodsItem];
    if (!book || !Array.isArray(book.movements)) return;
    let mIdx = rec.movementId != null
      ? book.movements.findIndex(m => m.id === rec.movementId)
      : -1;
    if (mIdx === -1) {
      mIdx = book.movements.findIndex(m =>
        m.warehouse === '廠商' && m.date === rec.date && Number(m.inQty || 0) === Number(rec.inQty || 0)
      );
    }
    if (mIdx !== -1) {
      book.movements.splice(mIdx, 1);
    }
  };

  const appendVendorMovement = (whVal, itemVal, dateStr, intQty, nowRec) => {
    if (!state.inventoryDatasets[whVal]) state.inventoryDatasets[whVal] = {};
    if (!state.inventoryDatasets[whVal][itemVal]) {
      state.inventoryDatasets[whVal][itemVal] = {
        safetyStock: 0,
        openingStock: 0,
        movements: [],
        regionalStocks: []
      };
    }
    const movId = state.nextMovementId++;
    state.inventoryDatasets[whVal][itemVal].movements.push({
      id: movId,
      date: dateStr,
      warehouse: '廠商',
      inQty: intQty,
      outQty: 0,
      diffQty: 0,
      diffReason: '',
      createdAtStr: nowRec.isoMs,
      createdAtMs: nowRec.ms,
      updatedAtStr: nowRec.isoMs,
      updatedAtMs: nowRec.ms
    });
    return movId;
  };

  $('btn-vendor-add').addEventListener('click', async () => {
    await state.dataReady;
    const valid = validateVendorForm();
    if (!valid) return;

    const { whVal, itemVal, intQty } = valid;
    const nowRec = getNowMsRecord();
    const todayHyphen = nowRec.hyphen;
    const operatorName = window.CTA.getOperatorName();
    const movId = appendVendorMovement(whVal, itemVal, todayHyphen, intQty, nowRec);

    state.vendorInRecords.unshift({
      id: state.nextVendorRecordId++,
      movementId: movId,
      date: todayHyphen,
      warehouse: whVal,
      goodsItem: itemVal,
      inQty: intQty,
      operator: operatorName,
      createdAtStr: nowRec.isoMs,
      createdAtMs: nowRec.ms,
      updatedAtStr: nowRec.isoMs,
      updatedAtMs: nowRec.ms
    });

    $('vendor-warehouse').value = '';
    $('vendor-item').value = '';
    $('vendor-qty').value = '';
    if (hasActiveVendorFilter) {
      $('btn-vendor-search').click();
    } else {
      renderVendorInTable();
    }
    modules.transfer && modules.transfer.updateStockDisplay();
    syncGoodsApi(GOODS_API_CONFIG.endpoints.vendorIn, 'POST', { action: 'create', record: state.vendorInRecords[0] });
    toast(`已新增「${whVal} - ${itemVal}」入庫 ${money(intQty)} 件，庫存數量已更新。`);
  });

  $('btn-vendor-reset').addEventListener('click', () => {
    ['vendor-warehouse', 'vendor-item', 'vendor-qty'].forEach(fid => {
      const el = $(fid);
      el.value = '';
      el.classList.remove('highlight-error');
    });
  });

  $('btn-vendor-save').addEventListener('click', async () => {
    await state.dataReady;
    if (state.editingVendorRecordId == null) return;
    const valid = validateVendorForm();
    if (!valid) return;

    const rec = state.vendorInRecords.find(r => r.id === state.editingVendorRecordId);
    if (!rec) {
      exitVendorEditMode();
      return;
    }

    const { whVal, itemVal, intQty } = valid;
    const oldWh = rec.warehouse;
    const oldItem = rec.goodsItem;
    const oldQty = Number(rec.inQty || 0);
    const oldBookStock = getWarehouseItemStock(oldWh, oldItem);
    const oldPendingQty = getPendingTransferOutQty(oldWh, oldItem);
    const oldAvailableStock = Math.max(0, oldBookStock - oldPendingQty);
    const signedOutQty = getSignedTransferOutQty(oldWh, oldItem);
    const shippedSummary = formatShippedOutSummary(signedOutQty, oldPendingQty);

    if (whVal === oldWh && itemVal === oldItem) {
      if (intQty < oldQty) {
        const reduceBy = oldQty - intQty;
        if (reduceBy > oldAvailableStock) {
          const qtyInput = $('vendor-qty');
          qtyInput.classList.add('highlight-error');
          const minRequiredQty = Math.max(1, oldQty - oldAvailableStock);
          const alertMsg = shippedSummary
            ? `「${oldWh} - ${oldItem}」目前${shippedSummary}，入庫數量不可減少至低於已出貨數量（本筆最低需保留 ${money(minRequiredQty)} 件）！`
            : `「${oldWh} - ${oldItem}」目前剩餘可用存量僅剩 ${money(oldAvailableStock)} 件，減少數量不可大於目前可用存量（本筆最低需保留 ${money(minRequiredQty)} 件）！`;
          openAlertModal(alertMsg, () => qtyInput.focus());
          return;
        }
      }
    } else if (oldQty > oldAvailableStock) {
      const alertMsg = shippedSummary
        ? `「${oldWh} - ${oldItem}」目前${shippedSummary}，扣除原入庫數量後庫存將不足，不可變更入庫倉庫或物品！`
        : `「${oldWh} - ${oldItem}」目前剩餘可用存量僅剩 ${money(oldAvailableStock)} 件，小於原入庫數量（${money(oldQty)} 件），不可變更入庫倉庫或物品！`;
      openAlertModal(alertMsg);
      return;
    }

    const nowRec = getNowMsRecord();

    removeLinkedVendorMovement(rec);
    const newMovId = appendVendorMovement(whVal, itemVal, rec.date || nowRec.hyphen, intQty, nowRec);

    rec.movementId = newMovId;
    rec.warehouse = whVal;
    rec.goodsItem = itemVal;
    rec.inQty = intQty;
    rec.updatedAtStr = nowRec.isoMs;
    rec.updatedAtMs = nowRec.ms;

    if (hasActiveVendorFilter) {
      $('btn-vendor-search').click();
    }
    exitVendorEditMode();
    modules.transfer && modules.transfer.updateStockDisplay();
    syncGoodsApi(`${GOODS_API_CONFIG.endpoints.vendorIn}/${encodeURIComponent(rec.id)}`, 'PUT', { action: 'update', record: { ...rec } });
    toast('已成功儲存入庫紀錄，庫存數量已更新。');
  });

  $('btn-vendor-leave').addEventListener('click', () => {
    openConfirmModal('你的資料尚未儲存，確定要離開嗎？', '確定', () => {
      exitVendorEditMode();
    });
  });

  $('btn-vendor-delete').addEventListener('click', () => {
    if (state.editingVendorRecordId == null) return;
    const rec = state.vendorInRecords.find(r => r.id === state.editingVendorRecordId);
    if (!rec) {
      exitVendorEditMode();
      return;
    }

    const oldWh = rec.warehouse;
    const oldItem = rec.goodsItem;
    const oldQty = Number(rec.inQty || 0);
    const oldBookStock = getWarehouseItemStock(oldWh, oldItem);
    const oldPendingQty = getPendingTransferOutQty(oldWh, oldItem);
    const oldAvailableStock = Math.max(0, oldBookStock - oldPendingQty);

    if (oldQty > oldAvailableStock) {
      const signedOutQty = getSignedTransferOutQty(oldWh, oldItem);
      const shippedSummary = formatShippedOutSummary(signedOutQty, oldPendingQty);
      const alertMsg = shippedSummary
        ? `「${oldWh} - ${oldItem}」目前${shippedSummary}，扣除本筆入庫（${money(oldQty)} 件）後庫存將不足，不可刪除此入庫紀錄！`
        : `「${oldWh} - ${oldItem}」目前剩餘可用存量僅剩 ${money(oldAvailableStock)} 件，小於本筆入庫數量（${money(oldQty)} 件），不可刪除此入庫紀錄！`;
      openAlertModal(alertMsg);
      return;
    }

    openConfirmModal('確定刪除入庫紀錄嗎？', '確認', () => {
      const idx = state.vendorInRecords.findIndex(r => r.id === state.editingVendorRecordId);
      if (idx !== -1) {
        const [removed] = state.vendorInRecords.splice(idx, 1);
        filteredVendorRows = filteredVendorRows.filter(r => r.id !== removed.id);
        removeLinkedVendorMovement(removed);
      }
          exitVendorEditMode();
      modules.transfer && modules.transfer.updateStockDisplay();
      syncGoodsApi(`${GOODS_API_CONFIG.endpoints.vendorIn}/${encodeURIComponent(rec.id)}`, 'DELETE', { action: 'delete', id: rec.id });
      toast('已成功刪除入庫紀錄，庫存數量已更新。');
    });
  });

  const resetForm = () => {
    state.editingVendorRecordId = null;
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
  };

  const populateOptions = () => {
    const vendorWhSel = $('vendor-warehouse');
    if (vendorWhSel) {
      const prevVendorWh = vendorWhSel.value;
      vendorWhSel.innerHTML = `<option value="" ${prevVendorWh ? '' : 'selected'} disabled>請選擇</option>` +
        state.warehouses.map(wh => `<option value="${escapeAttr(wh)}" ${wh === prevVendorWh ? 'selected' : ''}>${escapeHtml(wh)}</option>`).join('');
    }
    const vendorItemSel = $('vendor-item');
    if (vendorItemSel) {
      const prevVendorItem = vendorItemSel.value;
      vendorItemSel.innerHTML = `<option value="" ${prevVendorItem ? '' : 'selected'} disabled>請選擇</option>` +
        state.goodsItems.map(item => `<option value="${escapeAttr(item)}" ${item === prevVendorItem ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('');
    }
  };

  return {
    render: renderVendorInTable,
    enterEditMode: enterVendorEditMode,
    exitEditMode: exitVendorEditMode,
    resetForm,
    resetFilter: () => vendorFilter && vendorFilter.reset(),
    populateOptions
  };
};
