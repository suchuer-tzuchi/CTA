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

  const pager = window.CTA.createPagination({
    onChange: () => renderTable()
  });

  const sortRecordsDesc = (list) => {
    return [...list].sort((a, b) => {
      const ta = String(a.applyDate || '').trim().replace(/-/g, '/');
      const tb = String(b.applyDate || '').trim().replace(/-/g, '/');
      if (ta !== tb) {
        if (!ta) return 1;
        if (!tb) return -1;
        return tb.localeCompare(ta);
      }
      return Number(b.id || 0) - Number(a.id || 0);
    });
  };

  const applyFilters = (withSpinner = false) => {
    hasQueried = true;
    const run = () => {
      const yearVal = $('filter-year').value;
      const typeVal = $('filter-type').value;
      const statusVal = $('filter-status').value;
      const kw = cleanTrim($('filter-keyword').value).toLowerCase();

      const matched = (wfState ? wfState.applications : []).filter(r => {
        if (yearVal !== '全部' && String(r.year) !== yearVal) return false;
        if (typeVal !== '全部' && WF.getChangeCategory(r.changeType) !== typeVal) return false;
        if (statusVal !== '全部' && String(r.status) !== statusVal) return false;
        if (kw) {
          const unitTxt = WF.formatUnitFull(r.heqi, r.xieli, r.unit);
          const hay = `${r.name || ''} ${unitTxt} ${r.code || ''} ${r.member || ''} ${r.charity || ''} ${r.detail || ''}`.toLowerCase();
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
    $('filter-year').value = '全部';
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

      const applyInputDateStr = row.requestedDate || row.effectiveDate || row.applyDate || '';
      const reviewDateStr = (row.status === '待修正') ? '' : (row.reviewDate || '');
      const isOtherRow = WF.getChangeCategory(row.changeType) === '其他異動';
      const primaryDisplay = isOtherRow
        ? (WF.formatUnitFull(row.heqi, row.xieli, row.unit) || '')
        : (row.name || '');
      return `
        <tr data-id="${row.id}">
          <td class="center">${startIndex + idx + 1}</td>
          <td class="u-s-9d74ecf8">${primaryDisplay ? escapeHtml(primaryDisplay) : '<span class="blank">—</span>'}</td>
          <td class="center">${WF.getChangeTypeBadgeHtml(WF.getChangeCategory(row.changeType) === '組隊異動' ? '轉出' : row.changeType)}</td>
          <td class="center u-s-1a9c4f6b">${applyInputDateStr ? escapeHtml(applyInputDateStr) : '<span class="blank">—</span>'}</td>
          <td class="center u-s-1a9c4f6b">${escapeHtml(row.applyDate || '—')}</td>
          <td class="center u-s-1a9c4f6b">${reviewDateStr ? escapeHtml(reviewDateStr) : '<span class="blank">—</span>'}</td>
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

  const formatInactiveLabel = (personOrStatus) => {
    if (!personOrStatus) return '';
    if (typeof personOrStatus === 'object') {
      return window.CTA.isMemberInactive(personOrStatus) ? '停用' : '正常';
    }
    const v = cleanTrim(personOrStatus);
    if (!v) return '';
    return v === '停用' ? '停用' : '正常';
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

  const syncInactiveTargetOptions = (currentStatus, preferredTarget = '') => {
    const inactSel = $('form-mc-inactive-status');
    if (!inactSel) return;
    const cur = cleanTrim(currentStatus);
    if (cur === '停用') {
      inactSel.innerHTML = '<option value="正常" selected>正常</option>';
      inactSel.value = '正常';
    } else if (cur === '正常') {
      inactSel.innerHTML = '<option value="停用" selected>停用</option>';
      inactSel.value = '停用';
    } else {
      const val = preferredTarget === '正常' ? '正常' : '停用';
      inactSel.innerHTML = `
        <option value="停用" ${val === '停用' ? 'selected' : ''}>停用</option>
        <option value="正常" ${val === '正常' ? 'selected' : ''}>正常</option>
      `;
      inactSel.value = val;
    }
  };

  const populateOtherUnitOptions = (selectedHeqi = '', selectedXieli = '', selectedUnit = '隊', isReadOnly = false) => {
    const heqiSel = $('form-mc-other-heqi');
    const xieliSel = $('form-mc-other-xieli');
    const unitSel = $('form-mc-other-unit');
    if (!heqiSel || !xieliSel || !unitSel) return;

    const uVal = selectedUnit === '組' ? '組' : '隊';
    unitSel.value = uVal;
    unitSel.disabled = isReadOnly;

    const units = wfState ? wfState.unitCatalog.filter(u => u.unit === uVal) : [];
    const heqiList = Array.from(new Set(units.map(u => u.heqi)));
    heqiSel.disabled = isReadOnly;
    heqiSel.innerHTML = `<option value="" ${selectedHeqi ? '' : 'selected'} disabled>請選擇</option>` +
      heqiList.map(h => `<option value="${escapeAttr(h)}" ${h === selectedHeqi ? 'selected' : ''}>${escapeHtml(h)}</option>`).join('');

    if (!selectedHeqi) {
      xieliSel.innerHTML = '<option value="" selected disabled>請選擇</option>';
      xieliSel.disabled = true;
      return;
    }
    const xieliList = Array.from(new Set(units.filter(u => u.heqi === selectedHeqi).map(u => u.xieli)));
    xieliSel.disabled = isReadOnly;
    xieliSel.innerHTML = `<option value="" ${selectedXieli ? '' : 'selected'} disabled>請選擇</option>` +
      xieliList.map(x => `<option value="${escapeAttr(x)}" ${x === selectedXieli ? 'selected' : ''}>${escapeHtml(x)}</option>`).join('');
  };

  if ($('form-mc-other-heqi')) {
    $('form-mc-other-heqi').addEventListener('change', () => {
      $('form-mc-other-heqi').classList.remove('highlight-error');
      $('form-mc-other-xieli').classList.remove('highlight-error');
      populateOtherUnitOptions($('form-mc-other-heqi').value, '', $('form-mc-other-unit').value, false);
    });
  }
  if ($('form-mc-other-unit')) {
    $('form-mc-other-unit').addEventListener('change', () => {
      $('form-mc-other-heqi').classList.remove('highlight-error');
      $('form-mc-other-xieli').classList.remove('highlight-error');
      const curHeqi = $('form-mc-other-heqi').value;
      const curXieli = $('form-mc-other-xieli').value;
      populateOtherUnitOptions(curHeqi, curXieli, $('form-mc-other-unit').value, false);
    });
  }

  const syncFormTypeLayout = (selectedCounterpartKey = '', isReadOnly = false) => {
    const category = getSelectedChangeCategory();
    const isOther = category === '其他異動';
    const isTeam = category === '組隊異動';
    const isAlive = category === '存歿異動';
    const isInactiveCat = category === '停用異動';
    const cpHeqiField = $('cp-heqi-field');
    const cpXieliField = $('cp-xieli-field');
    const curAliveField = $('current-alive-field');
    const aliveStatusField = $('alive-status-field');
    const curInactiveField = $('current-inactive-field');
    const inactiveStatusField = $('inactive-status-field');
    const curLabel = $('current-unit-label');
    const otherFields = $('other-change-fields');
    const lookupNotice = $('fellowship-lookup-notice');
    const lookupRow = $('mc-lookup-row');
    const memberGrid = $('mc-member-grid');
    const saveBtn = $('btn-save-mc');

    if (otherFields) otherFields.classList.toggle('hidden', !isOther);
    if (lookupRow) lookupRow.classList.toggle('hidden', isOther);
    if (memberGrid) memberGrid.classList.toggle('hidden', isOther);
    if (lookupNotice) lookupNotice.classList.toggle('hidden', isOther || isReadOnly);
    if (saveBtn) saveBtn.textContent = isOther ? '送出' : '送審';

    if (isOther) {
      const [oH = '', oX = '', oU = '隊'] = selectedCounterpartKey ? selectedCounterpartKey.split('|') : ['', '', '隊'];
      populateOtherUnitOptions(oH, oX, oU, isReadOnly);
      return;
    }

    if (cpHeqiField) cpHeqiField.classList.toggle('hidden', !isTeam);
    if (cpXieliField) cpXieliField.classList.toggle('hidden', !isTeam);
    if (curAliveField) curAliveField.classList.toggle('hidden', !isAlive);
    if (aliveStatusField) aliveStatusField.classList.toggle('hidden', !isAlive);
    if (curInactiveField) curInactiveField.classList.toggle('hidden', !isInactiveCat);
    if (inactiveStatusField) inactiveStatusField.classList.toggle('hidden', !isInactiveCat);

    if (isTeam) {
      curLabel.textContent = '轉出（原屬）合心和氣 - 互愛協力';
      const unitType = matchedPerson ? matchedPerson.unitType : '';
      const curKey = matchedPerson ? `${matchedPerson.heqi}|${matchedPerson.xieli}|${matchedPerson.unitType}` : '';
      populateCounterpartUnitOptions(unitType, curKey, selectedCounterpartKey, isReadOnly);
    } else {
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
      const currentCat = getSelectedChangeCategory();
      if (matchedPerson && cleanTrim(matchedPerson.alive) === '歿' && currentCat !== '存歿異動') {
        const pName = matchedPerson.name;
        clearAutoFilledFields();
        $('form-mc-code').classList.add('highlight-error');
        syncFormTypeLayout('');
        openAlertModal(
          `「${pName}」已往生，不可申請【${currentCat}】！`,
          () => $('form-mc-code').focus()
        );
        return;
      }
      if (matchedPerson) {
        const conflictApp = findActiveApplicationForPerson(matchedPerson, currentCat, selectedRecordId);
        if (conflictApp) {
          const pName = matchedPerson.name;
          clearAutoFilledFields();
          $('form-mc-code').classList.add('highlight-error');
          syncFormTypeLayout('');
          openAlertModal(
            `「${pName}」尚進行【${currentCat}】，無法重複申請異動！`,
            () => $('form-mc-code').focus()
          );
          return;
        }
      }
      syncFormTypeLayout('');
    });
  });

  const isSamePersonRecord = (rec, person) => {
    if (!rec || !person) return false;
    const recName = cleanTrim(rec.name);
    const pName = cleanTrim(person.name);
    if (!recName || !pName || recName !== pName) return false;
    const pMem = cleanTrim(person.member);
    const pCha = cleanTrim(person.charity);
    const rMem = cleanTrim(rec.member);
    const rCha = cleanTrim(rec.charity);
    const rCode = cleanTrim(rec.code);
    if (pMem && (rMem === pMem || rCode === pMem)) return true;
    if (pCha && (rCha === pCha || rCode === pCha)) return true;
    return !pMem && !pCha && cleanTrim(rec.unit) === cleanTrim(person.unitType);
  };

  const findActiveApplicationForPerson = (person, targetCategory, excludeId = null) => {
    if (!wfState || !Array.isArray(wfState.applications) || !person) return null;
    const targetCat = WF.getChangeCategory(targetCategory);
    return wfState.applications.find(r => {
      if (!r || r.status === '已核可') return false;
      if (excludeId != null && r.id === excludeId) return false;
      if (WF.getChangeCategory(r.changeType) !== targetCat) return false;
      return isSamePersonRecord(r, person);
    }) || null;
  };

  // ==================== 查詢法親並帶入資料 ====================
  const applyMatchedPerson = (person, searchedVal = '') => {
    if (!person) return;
    const currentCat = getSelectedChangeCategory();
    const existingApp = findActiveApplicationForPerson(person, currentCat, selectedRecordId);
    if (existingApp) {
      clearAutoFilledFields();
      $('form-mc-code').classList.add('highlight-error');
      openAlertModal(
        `「${person.name}」尚進行【${currentCat}】，無法重複申請異動！`,
        () => $('form-mc-code').focus()
      );
      return;
    }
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

    const curInactLabel = formatInactiveLabel(person);
    $('form-mc-code').value = displayCode;
    if ($('form-mc-codes')) $('form-mc-codes').value = [person.member, person.charity].map(v => String(v || '').trim()).filter(v => v && v !== '—').join(' / ');
    $('form-mc-name').value = person.name || '';
    $('form-mc-dharma').value = person.dharmaName || '—';
    if ($('form-mc-current-alive')) $('form-mc-current-alive').value = formatAliveLabel(person.alive || '存');
    syncAliveTargetOptions(person.alive || '存');
    if ($('form-mc-current-inactive')) $('form-mc-current-inactive').value = curInactLabel;
    syncInactiveTargetOptions(curInactLabel);
    $('form-mc-current-unit').value = WF.formatUnitFull(person.heqi, person.xieli, unitType);

    syncFormTypeLayout('');
    toast(`已查詢帶入：${person.name}`);
  };

  const clearAutoFilledFields = () => {
    matchedPerson = null;
    if ($('form-mc-codes')) $('form-mc-codes').value = '';
      $('form-mc-name').value = '';
    $('form-mc-dharma').value = '';
    if ($('form-mc-current-alive')) $('form-mc-current-alive').value = '';
    syncAliveTargetOptions('');
    if ($('form-mc-current-inactive')) $('form-mc-current-inactive').value = '';
    syncInactiveTargetOptions('');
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

    // 若為「存歿異動」允許查詢往生法親（供誤報往生時恢復健在），若為「組隊異動」則阻擋往生法親
    const isAliveChangeTab = getSelectedChangeCategory() === '存歿異動';
    const dirForLookup = isAliveChangeTab
      ? normalizedDir.map(d => ({ ...d, alive: '存', _actualAlive: d.alive }))
      : normalizedDir;

    window.CTA.lookupMemberByCode({
      inputEl,
      directory: dirForLookup,
      onMatched: (person, searchedVal) => {
        const restored = {
          ...person,
          alive: person._actualAlive || person.alive,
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

  ['form-mc-to-heqi', 'form-mc-to-xieli', 'form-mc-other-heqi', 'form-mc-other-xieli', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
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
    window.CTA.setBreadcrumbSubPath('異動申請');
    editorInitialSnapshot = '';
    if (hasQueried) applyFilters(false);
    else renderTable();
  };

  const setFormReadOnlyState = (isReadOnly) => {
    const isOther = getSelectedChangeCategory() === '其他異動';
    document.querySelectorAll('input[name="form-mc-type"]').forEach(r => { r.disabled = isReadOnly; });
    if ($('label-mc-team')) $('label-mc-team').classList.toggle('is-disabled', isReadOnly);
    if ($('label-mc-alive')) $('label-mc-alive').classList.toggle('is-disabled', isReadOnly);
    if ($('label-mc-inactive')) $('label-mc-inactive').classList.toggle('is-disabled', isReadOnly);
    if ($('label-mc-other')) $('label-mc-other').classList.toggle('is-disabled', isReadOnly);
    ['form-mc-code', 'form-mc-to-heqi', 'form-mc-to-xieli', 'form-mc-other-heqi', 'form-mc-other-xieli', 'form-mc-other-unit', 'form-mc-alive-status', 'form-mc-inactive-status', 'form-mc-time', 'form-mc-detail'].forEach(fid => {
      const el = $(fid);
      if (el) el.disabled = isReadOnly;
    });
    $('btn-mc-lookup').disabled = isReadOnly;
    $('btn-save-mc').classList.toggle('hidden', isReadOnly);
    $('fellowship-lookup-notice').classList.toggle('hidden', isReadOnly || isOther);
  };

  const getEditorSnapshot = () => {
    if ($('form-view-container').classList.contains('hidden')) return '';
    return JSON.stringify({
      type: getSelectedChangeCategory(),
      code: cleanTrim($('form-mc-code').value),
      name: cleanTrim($('form-mc-name').value),
      cpHeqi: $('form-mc-to-heqi').value,
      cpXieli: $('form-mc-to-xieli').value,
      otherHeqi: $('form-mc-other-heqi') ? $('form-mc-other-heqi').value : '',
      otherXieli: $('form-mc-other-xieli') ? $('form-mc-other-xieli').value : '',
      otherUnit: $('form-mc-other-unit') ? $('form-mc-other-unit').value : '隊',
      aliveStatus: $('form-mc-alive-status') ? $('form-mc-alive-status').value : '歿',
      inactiveStatus: $('form-mc-inactive-status') ? $('form-mc-inactive-status').value : '停用',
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
    window.CTA.setBreadcrumbSubPath('異動申請', '新增異動單');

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
    $('btn-save-mc').textContent = getSelectedChangeCategory() === '其他異動' ? '送出' : '送審';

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
    window.CTA.setBreadcrumbSubPath('異動申請', isEditable ? '編輯異動單' : '檢視異動單');

    setSelectedChangeCategory(rec.changeType || '組隊異動');
    syncAliveTargetOptions(rec.prevAlive || '', rec.aliveStatus || (rec.changeType === '存' ? '存' : '歿'));
    syncInactiveTargetOptions(rec.prevInactive || '', rec.inactiveStatus || (rec.changeType === '正常' ? '正常' : '停用'));
    $('form-mc-apply-date').value = toHyphenDate(rec.applyDate || getTodayDates().hyphen);
    $('form-mc-creator').value = rec.applicant || getOperatorName();
    $('form-mc-status').value = rec.status || '待審核';
    $('form-mc-time').value = toHyphenDate(rec.requestedDate || rec.effectiveDate || '');
    $('form-mc-detail').value = rec.detail || '';
    $('form-mc-code').value = rec.code || rec.member || rec.charity || '';
    if ($('form-mc-codes')) $('form-mc-codes').value = [rec.member, rec.charity].map(v => String(v || '').trim()).filter(v => v && v !== '—').join(' / ');
    $('form-mc-name').value = rec.name || '';
    $('form-mc-dharma').value = rec.dharmaName || '—';
    if ($('form-mc-current-alive')) $('form-mc-current-alive').value = formatAliveLabel(rec.prevAlive || '存');
    if ($('form-mc-current-inactive')) $('form-mc-current-inactive').value = formatInactiveLabel(rec.prevInactive || '正常');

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

    const isOtherRec = WF.getChangeCategory(rec.changeType) === '其他異動';
    const cpH = isOtherRec ? rec.heqi : (rec.changeType === '轉入' ? rec.fromHeqi : rec.toHeqi);
    const cpX = isOtherRec ? rec.xieli : (rec.changeType === '轉入' ? rec.fromXieli : rec.toXieli);
    const cpKey = (cpH && cpX) ? `${cpH}|${cpX}|${rec.unit}` : '';
    syncFormTypeLayout(cpKey, !isEditable);

    const rejBanner = $('reject-reason-banner');
    if (rec.status === '待修正' && (rec.rejectReason || rec.rejectTime)) {
      const datePrefix = rec.rejectTime ? `${String(rec.rejectTime).trim().split(' ')[0]}，` : '';
      $('reject-reason-text').textContent = `${datePrefix}${rec.rejectReason || ''}`;
      rejBanner.classList.remove('hidden');
    } else {
      $('reject-reason-text').textContent = '';
      rejBanner.classList.add('hidden');
    }

    setFormReadOnlyState(!isEditable);
    $('btn-delete-mc').classList.toggle('hidden', !isEditable);
    $('btn-save-mc').textContent = getSelectedChangeCategory() === '其他異動' ? '送出' : '送審';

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
    const isOtherCat = category === '其他異動';
    const isTeamCat = category === '組隊異動';
    const timeRaw = $('form-mc-time').value;
    const yearVal = (timeRaw && timeRaw.slice(0, 4)) || String(new Date().getFullYear());
    const detailVal = cleanTrim($('form-mc-detail').value);
    const slashDate = toSlashDate(timeRaw);
    const today = getTodayDates().slash;

    if (isOtherCat) {
      const otherHeqi = $('form-mc-other-heqi') ? $('form-mc-other-heqi').value : '';
      const otherXieli = $('form-mc-other-xieli') ? $('form-mc-other-xieli').value : '';
      const otherUnit = $('form-mc-other-unit') ? ($('form-mc-other-unit').value || '隊') : '隊';

      let firstInvalid = null;
      if (!timeRaw) {
        $('form-mc-time').classList.add('highlight-error');
        firstInvalid = firstInvalid || $('form-mc-time');
      }
      if (!detailVal) {
        $('form-mc-detail').classList.add('highlight-error');
        firstInvalid = firstInvalid || $('form-mc-detail');
      }
      if (!otherHeqi) {
        $('form-mc-other-heqi').classList.add('highlight-error');
        firstInvalid = firstInvalid || $('form-mc-other-heqi');
      }
      if (otherHeqi && !otherXieli) {
        $('form-mc-other-xieli').classList.add('highlight-error');
        firstInvalid = firstInvalid || $('form-mc-other-xieli');
      }
      if (firstInvalid) {
        openAlertModal('欄位填寫不完整！', () => firstInvalid.focus());
        return;
      }

      const nextId = wfState.applications.reduce((m, r) => Math.max(m, Number(r.id || 0)), 9100) + 1;
      const newOtherRec = {
        id: nextId,
        year: yearVal,
        changeCategory: '其他異動',
        changeType: '其他異動',
        aliveStatus: '',
        prevAlive: '',
        unit: otherUnit,
        heqi: otherHeqi,
        xieli: otherXieli,
        fromHeqi: otherHeqi,
        fromXieli: otherXieli,
        toHeqi: '',
        toXieli: '',
        requestedDate: slashDate,
        effectiveDate: slashDate,
        applyDate: today,
        reviewDate: '',
        name: '',
        dharmaName: '—',
        code: '',
        member: '',
        charity: '',
        detail: detailVal,
        status: '已核可',
        applicant: getOperatorName(),
        reviewer: '',
        rejectReason: '',
        dbApplied: true
      };
      wfState.applications.unshift(newOtherRec);
      WF.saveWorkflowState(wfState);
      hasQueried = true;
      toast('已送出其他異動並同步至聯誼金收款表。');
      showListView();
      return;
    }

    const isInactiveCat = category === '停用異動';
    const aliveStatusVal = $('form-mc-alive-status') ? ($('form-mc-alive-status').value || '歿') : '歿';
    const inactiveStatusVal = $('form-mc-inactive-status') ? ($('form-mc-inactive-status').value || '停用') : '停用';
    const cType = isTeamCat
      ? '轉出'
      : (isInactiveCat ? (inactiveStatusVal === '正常' ? '正常' : '停用') : (aliveStatusVal === '存' ? '存' : '往生'));
    const codeVal = cleanTrim($('form-mc-code').value);
    const cpHeqi = $('form-mc-to-heqi').value;
    const cpXieli = $('form-mc-to-xieli').value;
    const cpKey = (cpHeqi && cpXieli && matchedPerson) ? `${cpHeqi}|${cpXieli}|${matchedPerson.unitType}` : '';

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

    const dupApp = findActiveApplicationForPerson(matchedPerson, category, selectedRecordId);
    if (dupApp) {
      $('form-mc-code').classList.add('highlight-error');
      openAlertModal(
        `「${matchedPerson.name}」尚進行【${category}】，無法重複申請異動！`,
        () => $('form-mc-code').focus()
      );
      return;
    }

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

    if (isCreate) {
      const nextId = wfState.applications.reduce((m, r) => Math.max(m, Number(r.id || 0)), 9100) + 1;
      const newRec = {
        id: nextId,
        year: yearVal,
        changeCategory: category,
        changeType: cType,
        aliveStatus: category === '存歿異動' ? aliveStatusVal : '',
        prevAlive: matchedPerson.alive || '存',
        inactiveStatus: isInactiveCat ? inactiveStatusVal : '',
        prevInactive: formatInactiveLabel(matchedPerson),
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
        aliveStatus: category === '存歿異動' ? aliveStatusVal : '',
        inactiveStatus: isInactiveCat ? inactiveStatusVal : '',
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
        reviewDate: target.status === '已核可' ? target.reviewDate : '',
        rejectReason: '',
        rejectTime: ''
      });
      WF.saveWorkflowState(wfState);
      toast('已成功儲存異動單。');
      showListView();
    }
  });

  window.CTA.bindFormLeaveGuard({ isActive: () => isEditorDirty() });

  const dataReady = WF.loadWorkflowState().then(state => {
    wfState = state;
    $('filter-year').value = '全部';
    hasQueried = false;
    filteredRecords = [];
    renderTable();
  });
});
