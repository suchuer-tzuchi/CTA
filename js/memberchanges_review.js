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
      const typeVal = $('filter-type').value;
      const kw = cleanTrim($('filter-keyword').value).toLowerCase();

      // 異動作業全部即為【待審核】列表
      const matched = (wfState ? wfState.applications : []).filter(r => {
        if (String(r.status) !== '待審核' || WF.getChangeCategory(r.changeType) === '其他異動') return false;
        if (yearVal !== '全部' && String(r.year) !== yearVal) return false;
        if (typeVal !== '全部' && WF.getChangeCategory(r.changeType) !== typeVal) return false;
        if (kw) {
          const hay = `${r.name || ''} ${r.code || ''} ${r.member || ''} ${r.charity || ''} ${r.detail || ''}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });

      filteredRecords = [...matched].sort((a, b) => {
        const pa = String(a.applyDate || '').trim().replace(/-/g, '/');
        const pb = String(b.applyDate || '').trim().replace(/-/g, '/');
        if (pa !== pb) {
          if (!pa) return 1;
          if (!pb) return -1;
          return pb.localeCompare(pa);
        }
        return Number(b.id || 0) - Number(a.id || 0);
      });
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
    $('filter-type').value = '全部';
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
      const applyInputDateStr = row.requestedDate || row.effectiveDate || row.applyDate || '';
      const reviewDateStr = row.reviewDate || '';
      return `
        <tr>
          <td class="center">${startIndex + idx + 1}</td>
          <td style="font-weight: 600; color: #14264b;">${escapeHtml(row.name)}</td>
          <td class="center">${WF.getChangeTypeBadgeHtml(WF.getChangeCategory(row.changeType) === '組隊異動' ? '轉出' : row.changeType)}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${applyInputDateStr ? escapeHtml(applyInputDateStr) : '<span class="blank">—</span>'}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${escapeHtml(row.applyDate || '—')}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${reviewDateStr ? escapeHtml(reviewDateStr) : '<span class="blank">—</span>'}</td>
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
    const category = WF.getChangeCategory(rec.changeType);
    const isTeamCat = category === '組隊異動';

    $('detail-modal-title').textContent = `資料異動審核作業｜${isTeamCat ? '轉出' : rec.changeType}明細（${rec.name}）`;

    const curH = rec.changeType === '轉入' ? (rec.toHeqi || rec.heqi) : (rec.fromHeqi || rec.heqi);
    const curX = rec.changeType === '轉入' ? (rec.toXieli || rec.xieli) : (rec.fromXieli || rec.xieli);
    const curUnitDisplay = WF.formatUnitFull(curH, curX, rec.unit) || '—';

    const targetHeqiDisplay = rec.toHeqi || '—';
    const targetXieliDisplay = rec.toXieli ? `${rec.toXieli} (${rec.unit || '隊'})` : '—';

    const prevAliveLabel = (cleanTrim(rec.prevAlive) === '歿') ? '往生' : '健在';
    const nextAliveVal = cleanTrim(rec.aliveStatus) || (cleanTrim(rec.changeType) === '存' ? '存' : '歿');
    const nextAliveLabel = (nextAliveVal === '存') ? '健在' : '往生';

    const memberRowHtml = isTeamCat
      ? `
        <div class="claim-grid-6 u-s-1015cafb">
          <div class="claim-field">
            <label>姓名</label>
            <input type="text" class="claim-control" value="${escapeAttr(rec.name || '')}" readonly>
          </div>
          <div class="claim-field">
            <label>法號</label>
            <input type="text" class="claim-control" value="${escapeAttr(rec.dharmaName || '—')}" readonly>
          </div>
          <div class="claim-field" style="grid-column: span 2;">
            <label>轉出（原屬）合心和氣 - 互愛協力</label>
            <input type="text" class="claim-control" value="${escapeAttr(curUnitDisplay)}" readonly>
          </div>
          <div class="claim-field">
            <label>轉入合心和氣</label>
            <input type="text" class="claim-control" value="${escapeAttr(targetHeqiDisplay)}" readonly>
          </div>
          <div class="claim-field">
            <label>轉入互愛協力</label>
            <input type="text" class="claim-control" value="${escapeAttr(targetXieliDisplay)}" readonly>
          </div>
        </div>
      `
      : `
        <div class="claim-grid-6 u-s-1015cafb">
          <div class="claim-field">
            <label>姓名</label>
            <input type="text" class="claim-control" value="${escapeAttr(rec.name || '')}" readonly>
          </div>
          <div class="claim-field">
            <label>法號</label>
            <input type="text" class="claim-control" value="${escapeAttr(rec.dharmaName || '—')}" readonly>
          </div>
          <div class="claim-field" style="grid-column: span 2;">
            <label>所屬合心和氣 - 互愛協力</label>
            <input type="text" class="claim-control" value="${escapeAttr(curUnitDisplay)}" readonly>
          </div>
          <div class="claim-field">
            <label>目前狀態（健在 / 往生）</label>
            <input type="text" class="claim-control" value="${escapeAttr(prevAliveLabel)}" readonly>
          </div>
          <div class="claim-field">
            <label>異動後狀態</label>
            <input type="text" class="claim-control" value="${escapeAttr(nextAliveLabel)}" readonly>
          </div>
        </div>
      `;

    $('detail-modal-body').innerHTML = `
      <div class="claim-category-bar">
        <span class="claim-category-label">異動類別：</span>
        <div class="choice claim-category-choice u-s-8a6cbcdf">
          <label class="is-disabled"><input type="radio" name="review-detail-mc-type" value="組隊異動" ${category === '組隊異動' ? 'checked' : ''} disabled>組隊異動</label>
          <label class="is-disabled"><input type="radio" name="review-detail-mc-type" value="存歿異動" ${category === '存歿異動' ? 'checked' : ''} disabled>存歿異動</label>
          <label class="is-disabled"><input type="radio" name="review-detail-mc-type" value="其他異動" ${category === '其他異動' ? 'checked' : ''} disabled>其他異動</label>
        </div>
      </div>

      <div class="claim-grid-4">
        <div class="claim-field">
          <label>作業日期</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.applyDate || '—')}" readonly>
        </div>
        <div class="claim-field">
          <label>填表人</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.applicant || '蘇2')}" readonly>
        </div>
        <div class="claim-field">
          <label>目前狀態</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.status || '待審核')}" readonly>
        </div>
        <div class="claim-field">
          <label>申請日</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.requestedDate || rec.effectiveDate || rec.applyDate || '—')}" readonly>
        </div>
      </div>

      <div class="fellowship-lookup-row">
        <div class="claim-field">
          <label>委員號 / 慈誠號</label>
          <input type="text" class="claim-control" value="${escapeAttr(rec.code || rec.member || rec.charity || '—')}" readonly>
        </div>
      </div>

      ${memberRowHtml}

      <div class="claim-field u-s-96ff2721" style="margin-top: 14px; margin-bottom: 0;">
        <label>備註</label>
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
        const nowDates = getTodayDates();
        const today = nowDates.slash;
        const rejectTimestamp = nowDates.display;
        const reviewer = getOperatorName();
        targetItems.forEach(item => {
          item.reviewer = reviewer;
          if (isApprove) {
            const actualChangeDate = item.requestedDate || item.effectiveDate || today;
            item.reviewDate = today;
            item.status = '已核可';
            item.requestedDate = actualChangeDate;
            item.effectiveDate = actualChangeDate;
            item.year = actualChangeDate.slice(0, 4) || item.year;
            item.rejectReason = '';
            item.rejectTime = '';
            WF.applyApprovedChangeToDatabase(wfState, item);
          } else {
            item.reviewDate = '';
            item.status = '待修正';
            item.rejectReason = customRejectReason || '資料需修正，請確認後重新送審。';
            item.rejectTime = rejectTimestamp;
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

  const openBatchRejectModal = (targets) => {
    if (!targets || targets.length === 0) {
      openAlertModal('請先勾選要審核的項目！');
      return;
    }
    let modal = $('batch-reject-modal');
    if (!modal) {
      document.body.insertAdjacentHTML('beforeend', `
        <div class="overlay hidden u-s-f1715561" id="batch-reject-modal" role="dialog" aria-modal="true" aria-labelledby="batch-reject-title">
          <div class="modal dialog-modal" style="width: min(460px, 100%);">
            <div class="modal-head dialog-head">
              <h2 id="batch-reject-title">不核可退回說明</h2>
              <button type="button" class="x" id="close-batch-reject" aria-label="關閉">&times;</button>
            </div>
            <div class="modal-body dialog-body">
              <p id="batch-reject-desc" style="margin: 0 0 12px 0;"></p>
              <div class="claim-field">
                <label for="batch-reject-input">不核可說明 <b>*</b></label>
                <input type="text" id="batch-reject-input" class="claim-control" placeholder="請輸入不核可說明 / 退回原因...">
              </div>
            </div>
            <div class="modal-foot dialog-foot">
              <button type="button" class="btn btn-reject" id="btn-batch-reject-confirm">確定不核可</button>
              <button type="button" class="btn" id="btn-batch-reject-cancel">取消</button>
            </div>
          </div>
        </div>
      `);
      modal = $('batch-reject-modal');
      const closeBatchModal = () => modal.classList.add('hidden');
      $('close-batch-reject').addEventListener('click', closeBatchModal);
      $('btn-batch-reject-cancel').addEventListener('click', closeBatchModal);
      $('batch-reject-input').addEventListener('input', () => $('batch-reject-input').classList.remove('highlight-error'));
      window.CTA.registerModalEsc('batch-reject-modal', closeBatchModal);
    }
    $('batch-reject-desc').textContent = `已勾選 ${targets.length} 筆異動單，請填寫不核可說明：`;
    const inp = $('batch-reject-input');
    inp.value = '';
    inp.classList.remove('highlight-error');
    const confirmBtn = $('btn-batch-reject-confirm');
    const freshBtn = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(freshBtn, confirmBtn);
    freshBtn.addEventListener('click', () => {
      const reason = cleanTrim(inp.value);
      if (!reason) {
        inp.classList.add('highlight-error');
        openAlertModal('請填寫不核可說明！', () => inp.focus());
        return;
      }
      modal.classList.add('hidden');
      const nowDates = getTodayDates();
      const rejectTimestamp = nowDates.display;
      const reviewer = getOperatorName();
      targets.forEach(item => {
        item.reviewer = reviewer;
        item.reviewDate = '';
        item.status = '待修正';
        item.rejectReason = reason;
        item.rejectTime = rejectTimestamp;
        selectedIds.delete(item.id);
      });
      WF.saveWorkflowState(wfState);
      applyFilters(false);
      toast(`已退回 ${targets.length} 筆異動單。`);
    });
    modal.classList.remove('hidden');
    setTimeout(() => inp.focus(), 0);
  };

  $('btn-batch-reject').addEventListener('click', () => {
    const targets = filteredRecords.filter(r => r.status === '待審核' && selectedIds.has(r.id));
    openBatchRejectModal(targets);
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
      openAlertModal('請填寫不核可說明！', () => $('modal-reject-reason').focus());
      return;
    }
    processReviewAction([rec], false, reason);
  });

  const dataReady = WF.loadWorkflowState().then(state => {
    wfState = state;
    $('filter-year').value = '2026';
    hasQueried = false;
    filteredRecords = [];
    renderTable();
  });
});
