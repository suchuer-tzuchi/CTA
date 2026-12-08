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
  let matchedPerson = null;
  let editorInitialSnapshot = '';

  const isTeamTransferCategory = (t) => WF.getChangeCategory(t) === '組隊異動';

  const getSelectedChangeCategory = () => {
    const checked = document.querySelector('input[name="form-mc-type"]:checked');
    return checked ? checked.value : '組隊異動';
  };

  const setSelectedChangeCategory = (val) => {
    const cat = WF.getChangeCategory(val);
    const radio = document.querySelector(`input[name="form-mc-type"][value="${cat}"]`) ||
                  document.querySelector('input[name="form-mc-type"][value="組隊異動"]');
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
        if (typeVal !== '全部' && WF.getChangeCategory(r.changeType) !== typeVal) return false;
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
      tbody.innerHTML = '<tr><td colspan="10" class="empty">請選擇條件搜尋</td></tr>';
      pager.render(0, 1, 1);
      return;
    }

    const list = Array.isArray(filteredRecords) ? filteredRecords : [];
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="empty">查無符合條件的異動申請紀錄</td></tr>';
      pager.render(0, 1, 1);
      return;
    }

    const perPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(list.length / perPage));
    const currentPage = Math.min(Math.max(1, pager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * perPage;
    const pageData = list.slice(startIndex, startIndex + perPage);
    pager.render(list.length, totalPages, currentPage);

    tbody.innerHTML = pageData.map((row, idx) => {
      const canEdit = row.status === '待修正' || row.status === '新申請';
      const badgeCls = WF.getBadgeClass(row.status);
      const btnText = canEdit ? '編輯' : '檢視';
      const btnCls = canEdit ? 'btn primary small btn-edit-mc' : 'btn small btn-edit-mc';

      const changeDateStr = row.requestedDate || row.effectiveDate || row.applyDate || '';
      const reviewDateStr = row.reviewDate || '';
      return `
        <tr data-id="${row.id}">
          <td class="center">${startIndex + idx + 1}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${escapeHtml(row.applyDate || '—')}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${changeDateStr ? escapeHtml(changeDateStr) : '<span class="blank">—</span>'}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${reviewDateStr ? escapeHtml(reviewDateStr) : '<span class="blank">—</span>'}</td>
          <td class="center">${WF.getChangeTypeBadgeHtml(row.changeType)}</td>
          <td style="font-weight: 600; color: #14264b;">${escapeHtml(row.name)}</td>
          <td>${row.member ? escapeHtml(row.member) : '<span class="blank">—</span>'}</td>
          <td>${row.charity ? escapeHtml(row.charity) : '<span class="blank">—</span>'}</td>
          <td class="center"><span class="status-badge ${badgeCls}">${escapeHtml(row.status)}</span></td>
          <td class="center"><button type="button" class="${btnCls}" data-id="${row.id}">${btnText}</button></td>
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
  };

  // ==================== 隊轉隊、組轉組（性別單位限制）兩欄連動下拉邏輯 ====================
  const populateTargetXieliOptions = (unitType, targetHeqi, excludeKey = '', selectedXieli = '', isReadOnly = false) => {
    const xieliSel = $('form-mc-to-xieli');
    if (!xieliSel) return;
    if (!unitType || !wfState || !targetHeqi) {
      xieliSel.innerHTML = '<option value="" selected disabled>請選擇</option>';
      xieliSel.disabled = true;
      return;
    }
    const matchingXieli = wfState.unitCatalog
      .filter(u => u.unit === unitType && u.heqi === targetHeqi && u.key !== excludeKey)
      .map(u => u.xieli);
    const uniqueXieli = Array.from(new Set(matchingXieli));
    xieliSel.disabled = isReadOnly;
    xieliSel.innerHTML = `<option value="" ${selectedXieli ? '' : 'selected'} disabled>請選擇</option>` +
      uniqueXieli.map(x => `<option value="${escapeAttr(x)}" ${x === selectedXieli ? 'selected' : ''}>${escapeHtml(x)} (${escapeHtml(unitType)})</option>`).join('');
  };

  const populateCounterpartUnitOptions = (unitType, excludeKey = '', selectedKey = '', isReadOnly = false) => {
    const heqiSel = $('form-mc-to-heqi');
    const xieliSel = $('form-mc-to-xieli');
    if (!heqiSel || !xieliSel) return;
    if (!unitType || !wfState) {
      heqiSel.innerHTML = '<option value="" selected disabled>請選擇</option>';
      xieliSel.innerHTML = '<option value="" selected disabled>請選擇</option>';
      xieliSel.disabled = true;
      return;
    }
    const matchingUnits = wfState.unitCatalog.filter(u => u.unit === unitType && u.key !== excludeKey);
    const heqiList = Array.from(new Set(matchingUnits.map(u => u.heqi)));
    const [selH = '', selX = ''] = selectedKey ? selectedKey.split('|') : ['', ''];

    heqiSel.innerHTML = `<option value="" ${selH ? '' : 'selected'} disabled>請選擇</option>` +
      heqiList.map(h => `<option value="${escapeAttr(h)}" ${h === selH ? 'selected' : ''}>${escapeHtml(h)}</option>`).join('');

    populateTargetXieliOptions(unitType, selH, excludeKey, selX, isReadOnly);
  };

  const formatAliveLabel = (rawVal) => {
    const v = cleanTrim(rawVal);
    if (!v) return '';
    return v === '歿' ? '往生' : '健在';
  };

  const syncAliveTargetOptions = (currentAlive, preferredTarget = '') => {
    const aliveSel = $('form-mc-alive-status');
    if (!aliveSel) return;
    const cur = cleanTrim(currentAlive);
    if (cur === '歿') {
      aliveSel.innerHTML = '<option value="存" selected>健在</option>';
      aliveSel.value = '存';
    } else if (cur === '存') {
      aliveSel.innerHTML = '<option value="歿" selected>往生</option>';
      aliveSel.value = '歿';
    } else {
      const val = preferredTarget === '存' ? '存' : '歿';
      aliveSel.innerHTML = `
        <option value="歿" ${val === '歿' ? 'selected' : ''}>往生</option>
        <option value="存" ${val === '存' ? 'selected' : ''}>健在</option>
      `;
      aliveSel.value = val;
    }
  };

  const syncFormTypeLayout = (selectedCounterpartKey = '', isReadOnly = false) => {
    const category = getSelectedChangeCategory();
    const cpHeqiField = $('cp-heqi-field');
    const cpXieliField = $('cp-xieli-field');
    const curAliveField = $('current-alive-field');
    const aliveStatusField = $('alive-status-field');
    const curLabel = $('current-unit-label');

    if (category === '組隊異動') {
      if (cpHeqiField) cpHeqiField.classList.remove('hidden');
      if (cpXieliField) cpXieliField.classList.remove('hidden');
      if (curAliveField) curAliveField.classList.add('hidden');
      if (aliveStatusField) aliveStatusField.classList.add('hidden');
      curLabel.textContent = '轉出（原屬）合心和氣 - 互愛協力';
      const unitType = matchedPerson ? matchedPerson.unitType : '';
      const curKey = matchedPerson ? `${matchedPerson.heqi}|${matchedPerson.xieli}|${matchedPerson.unitType}` : '';
      populateCounterpartUnitOptions(unitType, curKey, selectedCounterpartKey, isReadOnly);
    } else {
      if (cpHeqiField) cpHeqiField.classList.add('hidden');
      if (cpXieliField) cpXieliField.classList.add('hidden');
      if (curAliveField) curAliveField.classList.remove('hidden');
      if (aliveStatusField) aliveStatusField.classList.remove('hidden');
      curLabel.textContent = '所屬合心和氣 - 互愛協力';
    }
  };

  $('form-mc-to-heqi').addEventListener('change', () => {
    $('form-mc-to-heqi').classList.remove('highlight-error');
    $('form-mc-to-xieli').classList.remove('highlight-error');
    const unitType = matchedPerson ? matchedPerson.unitType : '';
    const curKey = matchedPerson ? `${matchedPerson.heqi}|${matchedPerson.xieli}|${matchedPerson.unitType}` : '';
    populateTargetXieliOptions(unitType, $('form-mc-to-heqi').value, curKey, '', false);
  });

  document.querySelectorAll('input[name="form-mc-type"]').forEach(radio => {
    radio.addEventListener('change', () => {
      $('form-mc-to-heqi').classList.remove('highlight-error');
      $('form-mc-to-xieli').classList.remove('highlight-error');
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
    if ($('form-mc-current-alive')) $('form-mc-current-alive').value = formatAliveLabel(person.alive || '存');
    syncAliveTargetOptions(person.alive || '存');
    $('form-mc-current-unit').value = WF.formatUnitFull(person.heqi, person.xieli, unitType);

    syncFormTypeLayout('');
    toast(`已查詢帶入：${person.name}`);
  };

  const clearAutoFilledFields = () => {
    matchedPerson = null;
    $('form-mc-name').value = '';
    $('form-mc-dharma').value = '';
    if ($('form-mc-current-alive')) $('form-mc-current-alive').value = '';
    syncAliveTargetOptions('');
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

  ['form-mc-to-heqi', 'form-mc-to-xieli', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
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
    if ($('label-mc-team')) $('label-mc-team').classList.toggle('is-disabled', isReadOnly);
    if ($('label-mc-alive')) $('label-mc-alive').classList.toggle('is-disabled', isReadOnly);
    ['form-mc-code', 'form-mc-to-heqi', 'form-mc-to-xieli', 'form-mc-alive-status', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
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
      type: getSelectedChangeCategory(),
      code: cleanTrim($('form-mc-code').value),
      name: cleanTrim($('form-mc-name').value),
      cpHeqi: $('form-mc-to-heqi').value,
      cpXieli: $('form-mc-to-xieli').value,
      aliveStatus: $('form-mc-alive-status') ? $('form-mc-alive-status').value : '歿',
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
    setSelectedChangeCategory('組隊異動'); syncAliveTargetOptions('');
    $('form-mc-apply-date').value = getTodayDates().hyphen;
    $('form-mc-creator').value = getOperatorName();
    $('form-mc-status').value = '新申請';
    $('form-mc-time').value = getTodayDates().hyphen;
    $('form-mc-detail').value = '';
    $('form-mc-code').value = '';
    clearAutoFilledFields();
    syncFormTypeLayout('');

    $('reject-reason-banner').classList.add('hidden');
    $('btn-delete-mc').classList.add('hidden');
    $('btn-save-mc').textContent = '送審';

    ['form-mc-code', 'form-mc-to-heqi', 'form-mc-to-xieli', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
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

    setSelectedChangeCategory(rec.changeType || '組隊異動');
    syncAliveTargetOptions(rec.prevAlive || '', rec.aliveStatus || (rec.changeType === '存' ? '存' : '歿'));
    $('form-mc-apply-date').value = toHyphenDate(rec.applyDate || getTodayDates().hyphen);
    $('form-mc-creator').value = rec.applicant || getOperatorName();
    $('form-mc-status').value = rec.status || '待審核';
    $('form-mc-time').value = toHyphenDate(rec.requestedDate || rec.effectiveDate || '');
    $('form-mc-detail').value = rec.detail || '';
    $('form-mc-code').value = rec.code || rec.member || rec.charity || '';
    $('form-mc-name').value = rec.name || '';
    $('form-mc-dharma').value = rec.dharmaName || '—';
    if ($('form-mc-current-alive')) $('form-mc-current-alive').value = formatAliveLabel(rec.prevAlive || '存');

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
    syncFormTypeLayout(cpKey, !isEditable);

    const rejBanner = $('reject-reason-banner');
    if (rec.status === '待修正' && rec.rejectReason) {
      $('reject-reason-text').textContent = rec.rejectReason;
      rejBanner.classList.remove('hidden');
    } else {
      rejBanner.classList.add('hidden');
    }

    setFormReadOnlyState(!isEditable);
    $('btn-delete-mc').classList.toggle('hidden', !isEditable);
    $('btn-save-mc').textContent = '送審';

    ['form-mc-code', 'form-mc-to-heqi', 'form-mc-to-xieli', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
      $(fid).classList.remove('highlight-error');
    });

    editorInitialSnapshot = getEditorSnapshot();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  $('btn-switch-create-top').addEventListener('click', openFormForCreate);

  $('btn-leave-mc').addEventListener('click', () => {
    if (isEditorDirty()) {
      openConfirmModal('你的資料尚未儲存，確定要離開嗎？', '確定', () => showListView());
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
      '確定刪除異動單嗎？',
      '確認',
      () => {
        wfState.applications = wfState.applications.filter(r => r.id !== selectedRecordId);
        WF.saveWorkflowState(wfState);
        toast('已成功刪除異動單。');
        showListView();
      }
    );
  });

  $('btn-save-mc').addEventListener('click', () => {
    const category = getSelectedChangeCategory();
    const isTeamCat = category === '組隊異動';
    const aliveStatusVal = $('form-mc-alive-status') ? ($('form-mc-alive-status').value || '歿') : '歿';
    const cType = isTeamCat ? '轉出' : (aliveStatusVal === '存' ? '存' : '往生');
    const timeRaw = $('form-mc-time').value;
    const yearVal = (timeRaw && timeRaw.slice(0, 4)) || String(new Date().getFullYear());
    const codeVal = cleanTrim($('form-mc-code').value);
    const cpHeqi = $('form-mc-to-heqi').value;
    const cpXieli = $('form-mc-to-xieli').value;
    const cpKey = (cpHeqi && cpXieli && matchedPerson) ? `${cpHeqi}|${cpXieli}|${matchedPerson.unitType}` : '';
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
    if (isTeamCat && !cpHeqi) {
      $('form-mc-to-heqi').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('form-mc-to-heqi');
    }
    if (isTeamCat && cpHeqi && !cpXieli) {
      $('form-mc-to-xieli').classList.add('highlight-error');
      firstInvalid = firstInvalid || $('form-mc-to-xieli');
    }

    if (firstInvalid) {
      openAlertModal('欄位填寫不完整！', () => firstInvalid.focus());
      return;
    }

    const slashDate = toSlashDate(timeRaw);
    const unit = matchedPerson.unitType;
    let fromHeqi = '', fromXieli = '', toHeqi = '', toXieli = '', mainHeqi = matchedPerson.heqi, mainXieli = matchedPerson.xieli;

    if (isTeamCat) {
      const [cpH, cpX, cpU] = cpKey.split('|');
      if (cpU !== unit) {
        openAlertModal('轉入單位錯誤！');
        return;
      }
      fromHeqi = matchedPerson.heqi;
      fromXieli = matchedPerson.xieli;
      toHeqi = cpH;
      toXieli = cpX;
      mainHeqi = fromHeqi;
      mainXieli = fromXieli;
    }

    const isCreate = selectedRecordId == null;
    const today = getTodayDates().slash;

    if (isCreate) {
      const nextId = wfState.applications.reduce((m, r) => Math.max(m, Number(r.id || 0)), 9100) + 1;
      const newRec = {
        id: nextId,
        year: yearVal,
        changeCategory: category,
        changeType: cType,
        aliveStatus: isTeamCat ? '' : aliveStatusVal,
        prevAlive: matchedPerson.alive || '存',
        unit,
        heqi: mainHeqi,
        xieli: mainXieli,
        fromHeqi,
        fromXieli,
        toHeqi,
        toXieli,
        requestedDate: slashDate,
        effectiveDate: '',
        applyDate: today,
        reviewDate: '',
        name: matchedPerson.name,
        dharmaName: matchedPerson.dharmaName || '—',
        code: codeVal,
        member: matchedPerson.member || '',
        charity: matchedPerson.charity || '',
        detail: detailVal,
        status: '待審核',
        applicant: getOperatorName(),
        reviewer: '',
        rejectReason: ''
      };
      wfState.applications.unshift(newRec);
      WF.saveWorkflowState(wfState);
      hasQueried = true;
      toast('已成功送出異動單。');
      showListView();
    } else {
      const target = wfState.applications.find(r => r.id === selectedRecordId);
      if (!target) {
        showListView();
        return;
      }
      Object.assign(target, {
        year: yearVal,
        changeCategory: category,
        changeType: cType,
        aliveStatus: isTeamCat ? '' : aliveStatusVal,
        unit,
        heqi: mainHeqi,
        xieli: mainXieli,
        fromHeqi,
        fromXieli,
        toHeqi,
        toXieli,
        requestedDate: slashDate,
        effectiveDate: target.status === '已核可' ? slashDate : '',
        name: matchedPerson.name,
        dharmaName: matchedPerson.dharmaName || '—',
        code: codeVal,
        member: matchedPerson.member || '',
        charity: matchedPerson.charity || '',
        detail: detailVal,
        status: target.status === '已核可' ? '已核可' : '待審核',
        rejectReason: ''
      });
      WF.saveWorkflowState(wfState);
      toast('已成功儲存異動單。');
      showListView();
    }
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
