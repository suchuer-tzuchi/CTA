(() => {
  'use strict';

  const { $, cleanTrim, escapeHtml, escapeAttr, toast, confirm, createPagination } = window.CTA;

  let inactiveMembers = [];
  let filteredList = [];

  const pager = createPagination({
    containerId: 'ps-pagination',
    perPageId: 'ps-per-page-select',
    prevId: 'ps-page-prev',
    nextId: 'ps-page-next',
    numbersId: 'ps-page-numbers',
    totalPagesId: 'ps-total-pages',
    totalItemsId: 'ps-total-items',
    onChange: () => renderTable()
  });

  const getMemberKey = (m) => window.CTA.getInactivePaymentKey(m);
  const hasUnpostedPaymentForMember = (member, dataJson) => {
    if (!member) return false;
    const targetId = cleanTrim(member.memberId);
    const targetName = cleanTrim(member.name);
    const targetMemberNo = cleanTrim(member.member);
    const targetCharityNo = cleanTrim(member.charity);

    const isSameMember = (row) => {
      if (!row || typeof row !== 'object') return false;
      if (targetId && cleanTrim(row.memberId) && cleanTrim(row.memberId) === targetId) return true;
      if (targetMemberNo && cleanTrim(row.member) === targetMemberNo && (!targetName || cleanTrim(row.name) === targetName)) return true;
      if (targetCharityNo && cleanTrim(row.charity) === targetCharityNo && (!targetName || cleanTrim(row.name) === targetName)) return true;
      return false;
    };

    const hasUnpostedInRows = (rows) => (Array.isArray(rows) ? rows : []).some(row => {
      if (!isSameMember(row)) return false;
      const pays = Array.isArray(row.payments) ? row.payments : [];
      return pays.some(p => p && !cleanTrim(p.ledgerDate));
    });

    // 1. 檢查共用工作流快取 / localStorage (cta_member_changes_workflow_v4) 中的最新草稿／待修正資料
    try {
      const wf = window.CTA.getMemberChangesWorkflowCache
        ? window.CTA.getMemberChangesWorkflowCache()
        : null;
      if (wf && Array.isArray(wf.dbDatasets)) {
        if (wf.dbDatasets.some(ds => ds && hasUnpostedInRows(ds.rows))) return true;
      }
      const rawWf = localStorage.getItem('cta_member_changes_workflow_v4');
      if (rawWf) {
        const parsedWf = JSON.parse(rawWf);
        if (parsedWf && Array.isArray(parsedWf.dbDatasets)) {
          if (parsedWf.dbDatasets.some(ds => ds && hasUnpostedInRows(ds.rows))) return true;
        }
      }
    } catch (_) {}

    // 2. 檢查 json/data.json 封存資料集
    const datasets = window.CTA.extractIncomeDatasets
      ? window.CTA.extractIncomeDatasets(dataJson)
      : ((dataJson && dataJson.datasets) || []);
    return datasets.some(ds => ds && hasUnpostedInRows(ds.rows));
  };

  const isMemberOpen = (m) => window.CTA.isInactiveMemberPaymentAllowed(m);

  const loadInactiveMembers = async () => {
    $('ps-loading').classList.remove('hidden');
    try {
      if (window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.loadWorkflowState === 'function') {
        await window.CTA.MemberChangesWorkflow.loadWorkflowState();
      }
      const [rawMembers, dataJson] = await Promise.all([
        window.CTA.loadUnifiedMemberDirectory
          ? window.CTA.loadUnifiedMemberDirectory()
          : window.CTA.fetchJson('json/member_master.json').then(j => (j && j.members) || []),
        window.CTA.fetchJson('json/data.json')
      ]);

      const datasets = window.CTA.extractIncomeDatasets
        ? window.CTA.extractIncomeDatasets(dataJson)
        : ((dataJson && dataJson.datasets) || []);
      const fullTeamById = new Map();
      datasets.forEach(ds => {
        const h = cleanTrim(ds.heqi);
        const x = cleanTrim(ds.xieli);
        if (!h && !x) return;
        (ds.rows || []).forEach(r => {
          if (r && r.memberId && !fullTeamById.has(r.memberId)) {
            fullTeamById.set(r.memberId, { heqi: h, xieli: x });
          }
        });
      });

      inactiveMembers = (rawMembers || [])
        .filter(m => {
          if (!m) return false;
          const isDead = (window.CTA.getMemberAliveStatusForYear
            ? window.CTA.getMemberAliveStatusForYear(m).alive
            : cleanTrim(m.alive)) === '歿';
          if (isDead) return false;
          const isInact = window.CTA.getMemberInactiveStatusForYear
            ? window.CTA.getMemberInactiveStatusForYear(m)
            : (window.CTA.isMemberInactive ? window.CTA.isMemberInactive(m) : false);
          return Boolean(isInact);
        })
        .map(m => {
          const info = fullTeamById.get(m.memberId);
          return {
            ...m,
            heqi: (info && info.heqi) || m.heqi || '',
            teamName: (info && info.xieli) || m.teamName || ''
          };
        });
    } finally {
      $('ps-loading').classList.add('hidden');
    }
  };

  const applyFilter = () => {
    const st = $('ps-filter-state') ? $('ps-filter-state').value : 'ALL';
    const kw = cleanTrim($('ps-filter-keyword') ? $('ps-filter-keyword').value : '').toLowerCase();

    filteredList = inactiveMembers.filter(m => {
      const open = isMemberOpen(m);
      if (st === 'OPEN' && !open) return false;
      if (st === 'CLOSED' && open) return false;
      if (!kw) return true;
      const hay = [m.name, m.member, m.charity, m.dharmaName, m.heqi, m.teamName]
        .map(v => String(v || '').toLowerCase())
        .join(' ');
      return hay.includes(kw);
    });

    pager.setPage(1);
    renderTable();
  };

  const renderTable = () => {
    const tbody = $('ps-list-tbody');
    const countEl = $('ps-total-count');
    if (countEl) countEl.textContent = String(filteredList.length);
    if (!tbody) return;

    const perPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(filteredList.length / perPage));
    const page = Math.min(Math.max(1, pager.getPage()), totalPages);
    const start = (page - 1) * perPage;
    const pageData = filteredList.slice(start, start + perPage);
    pager.render(filteredList.length, totalPages, page);

    if (pageData.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty">查無符合條件的停用人員資料</td></tr>';
      return;
    }

    tbody.innerHTML = pageData.map((m, idx) => {
      const key = getMemberKey(m);
      const open = isMemberOpen(m);
      const codes = [cleanTrim(m.member), cleanTrim(m.charity)].filter(Boolean).join(' / ') || '—';
      const unitLabel = [cleanTrim(m.heqi), cleanTrim(m.teamName)].filter(Boolean).join(' / ') || '—';
      const stateBadge = open
        ? '<span class="status-badge approved">開啟</span>'
        : '<span class="status-badge revise">關閉</span>';
      const actionBtn = open
        ? `<button type="button" class="btn btn-danger-solid small btn-toggle-ps" data-key="${escapeAttr(key)}" data-next="0">關閉</button>`
        : `<button type="button" class="btn primary small btn-toggle-ps" data-key="${escapeAttr(key)}" data-next="1">開啟</button>`;

      return `
        <tr>
          <td class="center">${start + idx + 1}</td>
          <td class="center"><span class="status-badge inactive">停用</span></td>
          <td>${escapeHtml(m.name || '—')}</td>
          <td>${escapeHtml(codes)}</td>
          <td>${escapeHtml(unitLabel)}</td>
          <td class="center">${stateBadge}</td>
          <td class="center">${actionBtn}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-toggle-ps').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.key;
        const nextOpen = btn.dataset.next === '1';
        const target = inactiveMembers.find(x => getMemberKey(x) === key);
        const targetName = target ? (target.name || key) : key;
        const actionText = nextOpen ? '開啟' : '關閉';

        if (!nextOpen) {
          $('ps-loading').classList.remove('hidden');
          let hasUnposted = false;
          try {
            if (window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.loadWorkflowState === 'function') {
              await window.CTA.MemberChangesWorkflow.loadWorkflowState();
            }
            const dataJson = await window.CTA.fetchJson('json/data.json');
            hasUnposted = hasUnpostedPaymentForMember(target, dataJson);
          } finally {
            $('ps-loading').classList.add('hidden');
          }
          if (hasUnposted) {
            window.CTA.alert('目前有未入帳的繳費紀錄，請於入帳後或刪除此筆繳費資料，才可以關閉。');
            return;
          }
        }

        confirm(
          `確定要${actionText}「${escapeHtml(targetName)}」的繳費權限嗎？`,
          {
            title: `${actionText}確認`,
            okClass: nextOpen ? 'btn primary' : 'btn btn-danger-solid',
            okText: `確定${actionText}`
          },
          () => {
            window.CTA.setInactiveMemberPaymentAllowed(key, nextOpen);
            applyFilter();
            toast(`已${actionText}「${targetName}」繳費權限`);
          }
        );
      });
    });
  };

  $('btn-ps-search').addEventListener('click', async () => {
    await loadInactiveMembers();
    applyFilter();
  });
  $('btn-ps-reset').addEventListener('click', () => {
    $('ps-filter-state').value = 'ALL';
    $('ps-filter-keyword').value = '';
    filteredList = [];
    pager.render(0, 1, 1);
    const tbody = $('ps-list-tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="empty">請選擇條件後點擊「查詢」</td></tr>';
    const countEl = $('ps-total-count');
    if (countEl) countEl.textContent = '0';
  });
  $('ps-filter-keyword').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      await loadInactiveMembers();
      applyFilter();
    }
  });

  // 預設進入頁面不自動顯示資料，待點擊「查詢」後再載入顯示
  const initEmpty = () => {
    filteredList = [];
    pager.render(0, 1, 1);
    const tbody = $('ps-list-tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="empty">請選擇條件後點擊「查詢」</td></tr>';
    const countEl = $('ps-total-count');
    if (countEl) countEl.textContent = '0';
  };
  initEmpty();
})();
