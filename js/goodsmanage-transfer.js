// 物資庫存管理子模組：goodsmanage-transfer.js
(() => {
  'use strict';
  window.CTA = window.CTA || {};
  window.CTA.GMModules = window.CTA.GMModules || {};

  window.CTA.GMModules.initTransfer = (gm) => {
    const { $, cleanTrim, money, getTodayDates, getNowMsRecord, getRecordTimeMs, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;
    const {
      GOODS_API_CONFIG, syncGoodsApi, reloadGoodsStateFromLocalStorage, getConfiguredSafetyStock,
      getTransferMode, getWarehouseItemStock, getPendingTransferOutQty, getSignedTransferOutQty,
      formatShippedOutSummary, updateTransferCurrentStockDisplay, syncTransferWarehouseDropdowns,
      getDiffWarehouseTier, syncDiffAreaOptions, triggerDiffBluePulse, syncDiffWarehouseTierUI,
      sortRegionalStocksFixedOrder, sortRowsByState, buildSortableTh, cycleSortState,
      numericSortKeys, bindRecordQueryFilter
    } = gm.helpers;

  // ==================== 分頁四：出庫 / 調貨（列表與排序） ====================
  const transferPager = window.CTA.createPagination({
    containerId: 'transfer-pagination',
    perPageId: 'transfer-per-page-select',
    prevId: 'transfer-page-prev',
    nextId: 'transfer-page-next',
    numbersId: 'transfer-page-numbers',
    totalPagesId: 'transfer-total-pages',
    totalItemsId: 'transfer-total-items',
    onChange: () => renderTransferOutTable()
  });

  const syncTransferTableHeaders = () => {
    const thead = $('transfer-out-thead');
    if (!thead) return;
    thead.innerHTML = `<tr>
      <th class="center" style="width: 68px;">序號</th>
      ${buildSortableTh('出庫日期', 'date', gm.transferSortState)}
      ${buildSortableTh('出庫倉庫', 'outWarehouse', gm.transferSortState)}
      ${buildSortableTh('入庫倉庫', 'inWarehouse', gm.transferSortState)}
      ${buildSortableTh('物品', 'goodsItem', gm.transferSortState)}
      ${buildSortableTh('出庫數量', 'outQty', gm.transferSortState, 'num-col')}
      ${buildSortableTh('出庫人員', 'operator', gm.transferSortState)}
      <th class="center" style="width: 80px;">編輯</th>
      ${buildSortableTh('狀態', 'status', gm.transferSortState, 'center')}
    </tr>`;
  };

  const enterTransferEditMode = (record) => {
    if (!record || record.signed || record.status === '已簽收') return;
    gm.editingTransferRecordId = record.id;
    const targetMode = record.mode === '調貨' ? '調貨' : '出庫';
    const modeRadio = document.querySelector(`input[name="transfer-mode"][value="${targetMode}"]`);
    if (modeRadio) modeRadio.checked = true;

    syncTransferWarehouseDropdowns(false);
    $('transfer-out-warehouse').value = record.outWarehouse || '';
    syncTransferWarehouseDropdowns(true);
    $('transfer-item').value = record.goodsItem || '';
    updateTransferCurrentStockDisplay();
    $('transfer-in-warehouse').value = record.inWarehouse || '';
    $('transfer-qty').value = record.outQty != null ? record.outQty : '';

    ['transfer-out-warehouse', 'transfer-item', 'transfer-in-warehouse', 'transfer-qty'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });

    $('btn-transfer-add').classList.add('hidden');
    $('btn-transfer-reset').classList.add('hidden');
    $('transfer-edit-actions').classList.remove('hidden');
    renderTransferOutTable();
  };

  const exitTransferEditMode = () => {
    gm.editingTransferRecordId = null;
    const defaultRadio = document.querySelector('input[name="transfer-mode"][value="出庫"]');
    if (defaultRadio) defaultRadio.checked = true;
    ['transfer-out-warehouse', 'transfer-item', 'transfer-in-warehouse', 'transfer-qty'].forEach(fid => {
      const el = $(fid);
      el.value = '';
      el.classList.remove('highlight-error');
    });
    syncTransferWarehouseDropdowns(false);
    $('transfer-edit-actions').classList.add('hidden');
    $('btn-transfer-add').classList.remove('hidden');
    $('btn-transfer-reset').classList.remove('hidden');
    renderTransferOutTable();
  };

  const getTransferStatusBadge = (row) => {
    if (row.returned || row.status === '退回') {
      return '<span class="status-badge revise">退回</span>';
    }
    if (row.signed || row.status === '已簽收') {
      return '<span class="status-badge approved">已簽收</span>';
    }
    return '<span class="status-badge pending">待簽收</span>';
  };

  const getRoleFilteredTransferRecords = () => {
    const all = Array.isArray(gm.transferOutRecords) ? gm.transferOutRecords : [];
    if (gm.currentRole === 'hq') {
      return all.filter(r => gm.warehouses.includes(r.outWarehouse) || (r.mode === '調貨' && gm.regionalWarehouses.includes(r.outWarehouse)));
    }
    return all.filter(r => gm.regionalWarehouses.includes(r.outWarehouse));
  };

  const transferFilter = bindRecordQueryFilter({
    inputId: 'transfer-query-warehouse', wrapId: 'transfer-wh-combo-wrap', menuId: 'transfer-wh-combo-menu',
    clearBtnId: 'btn-clear-transfer-wh', toggleBtnId: 'btn-toggle-transfer-wh',
    itemId: 'transfer-query-item', startId: 'transfer-query-start-date', endId: 'transfer-query-end-date',
    searchBtnId: 'btn-transfer-search', resetBtnId: 'btn-transfer-query-reset', loadingId: 'transfer-loading',
    requireWarehouse: false,
    onSearch: ({ rawWarehouse, matchedWarehouse, itemVal, startVal, endVal }) => {
      gm.hasActiveTransferFilter = true;
      const baseList = getRoleFilteredTransferRecords();
      gm.filteredTransferRows = baseList.filter(r => {
        if (rawWarehouse && (!matchedWarehouse || (r.outWarehouse !== matchedWarehouse && r.inWarehouse !== matchedWarehouse))) return false;
        if (itemVal !== '全部' && r.goodsItem !== itemVal) return false;
        const d = String(r.date || '').trim();
        if (startVal && d < startVal) return false;
        if (endVal && d > endVal) return false;
        return true;
      });
      transferPager.setPage(1);
      renderTransferOutTable();
    },
    onReset: () => {
      gm.hasActiveTransferFilter = false;
      gm.filteredTransferRows = [];
      transferPager.setPage(1);
      renderTransferOutTable();
    }
  });

  const renderTransferOutTable = () => {
    const tbody = $('transfer-out-tbody');
    syncTransferTableHeaders();

    if (!gm.hasActiveTransferFilter) {
      $('transfer-count-display').textContent = '0';
      tbody.innerHTML = `<tr><td colspan="9" class="empty">請選擇條件搜尋</td></tr>`;
      transferPager.render(0, 1, 1);
      return;
    }

    const list = sortRowsByState(gm.filteredTransferRows, gm.transferSortState, true);
    $('transfer-count-display').textContent = String(list.length);

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="empty">查無符合條件的資料</td></tr>`;
      transferPager.render(0, 1, 1);
      return;
    }

    const itemsPerPage = transferPager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(list.length / itemsPerPage));
    const currentPage = Math.min(Math.max(1, transferPager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const pageData = list.slice(startIndex, startIndex + itemsPerPage);
    transferPager.render(list.length, totalPages, currentPage);

    tbody.innerHTML = pageData.map((row, idx) => {
      const isFinalized = Boolean(row.signed || row.status === '已簽收');
      const isReturned = Boolean(row.returned || row.status === '退回');
      const editBtnColorClass = isReturned ? 'btn-warning-solid' : 'primary';
      const editCellHtml = isFinalized
        ? ''
        : `<button type="button" class="btn ${editBtnColorClass} small btn-transfer-edit" data-id="${row.id}">編輯</button>`;
      return `
        <tr class="${row.id === gm.editingTransferRecordId ? 'is-editing-row' : ''}">
          <td class="center">${startIndex + idx + 1}</td>
          <td>${row.date || ''}</td>
          <td>${row.outWarehouse || ''}</td>
          <td>${row.inWarehouse || ''}</td>
          <td>${row.goodsItem || ''}</td>
          <td class="num-col">${money(row.outQty)}</td>
          <td>${row.operator || '蘇2'}</td>
          <td class="center">${editCellHtml}</td>
          <td class="center">${getTransferStatusBadge(row)}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-transfer-edit').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const rec = gm.transferOutRecords.find(r => r.id === id);
        if (rec) enterTransferEditMode(rec);
      });
    });
  };

  $('transfer-out-thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable[data-sort]');
    if (!th) return;
    gm.transferSortState = cycleSortState(gm.transferSortState, th.dataset.sort, ['outQty']);
    transferPager.setPage(1);
    renderTransferOutTable();
  });


  // ==================== 分頁四：出庫 / 調貨右側表單互動 ====================
  document.querySelectorAll('input[name="transfer-mode"]').forEach(radio => {
    radio.addEventListener('change', () => {
      ['transfer-out-warehouse', 'transfer-item', 'transfer-in-warehouse', 'transfer-qty'].forEach(fid => {
        $(fid).classList.remove('highlight-error');
      });
      syncTransferWarehouseDropdowns(true);
    });
  });

  $('transfer-out-warehouse').addEventListener('change', (e) => {
    e.currentTarget.classList.remove('highlight-error');
    if (getTransferMode() === '調貨' || gm.currentRole === 'region') {
      syncTransferWarehouseDropdowns(true);
    } else {
      updateTransferCurrentStockDisplay();
    }
  });

  $('transfer-item').addEventListener('change', (e) => {
    e.currentTarget.classList.remove('highlight-error');
    updateTransferCurrentStockDisplay();
  });

  $('transfer-in-warehouse').addEventListener('change', (e) => {
    e.currentTarget.classList.remove('highlight-error');
  });

  $('transfer-qty').addEventListener('input', (e) => {
    const el = e.currentTarget;
    el.classList.remove('highlight-error');
    if (el.value !== '' && Number(el.value) < 1) {
      el.value = '';
    }
  });

  $('transfer-qty').addEventListener('keydown', (e) => {
    if (['-', '+', '.', 'e', 'E'].includes(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (gm.editingTransferRecordId != null) {
        $('btn-transfer-save').click();
      } else {
        $('btn-transfer-add').click();
      }
    }
  });

  const validateTransferForm = (excludeTransferId = null) => {
    const mode = getTransferMode();
    const outSel = $('transfer-out-warehouse');
    const itemSel = $('transfer-item');
    const inSel = $('transfer-in-warehouse');
    const qtyInput = $('transfer-qty');

    const outWh = outSel.value.trim();
    const itemVal = itemSel.value.trim();
    const inWh = inSel.value.trim();
    const qtyNum = Number(qtyInput.value);

    [outSel, itemSel, inSel, qtyInput].forEach(el => el.classList.remove('highlight-error'));

    let firstInvalid = null;
    if (!outWh) {
      outSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || outSel;
    }
    if (!itemVal) {
      itemSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || itemSel;
    }
    if (!inWh) {
      inSel.classList.add('highlight-error');
      firstInvalid = firstInvalid || inSel;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      qtyInput.classList.add('highlight-error');
      firstInvalid = firstInvalid || qtyInput;
    }

    if (firstInvalid) {
      openAlertModal('欄位填寫不完整！', () => firstInvalid.focus());
      return null;
    }

    if (outWh === inWh) {
      inSel.classList.add('highlight-error');
      openAlertModal('「入庫倉庫」不可與「出庫倉庫」相同！', () => inSel.focus());
      return null;
    }

    const intQty = Math.floor(qtyNum);
    const currentStock = getWarehouseItemStock(outWh, itemVal);
    const pendingReserved = getPendingTransferOutQty(outWh, itemVal, excludeTransferId);
    const availableStock = Math.max(0, currentStock - pendingReserved);

    if (intQty > availableStock) {
      qtyInput.classList.add('highlight-error');
      const hintDetail = pendingReserved > 0
        ? `目前存量為 ${money(availableStock)}（另有待簽收 ${money(pendingReserved)} 件）`
        : `目前存量為 ${money(availableStock)}`;
      openAlertModal(
        `「${outWh} - ${itemVal}」${hintDetail}，出庫數量不可大於目前存量！`,
        () => qtyInput.focus()
      );
      return null;
    }

    return { mode, outWh, itemVal, inWh, intQty };
  };

  $('btn-transfer-add').addEventListener('click', async () => {
    await gm.dataReady;
    const valid = validateTransferForm(null);
    if (!valid) return;

    const { mode, outWh, itemVal, inWh, intQty } = valid;
    const nowRec = getNowMsRecord();
    const todayHyphen = nowRec.hyphen;
    const operatorName = '蘇2';
    const createdTransferId = gm.nextTransferRecordId++;
    const createdSignInId = gm.nextSignInRecordId++;

    // 新增出庫 / 調貨時僅建立「待簽收」紀錄，尚未簽收前不異動任何倉庫庫存數量
    gm.transferOutRecords.unshift({
      id: createdTransferId,
      signInId: createdSignInId,
      date: todayHyphen,
      mode,
      outWarehouse: outWh,
      inWarehouse: inWh,
      goodsItem: itemVal,
      outQty: intQty,
      operator: operatorName,
      signed: false,
      returned: false,
      status: '待簽收',
      createdAtStr: nowRec.isoMs,
      createdAtMs: nowRec.ms,
      updatedAtStr: nowRec.isoMs,
      updatedAtMs: nowRec.ms
    });

    // 同步新增一筆待簽收紀錄至「簽收入庫」
    gm.signInRecords.unshift({
      id: createdSignInId,
      transferId: createdTransferId,
      date: todayHyphen,
      outWarehouse: outWh,
      goodsItem: itemVal,
      outQty: intQty,
      operator: operatorName,
      inWarehouse: inWh,
      signed: false,
      returned: false,
      status: '待簽收',
      createdAtStr: nowRec.isoMs,
      createdAtMs: nowRec.ms,
      updatedAtStr: nowRec.isoMs,
      updatedAtMs: nowRec.ms
    });

    $('transfer-out-warehouse').value = '';
    $('transfer-item').value = '';
    $('transfer-in-warehouse').value = '';
    $('transfer-qty').value = '';
    syncTransferWarehouseDropdowns(false);
    if (gm.hasActiveTransferFilter) {
      $('btn-transfer-search').click();
    } else {
      renderTransferOutTable();
    }
    if (gm.hasActiveSignInFilter) {
      $('btn-signin-search').click();
    } else {
      gm.renderSignInTable();
    }
    syncGoodsApi(GOODS_API_CONFIG.endpoints.transferOut, 'POST', { action: 'create', transferRecord: gm.transferOutRecords[0], signInRecord: gm.signInRecords[0] });
    toast(`已新增「${outWh} → ${inWh}」${mode} ${itemVal} ${money(intQty)} 件（待簽收）。`);
  });

  $('btn-transfer-reset').addEventListener('click', () => {
    const defaultRadio = document.querySelector('input[name="transfer-mode"][value="出庫"]');
    if (defaultRadio) defaultRadio.checked = true;
    ['transfer-out-warehouse', 'transfer-item', 'transfer-in-warehouse', 'transfer-qty'].forEach(fid => {
      const el = $(fid);
      el.value = '';
      el.classList.remove('highlight-error');
    });
    syncTransferWarehouseDropdowns(false);
  });

  $('btn-transfer-save').addEventListener('click', async () => {
    await gm.dataReady;
    if (gm.editingTransferRecordId == null) return;
    const valid = validateTransferForm(gm.editingTransferRecordId);
    if (!valid) return;
    
    openConfirmModal('確定送出出庫 / 調貨紀錄嗎？', '確認', () => {


    const rec = gm.transferOutRecords.find(r => r.id === gm.editingTransferRecordId);
    if (!rec || rec.signed || rec.status === '已簽收') {
      exitTransferEditMode();
      return;
    }

    const { mode, outWh, itemVal, inWh, intQty } = valid;
    const nowRec = getNowMsRecord();

    // 同步更新「簽收入庫」對應的待簽收紀錄，若原為退回則重設為待簽收
    let linkedSignIn = (rec.signInId != null ? gm.signInRecords.find(s => s.id === rec.signInId) : null)
      || gm.signInRecords.find(s => s.transferId === rec.id);
    if (linkedSignIn && !linkedSignIn.signed) {
      linkedSignIn.outWarehouse = outWh;
      linkedSignIn.inWarehouse = inWh;
      linkedSignIn.goodsItem = itemVal;
      linkedSignIn.outQty = intQty;
      linkedSignIn.returned = false;
      linkedSignIn.status = '待簽收';
      linkedSignIn.updatedAtStr = nowRec.isoMs;
      linkedSignIn.updatedAtMs = nowRec.ms;
    } else if (!linkedSignIn && rec.returned) {
      // 若原簽收單已不存在但出庫單被重新編輯，則重新產生一筆待簽收紀錄
      const createdSignInId = gm.nextSignInRecordId++;
      linkedSignIn = {
        id: createdSignInId,
        transferId: rec.id,
        date: rec.date,
        outWarehouse: outWh,
        goodsItem: itemVal,
        outQty: intQty,
        operator: rec.operator,
        inWarehouse: inWh,
        signed: false,
        returned: false,
        status: '待簽收',
        createdAtStr: nowRec.isoMs,
        createdAtMs: nowRec.ms,
        updatedAtStr: nowRec.isoMs,
        updatedAtMs: nowRec.ms
      };
      gm.signInRecords.unshift(linkedSignIn);
      rec.signInId = createdSignInId;
    }

    rec.mode = mode;
    rec.outWarehouse = outWh;
    rec.inWarehouse = inWh;
    rec.goodsItem = itemVal;
    rec.outQty = intQty;
    rec.returned = false;
    rec.status = '待簽收';
    rec.updatedAtStr = nowRec.isoMs;
    rec.updatedAtMs = nowRec.ms;

    if (gm.hasActiveTransferFilter) {
      $('btn-transfer-search').click();
    }
    if (gm.hasActiveSignInFilter) {
      $('btn-signin-search').click();
    }
    exitTransferEditMode();
    syncGoodsApi(`${GOODS_API_CONFIG.endpoints.transferOut}/${encodeURIComponent(rec.id)}`, 'PUT', { action: 'update', record: { ...rec } });
    toast('已成功儲存出庫 / 調貨紀錄。');
    });
  });

  $('btn-transfer-leave').addEventListener('click', () => {
    openConfirmModal('你的資料尚未儲存，確定要離開嗎？', '確定', () => {
      exitTransferEditMode();
    });
  });

  $('btn-transfer-delete').addEventListener('click', () => {
    if (gm.editingTransferRecordId == null) return;
    openConfirmModal('確定刪除出庫 / 調貨紀錄嗎？', '確認', () => {
      const idx = gm.transferOutRecords.findIndex(r => r.id === gm.editingTransferRecordId);
      if (idx !== -1) {
        const [removed] = gm.transferOutRecords.splice(idx, 1);
        gm.filteredTransferRows = gm.filteredTransferRows.filter(r => r.id !== removed.id);
        const sIdx = removed.signInId != null
          ? gm.signInRecords.findIndex(s => s.id === removed.signInId)
          : gm.signInRecords.findIndex(s => s.transferId === removed.id);
        if (sIdx !== -1 && !gm.signInRecords[sIdx].signed) {
          gm.filteredSignInRows = gm.filteredSignInRows.filter(s => s.id !== gm.signInRecords[sIdx].id);
          gm.signInRecords.splice(sIdx, 1);
        }
      }
          exitTransferEditMode();
      gm.renderSignInTable();
      const delTransferId = gm.editingTransferRecordId;
      syncGoodsApi(`${GOODS_API_CONFIG.endpoints.transferOut}/${encodeURIComponent(delTransferId)}`, 'DELETE', { action: 'delete', id: delTransferId });
      toast('已成功刪除出庫 / 調貨紀錄。');
    });
  });


  return {
    transferPager,
    transferFilter,
    renderTransferOutTable,
    exitTransferEditMode
  };

  };
})();
