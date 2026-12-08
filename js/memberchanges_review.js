document.addEventListener("DOMContentLoaded", () => {
  const {
    $, cleanTrim, escapeHtml, escapeAttr,
    getTodayDates, getOperatorName,
    toast, alert: openAlertModal, confirm: openConfirmModal
  } = window.CTA;

  const WF = window.CTA.MemberChangesWorkflow;
  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  let wfState = null;
  let filteredRecords = [];
  let hasQueried = false;
  let selectedIds = new Set();
  let currentDetailId = null;

  const getHeqiList = () => {
    const set = new Set();
    if (wfState) {
      wfState.unitCatalog.forEach(u => { if (u.heqi) set.add(u.heqi); });
      wfState.applications.forEach(a => { if (a.heqi) set.add(a.heqi); });
    }
    return ['全部', ...Array.from(set).sort((a, b) => strokeCollator.compare(a, b))];
  };

  const heqiCombo = window.CTA.createComboSelect({
    inputId: 'filter-heqi',
    autoWidth: true,
    wrapId: 'heqi-combo-wrap',
    menuId: 'heqi-combo-menu',
    clearBtnId: 'btn-clear-heqi',
    toggleBtnId: 'btn-toggle-heqi',
    getOptions: () => getHeqiList(),
    beforeOpen: () => dataReady,
    emptyText: '無相符和氣',
    onEnter: () => applyFilters(true)
  });

  const pager = window.CTA.createPagination({
    onChange: () => renderTable()
  });

  const syncCheckAllState = () => {
    const checkAll = $('check-all-review');
    const listFooter = $('list-footer');
    const boxes = Array.from(document.querySelectorAll('#review-mc-tbody .submit-row-checkbox:not(:disabled)'));
    const hasReviewable = hasQueried && filteredRecords.some(r => r.status === '待審核');
    if (listFooter) {
      listFooter.classList.toggle('hidden', !hasReviewable);
    }
    if (!checkAll) return;
    if (boxes.length === 0) {
      checkAll.disabled = true;
      checkAll.checked = false;
      checkAll.indeterminate = false;
      return;
    }
    checkAll.disabled = false;
    const checkedCount = boxes.filter(cb => cb.checked).length;
    checkAll.checked = checkedCount === boxes.length;
    checkAll.indeterminate = checkedCount > 0 && checkedCount < boxes.length;
  };

  $('check-all-review').addEventListener('change', (e) => {
    const isChecked = e.target.checked;
    document.querySelectorAll('#review-mc-tbody .submit-row-checkbox:not(:disabled)').forEach(cb => {
      cb.checked = isChecked;
      const id = Number(cb.dataset.id);
      if (isChecked) selectedIds.add(id);
      else selectedIds.delete(id);
    });
    syncCheckAllState();
  });

  const formatUnitMovement = (row) => {
    if (row.changeType === '轉出' || row.changeType === '轉入') {
      const fromStr = WF.formatUnitFull(row.fromHeqi || row.heqi, row.fromXieli || row.xieli, row.unit);
      const toStr = WF.formatUnitFull(row.toHeqi || row.heqi, row.toXieli || row.xieli, row.unit);
      return `${fromStr} → ${toStr}`;
    }
    return WF.formatUnitFull(row.heqi, row.xieli, row.unit) || '—';
  };

  const applyFilters = (withSpinner = false) => {
    hasQueried = true;

    const run = () => {
      const yearVal = $('filter-year').value;
      const heqiRaw = cleanTrim($('filter-heqi').value);
      const heqiKw = (heqiRaw && heqiRaw !== '全部') ? heqiRaw.toLowerCase() : '';
      const unitVal = $('filter-unit').value;
      const typeVal = $('filter-type').value;
      const statusVal = $('filter-status').value;
      const kw = cleanTrim($('filter-keyword').value).toLowerCase();

      // Exclude unsent drafts ('新申請') from review queue unless viewing all
      const matched = (wfState ? wfState.applications : []).filter(r => {
        if (r.status === '新申請') return false;
        if (yearVal !== '全部' && String(r.year) !== yearVal) return false;
        if (heqiKw) {
          const allHeqi = `${r.heqi || ''} ${r.fromHeqi || ''} ${r.toHeqi || ''}`.toLowerCase();
          if (!allHeqi.includes(heqiKw)) return false;
        }
        if (unitVal !== '全部' && String(r.unit) !== unitVal) return false;
        if (typeVal !== '全部' && WF.getChangeCategory(r.changeType) !== typeVal) return false;
        if (statusVal !== '全部' && String(r.status) !== statusVal) return false;
        if (kw) {
          const hay = `${r.name || ''} ${r.code || ''} ${r.member || ''} ${r.charity || ''} ${r.detail || ''}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });

      filteredRecords = [...matched].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
      pager.setPage(1);
      renderTable();
    };

    if (withSpinner) {
      $('table-loading').classList.remove('hidden');
      setTimeout(() => {
        run();
        $('table-loading').classList.add('hidden');
      }, 160);
    } else {
      run();
    }
  };

  $('btn-search').addEventListener('click', () => applyFilters(true));
  $('filter-keyword').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyFilters(true);
    }
  });

  $('btn-reset').addEventListener('click', () => {
    $('filter-year').value = '2026';
    heqiCombo.setValue('全部');
    heqiCombo.close();
    $('filter-unit').value = '全部';
    $('filter-type').value = '全部';
    $('filter-status').value = '待審核';
    $('filter-keyword').value = '';
    hasQueried = false;
    filteredRecords = [];
    selectedIds.clear();
    pager.setPage(1);
    renderTable();
  });

  const renderTable = () => {
    const tbody = $('review-mc-tbody');
    if (!hasQueried) {
      tbody.innerHTML = '<tr><td colspan="11" class="empty">請選擇條件搜尋</td></tr>';
      pager.render(0, 1, 1);
      syncCheckAllState();
      return;
    }

    const list = Array.isArray(filteredRecords) ? filteredRecords : [];

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="11" class="empty">查無符合條件的異動單據</td></tr>';
      pager.render(0, 1, 1);
      syncCheckAllState();
      return;
    }

    const perPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(list.length / perPage));
    const currentPage = Math.min(Math.max(1, pager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * perPage;
    const pageData = list.slice(startIndex, startIndex + perPage);
    pager.render(list.length, totalPages, currentPage);

    tbody.innerHTML = pageData.map((row, idx) => {
      const canReview = row.status === '待審核';
      if (!canReview) selectedIds.delete(row.id);
      const isChecked = canReview && selectedIds.has(row.id);
      const badgeCls = WF.getBadgeClass(row.status);
      const changeDateStr = row.requestedDate || row.effectiveDate || row.applyDate || '';
      const reviewDateStr = row.reviewDate || '';
      return `
        <tr>
          <td class="center">${startIndex + idx + 1}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${escapeHtml(row.applyDate || '—')}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${changeDateStr ? escapeHtml(changeDateStr) : '<span class="blank">—</span>'}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${reviewDateStr ? escapeHtml(reviewDateStr) : '<span class="blank">—</span>'}</td>
          <td class="center">${WF.getChangeTypeBadgeHtml(row.changeType)}</td>
          <td style="font-weight: 600; color: #14264b;">${escapeHtml(row.name)}</td>
          <td>${row.member ? escapeHtml(row.member) : '<span class="blank">—</span>'}</td>
          <td>${row.charity ? escapeHtml(row.charity) : '<span class="blank">—</span>'}</td>
          <td class="center"><span class="status-badge ${badgeCls}">${escapeHtml(row.status)}</span></td>
          <td class="center"><button type="button" class="btn primary small btn-detail" data-id="${row.id}">詳細</button></td>
          <td class="center"><input type="checkbox" class="submit-row-checkbox" data-id="${row.id}" ${isChecked ? 'checked' : ''} ${canReview ? '' : 'disabled'}></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-detail').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const rec = wfState.applications.find(r => r.id === id);
        if (rec) openDetailModal(rec);
      });
    });

    tbody.querySelectorAll('.submit-row-checkbox').forEach(cb => {
      cb.addEventListener('change', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        if (e.currentTarget.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        syncCheckAllState();
      });
    });

    syncCheckAllState();
  };

  // ==================== 詳細審核彈窗 ====================
  const closeDetailModal = () => {
    $('detail-modal').classList.add('hidden');
    currentDetailId = null;
  };
  $('close-detail').addEventListener('click', closeDetailModal);
  $('btn-detail-close').addEventListener('click', closeDetailModal);
  window.CTA.registerModalEsc('detail-modal', closeDetailModal);

  const openDetailModal = (rec) => {
    if (!rec) return;
    currentDetailId = rec.id;
    const isPending = rec.status === '待審核';

    $('detail-modal-title').textContent = `資料異動審核作業｜${rec.changeType}明細（${rec.name}）`;
    const isTr = rec.changeType === '轉出' || rec.changeType === '轉入';
    const unitBlockHtml = isTr
      ? `
        <div class="claim-grid-4">
          <div class="claim-field" style="grid-column: span 2;">
            <label>轉出（原屬）合心和氣 - 互愛協力</label>
            <input type="text" class="claim-control" value="${escapeAttr(WF.formatUnitFull(rec.fromHeqi, rec.fromXieli, rec.unit))}" readonly>
          </div>
          <div class="claim-field" style="grid-column: span 2;">
            <label>轉入（目標）合心和氣 - 互愛協力</label>
            <input type="text" class="claim-control" value="${escapeAttr(WF.formatUnitFull(rec.toHeqi, rec.toXieli, rec.unit))}" readonly>
          </div>
        </div>
      `
      : `
        <div class="claim-field" style="margin-bottom: 14px;">
          <label>異動合心和氣 - 互愛協力</label>
          <input type="text" class="claim-control" value="${escapeAttr(WF.formatUnitFull(rec.heqi, rec.xieli, rec.unit))}" readonly>
        </div>
      `;

    $('detail-modal-body').innerHTML = `
      <div class="claim-grid-4">
        <div class="claim-field">
          <label>年度</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.year)}" readonly>
        </div>
        <div class="claim-field">
          <label>異動類別</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.changeType)}" readonly>
        </div>
        <div class="claim-field">
          <label>目前狀態</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.status)}" readonly>
        </div>
        <div class="claim-field">
          <label>異動日期</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.requestedDate || rec.effectiveDate || rec.applyDate || '—')}" readonly>
        </div>
      </div>
      <div class="claim-grid-4">
        <div class="claim-field">
          <label>姓名</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.name)}" readonly>
        </div>
        <div class="claim-field">
          <label>性別單位限制</label>
          <input type="text" class="claim-control" value="${rec.unit === '隊' ? '隊（男眾・隊轉隊）' : '組（女眾・組轉組）'}" readonly>
        </div>
        <div class="claim-field">
          <label>委員號</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.member || '—')}" readonly>
        </div>
        <div class="claim-field">
          <label>慈誠號</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.charity || '—')}" readonly>
        </div>
      </div>
      ${unitBlockHtml}
      <div class="claim-grid-4">
        <div class="claim-field">
          <label>申請人</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.applicant || '蘇2')}" readonly>
        </div>
        <div class="claim-field">
          <label>作業日期</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.applyDate || '—')}" readonly>
        </div>
        <div class="claim-field">
          <label>審核人</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.reviewer || '—')}" readonly>
        </div>
        <div class="claim-field">
          <label>審核日期</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.reviewDate || '—')}" readonly>
        </div>
      </div>
      <div class="claim-field" style="margin-bottom: 0;">
        <label>異動說明與備註</label>
        <input type="text" class="claim-control" value="${escapeAttr(rec.detail || '')}" readonly>
      </div>
    `;

    $('reject-input-wrap').classList.toggle('hidden', !isPending);
    $('btn-detail-approve').classList.toggle('hidden', !isPending);
    $('btn-detail-reject').classList.toggle('hidden', !isPending);
    $('modal-reject-reason').value = rec.rejectReason || '';
    $('modal-reject-reason').classList.remove('highlight-error');
    $('detail-modal').classList.remove('hidden');
  };

  const processReviewAction = (targetItems, isApprove, customRejectReason = '') => {
    if (!targetItems || targetItems.length === 0) {
      openAlertModal('請先勾選要審核的項目！');
      return;
    }

    const count = targetItems.length;
    const msg = isApprove
      ? `確定要核可已勾選的 ${count} 筆異動單嗎？`
      : `確定要不核可已勾選的 ${count} 筆異動單嗎？`;

    openConfirmModal(
      msg,
      {
        okClass: isApprove ? 'btn primary' : 'btn btn-reject',
        okText: '確定'
      },
      () => {
        const today = getTodayDates().slash;
        const reviewer = getOperatorName();
        targetItems.forEach(item => {
          item.reviewer = reviewer;
          item.reviewDate = today;
          if (isApprove) {
            item.status = '已核可';
            item.effectiveDate = today;
            item.year = today.slice(0, 4) || item.year;
            item.rejectReason = '';
            WF.applyApprovedChangeToDatabase(wfState, item);
          } else {
            item.status = '待修正';
            item.rejectReason = customRejectReason || '資料需修正，請確認後重新送審。';
          }
          selectedIds.delete(item.id);
        });

        WF.saveWorkflowState(wfState);
        closeDetailModal();
        applyFilters(false);
        toast(isApprove
          ? `已核可 ${count} 筆異動單。`
          : `已退回 ${count} 筆異動單。`);
      }
    );
  };

  $('btn-batch-approve').addEventListener('click', () => {
    const targets = filteredRecords.filter(r => r.status === '待審核' && selectedIds.has(r.id));
    processReviewAction(targets, true);
  });

  $('btn-batch-reject').addEventListener('click', () => {
    const targets = filteredRecords.filter(r => r.status === '待審核' && selectedIds.has(r.id));
    processReviewAction(targets, false, '資料需修正，請確認單位與異動說明後重送。');
  });

  $('btn-detail-approve').addEventListener('click', () => {
    if (currentDetailId == null) return;
    const rec = wfState.applications.find(r => r.id === currentDetailId && r.status === '待審核');
    if (rec) processReviewAction([rec], true);
  });

  $('btn-detail-reject').addEventListener('click', () => {
    if (currentDetailId == null) return;
    const rec = wfState.applications.find(r => r.id === currentDetailId && r.status === '待審核');
    if (!rec) return;
    const reason = cleanTrim($('modal-reject-reason').value);
    if (!reason) {
      $('modal-reject-reason').classList.add('highlight-error');
      openAlertModal('請填寫退回原因！', () => $('modal-reject-reason').focus());
      return;
    }
    processReviewAction([rec], false, reason);
  });

  const dataReady = WF.loadWorkflowState().then(state => {
    wfState = state;
    $('filter-year').value = '2026';
    heqiCombo.setValue('全部');
    hasQueried = false;
    filteredRecords = [];
    renderTable();
  });
});
