document.addEventListener("DOMContentLoaded", () => {
  const {
    $, cleanTrim, escapeHtml, escapeAttr,
    toHyphenDate, toSlashDate, getTodayDates, getOperatorName,
    toast, alert: openAlertModal, confirm: openConfirmModal
  } = window.CTA;

  const WF = window.CTA.MemberChangesWorkflow;
  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  let wfState = null;
  let filteredRecords = [];
  let hasQueried = false;
  let selectedRecordId = null;
  let selectedSubmitIds = new Set();
  let matchedPerson = null;
  let editorInitialSnapshot = '';

  const isTransferType = (t) => t === '轉出' || t === '轉入';

  const getSelectedChangeType = () => {
    const checked = document.querySelector('input[name="form-mc-type"]:checked');
    return checked ? checked.value : '新加入';
  };

  const setSelectedChangeType = (val) => {
    const radio = document.querySelector(`input[name="form-mc-type"][value="${val}"]`) ||
                  document.querySelector('input[name="form-mc-type"][value="新加入"]');
    if (radio) radio.checked = true;
  };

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
    const checkAll = $('check-all-submit');
    const submitBtn = $('btn-submit-apps');
    const boxes = Array.from(document.querySelectorAll('#mc-tbody .submit-row-checkbox:not(:disabled)'));
    if (checkAll) {
      if (boxes.length === 0) {
        checkAll.disabled = true;
        checkAll.checked = false;
        checkAll.indeterminate = false;
      } else {
        checkAll.disabled = false;
        const checkedCount = boxes.filter(cb => cb.checked).length;
        checkAll.checked = checkedCount === boxes.length;
        checkAll.indeterminate = checkedCount > 0 && checkedCount < boxes.length;
      }
    }
    if (submitBtn) {
      const hasAnySubmittable = hasQueried && filteredRecords.some(r => r.status === '新申請' || r.status === '待修正');
      submitBtn.classList.toggle('hidden', !hasAnySubmittable);
    }
  };

  $('check-all-submit').addEventListener('change', (e) => {
    const isChecked = e.target.checked;
    document.querySelectorAll('#mc-tbody .submit-row-checkbox:not(:disabled)').forEach(cb => {
      cb.checked = isChecked;
      const id = Number(cb.dataset.id);
      if (isChecked) selectedSubmitIds.add(id);
      else selectedSubmitIds.delete(id);
    });
    syncCheckAllState();
  });

  const sortRecordsDesc = (list) => {
    return [...list].sort((a, b) => {
      const ta = String(a.applyDate || a.effectiveDate || '').replace(/-/g, '/');
      const tb = String(b.applyDate || b.effectiveDate || '').replace(/-/g, '/');
      if (ta !== tb) return tb.localeCompare(ta);
      return Number(b.id || 0) - Number(a.id || 0);
    });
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

      const matched = (wfState ? wfState.applications : []).filter(r => {
        if (yearVal !== '全部' && String(r.year) !== yearVal) return false;
        if (heqiKw) {
          const allHeqi = `${r.heqi || ''} ${r.fromHeqi || ''} ${r.toHeqi || ''}`.toLowerCase();
          if (!allHeqi.includes(heqiKw)) return false;
        }
        if (unitVal !== '全部' && String(r.unit) !== unitVal) return false;
        if (typeVal !== '全部' && String(r.changeType) !== typeVal) return false;
        if (statusVal !== '全部' && String(r.status) !== statusVal) return false;
        if (kw) {
          const hay = `${r.name || ''} ${r.code || ''} ${r.member || ''} ${r.charity || ''} ${r.detail || ''}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });

      filteredRecords = sortRecordsDesc(matched);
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
    $('filter-status').value = '全部';
    $('filter-keyword').value = '';
    hasQueried = false;
    filteredRecords = [];
    selectedSubmitIds.clear();
    pager.setPage(1);
    renderTable();
  });

  const formatRowUnitDisplay = (row) => {
    if (row.changeType === '轉出') {
      const fromStr = WF.formatUnitFull(row.fromHeqi || row.heqi, row.fromXieli || row.xieli, row.unit);
      const toStr = WF.formatUnitFull(row.toHeqi, row.toXieli, row.unit);
      return toStr ? `${fromStr} → ${toStr}` : fromStr;
    }
    if (row.changeType === '轉入') {
      const fromStr = WF.formatUnitFull(row.fromHeqi, row.fromXieli, row.unit);
      const toStr = WF.formatUnitFull(row.toHeqi || row.heqi, row.toXieli || row.xieli, row.unit);
      return fromStr ? `${fromStr} → ${toStr}` : toStr;
    }
    return WF.formatUnitFull(row.heqi, row.xieli, row.unit) || '—';
  };

  const renderTable = () => {
    const tbody = $('mc-tbody');
    if (!hasQueried) {
      tbody.innerHTML = '<tr><td colspan="11" class="empty">請選擇條件搜尋</td></tr>';
      pager.render(0, 1, 1);
      syncCheckAllState();
      return;
    }

    const list = Array.isArray(filteredRecords) ? filteredRecords : [];
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="11" class="empty">查無符合條件的異動申請紀錄</td></tr>';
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
      const canSubmit = row.status === '新申請' || row.status === '待修正';
      if (!canSubmit) selectedSubmitIds.delete(row.id);
      const isChecked = canSubmit && selectedSubmitIds.has(row.id);
      const badgeCls = WF.getBadgeClass(row.status);
      const btnText = canSubmit ? '編輯' : '檢視';
      const btnCls = canSubmit ? 'btn primary small btn-edit-mc' : 'btn small btn-edit-mc';

      return `
        <tr data-id="${row.id}">
          <td class="center">${startIndex + idx + 1}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${escapeHtml(row.applyDate || '—')}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${escapeHtml(row.effectiveDate || '—')}</td>
          <td class="center">${WF.getChangeTypeBadgeHtml(row.changeType)}</td>
          <td>${escapeHtml(formatRowUnitDisplay(row))}</td>
          <td style="font-weight: 600; color: #14264b;">${escapeHtml(row.name)}</td>
          <td>${row.member ? escapeHtml(row.member) : '<span class="blank">—</span>'}</td>
          <td>${row.charity ? escapeHtml(row.charity) : '<span class="blank">—</span>'}</td>
          <td class="center"><span class="status-badge ${badgeCls}">${escapeHtml(row.status)}</span></td>
          <td class="center"><button type="button" class="${btnCls}" data-id="${row.id}">${btnText}</button></td>
          <td class="center"><input type="checkbox" class="submit-row-checkbox" data-id="${row.id}" ${isChecked ? 'checked' : ''} ${canSubmit ? '' : 'disabled title="已送審或已核可"'}></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-edit-mc').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        const target = wfState.applications.find(r => r.id === id);
        if (target) openFormForRecord(target);
      });
    });

    tbody.querySelectorAll('.submit-row-checkbox').forEach(cb => {
      cb.addEventListener('change', (e) => {
        const id = Number(e.currentTarget.dataset.id);
        if (e.currentTarget.checked) selectedSubmitIds.add(id);
        else selectedSubmitIds.delete(id);
        syncCheckAllState();
      });
    });

    syncCheckAllState();
  };

  // ==================== 批次送審 ====================
  $('btn-submit-apps').addEventListener('click', () => {
    const submittable = filteredRecords.filter(r => r.status === '新申請' || r.status === '待修正');
    if (submittable.length === 0) {
      openAlertModal('目前列表中無可送審的異動申請單！');
      return;
    }
    const checkedItems = submittable.filter(r => selectedSubmitIds.has(r.id));
    if (checkedItems.length === 0) {
      openAlertModal('請先勾選要送審的異動申請單！');
      return;
    }
    openConfirmModal(
      `確定要送審已勾選的 <strong>${checkedItems.length}</strong> 筆資料異動申請單嗎？<br>送審後將進入「異動作業」待審核。`,
      { title: '確認送審', okClass: 'btn primary', okText: '確認送審' },
      () => {
        const today = getTodayDates().slash;
        checkedItems.forEach(item => {
          item.status = '待審核';
          item.applyDate = item.applyDate || today;
          selectedSubmitIds.delete(item.id);
        });
        WF.saveWorkflowState(wfState);
        applyFilters(false);
        toast(`已送審 ${checkedItems.length} 筆異動申請單`);
      }
    );
  });

  // ==================== 隊轉隊、組轉組（性別單位限制）連動邏輯 ====================
  const populateCounterpartUnitOptions = (unitType, excludeKey = '', selectedKey = '') => {
    const sel = $('form-mc-counterpart-unit');
    if (!sel) return;
    if (!unitType || !wfState) {
      sel.innerHTML = '<option value="" selected disabled>請先查詢人員後選擇對應單位</option>';
      return;
    }
    const genderText = unitType === '隊' ? '男眾・隊轉隊' : '女眾・組轉組';
    const matchingUnits = wfState.unitCatalog.filter(u => u.unit === unitType && u.key !== excludeKey);
    sel.innerHTML = `<option value="" ${selectedKey ? '' : 'selected'} disabled>請選擇目標「${unitType}」（${genderText}）</option>` +
      matchingUnits.map(u => `<option value="${escapeAttr(u.key)}" ${u.key === selectedKey ? 'selected' : ''}>${escapeHtml(u.label)}</option>`).join('');
  };

  const syncFormTypeLayout = (selectedCounterpartKey = '') => {
    const cType = getSelectedChangeType();
    const cpGroup = $('counterpart-unit-group');
    const cpLabel = $('counterpart-unit-label');
    const curLabel = $('current-unit-label');

    if (isTransferType(cType)) {
      cpGroup.classList.remove('hidden');
      if (cType === '轉出') {
        curLabel.textContent = '轉出（原屬）合心和氣 - 互愛協力';
        cpLabel.innerHTML = '轉入（目標）合心和氣 - 互愛協力 <b>*</b>';
      } else {
        curLabel.textContent = '轉入（本單位）合心和氣 - 互愛協力';
        cpLabel.innerHTML = '轉出（原屬）合心和氣 - 互愛協力 <b>*</b>';
      }
      const unitType = matchedPerson ? matchedPerson.unitType : '';
      const curKey = matchedPerson ? `${matchedPerson.heqi}|${matchedPerson.xieli}|${matchedPerson.unitType}` : '';
      populateCounterpartUnitOptions(unitType, curKey, selectedCounterpartKey);
    } else {
      cpGroup.classList.add('hidden');
      curLabel.textContent = '所屬合心和氣 - 互愛協力';
    }
  };

  document.querySelectorAll('input[name="form-mc-type"]').forEach(radio => {
    radio.addEventListener('change', () => {
      $('form-mc-counterpart-unit').classList.remove('highlight-error');
      syncFormTypeLayout('');
    });
  });

  // ==================== 查詢法親並帶入資料 ====================
  const applyMatchedPerson = (person, searchedVal = '') => {
    if (!person) return;
    $('form-mc-code').classList.remove('highlight-error');
    const unitType = person.unitType || (person.charity ? '隊' : '組');
    const displayCode = (searchedVal && (searchedVal === person.member || searchedVal === person.charity))
      ? searchedVal
      : (unitType === '隊' ? (person.charity || person.member) : (person.member || person.charity));

    matchedPerson = {
      ...person,
      unitType,
      code: displayCode
    };

    $('form-mc-code').value = displayCode;
    $('form-mc-name').value = person.name || '';
    $('form-mc-dharma').value = person.dharmaName || '—';
    $('form-mc-unit').value = unitType === '隊' ? '隊（男眾・僅限轉隊）' : '組（女眾・僅限轉組）';
    $('form-mc-current-unit').value = WF.formatUnitFull(person.heqi, person.xieli, unitType);

    syncFormTypeLayout('');
    toast(`已查詢帶入：${person.name}（${WF.formatUnitFull(person.heqi, person.xieli, unitType)}）`);
  };

  const clearAutoFilledFields = () => {
    matchedPerson = null;
    $('form-mc-name').value = '';
    $('form-mc-dharma').value = '';
    $('form-mc-unit').value = '';
    $('form-mc-current-unit').value = '';
    populateCounterpartUnitOptions('', '', '');
  };

  const lookupMemberForChange = async () => {
    await dataReady;
    const rawKw = cleanTrim($('form-mc-code').value);
    const digitsOnly = rawKw.replace(/\D/g, '');
    const paddedKw = (digitsOnly && digitsOnly.length < 5) ? digitsOnly.padStart(5, '0') : rawKw;

    const normalizedDir = wfState.dbMembers.map(d => ({
      ...d,
      _rawMember: d.member,
      _rawCharity: d.charity,
      member: d.member ? d.member.padStart(5, '0') : '',
      charity: d.charity ? d.charity.padStart(5, '0') : ''
    }));

    const inputEl = $('form-mc-code');
    if (paddedKw && paddedKw !== rawKw) inputEl.value = paddedKw;

    window.CTA.lookupMemberByCode({
      inputEl,
      directory: normalizedDir,
      onMatched: (person, searchedVal) => {
        const restored = {
          ...person,
          member: person._rawMember || person.member,
          charity: person._rawCharity || person.charity
        };
        applyMatchedPerson(restored, restored.charity || restored.member || searchedVal);
      },
      onClear: clearAutoFilledFields
    });
  };

  $('btn-mc-lookup').addEventListener('click', lookupMemberForChange);
  $('form-mc-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      lookupMemberForChange();
    }
  });
  $('form-mc-code').addEventListener('input', () => {
    $('form-mc-code').classList.remove('highlight-error');
    clearAutoFilledFields();
  });

  ['form-mc-year', 'form-mc-counterpart-unit', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
    const el = $(fid);
    if (el) {
      el.addEventListener('input', () => el.classList.remove('highlight-error'));
      el.addEventListener('change', () => el.classList.remove('highlight-error'));
    }
  });

  // ==================== 列表模式 <-> 全幅表單模式切換 ====================
  const showListView = () => {
    selectedRecordId = null;
    $('form-view-container').classList.add('hidden');
    $('list-view-container').classList.remove('hidden');
    window.CTA.setBreadcrumbSubPath('申請編輯');
    editorInitialSnapshot = '';
    if (hasQueried) applyFilters(false);
    else renderTable();
  };

  const setFormReadOnlyState = (isReadOnly) => {
    document.querySelectorAll('input[name="form-mc-type"]').forEach(r => { r.disabled = isReadOnly; });
    ['form-mc-year', 'form-mc-code', 'form-mc-counterpart-unit', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
      const el = $(fid);
      if (el) el.disabled = isReadOnly;
    });
    $('btn-mc-lookup').disabled = isReadOnly;
    $('btn-save-mc').classList.toggle('hidden', isReadOnly);
    $('fellowship-lookup-notice').classList.toggle('hidden', isReadOnly);
  };

  const getEditorSnapshot = () => {
    if ($('form-view-container').classList.contains('hidden')) return '';
    return JSON.stringify({
      type: getSelectedChangeType(),
      year: $('form-mc-year').value,
      code: cleanTrim($('form-mc-code').value),
      name: cleanTrim($('form-mc-name').value),
      cpUnit: $('form-mc-counterpart-unit').value,
      time: $('form-mc-time').value,
      detail: cleanTrim($('form-mc-detail').value)
    });
  };

  const isEditorDirty = () => {
    if ($('form-view-container').classList.contains('hidden')) return false;
    return getEditorSnapshot() !== editorInitialSnapshot;
  };

  const openFormForCreate = () => {
    selectedRecordId = null;
    $('list-view-container').classList.add('hidden');
    $('form-view-container').classList.remove('hidden');
    window.CTA.setBreadcrumbSubPath('申請編輯', '新增異動單');

    setFormReadOnlyState(false);
    setSelectedChangeType('新加入');
    $('form-mc-apply-date').value = getTodayDates().hyphen;
    $('form-mc-creator').value = getOperatorName();
    $('form-mc-status').value = '新申請';
    $('form-mc-time').value = getTodayDates().hyphen;
    $('form-mc-year').value = '2026';
    $('form-mc-detail').value = '';
    $('form-mc-code').value = '';
    clearAutoFilledFields();
    syncFormTypeLayout('');

    $('reject-reason-banner').classList.add('hidden');
    $('btn-delete-mc').classList.add('hidden');
    $('btn-save-mc').textContent = '確認送出';

    ['form-mc-code', 'form-mc-counterpart-unit', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });

    editorInitialSnapshot = getEditorSnapshot();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openFormForRecord = (rec) => {
    if (!rec) return;
    selectedRecordId = rec.id;
    const isEditable = rec.status === '新申請' || rec.status === '待修正';

    $('list-view-container').classList.add('hidden');
    $('form-view-container').classList.remove('hidden');
    window.CTA.setBreadcrumbSubPath('申請編輯', isEditable ? '編輯異動單' : '檢視異動單');

    setSelectedChangeType(rec.changeType || '新加入');
    $('form-mc-apply-date').value = toHyphenDate(rec.applyDate || getTodayDates().hyphen);
    $('form-mc-creator').value = rec.applicant || getOperatorName();
    $('form-mc-status').value = rec.status || '新申請';
    $('form-mc-time').value = toHyphenDate(rec.effectiveDate || '');
    $('form-mc-year').value = rec.year || '2026';
    $('form-mc-detail').value = rec.detail || '';
    $('form-mc-code').value = rec.code || rec.member || rec.charity || '';
    $('form-mc-name').value = rec.name || '';
    $('form-mc-dharma').value = rec.dharmaName || '—';
    $('form-mc-unit').value = rec.unit === '隊' ? '隊（男眾・僅限轉隊）' : '組（女眾・僅限轉組）';

    const curH = rec.changeType === '轉入' ? (rec.toHeqi || rec.heqi) : (rec.fromHeqi || rec.heqi);
    const curX = rec.changeType === '轉入' ? (rec.toXieli || rec.xieli) : (rec.fromXieli || rec.xieli);
    $('form-mc-current-unit').value = WF.formatUnitFull(curH, curX, rec.unit);

    matchedPerson = {
      name: rec.name,
      dharmaName: rec.dharmaName || '—',
      member: rec.member || '',
      charity: rec.charity || '',
      unitType: rec.unit || '隊',
      heqi: curH,
      xieli: curX,
      code: rec.code || ''
    };

    const cpH = rec.changeType === '轉入' ? rec.fromHeqi : rec.toHeqi;
    const cpX = rec.changeType === '轉入' ? rec.fromXieli : rec.toXieli;
    const cpKey = (cpH && cpX) ? `${cpH}|${cpX}|${rec.unit}` : '';
    syncFormTypeLayout(cpKey);

    const rejBanner = $('reject-reason-banner');
    if (rec.status === '待修正' && rec.rejectReason) {
      $('reject-reason-text').textContent = rec.rejectReason;
      rejBanner.classList.remove('hidden');
    } else {
      rejBanner.classList.add('hidden');
    }

    setFormReadOnlyState(!isEditable);
    $('btn-delete-mc').classList.toggle('hidden', !isEditable);
    $('btn-save-mc').textContent = '儲存修改';

    ['form-mc-code', 'form-mc-counterpart-unit', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });

    editorInitialSnapshot = getEditorSnapshot();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  $('btn-switch-create-top').addEventListener('click', openFormForCreate);

  $('btn-leave-mc').addEventListener('click', () => {
    if (isEditorDirty()) {
      openConfirmModal(
        '你的資料尚未儲存，確定要離開嗎？',
        { title: '離開確認', okClass: 'btn primary', okText: '確定' },
        () => showListView()
      );
    } else {
      showListView();
    }
  });

  $('btn-delete-mc').addEventListener('click', () => {
    if (selectedRecordId == null) return;
    const target = wfState.applications.find(r => r.id === selectedRecordId);
    if (!target) {
      showListView();
      return;
    }
    openConfirmModal(
      `確定要刪除「<strong>【${escapeAttr(target.changeType)}】${escapeAttr(target.effectiveDate)} － ${escapeAttr(target.name)}</strong>」這筆異動申請單嗎？`,
      { title: '刪除確認', okClass: 'btn btn-danger-solid', okText: '刪除' },
      () => {
        wfState.applications = wfState.applications.filter(r => r.id !== selectedRecordId);
        selectedSubmitIds.delete(selectedRecordId);
        WF.saveWorkflowState(wfState);
        toast('已刪除該筆異動申請單');
        showListView();
      }
    );
  });

  $('btn-save-mc').addEventListener('click', () => {
    const cType = getSelectedChangeType();
    const yearVal = $('form-mc-year').value;
    const codeVal = cleanTrim($('form-mc-code').value);
    const cpKey = $('form-mc-counterpart-unit').value;
    const timeRaw = $('form-mc-time').value;
    const detailVal = cleanTrim($('form-mc-detail').value);

    let firstInvalid = null;
    if (!timeRaw) {
      $('form-mc-time').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('form-mc-time');
    }
    if (!detailVal) {
      $('form-mc-detail').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('form-mc-detail');
    }
    if (!codeVal || !matchedPerson || !matchedPerson.name) {
      $('form-mc-code').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('form-mc-code');
    }
    if (isTransferType(cType) && !cpKey) {
      $('form-mc-counterpart-unit').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('form-mc-counterpart-unit');
    }

    if (firstInvalid) {
      const msg = (!codeVal || !matchedPerson)
        ? '請先輸入「委員號」或「慈誠號」並點擊「查詢」帶入法親資料！'
        : (isTransferType(cType) && !cpKey)
          ? `請選擇對應的${cType === '轉出' ? '轉入' : '轉出'}單位（必須同為「${matchedPerson.unitType}」）！`
          : '請完整填寫必填欄位（生效日期、異動說明）！';
      openAlertModal(msg, () => firstInvalid.focus());
      return;
    }

    const slashDate = toSlashDate(timeRaw);
    const unit = matchedPerson.unitType;
    let fromHeqi = '', fromXieli = '', toHeqi = '', toXieli = '', mainHeqi = matchedPerson.heqi, mainXieli = matchedPerson.xieli;

    if (isTransferType(cType)) {
      const [cpH, cpX, cpU] = cpKey.split('|');
      if (cpU !== unit) {
        openAlertModal(`單位性別限制錯誤：僅允許「${unit}轉${unit}」！`);
        return;
      }
      if (cType === '轉出') {
        fromHeqi = matchedPerson.heqi;
        fromXieli = matchedPerson.xieli;
        toHeqi = cpH;
        toXieli = cpX;
        mainHeqi = fromHeqi;
        mainXieli = fromXieli;
      } else {
        fromHeqi = cpH;
        fromXieli = cpX;
        toHeqi = matchedPerson.heqi;
        toXieli = matchedPerson.xieli;
        mainHeqi = toHeqi;
        mainXieli = toXieli;
      }
    } else if (cType === '新加入') {
      toHeqi = matchedPerson.heqi;
      toXieli = matchedPerson.xieli;
    }

    const isCreate = selectedRecordId == null;
    const summaryUnit = isTransferType(cType)
      ? `${WF.formatUnitFull(fromHeqi, fromXieli, unit)} → ${WF.formatUnitFull(toHeqi, toXieli, unit)}`
      : WF.formatUnitFull(mainHeqi, mainXieli, unit);

    openConfirmModal(
      `確定要${isCreate ? '新增' : '儲存'}「<strong>【${escapeAttr(cType)}】${escapeAttr(matchedPerson.name)}</strong>」（${escapeAttr(summaryUnit)}）嗎？`,
      { title: '儲存確認', okClass: 'btn primary', okText: '確定' },
      () => {
        const today = getTodayDates().slash;
        if (isCreate) {
          const nextId = wfState.applications.reduce((m, r) => Math.max(m, Number(r.id || 0)), 9100) + 1;
          const newRec = {
            id: nextId,
            year: yearVal,
            changeType: cType,
            unit,
            heqi: mainHeqi,
            xieli: mainXieli,
            fromHeqi,
            fromXieli,
            toHeqi,
            toXieli,
            effectiveDate: slashDate,
            applyDate: today,
            reviewDate: '',
            name: matchedPerson.name,
            dharmaName: matchedPerson.dharmaName || '—',
            code: codeVal,
            member: matchedPerson.member || '',
            charity: matchedPerson.charity || '',
            detail: detailVal,
            status: '新申請',
            applicant: getOperatorName(),
            reviewer: '',
            rejectReason: ''
          };
          wfState.applications.unshift(newRec);
          WF.saveWorkflowState(wfState);
          hasQueried = true;
          toast('已建立異動申請單（新申請），可於列表勾選送審');
          showListView();
        } else {
          const target = wfState.applications.find(r => r.id === selectedRecordId);
          if (!target) {
            showListView();
            return;
          }
          Object.assign(target, {
            year: yearVal,
            changeType: cType,
            unit,
            heqi: mainHeqi,
            xieli: mainXieli,
            fromHeqi,
            fromXieli,
            toHeqi,
            toXieli,
            effectiveDate: slashDate,
            name: matchedPerson.name,
            dharmaName: matchedPerson.dharmaName || '—',
            code: codeVal,
            member: matchedPerson.member || '',
            charity: matchedPerson.charity || '',
            detail: detailVal
          });
          WF.saveWorkflowState(wfState);
          toast('已儲存異動申請單修改');
          showListView();
        }
      }
    );
  });

  window.CTA.bindFormLeaveGuard({ isActive: () => isEditorDirty() });

  const dataReady = WF.loadWorkflowState().then(state => {
    wfState = state;
    $('filter-year').value = '2026';
    heqiCombo.setValue('全部');
    hasQueried = false;
    filteredRecords = [];
    renderTable();
  });
});
