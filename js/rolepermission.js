// 系統設定｜權限分級設定（列表 -> 點入設定兩段式長者友善介面）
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

  // 列表篩選與分頁狀態
  let hasSearched = false;
  let listKeyword = '';
  let listStatusFilter = 'ALL';
  let listPage = 1;
  let listPerPage = 10;

  // 明細設定頁狀態
  let editingMode = 'edit'; // 'create' | 'edit'
  let editingRoleId = '';
  let draftRole = null;
  let initialDraftSnapshot = '';
  let activeModuleTab = 'ALL';

  const getCurrentDraftSnapshot = () => {
    if (!draftRole) return '';
    const nameInp = document.getElementById('detail-role-name');
    const descInp = document.getElementById('detail-role-desc');
    const statusRad = document.querySelector('input[name="detail-role-status"]:checked');
    return JSON.stringify({
      name: nameInp ? nameInp.value : (draftRole.name || ''),
      description: descInp ? descInp.value : (draftRole.description || ''),
      status: statusRad ? statusRad.value : (draftRole.status || '啟用'),
      permissions: draftRole.permissions || {}
    });
  };

  const isDetailDirty = () => {
    const detailView = document.getElementById('tier-detail-view');
    if (!detailView || detailView.classList.contains('hidden') || !draftRole || draftRole.isSuperAdmin) {
      return false;
    }
    return getCurrentDraftSnapshot() !== initialDraftSnapshot;
  };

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

  const saveAllToStorage = () => {
    let latestOverrides = userOverrides;
    try {
      const raw = localStorage.getItem(ROLE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.userOverrides) latestOverrides = parsed.userOverrides;
      }
    } catch (_) {}

    const payload = { roles: rolesList, userOverrides: latestOverrides };
    if (window.CTA && typeof window.CTA.safeSetStorage === 'function') {
      window.CTA.safeSetStorage(ROLE_STORAGE_KEY, payload);
    } else {
      localStorage.setItem(ROLE_STORAGE_KEY, JSON.stringify(payload));
    }
    if (window.CTA && window.CTA.Permissions && typeof window.CTA.Permissions.refreshNavbar === 'function') {
      window.CTA.Permissions.refreshNavbar();
    }
  };

  const loadInitialData = async () => {
    const loader = document.getElementById('role-loading');
    if (loader) loader.classList.remove('hidden');

    try {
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
      });
    } finally {
      if (loader) loader.classList.add('hidden');
    }
  };

  // ==================== 視圖切換：列表頁 <-> 明細設定頁 ====================
  const showListView = () => {
    document.getElementById('tier-list-view')?.classList.remove('hidden');
    document.getElementById('list-top-actions')?.classList.remove('hidden');
    document.getElementById('tier-detail-view')?.classList.add('hidden');
    const crumb = document.getElementById('crumb-current');
    if (crumb) crumb.textContent = '權限分級設定';
    draftRole = null;
    initialDraftSnapshot = '';
    editingRoleId = '';
    renderTierListTable();
  };

  const openDetailSettingView = (mode, roleObj) => {
    editingMode = mode;
    editingRoleId = roleObj ? roleObj.id : '';
    draftRole = roleObj ? deepClone(roleObj) : {
      id: 'custom_role_' + Date.now(),
      name: '',
      description: '',
      isSuperAdmin: false,
      status: '啟用',
      members: [],
      permissions: buildEmptyPermissions()
    };
    activeModuleTab = 'ALL';

    document.getElementById('tier-list-view')?.classList.add('hidden');
    document.getElementById('list-top-actions')?.classList.add('hidden');
    document.getElementById('tier-detail-view')?.classList.remove('hidden');

    const crumb = document.getElementById('crumb-current');
    if (crumb) {
      crumb.textContent = mode === 'create'
        ? '新增權限層級'
        : '設定權限層級';
    }

    renderDetailFormAndMatrix();
    initialDraftSnapshot = getCurrentDraftSnapshot();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ==================== 第一層：渲染乾淨的【權限層級】列表（含分頁頁籤） ====================
  const renderTierListTable = () => {
    const tbody = document.getElementById('tier-list-tbody');
    const countEl = document.getElementById('role-total-count');
    const pagWrap = document.getElementById('tier-pagination');
    if (!tbody) return;

    if (!hasSearched) {
      if (countEl) countEl.textContent = '0';
      tbody.innerHTML = '<tr><td colspan="6" class="empty">請選擇條件搜尋</td></tr>';
      if (pagWrap) pagWrap.classList.add('hidden');
      return;
    }

    const kw = listKeyword.trim().toLowerCase();
    const filtered = rolesList.filter(r => {
      if (listStatusFilter !== 'ALL' && (r.status || '啟用') !== listStatusFilter) return false;
      if (!kw) return true;
      return String(r.name || '').toLowerCase().includes(kw)
        || String(r.description || '').toLowerCase().includes(kw);
    });

    const totalItems = filtered.length;
    if (countEl) countEl.textContent = String(totalItems);

    if (totalItems === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty" style="font-size:15px;padding:28px;">查無符合條件的權限層級</td></tr>';
      if (pagWrap) pagWrap.classList.add('hidden');
      return;
    }

    const totalPages = Math.max(1, Math.ceil(totalItems / listPerPage));
    if (listPage > totalPages) listPage = totalPages;
    const startIdx = (listPage - 1) * listPerPage;
    const pageSlice = filtered.slice(startIdx, startIdx + listPerPage);

    tbody.innerHTML = pageSlice.map((r, idx) => {
      const isDisabled = r.status === '停用';
      const memberCount = Array.isArray(r.members) ? r.members.length : 0;
      return `
        <tr>
          <td class="center">${startIdx + idx + 1}</td>
          <td>
            <div class="elder-tier-name">${esc(r.name)}</div>
          </td>
          <td>
            <div class="elder-tier-desc">${esc(r.description || '—')}</div>
          </td>
          <td class="center">${memberCount} 人</td>
          <td class="center">
            <span class="status-badge ${isDisabled ? 'rejected' : 'approved'}">${esc(r.status || '啟用')}</span>
          </td>
          <td class="center">
            <div style="display: inline-flex; align-items: center; justify-content: center; gap: 6px;">
              <button type="button" class="btn primary small btn-open-tier-setting" data-role-id="${esc(r.id)}">設定</button>
              <button type="button" class="btn small btn-copy-tier-row" data-role-id="${esc(r.id)}">複製</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-open-tier-setting').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = rolesList.find(r => r.id === btn.dataset.roleId);
        if (target) openDetailSettingView('edit', target);
      });
    });

    tbody.querySelectorAll('.btn-copy-tier-row').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = rolesList.find(r => r.id === btn.dataset.roleId);
        if (!target) return;
        const cloned = {
          id: 'custom_role_' + Date.now(),
          name: `${target.name} - 複製`,
          description: target.description || '',
          isSuperAdmin: false,
          status: '啟用',
          members: [],
          permissions: deepClone(target.permissions || buildEmptyPermissions())
        };
        openDetailSettingView('create', cloned);
        showToast('已複製層級權限，請修改名稱並點擊「儲存設定」');
      });
    });

    if (pagWrap) {
      pagWrap.classList.remove('hidden');
      const totalPagesEl = document.getElementById('tier-total-pages');
      const totalItemsEl = document.getElementById('tier-total-items');
      const prevBtn = document.getElementById('tier-page-prev');
      const nextBtn = document.getElementById('tier-page-next');
      const numsEl = document.getElementById('tier-page-numbers');

      if (totalPagesEl) totalPagesEl.textContent = String(totalPages);
      if (totalItemsEl) totalItemsEl.textContent = String(totalItems);
      if (prevBtn) prevBtn.classList.toggle('disabled', listPage <= 1);
      if (nextBtn) nextBtn.classList.toggle('disabled', listPage >= totalPages);
      if (numsEl) {
        let btns = '';
        for (let p = 1; p <= totalPages; p += 1) {
          btns += `<button type="button" class="page-btn ${p === listPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
        }
        numsEl.innerHTML = btns;
        numsEl.querySelectorAll('.page-btn').forEach(b => {
          b.addEventListener('click', () => {
            listPage = Number(b.dataset.page) || 1;
            renderTierListTable();
          });
        });
      }
    }
  };

  // ==================== 第二層：渲染【權限層級明細設定】 ====================
  const renderDetailFormAndMatrix = () => {
    if (!draftRole) return;

    const headingEl = document.getElementById('detail-mode-heading');
    const badgeEl = document.getElementById('detail-status-badge');
    const nameInp = document.getElementById('detail-role-name');
    const descInp = document.getElementById('detail-role-desc');
    const statusField = document.getElementById('detail-status-field');
    const deleteBtn = document.getElementById('btn-delete-current-role');
    const lockHint = document.getElementById('super-admin-lock-hint');
    const quickBtns = document.getElementById('detail-quick-actions');
    const saveBtn = document.getElementById('btn-detail-save');

    const isSuper = Boolean(draftRole.isSuperAdmin);

    if (headingEl) {
      headingEl.textContent = editingMode === 'create'
        ? '新增權限層級'
        : (draftRole.name || '設定權限層級');
    }
    if (badgeEl) {
      const isDisabled = draftRole.status === '停用';
      badgeEl.textContent = draftRole.status || '啟用';
      badgeEl.className = `status-badge ${isDisabled ? 'rejected' : 'approved'}`;
    }
    if (nameInp) {
      nameInp.value = draftRole.name || '';
      nameInp.disabled = isSuper;
    }
    if (descInp) {
      descInp.value = draftRole.description || '';
      descInp.disabled = isSuper;
    }
    if (statusField) {
      statusField.classList.toggle('hidden', isSuper);
      document.querySelectorAll('input[name="detail-role-status"]').forEach(rad => {
        rad.checked = rad.value === (draftRole.status || '啟用');
      });
    }
    if (deleteBtn) deleteBtn.classList.toggle('hidden', editingMode === 'create' || isSuper);
    if (lockHint) lockHint.classList.toggle('hidden', !isSuper);
    if (quickBtns) quickBtns.classList.toggle('hidden', isSuper);
    if (saveBtn) saveBtn.classList.toggle('hidden', isSuper);

    // 模組頁籤高亮與無障礙狀態同步
    document.querySelectorAll('.sub-tab-btn').forEach(tab => {
      const isAct = tab.dataset.mod === activeModuleTab;
      tab.classList.toggle('active', isAct);
      tab.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });

    renderDetailMatrixTable();
  };

  const renderDetailMatrixTable = () => {
    const thead = document.getElementById('role-matrix-thead');
    const tbody = document.getElementById('role-matrix-tbody');
    if (!draftRole || !thead || !tbody) return;

    const isSuper = Boolean(draftRole.isSuperAdmin);
    const showModuleCol = activeModuleTab === 'ALL';

    thead.innerHTML = `
      <tr>
        ${showModuleCol ? '<th style="width: 115px;">模組</th>' : ''}
        <th style="min-width: 240px;">功能項目</th>
        <th class="center" style="width: 72px;">全列</th>
        ${ACTIONS_META.map(a => `<th class="center" style="width: 88px;">${esc(a.label)}</th>`).join('')}
      </tr>
    `;

    const modulesToShow = showModuleCol
      ? catalogModules
      : catalogModules.filter(m => m.moduleName === activeModuleTab);

    const rowsHtml = [];
    modulesToShow.forEach(mod => {
      const pages = mod.pages || [];
      pages.forEach((pg, idx) => {
        const permObj = (draftRole.permissions && draftRole.permissions[pg.key]) || {};
        const supportedActions = pg.actions || [];
        const allChecked = supportedActions.length > 0 && supportedActions.every(act => Boolean(permObj[act]));

        const moduleCell = (showModuleCol && idx === 0)
          ? `<td rowspan="${pages.length}" class="role-module-cell">${esc(mod.moduleName)}</td>`
          : '';

        const rowCheckCell = `
          <td class="center">
            <input type="checkbox" class="role-row-all-chk" data-page-key="${esc(pg.key)}"
              ${allChecked ? 'checked' : ''} ${isSuper ? 'disabled' : ''}
              title="勾選或取消此功能全部操作權限">
          </td>
        `;

        const actionCells = ACTIONS_META.map(act => {
          if (!supportedActions.includes(act.key)) {
            return '<td class="center" style="color:#cbd5e1;">—</td>';
          }
          const checked = Boolean(permObj[act.key]);
          return `
            <td class="center">
              <input type="checkbox" class="role-act-chk"
                data-page-key="${esc(pg.key)}"
                data-action="${esc(act.key)}"
                ${checked ? 'checked' : ''}
                ${isSuper ? 'disabled' : ''}>
            </td>
          `;
        }).join('');

        rowsHtml.push(`
          <tr>
            ${moduleCell}
            <td style="font-weight: 600; color: #14264b;">${esc(pg.name)}</td>
            ${rowCheckCell}
            ${actionCells}
          </tr>
        `);
      });
    });

    tbody.innerHTML = rowsHtml.join('') || '<tr><td colspan="11" class="empty">無功能項目</td></tr>';

    if (!isSuper) {
      tbody.querySelectorAll('.role-act-chk').forEach(chk => {
        chk.addEventListener('change', (e) => {
          const pk = e.target.dataset.pageKey;
          const act = e.target.dataset.action;
          const val = e.target.checked;
          if (!draftRole.permissions[pk]) draftRole.permissions[pk] = {};
          draftRole.permissions[pk][act] = val;
          if (act !== 'view' && val) {
            draftRole.permissions[pk].view = true;
          } else if (act === 'view' && !val) {
            ACTIONS_META.forEach(a => { draftRole.permissions[pk][a.key] = false; });
          }
          renderDetailMatrixTable();
        });
      });

      tbody.querySelectorAll('.role-row-all-chk').forEach(chk => {
        chk.addEventListener('change', (e) => {
          const pk = e.target.dataset.pageKey;
          const val = e.target.checked;
          const pageDef = catalogModules.flatMap(m => m.pages || []).find(p => p.key === pk);
          if (!pageDef) return;
          if (!draftRole.permissions[pk]) draftRole.permissions[pk] = {};
          (pageDef.actions || []).forEach(act => {
            draftRole.permissions[pk][act] = val;
          });
          renderDetailMatrixTable();
        });
      });
    }
  };

  // ==================== 事件綁定 ====================
  const bindEvents = () => {
    // 列表搜尋、狀態篩選與分頁事件（點「搜尋」才顯示）
    const searchInp = document.getElementById('role-search-input');
    const statusSel = document.getElementById('role-status-filter');
    const searchBtn = document.getElementById('btn-search-role');

    const executeRoleSearch = () => {
      hasSearched = true;
      listKeyword = searchInp ? searchInp.value : '';
      listStatusFilter = statusSel ? statusSel.value : 'ALL';
      listPage = 1;
      renderTierListTable();
    };

    if (searchBtn) {
      searchBtn.addEventListener('click', executeRoleSearch);
    }

    if (searchInp) {
      searchInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          executeRoleSearch();
        }
      });
    }

    const resetFilterBtn = document.getElementById('btn-reset-role-filter');
    if (resetFilterBtn) {
      resetFilterBtn.addEventListener('click', () => {
        hasSearched = false;
        listKeyword = '';
        listStatusFilter = 'ALL';
        listPage = 1;
        if (searchInp) searchInp.value = '';
        if (statusSel) statusSel.value = 'ALL';
        renderTierListTable();
      });
    }

    const perPageSel = document.getElementById('tier-per-page-select');
    if (perPageSel) {
      perPageSel.addEventListener('change', (e) => {
        listPerPage = Number(e.target.value) || 10;
        listPage = 1;
        renderTierListTable();
      });
    }

    const prevPageBtn = document.getElementById('tier-page-prev');
    const nextPageBtn = document.getElementById('tier-page-next');
    if (prevPageBtn) {
      prevPageBtn.addEventListener('click', () => {
        if (listPage > 1) {
          listPage -= 1;
          renderTierListTable();
        }
      });
    }
    if (nextPageBtn) {
      nextPageBtn.addEventListener('click', () => {
        listPage += 1;
        renderTierListTable();
      });
    }

    // 新增權限層級
    const createBtn = document.getElementById('btn-create-role');
    if (createBtn) {
      createBtn.addEventListener('click', () => openDetailSettingView('create', null));
    }

    // 返回列表（若已填寫或修改資料，跳出全站統一未儲存確認警示）
    const handleReturnToList = () => {
      if (isDetailDirty() && window.CTA && typeof window.CTA.confirm === 'function') {
        window.CTA.confirm('你的資料尚未儲存，確定要離開嗎？', '確定', () => showListView());
        return;
      }
      showListView();
    };
    const backBtn = document.getElementById('btn-back-to-list');
    const cancelBtn = document.getElementById('btn-detail-cancel');
    if (backBtn) backBtn.addEventListener('click', handleReturnToList);
    if (cancelBtn) cancelBtn.addEventListener('click', handleReturnToList);

    if (window.CTA && typeof window.CTA.bindFormLeaveGuard === 'function') {
      window.CTA.bindFormLeaveGuard({ isActive: isDetailDirty });
    }

    // 模組分頁切換
    document.querySelectorAll('.sub-tab-btn').forEach(tab => {
      tab.addEventListener('click', () => {
        activeModuleTab = tab.dataset.mod || 'ALL';
        document.querySelectorAll('.sub-tab-btn').forEach(t => {
          const isAct = t === tab;
          t.classList.toggle('active', isAct);
          t.setAttribute('aria-selected', isAct ? 'true' : 'false');
        });
        renderDetailMatrixTable();
      });
    });

    // 本頁快速勾選／取消
    const checkViewBtn = document.getElementById('btn-check-all-view');
    if (checkViewBtn) {
      checkViewBtn.addEventListener('click', () => {
        if (!draftRole || draftRole.isSuperAdmin) return;
        const modulesToAffect = activeModuleTab === 'ALL'
          ? catalogModules
          : catalogModules.filter(m => m.moduleName === activeModuleTab);
        modulesToAffect.forEach(mod => {
          (mod.pages || []).forEach(pg => {
            if (!draftRole.permissions[pg.key]) draftRole.permissions[pg.key] = {};
            ACTIONS_META.forEach(a => { draftRole.permissions[pg.key][a.key] = false; });
            if ((pg.actions || []).includes('view')) {
              draftRole.permissions[pg.key].view = true;
            }
          });
        });
        renderDetailMatrixTable();
      });
    }

    const uncheckAllBtn = document.getElementById('btn-uncheck-all');
    if (uncheckAllBtn) {
      uncheckAllBtn.addEventListener('click', () => {
        if (!draftRole || draftRole.isSuperAdmin) return;
        const modulesToAffect = activeModuleTab === 'ALL'
          ? catalogModules
          : catalogModules.filter(m => m.moduleName === activeModuleTab);
        modulesToAffect.forEach(mod => {
          (mod.pages || []).forEach(pg => {
            if (!draftRole.permissions[pg.key]) draftRole.permissions[pg.key] = {};
            ACTIONS_META.forEach(a => { draftRole.permissions[pg.key][a.key] = false; });
          });
        });
        renderDetailMatrixTable();
      });
    }

    // 刪除此層級
    const deleteBtn = document.getElementById('btn-delete-current-role');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        if (!draftRole || draftRole.isSuperAdmin) return;
        const doDelete = () => {
          rolesList = rolesList.filter(r => r.id !== editingRoleId);
          saveAllToStorage();
          hasSearched = true;
          showToast(`已刪除權限層級「${draftRole.name}」`);
          showListView();
        };
        if (window.CTA && typeof window.CTA.confirm === 'function') {
          window.CTA.confirm(`確定要刪除權限層級「${draftRole.name}」嗎？`, { title: '刪除確認', okClass: 'btn btn-danger-solid', okText: '確定' }, doDelete);
        } else if (confirm(`確定要刪除權限層級「${draftRole.name}」嗎？`)) {
          doDelete();
        }
      });
    }

    // 儲存設定並返回列表
    const saveBtn = document.getElementById('btn-detail-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        if (!draftRole) return;
        const nameVal = (document.getElementById('detail-role-name')?.value || '').trim();
        const descVal = (document.getElementById('detail-role-desc')?.value || '').trim();
        const statusRad = document.querySelector('input[name="detail-role-status"]:checked');
        const statusVal = statusRad ? statusRad.value : '啟用';

        if (!nameVal) {
          alert('請輸入層級名稱');
          document.getElementById('detail-role-name')?.focus();
          return;
        }

        draftRole.name = nameVal;
        draftRole.description = descVal;
        if (!draftRole.isSuperAdmin) {
          draftRole.status = statusVal;
        }

        if (editingMode === 'create') {
          rolesList.push(draftRole);
        } else {
          const idx = rolesList.findIndex(r => r.id === editingRoleId);
          if (idx >= 0) {
            rolesList[idx] = draftRole;
          }
        }

        saveAllToStorage();
        hasSearched = true;
        showToast(`權限層級「${draftRole.name}」已儲存！`);
        showListView();
      });
    }
  };

  document.addEventListener('DOMContentLoaded', async () => {
    await loadInitialData();
    bindEvents();
    showListView();
  });
})();
