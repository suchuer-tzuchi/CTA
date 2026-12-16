// 全站權限切換與選單/按鈕/倉庫層級雙層控管引擎 (CTA Permission Guard)
(() => {
  'use strict';

  const ROLE_STORAGE_KEY = 'cta_role_permissions_v1';
  const SIMULATED_ROLE_KEY = 'cta_simulated_role_id_v1';
  const ALL_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'remit', 'ledger', 'export'];

  const PAGE_KEY_BY_FILE = {
    'searchincome.html': 'searchincome',
    'reviewincome.html': 'reviewincome',
    'incomelistpage.html': 'incomelistpage',
    'inquireincome.html': 'inquireincome',
    'historypayment.html': 'historypayment',
    'heqi_income_report.html': 'heqi_income_report',
    'hexin_income_report.html': 'hexin_income_report',
    'heqi_income_stat_report.html': 'heqi_income_stat_report',
    'hexin_income_stat_report.html': 'hexin_income_stat_report',
    'group_collection_sheet.html': 'group_collection_sheet',
    'applicationexpenses.html': 'applicationexpenses',
    'reviewexpenses.html': 'reviewexpenses',
    'remitexpenses.html': 'remitexpenses',
    'inquireexpenses.html': 'inquireexpenses',
    'applicationgoods.html': 'applicationgoods',
    'goodsreceive.html': 'goodsreceive',
    'inquiregoods.html': 'inquiregoods',
    'goodsmanage.html': 'goodsmanage',
    'setupcrew.html': 'setupcrew',
    'setupwork.html': 'setupwork',
    'stockmanager.html': 'stockmanager',
    'setupworkstock.html': 'setupworkstock',
    'goodsstock.html': 'goodsstock',
    'memberchanges.html': 'memberchanges',
    'memberchanges_review.html': 'memberchanges_review',
    'memberchanges_inquire.html': 'memberchanges_inquire',
    'remitbank.html': 'remitbank',
    'rolepermission.html': 'rolepermission',
    'adminmanager.html': 'adminmanager'
  };

  const getCurrentPageFile = () => {
    const path = (window.location && window.location.pathname) ? window.location.pathname : '';
    const file = path.split('/').pop() || 'index.html';
    return file.toLowerCase();
  };

  let cachedRolesData = null;
  let cachedUserOverrides = {};

  const loadRolesCatalog = async () => {
    try {
      const raw = localStorage.getItem(ROLE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.userOverrides && typeof parsed.userOverrides === 'object') {
          cachedUserOverrides = parsed.userOverrides;
        } else {
          cachedUserOverrides = {};
        }
        if (parsed && Array.isArray(parsed.roles) && parsed.roles.length > 0) {
            if (window.CTA && window.CTA.hydratePayloadByPath) await window.CTA.hydratePayloadByPath('json/role_permissions_data.json', parsed);
          cachedRolesData = parsed.roles;
          return cachedRolesData;
        }
      }
    } catch (_) {}

    if (window.CTA && typeof window.CTA.fetchJson === 'function') {
      const json = await window.CTA.fetchJson('json/role_permissions_data.json');
      if (json && Array.isArray(json.roles) && json.roles.length > 0) {
        cachedRolesData = json.roles;
        if (typeof window.CTA.safeSetStorage === 'function') {
          window.CTA.safeSetStorage(ROLE_STORAGE_KEY, { roles: json.roles });
        }
        return cachedRolesData;
      }
    }
    return [];
  };

  const getSelectedSimulatedRoleId = () => {
    try {
      return localStorage.getItem(SIMULATED_ROLE_KEY) || 'super_admin';
    } catch (_) {
      return 'super_admin';
    }
  };

  const setSelectedSimulatedRoleId = (roleId) => {
    try {
      localStorage.setItem(SIMULATED_ROLE_KEY, roleId || 'super_admin');
    } catch (_) {}
  };

  const getEffectiveRoleWithUserOverrides = (baseRole) => {
    if (!baseRole || baseRole.isSuperAdmin) return baseRole;
    const members = Array.isArray(baseRole.members) ? baseRole.members : [];
    const memberWithOverride = members.find(m => m && m.ldap && cachedUserOverrides[m.ldap]);
    if (!memberWithOverride) return baseRole;
    const patch = cachedUserOverrides[memberWithOverride.ldap] || {};
    const mergedPerms = JSON.parse(JSON.stringify(baseRole.permissions || {}));
    Object.keys(patch).forEach(pk => {
      if (!mergedPerms[pk]) mergedPerms[pk] = {};
      Object.keys(patch[pk]).forEach(act => {
        mergedPerms[pk][act] = Boolean(patch[pk][act]);
      });
    });
    return Object.assign({}, baseRole, { permissions: mergedPerms });
  };

  const getActiveRoleObj = (roles) => {
    const list = Array.isArray(roles) ? roles : (cachedRolesData || []);
    if (list.length === 0) return null;
    const targetId = getSelectedSimulatedRoleId();
    const base = list.find(r => r.id === targetId && r.status !== '停用')
      || list.find(r => r.isSuperAdmin)
      || list[0];
    return getEffectiveRoleWithUserOverrides(base);
  };

  const hasPerm = (roleObj, pageKey, action = 'view') => {
    if (!roleObj || roleObj.isSuperAdmin) return true;
    const perms = roleObj.permissions || {};
    if (pageKey === 'goodsmanage') {
      return ['goodsmanage_hq', 'goodsmanage_region', 'goodsmanage_area'].some(k => Boolean(perms[k] && perms[k][action]));
    }
    const p = perms[pageKey];
    return Boolean(p && p[action]);
  };

  const getAllowedWarehouseTiers = (roleObj) => {
    if (!roleObj || roleObj.isSuperAdmin) return ['hq', 'region', 'area'];
    const perms = roleObj.permissions || {};
    const tiers = [];
    if (perms.goodsmanage_hq && perms.goodsmanage_hq.view) tiers.push('hq');
    if (perms.goodsmanage_region && perms.goodsmanage_region.view) tiers.push('region');
    if (perms.goodsmanage_area && perms.goodsmanage_area.view) tiers.push('area');
    return tiers;
  };

  const getTierPerm = (roleObj, tierKey, action) => {
    if (!roleObj || roleObj.isSuperAdmin) return true;
    const map = { hq: 'goodsmanage_hq', region: 'goodsmanage_region', area: 'goodsmanage_area' };
    const pk = map[tierKey];
    if (!pk) return false;
    return hasPerm(roleObj, pk, action);
  };

  // ==================== 1. 頂部導覽列【重置設定】旁加入權限下拉切換器 ====================
  const renderNavbarRoleSwitcher = (roles) => {
    const navRight = document.querySelector('.top-navbar .nav-right');
    if (!navRight) return;

    let wrap = document.getElementById('cta-role-switcher-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'cta-role-switcher-wrap';
      wrap.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin-right:10px;vertical-align:middle;';
      wrap.innerHTML = `
        <label for="cta-global-role-select" style="font-size:13px;font-weight:600;color:#3d5176;white-space:nowrap;">模擬權限層級：</label>
        <select id="cta-global-role-select" title="切換權限層級以即時預覽全站選單與按鈕權限" style="height:32px;min-width:170px;max-width:250px;padding:0 28px 0 10px;font-size:13px;font-weight:600;color:#14264b;border:1px solid #bfd0e8;border-radius:6px;background-color:#f8fbff;cursor:pointer;"></select>
      `;
      const resetBtn = document.getElementById('btn-global-demo-reset');
      if (resetBtn && resetBtn.parentNode === navRight) {
        navRight.insertBefore(wrap, resetBtn);
      } else {
        navRight.insertBefore(wrap, navRight.firstChild);
      }
    }

    const sel = document.getElementById('cta-global-role-select');
    if (!sel) return;
    const activeRole = getActiveRoleObj(roles);
    const activeId = activeRole ? activeRole.id : 'super_admin';
    if (activeRole && activeRole.id !== getSelectedSimulatedRoleId()) {
      setSelectedSimulatedRoleId(activeRole.id);
    }

    const enabledRoles = (roles || []).filter(r => r.status !== '停用');
    sel.innerHTML = enabledRoles.map(r => {
      const escName = String(r.name || r.id).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      return `<option value="${r.id}" ${r.id === activeId ? 'selected' : ''}>${escName}</option>`;
    }).join('');

    if (!sel.dataset.bound) {
      sel.dataset.bound = '1';
      sel.addEventListener('change', (e) => {
        const nextId = e.target.value;
        setSelectedSimulatedRoleId(nextId);
        const nextRole = getActiveRoleObj(cachedRolesData);
        if (window.CTA && typeof window.CTA.toast === 'function' && nextRole) {
          window.CTA.toast(`已切換模擬權限層級：「${nextRole.name}」`);
        }
        setTimeout(() => window.location.reload(), 180);
      });
    }
  };

  // ==================== 2. 導覽列選單隱藏控管（依檢視權限） ====================
  const applyNavbarPermissions = (roleObj) => {
    const mainMenu = document.querySelector('.top-navbar .main-menu');
    if (!mainMenu) return;

    // 尚未實作 .html 的佔位選單項目（嚴格對齊最新 CTA 角色權限表）
    const PLACEHOLDER_MENU_PERM_CHECK = {
      // 收入檔案下載（VFM1, VFM2, OFM, Treasurer, Statistics）
      '聯誼金收據單': (r) => hasPerm(r, 'group_collection_sheet', 'view'),

      // 和氣活動/聯誼金支出報表 B01, B02（僅 VFM2）
      'B01 和氣活動金支出報表': (r) => hasPerm(r, 'applicationexpenses', 'view'),
      'B02 和氣聯誼金支出報表': (r) => hasPerm(r, 'applicationexpenses', 'view'),

      // D02 和氣活動、聯誼金支出統計報表（VFM2, OFM, Treasurer, Statistics）
      'D02 和氣活動、聯誼金支出統計報表': (r) => hasPerm(r, 'applicationexpenses', 'view') || hasPerm(r, 'remitexpenses', 'view') || hasPerm(r, 'incomelistpage', 'view') || (hasPerm(r, 'inquireexpenses', 'view') && !hasPerm(r, 'reviewexpenses', 'view')),

      // B03, B04, D05 合心活動/聯誼金支出報表（VFM1, OFM, Treasurer, Statistics）
      'B03 合心活動支出報表': (r) => hasPerm(r, 'reviewexpenses', 'view') || hasPerm(r, 'remitexpenses', 'view') || hasPerm(r, 'incomelistpage', 'view') || (hasPerm(r, 'inquireexpenses', 'view') && !hasPerm(r, 'applicationexpenses', 'view')),
      'B04 合心聯誼金支出報表': (r) => hasPerm(r, 'reviewexpenses', 'view') || hasPerm(r, 'remitexpenses', 'view') || hasPerm(r, 'incomelistpage', 'view') || (hasPerm(r, 'inquireexpenses', 'view') && !hasPerm(r, 'applicationexpenses', 'view')),
      'D05 合心活動、聯誼金支出統計報表': (r) => hasPerm(r, 'reviewexpenses', 'view') || hasPerm(r, 'remitexpenses', 'view') || hasPerm(r, 'incomelistpage', 'view') || (hasPerm(r, 'inquireexpenses', 'view') && !hasPerm(r, 'applicationexpenses', 'view')),

      // C01, D03 和氣聯誼物資報表（GRM3, GRM4）
      'C01 和氣賀區請領報表': (r) => hasPerm(r, 'applicationgoods', 'view') || hasPerm(r, 'goodsreceive', 'view'),
      'D03 和氣聯誼物資支出統計報表': (r) => hasPerm(r, 'applicationgoods', 'view') || hasPerm(r, 'goodsreceive', 'view'),

      // C02, D06 合心聯誼物資報表（OFM, GRM1, GRM2, Treasurer）
      'C02 合心賀區請領報表': (r) => hasPerm(r, 'remitexpenses', 'view') || hasPerm(r, 'incomelistpage', 'view') || hasPerm(r, 'goodsmanage_hq', 'view') || hasPerm(r, 'goodsmanage_region', 'view'),
      'D06 合心聯誼物資支出統計報表': (r) => hasPerm(r, 'remitexpenses', 'view') || hasPerm(r, 'incomelistpage', 'view') || hasPerm(r, 'goodsmanage_hq', 'view') || hasPerm(r, 'goodsmanage_region', 'view'),

      // 支出檔案下載：活動金/聯誼金請領單（VFM1, VFM2, OFM, Treasurer, Statistics）
      '活動金請領單': (r) => hasPerm(r, 'inquireexpenses', 'view'),
      '聯誼金請領單': (r) => hasPerm(r, 'inquireexpenses', 'view'),

      // 支出檔案下載：聯誼物品請領單（僅 GRM4；GRM1~GRM3 屬於庫存「物資檔案下載」）
      '聯誼物品請領單': (r) => hasPerm(r, 'applicationgoods', 'view'),

      // 庫存下載：物資檔案下載（GRM1, GRM3；GRM2 明確無物資檔案下載）
      '聯誼物資表單': (r) => hasPerm(r, 'goodsmanage_hq', 'view') || hasPerm(r, 'goodsreceive', 'view')
    };

    mainMenu.querySelectorAll('a.dropdown-item[href]').forEach(link => {
      const href = (link.getAttribute('href') || '').trim();
      const li = link.closest('li');
      if (!href || href === '#' || href.startsWith('file/')) {
        if (li && !li.classList.contains('has-submenu')) {
          const itemLabel = (link.textContent || '').trim();
          const checker = PLACEHOLDER_MENU_PERM_CHECK[itemLabel];
          const canShow = checker ? Boolean(checker(roleObj)) : Boolean(roleObj && roleObj.isSuperAdmin);
          li.classList.toggle('hidden', !canShow);
        }
        return;
      }
      const file = href.split('/').pop().split('?')[0].toLowerCase();
      const pageKey = PAGE_KEY_BY_FILE[file];
      if (!pageKey) return;
      const canView = hasPerm(roleObj, pageKey, 'view');
      if (li) li.classList.toggle('hidden', !canView);
    });

    // 若第三層子選單內所有項目都隱藏，則連同第二層父項一起隱藏
    mainMenu.querySelectorAll('li.has-submenu').forEach(subLi => {
      const subLinks = Array.from(subLi.querySelectorAll('.submenu > li'));
      const activeItems = subLinks.filter(item => !item.classList.contains('dropdown-divider') && !item.classList.contains('hidden'));
      subLi.classList.toggle('hidden', activeItems.length === 0);
    });

    // 清理選單內多餘的分隔線（隱藏開頭、結尾或連續重複的 .dropdown-divider）
    mainMenu.querySelectorAll('.dropdown-menu, .submenu').forEach(listEl => {
      const children = Array.from(listEl.children);
      let hasVisibleItemBefore = false;
      let lastVisibleDivider = null;
      children.forEach(li => {
        if (li.classList.contains('dropdown-divider')) {
          if (!hasVisibleItemBefore) {
            li.classList.add('hidden');
          } else {
            li.classList.remove('hidden');
            lastVisibleDivider = li;
            hasVisibleItemBefore = false;
          }
        } else if (!li.classList.contains('hidden')) {
          hasVisibleItemBefore = true;
          lastVisibleDivider = null;
        }
      });
      if (lastVisibleDivider) {
        lastVisibleDivider.classList.add('hidden');
      }
    });

    // 若第一層主選單內所有項目都隱藏，則隱藏該主選單節點
    mainMenu.querySelectorAll('.menu-node').forEach(node => {
      const dropdown = node.querySelector('.dropdown-menu');
      if (!dropdown) return;
      const topItems = Array.from(dropdown.children).filter(el => !el.classList.contains('dropdown-divider') && !el.classList.contains('hidden'));
      node.classList.toggle('hidden', topItems.length === 0);
    });
  };

  // ==================== 3. 頁面進入檢查與按鈕級細項控管（情境 A） ====================
  const hideEl = (idOrEl) => {
    const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (el) el.classList.add('hidden');
  };

  const applyPageActionPermissions = (roleObj) => {
    const file = getCurrentPageFile();
    if (!file || file === 'index.html' || file === 'template.html') return;

    const pageKey = PAGE_KEY_BY_FILE[file];
    if (!pageKey) return;

    // 3-1. 若無該頁「檢視」權限，顯示提示並停留 3 秒鐘倒數後再自動導回首頁
    if (!hasPerm(roleObj, pageKey, 'view')) {
      let remainSec = 3;
      const mainEl = document.querySelector('main.page');
      if (mainEl) {
        mainEl.innerHTML = `
          <section class="panel" style="margin-top:32px;padding:40px 28px;text-align:center;">
            <h2 style="color:#be123c;margin:0 0 12px;font-size:20px;">目前權限層級無此頁面檢視權限</h2>
            <p style="color:#475569;margin:0 0 20px;font-size:15px;">
              目前模擬權限層級「<strong>${roleObj ? roleObj.name : ''}</strong>」未勾選此功能的「檢視」權限，系統將於 <strong id="unauth-countdown-sec" style="color:#0869ed;">3</strong> 秒後自動返回首頁。
            </p>
            <a href="index.html" class="btn primary">立即返回首頁</a>
          </section>
        `;
      }
      const timer = setInterval(() => {
        remainSec -= 1;
        const secEl = document.getElementById('unauth-countdown-sec');
        if (secEl) secEl.textContent = String(Math.max(0, remainSec));
        if (remainSec <= 0) {
          clearInterval(timer);
          window.location.replace('index.html');
        }
      }, 1000);
      return;
    }

    if (!roleObj || roleObj.isSuperAdmin) return;

    // 3-2. 針對「庫存作業 goodsmanage.html」依分層權限（本會 / 管理作業區 / 作業區）精準控管按鈕
    if (file === 'goodsmanage.html') {
      const syncGoodsManageByRole = () => {
        const gmRoleInput = document.getElementById('simulated-role');
        const label = gmRoleInput ? gmRoleInput.value.trim() : '';
        let tier = 'hq';
        if (label.includes('管理作業區')) tier = 'region';
        else if (label.includes('作業區倉庫')) tier = 'area';

        const canCreate = getTierPerm(roleObj, tier, 'create');
        const canEdit = getTierPerm(roleObj, tier, 'edit');
        const canDelete = getTierPerm(roleObj, tier, 'delete');
        const canApprove = getTierPerm(roleObj, tier, 'approve');

        if (!canCreate) {
          hideEl('btn-vendor-add');
          hideEl('btn-transfer-add');
          hideEl('btn-diff-add');
        }
        if (!canEdit) {
          document.querySelectorAll('.btn-vendor-edit, .btn-transfer-edit, .btn-diff-edit').forEach(hideEl);
          hideEl('btn-vendor-save');
          hideEl('btn-transfer-save');
          hideEl('btn-diff-save');
        }
        if (!canDelete) {
          hideEl('btn-vendor-delete');
          hideEl('btn-transfer-delete');
          hideEl('btn-diff-delete');
        }
        if (!canApprove) {
          document.querySelectorAll('.btn-sign-receive, .btn-sign-return').forEach(hideEl);
        }
      };

      let gmApplying = false;
      let gmScheduled = false;
      const safeSyncGm = () => {
        if (gmApplying) return;
        gmApplying = true;
        try {
          syncGoodsManageByRole();
        } finally {
          gmApplying = false;
        }
      };
      safeSyncGm();
      const pageEl = document.querySelector('main.page');
      if (pageEl) {
        const gmObs = new MutationObserver(() => {
          if (gmApplying || gmScheduled) return;
          gmScheduled = true;
          requestAnimationFrame(() => {
            gmScheduled = false;
            safeSyncGm();
          });
        });
        gmObs.observe(pageEl, { childList: true, subtree: true });
      }
      return;
    }

    // 3-3. 一般頁面按鈕級控制（情境 A：未勾選即隱藏對應操作按鈕）
    const canCreate = hasPerm(roleObj, pageKey, 'create');
    const canEdit = hasPerm(roleObj, pageKey, 'edit');
    const canDelete = hasPerm(roleObj, pageKey, 'delete');
    const canApprove = hasPerm(roleObj, pageKey, 'approve');
    const canRemit = hasPerm(roleObj, pageKey, 'remit');
    const canLedger = hasPerm(roleObj, pageKey, 'ledger');
    const canExport = hasPerm(roleObj, pageKey, 'export');

    const applyDynamicButtons = () => {
      if (!canCreate) {
        ['btn-add-form', 'btn-switch-create-top', 'btn-create-role', 'btn-copy-current-role', 'btn-open-add-admin', 'btn-add-line-item', 'btn-add-ldap', 'btn-mgr-add-ldap', 'btn-batch-add-members', 'btn-open-member-picker'].forEach(hideEl);
        if (file === 'remitbank.html') {
          const box = document.getElementById('bank-editor-box');
          if (box && box.classList.contains('is-create-mode')) box.classList.add('hidden');
        }
      }
      if (!canEdit) {
        ['btn-form-save', 'btn-save-mc', 'btn-save-bank', 'btn-save-crew', 'btn-save-area', 'btn-save-warehouse', 'btn-mgr-save', 'btn-stock-save', 'btn-detail-save', 'btn-admin-save', 'btn-submit-forms', 'submit', 'modal-save', 'total-submit', 'btn-edit-role-info', 'btn-move-right', 'btn-move-left'].forEach(hideEl);
        document.querySelectorAll('.btn-edit-account, .btn-edit-row').forEach(hideEl);
        if (file === 'goodsstock.html') {
          document.querySelectorAll('#goodsstock-tbody input').forEach(inp => { inp.disabled = true; });
        }
      }
      if (!canDelete) {
        ['btn-form-delete', 'btn-delete-mc', 'btn-delete-bank', 'btn-delete-current-role', 'btn-batch-remove-admins', 'deletepay', 'btn-batch-remove-members'].forEach(hideEl);
        document.querySelectorAll('.btn-del-item, .btn-delete-row').forEach(hideEl);
      }
      if (!canApprove) {
        ['btn-approve-forms', 'btn-reject-forms', 'btn-detail-approve', 'btn-detail-reject', 'btn-modal-approve', 'btn-modal-reject', 'btn-batch-approve', 'btn-batch-reject', 'btn-receive-confirm'].forEach(hideEl);
        document.querySelectorAll('.btn-receive').forEach(hideEl);
      }
      if (!canRemit) {
        ['btn-complete-remit', 'btn-reject-forms', 'btn-detail-remit', 'btn-detail-reject', 'top-remit-date-wrap'].forEach(hideEl);
      }
      if (!canLedger) {
        document.querySelectorAll('#master-tbody input[type="checkbox"], #master-tbody button').forEach(hideEl);
      }
      if (!canExport) {
        ['btn-print-pdf', 'btn-heqi-print', 'btn-heqi-stat-print', 'btn-hexin-print', 'btn-hexin-stat-print', 'btn-print-history'].forEach(hideEl);
      }
      if (!hasPerm(roleObj, 'group_collection_sheet', 'view')) {
        hideEl('group-sheet');
      }
      if (!hasPerm(roleObj, 'historypayment', 'view')) {
        ['history', 'btn-member-history'].forEach(hideEl);
      }
    };

    let isApplying = false;
    let rafScheduled = false;
    const safeApplyDynamicButtons = () => {
      if (isApplying) return;
      isApplying = true;
      try {
        applyDynamicButtons();
      } finally {
        isApplying = false;
      }
    };

    safeApplyDynamicButtons();
    const pageRoot = document.querySelector('main.page') || document.body;
    const obs = new MutationObserver(() => {
      if (isApplying || rafScheduled) return;
      rafScheduled = true;
      requestAnimationFrame(() => {
        rafScheduled = false;
        safeApplyDynamicButtons();
      });
    });
    obs.observe(pageRoot, { childList: true, subtree: true });
  };

  window.CTA = window.CTA || {};
  window.CTA.Permissions = {
    ROLE_STORAGE_KEY,
    SIMULATED_ROLE_KEY,
    PAGE_KEY_BY_FILE,
    loadRolesCatalog,
    getSelectedSimulatedRoleId,
    setSelectedSimulatedRoleId,
    getActiveRoleObj,
    hasPerm,
    getAllowedWarehouseTiers,
    getTierPerm,
    refreshNavbar: async () => {
      const roles = await loadRolesCatalog();
      renderNavbarRoleSwitcher(roles);
      applyNavbarPermissions(getActiveRoleObj(roles));
    }
  };

  const bootPermissions = async () => {
    const roles = await loadRolesCatalog();
    const activeRole = getActiveRoleObj(roles);
    renderNavbarRoleSwitcher(roles);
    applyNavbarPermissions(activeRole);
    applyPageActionPermissions(activeRole);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootPermissions);
  } else {
    bootPermissions();
  }

  window.addEventListener('storage', (e) => {
    if (e.key === ROLE_STORAGE_KEY || e.key === SIMULATED_ROLE_KEY) {
      bootPermissions();
    }
  });
})();
