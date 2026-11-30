// 物資庫存管理子模組：goodsmanage-query.js
(() => {
  'use strict';
  window.CTA = window.CTA || {};
  window.CTA.GMModules = window.CTA.GMModules || {};

  window.CTA.GMModules.initQuery = (gm) => {
    const { $, cleanTrim, money, getTodayDates, getNowMsRecord, getRecordTimeMs, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;
    const {
      GOODS_API_CONFIG, syncGoodsApi, reloadGoodsStateFromLocalStorage, getConfiguredSafetyStock,
      getTransferMode, getWarehouseItemStock, getPendingTransferOutQty, getSignedTransferOutQty,
      formatShippedOutSummary, updateTransferCurrentStockDisplay, syncTransferWarehouseDropdowns,
      getDiffWarehouseTier, syncDiffAreaOptions, triggerDiffBluePulse, syncDiffWarehouseTierUI,
      sortRegionalStocksFixedOrder, sortRowsByState, buildSortableTh, cycleSortState,
      numericSortKeys, bindRecordQueryFilter
    } = gm.helpers;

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
    getOptions: () => gm.myPermittedWarehouses,
    beforeOpen: () => gm.dataReady,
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
    const showTransferCol = gm.currentRole !== 'hq';
    $('stock-detail-thead').innerHTML = `<tr>
      <th class="center" style="width: 68px;">序號</th>
      ${buildSortableTh('日期', 'date', stockSortState)}
      ${buildSortableTh('倉庫', 'warehouse', stockSortState)}
      ${buildSortableTh('入庫數量', 'inQty', stockSortState, 'num-col')}
      ${buildSortableTh('出庫數量', 'outQty', stockSortState, 'num-col')}
      ${showTransferCol ? buildSortableTh('調貨', 'transferQty', stockSortState, 'num-col') : ''}
      ${buildSortableTh('盤差', 'diffQty', stockSortState, 'num-col')}
      ${buildSortableTh('盤差原因', 'diffReason', stockSortState)}
    </tr>`;

    const regionWarehouseTh = gm.currentRole === 'hq'
      ? '<th>倉庫</th>'
      : buildSortableTh('倉庫', 'warehouse', regionalSortState);

    $('regional-detail-thead').innerHTML = `<tr>
      <th class="center" style="width: 68px;">序號</th>
      ${regionWarehouseTh}
      ${buildSortableTh('入庫數量', 'inQty', regionalSortState, 'num-col')}
      ${buildSortableTh('領用量', 'receiveQty', regionalSortState, 'num-col')}
      ${buildSortableTh('調貨', 'transferQty', regionalSortState, 'num-col')}
      ${buildSortableTh('盤差', 'diffQty', regionalSortState, 'num-col')}
      ${buildSortableTh('庫存量', 'stockQty', regionalSortState, 'num-col')}
    </tr>`;
  };

  const pager = window.CTA.createPagination({
    onChange: () => renderStockDetailTable(gm.currentMovements, activeSummaryTotals)
  });

  const renderStockDetailTable = (movements, totals) => {
    const tbody = $('stock-detail-tbody');
    const showTransferCol = gm.currentRole !== 'hq';
    const colCount = showTransferCol ? 8 : 7;
    gm.currentMovements = Array.isArray(movements) ? movements : [];
    activeSummaryTotals = totals || { inQty: 0, outQty: 0, transferQty: 0, diffQty: 0 };

    if (gm.currentMovements.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${colCount}" class="empty">查無符合條件的資料</td></tr>`;
      pager.render(0, 1, 1);
      return;
    }

    const itemsPerPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(gm.currentMovements.length / itemsPerPage));
    const currentPage = Math.min(Math.max(1, pager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const pageData = gm.currentMovements.slice(startIndex, startIndex + itemsPerPage);
    pager.render(gm.currentMovements.length, totalPages, currentPage);

    const rowsHtml = pageData.map((row, idx) => `
      <tr class="${row.id === gm.editingDiffRecordId ? 'is-editing-row' : ''}">
        <td class="center">${startIndex + idx + 1}</td>
        <td>${row.date || ''}</td>
        <td>${row.warehouse || ''}</td>
        <td class="num-col">${money(row.inQty)}</td>
        <td class="num-col">${money(row.outQty)}</td>
        ${showTransferCol ? `<td class="num-col">${money(row.transferQty || 0)}</td>` : ''}
        <td class="num-col">${money(row.diffQty)}</td>
        <td>${row.diffReason || ''}</td>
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
        <td>${row.warehouse || ''}</td>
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
      openAlertModal('起始日不可大於結束日！');
      return;
    }

    warehouseCombo.close();
    $('table-loading').classList.remove('hidden');
    await gm.dataReady;

    setTimeout(() => {
      reloadGoodsStateFromLocalStorage();
      pager.setPage(1);
      const matchedWarehouse = rawWarehouse
        ? window.CTA.resolveOptionKey(rawWarehouse, gm.myPermittedWarehouses)
        : '';
      if (matchedWarehouse) {
        warehouseCombo.setValue(matchedWarehouse);
      }

      stockSortState = { key: 'date', dir: 'desc' };
      regionalSortState = { key: '', dir: '' };

      $('panel-regional-detail').classList.toggle('hidden', gm.currentRole === 'area');
      if (gm.currentRole === 'hq') {
        $('accordion-region-title').textContent = '中繼倉庫庫存明細';
      } else if (gm.currentRole === 'region') {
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
        if (gm.currentRole !== 'area') applyRegionalSortAndRender();
        $('table-loading').classList.add('hidden');
        return;
      }

      const tierDatasets = gm.currentRole === 'hq'
        ? gm.inventoryDatasets
        : (gm.currentRole === 'region' ? gm.regionalInventoryDatasets : gm.areaInventoryDatasets);

      const targetWarehouses = matchedWarehouse
        ? [matchedWarehouse]
        : [...gm.myPermittedWarehouses];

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

      if (gm.currentRole === 'hq') {
        // 固定顯示「北、中、南、東」四個中繼倉庫明細，並依查詢日期區間（startVal ~ endVal）動態彙整期間異動與截至結束日的結存量
        const regList = (gm.regionalWarehouses.length > 0 ? gm.regionalWarehouses : ['北', '中', '南', '東']);
        const mergedRegions = regList.map(rgName => {
          const baseRow = {
            warehouse: rgName,
            inQty: 0,
            receiveQty: 0,
            transferQty: 0,
            diffQty: 0,
            stockQty: 0
          };
          const regBook = gm.regionalInventoryDatasets[rgName] && gm.regionalInventoryDatasets[rgName][itemVal];
          const childAreas = gm.areaWarehouses.filter(a => gm.areaWarehouseRegions[a] === rgName);

          // 期間領用量（receiveQty）：統計查詢區間內（startVal ~ endVal）該中繼區下轄所有作業區的實際領取數量
          const periodAreaReceived = childAreas.reduce((sum, areaName) => {
            const aBook = gm.areaInventoryDatasets[areaName] && gm.areaInventoryDatasets[areaName][itemVal];
            if (aBook && Array.isArray(aBook.movements)) {
              return sum + aBook.movements.reduce((s, m) => (isInQueryRange(m.date) ? s + Number(m.outQty || 0) : s), 0);
            }
            return sum;
          }, 0);

          // 截至結束日（<= endVal）各下轄作業區的結存總和
          const endAreaStockSum = childAreas.reduce((sum, areaName) => {
            const aBook = gm.areaInventoryDatasets[areaName] && gm.areaInventoryDatasets[areaName][itemVal];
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
              if (!gm.areaWarehouses.includes(m.warehouse)) {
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
      } else if (gm.currentRole === 'region') {
        const targetRegions = matchedWarehouse ? [matchedWarehouse] : [...gm.regionalWarehouses];
        const mergedAreas = [];
        targetRegions.forEach(rg => {
          const childAreas = gm.areaWarehouses.filter(a => gm.areaWarehouseRegions[a] === rg);
          childAreas.forEach(areaName => {
            const baseRow = {
              warehouse: areaName,
              inQty: 0,
              receiveQty: 0,
              transferQty: 0,
              diffQty: 0,
              stockQty: 0
            };
            const areaBook = gm.areaInventoryDatasets[areaName] && gm.areaInventoryDatasets[areaName][itemVal];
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

      // 查詢期間總庫存量 = 前期庫存量 + 當前倉庫存量 + 下轄倉庫明細合計（本會含中繼合計、中繼含作業區合計、作業區則無下轄）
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
    applyQueryDefaultTodayDates();
    ['filter-warehouse', 'filter-item', 'filter-start-date', 'filter-end-date'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });

    rawQueriedMovements = [];
    rawQueriedRegional = [];
    gm.currentMovements = [];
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
    const stockColSpan = gm.currentRole === 'hq' ? 7 : 8;
    $('stock-detail-tbody').innerHTML = `<tr><td colspan="${stockColSpan}" class="empty">請選擇條件搜尋</td></tr>`;
    $('regional-detail-tbody').innerHTML = `<tr><td colspan="8" class="empty">請選擇條件搜尋</td></tr>`;
  });


  return {
    warehouseCombo,
    syncQueryTableHeaders,
    renderStockDetailTable,
    renderRegionalDetailTable,
    executeSearch
  };

  };
})();
