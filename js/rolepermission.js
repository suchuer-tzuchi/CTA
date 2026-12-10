document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, escapeHtml, escapeAttr, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;

  const ROLE_STORAGE_KEY = 'cta_role_permissions_v1';
  const ALL_ACTION_KEYS = ['view', 'create', 'edit', 'delete', 'approve', 'remit', 'ledger', 'export'];
  const ACTION_LABELS = {
    view: '檢視',
    create: '新增',
    edit: '編輯',
    delete: '刪除',
    approve: '審核／簽收',
    remit: '匯款',
    ledger: '列帳',
    export: '匯出報表'
  };

  let savedRoles = [];
  let modulesList = [];
  let ldapDirectory = {};
  let crewTeamMap = {}; // ldap -> ['仁德和氣 (ETE05)', ...]

  let activeRoleId = '';
  let draftRole = null;
  let activeSubTab = 'matrix';
  let roleModalMode = 'create'; // 'create' | 'edit' | 'copy'

  // 大規模名單管理狀態
  let selectedAssignedLdaps = new Set();
  let pickerSelectedLdaps = new Set();

  const cloneRole = (r) => JSON.parse(JSON.stringify(r));

  const saveRolesToStorage = () => {
    window.CTA.safeSetStorage(ROLE_STORAGE_KEY, { roles: savedRoles });
    if (window.CTA && window.CTA.Permissions && typeof window.CTA.Permissions.refreshNavbar === 'function') {
      window.CTA.Permissions.refreshNavbar();
    }
  };

  const loadInitialData = async () => {
    const [sharedRes, crewRes, roleRes] = await Promise.all([
      window.CTA.fetchJson('json/shared_master.json'),
      window.CTA.fetchJson('json/setup_crew_data.json'),
      window.CTA.fetchJson('json/role_permissions_data.json')
    ]);

    ldapDirectory = window.CTA.mergeLdapDirectory(sharedRes && sharedRes.ldapDirectory);
    modulesList = (roleRes && Array.isArray(roleRes.modules)) ? roleRes.modules : [];

    const teamNameMap = new Map(((sharedRes && sharedRes.allTeams) || []).map(t => [t.code, t.name]));
    const rawCrewAssign = (crewRes && crewRes.crewAssignments) || {};
    crewTeamMap = {};
    Object.entries(rawCrewAssign).forEach(([ldap, codes]) => {
      if (Array.isArray(codes) && codes.length > 0) {
        crewTeamMap[ldap.toLowerCase()] = codes.map(c => `${teamNameMap.get(c) || c} (${c})`);
      }
    });

    let cachedRoles = null;
    try {
      const raw = localStorage.getItem(ROLE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.roles) && parsed.roles.length > 0) {
          cachedRoles = parsed.roles;
        }
      }
    } catch (_) {}

    savedRoles = cachedRoles || ((roleRes && Array.isArray(roleRes.roles)) ? roleRes.roles : []);
    if (savedRoles.length > 0) {
      selectRole(savedRoles[0].id, false);
    }
    renderRoleList();
  };

  const isDirty = () => {
    if (!activeRoleId || !draftRole) return false;
    const orig = savedRoles.find(r => r.id === activeRoleId);
    if (!orig) return false;
    return JSON.stringify(orig) !== JSON.stringify(draftRole);
  };

  const syncDirtyUI = () => {
    const dirty = isDirty();
    $('btn-role-save').disabled = !dirty;
    $('btn-role-revert').disabled = !dirty;

    const hintEl = $('role-dirty-hint');
    if (dirty) {
      hintEl.textContent = '您已調整此群組的權限或人員名單，請點擊「儲存」生效。';
      hintEl.style.color = '#0869ed';
      hintEl.style.fontWeight = '600';
    } else {
      hintEl.textContent = '目前尚未有未儲存的變更（已連動頂部權限檢視切換與全站選單／按鈕控管）';
      hintEl.style.color = '#64748b';
      hintEl.style.fontWeight = '400';
    }
  };

  const renderRoleList = () => {
    const kw = cleanTrim($('role-search-input').value).toLowerCase();
    const filtered = savedRoles.filter(r => {
      if (!kw) return true;
      const inName = (r.name || '').toLowerCase().includes(kw) || (r.description || '').toLowerCase().includes(kw);
      const inMember = (r.members || []).some(m =>
        (m.name || '').toLowerCase().includes(kw) || (m.ldap || '').toLowerCase().includes(kw)
      );
      return inName || inMember;
    });

    $('role-total-count').textContent = String(savedRoles.length);
    const listEl = $('role-card-list');

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty" style="padding: 28px 12px;">查無相符權限群組</div>`;
      return;
    }

    listEl.innerHTML = filtered.map(r => {
      const target = (r.id === activeRoleId && draftRole) ? draftRole : r;
      const isSelected = r.id === activeRoleId;
      const mCount = Array.isArray(target.members) ? target.members.length : 0;
      const isActive = target.status !== '停用';
      const statusBadge = isActive
        ? '<span class="status-badge approved">啟用</span>'
        : '<span class="status-badge draft">停用</span>';
      const tierTag = target.isSuperAdmin
        ? '<span style="color:#0369a1; font-weight:700;">總管理者（全站最高權限）</span>'
        : '<span>自定義權限群組</span>';
      return `
        <div class="role-card-item ${isSelected ? 'is-selected' : ''}" data-id="${escapeAttr(r.id)}">
          <div class="role-card-top">
            <span class="role-card-name">${escapeHtml(target.name)}</span>
            ${statusBadge}
          </div>
          <div class="role-card-meta">
            ${tierTag}
            <span>指派：<strong>${mCount}</strong> 人</span>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.role-card-item').forEach(card => {
      card.addEventListener('click', () => {
        const nextId = card.dataset.id;
        if (nextId === activeRoleId) return;
        if (isDirty()) {
          openConfirmModal(
            `群組「<strong>${escapeHtml(draftRole.name)}</strong>」的變更尚未儲存，確定要切換嗎？`,
            { title: '切換群組確認', okClass: 'btn primary', okText: '確定切換' },
            () => selectRole(nextId, true)
          );
        } else {
          selectRole(nextId, true);
        }
      });
    });
  };

  const selectRole = (roleId, withSpinner = false) => {
    const found = savedRoles.find(r => r.id === roleId);
    if (!found) return;

    const apply = () => {
      activeRoleId = found.id;
      draftRole = cloneRole(found);
      selectedAssignedLdaps.clear();
      $('assigned-member-filter').value = '';
      membersPager.setPage(1);
      renderRoleList();
      renderRoleDetail();
    };

    if (withSpinner) {
      $('role-loading').classList.remove('hidden');
      setTimeout(() => {
        apply();
        $('role-loading').classList.add('hidden');
      }, 120);
    } else {
      apply();
    }
  };

  const renderRoleDetail = () => {
    if (!draftRole) return;
    const isSuper = Boolean(draftRole.isSuperAdmin);
    $('active-role-title').textContent = draftRole.name;

    const descEl = $('active-role-desc');
    const descText = cleanTrim(draftRole.description || '');
    if (descText) {
      descEl.textContent = descText;
      descEl.classList.remove('hidden');
    } else {
      descEl.textContent = '';
      descEl.classList.add('hidden');
    }

    const statusBadge = $('active-role-status-badge');
    const isActive = draftRole.status !== '停用';
    statusBadge.textContent = isActive ? '啟用' : '停用';
    statusBadge.className = `status-badge ${isActive ? 'approved' : 'draft'}`;

    // 僅「總管理者」不可刪除；所有一般／自定義群組皆可自由編輯、複製或刪除
    $('btn-delete-role').classList.toggle('hidden', isSuper);
    $('super-admin-lock-hint').classList.toggle('hidden', !isSuper);
    $('role-matrix-quick-btns').classList.toggle('hidden', isSuper);
    $('role-member-count').textContent = String((draftRole.members || []).length);

    renderMatrixTable();
    renderMembersTable();
    syncDirtyUI();
  };

  const renderMatrixTable = () => {
    if (!draftRole) return;
    const isSuper = Boolean(draftRole.isSuperAdmin);
    const thead = $('role-matrix-thead');
    const tbody = $('role-matrix-tbody');
    const moduleFilter = $('filter-module-select').value || 'ALL';

    const filteredModules = modulesList.filter(m => moduleFilter === 'ALL' || m.moduleName === moduleFilter);
    const visiblePages = filteredModules.flatMap(m => m.pages || []);

    const colHeaderCells = ALL_ACTION_KEYS.map(actKey => {
      const supportingPages = visiblePages.filter(pg => (pg.actions || []).includes(actKey));
      const allColChecked = supportingPages.length > 0 && supportingPages.every(pg => Boolean(draftRole.permissions[pg.key]?.[actKey]));
      return `
        <th class="center">
          <label class="submit-check-all-label" title="整欄全選／取消「${ACTION_LABELS[actKey]}」">
            <input type="checkbox" class="col-all-chk" data-action="${actKey}" ${allColChecked ? 'checked' : ''} ${isSuper || supportingPages.length === 0 ? 'disabled' : ''}>
            <span>${ACTION_LABELS[actKey]}</span>
          </label>
        </th>
      `;
    }).join('');

    thead.innerHTML = `
      <tr>
        <th style="width: 110px;">模組</th>
        <th style="min-width: 190px;">頁面功能</th>
        <th class="center" style="width: 72px;">全列</th>
        ${colHeaderCells}
      </tr>
    `;

    const rowsHtml = [];
    filteredModules.forEach(mod => {
      const pages = Array.isArray(mod.pages) ? mod.pages : [];
      pages.forEach((pg, idx) => {
        const supported = new Set(pg.actions || []);
        const permObj = draftRole.permissions[pg.key] || {};
        const allChecked = (pg.actions || []).length > 0 && (pg.actions || []).every(act => Boolean(permObj[act]));

        const moduleCell = idx === 0
          ? `<td rowspan="${pages.length}" class="role-module-cell">${escapeHtml(mod.moduleName)}</td>`
          : '';

        const actionCells = ALL_ACTION_KEYS.map(actKey => {
          if (!supported.has(actKey)) {
            return `<td class="center"><span class="blank">—</span></td>`;
          }
          const checked = Boolean(permObj[actKey]);
          return `
            <td class="center">
              <input type="checkbox" class="submit-row-checkbox perm-chk"
                data-page="${escapeAttr(pg.key)}"
                data-action="${escapeAttr(actKey)}"
                ${checked ? 'checked' : ''}
                ${isSuper ? 'disabled' : ''}
                aria-label="${escapeAttr(pg.name)}-${escapeAttr(actKey)}">
            </td>
          `;
        }).join('');

        rowsHtml.push(`
          <tr>
            ${moduleCell}
            <td style="font-weight: 600; color: #14264b;">${escapeHtml(pg.name)}</td>
            <td class="center">
              <input type="checkbox" class="submit-row-checkbox row-all-chk"
                data-page="${escapeAttr(pg.key)}"
                ${allChecked ? 'checked' : ''}
                ${isSuper ? 'disabled' : ''}
                title="全選 / 取消此功能所有權限">
            </td>
            ${actionCells}
          </tr>
        `);
      });
    });

    tbody.innerHTML = rowsHtml.join('') || `<tr><td colspan="11" class="empty">查無功能項目</td></tr>`;

    if (isSuper) return;

    thead.querySelectorAll('.col-all-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const actKey = e.currentTarget.dataset.action;
        const isChecked = e.currentTarget.checked;
        visiblePages.forEach(pg => {
          if (!(pg.actions || []).includes(actKey)) return;
          if (!draftRole.permissions[pg.key]) draftRole.permissions[pg.key] = {};
          draftRole.permissions[pg.key][actKey] = isChecked;
          if (actKey !== 'view' && isChecked) {
            draftRole.permissions[pg.key].view = true;
          } else if (actKey === 'view' && !isChecked) {
            ALL_ACTION_KEYS.forEach(k => { draftRole.permissions[pg.key][k] = false; });
          }
        });
        renderMatrixTable();
        syncDirtyUI();
      });
    });

    tbody.querySelectorAll('.perm-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const pgKey = e.currentTarget.dataset.page;
        const actKey = e.currentTarget.dataset.action;
        const isChecked = e.currentTarget.checked;
        if (!draftRole.permissions[pgKey]) draftRole.permissions[pgKey] = {};
        draftRole.permissions[pgKey][actKey] = isChecked;

        if (actKey !== 'view' && isChecked) {
          draftRole.permissions[pgKey].view = true;
        } else if (actKey === 'view' && !isChecked) {
          ALL_ACTION_KEYS.forEach(k => { draftRole.permissions[pgKey][k] = false; });
        }
        renderMatrixTable();
        syncDirtyUI();
      });
    });

    tbody.querySelectorAll('.row-all-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const pgKey = e.currentTarget.dataset.page;
        const isChecked = e.currentTarget.checked;
        let supportedActions = [];
        modulesList.forEach(m => {
          const found = (m.pages || []).find(p => p.key === pgKey);
          if (found) supportedActions = found.actions || [];
        });
        if (!draftRole.permissions[pgKey]) draftRole.permissions[pgKey] = {};
        supportedActions.forEach(act => {
          draftRole.permissions[pgKey][act] = isChecked;
        });
        renderMatrixTable();
        syncDirtyUI();
      });
    });
  };

  // ==================== 大規模指派人員名單（搜尋、勾選批次移除、分頁） ====================
  const membersPager = window.CTA.createPagination({
    containerId: 'members-pagination',
    perPageId: 'members-per-page-select',
    prevId: 'members-page-prev',
    nextId: 'members-page-next',
    numbersId: 'members-page-numbers',
    totalPagesId: 'members-total-pages',
    totalItemsId: 'members-total-items',
    onChange: () => renderMembersTable()
  });

  const getFilteredAssignedMembers = () => {
    if (!draftRole || !Array.isArray(draftRole.members)) return [];
    const kw = cleanTrim($('assigned-member-filter').value).toLowerCase();
    if (!kw) return draftRole.members;
    return draftRole.members.filter(m => {
      const otherRoles = savedRoles
        .filter(r => r.id !== draftRole.id && (r.members || []).some(rm => rm.ldap.toLowerCase() === m.ldap.toLowerCase()))
        .map(r => r.name)
        .join(' ');
      const teams = (crewTeamMap[m.ldap.toLowerCase()] || []).join(' ');
      const hay = `${m.ldap} ${m.name} ${teams} ${otherRoles}`.toLowerCase();
      return hay.includes(kw);
    });
  };

  const syncAssignedSelectionUI = (pageRows) => {
    const validLdaps = new Set((draftRole?.members || []).map(m => m.ldap.toLowerCase()));
    Array.from(selectedAssignedLdaps).forEach(l => {
      if (!validLdaps.has(l)) selectedAssignedLdaps.delete(l);
    });

    const count = selectedAssignedLdaps.size;
    $('assigned-selected-hint').textContent = `已勾選 ${count} 人`;
    $('btn-batch-remove-members').disabled = count === 0;

    const checkAll = $('check-all-assigned-members');
    if (!pageRows || pageRows.length === 0) {
      checkAll.checked = false;
      checkAll.indeterminate = false;
      checkAll.disabled = true;
    } else {
      checkAll.disabled = false;
      const pageCheckedCount = pageRows.filter(m => selectedAssignedLdaps.has(m.ldap.toLowerCase())).length;
      checkAll.checked = pageCheckedCount === pageRows.length;
      checkAll.indeterminate = pageCheckedCount > 0 && pageCheckedCount < pageRows.length;
    }
  };

  const renderMembersTable = () => {
    if (!draftRole) return;
    const tbody = $('role-members-tbody');
    const allMembers = Array.isArray(draftRole.members) ? draftRole.members : [];
    $('role-member-count').textContent = String(allMembers.length);

    const filtered = getFilteredAssignedMembers();
    const isFiltering = cleanTrim($('assigned-member-filter').value).length > 0;
    $('assigned-filter-summary').textContent = isFiltering
      ? `篩選結果：${filtered.length} / ${allMembers.length} 人`
      : `共 ${allMembers.length} 人`;

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty">${allMembers.length === 0 ? '此群組尚未指派任何人員（可於上方貼上多筆 LDAP 帳號或點擊「從組織名單挑選」）' : '查無相符的指派人員'}</td></tr>`;
      membersPager.render(0, 1, 1);
      syncAssignedSelectionUI([]);
      return;
    }

    const perPage = membersPager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
    const currentPage = Math.min(Math.max(1, membersPager.getPage()), totalPages);
    const startIdx = (currentPage - 1) * perPage;
    const pageData = filtered.slice(startIdx, startIdx + perPage);
    membersPager.render(filtered.length, totalPages, currentPage);

    tbody.innerHTML = pageData.map((m, idx) => {
      const lowerLdap = m.ldap.toLowerCase();
      const isChecked = selectedAssignedLdaps.has(lowerLdap);
      const teams = crewTeamMap[lowerLdap] || [];
      const teamsHtml = teams.length > 0
        ? teams.map(t => `<span style="display:inline-block; background:#f1f5f9; color:#334155; font-size:12px; padding:2px 7px; border-radius:4px; margin-right:4px;">${escapeHtml(t)}</span>`).join('')
        : '<span class="blank">—</span>';

      const otherRoles = savedRoles
        .filter(r => r.id !== draftRole.id && (r.members || []).some(rm => rm.ldap.toLowerCase() === lowerLdap))
        .map(r => r.name);
      const otherHtml = otherRoles.length > 0
        ? otherRoles.map(rn => `<span class="pill" style="margin-right: 4px; font-size: 12px; padding: 3px 8px;">${escapeHtml(rn)}</span>`).join('')
        : '<span class="blank">無</span>';

      return `
        <tr class="${isChecked ? 'is-editing-row' : ''}">
          <td class="center">
            <input type="checkbox" class="submit-row-checkbox assigned-member-chk" data-ldap="${escapeAttr(lowerLdap)}" ${isChecked ? 'checked' : ''} aria-label="勾選 ${escapeAttr(m.name)}">
          </td>
          <td class="center">${startIdx + idx + 1}</td>
          <td style="font-weight: 600; color: #0869ed;">${escapeHtml(m.ldap)}</td>
          <td style="font-weight: 600; color: #14264b;">${escapeHtml(m.name)}</td>
          <td>${teamsHtml}</td>
          <td>${otherHtml}</td>
          <td class="center">
            <button type="button" class="btn btn-danger-solid small btn-remove-member" data-ldap="${escapeAttr(lowerLdap)}">移除</button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.assigned-member-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const l = e.currentTarget.dataset.ldap;
        if (e.currentTarget.checked) selectedAssignedLdaps.add(l);
        else selectedAssignedLdaps.delete(l);
        syncAssignedSelectionUI(pageData);
        const tr = e.currentTarget.closest('tr');
        if (tr) tr.classList.toggle('is-editing-row', e.currentTarget.checked);
      });
    });

    tbody.querySelectorAll('.btn-remove-member').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const l = e.currentTarget.dataset.ldap;
        const target = draftRole.members.find(m => m.ldap.toLowerCase() === l);
        if (!target) return;
        openConfirmModal(
          `確定要將「<strong>${escapeHtml(target.name)} (${escapeHtml(target.ldap)})</strong>」從此群組移除嗎？`,
          { title: '移除人員確認', okClass: 'btn btn-danger-solid', okText: '移除' },
          () => {
            draftRole.members = draftRole.members.filter(m => m.ldap.toLowerCase() !== l);
            selectedAssignedLdaps.delete(l);
            renderMembersTable();
            renderRoleList();
            syncDirtyUI();
            toast(`已從群組移除「${target.name}」`);
          }
        );
      });
    });

    syncAssignedSelectionUI(pageData);
  };

  $('check-all-assigned-members').addEventListener('change', (e) => {
    const filtered = getFilteredAssignedMembers();
    const perPage = membersPager.getPerPage();
    const currentPage = membersPager.getPage();
    const pageData = filtered.slice((currentPage - 1) * perPage, currentPage * perPage);
    pageData.forEach(m => {
      const l = m.ldap.toLowerCase();
      if (e.currentTarget.checked) selectedAssignedLdaps.add(l);
      else selectedAssignedLdaps.delete(l);
    });
    renderMembersTable();
  });

  $('assigned-member-filter').addEventListener('input', () => {
    membersPager.setPage(1);
    renderMembersTable();
  });

  // 批次移除所選人員
  $('btn-batch-remove-members').addEventListener('click', () => {
    if (!draftRole || selectedAssignedLdaps.size === 0) return;
    const count = selectedAssignedLdaps.size;
    openConfirmModal(
      `確定要批次移除已勾選的 <strong>${count}</strong> 位人員嗎？`,
      { title: '批次移除確認', okClass: 'btn btn-danger-solid', okText: '確定移除' },
      () => {
        draftRole.members = draftRole.members.filter(m => !selectedAssignedLdaps.has(m.ldap.toLowerCase()));
        selectedAssignedLdaps.clear();
        renderMembersTable();
        renderRoleList();
        syncDirtyUI();
        toast(`已批次移除 ${count} 位人員`);
      }
    );
  });

  // 多筆貼上匯入 LDAP 帳號
  $('btn-batch-add-members').addEventListener('click', () => {
    if (!draftRole) return;
    const textarea = $('role-ldap-batch-input');
    const raw = cleanTrim(textarea.value);
    if (!raw) {
      textarea.classList.add('highlight-error');
      openAlertModal('請先輸入或貼上至少一筆 LDAP 帳號！', () => textarea.focus());
      return;
    }
    textarea.classList.remove('highlight-error');

    const tokens = raw.split(/[\s,;，；、\n\r\t]+/).map(t => cleanTrim(t)).filter(Boolean);
    const uniqueTokens = Array.from(new Set(tokens.map(t => t.toLowerCase())));

    const directoryMap = new Map(Object.entries(ldapDirectory).map(([k, v]) => [k.toLowerCase(), { ldap: k, name: v }]));
    const existingSet = new Set((draftRole.members || []).map(m => m.ldap.toLowerCase()));

    let addedCount = 0;
    let duplicateCount = 0;
    const invalidTokens = [];

    uniqueTokens.forEach(lowerToken => {
      const person = directoryMap.get(lowerToken);
      if (!person) {
        invalidTokens.push(lowerToken);
        return;
      }
      if (existingSet.has(lowerToken)) {
        duplicateCount++;
        return;
      }
      draftRole.members.unshift({ ldap: person.ldap, name: person.name });
      existingSet.add(lowerToken);
      addedCount++;
    });

    if (addedCount > 0) {
      textarea.value = '';
      membersPager.setPage(1);
      renderMembersTable();
      renderRoleList();
      syncDirtyUI();
    }

    const summaryLines = [
      `成功加入：<strong>${addedCount}</strong> 人`,
      duplicateCount > 0 ? `略過重複名單：${duplicateCount} 人` : '',
      invalidTokens.length > 0 ? `<span style="color:#d93159;">查無此帳號（${invalidTokens.length} 筆）：${escapeHtml(invalidTokens.slice(0, 10).join(', '))}${invalidTokens.length > 10 ? '...' : ''}</span>` : ''
    ].filter(Boolean).join('<br>');

    if (invalidTokens.length > 0 || addedCount === 0) {
      openAlertModal(summaryLines);
    } else {
      toast(`已批次加入 ${addedCount} 位人員${duplicateCount > 0 ? `（略過 ${duplicateCount} 位重複）` : ''}`);
    }
  });

  $('role-ldap-batch-input').addEventListener('input', (e) => e.target.classList.remove('highlight-error'));

  // ==================== 從組織人員名單挑選彈窗（大規模多選） ====================
  const closeMemberPickerModal = () => $('member-picker-modal').classList.add('hidden');
  $('close-member-picker').addEventListener('click', closeMemberPickerModal);
  $('btn-member-picker-cancel').addEventListener('click', closeMemberPickerModal);
  window.CTA.registerModalEsc('member-picker-modal', closeMemberPickerModal);

  const getAllOrgPeople = () => {
    return Object.entries(ldapDirectory)
      .map(([ldap, name]) => ({
        ldap,
        name,
        lower: ldap.toLowerCase(),
        teams: crewTeamMap[ldap.toLowerCase()] || []
      }))
      .sort((a, b) => a.ldap.localeCompare(b.ldap, 'en', { numeric: true }));
  };

  const getFilteredPickerPeople = () => {
    const teamFilter = $('picker-team-filter').value || 'ALL';
    const kw = cleanTrim($('picker-keyword-input').value).toLowerCase();
    return getAllOrgPeople().filter(p => {
      if (teamFilter !== 'ALL' && !p.teams.includes(teamFilter)) return false;
      if (!kw) return true;
      return `${p.ldap} ${p.name} ${p.teams.join(' ')}`.toLowerCase().includes(kw);
    });
  };

  const syncPickerCountUI = (visiblePeople) => {
    const cnt = pickerSelectedLdaps.size;
    $('picker-selected-count').textContent = String(cnt);
    $('picker-confirm-btn-count').textContent = String(cnt);
    $('btn-member-picker-confirm').disabled = cnt === 0;

    const existingSet = new Set((draftRole?.members || []).map(m => m.ldap.toLowerCase()));
    const selectableVisible = (visiblePeople || []).filter(p => !existingSet.has(p.lower));
    const checkAllEl = $('picker-check-all-visible');
    if (selectableVisible.length === 0) {
      checkAllEl.checked = false;
      checkAllEl.indeterminate = false;
      checkAllEl.disabled = true;
    } else {
      checkAllEl.disabled = false;
      const checkedCnt = selectableVisible.filter(p => pickerSelectedLdaps.has(p.lower)).length;
      checkAllEl.checked = checkedCnt === selectableVisible.length;
      checkAllEl.indeterminate = checkedCnt > 0 && checkedCnt < selectableVisible.length;
    }
  };

  const renderMemberPickerTable = () => {
    const tbody = $('member-picker-tbody');
    const existingSet = new Set((draftRole?.members || []).map(m => m.ldap.toLowerCase()));
    const visible = getFilteredPickerPeople();

    if (visible.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty">查無相符人員</td></tr>`;
      syncPickerCountUI([]);
      return;
    }

    tbody.innerHTML = visible.map(p => {
      const alreadyIn = existingSet.has(p.lower);
      const isChecked = alreadyIn || pickerSelectedLdaps.has(p.lower);
      const teamsText = p.teams.length > 0 ? p.teams.join('、') : '—';
      const statusHtml = alreadyIn
        ? '<span class="status-badge approved">已在此群組</span>'
        : (isChecked ? '<span class="status-badge new-apply">已勾選</span>' : '<span class="blank">未加入</span>');
      return `
        <tr class="${isChecked && !alreadyIn ? 'is-checked' : ''}" style="${alreadyIn ? 'opacity:0.65;' : 'cursor:pointer;'}">
          <td class="center">
            <input type="checkbox" class="submit-row-checkbox picker-person-chk" data-ldap="${escapeAttr(p.lower)}" ${isChecked ? 'checked' : ''} ${alreadyIn ? 'disabled' : ''}>
          </td>
          <td style="font-weight: 600; color: #0869ed;">${escapeHtml(p.ldap)}</td>
          <td style="font-weight: 600; color: #14264b;">${escapeHtml(p.name)}</td>
          <td>${escapeHtml(teamsText)}</td>
          <td class="center">${statusHtml}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('tr').forEach(tr => {
      const chk = tr.querySelector('.picker-person-chk');
      if (!chk || chk.disabled) return;
      chk.addEventListener('click', (e) => {
        e.stopPropagation();
        const l = chk.dataset.ldap;
        if (chk.checked) pickerSelectedLdaps.add(l);
        else pickerSelectedLdaps.delete(l);
        renderMemberPickerTable();
      });
      tr.addEventListener('click', () => {
        const l = chk.dataset.ldap;
        if (pickerSelectedLdaps.has(l)) pickerSelectedLdaps.delete(l);
        else pickerSelectedLdaps.add(l);
        renderMemberPickerTable();
      });
    });

    syncPickerCountUI(visible);
  };

  $('btn-open-member-picker').addEventListener('click', () => {
    if (!draftRole) return;
    pickerSelectedLdaps.clear();
    $('picker-keyword-input').value = '';

    // 填充和氣組隊篩選下拉
    const allTeamsSet = new Set();
    Object.values(crewTeamMap).forEach(arr => arr.forEach(t => allTeamsSet.add(t)));
    const teamSel = $('picker-team-filter');
    teamSel.innerHTML = `<option value="ALL" selected>全部和氣組隊</option>` +
      Array.from(allTeamsSet).sort().map(t => `<option value="${escapeAttr(t)}">${escapeHtml(t)}</option>`).join('');

    renderMemberPickerTable();
    $('member-picker-modal').classList.remove('hidden');
    setTimeout(() => $('picker-keyword-input').focus(), 20);
  });

  $('picker-team-filter').addEventListener('change', renderMemberPickerTable);
  $('picker-keyword-input').addEventListener('input', renderMemberPickerTable);

  $('picker-check-all-visible').addEventListener('change', (e) => {
    const existingSet = new Set((draftRole?.members || []).map(m => m.ldap.toLowerCase()));
    const visible = getFilteredPickerPeople().filter(p => !existingSet.has(p.lower));
    visible.forEach(p => {
      if (e.currentTarget.checked) pickerSelectedLdaps.add(p.lower);
      else pickerSelectedLdaps.delete(p.lower);
    });
    renderMemberPickerTable();
  });

  $('btn-picker-select-filtered').addEventListener('click', () => {
    const existingSet = new Set((draftRole?.members || []).map(m => m.ldap.toLowerCase()));
    getFilteredPickerPeople().forEach(p => {
      if (!existingSet.has(p.lower)) pickerSelectedLdaps.add(p.lower);
    });
    renderMemberPickerTable();
  });

  $('btn-picker-clear-selection').addEventListener('click', () => {
    pickerSelectedLdaps.clear();
    renderMemberPickerTable();
  });

  $('btn-member-picker-confirm').addEventListener('click', () => {
    if (!draftRole || pickerSelectedLdaps.size === 0) return;
    const directoryMap = new Map(Object.entries(ldapDirectory).map(([k, v]) => [k.toLowerCase(), { ldap: k, name: v }]));
    const existingSet = new Set((draftRole.members || []).map(m => m.ldap.toLowerCase()));

    let added = 0;
    pickerSelectedLdaps.forEach(l => {
      if (existingSet.has(l)) return;
      const person = directoryMap.get(l);
      if (person) {
        draftRole.members.unshift({ ldap: person.ldap, name: person.name });
        existingSet.add(l);
        added++;
      }
    });

    closeMemberPickerModal();
    if (added > 0) {
      membersPager.setPage(1);
      renderMembersTable();
      renderRoleList();
      syncDirtyUI();
      toast(`已從組織名單加入 ${added} 位人員`);
    }
  });

  // 子頁籤切換
  const switchSubTab = (tabName) => {
    activeSubTab = tabName === 'members' ? 'members' : 'matrix';
    $('tab-role-matrix').classList.toggle('active', activeSubTab === 'matrix');
    $('tab-role-matrix').setAttribute('aria-selected', activeSubTab === 'matrix' ? 'true' : 'false');
    $('tab-role-members').classList.toggle('active', activeSubTab === 'members');
    $('tab-role-members').setAttribute('aria-selected', activeSubTab === 'members' ? 'true' : 'false');

    $('subpanel-role-matrix').classList.toggle('hidden', activeSubTab !== 'matrix');
    $('subpanel-role-members').classList.toggle('hidden', activeSubTab !== 'members');
  };

  $('tab-role-matrix').addEventListener('click', () => switchSubTab('matrix'));
  $('tab-role-members').addEventListener('click', () => switchSubTab('members'));

  $('role-search-input').addEventListener('input', renderRoleList);
  $('filter-module-select').addEventListener('change', renderMatrixTable);

  // 快捷權限按鈕
  $('btn-check-all-view').addEventListener('click', () => {
    if (!draftRole || draftRole.isSuperAdmin) return;
    modulesList.forEach(m => {
      (m.pages || []).forEach(pg => {
        if (!draftRole.permissions[pg.key]) draftRole.permissions[pg.key] = {};
        ALL_ACTION_KEYS.forEach(k => { draftRole.permissions[pg.key][k] = (k === 'view'); });
      });
    });
    renderMatrixTable();
    syncDirtyUI();
    toast('已套用「僅檢視」唯讀權限');
  });

  $('btn-uncheck-all').addEventListener('click', () => {
    if (!draftRole || draftRole.isSuperAdmin) return;
    modulesList.forEach(m => {
      (m.pages || []).forEach(pg => {
        if (!draftRole.permissions[pg.key]) draftRole.permissions[pg.key] = {};
        ALL_ACTION_KEYS.forEach(k => { draftRole.permissions[pg.key][k] = false; });
      });
    });
    renderMatrixTable();
    syncDirtyUI();
    toast('已取消全部勾選');
  });

  // 還原與儲存
  $('btn-role-revert').addEventListener('click', () => {
    if (!isDirty()) return;
    openConfirmModal(
      `確定要還原「<strong>${escapeHtml(draftRole.name)}</strong>」尚未儲存的變更嗎？`,
      { title: '還原確認', okClass: 'btn primary', okText: '確定還原' },
      () => {
        selectRole(activeRoleId, false);
        toast('已還原變更');
      }
    );
  });

  $('btn-role-save').addEventListener('click', () => {
    if (!isDirty()) return;
    openConfirmModal(
      `確定要儲存「<strong>${escapeHtml(draftRole.name)}</strong>」的權限與人員設定（共 ${(draftRole.members || []).length} 人）嗎？`,
      { title: '儲存權限確認', okClass: 'btn primary', okText: '確定儲存' },
      () => {
        const idx = savedRoles.findIndex(r => r.id === activeRoleId);
        if (idx !== -1) {
          savedRoles[idx] = cloneRole(draftRole);
          saveRolesToStorage();
          renderRoleList();
          syncDirtyUI();
          toast(`已成功儲存「${draftRole.name}」的權限設定`);
        }
      }
    );
  });

  // 新增 / 編輯 / 複製權限群組彈窗（無工程師代碼欄位）
  const closeRoleInfoModal = () => $('role-info-modal').classList.add('hidden');
  $('close-role-info-modal').addEventListener('click', closeRoleInfoModal);
  $('btn-role-info-cancel').addEventListener('click', closeRoleInfoModal);
  window.CTA.registerModalEsc('role-info-modal', closeRoleInfoModal);

  $('btn-create-role').addEventListener('click', () => {
    roleModalMode = 'create';
    $('role-info-modal-title').textContent = '新增權限群組';
    $('modal-role-name').value = '';
    $('modal-role-desc').value = '';
    $('modal-role-status-row').classList.remove('hidden');
    document.querySelector('input[name="modal-role-status"][value="啟用"]').checked = true;
    $('modal-role-name').classList.remove('highlight-error');
    $('role-info-modal').classList.remove('hidden');
    setTimeout(() => $('modal-role-name').focus(), 20);
  });

  $('btn-copy-role').addEventListener('click', () => {
    if (!draftRole) return;
    roleModalMode = 'copy';
    $('role-info-modal-title').textContent = `複製群組權限（來源：${draftRole.name}）`;
    $('modal-role-name').value = `${draftRole.name} - 副本`;
    $('modal-role-desc').value = draftRole.description || '';
    $('modal-role-status-row').classList.remove('hidden');
    document.querySelector('input[name="modal-role-status"][value="啟用"]').checked = true;
    $('modal-role-name').classList.remove('highlight-error');
    $('role-info-modal').classList.remove('hidden');
    setTimeout(() => {
      $('modal-role-name').focus();
      $('modal-role-name').select();
    }, 20);
  });

  $('btn-edit-role-info').addEventListener('click', () => {
    if (!draftRole) return;
    roleModalMode = 'edit';
    $('role-info-modal-title').textContent = '編輯群組基本資訊';
    $('modal-role-name').value = draftRole.name || '';
    $('modal-role-desc').value = draftRole.description || '';
    $('modal-role-status-row').classList.toggle('hidden', Boolean(draftRole.isSuperAdmin));
    const st = draftRole.status === '停用' ? '停用' : '啟用';
    document.querySelector(`input[name="modal-role-status"][value="${st}"]`).checked = true;
    $('modal-role-name').classList.remove('highlight-error');
    $('role-info-modal').classList.remove('hidden');
    setTimeout(() => $('modal-role-name').focus(), 20);
  });

  $('btn-role-info-confirm').addEventListener('click', () => {
    const rName = cleanTrim($('modal-role-name').value);
    const rDesc = cleanTrim($('modal-role-desc').value);
    const rStatus = document.querySelector('input[name="modal-role-status"]:checked')?.value || '啟用';

    $('modal-role-name').classList.remove('highlight-error');
    if (!rName) {
      $('modal-role-name').classList.add('highlight-error');
      openAlertModal('請輸入群組名稱！', () => $('modal-role-name').focus());
      return;
    }

    if (roleModalMode === 'create' || roleModalMode === 'copy') {
      if (savedRoles.some(r => r.name === rName)) {
        $('modal-role-name').classList.add('highlight-error');
        openAlertModal(`群組名稱「${rName}」已存在，請使用其他名稱！`, () => $('modal-role-name').focus());
        return;
      }
      const basePerms = {};
      modulesList.forEach(m => {
        (m.pages || []).forEach(pg => {
          basePerms[pg.key] = {};
          ALL_ACTION_KEYS.forEach(k => {
            basePerms[pg.key][k] = (roleModalMode === 'copy' && draftRole && draftRole.permissions[pg.key])
              ? Boolean(draftRole.permissions[pg.key][k])
              : false;
          });
        });
      });
      const newRole = {
        id: 'custom_' + Date.now(),
        name: rName,
        description: rDesc,
        isSuperAdmin: false,
        status: rStatus,
        members: [],
        permissions: basePerms
      };
      savedRoles.push(newRole);
      saveRolesToStorage();
      closeRoleInfoModal();
      selectRole(newRole.id, false);
      toast(roleModalMode === 'copy'
        ? `已複製權限並建立新群組「${rName}」`
        : `已新增權限群組「${rName}」`);
    } else if (draftRole) {
      draftRole.name = rName;
      draftRole.description = rDesc;
      if (!draftRole.isSuperAdmin) draftRole.status = rStatus;
      closeRoleInfoModal();
      renderRoleList();
      renderRoleDetail();
      toast('已更新群組資訊（請記得點擊「儲存」）');
    }
  });

  // 刪除任何非總管理者的自定義群組
  $('btn-delete-role').addEventListener('click', () => {
    if (!draftRole || draftRole.isSuperAdmin) return;
    openConfirmModal(
      `確定要刪除群組「<strong>${escapeHtml(draftRole.name)}</strong>」嗎？`,
      { title: '刪除群組確認', okClass: 'btn btn-danger-solid', okText: '確定刪除' },
      () => {
        savedRoles = savedRoles.filter(r => r.id !== draftRole.id);
        saveRolesToStorage();
        closeRoleInfoModal();
        if (savedRoles.length > 0) {
          selectRole(savedRoles[0].id, false);
        }
        renderRoleList();
        toast('已刪除群組');
      }
    );
  });

  window.CTA.bindFormLeaveGuard({ isActive: () => isDirty() });

  loadInitialData();
});
