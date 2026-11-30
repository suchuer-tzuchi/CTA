// 物資庫存管理子模組：goodsmanage-signin.js
(() => {
  'use strict';
  window.CTA = window.CTA || {};
  window.CTA.GMModules = window.CTA.GMModules || {};

  window.CTA.GMModules.initSignIn = (gm) => {
    const { $, cleanTrim, money, getTodayDates, getNowMsRecord, getRecordTimeMs, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;
    const {
      GOODS_API_CONFIG, syncGoodsApi, reloadGoodsStateFromLocalStorage, getConfiguredSafetyStock,
      getTransferMode, getWarehouseItemStock, getPendingTransferOutQty, getSignedTransferOutQty,
      formatShippedOutSummary, updateTransferCurrentStockDisplay, syncTransferWarehouseDropdowns,
      getDiffWarehouseTier, syncDiffAreaOptions, triggerDiffBluePulse, syncDiffWarehouseTierUI,
      sortRegionalStocksFixedOrder, sortRowsByState, buildSortableTh, cycleSortState,
      numericSortKeys, bindRecordQueryFilter
    } = gm.helpers;

  // ==================== 分頁三：簽收入庫（列表、排序與簽收） ====================
  const signInPager = window.CTA.createPagination({
    containerId: 'signin-pagination',
    perPageId: 'signin-per-page-select',
    prevId: 'signin-page-prev',
    nextId: 'signin-page-next',
    numbersId: 'signin-page-numbers',
    totalPagesId: 'signin-total-pages',
    totalItemsId: 'signin-total-items',
    onChange: () => renderSignInTable()
  });

  const syncSignInTableHeaders = () => {
    const thead = $('sign-in-thead');
    if (!thead) return;
    thead.innerHTML = `<tr>
      <th class="center" style="width: 68px;">序號</th>
      ${buildSortableTh('出庫日期', 'date', gm.signInSortState)}
      ${buildSortableTh('出庫倉庫', 'outWarehouse', gm.signInSortState)}
      ${buildSortableTh('物品', 'goodsItem', gm.signInSortState)}
      ${buildSortableTh('出庫數量', 'outQty', gm.signInSortState, 'num-col')}
      ${buildSortableTh('入庫倉庫', 'inWarehouse', gm.signInSortState)}
      ${buildSortableTh('出庫人員', 'operator', gm.signInSortState)}
      <th class="center" style="width: 152px;">簽收</th>
    </tr>`;
  };

  const getRoleFilteredSignInRecords = () => {
    const all = Array.isArray(gm.signInRecords) ? gm.signInRecords : [];
    if (gm.currentRole === 'hq') {
      return all.filter(r => (gm.warehouses.includes(r.inWarehouse) || gm.warehouses.includes(r.outWarehouse)) && !r.returned && r.status !== '退回');
    }
    if (gm.currentRole === 'region') {
      return all.filter(r => (gm.regionalWarehouses.includes(r.inWarehouse) || gm.regionalWarehouses.includes(r.outWarehouse)) && !r.returned && r.status !== '退回');
    }
    return all.filter(r => gm.areaWarehouses.includes(r.inWarehouse) && !r.returned && r.status !== '退回');
  };

  const getSignInOutWarehouseOptions = () => {
    if (gm.currentRole === 'hq') return [...gm.warehouses, ...gm.regionalWarehouses];
    if (gm.currentRole === 'region') return [...gm.warehouses, ...gm.regionalWarehouses];
    return [...gm.regionalWarehouses];
  };

  const getSignInInWarehouseOptions = () => {
    if (gm.currentRole === 'hq') return [...gm.warehouses, ...gm.regionalWarehouses];
    if (gm.currentRole === 'region') return [...gm.regionalWarehouses, ...gm.areaWarehouses];
    return [...gm.areaWarehouses];
  };

  const signinFilter = (() => {
    const outWhInput = $('signin-query-out-warehouse');
    const inWhInput = $('signin-query-in-warehouse');

    const outCombo = window.CTA.createComboSelect({
      inputId: 'signin-query-out-warehouse',
      wrapId: 'signin-out-wh-combo-wrap',
      menuId: 'signin-out-wh-combo-menu',
      clearBtnId: 'btn-clear-signin-out-wh',
      toggleBtnId: 'btn-toggle-signin-out-wh',
      getOptions: () => getSignInOutWarehouseOptions(),
      beforeOpen: () => gm.dataReady,
      emptyText: '無相符倉庫',
      onEnter: () => execute()
    });

    const inCombo = window.CTA.createComboSelect({
      inputId: 'signin-query-in-warehouse',
      wrapId: 'signin-in-wh-combo-wrap',
      menuId: 'signin-in-wh-combo-menu',
      clearBtnId: 'btn-clear-signin-in-wh',
      toggleBtnId: 'btn-toggle-signin-in-wh',
      getOptions: () => getSignInInWarehouseOptions(),
      beforeOpen: () => gm.dataReady,
      emptyText: '無相符倉庫',
      onEnter: () => execute()
    });

    ['signin-query-item', 'signin-query-start-date', 'signin-query-end-date'].forEach(fid => {
      const el = $(fid);
      if (el) {
        el.addEventListener('change', (e) => e.target.classList.remove('highlight-error'));
        el.addEventListener('input', (e) => e.target.classList.remove('highlight-error'));
      }
    });

    const execute = async () => {
      const rawOutWh = cleanTrim(outWhInput.value);
      const rawInWh = cleanTrim(inWhInput.value);
      const itemVal = $('signin-query-item').value.trim();
      const startVal = $('signin-query-start-date').value.trim();
      const endVal = $('signin-query-end-date').value.trim();

      outWhInput.value = rawOutWh;
      inWhInput.value = rawInWh;
      ['signin-query-out-warehouse', 'signin-query-in-warehouse', 'signin-query-item', 'signin-query-start-date', 'signin-query-end-date'].forEach(fid => {
        $(fid).classList.remove('highlight-error');
      });

      let firstInvalid = null;
      if (!itemVal) {
        $('signin-query-item').classList.add('highlight-error');
        firstInvalid = firstInvalid || $('signin-query-item');
      }
      if (!startVal) {
        $('signin-query-start-date').classList.add('highlight-error');
        firstInvalid = firstInvalid || $('signin-query-start-date');
      }
      if (!endVal) {
        $('signin-query-end-date').classList.add('highlight-error');
        firstInvalid = firstInvalid || $('signin-query-end-date');
      }

      if (firstInvalid) {
        firstInvalid.focus();
        openAlertModal('請完整填寫必填查詢條件（物品、起始日、結束日）！');
        return;
      }

      if (startVal > endVal) {
        $('signin-query-start-date').classList.add('highlight-error');
        $('signin-query-end-date').classList.add('highlight-error');
        $('signin-query-start-date').focus();
        openAlertModal('起始日不可大於結束日！');
        return;
      }

      outCombo.close();
      inCombo.close();
      $('signin-loading').classList.remove('hidden');
      await gm.dataReady;

      setTimeout(() => {
        const outOptions = getSignInOutWarehouseOptions();
        const inOptions = getSignInInWarehouseOptions();
        const matchedOutWh = rawOutWh ? window.CTA.resolveOptionKey(rawOutWh, outOptions) : '';
        const matchedInWh = rawInWh ? window.CTA.resolveOptionKey(rawInWh, inOptions) : '';
        if (matchedOutWh) outCombo.setValue(matchedOutWh);
        if (matchedInWh) inCombo.setValue(matchedInWh);

        gm.hasActiveSignInFilter = true;
        const baseList = getRoleFilteredSignInRecords().filter(r => !r.returned && r.status !== '退回');
        gm.filteredSignInRows = baseList.filter(r => {
          if (r.returned || r.status === '退回') return false;
          if (rawOutWh && (!matchedOutWh || r.outWarehouse !== matchedOutWh)) return false;
          if (rawInWh && (!matchedInWh || r.inWarehouse !== matchedInWh)) return false;
          if (itemVal !== '全部' && r.goodsItem !== itemVal) return false;
          const d = String(r.date || '').trim();
          if (startVal && d < startVal) return false;
          if (endVal && d > endVal) return false;
          return true;
        });
        signInPager.setPage(1);
        renderSignInTable();
        $('signin-loading').classList.add('hidden');
      }, 220);
    };

    const applySigninDefaults = () => {
      const todayHyphen = getTodayDates().hyphen;
      if ($('signin-query-item')) $('signin-query-item').value = '全部';
      if ($('signin-query-start-date')) $('signin-query-start-date').value = todayHyphen;
      if ($('signin-query-end-date')) $('signin-query-end-date').value = todayHyphen;
    };
    applySigninDefaults();

    const reset = () => {
      outCombo.setValue('');
      outCombo.close();
      inCombo.setValue('');
      inCombo.close();
      applySigninDefaults();
      ['signin-query-out-warehouse', 'signin-query-in-warehouse', 'signin-query-item', 'signin-query-start-date', 'signin-query-end-date'].forEach(fid => {
        $(fid).classList.remove('highlight-error');
      });
      gm.hasActiveSignInFilter = false;
      gm.filteredSignInRows = [];
      signInPager.setPage(1);
      renderSignInTable();
    };

    $('btn-signin-search').addEventListener('click', execute);
    $('btn-signin-query-reset').addEventListener('click', reset);
    return { outCombo, inCombo, reset };
  })();

  const renderSignInTable = () => {
    const tbody = $('sign-in-tbody');
    syncSignInTableHeaders();

    if (!gm.hasActiveSignInFilter) {
      $('signin-count-display').textContent = '0';
      $('signin-pending-pill').textContent = '待簽收：0 筆';
      tbody.innerHTML = `<tr><td colspan="8" class="empty">請選擇條件搜尋</td></tr>`;
      signInPager.render(0, 1, 1);
      return;
    }

    const sourceList = gm.filteredSignInRows.filter(r => !r.returned && r.status !== '退回');
    const list = sortRowsByState(sourceList, gm.signInSortState, true);

    $('signin-count-display').textContent = String(list.length);
    const pendingCount = list.filter(r => !r.signed && !r.returned).length;
    $('signin-pending-pill').textContent = `待簽收：${pendingCount} 筆`;

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty">查無符合條件的資料</td></tr>`;
      signInPager.render(0, 1, 1);
      return;
    }

    const itemsPerPage = signInPager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(list.length / itemsPerPage));
    const currentPage = Math.min(Math.max(1, signInPager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const pageData = list.slice(startIndex, startIndex + itemsPerPage);
    signInPager.render(list.length, totalPages, currentPage);

    const findLinkedTransferRecord = (signRec) => {
      if (!signRec) return null;
      if (signRec.transferId != null) {
        const direct = gm.transferOutRecords.find(t => t.id === signRec.transferId);
        if (direct) return direct;
      }
      return gm.transferOutRecords.find(t =>
        !t.signed &&
        !t.returned &&
        t.date === signRec.date &&
        t.outWarehouse === signRec.outWarehouse &&
        t.inWarehouse === signRec.inWarehouse &&
        t.goodsItem === signRec.goodsItem &&
        Number(t.outQty || 0) === Number(signRec.outQty || 0)
      ) || null;
    };

    tbody.innerHTML = pageData.map((row, idx) => {
      let actionHtml = '';
      if (row.returned || row.status === '退回') {
        actionHtml = '<span class="status-badge revise">退回</span>';
      } else if (!row.signed) {
        actionHtml = `
          <div style="display: inline-flex; gap: 6px; justify-content: center; align-items: center;">
            <button type="button" class="btn primary small btn-sign-receive" data-id="${row.id}">簽收</button>
            <button type="button" class="btn btn-danger-solid small btn-sign-return" data-id="${row.id}">退回</button>
          </div>
        `;
      }
      return `
        <tr>
          <td class="center">${startIndex + idx + 1}</td>
          <td>${row.date || ''}</td>
          <td>${row.outWarehouse || ''}</td>
          <td>${row.goodsItem || ''}</td>
          <td class="num-col">${money(row.outQty)}</td>
          <td>${row.inWarehouse || ''}</td>
          <td>${row.operator || '蘇2'}</td>
          <td class="center">${actionHtml}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-sign-receive').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const rec = gm.signInRecords.find(r => r.id === id);
        if (!rec || rec.signed || rec.returned) return;
        openConfirmModal(
          `您確定要簽收「<strong>${rec.outWarehouse} → ${rec.inWarehouse}</strong>」的「<strong>${rec.goodsItem}（${money(rec.outQty)} 件）</strong>」嗎？`,
          '確定',
          () => {
            const signNow = getNowMsRecord();
            const qty = Number(rec.outQty || 0);
            const outAvailable = getWarehouseItemStock(rec.outWarehouse, rec.goodsItem);
            if (qty > outAvailable) {
              openAlertModal(`「${rec.outWarehouse} - ${rec.goodsItem}」目前存量僅剩 ${money(outAvailable)} 件，不足以完成 ${money(qty)} 件簽收！`);
              return;
            }

            rec.signed = true;
            rec.returned = false;
            rec.status = '已簽收';
            rec.signedAtStr = signNow.isoMs;
            rec.signedAtMs = signNow.ms;
            rec.updatedAtStr = signNow.isoMs;
            rec.updatedAtMs = signNow.ms;

            // 簽收確認後，才正式扣減「出庫倉庫」庫存並增加「入庫倉庫」庫存
            if (gm.warehouses.includes(rec.outWarehouse)) {
              if (!gm.inventoryDatasets[rec.outWarehouse]) gm.inventoryDatasets[rec.outWarehouse] = {};
              if (!gm.inventoryDatasets[rec.outWarehouse][rec.goodsItem]) {
                gm.inventoryDatasets[rec.outWarehouse][rec.goodsItem] = {
                  safetyStock: 0,
                  openingStock: 0,
                  movements: [],
                  regionalStocks: []
                };
              }
              const outMovNow = getNowMsRecord();
              gm.inventoryDatasets[rec.outWarehouse][rec.goodsItem].movements.push({
                id: gm.nextMovementId++,
                date: outMovNow.hyphen,
                warehouse: rec.inWarehouse,
                inQty: 0,
                outQty: qty,
                diffQty: 0,
                diffReason: '',
                createdAtStr: outMovNow.isoMs,
                createdAtMs: outMovNow.ms,
                updatedAtStr: outMovNow.isoMs,
                updatedAtMs: outMovNow.ms
              });
            } else if (gm.regionalWarehouses.includes(rec.outWarehouse)) {
              const isTransferBetweenRegions = gm.regionalWarehouses.includes(rec.inWarehouse);
              const isToAreaWarehouse = gm.areaWarehouses.includes(rec.inWarehouse);
              if (!gm.regionalInventoryDatasets[rec.outWarehouse]) gm.regionalInventoryDatasets[rec.outWarehouse] = {};
              if (!gm.regionalInventoryDatasets[rec.outWarehouse][rec.goodsItem]) {
                gm.regionalInventoryDatasets[rec.outWarehouse][rec.goodsItem] = {
                  safetyStock: 2,
                  openingStock: 0,
                  movements: [],
                  areaStocks: []
                };
              }
              const regItemBook = gm.regionalInventoryDatasets[rec.outWarehouse][rec.goodsItem];
              const outRegMovNow = getNowMsRecord();
              regItemBook.movements.push({
                id: gm.nextMovementId++,
                date: outRegMovNow.hyphen,
                warehouse: rec.inWarehouse,
                inQty: 0,
                outQty: isTransferBetweenRegions ? 0 : qty,
                transferQty: isTransferBetweenRegions ? -qty : 0,
                diffQty: 0,
                diffReason: '',
                createdAtStr: outRegMovNow.isoMs,
                createdAtMs: outRegMovNow.ms,
                updatedAtStr: outRegMovNow.isoMs,
                updatedAtMs: outRegMovNow.ms
              });
              if (isToAreaWarehouse) {
                // 出庫至下轄作業區倉庫（如：北 → 台北）：反映在下方「作業區庫存明細」，不混入上方中繼區倉庫明細
                if (!Array.isArray(regItemBook.areaStocks)) regItemBook.areaStocks = [];
                let areaRow = regItemBook.areaStocks.find(a => a.warehouse === rec.inWarehouse);
                if (!areaRow) {
                  areaRow = {
                    warehouse: rec.inWarehouse,
                    inQty: 0,
                    receiveQty: 0,
                    transferQty: 0,
                    diffQty: 0,
                    stockQty: 0
                  };
                  regItemBook.areaStocks.push(areaRow);
                }
                areaRow.inQty = Number(areaRow.inQty || 0) + qty;
                areaRow.stockQty = Math.max(0, Number(areaRow.stockQty || 0) + qty);
              }
              Object.values(gm.inventoryDatasets).forEach(whBook => {
                const itemRec = whBook && whBook[rec.goodsItem];
                if (!itemRec || !Array.isArray(itemRec.regionalStocks)) return;
                const regRow = itemRec.regionalStocks.find(r => r.warehouse === rec.outWarehouse);
                if (regRow) {
                  regRow.stockQty = Math.max(0, Number(regRow.stockQty || 0) - qty);
                  if (isTransferBetweenRegions) {
                    regRow.transferQty = Number(regRow.transferQty || 0) - qty;
                  }
                }
              });
            }

            if (gm.warehouses.includes(rec.inWarehouse)) {
              if (!gm.inventoryDatasets[rec.inWarehouse]) gm.inventoryDatasets[rec.inWarehouse] = {};
              if (!gm.inventoryDatasets[rec.inWarehouse][rec.goodsItem]) {
                gm.inventoryDatasets[rec.inWarehouse][rec.goodsItem] = {
                  safetyStock: 0,
                  openingStock: 0,
                  movements: [],
                  regionalStocks: []
                };
              }
              const inMovNow = getNowMsRecord();
              gm.inventoryDatasets[rec.inWarehouse][rec.goodsItem].movements.push({
                id: gm.nextMovementId++,
                date: inMovNow.hyphen,
                warehouse: rec.outWarehouse,
                inQty: qty,
                outQty: 0,
                diffQty: 0,
                diffReason: '',
                createdAtStr: inMovNow.isoMs,
                createdAtMs: inMovNow.ms,
                updatedAtStr: inMovNow.isoMs,
                updatedAtMs: inMovNow.ms
              });
            } else if (gm.regionalWarehouses.includes(rec.inWarehouse)) {
              const isTransferBetweenRegions = gm.regionalWarehouses.includes(rec.outWarehouse);
              if (!gm.regionalInventoryDatasets[rec.inWarehouse]) gm.regionalInventoryDatasets[rec.inWarehouse] = {};
              if (!gm.regionalInventoryDatasets[rec.inWarehouse][rec.goodsItem]) {
                gm.regionalInventoryDatasets[rec.inWarehouse][rec.goodsItem] = {
                  safetyStock: 2,
                  openingStock: 0,
                  movements: [],
                  areaStocks: []
                };
              }
              const inRegMovNow = getNowMsRecord();
              gm.regionalInventoryDatasets[rec.inWarehouse][rec.goodsItem].movements.push({
                id: gm.nextMovementId++,
                date: inRegMovNow.hyphen,
                warehouse: rec.outWarehouse,
                inQty: isTransferBetweenRegions ? 0 : qty,
                outQty: 0,
                transferQty: isTransferBetweenRegions ? qty : 0,
                diffQty: 0,
                diffReason: '',
                createdAtStr: inRegMovNow.isoMs,
                createdAtMs: inRegMovNow.ms,
                updatedAtStr: inRegMovNow.isoMs,
                updatedAtMs: inRegMovNow.ms
              });
              Object.values(gm.inventoryDatasets).forEach(whBook => {
                const itemRec = whBook && whBook[rec.goodsItem];
                if (!itemRec || !Array.isArray(itemRec.regionalStocks)) return;
                const regRow = itemRec.regionalStocks.find(r => r.warehouse === rec.inWarehouse);
                if (regRow) {
                  regRow.stockQty = Math.max(0, Number(regRow.stockQty || 0) + qty);
                  if (isTransferBetweenRegions) {
                    regRow.transferQty = Number(regRow.transferQty || 0) + qty;
                  } else {
                    regRow.inQty = Number(regRow.inQty || 0) + qty;
                  }
                }
              });
            } else if (gm.areaWarehouses.includes(rec.inWarehouse)) {
              if (!gm.areaInventoryDatasets[rec.inWarehouse]) gm.areaInventoryDatasets[rec.inWarehouse] = {};
              if (!gm.areaInventoryDatasets[rec.inWarehouse][rec.goodsItem]) {
                gm.areaInventoryDatasets[rec.inWarehouse][rec.goodsItem] = {
                  safetyStock: 2,
                  openingStock: 0,
                  movements: []
                };
              }
              const inAreaMovNow = getNowMsRecord();
              gm.areaInventoryDatasets[rec.inWarehouse][rec.goodsItem].movements.push({
                id: gm.nextMovementId++,
                date: inAreaMovNow.hyphen,
                warehouse: rec.outWarehouse,
                inQty: qty,
                outQty: 0,
                transferQty: 0,
                diffQty: 0,
                diffReason: '',
                createdAtStr: inAreaMovNow.isoMs,
                createdAtMs: inAreaMovNow.ms,
                updatedAtStr: inAreaMovNow.isoMs,
                updatedAtMs: inAreaMovNow.ms
              });
              const parentReg = gm.areaWarehouseRegions[rec.inWarehouse];
              if (parentReg && parentReg !== rec.outWarehouse) {
                if (!gm.regionalInventoryDatasets[parentReg]) gm.regionalInventoryDatasets[parentReg] = {};
                if (!gm.regionalInventoryDatasets[parentReg][rec.goodsItem]) {
                  gm.regionalInventoryDatasets[parentReg][rec.goodsItem] = {
                    safetyStock: 2,
                    openingStock: 0,
                    movements: [],
                    areaStocks: []
                  };
                }
                const regBook = gm.regionalInventoryDatasets[parentReg][rec.goodsItem];
                if (!Array.isArray(regBook.areaStocks)) regBook.areaStocks = [];
                let areaRow = regBook.areaStocks.find(a => a.warehouse === rec.inWarehouse);
                if (!areaRow) {
                  areaRow = { warehouse: rec.inWarehouse, inQty: 0, receiveQty: 0, transferQty: 0, diffQty: 0, stockQty: 0 };
                  regBook.areaStocks.push(areaRow);
                }
                areaRow.inQty = Number(areaRow.inQty || 0) + qty;
                areaRow.stockQty = Math.max(0, Number(areaRow.stockQty || 0) + qty);
              }
            }

            // 同步更新「出庫 / 調貨」紀錄狀態為「已簽收」
            const linkedTransfer = findLinkedTransferRecord(rec);
            if (linkedTransfer) {
              linkedTransfer.signed = true;
              linkedTransfer.returned = false;
              linkedTransfer.status = '已簽收';
              linkedTransfer.updatedAtStr = signNow.isoMs;
              linkedTransfer.updatedAtMs = signNow.ms;
              if (gm.editingTransferRecordId === linkedTransfer.id) {
                gm.exitTransferEditMode();
              }
            }

            updateTransferCurrentStockDisplay();
            if (gm.hasActiveTransferFilter) {
              $('btn-transfer-search').click();
            } else {
              gm.renderTransferOutTable();
            }
            if (gm.hasActiveSignInFilter) {
              $('btn-signin-search').click();
            } else {
              renderSignInTable();
            }
            syncGoodsApi(GOODS_API_CONFIG.endpoints.signInConfirm, 'POST', { action: 'confirm', signInId: rec.id, transferId: rec.transferId });
            toast(`已完成「${rec.inWarehouse} - ${rec.goodsItem}」簽收入庫，庫存數量已更新。`);
          }
        );
      });
    });

    tbody.querySelectorAll('.btn-sign-return').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const rec = gm.signInRecords.find(r => r.id === id);
        if (!rec || rec.signed || rec.returned) return;
        openConfirmModal(
          `您確定要退回「<strong>${rec.outWarehouse} → ${rec.inWarehouse}</strong>」的「<strong>${rec.goodsItem}（${money(rec.outQty)} 件）</strong>」嗎？`,
          { title: '確認退回', okClass: 'btn btn-danger-solid', okText: '確定' },
          () => {
            const returnNow = getNowMsRecord();
            rec.returned = true;
            rec.signed = false;
            rec.status = '退回';
            rec.returnedAtStr = returnNow.isoMs;
            rec.returnedAtMs = returnNow.ms;
            rec.updatedAtStr = returnNow.isoMs;
            rec.updatedAtMs = returnNow.ms;

            // 尚未簽收前本來就未異動庫存，退回時僅同步將「出庫 / 調貨」紀錄狀態標示為「退回」
            const linkedTransfer = findLinkedTransferRecord(rec);
            if (linkedTransfer) {
              linkedTransfer.returned = true;
              linkedTransfer.signed = false;
              linkedTransfer.status = '退回';
              linkedTransfer.updatedAtStr = returnNow.isoMs;
              linkedTransfer.updatedAtMs = returnNow.ms;
              if (gm.editingTransferRecordId === linkedTransfer.id) {
                gm.exitTransferEditMode();
              }
            }

            if (Array.isArray(gm.filteredSignInRows) && gm.filteredSignInRows.length > 0) {
              gm.filteredSignInRows = gm.filteredSignInRows.filter(r => r.id !== rec.id && !r.returned && r.status !== '退回');
            }
            gm.renderTransferOutTable();
            renderSignInTable();
            updateTransferCurrentStockDisplay();
            syncGoodsApi(GOODS_API_CONFIG.endpoints.signInReturn, 'POST', { action: 'return', signInId: rec.id, transferId: rec.transferId });
            toast(`已退回「${rec.outWarehouse} → ${rec.inWarehouse}」的「${rec.goodsItem}」。`);
          }
        );
      });
    });
  };

  $('sign-in-thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable[data-sort]');
    if (!th) return;
    gm.signInSortState = cycleSortState(gm.signInSortState, th.dataset.sort, ['outQty']);
    signInPager.setPage(1);
    renderSignInTable();
  });


  return {
    signInPager,
    signinFilter,
    renderSignInTable
  };

  };
})();
