document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, escapeHtml } = window.CTA;
  const WF = window.CTA.MemberChangesWorkflow;
  const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });

  let wfState = null;
  let filteredRows = [];
  let hasQueried = false;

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

  const computeAnnualPeopleCount = (allApprovedExpanded) => {
    const yearSelectVal = $('filter-year') ? $('filter-year').value : '2026';
    const targetYear = (yearSelectVal && yearSelectVal !== '全部') ? String(yearSelectVal) : String(new Date().getFullYear());
    const heqiRaw = cleanTrim($('filter-heqi') ? $('filter-heqi').value : '');
    const heqiKw = (heqiRaw && heqiRaw !== '全部') ? heqiRaw.toLowerCase() : '';
    const unitVal = $('filter-unit') ? $('filter-unit').value : '全部';
    const typeVal = $('filter-type') ? $('filter-type').value : '全部';
    const kw = cleanTrim($('filter-keyword') ? $('filter-keyword').value : '').toLowerCase();

    const peopleKeys = new Set();
    allApprovedExpanded.forEach(r => {
      if (String(r.year) !== targetYear) return;
      if (heqiKw && !String(r.displayHeqi || '').toLowerCase().includes(heqiKw)) return;
      if (unitVal !== '全部' && String(r.unit) !== unitVal) return;
      if (typeVal !== '全部' && String(r.displayType) !== typeVal) return;
      if (kw) {
        const hay = `${r.name || ''} ${r.code || ''} ${r.member || ''} ${r.charity || ''} ${r.displayDetail || ''}`.toLowerCase();
        if (!hay.includes(kw)) return;
      }
      const personKey = `${cleanTrim(r.name)}|${r.member || r.charity || r.code}`;
      peopleKeys.add(personKey);
    });

    if ($('inq-people-year-label')) $('inq-people-year-label').textContent = targetYear;
    if ($('inq-people-count-display')) $('inq-people-count-display').textContent = String(peopleKeys.size);
  };

  const applyFilters = (withSpinner = false) => {
    hasQueried = true;
    const resPanel = $('inquire-result-panel');
    if (resPanel) resPanel.classList.remove('hidden');

    const run = () => {
      const yearVal = $('filter-year').value;
      const heqiRaw = cleanTrim($('filter-heqi').value);
      const heqiKw = (heqiRaw && heqiRaw !== '全部') ? heqiRaw.toLowerCase() : '';
      const unitVal = $('filter-unit').value;
      const typeVal = $('filter-type').value;
      const kw = cleanTrim($('filter-keyword').value).toLowerCase();

      const expanded = WF.expandApprovedRecordsForDisplay(wfState ? wfState.applications : []);
      computeAnnualPeopleCount(expanded);

      const matched = expanded.filter(r => {
        if (yearVal !== '全部' && String(r.year) !== yearVal) return false;
        if (heqiKw && !String(r.displayHeqi || '').toLowerCase().includes(heqiKw)) return false;
        if (unitVal !== '全部' && String(r.unit) !== unitVal) return false;
        if (typeVal !== '全部' && WF.getChangeCategory(r.displayType) !== typeVal) return false;
        if (kw) {
          const hay = `${r.name || ''} ${r.code || ''} ${r.member || ''} ${r.charity || ''} ${r.displayDetail || ''}`.toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      });

      filteredRows = [...matched].sort((a, b) => {
        const ta = String(a.requestedDate || a.effectiveDate || '').replace(/-/g, '/');
        const tb = String(b.requestedDate || b.effectiveDate || '').replace(/-/g, '/');
        if (ta !== tb) return tb.localeCompare(ta);
        return String(b.displayId).localeCompare(String(a.displayId));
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
    heqiCombo.setValue('全部');
    heqiCombo.close();
    $('filter-unit').value = '全部';
    $('filter-type').value = '全部';
    $('filter-keyword').value = '';
    hasQueried = false;
    filteredRows = [];
    pager.setPage(1);
    const resPanel = $('inquire-result-panel');
    if (resPanel) resPanel.classList.add('hidden');
    renderTable();
  });

  const renderTable = () => {
    const tbody = $('inq-mc-tbody');
    if (!hasQueried) {
      $('inq-count-display').textContent = '0';
      if ($('inq-people-count-display')) $('inq-people-count-display').textContent = '0';
      tbody.innerHTML = '<tr><td colspan="9" class="empty">請選擇條件搜尋</td></tr>';
      pager.render(0, 1, 1);
      return;
    }

    const list = Array.isArray(filteredRows) ? filteredRows : [];
    $('inq-count-display').textContent = String(list.length);

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty">查無符合條件的正式資料異動紀錄</td></tr>';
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
      const unitStr = WF.formatUnitFull(row.displayHeqi, row.displayXieli, row.unit) || '—';
      return `
        <tr>
          <td class="center">${startIndex + idx + 1}</td>
          <td class="center" style="font-variant-numeric: tabular-nums;">${escapeHtml(row.requestedDate || row.effectiveDate || '—')}</td>
          <td class="center">${WF.getChangeTypeBadgeHtml(row.displayType)}</td>
          <td>${escapeHtml(unitStr)}</td>
          <td>${row.counterpartUnit && row.counterpartUnit !== '—' ? escapeHtml(row.counterpartUnit) : '<span class="blank">—</span>'}</td>
          <td style="font-weight: 600; color: #14264b;">${row.name ? escapeHtml(row.name) : '<span class="blank">—</span>'}</td>
          <td>${row.member ? escapeHtml(row.member) : '<span class="blank">—</span>'}</td>
          <td>${row.charity ? escapeHtml(row.charity) : '<span class="blank">—</span>'}</td>
          <td>${escapeHtml(row.displayDetail || '')}</td>
        </tr>
      `;
    }).join('');
  };

  const dataReady = WF.loadWorkflowState().then(state => {
    wfState = state;
    $('filter-year').value = '2026';
    heqiCombo.setValue('全部');
    hasQueried = false;
    filteredRows = [];
    renderTable();
  });
});
