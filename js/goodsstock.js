document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, money, escapeAttr, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;

  const GOODS_STOCK_STORAGE_KEY = 'cta_goodsstock_state_v1';
  const GOODS_MANAGE_STORAGE_KEY = 'cta_goodsmanage_state_v1';

  let hqWarehouses = [];
  let regionalWarehouses = [];
  let areaWarehousesByRelay = {};
  let goodsItems = ['飛天', '生育禮盒', '賀匾', '法船'];
  let savedSafetyStocksByWarehouse = {};

  let activeTier = '';
  let activeRelay = '';
  let activeWarehouse = '';
  let draftStocks = {}; // { '飛天': 5, ... }

  const saveStateToLocalStorage = () => {
    try {
      window.CTA.safeSetStorage(GOODS_STOCK_STORAGE_KEY, {
        safetyStocksByWarehouse: savedSafetyStocksByWarehouse
      });
    } catch (err) {
      console.error('儲存安全庫存量設定失敗：', err);
    }
  };

  // 同步更新物資庫存管理 (goodsmanage.html) 中的安全庫存量數值，達成跨頁連動
  const syncSafetyStockToGoodsManage = (whName, stockMap) => {
    try {
      const raw = localStorage.getItem(GOODS_MANAGE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      const applyToDataset = (ds) => {
        if (!ds || typeof ds !== 'object' || !ds[whName]) return false;
        let touched = false;
        goodsItems.forEach(item => {
          if (ds[whName][item] && typeof ds[whName][item] === 'object') {
            ds[whName][item].safetyStock = Number(stockMap[item] || 0);
            touched = true;
          }
        });
        return touched;
      };

      const changed =
        applyToDataset(parsed.inventoryDatasets) |
        applyToDataset(parsed.regionalInventoryDatasets) |
        applyToDataset(parsed.areaInventoryDatasets);

      if (changed) {
        window.CTA.safeSetStorage(GOODS_MANAGE_STORAGE_KEY, parsed);
      }
    } catch (_) {}
  };

  const whSelector = window.CTA.createWarehouseTierSelector({
    radioName: 'stock-wh-tier',
    hqSelectId: 'stock-wh-hq',
    regionSelectId: 'stock-wh-region',
    areaSelectId: 'stock-wh-area',
    getHqList: () => hqWarehouses,
    getRegionList: () => regionalWarehouses,
    getAreaMap: () => areaWarehousesByRelay
  });
  const getTierLabel = (tier) => whSelector.getTierLabel(tier);
  const populateDropdowns = () => whSelector.populate(false);

  const getSavedStockMapForWarehouse = (whName) => {
    const rawMap = (savedSafetyStocksByWarehouse[whName] && typeof savedSafetyStocksByWarehouse[whName] === 'object')
      ? savedSafetyStocksByWarehouse[whName]
      : {};
    const res = {};
    goodsItems.forEach(item => {
      const val = Number(rawMap[item]);
      res[item] = Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
    });
    return res;
  };

  const isDirty = () => {
    if (!activeWarehouse) return false;
    const saved = getSavedStockMapForWarehouse(activeWarehouse);
    return goodsItems.some(item => Number(draftStocks[item] || 0) !== Number(saved[item] || 0));
  };

  const syncFooterAndEditorState = () => {
    const hasActive = Boolean(activeWarehouse);
    const dirty = isDirty();

    $('btn-stock-save').disabled = !hasActive;
    $('btn-stock-revert').disabled = !dirty;

    const hintEl = $('dirty-status-hint');
    if (!hasActive) {
      hintEl.textContent = '請先於右側選擇倉庫並點擊「查詢」';
      hintEl.style.color = '#64748b';
      hintEl.style.fontWeight = '400';
    } else if (dirty) {
      hintEl.textContent = '您已調整安全庫存量，請點擊「儲存」生效。';
      hintEl.style.color = '#0869ed';
      hintEl.style.fontWeight = '600';
    } else {
      hintEl.textContent = '目前尚未有未儲存的變更';
      hintEl.style.color = '#64748b';
      hintEl.style.fontWeight = '400';
    }
  };

  const renderStocksTable = () => {
    const tbody = $('goodsstock-tbody');
    const badgeEl = $('active-warehouse-badge');
    const countEl = $('item-count-display');

    if (!activeWarehouse) {
      badgeEl.textContent = '尚未查詢';
      badgeEl.style.color = '#64748b';
      countEl.textContent = '0';
      tbody.innerHTML = '<tr><td colspan="3" class="empty">請於右側選擇倉庫後點擊「查詢」</td></tr>';
      syncFooterAndEditorState();
      return;
    }

    const displayLabel = activeTier === 'area' && activeRelay
      ? `${getTierLabel(activeTier)}｜${activeRelay} - ${activeWarehouse}`
      : `${getTierLabel(activeTier)}｜${activeWarehouse}`;
    badgeEl.textContent = displayLabel;
    badgeEl.style.color = '#0869ed';
    countEl.textContent = String(goodsItems.length);

    const savedMap = getSavedStockMapForWarehouse(activeWarehouse);

    tbody.innerHTML = goodsItems.map((item, idx) => {
      const curVal = Number.isFinite(Number(draftStocks[item])) ? Math.max(0, Math.floor(Number(draftStocks[item]))) : 0;
      const isModified = curVal !== Number(savedMap[item] || 0);
      return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td style="font-weight: 600; color: #14264b;">${escapeAttr(item)}</td>
          <td class="num-col">
            <input type="number" class="safety-qty-input ${isModified ? 'is-modified' : ''}" data-item="${escapeAttr(item)}" min="0" step="1" value="${curVal}" aria-label="${escapeAttr(item)}安全庫存量">
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.safety-qty-input').forEach(input => {
      input.addEventListener('input', (e) => {
        const el = e.currentTarget;
        const itemName = el.dataset.item;
        const raw = cleanTrim(el.value);
        if (raw === '') {
          draftStocks[itemName] = 0;
        } else {
          const parsed = Math.max(0, Math.floor(Number(raw) || 0));
          draftStocks[itemName] = parsed;
        }
        const isMod = Number(draftStocks[itemName] || 0) !== Number(savedMap[itemName] || 0);
        el.classList.toggle('is-modified', isMod);
        syncFooterAndEditorState();
      });

      input.addEventListener('blur', (e) => {
        const el = e.currentTarget;
        const itemName = el.dataset.item;
        const val = Math.max(0, Math.floor(Number(draftStocks[itemName]) || 0));
        draftStocks[itemName] = val;
        el.value = String(val);
        const isMod = val !== Number(savedMap[itemName] || 0);
        el.classList.toggle('is-modified', isMod);
        syncFooterAndEditorState();
      });

      input.addEventListener('keydown', (e) => {
        if (['-', '+', '.', 'e', 'E'].includes(e.key)) {
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          elBlurAndSave();
        }
      });
    });

    syncFooterAndEditorState();
  };

  const elBlurAndSave = () => {
    if (document.activeElement && document.activeElement.classList.contains('safety-qty-input')) {
      document.activeElement.blur();
    }
    if (activeWarehouse && !$('btn-stock-save').disabled) {
      $('btn-stock-save').click();
    }
  };

  const loadWarehouseStocks = (tier, relay, whName) => {
    activeTier = tier;
    activeRelay = relay;
    activeWarehouse = whName;
    draftStocks = getSavedStockMapForWarehouse(whName);
    renderStocksTable();
  };

  const loadInitialData = async () => {
    let baseData = null;
    try {
      const [sharedRes, res] = await Promise.all([
        window.CTA.fetchJson('json/shared_master.json'),
        window.CTA.fetchJson('json/goods_stock_data.json')
      ]);
      const sharedJson = sharedRes || {};
      const pageJson = res || {};
      baseData = Object.assign({}, sharedJson, pageJson);
    } catch (err) {
      console.error('讀取 goods_stock_data.json 失敗：', err);
    }

    let cachedStocks = null;
    try {
      const raw = localStorage.getItem(GOODS_STOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.safetyStocksByWarehouse && typeof parsed.safetyStocksByWarehouse === 'object') {
          cachedStocks = parsed.safetyStocksByWarehouse;
        }
      }
    } catch (_) {}

    if (baseData && typeof baseData === 'object') {
      hqWarehouses = Array.isArray(baseData.hqWarehouses) ? baseData.hqWarehouses : [];
      regionalWarehouses = Array.isArray(baseData.regionalWarehouses) ? baseData.regionalWarehouses : [];
      areaWarehousesByRelay = (baseData.areaWarehousesByRelay && typeof baseData.areaWarehousesByRelay === 'object')
        ? baseData.areaWarehousesByRelay
        : {};
      if (Array.isArray(baseData.goodsItems) && baseData.goodsItems.length > 0) {
        goodsItems = baseData.goodsItems;
      }
    }

    const rawStocks = cachedStocks !== null
      ? cachedStocks
      : ((baseData && baseData.safetyStocksByWarehouse && typeof baseData.safetyStocksByWarehouse === 'object')
          ? baseData.safetyStocksByWarehouse
          : {});
    savedSafetyStocksByWarehouse = JSON.parse(JSON.stringify(rawStocks));

    populateDropdowns();
    renderStocksTable();
  };

  // 查詢
  const executeSearch = async () => {
    await dataReady;
    const { tier, relay: targetRelay, warehouse: targetWh, invalidEl, errorMsg } = whSelector.getSelection({ validate: true });
    if (invalidEl) {
      openAlertModal(errorMsg, () => invalidEl.focus());
      return;
    }

    const runQuery = () => {
      $('table-loading').classList.remove('hidden');
      setTimeout(() => {
        loadWarehouseStocks(tier, targetRelay, targetWh);
        $('table-loading').classList.add('hidden');
      }, 150);
    };

    if (isDirty() && activeWarehouse && activeWarehouse !== targetWh) {
      openConfirmModal(
        `「${escapeAttr(activeWarehouse)}」的安全庫存量尚未儲存，確定要切換查詢「${escapeAttr(targetWh)}」嗎？`,
        { title: '切換倉庫確認', okClass: 'btn primary', okText: '確定' },
        runQuery
      );
    } else {
      runQuery();
    }
  };

  $('btn-stock-search').addEventListener('click', executeSearch);

  // 清除
  $('btn-stock-reset').addEventListener('click', () => {
    const runReset = () => {
      whSelector.reset();
      activeTier = '';
      activeRelay = '';
      activeWarehouse = '';
      draftStocks = {};
      renderStocksTable();
    };

    if (isDirty()) {
      openConfirmModal(
        `「${escapeAttr(activeWarehouse)}」的安全庫存量尚未儲存，確定要清除嗎？`,
        { title: '清除確認', okClass: 'btn primary', okText: '確定' },
        runReset
      );
    } else {
      runReset();
    }
  });

  // 還原變更
  $('btn-stock-revert').addEventListener('click', () => {
    if (!isDirty()) return;
    openConfirmModal(
      `確定要還原「<strong>${escapeAttr(activeWarehouse)}</strong>」尚未儲存的安全庫存量變更嗎？`,
      { title: '還原確認', okClass: 'btn primary', okText: '確定' },
      () => {
        loadWarehouseStocks(activeTier, activeRelay, activeWarehouse);
        toast(`已還原「${activeWarehouse}」的安全庫存量設定`);
      }
    );
  });

  // 儲存
  $('btn-stock-save').addEventListener('click', () => {
    if (!activeWarehouse) return;
    const normalizedMap = {};
    goodsItems.forEach(item => {
      const val = Number(draftStocks[item]);
      normalizedMap[item] = Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
    });

    openConfirmModal(
      `確定要儲存「<strong>${escapeAttr(activeWarehouse)}</strong>」的安全庫存量設定嗎？`,
      { title: '儲存確認', okClass: 'btn primary', okText: '確定' },
      () => {
        savedSafetyStocksByWarehouse[activeWarehouse] = { ...normalizedMap };
        draftStocks = { ...normalizedMap };
        saveStateToLocalStorage();
        syncSafetyStockToGoodsManage(activeWarehouse, normalizedMap);
        renderStocksTable();
        toast(`已成功儲存「${activeWarehouse}」的安全庫存量設定。`);
      }
    );
  });

  window.CTA.bindFormLeaveGuard({
    isActive: () => isDirty()
  });

  const dataReady = loadInitialData();
});
