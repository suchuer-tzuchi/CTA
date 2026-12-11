document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, escapeAttr, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;

  const STOCK_MANAGER_STORAGE_KEY = 'cta_stockmanager_state_v1';

  let hqWarehouses = [];
  let regionalWarehouses = [];
  let areaWarehousesByRelay = {};
  let ldapDirectory = {};
  let savedManagersByWarehouse = {};

  let activeTier = '';
  let activeRelay = '';
  let activeWarehouse = '';
  let draftManagers = [];

  const saveStateToLocalStorage = () => {
    try {
      window.CTA.safeSetStorage(STOCK_MANAGER_STORAGE_KEY, {
        managersByWarehouse: savedManagersByWarehouse
      });
    } catch (err) {
      console.error('儲存倉庫管理員設定失敗：', err);
    }
  };

  const whSelector = window.CTA.createWarehouseTierSelector({
    radioName: 'mgr-wh-tier',
    hqSelectId: 'mgr-wh-hq',
    regionSelectId: 'mgr-wh-region',
    areaSelectId: 'mgr-wh-area',
    getHqList: () => hqWarehouses,
    getRegionList: () => regionalWarehouses,
    getAreaMap: () => areaWarehousesByRelay
  });
  const getTierLabel = (tier) => whSelector.getTierLabel(tier);
  const populateDropdowns = () => whSelector.populate(false);

  const getSavedManagersForWarehouse = (whName) => {
    const list = savedManagersByWarehouse[whName];
    return Array.isArray(list) ? list.map(m => ({ ...m })) : [];
  };

  const isDirty = () => {
    if (!activeWarehouse) return false;
    const saved = getSavedManagersForWarehouse(activeWarehouse);
    if (saved.length !== draftManagers.length) return true;
    return saved.some((item, idx) => item.ldap !== draftManagers[idx].ldap || item.name !== draftManagers[idx].name);
  };

  const syncFooterAndEditorState = () => {
    const hasActive = Boolean(activeWarehouse);
    const dirty = isDirty();

    $('mgr-ldap-input').disabled = !hasActive;
    $('btn-mgr-add-ldap').disabled = !hasActive;
    $('btn-mgr-save').disabled = !hasActive;
    $('btn-mgr-revert').disabled = !dirty;

    const hintEl = $('dirty-status-hint');
    if (!hasActive) {
      hintEl.textContent = '請先於右側選擇倉庫並點擊「查詢」';
      hintEl.style.color = '#64748b';
      hintEl.style.fontWeight = '400';
    } else if (dirty) {
      hintEl.textContent = '您已調整倉庫管理員名單，請點擊「儲存」生效。';
      hintEl.style.color = '#0869ed';
      hintEl.style.fontWeight = '600';
    } else {
      hintEl.textContent = '目前尚未有未儲存的變更';
      hintEl.style.color = '#64748b';
      hintEl.style.fontWeight = '400';
    }
  };

  const renderManagersTable = () => {
    const tbody = $('stockmgr-tbody');
    const badgeEl = $('active-warehouse-badge');
    const countEl = $('manager-count-display');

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
    countEl.textContent = String(draftManagers.length);

    if (draftManagers.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" class="empty">此倉庫尚未設定管理員（可於右側「請填LDAP」新增）</td></tr>';
      syncFooterAndEditorState();
      return;
    }

    tbody.innerHTML = draftManagers.map((person, idx) => `
      <tr>
        <td class="center">${idx + 1}</td>
        <td style="font-weight: 600; color: #14264b;">${escapeAttr(person.name)}</td>
        <td class="center">
          <button type="button" class="btn btn-danger-solid small btn-del-mgr" data-idx="${idx}">刪除</button>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.btn-del-mgr').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.currentTarget.dataset.idx);
        const target = draftManagers[idx];
        if (!target) return;
        openConfirmModal(
          `確定要移除管理員「<strong>${escapeAttr(target.name)}</strong>」嗎？`,
          { title: '刪除確認', okClass: 'btn btn-danger-solid', okText: '刪除' },
          () => {
            draftManagers.splice(idx, 1);
            renderManagersTable();
            toast(`已移除管理員「${target.name}」`);
          }
        );
      });
    });

    syncFooterAndEditorState();
  };

  const loadWarehouseManagers = (tier, relay, whName) => {
    activeTier = tier;
    activeRelay = relay;
    activeWarehouse = whName;
    draftManagers = getSavedManagersForWarehouse(whName);
    $('mgr-ldap-input').value = '';
    $('mgr-ldap-input').classList.remove('highlight-error');
    renderManagersTable();
  };

  const loadInitialData = async () => {
    let baseData = null;
    try {
      const [sharedRes, res] = await Promise.all([
        window.CTA.fetchJson('json/shared_master.json'),
        window.CTA.fetchJson('json/stock_manager_data.json')
      ]);
      const sharedJson = sharedRes || {};
      const pageJson = res || {};
      baseData = Object.assign({}, sharedJson, pageJson);
    } catch (err) {
      console.error('讀取 stock_manager_data.json 失敗：', err);
    }

    let cachedManagers = null;
    try {
      const raw = localStorage.getItem(STOCK_MANAGER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.managersByWarehouse && typeof parsed.managersByWarehouse === 'object') {
          cachedManagers = parsed.managersByWarehouse;
          // 若舊快取還包含下拉選單等冗餘欄位，自動瘦身覆寫為精簡格式
          if ('hqWarehouses' in parsed || 'ldapDirectory' in parsed) {
            window.CTA.safeSetStorage(STOCK_MANAGER_STORAGE_KEY, { managersByWarehouse: cachedManagers });
          }
        }
      }
    } catch (_) {}

    if (baseData && typeof baseData === 'object') {
      hqWarehouses = Array.isArray(baseData.hqWarehouses) ? baseData.hqWarehouses : [];
      regionalWarehouses = Array.isArray(baseData.regionalWarehouses) ? baseData.regionalWarehouses : [];
      areaWarehousesByRelay = (baseData.areaWarehousesByRelay && typeof baseData.areaWarehousesByRelay === 'object')
        ? baseData.areaWarehousesByRelay
        : {};
      ldapDirectory = window.CTA.mergeLdapDirectory(baseData.ldapDirectory);
    }

    const rawMgrs = cachedManagers !== null
      ? cachedManagers
      : ((baseData && baseData.managersByWarehouse && typeof baseData.managersByWarehouse === 'object') ? baseData.managersByWarehouse : {});
    savedManagersByWarehouse = {};
    Object.entries(rawMgrs).forEach(([wh, list]) => {
      savedManagersByWarehouse[wh] = Array.isArray(list)
        ? list.filter(m => m && m.ldap !== 'shih01' && m.ldap !== 'wang02' && m.name !== '釋德1法師' && m.name !== '王凱2')
        : [];
    });

    populateDropdowns();
    renderManagersTable();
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
        loadWarehouseManagers(tier, targetRelay, targetWh);
        $('table-loading').classList.add('hidden');
      }, 150);
    };

    if (isDirty() && activeWarehouse && activeWarehouse !== targetWh) {
      openConfirmModal(
        `「${escapeAttr(activeWarehouse)}」的管理員名單尚未儲存，確定要切換查詢「${escapeAttr(targetWh)}」嗎？`,
        { title: '切換倉庫確認', okClass: 'btn primary', okText: '確定' },
        runQuery
      );
    } else {
      runQuery();
    }
  };

  $('btn-mgr-search').addEventListener('click', executeSearch);

  // 清除
  $('btn-mgr-reset').addEventListener('click', () => {
    const runReset = () => {
      whSelector.reset();
      activeTier = '';
      activeRelay = '';
      activeWarehouse = '';
      draftManagers = [];
      $('mgr-ldap-input').value = '';
      $('mgr-ldap-input').classList.remove('highlight-error');
      renderManagersTable();
    };

    if (isDirty()) {
      openConfirmModal(
        `「${escapeAttr(activeWarehouse)}」的管理員名單尚未儲存，確定要清除嗎？`,
        { title: '清除確認', okClass: 'btn primary', okText: '確定' },
        runReset
      );
    } else {
      runReset();
    }
  });

  // 新增倉庫管理員（請填LDAP + 號按鈕）
  const addLdapManager = () => {
    if (!activeWarehouse) {
      openAlertModal('請先選擇倉庫並點擊「查詢」！');
      return;
    }
    const input = $('mgr-ldap-input');
    const raw = cleanTrim(input.value);
    if (!raw) {
      input.classList.add('highlight-error');
      openAlertModal('請先填寫 LDAP 帳號！', () => input.focus());
      return;
    }
    input.classList.remove('highlight-error');

    const lower = raw.toLowerCase();
    const matchedEntry = Object.entries(ldapDirectory).find(([k]) => k.toLowerCase() === lower);
    if (!matchedEntry) {
      input.classList.add('highlight-error');
      openAlertModal('查無此 LDAP 帳號，請確認後重新輸入。', () => input.focus());
      return;
    }
    const matchedLdap = matchedEntry[0];
    const matchedName = matchedEntry[1];

    const exists = draftManagers.some(m => m.ldap.toLowerCase() === matchedLdap.toLowerCase() || m.name === matchedName);
    if (exists) {
      openAlertModal(`管理員「${matchedName}」已在名單中，請勿重複新增！`, () => input.focus());
      return;
    }

    draftManagers.push({ ldap: matchedLdap, name: matchedName });
    input.value = '';
    renderManagersTable();
    toast(`已加入管理員「${matchedName}」`);
  };

  $('btn-mgr-add-ldap').addEventListener('click', addLdapManager);
  $('mgr-ldap-input').addEventListener('input', (e) => e.target.classList.remove('highlight-error'));
  $('mgr-ldap-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addLdapManager();
    }
  });

  // 還原變更
  $('btn-mgr-revert').addEventListener('click', () => {
    if (!isDirty()) return;
    openConfirmModal(
      `確定要還原「<strong>${escapeAttr(activeWarehouse)}</strong>」尚未儲存的管理員變更嗎？`,
      { title: '還原確認', okClass: 'btn primary', okText: '確定' },
      () => {
        loadWarehouseManagers(activeTier, activeRelay, activeWarehouse);
        toast(`已還原「${activeWarehouse}」的管理員名單`);
      }
    );
  });

  // 儲存
  $('btn-mgr-save').addEventListener('click', () => {
    if (!activeWarehouse) return;
    openConfirmModal(
      `確定要儲存「<strong>${escapeAttr(activeWarehouse)}</strong>」的倉庫管理員設定（共 ${draftManagers.length} 人）嗎？`,
      { title: '儲存確認', okClass: 'btn primary', okText: '確定' },
      () => {
        savedManagersByWarehouse[activeWarehouse] = draftManagers.map(m => ({ ...m }));
        saveStateToLocalStorage();
        syncFooterAndEditorState();
        toast(`已成功儲存「${activeWarehouse}」的倉庫管理員設定（共 ${draftManagers.length} 人）。`);
      }
    );
  });

  window.CTA.bindFormLeaveGuard({
    isActive: () => isDirty()
  });

  const dataReady = loadInitialData();
});
