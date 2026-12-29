(() => {
  'use strict';

  const { $, cleanTrim, escapeHtml, toast, alert, confirm, safeSetStorage } = window.CTA;
  const STORAGE_KEY = 'cta_fellowship_fee_settings_v5';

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

  const loadRecords = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (_) {}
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

  const hasNextYearSetting = () => records.some(r => Number(r.effectiveYear) === NEXT_YEAR);

  const isLocked = (item) => Number(item.effectiveYear) <= CURRENT_YEAR;

  const renderAddButtonState = () => {
    const btn = $('btn-open-add-fee');
    if (!btn) return;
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

    if (!sorted.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty">目前尚無聯誼金設定紀錄</td></tr>';
      renderAddButtonState();
      return;
    }

    tbody.innerHTML = sorted.map((item, idx) => {
      const locked = isLocked(item);
      const statusBadge = locked
        ? '<span class="status-badge" style="background:#e5e7eb;color:#374151;padding:2px 8px;border-radius:4px;font-size:12px;">已生效</span>'
        : '<span class="status-badge" style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:4px;font-size:12px;">待生效</span>';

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
          <td class="center">${Number(item.amount).toLocaleString('zh-Hant')} 元</td>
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
    const metaWrap = $('fee-meta-wrap');
    const metaManager = $('fee-meta-manager');
    const metaTime = $('fee-meta-time');
    const metaEditTime = $('fee-meta-edit-time');
    const hintEl = $('fee-modal-hint');
    const saveBtn = $('btn-fee-modal-save');
    const cancelBtn = $('btn-fee-modal-cancel');

    if (mode === 'add') {
      titleEl.textContent = '新增聯誼金設定';
      if (yearInput) yearInput.value = `${NEXT_YEAR} 年 1 月 1 日起生效`;
      if (hintEl) hintEl.textContent = `新的聯誼金將於 ${NEXT_YEAR} 年 1 月 1 日起生效，系統生效後，金額將無法編輯。`;
      amountInput.value = '';
      amountInput.readOnly = false;
      amountInput.style.background = '';
      metaWrap.classList.add('hidden');
      hintEl.classList.remove('hidden');
      saveBtn.classList.remove('hidden');
      cancelBtn.textContent = '取消';
    } else if (mode === 'edit' && item) {
      titleEl.textContent = `編輯聯誼金設定（${item.effectiveYear} 年度）`;
      if (yearInput) yearInput.value = `${item.effectiveYear} 年 1 月 1 日起生效`;
      if (hintEl) hintEl.textContent = `新的聯誼金將於 ${item.effectiveYear} 年 1 月 1 日起生效，系統生效後，金額將無法編輯。`;
      amountInput.value = String(item.amount);
      amountInput.readOnly = false;
      amountInput.style.background = '';
      metaManager.textContent = item.manager || '—';
      metaTime.textContent = item.updatedAt || '—';
      if (metaEditTime) metaEditTime.textContent = item.editedAt || '—';
      metaWrap.classList.remove('hidden');
      hintEl.classList.remove('hidden');
      saveBtn.classList.remove('hidden');
      cancelBtn.textContent = '取消';
    } else if (mode === 'view' && item) {
      titleEl.textContent = `檢視聯誼金設定（${item.effectiveYear} 年度）`;
      if (yearInput) yearInput.value = `${item.effectiveYear} 年 1 月 1 日起生效`;
      if (hintEl) hintEl.textContent = `新的聯誼金將於 ${item.effectiveYear} 年 1 月 1 日起生效，系統生效後，金額將無法編輯。`;
      amountInput.value = String(item.amount);
      amountInput.readOnly = true;
      amountInput.style.background = '#f3f4f6';
      metaManager.textContent = item.manager || '—';
      metaTime.textContent = item.updatedAt || '—';
      if (metaEditTime) metaEditTime.textContent = item.editedAt || '—';
      metaWrap.classList.remove('hidden');
      hintEl.classList.add('hidden');
      saveBtn.classList.add('hidden');
      cancelBtn.textContent = '關閉';
    }

    modal.classList.remove('hidden');
    if (mode !== 'view') {
      setTimeout(() => amountInput.focus(), 50);
    }
  };

  const closeModal = () => {
    $('fee-modal').classList.add('hidden');
    editingId = null;
  };

  const handleSave = async () => {
    if (modalMode === 'view') {
      closeModal();
      return;
    }

    const rawVal = cleanTrim($('fee-input-amount').value);
    const amount = Number(rawVal);

    if (!rawVal || !Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) {
      if (typeof alert === 'function') {
        await alert('請輸入有效的正整數金額。');
      } else {
        window.alert('請輸入有效的正整數金額。');
      }
      return;
    }

    const activeRecords = records
      .filter(r => isLocked(r))
      .sort((a, b) => Number(b.effectiveYear) - Number(a.effectiveYear));
    const currentActiveAmount = activeRecords.length ? Number(activeRecords[0].amount) : null;
    if (currentActiveAmount !== null && amount === currentActiveAmount) {
      const sameMsg = `不可填入與目前生效中相同的金額（${currentActiveAmount.toLocaleString('zh-Hant')} 元），請輸入其他金額。`;
      if (typeof alert === 'function') {
        await alert(sameMsg);
      } else {
        window.alert(sameMsg);
      }
      return;
    }

    if (modalMode === 'add' && hasNextYearSetting()) {
      if (typeof alert === 'function') {
        await alert(`只能設定下一次的聯誼金設定（${NEXT_YEAR} 年度已存在），請直接編輯或刪除現有設定。`);
      } else {
        window.alert(`只能設定下一次的聯誼金設定（${NEXT_YEAR} 年度已存在），請直接編輯或刪除現有設定。`);
      }
      return;
    }

    const confirmMsg = '確定明年度啟用新的聯誼金？待明年度執行之後就不能修改，只能檢視。';
    const ok = (typeof confirm === 'function') ? await confirm(confirmMsg) : window.confirm(confirmMsg);
    if (!ok) return;

    const manager = getCurrentUserName();
    const nowStr = getNowDisplay();

    if (modalMode === 'add') {
      records.push({
        id: `fee_${NEXT_YEAR}_${Date.now()}`,
        effectiveYear: NEXT_YEAR,
        manager,
        updatedAt: nowStr,
        editedAt: '',
        amount
      });
    } else if (modalMode === 'edit' && editingId) {
      const idx = records.findIndex(r => r.id === editingId);
      if (idx !== -1) {
        if (isLocked(records[idx])) {
          if (typeof alert === 'function') await alert('此設定已生效，無法修改。');
          return;
        }
        records[idx] = {
          ...records[idx],
          manager,
          editedAt: nowStr,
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

  const handleDelete = async (id) => {
    const item = records.find(r => r.id === id);
    if (!item) return;
    if (isLocked(item)) {
      if (typeof alert === 'function') await alert('過去設定已生效，無法刪除。');
      return;
    }

    const msg = `確定要刪除 ${item.effectiveYear} 年度的聯誼金設定（${Number(item.amount).toLocaleString('zh-Hant')} 元）嗎？`;
    const ok = (typeof confirm === 'function') ? await confirm(msg) : window.confirm(msg);
    if (!ok) return;

    records = records.filter(r => r.id !== id);
    saveRecords(records);
    renderTable();
    if (typeof toast === 'function') {
      toast('已刪除聯誼金設定');
    }
  };

  const init = () => {
    records = loadRecords();
    saveRecords(records);
    renderTable();

    $('btn-open-add-fee')?.addEventListener('click', () => {
      if (hasNextYearSetting()) {
        if (typeof toast === 'function') {
          toast(`只能設定下一次的聯誼金設定（${NEXT_YEAR} 年度已存在）`);
        }
        return;
      }
      openModal('add');
    });

    const handleRequestClose = async () => {
      if (modalMode === 'view') {
        closeModal();
        return;
      }
      const msg = '確定要關閉嗎？未儲存的變更將會遺失。';
      const ok = (typeof confirm === 'function')
        ? await confirm(msg, { title: '確認關閉', okText: '確定關閉' })
        : window.confirm(msg);
      if (ok) closeModal();
    };

    $('btn-fee-modal-close')?.addEventListener('click', handleRequestClose);
    $('btn-fee-modal-cancel')?.addEventListener('click', handleRequestClose);
    $('btn-fee-modal-save')?.addEventListener('click', handleSave);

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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
