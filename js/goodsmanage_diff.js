// 物品管理子模組：盤點盤差 (Inventory Discrepancy Module)
window.CTA = window.CTA || {};
window.CTA.createGoodsDiffModule = (ctx) => {
  const {
    $, money, getNowMsRecord, toast, alert: openAlertModal, confirm: openConfirmModal,
    escapeHtml, escapeAttr, sortRowsByState, buildSortableTh, cycleSortState,
    bindRecordQueryFilter, createGoodsPager, state, helpers, getApiConfig, syncGoodsApi, modules
  } = ctx;

  const GOODS_API_CONFIG = getApiConfig();

  let diffSortState = { key: 'date', dir: 'desc' };
  let hasActiveDiffFilter = false;
  let filteredDiffRows = [];

  const getAreaMapFromArrays = () => {
    const map = {};
    state.regionalWarehouses.forEach(rg => {
      map[rg] = state.areaWarehouses.filter(a => state.areaWarehouseRegions[a] === rg);
    });
    return map;
  };

  const diffWhSelector = window.CTA.createWarehouseTierSelector({
    radioName: 'diff-wh-tier',
    hqSelectId: 'diff-wh-hq',
    regionSelectId: 'diff-wh-region',
    areaSelectId: 'diff-wh-area',
    getHqList: () => state.warehouses,
    getRegionList: () => state.regionalWarehouses,
    getAreaMap: getAreaMapFromArrays
  });
  const syncDiffWarehouseTierUI = (preserveValues = false) => diffWhSelector.syncUI(preserveValues);
  const clearDiffWarehouseErrors = () => diffWhSelector.clearErrors();

  const diffPager = createGoodsPager('diff', () => renderDiffTable());

  const syncDiffTableHeaders = () => {
    const thead = $('diff-thead');
    if (!thead) return;
    const canEditDiff = state.currentRole === 'hq';
    thead.innerHTML = `<tr>
      <th class="center" style="width: 68px;">序</th>
      ${buildSortableTh('盤差日期', 'date', diffSortState)}
      ${buildSortableTh('倉庫', 'warehouse', diffSortState)}
      ${buildSortableTh('物品', 'goodsItem', diffSortState)}
      ${buildSortableTh('盤差數量', 'diffQty', diffSortState, 'num-col')}
      ${buildSortableTh('盤差原因', 'diffReason', diffSortState)}
      ${buildSortableTh('作業人員', 'operator', diffSortState)}
      ${canEditDiff ? '<th class="center" style="width: 80px;">編輯</th>' : ''}
    </tr>`;
  };

  const renderDiffTable = () => {
    const tbody = $('diff-tbody');
    const canEditDiff = state.currentRole === 'hq';
    const colCount = canEditDiff ? 8 : 7;
    syncDiffTableHeaders();

    if (!hasActiveDiffFilter) {
      $('diff-count-display').textContent = '0';
      tbody.innerHTML = `<tr><td colspan="${colCount}" class="empty">請選擇條件搜尋</td></tr>`;
      diffPager.render(0, 1, 1);
      return;
    }

    const list = sortRowsByState(filteredDiffRows, diffSortState, true);

    $('diff-count-display').textContent = String(list.length);

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colCount}" class="empty">查無符合條件的資料</td></tr>`;
      diffPager.render(0, 1, 1);
      return;
    }

    const itemsPerPage = diffPager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(list.length / itemsPerPage));
    const currentPage = Math.min(Math.max(1, diffPager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const pageData = list.slice(startIndex, startIndex + itemsPerPage);
    diffPager.render(list.length, totalPages, currentPage);

    tbody.innerHTML = pageData.map((row, idx) => `
      <tr class="${row.id === state.editingDiffRecordId ? 'is-editing-row' : ''}">
        <td class="center">${startIndex + idx + 1}</td>
        <td>${escapeHtml(row.date || '')}</td>
        <td>${escapeHtml(row.warehouse || '')}</td>
        <td>${escapeHtml(row.goodsItem || '')}</td>
        <td class="num-col">${money(row.diffQty)}</td>
        <td>${escapeHtml(row.diffReason || '')}</td>
        <td>${escapeHtml(row.operator || window.CTA.getOperatorName())}</td>
        ${canEditDiff ? `<td class="center"><button type="button" class="btn primary small btn-diff-edit" data-id="${row.id}">編輯</button></td>` : ''}
      </tr>
    `).join('');

    if (canEditDiff) {
      tbody.querySelectorAll('.btn-diff-edit').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const id = Number(e.currentTarget.dataset.id);
          const rec = state.diffRecords.find(r => r.id === id);
          if (rec) enterDiffEditMode(rec);
        });
      });
    }
  };

  $('diff-thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable[data-sort]');
    if (!th) return;
    diffSortState = cycleSortState(diffSortState, th.dataset.sort, ['diffQty']);
    diffPager.setPage(1);
    renderDiffTable();
  });

  ['diff-item', 'diff-reason'].forEach(fid => {
    $(fid).addEventListener('change', (e) => e.currentTarget.classList.remove('highlight-error'));
  });

  $('diff-qty').addEventListener('input', (e) => {
    e.currentTarget.classList.remove('highlight-error');
  });

  $('diff-qty').addEventListener('keydown', (e) => {
    if (['.', 'e', 'E'].includes(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      $('btn-diff-add').click();
    }
  });

  $('btn-diff-add').addEventListener('click', async () => {
    await state.dataReady;
    const itemSel = $('diff-item');
    const qtyInput = $('diff-qty');
    const reasonSel = $('diff-reason');

    const itemVal = itemSel.value.trim();
    const rawQtyStr = qtyInput.value.trim();
    const qtyNum = rawQtyStr === '' ? NaN : Number(rawQtyStr);
    const reasonVal = reasonSel.value.trim();

    const whPick = diffWhSelector.getSelection({ validate: true });
    [itemSel, qtyInput, reasonSel].forEach(el => el.classList.remove('highlight-error'));

    let firstInvalid = whPick.invalidEl;
    const missingFields = whPick.invalidEl ? ['盤差倉庫'] : [];
    const targetWh = whPick.warehouse;

    if (!itemVal) {
      itemSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || itemSel;
      missingFields.push('物品');
    }
    if (!Number.isFinite(qtyNum) || Math.trunc(qtyNum) === 0) {
      qtyInput.classList.add('highlight-error');
      firstInvalid = firstInvalid || qtyInput;
      missingFields.push('盤差數量');
    }
    if (!reasonVal) {
      reasonSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || reasonSel;
      missingFields.push('盤差原因');
    }

    if (firstInvalid) {
      let msg = '請完整填寫必填欄位（盤差倉庫、物品、盤差數量、盤差原因）！';
      if (missingFields.length === 1) {
        if (missingFields[0] === '盤差數量') {
          msg = '請輸入不可為 0 的「盤差數量」（可為正數或負數）！';
        } else if (missingFields[0] === '盤差倉庫' && whPick.errorMsg) {
          msg = whPick.errorMsg;
        } else {
          msg = `請選擇「${missingFields[0]}」！`;
        }
      }
      openAlertModal(msg, () => firstInvalid.focus());
      return;
    }

    const intQty = Math.trunc(qtyNum);
    const nowRec = getNowMsRecord();
    const todayHyphen = nowRec.hyphen;
    const operatorName = window.CTA.getOperatorName();

    const createdMovId = state.nextMovementId++;
    state.diffRecords.unshift({
      id: state.nextDiffRecordId++,
      movementId: createdMovId,
      date: todayHyphen,
      warehouse: targetWh,
      goodsItem: itemVal,
      diffQty: intQty,
      diffReason: reasonVal,
      operator: operatorName,
      createdAtStr: nowRec.isoMs,
      createdAtMs: nowRec.ms,
      updatedAtStr: nowRec.isoMs,
      updatedAtMs: nowRec.ms
    });

    // 依盤差倉庫所屬層級，同步寫入對應庫存明細
    if (state.warehouses.includes(targetWh)) {
      if (!state.inventoryDatasets[targetWh]) state.inventoryDatasets[targetWh] = {};
      if (!state.inventoryDatasets[targetWh][itemVal]) {
        state.inventoryDatasets[targetWh][itemVal] = {
          safetyStock: 0,
          openingStock: 0,
          movements: [],
          regionalStocks: []
        };
      }
      state.inventoryDatasets[targetWh][itemVal].movements.push({
        id: createdMovId,
        date: todayHyphen,
        warehouse: targetWh,
        inQty: 0,
        outQty: 0,
        diffQty: intQty,
        diffReason: reasonVal,
        createdAtStr: nowRec.isoMs,
        createdAtMs: nowRec.ms,
        updatedAtStr: nowRec.isoMs,
        updatedAtMs: nowRec.ms
      });
    } else if (state.regionalWarehouses.includes(targetWh)) {
      if (!state.regionalInventoryDatasets[targetWh]) state.regionalInventoryDatasets[targetWh] = {};
      if (!state.regionalInventoryDatasets[targetWh][itemVal]) {
        state.regionalInventoryDatasets[targetWh][itemVal] = {
          safetyStock: 2,
          openingStock: 0,
          movements: [],
          areaStocks: []
        };
      }
      state.regionalInventoryDatasets[targetWh][itemVal].movements.push({
        id: createdMovId,
        date: todayHyphen,
        warehouse: targetWh,
        inQty: 0,
        outQty: 0,
        transferQty: 0,
        diffQty: intQty,
        diffReason: reasonVal,
        createdAtStr: nowRec.isoMs,
        createdAtMs: nowRec.ms,
        updatedAtStr: nowRec.isoMs,
        updatedAtMs: nowRec.ms
      });
      Object.values(state.inventoryDatasets).forEach(whBook => {
        const itemRec = whBook && whBook[itemVal];
        if (!itemRec || !Array.isArray(itemRec.regionalStocks)) return;
        const regRow = itemRec.regionalStocks.find(r => r.warehouse === targetWh);
        if (regRow) {
          regRow.diffQty = Number(regRow.diffQty || 0) + intQty;
          regRow.stockQty = Math.max(0, Number(regRow.stockQty || 0) + intQty);
        }
      });
    } else if (state.areaWarehouses.includes(targetWh)) {
      if (!state.areaInventoryDatasets[targetWh]) state.areaInventoryDatasets[targetWh] = {};
      if (!state.areaInventoryDatasets[targetWh][itemVal]) {
        state.areaInventoryDatasets[targetWh][itemVal] = {
          safetyStock: 2,
          openingStock: 0,
          movements: []
        };
      }
      state.areaInventoryDatasets[targetWh][itemVal].movements.push({
        id: createdMovId,
        date: todayHyphen,
        warehouse: targetWh,
        inQty: 0,
        outQty: 0,
        transferQty: 0,
        diffQty: intQty,
        diffReason: reasonVal,
        createdAtStr: nowRec.isoMs,
        createdAtMs: nowRec.ms,
        updatedAtStr: nowRec.isoMs,
        updatedAtMs: nowRec.ms
      });
      const parentReg = state.areaWarehouseRegions[targetWh];
      if (parentReg) {
        if (!state.regionalInventoryDatasets[parentReg]) state.regionalInventoryDatasets[parentReg] = {};
        if (!state.regionalInventoryDatasets[parentReg][itemVal]) {
          state.regionalInventoryDatasets[parentReg][itemVal] = {
            safetyStock: 2,
            openingStock: 0,
            movements: [],
            areaStocks: []
          };
        }
        const regBook = state.regionalInventoryDatasets[parentReg][itemVal];
        if (!Array.isArray(regBook.areaStocks)) regBook.areaStocks = [];
        let areaRow = regBook.areaStocks.find(a => a.warehouse === targetWh);
        if (!areaRow) {
          areaRow = { warehouse: targetWh, inQty: 0, receiveQty: 0, transferQty: 0, diffQty: 0, stockQty: 0 };
          regBook.areaStocks.push(areaRow);
        }
        areaRow.diffQty = Number(areaRow.diffQty || 0) + intQty;
        areaRow.stockQty = Math.max(0, Number(areaRow.stockQty || 0) + intQty);
      }
    }

    const defaultTierRadio = document.querySelector('input[name="diff-wh-tier"][value="hq"]');
    if (defaultTierRadio) defaultTierRadio.checked = true;
    syncDiffWarehouseTierUI(false);
    itemSel.value = '';
    qtyInput.value = '';
    reasonSel.value = '';

    if (hasActiveDiffFilter) {
      $('btn-diff-search').click();
    } else {
      renderDiffTable();
    }
    modules.transfer && modules.transfer.updateStockDisplay();
    syncGoodsApi(GOODS_API_CONFIG.endpoints.diff, 'POST', { action: 'create', record: state.diffRecords[0] });
    toast(`已新增「${targetWh} - ${itemVal}」盤差紀錄（${intQty > 0 ? '+' + money(intQty) : money(intQty)}），庫存數量已更新。`);
  });

  const enterDiffEditMode = (record) => {
    if (!record) return;
    state.editingDiffRecordId = record.id;
    let targetTier = 'hq';
    if (state.areaWarehouses.includes(record.warehouse)) {
      targetTier = 'area';
    } else if (state.regionalWarehouses.includes(record.warehouse)) {
      targetTier = 'region';
    }
    
    const parentReg = targetTier === 'area' ? (state.areaWarehouseRegions[record.warehouse] || '') : '';
    diffWhSelector.setSelection(targetTier, record.warehouse, parentReg);
    
    $('diff-item').value = record.goodsItem || '';
    $('diff-qty').value = record.diffQty != null ? record.diffQty : '';
    $('diff-reason').value = record.diffReason || '';
    
    clearDiffWarehouseErrors();
    ['diff-item', 'diff-qty', 'diff-reason'].forEach(fid => $(fid).classList.remove('highlight-error'));
    
    $('btn-diff-add').classList.add('hidden');
    $('btn-diff-reset').classList.add('hidden');
    $('diff-edit-actions').classList.remove('hidden');
    renderDiffTable();
  };

  const exitDiffEditMode = () => {
    state.editingDiffRecordId = null;
    const defaultTierRadio = document.querySelector('input[name="diff-wh-tier"][value="hq"]');
    if (defaultTierRadio) defaultTierRadio.checked = true;
    syncDiffWarehouseTierUI(false);
    ['diff-item', 'diff-qty', 'diff-reason'].forEach(fid => {
      const el = $(fid);
      el.value = '';
      el.classList.remove('highlight-error');
    });
    $('diff-edit-actions').classList.add('hidden');
    $('btn-diff-add').classList.remove('hidden');
    $('btn-diff-reset').classList.remove('hidden');
    renderDiffTable();
  };

  const syncStockForDiffChange = (oldRec, newTargetWh, newItemVal, newIntQty, newReasonVal) => {
    // Revert old changes
    if (oldRec) {
      const oldWh = oldRec.warehouse;
      const oldItem = oldRec.goodsItem;
      const oldQty = Number(oldRec.diffQty || 0);
      const datasets = [state.inventoryDatasets, state.regionalInventoryDatasets, state.areaInventoryDatasets];
      datasets.forEach(ds => {
        const book = ds[oldWh] && ds[oldWh][oldItem];
        if (book && Array.isArray(book.movements)) {
          let idx = oldRec.movementId != null
            ? book.movements.findIndex(m => m.id === oldRec.movementId)
            : -1;
          if (idx === -1) {
            idx = book.movements.findIndex(m => m.date === oldRec.date && m.diffReason === oldRec.diffReason && Number(m.diffQty || 0) === oldQty);
          }
          if (idx !== -1) book.movements.splice(idx, 1);
        }
      });
      if (state.regionalWarehouses.includes(oldWh)) {
        Object.values(state.inventoryDatasets).forEach(whBook => {
          const iRec = whBook && whBook[oldItem];
          if (iRec && Array.isArray(iRec.regionalStocks)) {
            const regRow = iRec.regionalStocks.find(r => r.warehouse === oldWh);
            if (regRow) {
              regRow.diffQty = Number(regRow.diffQty || 0) - oldQty;
              regRow.stockQty = Math.max(0, Number(regRow.stockQty || 0) - oldQty);
            }
          }
        });
      } else if (state.areaWarehouses.includes(oldWh)) {
        const pReg = state.areaWarehouseRegions[oldWh];
        const rBook = pReg && state.regionalInventoryDatasets[pReg] && state.regionalInventoryDatasets[pReg][oldItem];
        if (rBook && Array.isArray(rBook.areaStocks)) {
          const aRow = rBook.areaStocks.find(a => a.warehouse === oldWh);
          if (aRow) {
            aRow.diffQty = Number(aRow.diffQty || 0) - oldQty;
            aRow.stockQty = Math.max(0, Number(aRow.stockQty || 0) - oldQty);
          }
        }
      }
    }

    // Apply new changes
    if (newTargetWh && newItemVal && newIntQty != null) {
      const nowRec = getNowMsRecord();
      const movDate = (oldRec && oldRec.date) ? oldRec.date : nowRec.hyphen;
      const newMovId = state.nextMovementId++;
      if (state.warehouses.includes(newTargetWh)) {
        if (!state.inventoryDatasets[newTargetWh]) state.inventoryDatasets[newTargetWh] = {};
        if (!state.inventoryDatasets[newTargetWh][newItemVal]) {
          state.inventoryDatasets[newTargetWh][newItemVal] = { safetyStock: 0, openingStock: 0, movements: [], regionalStocks: [] };
        }
        state.inventoryDatasets[newTargetWh][newItemVal].movements.push({
          id: newMovId, date: movDate, warehouse: newTargetWh,
          inQty: 0, outQty: 0, diffQty: newIntQty, diffReason: newReasonVal,
          createdAtStr: nowRec.isoMs, createdAtMs: nowRec.ms, updatedAtStr: nowRec.isoMs, updatedAtMs: nowRec.ms
        });
      } else if (state.regionalWarehouses.includes(newTargetWh)) {
        if (!state.regionalInventoryDatasets[newTargetWh]) state.regionalInventoryDatasets[newTargetWh] = {};
        if (!state.regionalInventoryDatasets[newTargetWh][newItemVal]) {
          state.regionalInventoryDatasets[newTargetWh][newItemVal] = { safetyStock: 2, openingStock: 0, movements: [], areaStocks: [] };
        }
        state.regionalInventoryDatasets[newTargetWh][newItemVal].movements.push({
          id: newMovId, date: movDate, warehouse: newTargetWh,
          inQty: 0, outQty: 0, transferQty: 0, diffQty: newIntQty, diffReason: newReasonVal,
          createdAtStr: nowRec.isoMs, createdAtMs: nowRec.ms, updatedAtStr: nowRec.isoMs, updatedAtMs: nowRec.ms
        });
        Object.values(state.inventoryDatasets).forEach(whBook => {
          const itemRec = whBook && whBook[newItemVal];
          if (itemRec && Array.isArray(itemRec.regionalStocks)) {
            const regRow = itemRec.regionalStocks.find(r => r.warehouse === newTargetWh);
            if (regRow) {
              regRow.diffQty = Number(regRow.diffQty || 0) + newIntQty;
              regRow.stockQty = Math.max(0, Number(regRow.stockQty || 0) + newIntQty);
            }
          }
        });
      } else if (state.areaWarehouses.includes(newTargetWh)) {
        if (!state.areaInventoryDatasets[newTargetWh]) state.areaInventoryDatasets[newTargetWh] = {};
        if (!state.areaInventoryDatasets[newTargetWh][newItemVal]) {
          state.areaInventoryDatasets[newTargetWh][newItemVal] = { safetyStock: 2, openingStock: 0, movements: [] };
        }
        state.areaInventoryDatasets[newTargetWh][newItemVal].movements.push({
          id: newMovId, date: movDate, warehouse: newTargetWh,
          inQty: 0, outQty: 0, transferQty: 0, diffQty: newIntQty, diffReason: newReasonVal,
          createdAtStr: nowRec.isoMs, createdAtMs: nowRec.ms, updatedAtStr: nowRec.isoMs, updatedAtMs: nowRec.ms
        });
        const parentReg = state.areaWarehouseRegions[newTargetWh];
        if (parentReg) {
          if (!state.regionalInventoryDatasets[parentReg]) state.regionalInventoryDatasets[parentReg] = {};
          if (!state.regionalInventoryDatasets[parentReg][newItemVal]) {
            state.regionalInventoryDatasets[parentReg][newItemVal] = {
              safetyStock: 2,
              openingStock: 0,
              movements: [],
              areaStocks: []
            };
          }
          const regBook = state.regionalInventoryDatasets[parentReg][newItemVal];
          if (!Array.isArray(regBook.areaStocks)) regBook.areaStocks = [];
          let areaRow = regBook.areaStocks.find(a => a.warehouse === newTargetWh);
          if (!areaRow) {
            areaRow = { warehouse: newTargetWh, inQty: 0, receiveQty: 0, transferQty: 0, diffQty: 0, stockQty: 0 };
            regBook.areaStocks.push(areaRow);
          }
          areaRow.diffQty = Number(areaRow.diffQty || 0) + newIntQty;
          areaRow.stockQty = Math.max(0, Number(areaRow.stockQty || 0) + newIntQty);
        }
      }
      return newMovId;
    }
    return null;
  };

  $('btn-diff-save').addEventListener('click', async () => {
    await state.dataReady;
    if (state.editingDiffRecordId == null) return;
    const rec = state.diffRecords.find(r => r.id === state.editingDiffRecordId);
    if (!rec) { exitDiffEditMode(); return; }

    const itemSel = $('diff-item');
    const qtyInput = $('diff-qty');
    const reasonSel = $('diff-reason');

    const itemVal = itemSel.value.trim();
    const rawQtyStr = qtyInput.value.trim();
    const qtyNum = rawQtyStr === '' ? NaN : Number(rawQtyStr);
    const reasonVal = reasonSel.value.trim();

    const whPick = diffWhSelector.getSelection({ validate: true });
    [itemSel, qtyInput, reasonSel].forEach(el => el.classList.remove('highlight-error'));

    let firstInvalid = whPick.invalidEl;
    const missingFields = whPick.invalidEl ? ['盤差倉庫'] : [];
    const targetWh = whPick.warehouse;

    if (!itemVal) { itemSel.classList.add('highlight-error'); firstInvalid = firstInvalid || itemSel; missingFields.push('物品'); }
    if (!Number.isFinite(qtyNum) || Math.trunc(qtyNum) === 0) { qtyInput.classList.add('highlight-error'); firstInvalid = firstInvalid || qtyInput; missingFields.push('盤差數量'); }
    if (!reasonVal) { reasonSel.classList.add('highlight-error'); firstInvalid = firstInvalid || reasonSel; missingFields.push('盤差原因'); }

    if (firstInvalid) {
      let msg = '請完整填寫必填欄位（盤差倉庫、物品、盤差數量、盤差原因）！';
      if (missingFields.length === 1) {
        if (missingFields[0] === '盤差數量') msg = '請輸入不可為 0 的「盤差數量」（可為正數或負數）！';
        else if (missingFields[0] === '盤差倉庫' && whPick.errorMsg) msg = whPick.errorMsg;
        else msg = `請選擇「${missingFields[0]}」！`;
      }
      openAlertModal(msg, () => firstInvalid.focus());
      return;
    }

    const intQty = Math.trunc(qtyNum);

    const updatedMovId = syncStockForDiffChange(rec, targetWh, itemVal, intQty, reasonVal);
    const nowRec = getNowMsRecord();
    rec.movementId = updatedMovId;
    rec.warehouse = targetWh;
    rec.goodsItem = itemVal;
    rec.diffQty = intQty;
    rec.diffReason = reasonVal;
    rec.updatedAtStr = nowRec.isoMs;
    rec.updatedAtMs = nowRec.ms;

    if (hasActiveDiffFilter) {
      $('btn-diff-search').click();
    }
    exitDiffEditMode();
    modules.transfer && modules.transfer.updateStockDisplay();
    syncGoodsApi(`${GOODS_API_CONFIG.endpoints.diff}/${encodeURIComponent(rec.id)}`, 'PUT', { action: 'update', record: { ...rec } });
    toast('已成功儲存盤差紀錄，庫存數量已更新。');
  });

  $('btn-diff-leave').addEventListener('click', () => {
    openConfirmModal('你的資料尚未儲存，確定要離開嗎？', '確定', () => {
      exitDiffEditMode();
    });
  });

  $('btn-diff-delete').addEventListener('click', () => {
    if (state.editingDiffRecordId == null) return;
    const targetId = state.editingDiffRecordId;
    openConfirmModal('確定刪除盤差紀錄嗎？', '確認', () => {
      const idx = state.diffRecords.findIndex(r => r.id === targetId);
      if (idx !== -1) {
        const [removed] = state.diffRecords.splice(idx, 1);
        filteredDiffRows = filteredDiffRows.filter(r => r.id !== removed.id);
        syncStockForDiffChange(removed, null, null, null, null);
      }
      exitDiffEditMode();
      modules.transfer && modules.transfer.updateStockDisplay();
      syncGoodsApi(`${GOODS_API_CONFIG.endpoints.diff}/${encodeURIComponent(targetId)}`, 'DELETE', { action: 'delete', id: targetId });
      toast('已成功刪除盤差紀錄，庫存數量已更新。');
    });
  });

  $('btn-diff-reset').addEventListener('click', () => {
    const defaultTierRadio = document.querySelector('input[name="diff-wh-tier"][value="hq"]');
    if (defaultTierRadio) defaultTierRadio.checked = true;
    syncDiffWarehouseTierUI(false);
    ['diff-item', 'diff-qty', 'diff-reason'].forEach(fid => {
      const el = $(fid);
      el.value = '';
      el.classList.remove('highlight-error');
    });
  });

  // ==================== 分頁五：盤差作業查詢條件互動 ====================
  const diffFilter = bindRecordQueryFilter({
    inputId: 'diff-query-warehouse', wrapId: 'diff-wh-combo-wrap', menuId: 'diff-wh-combo-menu',
    clearBtnId: 'btn-clear-diff-wh', toggleBtnId: 'btn-toggle-diff-wh',
    itemId: 'diff-query-item', startId: 'diff-query-start-date', endId: 'diff-query-end-date',
    searchBtnId: 'btn-diff-search', resetBtnId: 'btn-diff-query-reset', loadingId: 'diff-loading',
    requireWarehouse: false,
    onSearch: ({ rawWarehouse, matchedWarehouse, itemVal, startVal, endVal }) => {
      hasActiveDiffFilter = true;
      filteredDiffRows = state.diffRecords.filter(r => {
        if (rawWarehouse) {
          if (!matchedWarehouse || r.warehouse !== matchedWarehouse) return false;
        } else if (state.currentRole !== 'hq' && !state.myPermittedWarehouses.includes(r.warehouse)) {
          return false;
        }
        if (itemVal !== '全部' && r.goodsItem !== itemVal) return false;
        const d = String(r.date || '').trim();
        if (startVal && d < startVal) return false;
        if (endVal && d > endVal) return false;
        return true;
      });
      diffPager.setPage(1);
      renderDiffTable();
    },
    onReset: () => {
      hasActiveDiffFilter = false;
      filteredDiffRows = [];
      diffPager.setPage(1);
      renderDiffTable();
    }
  });

  const resetForm = () => {
    state.editingDiffRecordId = null;
    const defaultDiffRadio = document.querySelector('input[name="diff-wh-tier"][value="hq"]');
    if (defaultDiffRadio) defaultDiffRadio.checked = true;
    syncDiffWarehouseTierUI(false);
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

  const populateOptions = () => {
    diffWhSelector.populate(true);

    const diffItemSel = $('diff-item');
    if (diffItemSel) {
      const prevDiffItem = diffItemSel.value;
      diffItemSel.innerHTML = `<option value="" ${prevDiffItem ? '' : 'selected'} disabled>請選擇</option>` +
        state.goodsItems.map(item => `<option value="${escapeAttr(item)}" ${item === prevDiffItem ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('');
    }

    const diffReasonSel = $('diff-reason');
    if (diffReasonSel) {
      const prevDiffReason = diffReasonSel.value;
      diffReasonSel.innerHTML = `<option value="" ${prevDiffReason ? '' : 'selected'} disabled>請選擇</option>` +
        state.diffReasons.map(rs => `<option value="${escapeAttr(rs)}" ${rs === prevDiffReason ? 'selected' : ''}>${escapeHtml(rs)}</option>`).join('');
    }
  };

  return {
    render: renderDiffTable,
    enterEditMode: enterDiffEditMode,
    exitEditMode: exitDiffEditMode,
    resetForm,
    resetFilter: () => {
      if (typeof diffFilter !== 'undefined') diffFilter.reset();
    },
    populateOptions
  };
};
