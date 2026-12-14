// 系統設定｜管理員設定 (CTA Admin & User Permission Management)
(() => {
  'use strict';

  const ROLE_STORAGE_KEY = 'cta_role_permissions_v1';
  const ACTIONS_META = [
    { key: 'view', label: '檢視' },
    { key: 'create', label: '新增' },
    { key: 'edit', label: '編輯' },
    { key: 'delete', label: '刪除' },
    { key: 'approve', label: '審核／簽收' },
    { key: 'remit', label: '匯款' },
    { key: 'ledger', label: '列帳' },
    { key: 'export', label: '匯出報表' }
  ];

  let catalogModules = [];
  let rolesList = [];
  let userOverrides = {};
  let originalSnapshot = '';

  let hasSearched = false;
  let filterTierId = 'ALL';
  let filterKeyword = '';
  let currentPage = 1;
  let perPage = 10;
  let selectedLdaps = new Set();

  // 僅收錄系統正式 LDAP 目錄人員（Key 為小寫 LDAP，value 為 { ldap, name }）
  let validLdapMap = new Map();
  let validLdapList = [];

  let editModalMode = 'create'; // 'create' | 'edit'
  let editingTargetLdap = '';

  let activeUserPermLdap = '';
  let activeUserPermDraft = null;
  let userPermModuleFilter = 'ALL';

  const deepClone = (obj) => JSON.parse(JSON.stringify(obj));

  const esc = (str) => String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const showToast = (msg, type) => {
    if (window.CTA && typeof window.CTA.toast === 'function') {
      window.CTA.toast(msg, type);
    }
  };

  const showAlert = (msg, onClose = null) => {
    if (window.CTA && typeof window.CTA.alert === 'function') {
      window.CTA.alert(msg, onClose);
    } else {
      alert(msg);
      if (typeof onClose === 'function') onClose();
    }
  };

  const showConfirm = (msg, optionsOrOkText, onOk, title = '操作確認') => {
    if (window.CTA && typeof window.CTA.confirm === 'function') {
      window.CTA.confirm(msg, optionsOrOkText, onOk, title);
    } else if (confirm(msg)) {
      if (typeof onOk === 'function') onOk();
    }
  };

  const lookupValidStaff = (rawLdap) => {
    const cleaned = String(rawLdap || '').trim().toLowerCase();
    if (!cleaned) return null;
    return validLdapMap.get(cleaned) || null;
  };

  const isDirty = () => JSON.stringify({ roles: rolesList, userOverrides }) !== originalSnapshot;

  const updateDirtyUI = () => {
    const dirty = isDirty();
    const hint = document.getElementById('admin-dirty-hint');
    const revertBtn = document.getElementById('btn-admin-revert');
    const saveBtn = document.getElementById('btn-admin-save');
    if (hint) {
      hint.textContent = dirty
        ? '偵測到尚未儲存的變更，請點擊右下角「儲存」以同步全站權限設定'
        : '目前尚未有未儲存的變更';
      hint.style.color = dirty ? '#b45309' : '#64748b';
      hint.style.fontWeight = dirty ? '600' : '400';
    }
    if (revertBtn) revertBtn.disabled = !dirty;
    if (saveBtn) saveBtn.disabled = !dirty;
  };

  const buildEmptyPermissions = () => {
    const perms = {};
    catalogModules.forEach(mod => {
      (mod.pages || []).forEach(pg => {
        perms[pg.key] = {
          view: false, create: false, edit: false, delete: false,
          approve: false, remit: false, ledger: false, export: false
        };
      });
    });
    return perms;
  };

  const loadStaffDirectory = async () => {
    if (!window.CTA || typeof window.CTA.loadUnifiedSharedMaster !== 'function') return;
    const sharedJson = await window.CTA.loadUnifiedSharedMaster();

    const ldapDir = (window.CTA && typeof window.CTA.mergeLdapDirectory === 'function')
      ? window.CTA.mergeLdapDirectory(sharedJson && sharedJson.ldapDirectory)
      : ((sharedJson && sharedJson.ldapDirectory) || {});

    validLdapMap.clear();
    validLdapList = [];

    Object.entries(ldapDir).forEach(([rawLdap, rawName]) => {
      const cleanLdap = String(rawLdap || '').trim();
      const lowerKey = cleanLdap.toLowerCase();
      if (!cleanLdap || validLdapMap.has(lowerKey)) return;

      const item = {
        ldap: cleanLdap,
        name: String(rawName || cleanLdap).trim()
      };
      validLdapMap.set(lowerKey, item);
      validLdapList.push(item);
    });
  };

  const loadInitialData = async () => {
    const loader = document.getElementById('admin-loading');
    if (loader) loader.classList.remove('hidden');

    try {
      await loadStaffDirectory();
      const baseJson = (window.CTA && typeof window.CTA.fetchJson === 'function')
        ? await window.CTA.fetchJson('json/role_permissions_data.json')
        : null;

      if (baseJson && Array.isArray(baseJson.modules)) {
        catalogModules = baseJson.modules;
      }

      let loadedRoles = null;
      let loadedOverrides = {};
      try {
        const raw = localStorage.getItem(ROLE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.roles) && parsed.roles.length > 0) {
            if (window.CTA && window.CTA.hydratePayloadByPath) await window.CTA.hydratePayloadByPath('json/role_permissions_data.json', parsed);
            loadedRoles = parsed.roles;
          }
          if (parsed && parsed.userOverrides && typeof parsed.userOverrides === 'object') {
            loadedOverrides = parsed.userOverrides;
          }
        }
      } catch (_) {}

      if (!loadedRoles && baseJson && Array.isArray(baseJson.roles)) {
        loadedRoles = deepClone(baseJson.roles);
      }

      rolesList = loadedRoles || [];
      userOverrides = loadedOverrides || {};
      rolesList.forEach(r => {
        if (!Array.isArray(r.members)) r.members = [];
        // 僅保留存在於正式 LDAP 目錄的人員並同步最新姓名
        r.members = r.members
          .map(m => {
            const found = lookupValidStaff(m && m.ldap);
            if (!found) return null;
            return { ldap: found.ldap, name: found.name };
          })
          .filter(Boolean);
      });

      originalSnapshot = JSON.stringify({ roles: rolesList, userOverrides });
    } finally {
      if (loader) loader.classList.add('hidden');
    }
  };

  // 彙整所有管理員名單（以人員為中心，列出每位管理員所屬的全部權限層級）
  const buildAggregatedAdminList = () => {
    const map = new Map();
    rolesList.forEach(role => {
      (role.members || []).forEach(m => {
        const found = lookupValidStaff(m && m.ldap);
        const ldap = found ? found.ldap : String((m && m.ldap) || '').trim();
        if (!ldap) return;
        const lowerKey = ldap.toLowerCase();
        if (!map.has(lowerKey)) {
          map.set(lowerKey, {
            ldap,
            name: found ? found.name : (m.name || ldap),
            roles: []
          });
        }
        map.get(lowerKey).roles.push({
          id: role.id,
          name: role.name,
          isSuperAdmin: Boolean(role.isSuperAdmin),
          status: role.status || '啟用'
        });
      });
    });
    return Array.from(map.values());
  };

  const isAlreadyAdmin = (ldap) => {
    const lowerKey = String(ldap || '').trim().toLowerCase();
    if (!lowerKey) return false;
    return rolesList.some(r => (r.members || []).some(m => String(m.ldap || '').trim().toLowerCase() === lowerKey));
  };

  const renderTierFilterOptions = () => {
    const sel = document.getElementById('admin-filter-tier');
    if (!sel) return;
    const prevVal = sel.value || 'ALL';
    sel.innerHTML = '<option value="ALL">全部</option>'
      + rolesList.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
    if (Array.from(sel.options).some(o => o.value === prevVal)) {
      sel.value = prevVal;
    }
  };

  const renderAdminTable = () => {
    const tbody = document.getElementById('admin-manager-tbody');
    const pagWrap = document.getElementById('admin-pagination');
    const totalDisp = document.getElementById('admin-total-display');
    const selHint = document.getElementById('admin-selected-hint');
    const batchRemoveBtn = document.getElementById('btn-batch-remove-admins');
    const checkAllPage = document.getElementById('check-all-admins');
    if (!tbody) return;

    if (!hasSearched) {
      if (totalDisp) totalDisp.textContent = '0';
      if (selHint) selHint.textContent = '已勾選 0 人';
      if (batchRemoveBtn) batchRemoveBtn.disabled = true;
      if (checkAllPage) { checkAllPage.checked = false; checkAllPage.disabled = true; }
      tbody.innerHTML = '<tr><td colspan="8" class="empty">請選擇條件搜尋</td></tr>';
      if (pagWrap) pagWrap.classList.add('hidden');
      return;
    }

    const allAdmins = buildAggregatedAdminList();
    const kw = filterKeyword.trim().toLowerCase();

    const filtered = allAdmins.filter(adm => {
      if (filterTierId !== 'ALL' && !adm.roles.some(r => r.id === filterTierId)) return false;
      if (!kw) return true;
      const roleNames = adm.roles.map(r => r.name).join(' ').toLowerCase();
      return adm.ldap.toLowerCase().includes(kw)
        || adm.name.toLowerCase().includes(kw)
        || roleNames.includes(kw);
    });

    if (totalDisp) totalDisp.textContent = String(filtered.length);
    if (selHint) selHint.textContent = `已勾選 ${selectedLdaps.size} 人`;
    if (batchRemoveBtn) batchRemoveBtn.disabled = selectedLdaps.size === 0;

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIdx = (currentPage - 1) * perPage;
    const pageSlice = filtered.slice(startIdx, startIdx + perPage);

    if (pageSlice.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty">查無符合條件的管理員，請點擊右上角「+ 新增管理員」進行指派</td></tr>';
      if (checkAllPage) { checkAllPage.checked = false; checkAllPage.disabled = true; }
    } else {
      if (checkAllPage) {
        checkAllPage.disabled = false;
        checkAllPage.checked = pageSlice.every(a => selectedLdaps.has(a.ldap));
      }

      tbody.innerHTML = pageSlice.map((adm, idx) => {
        const isChecked = selectedLdaps.has(adm.ldap);
        const hasCustom = Boolean(userOverrides[adm.ldap] && Object.keys(userOverrides[adm.ldap]).length > 0);
        const tiersHtml = adm.roles.map(r => {
          const badgeClass = r.isSuperAdmin ? 'pill success' : 'pill';
          return `<span class="${badgeClass}" style="margin:2px 4px 2px 0;font-size:12px;">${esc(r.name)}</span>`;
        }).join('');

        return `
          <tr>
            <td class="center">
              <input type="checkbox" class="submit-row-checkbox admin-row-chk" data-ldap="${esc(adm.ldap)}" ${isChecked ? 'checked' : ''}>
            </td>
            <td class="center">${startIdx + idx + 1}</td>
            <td style="font-weight:600;color:#14264b;">${esc(adm.ldap)}</td>
            <td>${esc(adm.name)}</td>
            <td>${tiersHtml}</td>
            <td class="center">
              <button type="button" class="btn small btn-edit-admin-tiers" data-ldap="${esc(adm.ldap)}">編輯層級</button>
            </td>
            <td class="center">
              <button type="button" class="btn small ${hasCustom ? 'primary' : ''} btn-edit-admin-userperm" data-ldap="${esc(adm.ldap)}">
                ${hasCustom ? '個人權限（已微調）' : '個人權限'}
              </button>
            </td>
            <td class="center">
              <button type="button" class="btn small btn-danger-solid btn-remove-admin" data-ldap="${esc(adm.ldap)}">移除</button>
            </td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('.admin-row-chk').forEach(chk => {
        chk.addEventListener('change', (e) => {
          const ldap = e.target.dataset.ldap;
          if (e.target.checked) selectedLdaps.add(ldap);
          else selectedLdaps.delete(ldap);
          renderAdminTable();
        });
      });

      tbody.querySelectorAll('.btn-edit-admin-tiers').forEach(btn => {
        btn.addEventListener('click', () => openAdminEditModal('edit', btn.dataset.ldap));
      });

      tbody.querySelectorAll('.btn-edit-admin-userperm').forEach(btn => {
        btn.addEventListener('click', () => openUserPermModal(btn.dataset.ldap));
      });

      tbody.querySelectorAll('.btn-remove-admin').forEach(btn => {
        btn.addEventListener('click', () => {
          const ldap = btn.dataset.ldap;
          const info = lookupValidStaff(ldap) || { name: ldap };
          showConfirm(
            `確定要移除管理員「${esc(info.name)}（${esc(ldap)}）」的所有權限層級嗎？`,
            { title: '移除管理員確認', okClass: 'btn btn-danger-solid', okText: '確定移除' },
            () => {
              removeAdminCompletely(ldap);
              selectedLdaps.delete(ldap);
              renderAll();
              showToast(`已移除管理員「${info.name}」（請記得點擊儲存）`);
            }
          );
        });
      });
    }

    if (pagWrap) {
      pagWrap.classList.toggle('hidden', totalItems <= perPage);
      const totalPagesEl = document.getElementById('admin-total-pages');
      const totalItemsEl = document.getElementById('admin-total-items');
      const prevBtn = document.getElementById('admin-page-prev');
      const nextBtn = document.getElementById('admin-page-next');
      const numsEl = document.getElementById('admin-page-numbers');

      if (totalPagesEl) totalPagesEl.textContent = String(totalPages);
      if (totalItemsEl) totalItemsEl.textContent = String(totalItems);
      if (prevBtn) prevBtn.classList.toggle('disabled', currentPage <= 1);
      if (nextBtn) nextBtn.classList.toggle('disabled', currentPage >= totalPages);
      if (numsEl) {
        let btns = '';
        for (let p = 1; p <= totalPages; p += 1) {
          btns += `<button type="button" class="page-btn ${p === currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
        }
        numsEl.innerHTML = btns;
        numsEl.querySelectorAll('.page-btn').forEach(b => {
          b.addEventListener('click', () => {
            currentPage = Number(b.dataset.page) || 1;
            renderAdminTable();
          });
        });
      }
    }
  };

  const removeAdminCompletely = (ldap) => {
    const lowerKey = String(ldap || '').trim().toLowerCase();
    rolesList.forEach(r => {
      r.members = (r.members || []).filter(m => String(m.ldap || '').trim().toLowerCase() !== lowerKey);
    });
    delete userOverrides[ldap];
    delete userOverrides[lowerKey];
  };

  const setAdminAssignedTiers = (staffObj, targetRoleIds) => {
    if (!staffObj || !staffObj.ldap) return;
    const cleanLdap = staffObj.ldap;
    const cleanName = staffObj.name;
    const lowerKey = cleanLdap.toLowerCase();

    const targetSet = new Set(targetRoleIds);
    rolesList.forEach(r => {
      const hasMember = (r.members || []).some(m => String(m.ldap || '').trim().toLowerCase() === lowerKey);
      if (targetSet.has(r.id) && !hasMember) {
        if (!Array.isArray(r.members)) r.members = [];
        r.members.push({ ldap: cleanLdap, name: cleanName });
      } else if (!targetSet.has(r.id) && hasMember) {
        r.members = r.members.filter(m => String(m.ldap || '').trim().toLowerCase() !== lowerKey);
      }
    });
  };

  const renderAll = () => {
    renderTierFilterOptions();
    renderAdminTable();
    updateDirtyUI();
  };

  // ==================== 新增 / 編輯管理員權限層級彈窗 ====================
  const syncModalStaffPreview = (rawLdap) => {
    const nameInp = document.getElementById('admin-modal-name');
    const found = lookupValidStaff(rawLdap);
    if (nameInp) nameInp.value = found ? found.name : '';
  };

  const openAdminEditModal = (mode, ldap = '') => {
    editModalMode = mode;
    editingTargetLdap = ldap;

    const modal = document.getElementById('admin-edit-modal');
    const titleEl = document.getElementById('admin-edit-modal-title');
    const ldapInp = document.getElementById('admin-modal-ldap');
    const nameInp = document.getElementById('admin-modal-name');
    const pickBtn = document.getElementById('btn-admin-pick-org');
    const checklist = document.getElementById('admin-modal-tiers-checklist');
    const countBadge = document.getElementById('admin-modal-checked-count');
    if (!modal || !checklist) return;

    const enabledRoles = rolesList.filter(r => r.status !== '停用');
    let assignedIds = [];

    if (ldapInp) ldapInp.classList.remove('highlight-error');

    if (mode === 'create') {
      if (titleEl) titleEl.textContent = '新增管理員';
      if (ldapInp) { ldapInp.value = ''; ldapInp.readOnly = false; }
      if (nameInp) nameInp.value = '';
      if (pickBtn) pickBtn.classList.remove('hidden');
      assignedIds = [];
    } else {
      const info = lookupValidStaff(ldap) || { ldap, name: ldap };
      if (titleEl) titleEl.textContent = `編輯管理員權限層級｜${info.name}（${info.ldap}）`;
      if (ldapInp) { ldapInp.value = info.ldap; ldapInp.readOnly = true; }
      if (nameInp) nameInp.value = info.name;
      if (pickBtn) pickBtn.classList.add('hidden');
      const lowerKey = info.ldap.toLowerCase();
      assignedIds = rolesList
        .filter(r => (r.members || []).some(m => String(m.ldap || '').trim().toLowerCase() === lowerKey))
        .map(r => r.id);
    }

    const assignedSet = new Set(assignedIds);
    checklist.innerHTML = enabledRoles.map(r => `
      <label style="display:flex;align-items:center;gap:10px;font-size:15px;color:#14264b;cursor:pointer;">
        <input type="checkbox" class="admin-tier-chk" value="${esc(r.id)}" ${assignedSet.has(r.id) ? 'checked' : ''}>
        <span>${esc(r.name)}</span>
      </label>
    `).join('');

    const syncCheckedCount = () => {
      const cnt = checklist.querySelectorAll('.admin-tier-chk:checked').length;
      if (countBadge) countBadge.textContent = `已選 ${cnt} 個`;
    };
    syncCheckedCount();
    checklist.querySelectorAll('.admin-tier-chk').forEach(chk => {
      chk.addEventListener('change', syncCheckedCount);
    });

    modal.classList.remove('hidden');
    if (mode === 'create' && ldapInp) ldapInp.focus();
  };

  const closeAdminEditModal = () => {
    const modal = document.getElementById('admin-edit-modal');
    if (modal) modal.classList.add('hidden');
  };

  // ==================== 組織名單快速挑選小視窗 ====================
  const renderOrgQuickPicker = (kw = '') => {
    const tbody = document.getElementById('org-quick-picker-tbody');
    if (!tbody) return;
    const q = kw.trim().toLowerCase();
    const list = validLdapList.filter(s =>
      !q || s.ldap.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );
    tbody.innerHTML = list.map(s => {
      const alreadyAdded = isAlreadyAdmin(s.ldap);
      const actionHtml = alreadyAdded
        ? `<span class="pill" style="font-size:12px;">已設定</span>`
        : `<button type="button" class="btn primary small btn-pick-one-org" data-ldap="${esc(s.ldap)}">選用</button>`;
      return `
        <tr>
          <td style="font-weight:600;">${esc(s.ldap)}</td>
          <td>${esc(s.name)}</td>
          <td class="center">${actionHtml}</td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="3" class="empty">查無符合條件的 LDAP 人員</td></tr>';

    tbody.querySelectorAll('.btn-pick-one-org').forEach(btn => {
      btn.addEventListener('click', () => {
        const picked = lookupValidStaff(btn.dataset.ldap);
        if (!picked) return;
        if (isAlreadyAdmin(picked.ldap)) {
          showAlert(`${picked.ldap} 管理員已存在，不可重複新增！`);
          return;
        }
        const ldapInp = document.getElementById('admin-modal-ldap');
        if (ldapInp) {
          ldapInp.value = picked.ldap;
          ldapInp.classList.remove('highlight-error');
        }
        syncModalStaffPreview(picked.ldap);
        document.getElementById('org-quick-picker-modal')?.classList.add('hidden');
      });
    });
  };

  // ==================== 個人細部權限設定彈窗 ====================
  const computeInheritedPermsForLdap = (ldap) => {
    const base = buildEmptyPermissions();
    const lowerKey = String(ldap || '').trim().toLowerCase();
    const assignedRoles = rolesList.filter(r =>
      r.status !== '停用' && (r.members || []).some(m => String(m.ldap || '').trim().toLowerCase() === lowerKey)
    );
    assignedRoles.forEach(r => {
      if (r.isSuperAdmin) {
        catalogModules.forEach(mod => {
          (mod.pages || []).forEach(pg => {
            (pg.actions || []).forEach(act => { base[pg.key][act] = true; });
          });
        });
        return;
      }
      const perms = r.permissions || {};
      Object.keys(base).forEach(pk => {
        const src = perms[pk] || {};
        ACTIONS_META.forEach(a => {
          if (src[a.key]) base[pk][a.key] = true;
        });
      });
    });
    return base;
  };

  const countUserDiffFromInherited = (ldap, draftPerms) => {
    const inherited = computeInheritedPermsForLdap(ldap);
    let diffCount = 0;
    Object.keys(inherited).forEach(pk => {
      ACTIONS_META.forEach(a => {
        const v1 = Boolean(inherited[pk][a.key]);
        const v2 = Boolean(draftPerms[pk] && draftPerms[pk][a.key]);
        if (v1 !== v2) diffCount += 1;
      });
    });
    return diffCount;
  };

  const renderUserPermMatrix = () => {
    const thead = document.getElementById('user-perm-matrix-thead');
    const tbody = document.getElementById('user-perm-matrix-tbody');
    const badgeEl = document.getElementById('user-perm-override-badge');
    if (!thead || !tbody || !activeUserPermDraft) return;

    const inherited = computeInheritedPermsForLdap(activeUserPermLdap);
    const diffCount = countUserDiffFromInherited(activeUserPermLdap, activeUserPermDraft);
    if (badgeEl) {
      badgeEl.textContent = diffCount > 0 ? `目前與所屬層級共有 ${diffCount} 項細部差異` : '目前與所屬層級完全一致';
      badgeEl.style.color = diffCount > 0 ? '#b45309' : '#64748b';
    }

    thead.innerHTML = `
      <tr>
        <th style="width: 110px;">模組</th>
        <th style="min-width: 230px;">頁面功能</th>
        <th class="center" style="width: 68px;">全列</th>
        ${ACTIONS_META.map(a => `<th class="center" style="width: 84px;">${esc(a.label)}</th>`).join('')}
      </tr>
    `;

    const modulesToShow = userPermModuleFilter === 'ALL'
      ? catalogModules
      : catalogModules.filter(m => m.moduleName === userPermModuleFilter);

    const rowsHtml = [];
    modulesToShow.forEach(mod => {
      const pages = mod.pages || [];
      pages.forEach((pg, idx) => {
        const permObj = activeUserPermDraft[pg.key] || {};
        const inhObj = inherited[pg.key] || {};
        const supportedActions = pg.actions || [];
        const allChecked = supportedActions.length > 0 && supportedActions.every(act => Boolean(permObj[act]));

        const moduleCell = idx === 0
          ? `<td rowspan="${pages.length}" class="role-module-cell">${esc(mod.moduleName)}</td>`
          : '';

        const rowCheckCell = `
          <td class="center">
            <input type="checkbox" class="user-perm-row-all-chk" data-page-key="${esc(pg.key)}" ${allChecked ? 'checked' : ''}>
          </td>
        `;

        const actionCells = ACTIONS_META.map(act => {
          if (!supportedActions.includes(act.key)) {
            return '<td class="center" style="color:#cbd5e1;">—</td>';
          }
          const checked = Boolean(permObj[act.key]);
          const isModified = checked !== Boolean(inhObj[act.key]);
          const tdStyle = isModified ? 'background:#fef3c7;' : '';
          return `
            <td class="center" style="${tdStyle}" title="${isModified ? '此項目已針對個人進行微調' : ''}">
              <input type="checkbox" class="user-perm-act-chk"
                data-page-key="${esc(pg.key)}"
                data-action="${esc(act.key)}"
                ${checked ? 'checked' : ''}>
            </td>
          `;
        }).join('');

        rowsHtml.push(`
          <tr>
            ${moduleCell}
            <td style="font-weight: 500; color: #14264b;">${esc(pg.name)}</td>
            ${rowCheckCell}
            ${actionCells}
          </tr>
        `);
      });
    });

    tbody.innerHTML = rowsHtml.join('');

    tbody.querySelectorAll('.user-perm-act-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const pk = e.target.dataset.pageKey;
        const act = e.target.dataset.action;
        const val = e.target.checked;
        if (!activeUserPermDraft[pk]) activeUserPermDraft[pk] = {};
        activeUserPermDraft[pk][act] = val;
        if (act !== 'view' && val) {
          activeUserPermDraft[pk].view = true;
        } else if (act === 'view' && !val) {
          ACTIONS_META.forEach(a => { activeUserPermDraft[pk][a.key] = false; });
        }
        renderUserPermMatrix();
      });
    });

    tbody.querySelectorAll('.user-perm-row-all-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const pk = e.target.dataset.pageKey;
        const val = e.target.checked;
        const pageDef = catalogModules.flatMap(m => m.pages || []).find(p => p.key === pk);
        if (!pageDef) return;
        if (!activeUserPermDraft[pk]) activeUserPermDraft[pk] = {};
        (pageDef.actions || []).forEach(act => {
          activeUserPermDraft[pk][act] = val;
        });
        renderUserPermMatrix();
      });
    });
  };

  const openUserPermModal = (ldap) => {
    const modal = document.getElementById('user-perm-modal');
    const titleEl = document.getElementById('user-perm-modal-title');
    const subEl = document.getElementById('user-perm-modal-subtitle');
    const modSel = document.getElementById('user-perm-module-filter');
    if (!modal || !ldap) return;

    activeUserPermLdap = ldap;
    userPermModuleFilter = 'ALL';
    if (modSel) modSel.value = 'ALL';

    const info = lookupValidStaff(ldap) || { ldap, name: ldap };
    const lowerKey = info.ldap.toLowerCase();
    const assignedRoleNames = rolesList
      .filter(r => (r.members || []).some(m => String(m.ldap || '').trim().toLowerCase() === lowerKey))
      .map(r => r.name);

    if (titleEl) titleEl.textContent = `個人細部權限設定｜${info.name}（${info.ldap}）`;
    if (subEl) subEl.textContent = `繼承權限層級：${assignedRoleNames.join('、') || '無'}`;

    const inherited = computeInheritedPermsForLdap(info.ldap);
    const existingOverride = userOverrides[info.ldap] || {};
    Object.keys(existingOverride).forEach(pk => {
      if (!inherited[pk]) inherited[pk] = {};
      Object.keys(existingOverride[pk]).forEach(act => {
        inherited[pk][act] = Boolean(existingOverride[pk][act]);
      });
    });
    activeUserPermDraft = inherited;

    renderUserPermMatrix();
    modal.classList.remove('hidden');
  };

  const closeUserPermModal = () => {
    const modal = document.getElementById('user-perm-modal');
    if (modal) modal.classList.add('hidden');
    activeUserPermLdap = '';
    activeUserPermDraft = null;
  };

  // ==================== 事件綁定 ====================
  const bindEvents = () => {
    const tierFilter = document.getElementById('admin-filter-tier');
    const kwFilter = document.getElementById('admin-filter-keyword');
    const searchBtn = document.getElementById('btn-admin-search');

    const executeSearch = () => {
      hasSearched = true;
      filterTierId = tierFilter ? tierFilter.value : 'ALL';
      filterKeyword = kwFilter ? kwFilter.value : '';
      currentPage = 1;
      selectedLdaps.clear();
      renderAdminTable();
    };

    if (searchBtn) {
      searchBtn.addEventListener('click', executeSearch);
    }

    if (kwFilter) {
      kwFilter.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          executeSearch();
        }
      });
    }

    const resetFilterBtn = document.getElementById('btn-admin-reset-filter');
    if (resetFilterBtn) {
      resetFilterBtn.addEventListener('click', () => {
        hasSearched = false;
        filterTierId = 'ALL';
        filterKeyword = '';
        currentPage = 1;
        selectedLdaps.clear();
        if (tierFilter) tierFilter.value = 'ALL';
        if (kwFilter) kwFilter.value = '';
        renderAdminTable();
      });
    }

    const checkAllAdmins = document.getElementById('check-all-admins');
    if (checkAllAdmins) {
      checkAllAdmins.addEventListener('change', (e) => {
        document.querySelectorAll('.admin-row-chk').forEach(chk => {
          if (e.target.checked) selectedLdaps.add(chk.dataset.ldap);
          else selectedLdaps.delete(chk.dataset.ldap);
        });
        renderAdminTable();
      });
    }

    const batchRemoveBtn = document.getElementById('btn-batch-remove-admins');
    if (batchRemoveBtn) {
      batchRemoveBtn.addEventListener('click', () => {
        if (selectedLdaps.size === 0) return;
        const count = selectedLdaps.size;
        showConfirm(
          `確定要移除已勾選的 ${count} 位管理員嗎？`,
          { title: '批次移除確認', okClass: 'btn btn-danger-solid', okText: '確定移除' },
          () => {
            selectedLdaps.forEach(ldap => removeAdminCompletely(ldap));
            selectedLdaps.clear();
            renderAll();
            showToast(`已批次移除 ${count} 位管理員（請記得點擊儲存）`);
          }
        );
      });
    }

    const perPageSel = document.getElementById('admin-per-page-select');
    if (perPageSel) {
      perPageSel.addEventListener('change', (e) => {
        perPage = Number(e.target.value) || 10;
        currentPage = 1;
        renderAdminTable();
      });
    }

    const prevPageBtn = document.getElementById('admin-page-prev');
    const nextPageBtn = document.getElementById('admin-page-next');
    if (prevPageBtn) {
      prevPageBtn.addEventListener('click', () => {
        if (currentPage > 1) {
          currentPage -= 1;
          renderAdminTable();
        }
      });
    }
    if (nextPageBtn) {
      nextPageBtn.addEventListener('click', () => {
        currentPage += 1;
        renderAdminTable();
      });
    }

    // 新增／編輯管理員彈窗
    const openAddBtn = document.getElementById('btn-open-add-admin');
    if (openAddBtn) openAddBtn.addEventListener('click', () => openAdminEditModal('create'));

    const closeEditBtn = document.getElementById('close-admin-edit-modal');
    const cancelEditBtn = document.getElementById('btn-admin-edit-cancel');
    if (closeEditBtn) closeEditBtn.addEventListener('click', closeAdminEditModal);
    if (cancelEditBtn) cancelEditBtn.addEventListener('click', closeAdminEditModal);

    const modalLdapInp = document.getElementById('admin-modal-ldap');
    if (modalLdapInp) {
      modalLdapInp.addEventListener('input', () => {
        modalLdapInp.classList.remove('highlight-error');
        syncModalStaffPreview(modalLdapInp.value);
      });
    }

    const confirmEditBtn = document.getElementById('btn-admin-edit-confirm');
    if (confirmEditBtn) {
      confirmEditBtn.addEventListener('click', () => {
        const ldapInp = document.getElementById('admin-modal-ldap');
        const rawLdapVal = (ldapInp?.value || '').trim();
        const checkedTiers = Array.from(document.querySelectorAll('.admin-tier-chk:checked')).map(c => c.value);

        if (!rawLdapVal) {
          if (ldapInp) ldapInp.classList.add('highlight-error');
          showAlert('請輸入管理員 LDAP 帳號！', () => ldapInp && ldapInp.focus());
          return;
        }

        const matchedStaff = lookupValidStaff(rawLdapVal);
        if (!matchedStaff) {
          if (ldapInp) ldapInp.classList.add('highlight-error');
          showAlert(`查無 LDAP 帳號「${rawLdapVal}」，請輸入系統內有效的 LDAP 帳號或點擊「挑選」從組織名單選取！`, () => ldapInp && ldapInp.focus());
          return;
        }

        if (editModalMode === 'create' && isAlreadyAdmin(matchedStaff.ldap)) {
          if (ldapInp) ldapInp.classList.add('highlight-error');
          showAlert(`${matchedStaff.ldap} 管理員已存在，不可重複新增！`, () => ldapInp && ldapInp.focus());
          return;
        }

        if (checkedTiers.length === 0) {
          showAlert('請至少選擇一個權限層級！');
          return;
        }

        if (ldapInp) ldapInp.value = matchedStaff.ldap;
        syncModalStaffPreview(matchedStaff.ldap);

        setAdminAssignedTiers(matchedStaff, checkedTiers);
        hasSearched = true;
        closeAdminEditModal();
        renderAll();
        showToast(`已${editModalMode === 'create' ? '新增' : '更新'}管理員「${matchedStaff.name}（${matchedStaff.ldap}）」的權限層級（請記得點擊儲存）`);
      });
    }

    // 組織名單快速挑選彈窗
    const pickOrgBtn = document.getElementById('btn-admin-pick-org');
    if (pickOrgBtn) {
      pickOrgBtn.addEventListener('click', () => {
        const searchInp = document.getElementById('org-picker-search');
        if (searchInp) searchInp.value = '';
        renderOrgQuickPicker('');
        document.getElementById('org-quick-picker-modal')?.classList.remove('hidden');
      });
    }

    const orgSearchInp = document.getElementById('org-picker-search');
    if (orgSearchInp) {
      orgSearchInp.addEventListener('input', (e) => renderOrgQuickPicker(e.target.value));
    }

    const closeOrgBtn = document.getElementById('close-org-quick-picker');
    const closeOrgFooterBtn = document.getElementById('btn-org-picker-close');
    const closeOrg = () => document.getElementById('org-quick-picker-modal')?.classList.add('hidden');
    if (closeOrgBtn) closeOrgBtn.addEventListener('click', closeOrg);
    if (closeOrgFooterBtn) closeOrgFooterBtn.addEventListener('click', closeOrg);

    // 個人細部權限彈窗
    const closeUserPermBtn = document.getElementById('close-user-perm-modal');
    const cancelUserPermBtn = document.getElementById('btn-user-perm-cancel');
    if (closeUserPermBtn) closeUserPermBtn.addEventListener('click', closeUserPermModal);
    if (cancelUserPermBtn) cancelUserPermBtn.addEventListener('click', closeUserPermModal);

    const userPermModSel = document.getElementById('user-perm-module-filter');
    if (userPermModSel) {
      userPermModSel.addEventListener('change', (e) => {
        userPermModuleFilter = e.target.value;
        renderUserPermMatrix();
      });
    }

    const resetUserDefaultBtn = document.getElementById('btn-user-perm-reset-default');
    if (resetUserDefaultBtn) {
      resetUserDefaultBtn.addEventListener('click', () => {
        if (!activeUserPermLdap) return;
        activeUserPermDraft = computeInheritedPermsForLdap(activeUserPermLdap);
        renderUserPermMatrix();
        showToast('已還原為所屬層級預設權限');
      });
    }

    const confirmUserPermBtn = document.getElementById('btn-user-perm-confirm');
    if (confirmUserPermBtn) {
      confirmUserPermBtn.addEventListener('click', () => {
        if (!activeUserPermLdap || !activeUserPermDraft) return;
        const inherited = computeInheritedPermsForLdap(activeUserPermLdap);
        const diffPatch = {};
        Object.keys(inherited).forEach(pk => {
          ACTIONS_META.forEach(a => {
            const vInh = Boolean(inherited[pk][a.key]);
            const vNew = Boolean(activeUserPermDraft[pk] && activeUserPermDraft[pk][a.key]);
            if (vInh !== vNew) {
              if (!diffPatch[pk]) diffPatch[pk] = {};
              diffPatch[pk][a.key] = vNew;
            }
          });
        });

        if (Object.keys(diffPatch).length > 0) {
          userOverrides[activeUserPermLdap] = diffPatch;
        } else {
          delete userOverrides[activeUserPermLdap];
        }

        const targetLdap = activeUserPermLdap;
        closeUserPermModal();
        renderAll();
        showToast(`已套用「${targetLdap}」的個人細部權限（請記得點擊右下角儲存）`);
      });
    }

    // 還原與儲存
    const revertBtn = document.getElementById('btn-admin-revert');
    if (revertBtn) {
      revertBtn.addEventListener('click', () => {
        const snap = JSON.parse(originalSnapshot);
        rolesList = snap.roles || [];
        userOverrides = snap.userOverrides || {};
        selectedLdaps.clear();
        renderAll();
        showToast('已還原所有未儲存的變更');
      });
    }

    const saveBtn = document.getElementById('btn-admin-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const payload = { roles: rolesList, userOverrides };
        if (window.CTA && typeof window.CTA.safeSetStorage === 'function') {
          window.CTA.safeSetStorage(ROLE_STORAGE_KEY, payload);
        } else {
          localStorage.setItem(ROLE_STORAGE_KEY, JSON.stringify(payload));
        }
        originalSnapshot = JSON.stringify(payload);
        updateDirtyUI();
        if (window.CTA && window.CTA.Permissions && typeof window.CTA.Permissions.refreshNavbar === 'function') {
          window.CTA.Permissions.refreshNavbar();
        }
        showToast('管理員設定已儲存並即時生效！');
      });
    }
  };

  document.addEventListener('DOMContentLoaded', async () => {
    await loadInitialData();
    bindEvents();
    renderAll();
  });
})();
