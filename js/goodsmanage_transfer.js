// 物品管理子模組：倉庫調撥與簽收 (Warehouse Transfer & Sign-In Module)
window.CTA = window.CTA || {};
window.CTA.createGoodsTransferModule = (ctx) => {
  const {
    $, cleanTrim, money, getTodayDates, getNowMsRecord, toast, alert: openAlertModal, confirm: openConfirmModal,
    escapeHtml, escapeAttr, sortRowsByState, buildSortableTh, cycleSortState,
    bindRecordQueryFilter, createGoodsPager, state, helpers, getApiConfig, syncGoodsApi, modules
  } = ctx;

  const { getWarehouseItemStock } = helpers;
  const GOODS_API_CONFIG = getApiConfig();

  let signInSortState = { key: 'date', dir: 'desc' };
  let hasActiveSignInFilter = false;
  let filteredSignInRows = [];

  let transferSortState = { key: 'date', dir: 'desc' };
  let hasActiveTransferFilter = false;
  let filteredTransferRows = [];

  const getTransferMode = () => {
    const checked = document.querySelector('input[name="transfer-mode"]:checked');
    return checked ? checked.value : '出庫';
  };

  const getPendingTransferOutQty = (wh, item, excludeTransferId = null) => {
    if (!wh || !item) return 0;
    return state.transferOutRecords.reduce((sum, r) => {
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
    return state.transferOutRecords.reduce((sum, r) => {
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
    const pendingQty = getPendingTransferOutQty(outWh, item, state.editingTransferRecordId);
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
    if (state.currentRole === 'region') {
      outOptions = [...state.myPermittedWarehouses];
    } else {
      outOptions = mode === '調貨' ? [...state.regionalWarehouses] : [...state.warehouses];
    }

    const validOut = outOptions.includes(prevOut) ? prevOut : '';
    outSel.innerHTML = `<option value="" ${validOut ? '' : 'selected'} disabled>請選擇</option>` +
      outOptions.map(wh => `<option value="${wh}" ${wh === validOut ? 'selected' : ''}>${wh}</option>`).join('');

    let rawInOptions = [];
    if (state.currentRole === 'region') {
      if (mode === '調貨') {
        rawInOptions = state.regionalWarehouses.filter(wh => wh !== validOut);
      } else {
        rawInOptions = validOut
          ? state.areaWarehouses.filter(a => state.areaWarehouseRegions[a] === validOut)
          : [];
      }
    } else {
      rawInOptions = mode === '調貨'
        ? state.regionalWarehouses.filter(wh => wh !== validOut)
        : [...state.regionalWarehouses];
    }

    const validIn = rawInOptions.includes(prevIn) ? prevIn : '';
    inSel.innerHTML = `<option value="" ${validIn ? '' : 'selected'} disabled>請選擇</option>` +
      rawInOptions.map(wh => `<option value="${wh}" ${wh === validIn ? 'selected' : ''}>${wh}</option>`).join('');

    $('btn-transfer-add').textContent = mode === '調貨' ? '新增調貨物品' : '新增出庫物品';
    updateTransferCurrentStockDisplay();
  };

  const signInPager = createGoodsPager('signin', () => renderSignInTable());

  const syncSignInTableHeaders = () => {
    const thead = $('sign-in-thead');
    if (!thead) return;
    thead.innerHTML = `<tr>
      <th class="center" style="width: 68px;">序</th>
      ${buildSortableTh('出庫日期', 'date', signInSortState)}
      ${buildSortableTh('出庫倉庫', 'outWarehouse', signInSortState)}
      ${buildSortableTh('物品', 'goodsItem', signInSortState)}
      ${buildSortableTh('出庫數量', 'outQty', signInSortState, 'num-col')}
      ${buildSortableTh('入庫倉庫', 'inWarehouse', signInSortState)}
      ${buildSortableTh('出庫人員', 'operator', signInSortState)}
      <th class="center" style="width: 152px;">簽收</th>
    </tr>`;
  };

  const getRoleFilteredSignInRecords = () => {
    const all = Array.isArray(state.signInRecords) ? state.signInRecords : [];
    if (state.currentRole === 'hq') {
      return all.filter(r => (state.warehouses.includes(r.inWarehouse) || state.warehouses.includes(r.outWarehouse)) && !r.returned && r.status !== '退回');
    }
    if (state.currentRole === 'region') {
      return all.filter(r => (state.regionalWarehouses.includes(r.inWarehouse) || state.regionalWarehouses.includes(r.outWarehouse)) && !r.returned && r.status !== '退回');
    }
    return all.filter(r => state.areaWarehouses.includes(r.inWarehouse) && !r.returned && r.status !== '退回');
  };

  const getSignInOutWarehouseOptions = () => {
    if (state.currentRole === 'hq') return [...state.warehouses, ...state.regionalWarehouses];
    if (state.currentRole === 'region') return [...state.warehouses, ...state.regionalWarehouses];
    return [...state.regionalWarehouses];
  };

  const getSignInInWarehouseOptions = () => {
    if (state.currentRole === 'hq') return [...state.warehouses, ...state.regionalWarehouses];
    if (state.currentRole === 'region') return [...state.regionalWarehouses, ...state.areaWarehouses];
    return [...state.areaWarehouses];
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
      beforeOpen: () => state.dataReady,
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
      beforeOpen: () => state.dataReady,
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
        openAlertModal('起始日需早於或等於結束日，請重新選擇。');
        return;
      }

      outCombo.close();
      inCombo.close();
      $('signin-loading').classList.remove('hidden');
      await state.dataReady;

      setTimeout(() => {
        const outOptions = getSignInOutWarehouseOptions();
        const inOptions = getSignInInWarehouseOptions();
        const matchedOutWh = rawOutWh ? window.CTA.resolveOptionKey(rawOutWh, outOptions) : '';
        const matchedInWh = rawInWh ? window.CTA.resolveOptionKey(rawInWh, inOptions) : '';
        if (matchedOutWh) outCombo.setValue(matchedOutWh);
        if (matchedInWh) inCombo.setValue(matchedInWh);

        hasActiveSignInFilter = true;
        const baseList = getRoleFilteredSignInRecords().filter(r => !r.returned && r.status !== '退回');
        filteredSignInRows = baseList.filter(r => {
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
      hasActiveSignInFilter = false;
      filteredSignInRows = [];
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

    if (!hasActiveSignInFilter) {
      $('signin-count-display').textContent = '0';
      $('signin-pending-pill').textContent = '待簽收：0 筆';
      tbody.innerHTML = `<tr><td colspan="8" class="empty">請選擇條件搜尋</td></tr>`;
      signInPager.render(0, 1, 1);
      return;
    }

    const sourceList = filteredSignInRows.filter(r => !r.returned && r.status !== '退回');
    const list = sortRowsByState(sourceList, signInSortState, true);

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
        const direct = state.transferOutRecords.find(t => t.id === signRec.transferId);
        if (direct) return direct;
      }
      return state.transferOutRecords.find(t =>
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
          <td>${escapeHtml(row.date || '')}</td>
          <td>${escapeHtml(row.outWarehouse || '')}</td>
          <td>${escapeHtml(row.goodsItem || '')}</td>
          <td class="num-col">${money(row.outQty)}</td>
          <td>${escapeHtml(row.inWarehouse || '')}</td>
          <td>${escapeHtml(row.operator || window.CTA.getOperatorName())}</td>
          <td class="center">${actionHtml}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-sign-receive').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const rec = state.signInRecords.find(r => r.id === id);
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
            if (state.warehouses.includes(rec.outWarehouse)) {
              if (!state.inventoryDatasets[rec.outWarehouse]) state.inventoryDatasets[rec.outWarehouse] = {};
              if (!state.inventoryDatasets[rec.outWarehouse][rec.goodsItem]) {
                state.inventoryDatasets[rec.outWarehouse][rec.goodsItem] = {
                  safetyStock: 0,
                  openingStock: 0,
                  movements: [],
                  regionalStocks: []
                };
              }
              const outMovNow = getNowMsRecord();
              state.inventoryDatasets[rec.outWarehouse][rec.goodsItem].movements.push({
                id: state.nextMovementId++,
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
            } else if (state.regionalWarehouses.includes(rec.outWarehouse)) {
              const isTransferBetweenRegions = state.regionalWarehouses.includes(rec.inWarehouse);
              const isToAreaWarehouse = state.areaWarehouses.includes(rec.inWarehouse);
              if (!state.regionalInventoryDatasets[rec.outWarehouse]) state.regionalInventoryDatasets[rec.outWarehouse] = {};
              if (!state.regionalInventoryDatasets[rec.outWarehouse][rec.goodsItem]) {
                state.regionalInventoryDatasets[rec.outWarehouse][rec.goodsItem] = {
                  safetyStock: 2,
                  openingStock: 0,
                  movements: [],
                  areaStocks: []
                };
              }
              const regItemBook = state.regionalInventoryDatasets[rec.outWarehouse][rec.goodsItem];
              const outRegMovNow = getNowMsRecord();
              regItemBook.movements.push({
                id: state.nextMovementId++,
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
                // 出庫至下轄作業區倉庫（如：北 → 台北）：反映在下方「作業區庫存明細」，不混入上方管理作業區倉庫明細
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
              Object.values(state.inventoryDatasets).forEach(whBook => {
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

            if (state.warehouses.includes(rec.inWarehouse)) {
              if (!state.inventoryDatasets[rec.inWarehouse]) state.inventoryDatasets[rec.inWarehouse] = {};
              if (!state.inventoryDatasets[rec.inWarehouse][rec.goodsItem]) {
                state.inventoryDatasets[rec.inWarehouse][rec.goodsItem] = {
                  safetyStock: 0,
                  openingStock: 0,
                  movements: [],
                  regionalStocks: []
                };
              }
              const inMovNow = getNowMsRecord();
              state.inventoryDatasets[rec.inWarehouse][rec.goodsItem].movements.push({
                id: state.nextMovementId++,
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
            } else if (state.regionalWarehouses.includes(rec.inWarehouse)) {
              const isTransferBetweenRegions = state.regionalWarehouses.includes(rec.outWarehouse);
              if (!state.regionalInventoryDatasets[rec.inWarehouse]) state.regionalInventoryDatasets[rec.inWarehouse] = {};
              if (!state.regionalInventoryDatasets[rec.inWarehouse][rec.goodsItem]) {
                state.regionalInventoryDatasets[rec.inWarehouse][rec.goodsItem] = {
                  safetyStock: 2,
                  openingStock: 0,
                  movements: [],
                  areaStocks: []
                };
              }
              const inRegMovNow = getNowMsRecord();
              state.regionalInventoryDatasets[rec.inWarehouse][rec.goodsItem].movements.push({
                id: state.nextMovementId++,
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
              Object.values(state.inventoryDatasets).forEach(whBook => {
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
            } else if (state.areaWarehouses.includes(rec.inWarehouse)) {
              if (!state.areaInventoryDatasets[rec.inWarehouse]) state.areaInventoryDatasets[rec.inWarehouse] = {};
              if (!state.areaInventoryDatasets[rec.inWarehouse][rec.goodsItem]) {
                state.areaInventoryDatasets[rec.inWarehouse][rec.goodsItem] = {
                  safetyStock: 2,
                  openingStock: 0,
                  movements: []
                };
              }
              const inAreaMovNow = getNowMsRecord();
              state.areaInventoryDatasets[rec.inWarehouse][rec.goodsItem].movements.push({
                id: state.nextMovementId++,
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
              const parentReg = state.areaWarehouseRegions[rec.inWarehouse];
              if (parentReg && parentReg !== rec.outWarehouse) {
                if (!state.regionalInventoryDatasets[parentReg]) state.regionalInventoryDatasets[parentReg] = {};
                if (!state.regionalInventoryDatasets[parentReg][rec.goodsItem]) {
                  state.regionalInventoryDatasets[parentReg][rec.goodsItem] = {
                    safetyStock: 2,
                    openingStock: 0,
                    movements: [],
                    areaStocks: []
                  };
                }
                const regBook = state.regionalInventoryDatasets[parentReg][rec.goodsItem];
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
              if (state.editingTransferRecordId === linkedTransfer.id) {
                exitTransferEditMode();
              }
            }

            updateTransferCurrentStockDisplay();
            if (hasActiveTransferFilter) {
              $('btn-transfer-search').click();
            } else {
              renderTransferOutTable();
            }
            if (hasActiveSignInFilter) {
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
        const rec = state.signInRecords.find(r => r.id === id);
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
              if (state.editingTransferRecordId === linkedTransfer.id) {
                exitTransferEditMode();
              }
            }

            if (Array.isArray(filteredSignInRows) && filteredSignInRows.length > 0) {
              filteredSignInRows = filteredSignInRows.filter(r => r.id !== rec.id && !r.returned && r.status !== '退回');
            }
            renderTransferOutTable();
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
    signInSortState = cycleSortState(signInSortState, th.dataset.sort, ['outQty']);
    signInPager.setPage(1);
    renderSignInTable();
  });

  const transferPager = createGoodsPager('transfer', () => renderTransferOutTable());

  const syncTransferTableHeaders = () => {
    const thead = $('transfer-out-thead');
    if (!thead) return;
    thead.innerHTML = `<tr>
      <th class="center" style="width: 68px;">序</th>
      ${buildSortableTh('出庫日期', 'date', transferSortState)}
      ${buildSortableTh('出庫倉庫', 'outWarehouse', transferSortState)}
      ${buildSortableTh('入庫倉庫', 'inWarehouse', transferSortState)}
      ${buildSortableTh('物品', 'goodsItem', transferSortState)}
      ${buildSortableTh('出庫數量', 'outQty', transferSortState, 'num-col')}
      ${buildSortableTh('出庫人員', 'operator', transferSortState)}
      <th class="center" style="width: 80px;">編輯</th>
      ${buildSortableTh('狀態', 'status', transferSortState, 'center')}
    </tr>`;
  };

  const enterTransferEditMode = (record) => {
    if (!record || record.signed || record.status === '已簽收') return;
    state.editingTransferRecordId = record.id;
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
    state.editingTransferRecordId = null;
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
    return '<span class="status-badge remit-wait">待簽收</span>';
  };

  const getRoleFilteredTransferRecords = () => {
    const all = Array.isArray(state.transferOutRecords) ? state.transferOutRecords : [];
    if (state.currentRole === 'hq') {
      return all.filter(r => state.warehouses.includes(r.outWarehouse) || (r.mode === '調貨' && state.regionalWarehouses.includes(r.outWarehouse)));
    }
    return all.filter(r => state.regionalWarehouses.includes(r.outWarehouse));
  };

  const transferFilter = bindRecordQueryFilter({
    inputId: 'transfer-query-warehouse', wrapId: 'transfer-wh-combo-wrap', menuId: 'transfer-wh-combo-menu',
    clearBtnId: 'btn-clear-transfer-wh', toggleBtnId: 'btn-toggle-transfer-wh',
    itemId: 'transfer-query-item', startId: 'transfer-query-start-date', endId: 'transfer-query-end-date',
    searchBtnId: 'btn-transfer-search', resetBtnId: 'btn-transfer-query-reset', loadingId: 'transfer-loading',
    requireWarehouse: false,
    onSearch: ({ rawWarehouse, matchedWarehouse, itemVal, startVal, endVal }) => {
      hasActiveTransferFilter = true;
      const baseList = getRoleFilteredTransferRecords();
      filteredTransferRows = baseList.filter(r => {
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
      hasActiveTransferFilter = false;
      filteredTransferRows = [];
      transferPager.setPage(1);
      renderTransferOutTable();
    }
  });

  const renderTransferOutTable = () => {
    const tbody = $('transfer-out-tbody');
    syncTransferTableHeaders();

    if (!hasActiveTransferFilter) {
      $('transfer-count-display').textContent = '0';
      tbody.innerHTML = `<tr><td colspan="9" class="empty">請選擇條件搜尋</td></tr>`;
      transferPager.render(0, 1, 1);
      return;
    }

    const list = sortRowsByState(filteredTransferRows, transferSortState, true);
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
        <tr class="${row.id === state.editingTransferRecordId ? 'is-editing-row' : ''}">
          <td class="center">${startIndex + idx + 1}</td>
          <td>${escapeHtml(row.date || '')}</td>
          <td>${escapeHtml(row.outWarehouse || '')}</td>
          <td>${escapeHtml(row.inWarehouse || '')}</td>
          <td>${escapeHtml(row.goodsItem || '')}</td>
          <td class="num-col">${money(row.outQty)}</td>
          <td>${escapeHtml(row.operator || window.CTA.getOperatorName())}</td>
          <td class="center">${editCellHtml}</td>
          <td class="center">${getTransferStatusBadge(row)}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-transfer-edit').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const rec = state.transferOutRecords.find(r => r.id === id);
        if (rec) enterTransferEditMode(rec);
      });
    });
  };

  $('transfer-out-thead').addEventListener('click', (e) => {
    const th = e.target.closest('th.sortable[data-sort]');
    if (!th) return;
    transferSortState = cycleSortState(transferSortState, th.dataset.sort, ['outQty']);
    transferPager.setPage(1);
    renderTransferOutTable();
  });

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
    if (getTransferMode() === '調貨' || state.currentRole === 'region') {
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
      if (state.editingTransferRecordId != null) {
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
      openAlertModal('「入庫倉庫」與「出庫倉庫」需為不同倉庫，請重新選擇。', () => inSel.focus());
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
    await state.dataReady;
    const valid = validateTransferForm(null);
    if (!valid) return;

    const { mode, outWh, itemVal, inWh, intQty } = valid;
    const nowRec = getNowMsRecord();
    const todayHyphen = nowRec.hyphen;
    const operatorName = window.CTA.getOperatorName();
    const createdTransferId = state.nextTransferRecordId++;
    const createdSignInId = state.nextSignInRecordId++;

    // 新增出庫 / 調貨時僅建立「待簽收」紀錄，尚未簽收前不異動任何倉庫庫存數量
    state.transferOutRecords.unshift({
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
    state.signInRecords.unshift({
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
    if (hasActiveTransferFilter) {
      $('btn-transfer-search').click();
    } else {
      renderTransferOutTable();
    }
    if (hasActiveSignInFilter) {
      $('btn-signin-search').click();
    } else {
      renderSignInTable();
    }
    syncGoodsApi(GOODS_API_CONFIG.endpoints.transferOut, 'POST', { action: 'create', transferRecord: state.transferOutRecords[0], signInRecord: state.signInRecords[0] });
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
    await state.dataReady;
    if (state.editingTransferRecordId == null) return;
    const valid = validateTransferForm(state.editingTransferRecordId);
    if (!valid) return;
    
    openConfirmModal('確定送出出庫 / 調貨紀錄嗎？', '確認', () => {

    const rec = state.transferOutRecords.find(r => r.id === state.editingTransferRecordId);
    if (!rec || rec.signed || rec.status === '已簽收') {
      exitTransferEditMode();
      return;
    }

    const { mode, outWh, itemVal, inWh, intQty } = valid;
    const nowRec = getNowMsRecord();

    // 同步更新「簽收入庫」對應的待簽收紀錄，若原為退回則重設為待簽收
    let linkedSignIn = (rec.signInId != null ? state.signInRecords.find(s => s.id === rec.signInId) : null)
      || state.signInRecords.find(s => s.transferId === rec.id);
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
      const createdSignInId = state.nextSignInRecordId++;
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
      state.signInRecords.unshift(linkedSignIn);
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

    if (hasActiveTransferFilter) {
      $('btn-transfer-search').click();
    }
    if (hasActiveSignInFilter) {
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
    if (state.editingTransferRecordId == null) return;
    const delTransferId = state.editingTransferRecordId;
    openConfirmModal('確定刪除出庫 / 調貨紀錄嗎？', '確認', () => {
      const idx = state.transferOutRecords.findIndex(r => r.id === delTransferId);
      if (idx !== -1) {
        const [removed] = state.transferOutRecords.splice(idx, 1);
        filteredTransferRows = filteredTransferRows.filter(r => r.id !== removed.id);
        const sIdx = removed.signInId != null
          ? state.signInRecords.findIndex(s => s.id === removed.signInId)
          : state.signInRecords.findIndex(s => s.transferId === removed.id);
        if (sIdx !== -1 && !state.signInRecords[sIdx].signed) {
          filteredSignInRows = filteredSignInRows.filter(s => s.id !== state.signInRecords[sIdx].id);
          state.signInRecords.splice(sIdx, 1);
        }
      }
      exitTransferEditMode();
      renderSignInTable();
      syncGoodsApi(`${GOODS_API_CONFIG.endpoints.transferOut}/${encodeURIComponent(delTransferId)}`, 'DELETE', { action: 'delete', id: delTransferId });
      toast('已成功刪除出庫 / 調貨紀錄。');
    });
  });

  // Expose helper calculations so Vendor module can validate available stock against pending/signed transfers
  modules.transferHelpers = {
    getPendingTransferOutQty,
    getSignedTransferOutQty,
    formatShippedOutSummary
  };

  const resetForm = () => {
    state.editingTransferRecordId = null;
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
    syncTransferWarehouseDropdowns(false);
  };

  const populateOptions = () => {
    const transferItemSel = $('transfer-item');
    if (transferItemSel) {
      const prevTransferItem = transferItemSel.value;
      transferItemSel.innerHTML = `<option value="" ${prevTransferItem ? '' : 'selected'} disabled>請選擇</option>` +
        state.goodsItems.map(item => `<option value="${escapeAttr(item)}" ${item === prevTransferItem ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('');
    }
    syncTransferWarehouseDropdowns(true);
  };

  return {
    renderSignIn: renderSignInTable,
    renderTransfer: renderTransferOutTable,
    updateStockDisplay: updateTransferCurrentStockDisplay,
    syncDropdowns: syncTransferWarehouseDropdowns,
    enterEditMode: enterTransferEditMode,
    exitEditMode: exitTransferEditMode,
    resetForm,
    resetFilters: () => {
      if (signinFilter) signinFilter.reset();
      if (transferFilter) transferFilter.reset();
    },
    setPage1: () => {
      signInPager.setPage(1);
      transferPager.setPage(1);
    },
    populateOptions
  };
};
