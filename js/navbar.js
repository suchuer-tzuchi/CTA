// 全站統一 checkbox 尺寸為小型（17px × 17px）
(function() {
  if (typeof document !== 'undefined' && !document.getElementById('cta-unified-checkbox-style')) {
    const st = document.createElement('style');
    st.id = 'cta-unified-checkbox-style';
    st.textContent = [
      'html body input[type="checkbox"],',
      'html body .choice input[type="checkbox"],',
      'html body .modal input[type="checkbox"],',
      'html body .detail-table input[type="checkbox"],',
      'html body .submit-row-checkbox,',
      'html body .submit-check-all-label input[type="checkbox"] {',
      '  width: 17px;',
      '  height: 17px;',
      '  min-width: 17px;',
      '  min-height: 17px;',
      '  accent-color: #0869ed;',
      '  cursor: pointer;',
      '  vertical-align: middle;',
      '}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }
})();

// 自動載入頂部導覽列與圖示 SVG
document.addEventListener("DOMContentLoaded", function() {
  const headerHTML = `<svg xmlns="http://www.w3.org/2000/svg" class="svg-sprite" aria-hidden="true"><symbol id="ico-edit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></symbol><symbol id="ico-briefcase" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></symbol>
<symbol id="ico-home" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9"/><path d="M9 21v-7h6v7"/></symbol><symbol id="ico-file-text" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></symbol><symbol id="ico-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.7" cy="10.7" r="6.7"/><path d="m16 16 5 5"/></symbol><symbol id="ico-eraser" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></symbol><symbol id="ico-calculator" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><rect x="8" y="5" width="8" height="4"/><path d="M8 12h1m3 0h1m3 0h.01M8 16h1m3 0h1m3 0h.01M8 19h1m3 0h1m3 0h.01"/></symbol><symbol id="ico-chevron-left" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></symbol>
<symbol id="ico-chevron-right" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></symbol>
<symbol id="ico-clipboard-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/></symbol>
<symbol id="ico-book-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></symbol>
<symbol id="ico-file-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><circle cx="11.5" cy="14.5" r="2.5"/><path d="m13.3 16.3 1.7 1.7"/></symbol>
<symbol id="ico-file-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="M9 15h6"/></symbol>
<symbol id="ico-banknote" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></symbol>
<symbol id="ico-package-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 16h6"/><path d="M19 13v6"/><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" y1="22" x2="12" y2="12"/></symbol>
<symbol id="ico-package-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 16 2 2 4-4"/><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" y1="22" x2="12" y2="12"/></symbol>
<symbol id="ico-package-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" y1="22" x2="12" y2="12"/><circle cx="18.5" cy="15.5" r="2.5"/><path d="M20.27 17.27 22 19"/></symbol><symbol id="ico-warehouse" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12"/><path d="M6 14h12"/><rect x="6" y="10" width="12" height="12"/></symbol><symbol id="ico-shield-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></symbol><symbol id="ico-users" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></symbol></svg>
<!-- 頂部上方選單 (Top Navbar) -->
<header class="top-navbar">
  <div class="top-navbar-container">
    <div class="nav-left">
      <button type="button" class="mobile-menu-toggle" id="mobileMenuBtn" aria-label="選單">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
      </button>
      <a class="brand-logo" href="index.html" title="慈濟基金會｜返回首頁">
        <img src="images/logo.png" alt="慈濟 Logo">
      </a>
      <ul class="main-menu">
        <li class="menu-node">
          <a class="menu-link has-dropdown" href="#"><span>收入管理</span><span class="mobile-arrow">▾</span></a>
          <ul class="dropdown-menu">
            <li><a class="dropdown-item" href="searchincome.html">繳款作業</a></li>
            <li><a class="dropdown-item" href="reviewincome.html">審核作業</a></li>
            <li><a class="dropdown-item" href="incomelistpage.html">列帳作業</a></li>
            <li><a class="dropdown-item" href="inquireincome.html">收入查詢</a></li>
            <li class="dropdown-divider"></li>
            <li class="has-submenu">
              <a class="dropdown-item" href="#">報表 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="historypayment.html">歷史繳款紀錄</a></li>
                <li><a class="dropdown-item" href="heqi_income_report.html">和氣收入明細總表</a></li>
                <li><a class="dropdown-item" href="hexin_income_report.html">合心收入明細彙總表</a></li>
                <li><a class="dropdown-item" href="heqi_income_stat_report.html">和氣收入統計總表</a></li>
                <li><a class="dropdown-item" href="hexin_income_stat_report.html">合心收入統計總表</a></li>
              </ul>
            </li>
            <li class="has-submenu">
              <a class="dropdown-item" href="#">下載 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="group_collection_sheet.html">聯誼金收款表</a></li>
                <li><a class="dropdown-item" href="file/聯誼金收入收據.pdf" download="聯誼金收入收據.pdf" target="_blank" rel="noopener">聯誼金收據單</a></li>
              </ul>
            </li>
          </ul>
        </li>
        <li class="menu-node">
          <a class="menu-link has-dropdown" href="#"><span>支出管理</span><span class="mobile-arrow">▾</span></a>
          <ul class="dropdown-menu">
            <li class="has-submenu">
              <a class="dropdown-item" href="#">活動、聯誼金 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="applicationexpenses.html">申請編輯</a></li>
                <li><a class="dropdown-item" href="reviewexpenses.html">審核作業</a></li>
                <li><a class="dropdown-item" href="remitexpenses.html">匯款作業</a></li>
                <li><a class="dropdown-item" href="inquireexpenses.html">支出查詢</a></li>
              </ul>
            </li>
            <li class="has-submenu">
              <a class="dropdown-item" href="#">聯誼物資 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="applicationgoods.html">申請編輯</a></li>
                <li><a class="dropdown-item" href="goodsreceive.html">領取作業</a></li>
                <li><a class="dropdown-item" href="inquiregoods.html">領取查詢</a></li>
              </ul>
            </li>
            <li class="dropdown-divider"></li>
            <li class="has-submenu">
              <a class="dropdown-item" href="#">報表 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="#">B01 和氣活動金支出報表</a></li>
                <li><a class="dropdown-item" href="#">B02 和氣聯誼金支出報表</a></li>
                <li><a class="dropdown-item" href="#">D02 和氣活動、聯誼金支出統計報表</a></li>
                <li><a class="dropdown-item" href="#">B03 合心活動支出報表</a></li>
                <li><a class="dropdown-item" href="#">B04 合心聯誼金支出報表</a></li>
                <li><a class="dropdown-item" href="#">D05 合心活動、聯誼金支出統計報表</a></li>
                <li class="dropdown-divider"></li>
                <li><a class="dropdown-item" href="#">C01 和氣賀區請領報表</a></li>
                <li><a class="dropdown-item" href="#">D03 和氣聯誼物資支出統計報表</a></li>
                <li><a class="dropdown-item" href="#">C02 合心賀區請領報表</a></li>
                <li><a class="dropdown-item" href="#">D06 合心聯誼物資支出統計報表</a></li>
              </ul>
            </li>
            <li class="has-submenu">
              <a class="dropdown-item" href="#">下載 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="file/活動金請領單.xls" download="活動金請領單.xls">活動金請領單</a></li>
                <li><a class="dropdown-item" href="file/聯誼金請領單.doc" download="聯誼金請領單.doc">聯誼金請領單</a></li>
                <li><a class="dropdown-item" href="file/聯誼物品請領單.doc" download="聯誼物品請領單.doc">聯誼物品請領單</a></li>
              </ul>
            </li>
          </ul>
        </li>
        <li class="menu-node">
          <a class="menu-link has-dropdown" href="#"><span>庫存管理</span><span class="mobile-arrow">▾</span></a>
          <ul class="dropdown-menu">
            <li><a class="dropdown-item" href="goodsmanage.html">庫存作業</a></li>
            <li class="dropdown-divider"></li>
            <li class="has-submenu">
              <a class="dropdown-item" href="#">下載 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="file/庫存管理_聯誼物資表單.ods" download="庫存管理_聯誼物資表單.ods">聯誼物資表單</a></li>
              </ul>
            </li>
          </ul>
        </li>
        <li class="menu-node">
          <a class="menu-link has-dropdown" href="#"><span>業務設定</span><span class="mobile-arrow">▾</span></a>
          <ul class="dropdown-menu">
            <li class="has-submenu">
              <a class="dropdown-item" href="#">組隊設定 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="setupcrew.html">人員設定</a></li>
                <li><a class="dropdown-item" href="setupwork.html">作業區設定</a></li>
              </ul>
            </li>
            <li class="has-submenu">
              <a class="dropdown-item" href="#">倉庫設定 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="stockmanager.html">倉庫管理員設定</a></li>
                <li><a class="dropdown-item" href="setupworkstock.html">作業區倉庫設定</a></li>
                <li><a class="dropdown-item" href="goodsstock.html">安全庫存量設定</a></li>
              </ul>
            </li>
            <li class="has-submenu">
              <a class="dropdown-item" href="#">資料異動 <span class="sub-arrow">▶</span></a>
              <ul class="submenu">
                <li><a class="dropdown-item" href="memberchanges.html">異動申請</a></li>
                <li><a class="dropdown-item" href="memberchanges_review.html">異動作業</a></li>
                <li><a class="dropdown-item" href="couplebinding.html">同修設定</a></li>
                <li><a class="dropdown-item" href="paymentsetting.html">繳費設定</a></li>
              </ul>
            </li>
            <li><a class="dropdown-item" href="remitbank.html">匯款帳戶設定</a></li>
          </ul>
        </li>
        <li class="menu-node">
          <a class="menu-link has-dropdown" href="#"><span>系統設定</span><span class="mobile-arrow">▾</span></a>
          <ul class="dropdown-menu">
            <li><a class="dropdown-item" href="rolepermission.html">權限分級設定</a></li>
            <li><a class="dropdown-item" href="adminmanager.html">管理員設定</a></li>
          </ul>
        </li>
        <li class="menu-node">
          <a class="menu-link" id="btn-nav-logout" href="#">登出</a>
        </li>
      </ul>
    </div>
    <div class="nav-right">
      <span class="nav-user-greeting u-s-9174800a">張1，您好</span>
      版本號：1.5.4
    </div>
  </div>
</header>`;
  document.body.insertAdjacentHTML('afterbegin', headerHTML);

  const logoutBtn = document.getElementById('btn-nav-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      alert('已執行登出');
    });
  }

  // 漢堡選單切換
  const mobileBtn = document.getElementById('mobileMenuBtn');
  const mainMenu = document.querySelector('.main-menu');
  if (mobileBtn && mainMenu) {
    mobileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      mainMenu.classList.toggle('active');
    });
  }

  // 主選單點擊：手機版手風琴模式（展開當前選單時，自動收合其他主選單）
  document.querySelectorAll('.menu-link').forEach(link => {
    link.addEventListener('click', (e) => {
      if (link.getAttribute('href') === '#') {
        e.preventDefault();
      }
      const parentNode = link.closest('.menu-node');
      const hasDropdown = parentNode && parentNode.querySelector('.dropdown-menu');
      if (hasDropdown && window.innerWidth <= 850) {
        e.stopPropagation();
        const willOpen = !parentNode.classList.contains('open');

        // 收合其他所有主選單及其內部已展開的次選單
        document.querySelectorAll('.main-menu > .menu-node').forEach(node => {
          if (node !== parentNode) {
            node.classList.remove('open');
            node.querySelectorAll('.has-submenu.open').forEach(sub => sub.classList.remove('open'));
          }
        });

        parentNode.classList.toggle('open', willOpen);

        // 若上方選單收合導致捲動位置偏移，確保目前展開的選單維持在可視範圍頂部
        if (willOpen && mainMenu && parentNode.offsetTop < mainMenu.scrollTop) {
          mainMenu.scrollTop = parentNode.offsetTop;
        }
      }
    });
  });

  // 次選單點擊：手機版支援點擊展開/收合第三層選單（同層級互斥自動收合）
  document.querySelectorAll('.dropdown-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if (item.getAttribute('href') === '#') {
        e.preventDefault();
      }
      const parentSub = item.closest('.has-submenu');
      if (parentSub && parentSub.querySelector('.submenu') && window.innerWidth <= 850) {
        e.stopPropagation();
        const willOpen = !parentSub.classList.contains('open');
        const siblingList = parentSub.parentElement;
        if (siblingList) {
          Array.from(siblingList.children).forEach(li => {
            if (li !== parentSub && li.classList && li.classList.contains('has-submenu')) {
              li.classList.remove('open');
              li.querySelectorAll('.has-submenu.open').forEach(sub => sub.classList.remove('open'));
            }
          });
        }
        parentSub.classList.toggle('open', willOpen);
      }
    });
  });

  // 點擊選單外部時關閉手機版漢堡選單
  document.addEventListener('click', (e) => {
    if (window.innerWidth <= 850 && mainMenu && mainMenu.classList.contains('active')) {
      if (!e.target.closest('.top-navbar')) {
        mainMenu.classList.remove('active');
      }
    }
  });

  // 全站通用：所有可編輯文字／搜尋輸入框自動清除前後空白（含半形、全形空格與零寬字元）
  const isTrimmableTextField = (el) => {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      return t === 'text' || t === 'search';
    }
    return false;
  };
  const cleanTrimGlobal = (str) => (window.CTA && window.CTA.cleanTrim) ? window.CTA.cleanTrim(str) : String(str || '').trim();
  const stripLeadingGlobal = (str) => (window.CTA && window.CTA.stripLeadingSpace) ? window.CTA.stripLeadingSpace(str) : String(str || '').replace(/^\s+/, '');

  document.addEventListener('paste', (e) => {
    const el = e.target;
    if (!isTrimmableTextField(el)) return;
    setTimeout(() => {
      const trimmed = cleanTrimGlobal(el.value);
      if (el.value !== trimmed) {
        el.value = trimmed;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, 0);
  }, true);

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!isTrimmableTextField(el)) return;
    const stripped = stripLeadingGlobal(el.value);
    if (el.value !== stripped) {
      el.value = stripped;
    }
  }, true);

  ['focusout', 'change'].forEach((evtName) => {
    document.addEventListener(evtName, (e) => {
      const el = e.target;
      if (!isTrimmableTextField(el)) return;
      const trimmed = cleanTrimGlobal(el.value);
      if (el.value !== trimmed) {
        el.value = trimmed;
      }
    }, true);
  });

  // 全站統一：「顯示本次繳款」預設打勾（包含審核作業明細彈窗開啟時與繳款作業查詢載入時）
  const syncDefaultCheckedOnReveal = (containerId, checkboxId) => {
    const container = document.getElementById(containerId);
    const chk = document.getElementById(checkboxId);
    if (!container || !chk) return;

    let wasHidden = container.classList.contains('hidden');
    const applyDefaultChecked = () => {
      if (!chk.checked) {
        chk.checked = true;
        chk.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };

    if (!wasHidden) {
      setTimeout(applyDefaultChecked, 0);
    }

    const obs = new MutationObserver(() => {
      const isHidden = container.classList.contains('hidden');
      if (wasHidden && !isHidden) {
        setTimeout(applyDefaultChecked, 0);
      }
      wasHidden = isHidden;
    });
    obs.observe(container, { attributes: true, attributeFilter: ['class'] });
  };

  syncDefaultCheckedOnReveal('unit-detail-modal', 'unit-filter-paid');
  syncDefaultCheckedOnReveal('income-status', 'filter-paid-checkbox');
});
