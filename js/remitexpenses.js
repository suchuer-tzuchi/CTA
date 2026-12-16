document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, money, toast, alert: openAlertModal , escapeHtml } = window.CTA;
  const openConfirmModal = (message, okBtnClass = 'btn primary', okBtnText = '確定', onOk = null, title = '操作確認') =>
    window.CTA.confirm(message, { okClass: okBtnClass, okText: okBtnText, title }, onOk);

  let remitDatasets = {};
  let heqiOptions = [];
  let activeHeqiKey = '';
  let activeCategoryFilter = '全部';
  let selectedRemitIds = new Set();
  let currentDetailId = null;

  const dataReady = window.CTA.loadExpensesWorkflowState()
    .then(async json => {
      if (json && json.remitDatasets && typeof json.remitDatasets === 'object') {
        remitDatasets = json.remitDatasets;
        heqiOptions = await window.CTA.getUnifiedHeqiKeyOptions(Object.keys(remitDatasets));
        if (typeof window.CTA.syncRecordedFloorMs === 'function') {
          window.CTA.syncRecordedFloorMs(Object.values(remitDatasets).flat());
        }
      }
    })
    .catch(err => {
      console.error('讀取 json/expenses_data.json 失敗：', err);
      remitDatasets = {};
      heqiOptions = [];
    });

  const closeRemarkModal = () => $('remark-modal').classList.add('hidden');
  $('close-remark').addEventListener('click', closeRemarkModal);
  $('btn-remark-ok').addEventListener('click', closeRemarkModal);
  window.CTA.registerModalEsc('remark-modal', closeRemarkModal);

  const closeDetailModal = () => {
    $('detail-modal').classList.add('hidden');
    currentDetailId = null;
  };
  $('close-detail').addEventListener('click', closeDetailModal);
  $('btn-detail-close').addEventListener('click', closeDetailModal);
  window.CTA.registerModalEsc('detail-modal', closeDetailModal);

  // ==================== 和氣組別 Combo-box ====================
  const heqiInput = $('filter-heqi');
  const heqiCombo = window.CTA.createHeqiFilterCombo({
    getOptions: () => heqiOptions,
    beforeOpen: () => dataReady,
    onEnter: () => executeSearch()
  });

  // ==================== 列表與詳細彈窗渲染 ====================
  const resolveHeqiKey = (rawVal) => window.CTA.resolveOptionKey(rawVal, heqiOptions);

  const getApprovedRemitList = (heqiKey, categoryFilter = activeCategoryFilter) => {
    if (!heqiKey) return [];
    const approved = (remitDatasets[heqiKey] || []).filter(item => item.status === '待匯款');
    if (!categoryFilter || categoryFilter === '全部') return approved;
    return approved.filter(item => item.type === categoryFilter);
  };

  const checkAllCtrl = window.CTA.createTableCheckAll({
    tbodyId: 'remit-expense-tbody',
    checkAllId: 'check-all-remit',
    selectedSet: selectedRemitIds
  });
  const syncCheckAllState = checkAllCtrl.sync;

  const openDetailModal = (record) => {
    if (!record) return;
    currentDetailId = record.id;
    const parts = (activeHeqiKey || '').split(' ').filter(Boolean);
    const groupName = parts[0] || '';
    const groupCode = parts[1] || '';

    $('detail-modal-title').textContent = `支出管理 / 活動、聯誼金匯款作業 / ${record.type}明細（${record.name}）`;
    $('detail-modal-body').innerHTML = window.CTA.buildExpenseDetailHtml(record, {
      groupName,
      groupCode,
      defaultStatus: '待匯款'
    });

    $('detail-remit-date').value = $('remit-date').value || '';
    $('detail-remit-date').classList.remove('highlight-error');
    $('detail-modal').classList.remove('hidden');
  };

  let currentRemitRecords = [];
  const pager = window.CTA.createPagination({
    onChange: () => renderTable(currentRemitRecords)
  });

  const renderTable = (data) => {
    const tbody = $('remit-expense-tbody');
    const listFooter = $('list-footer');
    currentRemitRecords = window.CTA.sortByApplyDateDesc(data);

    if (currentRemitRecords.length === 0) {
      tbody.innerHTML = `<tr><td colspan="13" class="empty">查無符合條件的資料</td></tr>`;
      $('review-date-display').textContent = '—';
      $('total-amount-display').textContent = '0';
      listFooter.classList.add('hidden');
      $('top-remit-date-wrap').classList.add('hidden');
      pager.render(0, 1, 1);
      syncCheckAllState();
      return;
    }

    listFooter.classList.remove('hidden');
    $('top-remit-date-wrap').classList.remove('hidden');
    const reviewDates = currentRemitRecords.map(item => item.reviewDate || item.processDate).filter(Boolean).sort();
    $('review-date-display').textContent = reviewDates.length > 0 ? reviewDates[reviewDates.length - 1] : '—';
    const totalAmt = currentRemitRecords.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    $('total-amount-display').textContent = money(totalAmt);

    const { pageData, startIndex } = window.CTA.paginateList(currentRemitRecords, pager);

    tbody.innerHTML = pageData.map((item, idx) => {
      const isChecked = selectedRemitIds.has(item.id);
      return `
        <tr>
          <td class="center">${startIndex + idx + 1}</td>
          <td>${escapeHtml(item.name)}</td>
          <td>${escapeHtml(item.type)}</td>
          <td>${escapeHtml(item.applyDate)}</td>
          <td>${escapeHtml(item.processDate)}</td>
          <td>${item.member ? escapeHtml(item.member) : '<span class="blank">—</span>'}</td>
          <td>${item.charity ? escapeHtml(item.charity) : '<span class="blank">—</span>'}</td>
          <td>${item.relation ? escapeHtml(item.relation) : '<span class="blank">—</span>'}</td>
          <td class="center">${item.receiptCount != null ? item.receiptCount : 0}</td>
          <td class="center"><button type="button" class="btn small btn-remark" data-id="${item.id}">查看</button></td>
          <td class="num-col">${money(item.amount)}</td>
          <td class="center"><button type="button" class="btn primary small btn-detail" data-id="${item.id}">詳細</button></td>
          <td class="center"><input type="checkbox" class="submit-row-checkbox" data-id="${item.id}" aria-label="勾選匯款第 ${startIndex + idx + 1} 筆" ${isChecked ? 'checked' : ''}></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-remark').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const list = remitDatasets[activeHeqiKey] || [];
        const record = list.find(r => r.id === id);
        $('remark-modal-body').textContent = (record && record.remark) ? record.remark : '無備註內容';
        $('remark-modal').classList.remove('hidden');
      });
    });

    tbody.querySelectorAll('.btn-detail').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const list = remitDatasets[activeHeqiKey] || [];
        const record = list.find(r => r.id === id);
        if (record) openDetailModal(record);
      });
    });

    checkAllCtrl.bindRows();
  };

  // ==================== 查詢 / 清除 / 退件 / 完成匯款 ====================
  const executeSearch = async () => {
    const rawVal = cleanTrim(heqiInput.value);
    heqiInput.value = rawVal;
    if (!rawVal) {
      heqiInput.classList.add('highlight-error');
      heqiInput.focus();
      return;
    }

    const selectedCategory = $('filter-category').value || '全部';
    heqiCombo.close();
    $('table-loading').classList.remove('hidden');
    await dataReady;
    setTimeout(() => {
      selectedRemitIds.clear();
      pager.setPage(1);
      const matchedKey = resolveHeqiKey(rawVal);
      if (matchedKey) {
        activeHeqiKey = matchedKey;
        activeCategoryFilter = selectedCategory;
        heqiCombo.setValue(matchedKey);
        renderTable(getApprovedRemitList(matchedKey, activeCategoryFilter));
      } else {
        activeHeqiKey = '';
        activeCategoryFilter = selectedCategory;
        renderTable([]);
      }
      $('table-loading').classList.add('hidden');
    }, 220);
  };

  $('btn-search').addEventListener('click', executeSearch);

  $('btn-reset').addEventListener('click', () => {
    heqiCombo.setValue('');
    heqiInput.classList.remove('highlight-error');
    heqiCombo.close();
    $('filter-category').value = '全部';
    $('remit-date').value = '';
    $('remit-date').classList.remove('highlight-error');
    $('detail-remit-date').value = '';
    $('detail-remit-date').classList.remove('highlight-error');
    activeHeqiKey = '';
    activeCategoryFilter = '全部';
    selectedRemitIds.clear();
    currentRemitRecords = [];
    pager.setPage(1);
    pager.render(0, 1, 1);
    syncCheckAllState();
    $('review-date-display').textContent = '—';
    $('total-amount-display').textContent = '0';
    $('list-footer').classList.add('hidden');
    $('top-remit-date-wrap').classList.add('hidden');
    $('remit-expense-tbody').innerHTML = `<tr><td colspan="13" class="empty">請選擇條件搜尋</td></tr>`;
  });

  $('remit-date').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    $('detail-remit-date').value = e.target.value;
    $('detail-remit-date').classList.remove('highlight-error');
  });

  $('detail-remit-date').addEventListener('change', (e) => {
    e.target.classList.remove('highlight-error');
    $('remit-date').value = e.target.value;
    $('remit-date').classList.remove('highlight-error');
  });

  const processRemitAction = (targetItems, isCompleteRemit, dateInputEl = $('remit-date')) => {
    if (!targetItems || targetItems.length === 0) {
      openAlertModal('請先勾選要處理的請領單！');
      return;
    }

    const activeDateInput = dateInputEl || $('remit-date');
    const remitDateRaw = cleanTrim(activeDateInput.value);
    if (isCompleteRemit && !remitDateRaw) {
      activeDateInput.classList.add('highlight-error');
      activeDateInput.focus();
      openAlertModal('請輸入「匯款日期」！');
      return;
    }

    const count = targetItems.length;
    const totalBatchAmt = targetItems.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const slashDate = remitDateRaw.split('-').join('/');

    const msg = isCompleteRemit
      ? `請問確定完成匯款嗎？（已勾選 ${count} 筆）<br>匯款日期：${slashDate}，總金額：${money(totalBatchAmt)}<br>完成後狀態將轉為「已列帳」。`
      : `請問確定退件嗎？（已勾選 ${count} 筆）<br>表單將退回「待審核」。`;
    const btnClass = isCompleteRemit ? 'btn primary' : 'btn btn-reject';
    const btnText = isCompleteRemit ? '✓ 完成匯款' : '✕ 退件';
    const modalTitle = isCompleteRemit ? '確認完成匯款' : '確認退件';

    openConfirmModal(msg, btnClass, btnText, async () => {
      const remitAcc = isCompleteRemit && window.CTA.findRemitAccountByHeqi
        ? await window.CTA.findRemitAccountByHeqi(activeHeqiKey)
        : null;
      const bankNote = remitAcc
        ? `（撥入帳戶：${remitAcc.bankCode} ${remitAcc.bankName} ${window.CTA.maskAccountLast5(remitAcc.accountNumber)} 戶名：${remitAcc.accountName}）`
        : '';
      targetItems.forEach(item => {
        const nowRec = window.CTA.getNowMsRecord();
        if (isCompleteRemit) {
          item.status = '已列帳';
          item.remitDate = slashDate;
          item.ledgerDate = slashDate;
          item.remittedAtStr = nowRec.fullMs;
          item.remittedAtMs = nowRec.ms;
        } else {
          item.status = '待審核';
        }
        item.updatedAtStr = nowRec.fullMs;
        item.updatedAtMs = nowRec.ms;
        selectedRemitIds.delete(item.id);
        window.CTA.syncExpenseRecordAcrossWorkflow(activeHeqiKey, item, 'upsert');
      });
      closeDetailModal();
      renderTable(getApprovedRemitList(activeHeqiKey, activeCategoryFilter));
      toast(isCompleteRemit
        ? `已完成 ${count} 筆請領單匯款（匯款日：${slashDate}）${bankNote}，狀態轉為「已列帳」。`
        : `已退件 ${count} 筆請領單，退回「待審核」。`);
    }, modalTitle);
  };

  $('btn-complete-remit').addEventListener('click', () => {
    const list = activeHeqiKey ? getApprovedRemitList(activeHeqiKey, activeCategoryFilter) : [];
    const checkedItems = list.filter(item => selectedRemitIds.has(item.id));
    processRemitAction(checkedItems, true, $('remit-date'));
  });

  $('btn-reject-forms').addEventListener('click', () => {
    const list = activeHeqiKey ? getApprovedRemitList(activeHeqiKey, activeCategoryFilter) : [];
    const checkedItems = list.filter(item => selectedRemitIds.has(item.id));
    processRemitAction(checkedItems, false, $('remit-date'));
  });

  $('btn-detail-remit').addEventListener('click', () => {
    if (currentDetailId == null || !activeHeqiKey) return;
    const rec = (remitDatasets[activeHeqiKey] || []).find(r => r.id === currentDetailId && r.status === '待匯款');
    if (rec) processRemitAction([rec], true, $('detail-remit-date'));
  });

  $('btn-detail-reject').addEventListener('click', () => {
    if (currentDetailId == null || !activeHeqiKey) return;
    const rec = (remitDatasets[activeHeqiKey] || []).find(r => r.id === currentDetailId && r.status === '待匯款');
    if (rec) processRemitAction([rec], false, $('detail-remit-date'));
  });
});
