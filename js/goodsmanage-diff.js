// 物資庫存管理子模組：goodsmanage-diff.js
(() => {
  'use strict';
  window.CTA = window.CTA || {};
  window.CTA.GMModules = window.CTA.GMModules || {};

  window.CTA.GMModules.initDiff = (gm) => {
    const { $, cleanTrim, money, getTodayDates, getNowMsRecord, getRecordTimeMs, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;
    const {
      GOODS_API_CONFIG, syncGoodsApi, reloadGoodsStateFromLocalStorage, getConfiguredSafetyStock,
      getTransferMode, getWarehouseItemStock, getPendingTransferOutQty, getSignedTransferOutQty,
      formatShippedOutSummary, updateTransferCurrentStockDisplay, syncTransferWarehouseDropdowns,
      getDiffWarehouseTier, syncDiffAreaOptions, triggerDiffBluePulse, syncDiffWarehouseTierUI,
      sortRegionalStocksFixedOrder, sortRowsByState, buildSortableTh, cycleSortState,
      numericSortKeys, bindRecordQueryFilter
    } = gm.helpers;

  // ==================== 分頁五：盤差作業（列表與排序） ====================
  const diffPager = window.CTA.createPagination({
    containerId: 'diff-pagination',
    perPageId: 'diff-per-page-select',
    prevId: 'diff-page-prev',
    nextId: 'diff-page-next',
    numbersId: 'diff-page-numbers',
    totalPagesId: 'diff-total-pages',
    totalItemsId: 'diff-total-items',
    onChange: () => renderDiffTable()
  });

  const syncDiffTableHeaders = () => {
    const thead = $('diff-thead');
    if (!thead) return;
    const canEditDiff = gm.currentRole === 'hq';
    thead.innerHTML = `<tr>
      <th class="center" style="width: 68px;">序號</th>
      ${buildSortableTh('盤差日期', 'date', gm.diffSortState)}
      ${buildSortableTh('倉庫', 'warehouse', gm.diffSortState)}
      ${buildSortableTh('物品', 'goodsItem', gm.diffSortState)}
      ${buildSortableTh('盤差數量', 'diffQty', gm.diffSortState, 'num-col')}
      ${buildSortableTh('盤差原因', 'diffReason', gm.diffSortState)}
      ${buildSortableTh('作業人員', 'operator', gm.diffSortState)}
      ${canEditDiff ? '<th class="center" style="width: 80px;">編輯</th>' : ''}
    </tr>`;
  };

  const renderDiffTable = () => {
    const tbody = $('diff-tbody');
    const canEditDiff = gm.currentRole === 'hq';
    const colCount = canEditDiff ? 8 : 7;
    syncDiffTableHeaders();

    if (!gm.hasActiveDiffFilter) {
      $('diff-count-display').textContent = '0';
      tbody.innerHTML = `<tr><td colspan="${colCount}" class="empty">請選擇條件搜尋</td></tr>`;
      diffPager.render(0, 1, 1);
      return;
    }

    const list = sortRowsByState(gm.filteredDiffRows, gm.diffSortState, true);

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
      <tr class="${row.id === gm.editingDiffRecordId ? 'is-editing-row' : ''}">
        <td class="center">${startIndex + idx + 1}</td>
        <td>${row.date || ''}</td>
        <td>${row.warehouse || ''}</td>
        <td>${row.goodsItem || ''}</td>
        <td class="num-col">${money(row.diffQty)}</td>
        <td>${row.diffReason || ''}</td>
        <td>${row.operator || '蘇2'}</td>
        ${canEditDiff ? `<td class="center"><button type="button" class="btn primary small btn-diff-edit" data-id="${row.id}">編輯</button></td>` : ''}
      </tr>
    `).join('');

    if (canEditDiff) {
      tbody.querySelectorAll('.btn-diff-edit').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const id = Number(e.currentTarget.dataset.id);
          const rec = gm.diffRecords.find(r => r.id === id);
          if (rec) enterDiffEditMode(rec);
        });
      });
    }
  };

  $('diff-thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable[data-sort]');
    if (!th) return;
    gm.diffSortState = cycleSortState(gm.diffSortState, th.dataset.sort, ['diffQty']);
    diffPager.setPage(1);
    renderDiffTable();
  });



  // ==================== 分頁五：盤差維護右側表單互動 ====================
  const clearDiffWarehouseErrors = () => {
    ['diff-wh-hq', 'diff-wh-region', 'diff-wh-area'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });
  };

  document.querySelectorAll('input[name="diff-wh-tier"]').forEach(radio => {
    radio.addEventListener('change', () => {
      syncDiffWarehouseTierUI(false);
    });
  });

  $('diff-wh-hq').addEventListener('change', () => {
    clearDiffWarehouseErrors();
  });

  ['diff-wh-hq', 'diff-wh-region', 'diff-wh-area'].forEach(fid => {
    const el = $(fid);
    if (el) {
      el.addEventListener('animationend', () => el.classList.remove('blue-pulse'));
    }
  });

  $('diff-wh-region').addEventListener('change', (e) => {
    clearDiffWarehouseErrors();
    if (getDiffWarehouseTier() === 'area') {
      syncDiffAreaOptions(e.currentTarget.value, false);
      triggerDiffBluePulse($('diff-wh-area'));
    }
  });

  $('diff-wh-area').addEventListener('change', () => {
    clearDiffWarehouseErrors();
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
    await gm.dataReady;
    const tier = getDiffWarehouseTier();
    const hqSel = $('diff-wh-hq');
    const regSel = $('diff-wh-region');
    const areaSel = $('diff-wh-area');
    const itemSel = $('diff-item');
    const qtyInput = $('diff-qty');
    const reasonSel = $('diff-reason');

    const itemVal = itemSel.value.trim();
    const rawQtyStr = qtyInput.value.trim();
    const qtyNum = rawQtyStr === '' ? NaN : Number(rawQtyStr);
    const reasonVal = reasonSel.value.trim();

    clearDiffWarehouseErrors();
    [itemSel, qtyInput, reasonSel].forEach(el => el.classList.remove('highlight-error'));

    let firstInvalid = null;
    const missingFields = [];
    let targetWh = '';

    if (tier === 'hq') {
      targetWh = hqSel.value.trim();
      if (!targetWh) {
        hqSel.classList.add('highlight-error');
        firstInvalid = firstInvalid || hqSel;
        missingFields.push('盤差倉庫');
      }
    } else if (tier === 'region') {
      targetWh = regSel.value.trim();
      if (!targetWh) {
        regSel.classList.add('highlight-error');
        firstInvalid = firstInvalid || regSel;
        missingFields.push('盤差倉庫');
      }
    } else {
      const regVal = regSel.value.trim();
      const areaVal = areaSel.value.trim();
      if (!regVal) {
        regSel.classList.add('highlight-error');
        firstInvalid = firstInvalid || regSel;
        missingFields.push('盤差倉庫');
      } else if (!areaVal) {
        areaSel.classList.add('highlight-error');
        firstInvalid = firstInvalid || areaSel;
        missingFields.push('盤差倉庫');
      } else {
        targetWh = areaVal;
      }
    }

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
        } else if (missingFields[0] === '盤差倉庫' && tier === 'area' && !regSel.value.trim()) {
          msg = '請先選擇「中繼倉庫」，再選擇「作業區倉庫」！';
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
    const operatorName = '蘇2';

    const createdMovId = gm.nextMovementId++;
    gm.diffRecords.unshift({
      id: gm.nextDiffRecordId++,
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
    if (gm.warehouses.includes(targetWh)) {
      if (!gm.inventoryDatasets[targetWh]) gm.inventoryDatasets[targetWh] = {};
      if (!gm.inventoryDatasets[targetWh][itemVal]) {
        gm.inventoryDatasets[targetWh][itemVal] = {
          safetyStock: 0,
          openingStock: 0,
          movements: [],
          regionalStocks: []
        };
      }
      gm.inventoryDatasets[targetWh][itemVal].movements.push({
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
    } else if (gm.regionalWarehouses.includes(targetWh)) {
      if (!gm.regionalInventoryDatasets[targetWh]) gm.regionalInventoryDatasets[targetWh] = {};
      if (!gm.regionalInventoryDatasets[targetWh][itemVal]) {
        gm.regionalInventoryDatasets[targetWh][itemVal] = {
          safetyStock: 2,
          openingStock: 0,
          movements: [],
          areaStocks: []
        };
      }
      gm.regionalInventoryDatasets[targetWh][itemVal].movements.push({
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
      Object.values(gm.inventoryDatasets).forEach(whBook => {
        const itemRec = whBook && whBook[itemVal];
        if (!itemRec || !Array.isArray(itemRec.regionalStocks)) return;
        const regRow = itemRec.regionalStocks.find(r => r.warehouse === targetWh);
        if (regRow) {
          regRow.diffQty = Number(regRow.diffQty || 0) + intQty;
          regRow.stockQty = Math.max(0, Number(regRow.stockQty || 0) + intQty);
        }
      });
    } else if (gm.areaWarehouses.includes(targetWh)) {
      if (!gm.areaInventoryDatasets[targetWh]) gm.areaInventoryDatasets[targetWh] = {};
      if (!gm.areaInventoryDatasets[targetWh][itemVal]) {
        gm.areaInventoryDatasets[targetWh][itemVal] = {
          safetyStock: 2,
          openingStock: 0,
          movements: []
        };
      }
      gm.areaInventoryDatasets[targetWh][itemVal].movements.push({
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
      const parentReg = gm.areaWarehouseRegions[targetWh];
      if (parentReg) {
        if (!gm.regionalInventoryDatasets[parentReg]) gm.regionalInventoryDatasets[parentReg] = {};
        if (!gm.regionalInventoryDatasets[parentReg][itemVal]) {
          gm.regionalInventoryDatasets[parentReg][itemVal] = {
            safetyStock: 2,
            openingStock: 0,
            movements: [],
            areaStocks: []
          };
        }
        const regBook = gm.regionalInventoryDatasets[parentReg][itemVal];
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

    if (gm.hasActiveDiffFilter) {
      $('btn-diff-search').click();
    } else {
      renderDiffTable();
    }
    updateTransferCurrentStockDisplay();
    syncGoodsApi(GOODS_API_CONFIG.endpoints.diff, 'POST', { action: 'create', record: gm.diffRecords[0] });
    toast(`已新增「${targetWh} - ${itemVal}」盤差紀錄（${intQty > 0 ? '+' + money(intQty) : money(intQty)}），庫存數量已更新。`);
  });

  const enterDiffEditMode = (record) => {
    if (!record) return;
    gm.editingDiffRecordId = record.id;
    let targetTier = 'hq';
    if (gm.areaWarehouses.includes(record.warehouse)) {
      targetTier = 'area';
    } else if (gm.regionalWarehouses.includes(record.warehouse)) {
      targetTier = 'region';
    }
    
    const tierRadio = document.querySelector(`input[name="diff-wh-tier"][value="${targetTier}"]`);
    if (tierRadio) tierRadio.checked = true;
    syncDiffWarehouseTierUI(false);
    
    if (targetTier === 'hq') {
      $('diff-wh-hq').value = record.warehouse;
    } else if (targetTier === 'region') {
      $('diff-wh-region').value = record.warehouse;
      syncDiffAreaOptions(record.warehouse, false);
    } else if (targetTier === 'area') {
      const parentReg = gm.areaWarehouseRegions[record.warehouse];
      $('diff-wh-region').value = parentReg || '';
      syncDiffAreaOptions(parentReg, false);
      $('diff-wh-area').value = record.warehouse;
    }
    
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
    gm.editingDiffRecordId = null;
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
      const datasets = [gm.inventoryDatasets, gm.regionalInventoryDatasets, gm.areaInventoryDatasets];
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
      if (gm.regionalWarehouses.includes(oldWh)) {
        Object.values(gm.inventoryDatasets).forEach(whBook => {
          const iRec = whBook && whBook[oldItem];
          if (iRec && Array.isArray(iRec.regionalStocks)) {
            const regRow = iRec.regionalStocks.find(r => r.warehouse === oldWh);
            if (regRow) {
              regRow.diffQty = Number(regRow.diffQty || 0) - oldQty;
              regRow.stockQty = Math.max(0, Number(regRow.stockQty || 0) - oldQty);
            }
          }
        });
      } else if (gm.areaWarehouses.includes(oldWh)) {
        const pReg = gm.areaWarehouseRegions[oldWh];
        const rBook = pReg && gm.regionalInventoryDatasets[pReg] && gm.regionalInventoryDatasets[pReg][oldItem];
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
      const newMovId = gm.nextMovementId++;
      if (gm.warehouses.includes(newTargetWh)) {
        if (!gm.inventoryDatasets[newTargetWh]) gm.inventoryDatasets[newTargetWh] = {};
        if (!gm.inventoryDatasets[newTargetWh][newItemVal]) {
          gm.inventoryDatasets[newTargetWh][newItemVal] = { safetyStock: 0, openingStock: 0, movements: [], regionalStocks: [] };
        }
        gm.inventoryDatasets[newTargetWh][newItemVal].movements.push({
          id: newMovId, date: movDate, warehouse: newTargetWh,
          inQty: 0, outQty: 0, diffQty: newIntQty, diffReason: newReasonVal,
          createdAtStr: nowRec.isoMs, createdAtMs: nowRec.ms, updatedAtStr: nowRec.isoMs, updatedAtMs: nowRec.ms
        });
      } else if (gm.regionalWarehouses.includes(newTargetWh)) {
        if (!gm.regionalInventoryDatasets[newTargetWh]) gm.regionalInventoryDatasets[newTargetWh] = {};
        if (!gm.regionalInventoryDatasets[newTargetWh][newItemVal]) {
          gm.regionalInventoryDatasets[newTargetWh][newItemVal] = { safetyStock: 2, openingStock: 0, movements: [], areaStocks: [] };
        }
        gm.regionalInventoryDatasets[newTargetWh][newItemVal].movements.push({
          id: newMovId, date: movDate, warehouse: newTargetWh,
          inQty: 0, outQty: 0, transferQty: 0, diffQty: newIntQty, diffReason: newReasonVal,
          createdAtStr: nowRec.isoMs, createdAtMs: nowRec.ms, updatedAtStr: nowRec.isoMs, updatedAtMs: nowRec.ms
        });
        Object.values(gm.inventoryDatasets).forEach(whBook => {
          const itemRec = whBook && whBook[newItemVal];
          if (itemRec && Array.isArray(itemRec.regionalStocks)) {
            const regRow = itemRec.regionalStocks.find(r => r.warehouse === newTargetWh);
            if (regRow) {
              regRow.diffQty = Number(regRow.diffQty || 0) + newIntQty;
              regRow.stockQty = Math.max(0, Number(regRow.stockQty || 0) + newIntQty);
            }
          }
        });
      } else if (gm.areaWarehouses.includes(newTargetWh)) {
        if (!gm.areaInventoryDatasets[newTargetWh]) gm.areaInventoryDatasets[newTargetWh] = {};
        if (!gm.areaInventoryDatasets[newTargetWh][newItemVal]) {
          gm.areaInventoryDatasets[newTargetWh][newItemVal] = { safetyStock: 2, openingStock: 0, movements: [] };
        }
        gm.areaInventoryDatasets[newTargetWh][newItemVal].movements.push({
          id: newMovId, date: movDate, warehouse: newTargetWh,
          inQty: 0, outQty: 0, transferQty: 0, diffQty: newIntQty, diffReason: newReasonVal,
          createdAtStr: nowRec.isoMs, createdAtMs: nowRec.ms, updatedAtStr: nowRec.isoMs, updatedAtMs: nowRec.ms
        });
        const parentReg = gm.areaWarehouseRegions[newTargetWh];
        if (parentReg) {
          if (!gm.regionalInventoryDatasets[parentReg]) gm.regionalInventoryDatasets[parentReg] = {};
          if (!gm.regionalInventoryDatasets[parentReg][newItemVal]) {
            gm.regionalInventoryDatasets[parentReg][newItemVal] = {
              safetyStock: 2,
              openingStock: 0,
              movements: [],
              areaStocks: []
            };
          }
          const regBook = gm.regionalInventoryDatasets[parentReg][newItemVal];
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
    await gm.dataReady;
    if (gm.editingDiffRecordId == null) return;
    const rec = gm.diffRecords.find(r => r.id === gm.editingDiffRecordId);
    if (!rec) { exitDiffEditMode(); return; }

    const tier = getDiffWarehouseTier();
    const hqSel = $('diff-wh-hq');
    const regSel = $('diff-wh-region');
    const areaSel = $('diff-wh-area');
    const itemSel = $('diff-item');
    const qtyInput = $('diff-qty');
    const reasonSel = $('diff-reason');

    const itemVal = itemSel.value.trim();
    const rawQtyStr = qtyInput.value.trim();
    const qtyNum = rawQtyStr === '' ? NaN : Number(rawQtyStr);
    const reasonVal = reasonSel.value.trim();

    clearDiffWarehouseErrors();
    [itemSel, qtyInput, reasonSel].forEach(el => el.classList.remove('highlight-error'));

    let firstInvalid = null;
    const missingFields = [];
    let targetWh = '';

    if (tier === 'hq') {
      targetWh = hqSel.value.trim();
      if (!targetWh) { hqSel.classList.add('highlight-error'); firstInvalid = firstInvalid || hqSel; missingFields.push('盤差倉庫'); }
    } else if (tier === 'region') {
      targetWh = regSel.value.trim();
      if (!targetWh) { regSel.classList.add('highlight-error'); firstInvalid = firstInvalid || regSel; missingFields.push('盤差倉庫'); }
    } else {
      const regVal = regSel.value.trim();
      const areaVal = areaSel.value.trim();
      if (!regVal) { regSel.classList.add('highlight-error'); firstInvalid = firstInvalid || regSel; missingFields.push('盤差倉庫'); }
      else if (!areaVal) { areaSel.classList.add('highlight-error'); firstInvalid = firstInvalid || areaSel; missingFields.push('盤差倉庫'); }
      else { targetWh = areaVal; }
    }

    if (!itemVal) { itemSel.classList.add('highlight-error'); firstInvalid = firstInvalid || itemSel; missingFields.push('物品'); }
    if (!Number.isFinite(qtyNum) || Math.trunc(qtyNum) === 0) { qtyInput.classList.add('highlight-error'); firstInvalid = firstInvalid || qtyInput; missingFields.push('盤差數量'); }
    if (!reasonVal) { reasonSel.classList.add('highlight-error'); firstInvalid = firstInvalid || reasonSel; missingFields.push('盤差原因'); }

    if (firstInvalid) {
      let msg = '請完整填寫必填欄位（盤差倉庫、物品、盤差數量、盤差原因）！';
      if (missingFields.length === 1) {
        if (missingFields[0] === '盤差數量') msg = '請輸入不可為 0 的「盤差數量」（可為正數或負數）！';
        else if (missingFields[0] === '盤差倉庫' && tier === 'area' && !regSel.value.trim()) msg = '請先選擇「中繼倉庫」，再選擇「作業區倉庫」！';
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

    if (gm.hasActiveDiffFilter) {
      $('btn-diff-search').click();
    }
    exitDiffEditMode();
    updateTransferCurrentStockDisplay();
    syncGoodsApi(`${GOODS_API_CONFIG.endpoints.diff}/${encodeURIComponent(rec.id)}`, 'PUT', { action: 'update', record: { ...rec } });
    toast('已成功儲存盤差紀錄，庫存數量已更新。');
  });

  $('btn-diff-leave').addEventListener('click', () => {
    openConfirmModal('你的資料尚未儲存，確定要離開嗎？', '確定', () => {
      exitDiffEditMode();
    });
  });

  $('btn-diff-delete').addEventListener('click', () => {
    if (gm.editingDiffRecordId == null) return;
    openConfirmModal('確定刪除盤差紀錄嗎？', '確認', () => {
      const idx = gm.diffRecords.findIndex(r => r.id === gm.editingDiffRecordId);
      if (idx !== -1) {
        const [removed] = gm.diffRecords.splice(idx, 1);
        gm.filteredDiffRows = gm.filteredDiffRows.filter(r => r.id !== removed.id);
        syncStockForDiffChange(removed, null, null, null, null);
      }
          exitDiffEditMode();
      updateTransferCurrentStockDisplay();
      const delDiffId = gm.editingDiffRecordId;
      syncGoodsApi(`${GOODS_API_CONFIG.endpoints.diff}/${encodeURIComponent(delDiffId)}`, 'DELETE', { action: 'delete', id: delDiffId });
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
      gm.hasActiveDiffFilter = true;
      gm.filteredDiffRows = gm.diffRecords.filter(r => {
        if (rawWarehouse) {
          if (!matchedWarehouse || r.warehouse !== matchedWarehouse) return false;
        } else if (gm.currentRole !== 'hq' && !gm.myPermittedWarehouses.includes(r.warehouse)) {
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
      gm.hasActiveDiffFilter = false;
      gm.filteredDiffRows = [];
      diffPager.setPage(1);
      renderDiffTable();
    }
  });

  return {
    diffFilter,
    renderDiffTable,
    exitDiffEditMode
  };

  };
})();
