(() => {
  'use strict';

  const {
    $,
    cleanTrim,
    escapeHtml,
    toast,
    alert: openAlertModal,
    confirm: openConfirmModal,
    safeSetStorage,
    registerModalEsc
  } = window.CTA;

  const STORAGE_KEY = 'cta_fellowship_fee_settings_v5';

  const showAlert = (msg, onClose = null) => {
    if (typeof openAlertModal === 'function') {
      openAlertModal(msg, onClose);
    } else {
      window.alert(msg);
      if (typeof onClose === 'function') onClose();
    }
  };

  const showConfirm = (msg, optionsOrOkText, onOk) => {
    if (typeof openConfirmModal === 'function') {
      openConfirmModal(msg, optionsOrOkText, onOk);
    } else if (window.confirm(msg)) {
      if (typeof onOk === 'function') onOk();
    }
  };

  const getCurrentYear = () => {
    try {
      if (window.CTA && typeof window.CTA.getCurrentRocOrCeYear === 'function') {
        return Number(window.CTA.getCurrentRocOrCeYear()) || new Date().getFullYear();
      }
    } catch (_) {}
    return new Date().getFullYear();
  };

  const getCurrentUserName = () => {
    try {
      if (window.CTA && typeof window.CTA.getOperatorName === 'function') {
        const op = cleanTrim(window.CTA.getOperatorName());
        if (op) return op;
      }
    } catch (_) {}
    try {
      const saved = localStorage.getItem('cta_current_user_name');
      if (saved && cleanTrim(saved)) return cleanTrim(saved);
    } catch (_) {}
    const navUser = document.querySelector('.user-greeting, .header-user, #header-user-name');
    if (navUser && navUser.textContent) {
      const t = cleanTrim(navUser.textContent).replace(/[，,]\s*您好.*$/, '');
      if (t) return t;
    }
    return '張1';
  };

  const getNowDisplay = () => {
    if (window.CTA && typeof window.CTA.getNowMsRecord === 'function') {
      return window.CTA.getNowMsRecord().display;
    }
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const CURRENT_YEAR = getCurrentYear();
  const NEXT_YEAR = CURRENT_YEAR + 1;

  const getDefaultRecords = () => [
    {
      id: 'fee_2010',
      effectiveYear: 2010,
      manager: '蔡1',
      updatedAt: '2009/12/15 10:00',
      editedAt: '2009/12/20 15:20',
      amount: 100
    },
    {
      id: 'fee_2023',
      effectiveYear: 2023,
      manager: '張1',
      updatedAt: '2022/11/20 14:30',
      editedAt: '2022/11/28 09:45',
      amount: 200
    }
  ];

  let loadErrorMsg = '';
  const isValidAmountValue = (raw) => {
    if (window.CTA && typeof window.CTA.isValidFellowshipFeeAmount === 'function') {
      return window.CTA.isValidFellowshipFeeAmount(raw);
    }
    if (raw === null || raw === undefined) return false;
    const str = String(raw).trim();
    if (!str || !/^\d+$/.test(str)) return false;
    const n = Number(str);
    return Number.isFinite(n) && Number.isInteger(n) && n > 0;
  };

  const loadRecords = () => {
    loadErrorMsg = '';
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
        loadErrorMsg = '資料異常：聯誼金設定資料格式錯誤，請聯繫系統管理員。';
        return [];
      }
    } catch (_) {
      loadErrorMsg = '資料異常：聯誼金設定資料無法解析，請聯繫系統管理員。';
      return [];
    }
    return getDefaultRecords();
  };

  const saveRecords = (list) => {
    if (typeof safeSetStorage === 'function') {
      safeSetStorage(STORAGE_KEY, JSON.stringify(list));
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    }
  };

  let records = [];
  let modalMode = 'add'; // 'add' | 'edit' | 'view'
  let editingId = null;
  let initialModalAmount = '';

  const TEST_DELAY_KEY = 'cta_fellowship_fee_test_delay_ms';
  const getTestDelayMs = () => {
    try {
      if (window.CTA && typeof window.CTA.getFellowshipFeeTestDelayMs === 'function') {
        const d = window.CTA.getFellowshipFeeTestDelayMs();
        const raw = localStorage.getItem(TEST_DELAY_KEY);
        if (raw === '-1') return -1; // 正式年度模式
        return d;
      }
    } catch (_) {}
    return 60000;
  };

  const isTestModeActive = () => getTestDelayMs() >= 0;

  const hasNextYearSetting = () => records.some(r => Number(r.effectiveYear) === NEXT_YEAR);

  const getEffectiveAtMs = (item) => {
    if (!item) return 0;
    const eff = Number(item.effectiveAtMs);
    if (Number.isFinite(eff) && eff > 0) return eff;
    const delayMs = getTestDelayMs();
    const created = Number(item.createdAtMs);
    if (delayMs >= 0 && Number.isFinite(created) && created > 0) {
      return created + delayMs;
    }
    return 0;
  };

  const isLocked = (item) => {
    const nowMs = Date.now();
    const delayMs = getTestDelayMs();
    if (delayMs >= 0 && (item.effectiveAtMs || item.createdAtMs)) {
      return nowMs >= getEffectiveAtMs(item);
    }
    return Number(item.effectiveYear) <= new Date(nowMs).getFullYear();
  };

  const renderAddButtonState = () => {
    const btn = $('btn-open-add-fee');
    if (!btn) return;
    if (loadErrorMsg) {
      btn.disabled = true;
      btn.title = loadErrorMsg;
      btn.style.opacity = '0.55';
      btn.style.cursor = 'not-allowed';
      return;
    }
    if (hasNextYearSetting()) {
      btn.disabled = true;
      btn.title = `${NEXT_YEAR} 年度已有聯誼金設定，請直接編輯或刪除該筆設定`;
      btn.style.opacity = '0.55';
      btn.style.cursor = 'not-allowed';
    } else {
      btn.disabled = false;
      btn.title = `新增 ${NEXT_YEAR} 年度聯誼金設定`;
      btn.style.opacity = '';
      btn.style.cursor = '';
    }
  };

  const renderTable = () => {
    const tbody = $('fee-list-tbody');
    if (!tbody) return;

    const sorted = [...records].sort((a, b) => Number(b.effectiveYear) - Number(a.effectiveYear));

    if (loadErrorMsg) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty" style="color:#dc2626;font-weight:600;">${escapeHtml(loadErrorMsg)}</td></tr>`;
      renderAddButtonState();
      return;
    }
    if (!sorted.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty" style="color:#dc2626;font-weight:600;">資料異常：目前尚無任何聯誼金設定紀錄</td></tr>';
      renderAddButtonState();
      return;
    }

    tbody.innerHTML = sorted.map((item, idx) => {
      const effMs = getEffectiveAtMs(item);
      const diffMs = effMs > 0 ? (effMs - Date.now()) : 0;
      const locked = isLocked(item) || (effMs > 0 && diffMs <= 0);
      const remainSec = (!locked && effMs > 0) ? Math.max(1, Math.ceil(diffMs / 1000)) : 0;
      const pendingLabel = remainSec > 0 ? `待生效（${remainSec}秒後生效）` : '待生效';
      const formatEffTime = (ms) => {
        const d = new Date(ms);
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      };
      const effTitle = effMs > 0 ? ` title="啟用時間：${escapeHtml(formatEffTime(effMs))}"` : '';
      const validAmt = isValidAmountValue(item.amount);
      const statusBadge = !validAmt
        ? `<span class="status-badge"${effTitle} style="background:#fee2e2;color:#b91c1c;padding:2px 8px;border-radius:4px;font-size:12px;">資料異常</span>`
        : (locked
          ? `<span class="status-badge"${effTitle} style="background:#e5e7eb;color:#374151;padding:2px 8px;border-radius:4px;font-size:12px;">已生效</span>`
          : `<span class="status-badge"${effTitle} style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:4px;font-size:12px;">${escapeHtml(pendingLabel)}</span>`);

      const actionsHtml = locked
        ? '—'
        : `<button type="button" class="btn primary small" data-action="edit" data-id="${escapeHtml(item.id)}" style="margin-right:6px;">編輯</button>` +
          `<button type="button" class="btn btn-outline-danger small" data-action="delete" data-id="${escapeHtml(item.id)}">刪除</button>`;

      return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td class="center">${escapeHtml(item.manager || '—')}</td>
          <td class="center">${escapeHtml(item.updatedAt || '—')}</td>
          <td class="center">${escapeHtml(item.editedAt || '—')}</td>
          <td class="center">${validAmt ? `${Number(item.amount).toLocaleString('zh-Hant')} 元` : `<span style="color:#dc2626;font-weight:700;">資料異常（${escapeHtml(item.amount === null || item.amount === undefined || String(item.amount).trim() === '' ? '空值' : String(item.amount))}）</span>`}</td>
          <td class="center">${escapeHtml(String(item.effectiveYear))} 年</td>
          <td class="center">${statusBadge}</td>
          <td class="center">${actionsHtml}</td>
        </tr>
      `;
    }).join('');

    renderAddButtonState();
  };

  const openModal = (mode, item = null) => {
    modalMode = mode;
    editingId = item ? item.id : null;

    const modal = $('fee-modal');
    const titleEl = $('fee-modal-title');
    const yearInput = $('fee-input-year');
    const amountInput = $('fee-input-amount');
    const hintEl = $('fee-modal-hint');
    const saveBtn = $('btn-fee-modal-save');
    const cancelBtn = $('btn-fee-modal-cancel');

    amountInput.classList.remove('highlight-error');

    if (mode === 'add') {
      titleEl.textContent = '新增聯誼金設定';
      if (yearInput) yearInput.value = `${NEXT_YEAR} 年 1 月 1 日起生效`;
      if (hintEl) hintEl.textContent = `新的聯誼金將於 ${NEXT_YEAR} 年 1 月 1 日起生效，系統生效後，金額將無法編輯。`;
      amountInput.value = '';
      initialModalAmount = '';
      amountInput.readOnly = false;
      amountInput.style.background = '';
      if (hintEl) hintEl.classList.remove('hidden');
      saveBtn.classList.remove('hidden');
      cancelBtn.textContent = '取消';
    } else if (mode === 'edit' && item) {
      titleEl.textContent = `編輯聯誼金設定（${item.effectiveYear} 年度）`;
      if (yearInput) yearInput.value = `${item.effectiveYear} 年 1 月 1 日起生效`;
      if (hintEl) hintEl.textContent = `新的聯誼金將於 ${item.effectiveYear} 年 1 月 1 日起生效，系統生效後，金額將無法編輯。`;
      amountInput.value = String(item.amount);
      initialModalAmount = cleanTrim(String(item.amount));
      amountInput.readOnly = false;
      amountInput.style.background = '';
      if (hintEl) hintEl.classList.remove('hidden');
      saveBtn.classList.remove('hidden');
      cancelBtn.textContent = '取消';
    } else if (mode === 'view' && item) {
      titleEl.textContent = `檢視聯誼金設定（${item.effectiveYear} 年度）`;
      if (yearInput) yearInput.value = `${item.effectiveYear} 年 1 月 1 日起生效`;
      if (hintEl) hintEl.textContent = `新的聯誼金將於 ${item.effectiveYear} 年 1 月 1 日起生效，系統生效後，金額將無法編輯。`;
      amountInput.value = String(item.amount);
      initialModalAmount = cleanTrim(String(item.amount));
      amountInput.readOnly = true;
      amountInput.style.background = '#f3f4f6';
      if (hintEl) hintEl.classList.add('hidden');
      saveBtn.classList.add('hidden');
      cancelBtn.textContent = '關閉';
    }

    modal.classList.remove('hidden');
    if (mode !== 'view') {
      setTimeout(() => amountInput.focus(), 50);
    }
  };

  const closeModal = () => {
    const modal = $('fee-modal');
    if (modal) modal.classList.add('hidden');
    editingId = null;
    initialModalAmount = '';
  };

  const isModalDirty = () => {
    const modal = $('fee-modal');
    if (!modal || modal.classList.contains('hidden') || modalMode === 'view') return false;
    const curVal = cleanTrim($('fee-input-amount')?.value || '');
    return curVal !== initialModalAmount;
  };

  const executeSave = (amount) => {
    const manager = getCurrentUserName();
    const nowStr = getNowDisplay();

    if (modalMode === 'add') {
      if (hasNextYearSetting()) {
        showAlert(`只能設定下一次的聯誼金設定（${NEXT_YEAR} 年度已存在），請直接編輯或刪除現有設定。`);
        return;
      }
      const nowMs = Date.now();
      const delayMs = getTestDelayMs();
      records.push({
        id: `fee_${NEXT_YEAR}_${nowMs}`,
        effectiveYear: NEXT_YEAR,
        manager,
        updatedAt: nowStr,
        editedAt: '',
        createdAtMs: nowMs,
        effectiveAtMs: delayMs >= 0 ? (nowMs + delayMs) : 0,
        amount
      });
    } else if (modalMode === 'edit' && editingId) {
      const idx = records.findIndex(r => r.id === editingId);
      if (idx !== -1) {
        if (isLocked(records[idx])) {
          showAlert('此設定已生效，無法修改。');
          return;
        }
        const nowMs = Date.now();
        const delayMs = getTestDelayMs();
        records[idx] = {
          ...records[idx],
          manager,
          editedAt: nowStr,
          createdAtMs: records[idx].createdAtMs || nowMs,
          effectiveAtMs: delayMs >= 0 ? (nowMs + delayMs) : (records[idx].effectiveAtMs || 0),
          amount
        };
      }
    }

    saveRecords(records);
    renderTable();
    closeModal();
    if (typeof toast === 'function') {
      toast('已儲存聯誼金設定');
    }
  };

  const handleSave = () => {
    if (modalMode === 'view') {
      closeModal();
      return;
    }

    const amountInput = $('fee-input-amount');
    const rawVal = cleanTrim(amountInput ? amountInput.value : '');
    const amount = Number(rawVal);

    if (!isValidAmountValue(rawVal)) {
      if (amountInput) amountInput.classList.add('highlight-error');
      showAlert('資料異常：金額不可為空值、0、負值或非整數，請輸入有效的正整數金額。', () => amountInput?.focus());
      return;
    }

    const activeRecords = records
      .filter(r => isLocked(r))
      .sort((a, b) => Number(b.effectiveYear) - Number(a.effectiveYear));
    const currentActiveAmount = activeRecords.length ? Number(activeRecords[0].amount) : null;
    if (currentActiveAmount !== null && amount === currentActiveAmount) {
      if (amountInput) amountInput.classList.add('highlight-error');
      const sameMsg = `不可填入與目前生效中相同的金額（${currentActiveAmount.toLocaleString('zh-Hant')} 元），請輸入其他金額。`;
      showAlert(sameMsg, () => amountInput?.focus());
      return;
    }

    if (modalMode === 'add' && hasNextYearSetting()) {
      showAlert(`只能設定下一次的聯誼金設定（${NEXT_YEAR} 年度已存在），請直接編輯或刪除現有設定。`);
      return;
    }

    const confirmMsg = '確定明年度啟用新的聯誼金？';
    showConfirm(
      confirmMsg,
      { title: '操作確認', okClass: 'btn primary', okText: '確定' },
      () => executeSave(amount)
    );
  };

  const handleDelete = (id) => {
    const item = records.find(r => r.id === id);
    if (!item) return;
    if (isLocked(item)) {
      showAlert('過去設定已生效，無法刪除。');
      return;
    }

    const msg = `確定要刪除 ${item.effectiveYear} 年度的聯誼金設定（${Number(item.amount).toLocaleString('zh-Hant')} 元）嗎？`;
    showConfirm(
      msg,
      { title: '刪除確認', okClass: 'btn btn-danger-solid', okText: '確定刪除' },
      () => {
        records = records.filter(r => r.id !== id);
        saveRecords(records);
        renderTable();
        if (typeof toast === 'function') {
          toast('已刪除聯誼金設定');
        }
      }
    );
  };

  const init = () => {
    records = loadRecords();
    // 僅在尚未建立儲存鍵值且無讀取異常時才寫入初始種子，避免覆蓋異常原始資料
    try {
      if (!loadErrorMsg && localStorage.getItem(STORAGE_KEY) === null) {
        saveRecords(records);
      }
    } catch (_) {}
    renderTable();

    $('btn-open-add-fee')?.addEventListener('click', () => {
      if (loadErrorMsg) {
        showAlert(loadErrorMsg);
        return;
      }
      if (hasNextYearSetting()) {
        if (typeof toast === 'function') {
          toast(`只能設定下一次的聯誼金設定（${NEXT_YEAR} 年度已存在）`);
        }
        return;
      }
      openModal('add');
    });

    const handleRequestClose = () => {
      if (modalMode === 'view' || !isModalDirty()) {
        closeModal();
        return;
      }
      const msg = '確定要關閉嗎？未儲存的變更將會遺失。';
      showConfirm(
        msg,
        { title: '確認關閉', okClass: 'btn primary', okText: '確定關閉' },
        () => closeModal()
      );
    };

    $('fee-input-amount')?.addEventListener('input', (e) => {
      e.currentTarget.classList.remove('highlight-error');
    });
    $('fee-input-amount')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      }
    });

    $('btn-fee-modal-close')?.addEventListener('click', handleRequestClose);
    $('btn-fee-modal-cancel')?.addEventListener('click', handleRequestClose);
    $('btn-fee-modal-save')?.addEventListener('click', handleSave);

    if (typeof registerModalEsc === 'function') {
      registerModalEsc('fee-modal', handleRequestClose);
    }

    $('fee-list-tbody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const item = records.find(r => r.id === id);
      if (!item) return;

      if (action === 'view') {
        openModal('view', item);
      } else if (action === 'edit') {
        openModal('edit', item);
      } else if (action === 'delete') {
        handleDelete(id);
      }
    });
  };

  setInterval(() => {
    if (!records || !records.length) return;
    renderTable();
  }, 1000);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
