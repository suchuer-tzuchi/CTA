// 全站共用工具與元件庫 (CTA Common Library)
(() => {
  'use strict';

  // 一次性清除所有 cta_ / CTA_ 開頭的 localStorage 快取資料
  const clearAllCtaStorage = () => {
    let removedCount = 0;
    try {
      const targetKeys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.toLowerCase().startsWith('cta_')) {
          targetKeys.push(k);
        }
      }
      targetKeys.forEach(k => {
        localStorage.removeItem(k);
        removedCount++;
      });
    } catch (_) { }
    return removedCount;
  };

  const $ = id => document.getElementById(id);

  // ==================== 一、字串、金額與日期格式化工具 ====================
  const sharedStrokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });
  const compareStroke = (a, b) => sharedStrokeCollator.compare(String(a || '').trim(), String(b || '').trim());
  const getCurrentYear = () => String(new Date().getFullYear());

  const cleanTrim = str => String(str || '').replace(/^[\s\u3000\u00A0\u200B-\u200D\uFEFF]+|[\s\u3000\u00A0\u200B-\u200D\uFEFF]+$/g, '');
  const stripLeadingSpace = str => String(str || '').replace(/^[\s\u3000\u00A0\u200B-\u200D\uFEFF]+/, '');
  const money = n => Number(n || 0).toLocaleString('zh-TW');
  const maskAccountLast5 = (val) => {
    const s = String(val || '').trim();
    if (!s) return '';
    return s.length <= 5 ? s : '*'.repeat(s.length - 5) + s.slice(-5);
  };
  const escapeAttr = str => String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/\x22/g, '&quot;')
    .replace(/\x27/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const sanitizeModalHtml = (rawHtml) => {
    const escaped = escapeAttr(rawHtml);
    return escaped
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
      .replace(/&lt;(\/?)(strong|b)&gt;/gi, '<$1$2>')
      .replace(/&lt;span class=&quot;(u-c-[a-z0-9-]+)&quot;&gt;/gi, '<span class="$1">')
      .replace(/&lt;\/span&gt;/gi, '</span>');
  };

  const toHyphenDate = d => String(d || '').trim().split('/').join('-');
  const toSlashDate = d => String(d || '').trim().split('-').join('/');

  let lastRecordedEpochMs = 0;
  const syncRecordedFloorMs = (records) => {
    if (!Array.isArray(records)) return;
    const now = new Date();
    const pad2 = n => String(n).padStart(2, '0');
    const todayHyphen = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    records.forEach(rec => {
      if (!rec || typeof rec !== 'object') return;
      const d = String(rec.date || rec.applyDate || '').trim().split('/').join('-');
      if (d === todayHyphen) {
        const ms = getRecordTimeMs(rec);
        if (ms > lastRecordedEpochMs) {
          lastRecordedEpochMs = ms;
        }
      }
    });
  };

  const getNowMsRecord = () => {
    const rawMs = Date.now();
    const ms = rawMs <= lastRecordedEpochMs ? lastRecordedEpochMs + 1 : rawMs;
    lastRecordedEpochMs = ms;
    const d = new Date(ms);
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    const y = d.getFullYear();
    const m = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hh = pad(d.getHours());
    const mm = pad(d.getMinutes());
    const ss = pad(d.getSeconds());
    const sss = pad(d.getMilliseconds(), 3);
    const slash = `${y}/${m}/${day}`;
    const hyphen = `${y}-${m}-${day}`;
    const display = `${slash} ${hh}:${mm}`;
    const fullMs = `${slash} ${hh}:${mm}:${ss}.${sss}`;
    const isoMs = `${hyphen} ${hh}:${mm}:${ss}.${sss}`;
    return { slash, hyphen, display, fullMs, isoMs, ms };
  };

  const getTodayDates = () => {
    const now = getNowMsRecord();
    return {
      slash: now.slash,
      hyphen: now.hyphen,
      display: now.display,
      fullMs: now.fullMs,
      isoMs: now.isoMs,
      ms: now.ms
    };
  };

  const parseTimestampMs = (val) => {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    const s = String(val || '').trim();
    if (!s) return 0;
    const m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?)?$/);
    if (!m) {
      const parsed = Date.parse(s);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    const hour = Number(m[4] || 0);
    const minute = Number(m[5] || 0);
    const second = Number(m[6] || 0);
    const ms = Number(String(m[7] || '0').padEnd(3, '0'));
    return new Date(year, month, day, hour, minute, second, ms).getTime();
  };

  const getRecordTimeMs = (rec) => {
    if (!rec || typeof rec !== 'object') return 0;
    if (typeof rec.updatedAtMs === 'number' && Number.isFinite(rec.updatedAtMs) && rec.updatedAtMs > 0) return rec.updatedAtMs;
    if (typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt > 0) return rec.updatedAt;
    if (rec.updatedAtStr) {
      const p = parseTimestampMs(rec.updatedAtStr);
      if (p > 0) return p;
    }
    if (typeof rec.createdAtMs === 'number' && Number.isFinite(rec.createdAtMs) && rec.createdAtMs > 0) return rec.createdAtMs;
    if (rec.createdAtStr) {
      const p = parseTimestampMs(rec.createdAtStr);
      if (p > 0) return p;
    }
    return parseTimestampMs(rec.applyDate || rec.date || rec.processDate || '');
  };

  // ==================== 二、右下角 Toast 提示 ====================
  let toastTimer = null;
  const toast = (msg, duration = 2600) => {
    ensureGlobalModals();
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
  };

  // ==================== 三、全站統一 Alert / Confirm / Esc 彈窗管理 ====================
  let pendingConfirmCallback = null;
  let pendingAlertCloseCallback = null;
  const customModalEscRegistry = [];

  const registerModalEsc = (modalId, closeFn) => {
    if (!modalId || typeof closeFn !== 'function') return;
    const idx = customModalEscRegistry.findIndex(item => item.modalId === modalId);
    if (idx !== -1) customModalEscRegistry[idx].closeFn = closeFn;
    else customModalEscRegistry.push({ modalId, closeFn });
  };

  const closeAlert = () => {
    const modal = $('alert-modal');
    if (modal) modal.classList.add('hidden');
    const cb = pendingAlertCloseCallback;
    pendingAlertCloseCallback = null;
    if (typeof cb === 'function') cb();
  };

  const closeConfirm = () => {
    const modal = $('confirm-modal');
    if (modal) modal.classList.add('hidden');
    pendingConfirmCallback = null;
  };

  const closePersonSelectModal = () => {
    const modal = $('person-select-modal');
    if (modal) modal.classList.add('hidden');
  };

  const bindOnce = (id, eventName, handler) => {
    const el = $(id);
    if (!el || el.dataset[`ctaBound_${eventName}`] === '1') return;
    el.dataset[`ctaBound_${eventName}`] = '1';
    el.addEventListener(eventName, handler);
  };

  const ensureGlobalModals = () => {
    if (!document.body) return;
    if (!$('confirm-modal')) {
      document.body.insertAdjacentHTML('beforeend', `
        <div class="overlay hidden u-s-f1715561" id="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
          <div class="modal dialog-modal">
            <div class="modal-head dialog-head">
              <h2 id="confirm-modal-title">操作確認</h2>
              <button type="button" class="x" id="close-confirm" aria-label="關閉">&times;</button>
            </div>
            <div class="modal-body dialog-body" id="confirm-modal-body"></div>
            <div class="modal-foot dialog-foot">
              <button type="button" class="btn primary" id="btn-confirm-ok">確定</button>
              <button type="button" class="btn" id="btn-confirm-cancel">取消</button>
            </div>
          </div>
        </div>
      `);
    }
    if (!$('alert-modal')) {
      document.body.insertAdjacentHTML('beforeend', `
        <div class="overlay hidden u-s-f3fe0f5e" id="alert-modal" role="dialog" aria-modal="true" aria-labelledby="alert-modal-title">
          <div class="modal dialog-modal">
            <div class="modal-head dialog-head">
              <h2 id="alert-modal-title">提示訊息</h2>
              <button type="button" class="x" id="close-alert" aria-label="關閉">&times;</button>
            </div>
            <div class="modal-body dialog-body" id="alert-modal-body">提示訊息</div>
            <div class="modal-foot dialog-foot">
              <button type="button" class="btn primary" id="btn-alert-ok">確定</button>
            </div>
          </div>
        </div>
      `);
    }
    if (!$('toast')) {
      document.body.insertAdjacentHTML('beforeend', `<div id="toast" class="toast hidden" role="status" aria-live="polite"></div>`);
    }
  };

  const ensureDialogBindings = () => {
    ensureGlobalModals();
    bindOnce('close-alert', 'click', closeAlert);
    bindOnce('btn-alert-ok', 'click', closeAlert);
    bindOnce('close-confirm', 'click', closeConfirm);
    bindOnce('btn-confirm-cancel', 'click', closeConfirm);
    bindOnce('btn-confirm-ok', 'click', () => {
      const cb = pendingConfirmCallback;
      closeConfirm();
      if (typeof cb === 'function') cb();
    });
    bindOnce('close-person-select', 'click', closePersonSelectModal);
    bindOnce('btn-person-select-leave', 'click', closePersonSelectModal);
  };

  const alertModal = (message, onClose = null) => {
    ensureDialogBindings();
    const modal = $('alert-modal');
    const body = $('alert-modal-body');
    if (!modal || !body) return;
    body.innerHTML = sanitizeModalHtml(message);
    pendingAlertCloseCallback = typeof onClose === 'function' ? onClose : null;
    modal.classList.remove('hidden');
    const okBtn = $('btn-alert-ok');
    if (okBtn) setTimeout(() => okBtn.focus(), 0);
  };

  const confirmModal = (message, optionsOrOkText = '確定', onOk = null, title = '操作確認') => {
    ensureDialogBindings();
    const modal = $('confirm-modal');
    const body = $('confirm-modal-body');
    const btnOk = $('btn-confirm-ok');
    if (!modal || !body || !btnOk) return;

    let okText = '確定';
    let okClass = 'btn primary';
    let modalTitle = title || '操作確認';

    if (optionsOrOkText && typeof optionsOrOkText === 'object') {
      okText = optionsOrOkText.okText || '確定';
      okClass = optionsOrOkText.okClass || 'btn primary';
      modalTitle = optionsOrOkText.title || modalTitle;
    } else if (typeof optionsOrOkText === 'string' && optionsOrOkText) {
      okText = optionsOrOkText;
    }

    const titleEl = $('confirm-modal-title');
    if (titleEl) titleEl.textContent = modalTitle;

    body.innerHTML = sanitizeModalHtml(message);
    btnOk.className = okClass;
    btnOk.textContent = okText;
    pendingConfirmCallback = typeof onOk === 'function' ? onOk : null;
    modal.classList.remove('hidden');
    setTimeout(() => btnOk.focus(), 0);
  };

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const alertEl = $('alert-modal');
    if (alertEl && !alertEl.classList.contains('hidden')) { closeAlert(); return; }
    const confirmEl = $('confirm-modal');
    if (confirmEl && !confirmEl.classList.contains('hidden')) { closeConfirm(); return; }
    const personEl = $('person-select-modal');
    if (personEl && !personEl.classList.contains('hidden')) { closePersonSelectModal(); return; }
    for (let i = customModalEscRegistry.length - 1; i >= 0; i--) {
      const entry = customModalEscRegistry[i];
      const el = $(entry.modalId);
      if (el && !el.classList.contains('hidden')) { entry.closeFn(); return; }
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureDialogBindings);
  } else {
    ensureDialogBindings();
  }

  // ==================== 四、全站統一分頁元件 ====================
  const getPageList = (totalPages, cur) => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages = [1];
    if (cur > 3) pages.push('...');
    for (let p = Math.max(2, cur - 1); p <= Math.min(totalPages - 1, cur + 1); p++) {
      pages.push(p);
    }
    if (cur < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  };

  const createPagination = ({
    onChange,
    containerId = 'pagination',
    perPageId = 'per-page-select',
    prevId = 'page-prev',
    nextId = 'page-next',
    numbersId = 'page-numbers',
    totalPagesId = 'total-pages',
    totalItemsId = 'total-items'
  } = {}) => {
    let currentPage = 1;
    let currentTotalPages = 1;

    const getPerPage = () => {
      const sel = $(perPageId);
      return sel ? (parseInt(sel.value, 10) || 10) : 10;
    };

    const prevBtn = $(prevId);
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (currentPage > 1) {
          currentPage--;
          if (typeof onChange === 'function') onChange(currentPage, 'page');
        }
      });
    }

    const nextBtn = $(nextId);
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (currentPage < currentTotalPages) {
          currentPage++;
          if (typeof onChange === 'function') onChange(currentPage, 'page');
        }
      });
    }

    const perPageSel = $(perPageId);
    if (perPageSel) {
      perPageSel.addEventListener('change', () => {
        currentPage = 1;
        if (typeof onChange === 'function') onChange(currentPage, 'perPage');
      });
    }

    const render = (totalCount, totalPages, page = currentPage) => {
      const pagEl = $(containerId);
      currentTotalPages = Math.max(1, Number(totalPages) || 1);
      currentPage = Math.min(Math.max(1, Number(page) || 1), currentTotalPages);

      if (!pagEl) return;
      if (totalCount === 0) {
        pagEl.classList.add('hidden');
        return;
      }

      pagEl.classList.remove('hidden');
      const itemsEl = $(totalItemsId);
      const pagesEl = $(totalPagesId);
      if (itemsEl) itemsEl.textContent = String(totalCount);
      if (pagesEl) pagesEl.textContent = String(currentTotalPages);

      const numBox = $(numbersId);
      if (numBox) {
        numBox.innerHTML = getPageList(currentTotalPages, currentPage).map(p => {
          if (p === '...') return `<span class="page-info u-s-a1f53940">…</span>`;
          return `<button type="button" class="page-btn ${p === currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
        }).join('');

        numBox.querySelectorAll('.page-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            currentPage = parseInt(btn.dataset.page, 10);
            if (typeof onChange === 'function') onChange(currentPage, 'page');
          });
        });
      }

      if (prevBtn) prevBtn.classList.toggle('disabled', currentPage === 1);
      if (nextBtn) nextBtn.classList.toggle('disabled', currentPage === currentTotalPages);
    };

    return {
      render,
      getPage: () => currentPage,
      setPage: (p) => { currentPage = Math.max(1, Number(p) || 1); },
      getPerPage
    };
  };

  // ==================== 五、可搜尋下拉選單元件 (Combo-box) ====================
  const resolveOptionKey = (rawVal, optionsList = []) => {
    if (!rawVal) return '';
    if (optionsList.includes(rawVal)) return rawVal;
    const kw = rawVal.toLowerCase();
    return optionsList.find(k => k.toLowerCase().includes(kw)) || '';
  };

  const measureControlTextWidth = (text, refEl, { minWidth = 185, extraPadding = 52 } = {}) => {
    const cleaned = cleanTrim(text);
    if (!cleaned || !refEl) return minWidth;
    const canvas = measureControlTextWidth._canvas || (measureControlTextWidth._canvas = document.createElement('canvas'));
    const ctx = canvas.getContext('2d');
    const style = window.getComputedStyle(refEl);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const textWidth = Math.ceil(ctx.measureText(cleaned).width);
    return Math.max(minWidth, textWidth + extraPadding);
  };

  const syncComboAutoWidth = (wrapEl, inputEl, { minWidth = 185, extraPadding = 76 } = {}) => {
    if (!wrapEl || !inputEl) return;
    const cleaned = cleanTrim(inputEl.value);
    inputEl.title = cleaned;
    wrapEl.classList.toggle('has-value', Boolean(cleaned));
    wrapEl.style.setProperty('--combo-min-w', `${minWidth}px`);
    wrapEl.style.setProperty('--combo-w', `${measureControlTextWidth(cleaned, inputEl, { minWidth, extraPadding })}px`);
  };

  const bindSelectAutoWidth = (selectId, { minWidth = 185, extraPadding = 80 } = {}) => {
    const sel = typeof selectId === 'string' ? $(selectId) : selectId;
    if (!sel) return () => { };
    sel.classList.add('auto-width-select');
    const sync = () => {
      const opt = sel.options[sel.selectedIndex];
      const text = (opt && opt.textContent) ? opt.textContent : '';
      sel.title = cleanTrim(text);
      const w = measureControlTextWidth(text, sel, { minWidth, extraPadding });
      sel.style.setProperty('--sel-w', `${w}px`);
    };
    sel.addEventListener('change', sync);
    sync();
    return sync;
  };

  const createComboSelect = ({
    inputId, wrapId, menuId, clearBtnId, toggleBtnId,
    getOptions = () => [], beforeOpen = null,
    onSelect = null, onInput = null, onClear = null, onEnter = null,
    emptyText = '無相符資料', filterOptions = null, renderOption = null,
    getOptionValue = (opt) => (typeof opt === 'string' ? opt : opt.value),
    autoWidth = false, minWidth = 185, extraPadding = null
  }) => {
    const input = $(inputId);
    const wrap = $(wrapId);
    const menu = $(menuId);
    const clearBtn = (clearBtnId && $(clearBtnId)) || (wrap ? wrap.querySelector('.combo-clear-btn:not([aria-hidden="true"])') : null);
    const toggleBtn = $(toggleBtnId);
    const isAutoWidth = Boolean(autoWidth || (wrap && wrap.classList.contains('group-select-auto')));
    const hasActiveClearBtn = Boolean(clearBtn && !clearBtn.hasAttribute('aria-hidden'));
    const resolvedExtraPadding = extraPadding != null ? extraPadding : (hasActiveClearBtn ? 76 : 56);
    let highlightedIndex = -1;

    if (isAutoWidth && wrap) {
      wrap.classList.add('group-select-auto');
    }

    const syncWidth = () => {
      if (isAutoWidth) syncComboAutoWidth(wrap, input, { minWidth, extraPadding: resolvedExtraPadding });
    };

    const syncClearBtn = () => {
      if (clearBtn && input) clearBtn.classList.toggle('hidden', input.value.trim().length === 0);
      syncWidth();
    };
    syncClearBtn();

    const close = () => {
      if (!menu || !wrap || !input) return;
      menu.classList.add('hidden');
      wrap.classList.remove('open');
      input.setAttribute('aria-expanded', 'false');
      highlightedIndex = -1;
    };

    const render = (filterText = '') => {
      if (!menu || !input) return;
      const kw = filterText.trim().toLowerCase();
      const currentVal = input.value.trim();
      const allOptions = getOptions() || [];

      if (allOptions.length === 0) {
        menu.innerHTML = `<div class="combo-empty-hint">${escapeAttr(emptyText)}</div>`;
        highlightedIndex = -1;
        return;
      }

      const candidates = typeof filterOptions === 'function'
        ? filterOptions(allOptions, kw)
        : (kw ? allOptions.filter(opt => String(getOptionValue(opt) || '').toLowerCase().includes(kw)) : allOptions);

      if (!candidates || candidates.length === 0) {
        menu.innerHTML = `<div class="combo-empty-hint">${escapeAttr(emptyText)}</div>`;
        highlightedIndex = -1;
        return;
      }

      menu.innerHTML = candidates.map((opt, idx) => {
        const val = String(getOptionValue(opt) || '');
        const isSelected = val === currentVal;
        const isHighlighted = idx === highlightedIndex;
        if (typeof renderOption === 'function') {
          return renderOption(opt, { kw, currentVal, isSelected, isHighlighted, idx, val });
        }
        return `<div class="combo-option-item ${isSelected ? 'selected' : ''} ${isHighlighted ? 'highlighted' : ''}" role="option" data-idx="${idx}" data-val="${escapeAttr(val)}"><span>${escapeAttr(val)}</span></div>`;
      }).join('');

      menu.querySelectorAll('.combo-option-item').forEach(el => {
        el.addEventListener('mousedown', (e) => {
          e.preventDefault();
          input.value = el.dataset.val;
          input.classList.remove('highlight-error');
          syncClearBtn();
          close();
          if (typeof onSelect === 'function') onSelect(input.value);
        });
      });
    };

    const open = async (useFilter = false) => {
      if (typeof beforeOpen === 'function') await beforeOpen();
      highlightedIndex = -1;
      render(useFilter && input ? input.value : '');
      if (menu) menu.classList.remove('hidden');
      if (wrap) wrap.classList.add('open');
      if (input) input.setAttribute('aria-expanded', 'true');
    };

    if (input) {
      input.addEventListener('focus', () => open(false));
      input.addEventListener('click', () => open(false));
      input.addEventListener('input', () => {
        input.classList.remove('highlight-error');
        syncClearBtn();
        if (typeof onInput === 'function') onInput(input.value);
        open(true);
      });
      input.addEventListener('keydown', (e) => {
        const items = menu ? menu.querySelectorAll('.combo-option-item') : [];
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (menu && menu.classList.contains('hidden')) { open(true); return; }
          if (items.length > 0) {
            highlightedIndex = (highlightedIndex + 1) % items.length;
            items.forEach((el, i) => el.classList.toggle('highlighted', i === highlightedIndex));
            items[highlightedIndex].scrollIntoView({ block: 'nearest' });
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (menu && !menu.classList.contains('hidden') && items.length > 0) {
            highlightedIndex = (highlightedIndex - 1 + items.length) % items.length;
            items.forEach((el, i) => el.classList.toggle('highlighted', i === highlightedIndex));
            items[highlightedIndex].scrollIntoView({ block: 'nearest' });
          }
        } else if (e.key === 'Enter') {
          if (menu && !menu.classList.contains('hidden') && highlightedIndex >= 0 && items[highlightedIndex]) {
            e.preventDefault();
            input.value = items[highlightedIndex].dataset.val;
            input.classList.remove('highlight-error');
            syncClearBtn();
            close();
            if (typeof onSelect === 'function') onSelect(input.value);
          } else {
            e.preventDefault();
            close();
            if (typeof onEnter === 'function') onEnter();
          }
        } else if (e.key === 'Escape' && menu && !menu.classList.contains('hidden')) {
          e.stopPropagation();
          close();
        }
      });
    }

    if (toggleBtn) {
      toggleBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (menu && menu.classList.contains('hidden')) { if (input) input.focus(); open(false); }
        else close();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (input) input.value = '';
        syncClearBtn();
        if (typeof onClear === 'function') onClear();
        if (input) input.focus();
        open(false);
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest(`#${wrapId}`)) close();
    });

    return {
      open,
      close,
      syncClearBtn,
      setValue: (val) => { if (input) input.value = val || ''; syncClearBtn(); },
      getValue: () => (input ? input.value : '')
    };
  };

  // ==================== 六、表單未儲存離開／重整防護 ====================
  const bindFormLeaveGuard = ({ isActive, message = '你的資料尚未儲存，確定要離開嗎？', onClearState = null }) => {
    let isBypassingUnload = false;
    const active = () => (typeof isActive === 'function' ? Boolean(isActive()) : false);

    // 攔截上方導覽列跳頁連結（若頁面有確認彈窗則顯示站內彈窗，否則交由瀏覽器原生離開警示）
    document.addEventListener('click', (e) => {
      if (!active() || isBypassingUnload) return;
      const link = e.target.closest('a[href]');
      if (!link) return;
      const href = (link.getAttribute('href') || '').trim();
      if (!href || href === '#' || href.startsWith('javascript:')) return;
      const cm = $('confirm-modal');
      if (cm) {
        e.preventDefault();
        e.stopPropagation();
        confirmModal(message, '確定', () => {
          if (typeof onClearState === 'function') onClearState();
          isBypassingUnload = true;
          window.location.href = href;
        });
      } else if (typeof onClearState === 'function') {
        onClearState();
      }
    }, true);

    // 網頁重整（按瀏覽器重新載入鈕 ↻、F5、Ctrl+R / Cmd+R）或關閉分頁時，統一觸發瀏覽器原生重新載入警示
    window.addEventListener('beforeunload', (e) => {
      if (isBypassingUnload || !active()) return;
      e.preventDefault();
      e.returnValue = message;
      return message;
    });
  };

  // ==================== 七、委員編號查詢與「請選擇人員」彈窗 ====================
  const openPersonSelectModal = (candidates, searchedVal = '', onPick = null) => {
    ensureDialogBindings();
    const tbody = $('person-select-tbody');
    const modal = $('person-select-modal');
    if (!tbody || !modal) return;

    tbody.innerHTML = candidates.map((p, idx) => {
      const displayCharity = p.charity || '—';
      return `
        <tr>
          <td>${escapeAttr(p.name || '—')}</td>
          <td>${escapeAttr(p.dharmaName || '—')}</td>
          <td>${escapeAttr(p.member || '—')}</td>
          <td>${escapeAttr(displayCharity)}</td>
          <td>${escapeAttr(p.teamName || '—')}</td>
          <td class="center"><button type="button" class="btn primary small btn-pick-person" data-idx="${idx}">選用</button></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.btn-pick-person').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.currentTarget.dataset.idx);
        const picked = candidates[idx];
        closePersonSelectModal();
        if (picked && typeof onPick === 'function') onPick(picked, searchedVal);
      });
    });

    modal.classList.remove('hidden');
    const firstPick = tbody.querySelector('.btn-pick-person');
    if (firstPick) setTimeout(() => firstPick.focus(), 0);
  };


  const lookupMemberByCode = ({ inputEl, directory = [], filterHeqi = '', onMatched, onClear, allowDeceased = false, allowInactive = false }) => {
    const isMemberChangesPage = typeof window !== 'undefined' && window.location && /memberchanges/i.test(window.location.pathname || '');
    const effectiveAllowDeceased = Boolean(allowDeceased || isMemberChangesPage);
    const effectiveAllowInactive = Boolean(allowInactive || isMemberChangesPage);
    if (!inputEl) return;
    const rawKw = cleanTrim(inputEl.value);
    const digitsOnly = rawKw.replace(/\D/g, '');
    const kw = (digitsOnly && digitsOnly.length < 5) ? digitsOnly.padStart(5, '0') : rawKw;
    inputEl.value = kw;
    inputEl.classList.remove('highlight-error');

    if (!kw) {
      inputEl.classList.add('highlight-error');
      inputEl.focus();
      alertModal('請輸入「委員號」或「慈誠號」再按查詢！');
      return;
    }

    const allMatches = directory.filter(d => {
      const m = String(d.member || '').trim();
      const c = String(d.charity || '').trim();
      const mPad = (m && /^\d+$/.test(m) && m.length < 5) ? m.padStart(5, '0') : m;
      const cPad = (c && /^\d+$/.test(c) && c.length < 5) ? c.padStart(5, '0') : c;
      return m === kw || c === kw || mPad === kw || cPad === kw;
    });
    if (allMatches.length === 0) {
      if (typeof onClear === 'function') onClear();
      inputEl.classList.add('highlight-error');
      alertModal('查無此委員號 / 慈誠號資料，請確認編號是否正確！');
      return;
    }

    const expectedHeqi = cleanTrim(filterHeqi);
    const matches = expectedHeqi
      ? allMatches.filter(d => cleanTrim(d.heqi) === expectedHeqi)
      : allMatches;

    if (matches.length === 0) {
      if (typeof onClear === 'function') onClear();
      inputEl.classList.add('highlight-error');
      const aliveOther = allMatches.filter(d => cleanTrim(d.alive) !== '歿');
      if (aliveOther.length === 0) {
        alertModal('該委員已往生，無法進行任何作業！', () => inputEl.focus());
        return;
      }
      const activeOther = aliveOther.filter(d => !isMemberInactive(d));
      if (activeOther.length === 0) {
        const targetNames = Array.from(new Set(aliveOther.map(d => d.name).filter(Boolean))).join('、');
        alertModal(`「${targetNames || kw}」目前已停用，無法進行任何作業！`, () => inputEl.focus());
        return;
      }
      const otherHeqiPerson = activeOther.find(d => cleanTrim(d.heqi) && cleanTrim(d.heqi) !== expectedHeqi);
      if (expectedHeqi && otherHeqiPerson) {
        const targetUnit = [cleanTrim(otherHeqiPerson.heqi), cleanTrim(otherHeqiPerson.teamName)].filter(Boolean).join(' - ');
        alertModal(`「${otherHeqiPerson.name || kw}」屬「${targetUnit}」，不可於本和氣申請。`, () => inputEl.focus());
      } else {
        alertModal('查無此委員號 / 慈誠號資料，請確認編號是否正確！', () => inputEl.focus());
      }
      return;
    }

    const aliveMatches = effectiveAllowDeceased ? matches : matches.filter(d => cleanTrim(d.alive) !== '歿');
    if (aliveMatches.length === 0) {
      if (typeof onClear === 'function') onClear();
      inputEl.classList.add('highlight-error');
      alertModal('該委員已往生，無法進行任何作業！', () => inputEl.focus());
      return;
    }

    const activeMatches = effectiveAllowInactive ? aliveMatches : aliveMatches.filter(d => !isMemberInactive(d));
    if (activeMatches.length === 0) {
      if (typeof onClear === 'function') onClear();
      inputEl.classList.add('highlight-error');
      const targetNames = Array.from(new Set(aliveMatches.map(d => d.name).filter(Boolean))).join('、');
      alertModal(`「${targetNames || kw}」目前已停用，無法進行任何作業！`, () => inputEl.focus());
      return;
    }

    if (activeMatches.length > 1) {
      const sorted = [...activeMatches].sort((a, b) => (a.unitType === '組' ? 0 : 1) - (b.unitType === '組' ? 0 : 1));
      openPersonSelectModal(sorted, kw, onMatched);
      return;
    }

    if (typeof onMatched === 'function') onMatched(activeMatches[0], kw);
  };

  // ==================== 八、依作業日與毫秒時間戳排序（最新在最上方） ====================
  const sortByProcessDateDesc = (list) => {
    if (!Array.isArray(list)) return [];
    return [...list].sort((a, b) => {
      const pa = String((a && a.processDate) || '').trim().replace(/-/g, '/');
      const pb = String((b && b.processDate) || '').trim().replace(/-/g, '/');
      if (pa !== pb) {
        if (!pa) return 1;
        if (!pb) return -1;
        return pb.localeCompare(pa);
      }
      const ta = getRecordTimeMs(a);
      const tb = getRecordTimeMs(b);
      if (ta !== tb) {
        return tb - ta;
      }
      const da = String((a && a.applyDate) || '').trim().replace(/-/g, '/');
      const db = String((b && b.applyDate) || '').trim().replace(/-/g, '/');
      if (da !== db) {
        if (!da) return 1;
        if (!db) return -1;
        return db.localeCompare(da);
      }
      return Number((b && b.id) || 0) - Number((a && a.id) || 0);
    });
  };
  const sortByApplyDateDesc = sortByProcessDateDesc;

  // 自動同步所有帶有 .group-select-auto 的下拉欄位寬度與清除鈕狀態（涵蓋 setupwork.js / goodsmanage.js 等獨立實作選單邏輯的頁面）
  const initAllGroupSelectAutoWidth = () => {
    document.querySelectorAll('.combo-select-wrap.group-select-auto').forEach(wrap => {
      const input = wrap.querySelector('input.filter-input, input[type="text"]');
      if (!input || wrap.dataset.ctaAutoWidthHooked === '1') return;
      wrap.dataset.ctaAutoWidthHooked = '1';
      const clearBtn = wrap.querySelector('.combo-clear-btn');
      const hasActiveClear = Boolean(clearBtn && !clearBtn.hasAttribute('aria-hidden'));
      const extraPad = hasActiveClear ? 76 : 56;
      const sync = () => {
        if (hasActiveClear && clearBtn) {
          clearBtn.classList.toggle('hidden', cleanTrim(input.value).length === 0);
        }
        syncComboAutoWidth(wrap, input, { minWidth: 185, extraPadding: extraPad });
      };
      if (hasActiveClear && clearBtn && clearBtn.dataset.ctaBound_click !== '1') {
        clearBtn.dataset.ctaBound_click = '1';
        clearBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          input.value = '';
          input.classList.remove('highlight-error');
          sync();
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.focus();
        });
      }
      input.addEventListener('input', sync);
      input.addEventListener('change', sync);
      wrap.addEventListener('click', () => setTimeout(sync, 0));
      wrap.addEventListener('mousedown', () => setTimeout(sync, 0));
      // 攔截外部 JS 直接賦值 input.value = '...'（例如點選下拉選項或按清除鈕時）
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      if (desc && desc.set && desc.get) {
        Object.defineProperty(input, 'value', {
          configurable: true,
          get() { return desc.get.call(this); },
          set(v) { desc.set.call(this, v); sync(); }
        });
      }
      sync();
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAllGroupSelectAutoWidth);
  } else {
    initAllGroupSelectAutoWidth();
  }

  // ==================== 九、共用委員編號排序與雙向穿梭框元件 ====================
  const compareIdAsc = (aVal, bVal) => {
    const sa = String(aVal || '').trim();
    const sb = String(bVal || '').trim();
    if (!sa && !sb) return 0;
    if (!sa) return 1;
    if (!sb) return -1;
    return sa.localeCompare(sb, 'en', { numeric: true });
  };

  const sortMembersByUnit = (members, unitType) => {
    const field = unitType === '隊' ? 'charity' : 'member';
    return [...(Array.isArray(members) ? members : [])].sort((a, b) => compareIdAsc(a[field], b[field]));
  };

  const bindShuttleDropZone = (boxEl, targetSide, getDragState, onDropCodes) => {
    if (!boxEl) return;
    boxEl.addEventListener('dragover', (e) => {
      const { sourceSide } = getDragState();
      if (!sourceSide || sourceSide === targetSide) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      boxEl.classList.add('drag-over');
    });
    boxEl.addEventListener('dragleave', (e) => {
      if (!boxEl.contains(e.relatedTarget)) {
        boxEl.classList.remove('drag-over');
      }
    });
    boxEl.addEventListener('drop', (e) => {
      e.preventDefault();
      boxEl.classList.remove('drag-over');
      const { sourceSide, codes } = getDragState();
      if (!sourceSide || sourceSide === targetSide || !codes || codes.length === 0) return;
      onDropCodes(codes);
    });
  };

  const createShuttleBox = ({
    getAllItems,
    getAssignedCodes,
    setAssignedCodes,
    getExtraExcludedCodes = null,
    onAfterChange = null,
    dirtyUi = null
  }) => {
    let leftCheckedCodes = new Set();
    let rightCheckedCodes = new Set();
    let dragSourceSide = null;
    let draggedCodes = [];

    const getLeftFilteredItems = () => {
      const assignedSet = new Set(getAssignedCodes());
      const extraExcluded = typeof getExtraExcludedCodes === 'function' ? getExtraExcludedCodes() : null;
      const kw = cleanTrim($('left-filter-input').value).toLowerCase();
      return getAllItems().filter(item => {
        if (assignedSet.has(item.code)) return false;
        if (extraExcluded && extraExcluded.has(item.code)) return false;
        if (!kw) return true;
        return item.code.toLowerCase().includes(kw) || item.name.toLowerCase().includes(kw);
      });
    };

    const getRightFilteredItems = () => {
      const itemMap = new Map(getAllItems().map(t => [t.code, t]));
      const kw = cleanTrim($('right-filter-input').value).toLowerCase();
      return getAssignedCodes()
        .map(code => itemMap.get(code) || { code, name: code })
        .filter(item => {
          if (!kw) return true;
          return item.code.toLowerCase().includes(kw) || item.name.toLowerCase().includes(kw);
        });
    };

    const renderSide = ({
      side, list, tbodyEl, checkedSet, checkAllEl, countPillEl, selectedHintEl, moveBtnEl
    }) => {
      countPillEl.textContent = `${list.length} 筆`;
      const visibleCodes = new Set(list.map(t => t.code));
      Array.from(checkedSet).forEach(code => {
        if (!visibleCodes.has(code)) checkedSet.delete(code);
      });
      selectedHintEl.textContent = `已勾選 ${checkedSet.size} 筆`;
      moveBtnEl.disabled = checkedSet.size === 0;

      if (list.length === 0) {
        checkAllEl.checked = false;
        checkAllEl.indeterminate = false;
        checkAllEl.disabled = true;
        const colSpan = side === 'right' ? 6 : 5;
        const emptyMsg = side === 'left' ? '無可選取的未分配組隊' : '尚未設定所屬組隊（可由左側移轉或拖曳加入）';
        tbodyEl.innerHTML = `<tr><td colspan="${colSpan}" class="empty u-s-d63fa3d3">${emptyMsg}</td></tr>`;
        return;
      }

      checkAllEl.disabled = false;
      checkAllEl.checked = checkedSet.size === list.length;
      checkAllEl.indeterminate = checkedSet.size > 0 && checkedSet.size < list.length;

      tbodyEl.innerHTML = list.map((team, idx) => {
        const isChecked = checkedSet.has(team.code);
        const delCellHtml = side === 'right'
          ? `<td class="center"><button type="button" class="btn btn-danger-solid small btn-del-right-row" data-code="${escapeAttr(team.code)}">刪除</button></td>`
          : '';
        return `
          <tr class="${isChecked ? 'is-checked' : ''}" draggable="true" data-side="${side}" data-code="${escapeAttr(team.code)}">
            <td class="center"><input type="checkbox" class="submit-row-checkbox row-chk" data-code="${escapeAttr(team.code)}" ${isChecked ? 'checked' : ''} aria-label="選取 ${escapeAttr(team.code)} ${escapeAttr(team.name)}"></td>
            <td class="center"><span class="shuttle-drag-handle" title="拖曳移動">⋮⋮</span></td>
            <td class="center">${idx + 1}</td>
            <td class="u-s-9d74ecf8">${escapeAttr(team.code)}</td>
            <td>${escapeAttr(team.name)}</td>
            ${delCellHtml}
          </tr>
        `;
      }).join('');

      tbodyEl.querySelectorAll('tr[data-code]').forEach(tr => {
        const code = tr.dataset.code;
        const chk = tr.querySelector('.row-chk');
        chk.addEventListener('click', (e) => {
          e.stopPropagation();
          if (chk.checked) checkedSet.add(code);
          else checkedSet.delete(code);
          render();
        });
        const delBtn = tr.querySelector('.btn-del-right-row');
        if (delBtn) {
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            moveToLeft([code]);
          });
        }
        tr.addEventListener('click', () => {
          if (checkedSet.has(code)) checkedSet.delete(code);
          else checkedSet.add(code);
          render();
        });
        tr.addEventListener('dblclick', () => {
          if (side === 'left') moveToRight([code]);
          else moveToLeft([code]);
        });
        tr.addEventListener('dragstart', (e) => {
          dragSourceSide = side;
          draggedCodes = checkedSet.has(code) ? Array.from(checkedSet) : [code];
          tr.classList.add('is-dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', draggedCodes.join(','));
          }
        });
        tr.addEventListener('dragend', () => {
          tr.classList.remove('is-dragging');
          $('left-shuttle-box').classList.remove('drag-over');
          $('right-shuttle-box').classList.remove('drag-over');
          dragSourceSide = null;
          draggedCodes = [];
        });
      });
    };

    const render = () => {
      renderSide({
        side: 'left',
        list: getLeftFilteredItems(),
        tbodyEl: $('left-team-tbody'),
        checkedSet: leftCheckedCodes,
        checkAllEl: $('check-all-left'),
        countPillEl: $('left-count-pill'),
        selectedHintEl: $('left-selected-hint'),
        moveBtnEl: $('btn-move-right')
      });
      renderSide({
        side: 'right',
        list: getRightFilteredItems(),
        tbodyEl: $('right-team-tbody'),
        checkedSet: rightCheckedCodes,
        checkAllEl: $('check-all-right'),
        countPillEl: $('right-count-pill'),
        selectedHintEl: $('right-selected-hint'),
        moveBtnEl: $('btn-move-left')
      });
      if (dirtyUi && typeof dirtyUi.isDirty === 'function') {
        const dirty = Boolean(dirtyUi.isDirty());
        const hintEl = dirtyUi.hintId ? $(dirtyUi.hintId) : null;
        const resetBtn = dirtyUi.resetBtnId ? $(dirtyUi.resetBtnId) : null;
        if (hintEl) {
          hintEl.textContent = dirty
            ? (dirtyUi.dirtyText || '您已調整組隊配置，請點擊「儲存」生效。')
            : (dirtyUi.cleanText || '目前尚未有未儲存的變更');
          hintEl.classList.toggle('is-dirty-primary', Boolean(dirty));
        }
        if (resetBtn) resetBtn.disabled = !dirty;
      }
      if (typeof onAfterChange === 'function') onAfterChange();
    };

    const moveToRight = (codes) => {
      if (!Array.isArray(codes) || codes.length === 0) return;
      const next = [...getAssignedCodes()];
      const existingSet = new Set(next);
      codes.forEach(code => {
        if (!existingSet.has(code)) {
          next.unshift(code);
          existingSet.add(code);
        }
        leftCheckedCodes.delete(code);
      });
      setAssignedCodes(next);
      render();
    };

    const moveToLeft = (codes) => {
      if (!Array.isArray(codes) || codes.length === 0) return;
      const removeSet = new Set(codes);
      const next = getAssignedCodes().filter(c => !removeSet.has(c));
      codes.forEach(code => rightCheckedCodes.delete(code));
      setAssignedCodes(next);
      render();
    };

    $('check-all-left').addEventListener('change', (e) => {
      const leftList = getLeftFilteredItems();
      if (e.target.checked) leftList.forEach(t => leftCheckedCodes.add(t.code));
      else leftCheckedCodes.clear();
      render();
    });

    $('check-all-right').addEventListener('change', (e) => {
      const rightList = getRightFilteredItems();
      if (e.target.checked) rightList.forEach(t => rightCheckedCodes.add(t.code));
      else rightCheckedCodes.clear();
      render();
    });

    $('btn-move-right').addEventListener('click', () => moveToRight(Array.from(leftCheckedCodes)));
    $('btn-move-left').addEventListener('click', () => moveToLeft(Array.from(rightCheckedCodes)));

    const getDragState = () => ({ sourceSide: dragSourceSide, codes: draggedCodes });
    bindShuttleDropZone($('right-shuttle-box'), 'right', getDragState, moveToRight);
    bindShuttleDropZone($('left-shuttle-box'), 'left', getDragState, moveToLeft);

    $('left-filter-input').addEventListener('input', (e) => {
      const upper = e.target.value.toUpperCase();
      if (e.target.value !== upper) e.target.value = upper;
      $('btn-clear-left-filter').classList.toggle('hidden', !upper);
      render();
    });

    $('btn-clear-left-filter').addEventListener('click', () => {
      $('left-filter-input').value = '';
      $('btn-clear-left-filter').classList.add('hidden');
      render();
      $('left-filter-input').focus();
    });

    $('right-filter-input').addEventListener('input', (e) => {
      const val = e.target.value;
      $('btn-clear-right-filter').classList.toggle('hidden', !val);
      render();
    });

    $('btn-clear-right-filter').addEventListener('click', () => {
      $('right-filter-input').value = '';
      $('btn-clear-right-filter').classList.add('hidden');
      render();
      $('right-filter-input').focus();
    });

    const clearSelectionAndFilters = () => {
      leftCheckedCodes.clear();
      rightCheckedCodes.clear();
      if ($('left-filter-input')) $('left-filter-input').value = '';
      if ($('right-filter-input')) $('right-filter-input').value = '';
      if ($('btn-clear-left-filter')) $('btn-clear-left-filter').classList.add('hidden');
      if ($('btn-clear-right-filter')) $('btn-clear-right-filter').classList.add('hidden');
    };

    return { render, moveToRight, moveToLeft, clearSelectionAndFilters };
  };

  // ==================== 十、無障礙彈窗焦點限制 (Focus Trap) 與表格橫向捲動提示 ====================
  let lastFocusedBeforeModal = null;
  const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const getTopVisibleModal = () => {
    const overlays = Array.from(document.querySelectorAll('.overlay:not(.hidden)'));
    return overlays.length ? overlays[overlays.length - 1] : null;
  };

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const activeModal = getTopVisibleModal();
    if (!activeModal) return;
    const focusables = Array.from(activeModal.querySelectorAll(FOCUSABLE_SELECTOR))
      .filter(el => el.offsetParent !== null);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !activeModal.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last || !activeModal.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  }, true);

  const initAccessibilityAndScrollHints = () => {
    const enhanceOverlay = (ov) => {
      if (!ov || ov.dataset.ctaA11yBound === '1') return;
      ov.dataset.ctaA11yBound = '1';
      if (!ov.hasAttribute('role')) ov.setAttribute('role', 'dialog');
      if (!ov.hasAttribute('aria-modal')) ov.setAttribute('aria-modal', 'true');
      const heading = ov.querySelector('.modal-head h2');
      if (heading) {
        if (!heading.id) heading.id = `${ov.id || 'modal'}-heading-${Math.random().toString(36).slice(2, 6)}`;
        if (!ov.hasAttribute('aria-labelledby')) ov.setAttribute('aria-labelledby', heading.id);
      }
      const obs = new MutationObserver(() => {
        const isHidden = ov.classList.contains('hidden');
        if (!isHidden) {
          if (document.activeElement && !ov.contains(document.activeElement)) {
            lastFocusedBeforeModal = document.activeElement;
          }
          const firstFocus = ov.querySelector(FOCUSABLE_SELECTOR);
          if (firstFocus && !ov.contains(document.activeElement)) {
            setTimeout(() => firstFocus.focus(), 0);
          }
        } else if (!getTopVisibleModal() && lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
          const toRestore = lastFocusedBeforeModal;
          lastFocusedBeforeModal = null;
          setTimeout(() => toRestore.focus(), 0);
        }
      });
      obs.observe(ov, { attributes: true, attributeFilter: ['class'] });
    };

    const bindTableScrollHint = (el) => {
      if (!el || el.dataset.ctaScrollBound === '1') return;
      el.dataset.ctaScrollBound = '1';
      const update = () => {
        const canLeft = el.scrollLeft > 2;
        const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
        el.classList.toggle('can-scroll-left', canLeft);
        el.classList.toggle('can-scroll-right', canRight);
      };
      el.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update, { passive: true });
      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(update);
        ro.observe(el);
        const tbl = el.querySelector('table');
        if (tbl) ro.observe(tbl);
      }
      setTimeout(update, 50);
    };

    document.querySelectorAll('.overlay').forEach(enhanceOverlay);
    document.querySelectorAll('.table-scroll').forEach(bindTableScrollHint);

    const bodyObs = new MutationObserver((mutations) => {
      mutations.forEach(m => {
        m.addedNodes.forEach(node => {
          if (node.nodeType === 1) {
            if (node.classList.contains('overlay')) enhanceOverlay(node);
            node.querySelectorAll && node.querySelectorAll('.overlay').forEach(enhanceOverlay);
            if (node.classList.contains('table-scroll')) bindTableScrollHint(node);
            node.querySelectorAll && node.querySelectorAll('.table-scroll').forEach(bindTableScrollHint);
          }
        });
      });
    });
    bodyObs.observe(document.body, { childList: true, subtree: true });
  };

  // ==================== 十一、正式環境與展示模式控制 (?demo=1) ====================
  const isDemoMode = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('demo') === '0') return false;
      return true;
    } catch (_) {
      return true;
    }
  };

  const applyProductionDemoControls = () => {
    const demo = isDemoMode();

    const navRight = document.querySelector('.top-navbar .nav-right');
    if (navRight) {
      let resetAllBtn = $('btn-global-demo-reset');
      if (demo) {
        if (!resetAllBtn) {
          resetAllBtn = document.createElement('button');
          resetAllBtn.type = 'button';
          resetAllBtn.id = 'btn-global-demo-reset';
          resetAllBtn.className = 'btn danger small';
          resetAllBtn.classList.add('demo-reset-btn');
          resetAllBtn.textContent = '重置設定';
          resetAllBtn.title = '清空全站快取並自動重新套用所有模組的預設範例資料';
          resetAllBtn.addEventListener('click', () => {
            confirmModal(
              '確定清空快取並重置為預設範例資料嗎？',
              { title: '重置設定確認', okClass: 'btn btn-danger-solid', okText: '確定重置' },
              async () => {
                resetAllBtn.disabled = true;
                resetAllBtn.textContent = '重置套用中...';
                try {
                  await resetAndApplyAllSiteDefaults();
                  toast('已重置為預設範例資料，即將重新載入...');
                  setTimeout(() => window.location.reload(), 350);
                } catch (err) {
                  console.error('重置設定失敗：', err);
                  resetAllBtn.disabled = false;
                  resetAllBtn.textContent = '重置設定';
                  toast('重置設定時發生錯誤，請稍後再試。');
                }
              }
            );
          });
          navRight.insertBefore(resetAllBtn, navRight.firstChild);
        }
        resetAllBtn.classList.remove('hidden');
      } else if (resetAllBtn) {
        resetAllBtn.classList.add('hidden');
      }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initAccessibilityAndScrollHints();
      applyProductionDemoControls();
    });
  } else {
    initAccessibilityAndScrollHints();
    applyProductionDemoControls();
  }

  // ==================== 十二、全站統一設定、登入者資訊與安全快取寫入 ====================
  const getStatusBadgeClass = (status) => {
    const s = cleanTrim(status);
    if (s === '新申請') return 'new-apply';
    if (s === '待審核') return 'pending';
    if (s === '待修正' || s === '退回' || s === '退回修正') return 'revise';
    if (s === '待匯款' || s === '待列帳' || s === '待領取' || s === '待簽收' || s === '編輯中' || s === '草稿中') return 'remit-wait';
    if (s === '已列帳' || s === '已領取' || s === '已簽收') return 'approved';
    return 'approved';
  };

  const escapeHtml = escapeAttr;
  const ASSET_VERSION = '2012';
  try {
    document.querySelectorAll('link[rel="stylesheet"][href*="css/main.css"]').forEach(lnk => {
      const targetHref = `css/main.css?v=${ASSET_VERSION}`;
      if (lnk.getAttribute('href') !== targetHref) lnk.setAttribute('href', targetHref);
    });
  } catch (_) { }

  const CONFIG = Object.assign({
    assetVersion: ASSET_VERSION,
    enableApi: false,
    apiBaseUrl: '/api',
    defaultUser: { ldap: 'chang01', name: '張1' }
  }, window.CTA_CONFIG || {});

  const jsonUrl = (relPath) => {
    const cleanPath = String(relPath || '').split('?')[0];
    return `${cleanPath}?v=${CONFIG.assetVersion}`;
  };

  const rawFetchJson = (relPath) =>
    fetch(jsonUrl(relPath), { cache: 'no-store' })
      .then(res => (res && res.ok ? res.json() : null))
      .catch(() => null);

  let _masterIndexPromise = null;
  let _masterLookupCache = null;
  const getMasterLookupContext = () => {
    if (!_masterIndexPromise) {
      _masterIndexPromise = Promise.all([
        rawFetchJson('json/member_master.json'),
        rawFetchJson('json/shared_master.json'),
        rawFetchJson('json/couple_master.json').catch(() => ({ couples: [] }))
      ]).then(([mmJson, smJson, cmJson]) => {
        try {
          if (!localStorage.getItem('cta_couple_bindings_v1')) {
            const seedCouples = (cmJson && Array.isArray(cmJson.couples)) ? cmJson.couples : [];
            localStorage.setItem('cta_couple_bindings_v1', JSON.stringify({ couples: seedCouples }));
          }
        } catch (_) { }
        const members = (mmJson && Array.isArray(mmJson.members)) ? mmJson.members : [];
        const byId = new Map();
        const byName = new Map();
        const byCodeName = new Map();
        members.forEach(m => {
          if (!m || !m.memberId) return;
          byId.set(m.memberId, m);
          const nm = String(m.name || '').trim();
          const mem = String(m.member || '').trim();
          const cha = String(m.charity || '').trim();
          const ut = String(m.unitType || '').trim();
          if (nm) {
            if (!byName.has(nm)) byName.set(nm, []);
            byName.get(nm).push(m);
          }
          if (mem) byCodeName.set(`${mem}|${nm}|${ut}`, m);
          if (cha) byCodeName.set(`${cha}|${nm}|${ut}`, m);
          if (mem) byCodeName.set(`${mem}|${nm}|`, m);
          if (cha) byCodeName.set(`${cha}|${nm}|`, m);
        });
        const ldapDir = Object.assign(
          {},
          DEFAULT_LDAP_DIRECTORY,
          (smJson && typeof smJson.ldapDirectory === 'object') ? smJson.ldapDirectory : {}
        );
        _masterLookupCache = { members, byId, byName, byCodeName, ldapDir };
        return _masterLookupCache;
      });
    }
    return _masterIndexPromise;
  };

  const resolveMemberFromCtx = (ctx, obj, unitHint = '') => {
    if (!ctx || !obj || typeof obj !== 'object') return null;
    if (obj.memberId && ctx.byId.has(obj.memberId)) {
      return ctx.byId.get(obj.memberId);
    }
    const nm = String(obj.personName || obj.name || '').split('/')[0].trim();
    const mem = String(obj.member || '').trim();
    const cha = String(obj.charity || '').trim();
    const ut = String(unitHint || obj.unitType || '').trim();
    if (mem && ctx.byCodeName.has(`${mem}|${nm}|${ut}`)) return ctx.byCodeName.get(`${mem}|${nm}|${ut}`);
    if (cha && ctx.byCodeName.has(`${cha}|${nm}|${ut}`)) return ctx.byCodeName.get(`${cha}|${nm}|${ut}`);
    if (mem && ctx.byCodeName.has(`${mem}|${nm}|`)) return ctx.byCodeName.get(`${mem}|${nm}|`);
    if (cha && ctx.byCodeName.has(`${cha}|${nm}|`)) return ctx.byCodeName.get(`${cha}|${nm}|`);
    if (nm && ctx.byName.has(nm)) {
      const list = ctx.byName.get(nm);
      return list.find(m => !ut || m.unitType === ut) || list[0];
    }
    return null;
  };

  // 讀取手動雙委員號綁定的同修清單 (localStorage cta_couple_bindings_v1)
  const getManualCoupleBindingsCache = () => {
    try {
      const raw = localStorage.getItem('cta_couple_bindings_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.couples)) return parsed.couples;
      }
    } catch (_) { }
    return [];
  };

  // 依 memberId 查詢手動綁定之配偶 memberId
  const findManualSpouseId = (memberId) => {
    const myId = cleanTrim(memberId);
    if (!myId) return '';
    const list = getManualCoupleBindingsCache();
    for (const b of list) {
      if (!b || (b.status && b.status !== '啟用')) continue;
      const aId = cleanTrim(b.memberAId);
      const bId = cleanTrim(b.memberBId);
      if (aId === myId && bId) return bId;
      if (bId === myId && aId) return aId;
    }
    return '';
  };

  // 檢查共用委員號之系統配對是否已被手動解除
  const isSysCoupleDisabled = (memberNo) => {
    const c = cleanTrim(memberNo);
    if (!c || c === '—') return false;
    try {
      const raw = localStorage.getItem('cta_couple_disabled_sys_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.disabledIds)) {
          return parsed.disabledIds.includes(`SYS-${c}`);
        }
      }
    } catch (_) { }
    return false;
  };

  // 依「手動雙委員號綁定表」優先、再依「相同委員號 (member)」自動關聯配偶
  const findSpouseFromList = (membersList, m) => {
    if (!Array.isArray(membersList) || !m) return null;
    const myId = String(m.memberId || '').trim();
    if (myId) {
      const manualSpId = findManualSpouseId(myId);
      if (manualSpId) {
        const exact = membersList.find(x => x && String(x.memberId || '').trim() === manualSpId);
        if (exact) return exact;
      }
    }
    const memNo = String(m.member || '').trim();
    const myName = String(m.name || '').trim();
    const spName = String(m.spouseName || '').trim();
    if (memNo && !isSysCoupleDisabled(memNo)) {
      const sameComm = membersList.filter(x =>
        x && String(x.member || '').trim() === memNo &&
        (myId ? String(x.memberId || '').trim() !== myId : String(x.name || '').trim() !== myName)
      );
      if (sameComm.length > 0) {
        if (spName && spName !== '—') {
          const exactName = sameComm.find(x => String(x.name || '').trim() === spName);
          if (exactName) return exactName;
        }
        const oppositeUnit = sameComm.find(x => x.unitType && m.unitType && x.unitType !== m.unitType);
        return oppositeUnit || sameComm[0];
      }
    }
    return null;
  };

  const INACTIVE_PAYMENT_SETTINGS_KEY = 'cta_inactive_payment_settings_v1';
  const getInactivePaymentKey = (m) => {
    if (!m || typeof m !== 'object') return '';
    const mid = cleanTrim(m.memberId);
    if (mid) return mid;
    const name = cleanTrim(m.name);
    const code = cleanTrim(m.member || m.charity);
    return `${name}|${code}`;
  };
  const getInactivePaymentSettingsMap = () => {
    try {
      const raw = localStorage.getItem(INACTIVE_PAYMENT_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) { }
    return {};
  };
  const isInactiveMemberPaymentAllowed = (m) => {
    const key = getInactivePaymentKey(m);
    if (!key) return false;
    const map = getInactivePaymentSettingsMap();
    return map[key] === true;
  };
  const setInactiveMemberPaymentAllowed = (keyOrMember, allowed) => {
    const key = typeof keyOrMember === 'string' ? cleanTrim(keyOrMember) : getInactivePaymentKey(keyOrMember);
    if (!key) return false;
    const map = getInactivePaymentSettingsMap();
    if (allowed) map[key] = true;
    else delete map[key];
    return safeSetStorage(INACTIVE_PAYMENT_SETTINGS_KEY, map);
  };

  const isMemberInactive = (m) => {
    if (!m || typeof m !== 'object') return false;
    if (m.inactive === true) return true;
    const st = cleanTrim(m.memberStatus || m.status);
    if (st === '停用') return true;
    return false;
  };


  const hasSharedCommitteeSpouse = (m) => {
    if (!m || typeof m !== 'object') return false;
    const myId = cleanTrim(m.memberId);
    const comm = cleanTrim(m.member);
    // 1. 直接 JOIN 人工配對同修表 (cta_couple_bindings_v1)
    if (myId && findManualSpouseId(myId)) {
      return true;
    }
    // 2. 直接 JOIN 系統配對已解除表 (cta_couple_disabled_sys_v1)
    if (comm && comm !== '—' && isSysCoupleDisabled(comm)) {
      return false;
    }
    // 3. 依主檔共用委員號配對
    if (comm && comm !== '—' && _masterLookupCache && Array.isArray(_masterLookupCache.members)) {
      const sameComm = _masterLookupCache.members.filter(x => x && cleanTrim(x.member) === comm);
      if (sameComm.length >= 2) {
        return true;
      }
    }
    return false;
  };

  // 從 applications[] 建立年度轉出／轉入狀態索引（Single Source of Truth，純記憶體 O(1) 查詢）
  const extractYear4 = (val) => {
    const s = cleanTrim(val);
    const m = s.match(/^(\d{4})/);
    return m ? m[1] : '';
  };

  const getMemberTransferStatusForYear = (m, viewYear = '', ctx = null) => {
    if (!m || typeof m !== 'object') return { isOut: false, isIn: false };
    const yStr = extractYear4(viewYear || m.year || '');
    const wf = (window.CTA && typeof window.CTA.getMemberChangesWorkflowCache === 'function')
      ? window.CTA.getMemberChangesWorkflowCache()
      : null;
    const apps = (wf && Array.isArray(wf.applications)) ? wf.applications : [];

    const mName = cleanTrim(m.name);
    const mMem = cleanTrim(m.member);
    const mCha = cleanTrim(m.charity);
    const cHeqi = cleanTrim(ctx && ctx.heqi);
    const cXieli = cleanTrim(ctx && ctx.xieli).replace(/\s*\((?:隊|組)\)\s*$/, '');
    const cUnit = cleanTrim(ctx && ctx.unit);

    let isOut = false;
    let isIn = false;
    let outToUnit = '';
    let inFromUnit = '';

    if (yStr && apps.length > 0) {
      for (let i = 0; i < apps.length; i++) {
        const app = apps[i];
        if (!app || app.status !== '已核可' || app.autoGenerated) continue;
        const appYear = extractYear4(app.reviewDate || app.effectiveDate || app.year || app.requestedDate || '');
        if (appYear !== yStr) continue;
        const cType = cleanTrim(app.changeType);
        if (cType !== '轉出' && cType !== '轉入') continue;

        const samePerson =
          (mName && cleanTrim(app.name) === mName) &&
          ((mMem && cleanTrim(app.member) === mMem) ||
            (mCha && cleanTrim(app.charity) === mCha) ||
            (!mMem && !mCha) ||
            (cleanTrim(app.code) && (cleanTrim(app.code) === mMem || cleanTrim(app.code) === mCha)));
        if (!samePerson) continue;

        const fromH = cleanTrim(app.fromHeqi || app.heqi);
        const fromX = cleanTrim(app.fromXieli || app.xieli);
        const toH = cleanTrim(app.toHeqi || '');
        const toX = cleanTrim(app.toXieli || '');
        const appU = cleanTrim(app.unit || '');
        const unitSuffix = appU ? ` (${appU})` : '';

        if (cHeqi && cUnit) {
          if (appU && appU !== cUnit) continue;
          if (fromH === cHeqi && (!cXieli || fromX === cXieli)) {
            isOut = true;
            if (toH) outToUnit = (toX ? `${toH} - ${toX}` : toH) + unitSuffix;
          }
          if (toH === cHeqi && (!cXieli || toX === cXieli)) {
            isIn = true;
            if (fromH) inFromUnit = (fromX ? `${fromH} - ${fromX}` : fromH) + unitSuffix;
          }
        }
      }
      if (isOut || isIn) {
        return { isOut, isIn, info: { toUnit: outToUnit, fromUnit: inFromUnit } };
      }
    }

    return { isOut, isIn, info: { toUnit: '', fromUnit: '' } };
  };

  // 共用函式：跨年度關聯查詢委員歷年異動紀錄（Single Source of Truth：直接查詢 applications[]，不依賴各年度帳務列冗餘的 changeHistory）
  // 共用函式：依查詢年度判斷委員「截至該年度」是否為停用狀態（Single Source of Truth：直接查詢 applications[]）
  // 共用函式：依查詢年度判斷委員「截至該年度」是否為往生狀態（Single Source of Truth：直接查詢 applications[]）
  const getMemberAliveStatusForYear = (m, viewYear = '') => {
    if (!m || typeof m !== 'object') return { alive: '存', deceasedDate: '' };
    const yStr = extractYear4(viewYear || m.year || '');
    const wf = (window.CTA && typeof window.CTA.getMemberChangesWorkflowCache === 'function')
      ? window.CTA.getMemberChangesWorkflowCache()
      : null;
    const apps = (wf && Array.isArray(wf.applications)) ? wf.applications : [];

    const mName = cleanTrim(m.name);
    const mMem = cleanTrim(m.member);
    const mCha = cleanTrim(m.charity);

    if (apps.length > 0) {
      const relevant = [];
      for (let i = 0; i < apps.length; i++) {
        const app = apps[i];
        if (!app || app.status !== '已核可' || app.autoGenerated) continue;
        const cType = cleanTrim(app.changeType);
        const cCat = cleanTrim(app.changeCategory);
        const isAliveApp = (cCat === '存歿異動') || ['往生', '歿', '存', '健在'].includes(cType);
        if (!isAliveApp) continue;

        const samePerson =
          (mName && cleanTrim(app.name) === mName) &&
          ((mMem && cleanTrim(app.member) === mMem) ||
            (mCha && cleanTrim(app.charity) === mCha) ||
            (!mMem && !mCha) ||
            (cleanTrim(app.code) && (cleanTrim(app.code) === mMem || cleanTrim(app.code) === mCha)));
        if (!samePerson) continue;

        const appDate = cleanTrim(app.reviewDate || app.effectiveDate || app.requestedDate || app.applyDate || '');
        const appYear = extractYear4(app.year || appDate);
        if (yStr && appYear && appYear > yStr) continue;

        relevant.push({ app, appDate, appYear });
      }
      if (relevant.length > 0) {
        relevant.sort((a, b) => String(b.appDate || b.appYear).localeCompare(String(a.appDate || a.appYear)));
        const latest = relevant[0].app;
        const lType = cleanTrim(latest.changeType);
        const lStatus = cleanTrim(latest.aliveStatus) || ((lType === '存' || lType === '健在') ? '存' : '歿');
        const dDate = lStatus === '歿' ? cleanTrim(latest.reviewDate || latest.effectiveDate || latest.requestedDate || latest.applyDate || '') : '';
        return { alive: lStatus, deceasedDate: dDate };
      }
    }

    return { alive: '存', deceasedDate: '' };
  };

  const getMemberInactiveStatusForYear = (m, viewYear = '') => {
    if (!m || typeof m !== 'object') return false;
    const yStr = extractYear4(viewYear || m.year || '');
    const wf = (window.CTA && typeof window.CTA.getMemberChangesWorkflowCache === 'function')
      ? window.CTA.getMemberChangesWorkflowCache()
      : null;
    const apps = (wf && Array.isArray(wf.applications)) ? wf.applications : [];

    const mName = cleanTrim(m.name);
    const mMem = cleanTrim(m.member);
    const mCha = cleanTrim(m.charity);

    if (apps.length > 0) {
      const relevant = [];
      for (let i = 0; i < apps.length; i++) {
        const app = apps[i];
        if (!app || app.status !== '已核可' || app.autoGenerated) continue;
        const cType = cleanTrim(app.changeType);
        const cCat = cleanTrim(app.changeCategory);
        const isInactiveApp = (cCat === '停用異動') || ['停用', '正常', '復用', '啟用'].includes(cType);
        if (!isInactiveApp) continue;

        const samePerson =
          (mName && cleanTrim(app.name) === mName) &&
          ((mMem && cleanTrim(app.member) === mMem) ||
            (mCha && cleanTrim(app.charity) === mCha) ||
            (!mMem && !mCha) ||
            (cleanTrim(app.code) && (cleanTrim(app.code) === mMem || cleanTrim(app.code) === mCha)));
        if (!samePerson) continue;

        const appDate = cleanTrim(app.reviewDate || app.effectiveDate || app.requestedDate || app.applyDate || '');
        const appYear = extractYear4(app.year || appDate);
        if (yStr && appYear && appYear > yStr) continue;

        relevant.push({ app, appDate, appYear });
      }
      if (relevant.length > 0) {
        relevant.sort((a, b) => String(b.appDate || b.appYear).localeCompare(String(a.appDate || a.appYear)));
        const latest = relevant[0].app;
        const lType = cleanTrim(latest.changeType);
        const lStatus = cleanTrim(latest.inactiveStatus) || ((lType === '正常' || lType === '復用' || lType === '啟用') ? '正常' : '停用');
        return lStatus === '停用';
      }
    }

    return false;
  };

  const getMemberChangeHistory = (m) => {
    if (!m || typeof m !== 'object') return [];
    const wf = (window.CTA && typeof window.CTA.getMemberChangesWorkflowCache === 'function')
      ? window.CTA.getMemberChangesWorkflowCache()
      : null;
    const apps = (wf && Array.isArray(wf.applications)) ? wf.applications : [];

    const mName = cleanTrim(m.name);
    const mMem = cleanTrim(m.member);
    const mCha = cleanTrim(m.charity);

    const results = [];
    const seenIds = new Set();

    apps.forEach(app => {
      if (!app || app.status !== '已核可' || app.autoGenerated) return;
      const samePerson =
        (mName && cleanTrim(app.name) === mName) &&
        ((mMem && cleanTrim(app.member) === mMem) ||
          (mCha && cleanTrim(app.charity) === mCha) ||
          (!mMem && !mCha) ||
          (cleanTrim(app.code) && (cleanTrim(app.code) === mMem || cleanTrim(app.code) === mCha)));
      if (!samePerson) return;

      const appId = app.id != null ? String(app.id) : '';
      if (appId && seenIds.has(appId)) return;
      if (appId) seenIds.add(appId);

      const u = cleanTrim(app.unit) || cleanTrim(m.unitType) || '隊';
      const fromH = cleanTrim(app.fromHeqi || app.heqi);
      const fromX = cleanTrim(app.fromXieli || app.xieli);
      const toH = cleanTrim(app.toHeqi || '');
      const toX = cleanTrim(app.toXieli || '');
      const fromUnit = [fromH, fromX].filter(Boolean).join(' - ') + (fromH && u ? ` (${u})` : '');

      const cType = cleanTrim(app.changeType);
      const cCat = cleanTrim(app.changeCategory) || (cType === '往生' || cType === '歿' ? '存歿異動' : (cType === '停用' || cType === '正常' ? '停用異動' : '組隊異動'));
      let toUnit = '—';
      if (cCat === '組隊異動' || cType === '轉出' || cType === '轉入') {
        toUnit = [toH, toX].filter(Boolean).join(' - ') + (toH && u ? ` (${u})` : '') || '—';
      } else if (cCat === '存歿異動' || cType === '往生' || cType === '歿' || cType === '存') {
        const nextAlive = cleanTrim(app.aliveStatus) || (cType === '存' ? '存' : '歿');
        toUnit = nextAlive === '歿' ? '狀態變更：往生' : '狀態變更：健在';
      } else if (cCat === '停用異動' || cType === '停用' || cType === '正常') {
        const nextSt = cleanTrim(app.inactiveStatus) || (cType === '正常' ? '正常' : '停用');
        toUnit = `狀態變更：${nextSt}`;
      } else {
        toUnit = cleanTrim(app.toUnit) || '—';
      }

      results.push({
        id: app.id,
        date: cleanTrim(app.effectiveDate || app.requestedDate || app.applyDate || ''),
        type: cCat,
        fromUnit: fromUnit || '—',
        toUnit,
        detail: cleanTrim(app.detail || '')
      });
    });

    // 依異動日期由新到舊排序
    results.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return results;
  };

  const buildMemberStatusBadgesHtml = (m, viewYear = '', ctx = null) => {
    if (!m || typeof m !== 'object') return '';
    const badges = [];
    if (getMemberAliveStatusForYear(m, viewYear).alive === '歿') {
      badges.push('<span class="status-badge member-tag draft">往生</span>');
    }
    if (getMemberInactiveStatusForYear(m, viewYear)) {
      badges.push('<span class="status-badge member-tag inactive">停用</span>');
    }
    const { isOut, isIn, info: transferInfo } = getMemberTransferStatusForYear(m, viewYear, ctx);
    if (isOut) {
      const toUnit = transferInfo && transferInfo.toUnit ? cleanTrim(transferInfo.toUnit) : '';
      const tip = toUnit ? ` title="轉出至：${escapeAttr(toUnit)}"` : ' title="已轉出"';
      badges.push(`<span class="status-badge member-tag remit-wait"${tip}>已轉出</span>`);
    } else if (isIn) {
      const fromUnit = transferInfo && transferInfo.fromUnit ? cleanTrim(transferInfo.fromUnit) : '';
      const tip = fromUnit ? ` title="轉入自：${escapeAttr(fromUnit)}"` : ' title="轉入"';
      badges.push(`<span class="status-badge member-tag new-apply"${tip}>轉入</span>`);
    }
    if (hasSharedCommitteeSpouse(m)) {
      let spName = cleanTrim(m.spouseName);
      if ((!spName || spName === '—') && _masterLookupCache && Array.isArray(_masterLookupCache.members)) {
        const spObj = findSpouseFromList(_masterLookupCache.members, m);
        if (spObj && spObj.name) spName = cleanTrim(spObj.name);
      }
      const chars = (spName && spName !== '—') ? Array.from(spName) : [];
      const maskedSp = chars.length > 0 ? (chars.length === 1 ? 'X' : chars.slice(0, -1).join('') + 'X') : '';
      const tip = maskedSp ? ` title="配偶：${escapeAttr(maskedSp)}"` : ' title="同修（共用委員編號）"';
      badges.push(`<span class="status-badge member-tag pending"${tip}>同修</span>`);
    }
    return badges.join('');
  };

  const isCoupleActive = (m, spouseObj = null) => {
    if (!m) return false;
    const myAlive = String(m.alive || '存').trim();
    if (myAlive === '歿') return false;
    if (spouseObj) {
      return String(spouseObj.alive || '存').trim() !== '歿';
    }
    const spAlive = String(m.spouseAlive || '').trim();
    const spName = String(m.spouseName || '').trim();
    return Boolean(spName && spName !== '—' && spAlive === '存');
  };

  const hydrateMemberRow = (ctx, row, unitHint = '') => {
    if (!row || typeof row !== 'object') return row;
    const m = resolveMemberFromCtx(ctx, row, unitHint);
    if (!m) return row;
    const isFemale = (m.gender === '女' || m.unitType === '組');
    const isInactive = (typeof row.inactive === 'boolean')
      ? row.inactive
      : (cleanTrim(row.memberStatus) === '正常' ? false : (cleanTrim(row.memberStatus) === '停用' ? true : isMemberInactive(m)));
    const spouseObj = findSpouseFromList(ctx.members, m);
    const spName = spouseObj ? String(spouseObj.name || '').trim() : String(m.spouseName || '').trim();
    return {
      ...row,
      memberId: m.memberId,
      gender: m.gender || (isFemale ? '女' : '男'),
      name: row.name || m.name || '',
      member: row.member !== undefined ? row.member : (m.member || ''),
      charity: isFemale ? '' : (row.charity !== undefined ? row.charity : (m.charity || '')),
      certYear: row.certYear || m.certYear || '2010',
      dharmaName: row.dharmaName || m.dharmaName || '—',
      alive: (cleanTrim(row.alive) === '存' || cleanTrim(row.alive) === '歿') ? cleanTrim(row.alive) : (m.alive || '存'),
      inactive: isInactive,
      memberStatus: isInactive ? '停用' : '正常',
      isCouple: hasSharedCommitteeSpouse({ memberId: m.memberId || row.memberId, member: m.member || row.member }),
      ...(m.deceasedDate && !row.deceasedDate ? { deceasedDate: m.deceasedDate } : {}),
      spouseId: row.spouseId || (spouseObj ? ([spouseObj.member, spouseObj.charity].filter(Boolean).join(' / ') || '—') : '—'),
      spouseName: row.spouseName || (spName || '—'),
      spouseDharma: row.spouseDharma || (spouseObj ? (spouseObj.dharmaName || '—') : '—'),
      spouseAlive: row.spouseAlive || (spouseObj ? (spouseObj.alive || '存') : '—')
    };
  };

  const hydratePayloadByPath = async (cleanPath, payload) => {
    if (!payload || typeof payload !== 'object') return payload;
    if (cleanPath.endsWith('json/member_master.json') || cleanPath.endsWith('json/goods_manage_data.json')) {
      return payload;
    }
    const ctx = await getMasterLookupContext();
    if (cleanPath.endsWith('json/shared_master.json')) {
      if (payload.managersByWarehouse && typeof payload.managersByWarehouse === 'object') {
        Object.keys(payload.managersByWarehouse).forEach(wh => {
          payload.managersByWarehouse[wh] = (payload.managersByWarehouse[wh] || []).map(item => ({
            ldap: item.ldap,
            name: item.name || ctx.ldapDir[item.ldap] || item.ldap
          }));
        });
      }
      return payload;
    }
    if (cleanPath.endsWith('json/remit_bank_data.json')) {
      if (Array.isArray(payload.accounts)) {
        payload.accounts.forEach(acc => {
          if (Array.isArray(acc.staff)) {
            acc.staff = acc.staff.map(s => ({
              ldap: s.ldap,
              name: s.name || ctx.ldapDir[s.ldap] || s.ldap
            }));
          }
        });
      }
      return payload;
    }
    if (cleanPath.endsWith('json/role_permissions_data.json')) {
      if (Array.isArray(payload.roles)) {
        payload.roles.forEach(role => {
          if (Array.isArray(role.members)) {
            role.members = role.members.map(m => ({
              ldap: m.ldap,
              name: m.name || ctx.ldapDir[m.ldap] || m.ldap
            }));
          }
        });
      }
      return payload;
    }
    if (cleanPath.endsWith('json/data.json')) {
      if (Array.isArray(payload.datasets)) {
        payload.datasets.forEach(ds => {
          const u = ds.unit || '';
          if (Array.isArray(ds.rows)) {
            ds.rows = ds.rows.map(r => hydrateMemberRow(ctx, r, u));
          }
          if (Array.isArray(ds.changeLogs)) {
            ds.changeLogs = ds.changeLogs.map(log => {
              const m = resolveMemberFromCtx(ctx, log, u);
              if (!m) return log;
              const code = u === '隊' ? (m.charity || m.member || '') : (m.member || m.charity || '');
              return { ...log, memberId: m.memberId, name: log.name || m.name, code: log.code || code };
            });
          }
        });
      }
      if (payload.reviewData && payload.reviewData.unitOverrides) {
        Object.values(payload.reviewData.unitOverrides).forEach(ov => {
          ['team', 'group'].forEach(k => {
            const u = k === 'team' ? '隊' : '組';
            (ov[k] || []).forEach(entry => {
              if (Array.isArray(entry.members)) {
                entry.members = entry.members.map(r => hydrateMemberRow(ctx, r, u));
              }
            });
          });
        });
      }
      return payload;
    }
    if (cleanPath.endsWith('json/expenses_data.json')) {
      ['expenseDatasets', 'reviewDatasets', 'remitDatasets', 'inquireDatasets'].forEach(sec => {
        if (!payload[sec] || typeof payload[sec] !== 'object') return;
        Object.keys(payload[sec]).forEach(grp => {
          payload[sec][grp] = (payload[sec][grp] || []).map(r => {
            const m = resolveMemberFromCtx(ctx, r);
            if (!m) return r;
            const pName = r.personName || m.name || '';
            const dispName = r.name || (r.fellowshipItem ? `${pName} / ${r.fellowshipItem}` : pName);
            return {
              ...r,
              memberId: m.memberId,
              name: dispName,
              personName: pName,
              member: r.member !== undefined ? r.member : (m.member || ''),
              charity: r.charity !== undefined ? r.charity : (m.charity || ''),
              dharmaName: r.dharmaName || m.dharmaName || '—'
            };
          });
        });
      });
      return payload;
    }
    if (cleanPath.endsWith('json/goods_data.json')) {
      ['goodsDatasets', 'inquireDatasets', 'receiveDatasets'].forEach(sec => {
        if (!payload[sec] || typeof payload[sec] !== 'object') return;
        Object.keys(payload[sec]).forEach(grp => {
          payload[sec][grp] = (payload[sec][grp] || []).map(r => {
            const m = resolveMemberFromCtx(ctx, r);
            if (!m) return r;
            return {
              ...r,
              memberId: m.memberId,
              name: r.name || m.name || '',
              member: r.member !== undefined ? r.member : (m.member || ''),
              charity: r.charity !== undefined ? r.charity : (m.charity || ''),
              dharmaName: r.dharmaName || m.dharmaName || '—'
            };
          });
        });
      });
      return payload;
    }
    return payload;
  };

  const fetchJson = (relPath) => {
    const cleanPath = String(relPath || '').split('?')[0];
    return rawFetchJson(relPath).then(data => hydratePayloadByPath(cleanPath, data));
  };

  const getCurrentUser = () => {
    try {
      const raw = sessionStorage.getItem('cta_current_user') || localStorage.getItem('cta_current_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.name) return parsed;
      }
    } catch (_) { }
    try {
      const navRight = document.querySelector('.top-navbar .nav-right');
      if (navRight && navRight.textContent) {
        const m = navRight.textContent.match(/([^\s，,]+)[，,]您好/);
        if (m && m[1]) {
          const detectedName = cleanTrim(m[1]);
          const foundEntry = Object.entries(DEFAULT_LDAP_DIRECTORY).find(([, v]) => v === detectedName);
          return { ldap: foundEntry ? foundEntry[0] : 'chang01', name: detectedName };
        }
      }
    } catch (_) { }
    return { ...CONFIG.defaultUser };
  };

  const getOperatorName = () => getCurrentUser().name || '張1';

  const DEFAULT_LDAP_DIRECTORY = {
    chang01: '張1', chang02: '張2', lin01: '林1', lin02: '林2',
    su02: '蘇2', chiu01: '丘1', huang01: '黃1',
    kuo01: '郭1', kuo02: '郭2', wang01: '王1',
    chen01: '陳1', wu01: '吳1', test1: '蘇1', test2: '林1', test3: '王1'
  };

  const mergeLdapDirectory = (remoteDir) => {
    const merged = Object.assign(
      {},
      DEFAULT_LDAP_DIRECTORY,
      (remoteDir && typeof remoteDir === 'object') ? remoteDir : {}
    );
    delete merged.shih01;
    delete merged.wang02;
    return merged;
  };

  const stripSnapshotsForStorage = (key, obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    try {
      const clone = JSON.parse(JSON.stringify(obj));
      if (key === 'cta_stockmanager_state_v1' && clone.managersByWarehouse) {
        Object.keys(clone.managersByWarehouse).forEach(wh => {
          clone.managersByWarehouse[wh] = (clone.managersByWarehouse[wh] || []).map(x => ({ ldap: x.ldap }));
        });
      } else if (key === 'cta_remitbank_state_v1' && Array.isArray(clone.accounts)) {
        clone.accounts.forEach(acc => {
          if (Array.isArray(acc.staff)) acc.staff = acc.staff.map(s => ({ ldap: s.ldap }));
        });
      } else if (key === 'cta_role_permissions_v1' && Array.isArray(clone.roles)) {
        clone.roles.forEach(r => {
          if (Array.isArray(r.members)) r.members = r.members.map(m => ({ ldap: m.ldap }));
        });
      } else if (key === 'cta_expenses_workflow_v1') {
        ['expenseDatasets', 'reviewDatasets', 'remitDatasets', 'inquireDatasets'].forEach(sec => {
          Object.values(clone[sec] || {}).forEach(lst => {
            (lst || []).forEach(r => {
              if (r && r.memberId) {
                if (r.type === '聯誼金') delete r.name;
                delete r.member; delete r.charity; delete r.personName; delete r.dharmaName;
              }
            });
          });
        });
      } else if (key === 'cta_goods_workflow_v1') {
        ['goodsDatasets', 'inquireDatasets'].forEach(sec => {
          Object.values(clone[sec] || {}).forEach(lst => {
            (lst || []).forEach(r => {
              if (r && r.memberId) {
                delete r.name; delete r.member; delete r.charity; delete r.dharmaName;
              }
            });
          });
        });
      } else if (key === 'cta_goodsreceive_state_v1' && clone.receiveDatasets) {
        Object.values(clone.receiveDatasets).forEach(lst => {
          (lst || []).forEach(r => {
            if (r && r.memberId) {
              delete r.name; delete r.member; delete r.charity; delete r.dharmaName;
            }
          });
        });
      } else if (key === 'cta_member_changes_workflow_v4') {
        // 保留 dbDatasets 完整快照，避免讀取時依賴靜態 JSON hydrate 回填
      }
      return clone;
    } catch (_) {
      return obj;
    }
  };

  let quotaWarnedRecently = false;
  const safeSetStorage = (key, dataObj) => {
    try {
      const cleanObj = typeof dataObj === 'string' ? dataObj : stripSnapshotsForStorage(key, dataObj);
      const serialized = typeof cleanObj === 'string' ? cleanObj : JSON.stringify(cleanObj);
      localStorage.setItem(key, serialized);
      return true;
    } catch (err) {
      console.error(`寫入 localStorage [${key}] 失敗：`, err);
      const isQuota = err && (
        err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014
      );
      if (!quotaWarnedRecently) {
        quotaWarnedRecently = true;
        setTimeout(() => { quotaWarnedRecently = false; }, 5000);
        const msg = isQuota
          ? '瀏覽器暫存空間已滿，部分變更可能無法儲存，請先清除舊快取。'
          : '瀏覽器暫存資料寫入失敗，請檢查瀏覽器隱私或儲存權限設定。';
        if (typeof alertModal === 'function') alertModal(msg);
        else toast(msg, 4000);
      }
      return false;
    }
  };

  const createDebouncedStorageSaver = (key, getDataFn, delayMs = 150) => {
    let timer = null;
    const flush = (overrideData) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const payload = overrideData !== undefined ? overrideData : getDataFn();
      return safeSetStorage(key, payload);
    };
    const schedule = (overrideData) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        const payload = overrideData !== undefined ? overrideData : getDataFn();
        safeSetStorage(key, payload);
      }, delayMs);
    };
    return { schedule, flush };
  };

  const resolveAreaByHeqi = (heqiStr) => {
    const cleaned = cleanTrim(heqiStr);
    if (!cleaned) return '';
    const codeMatch = cleaned.match(/\b([A-Z]{2,4}\d{2})\b/);
    const code = codeMatch ? codeMatch[1] : '';
    const prefixMap = {
      'ETE': '台南',
      'DTD': '高雄',
      'NTN': '台北',
      'NTO': '台北',
      'TTW': '台北',
      'TXG': '台中',
      'HUN': '花蓮',
      'ILN': '宜蘭',
      'HTE': '高雄',
      'ATA': '花蓮',
      'ATB': '台東'
    };
    if (code) {
      const prefix = code.replace(/\d+$/, '');
      if (prefixMap[prefix]) return prefixMap[prefix];
    }
    if (/仁德|永康|學甲|安南|新營|佳里|麻豆|善化|歸仁|台南/.test(cleaned)) return '台南';
    if (/三民|鳳山|岡山|左營|前鎮|苓雅|鼓山|小港|高雄/.test(cleaned)) return '高雄';
    if (/三峽|板橋|雙和|永和|中和|萬華|內湖|信義|台北|大安|蘆洲/.test(cleaned)) return '台北';
    if (/大里|豐原|大甲|清水|太平|霧峰|台中/.test(cleaned)) return '台中';
    if (/花蓮|吉安|玉里/.test(cleaned)) return '花蓮';
    if (/宜蘭|羅東/.test(cleaned)) return '宜蘭';
    return '台南';
  };

  // ==================== 十三、跨頁面共用資料層（聯誼物資 & 活動／聯誼金） ====================
  const GOODS_WORKFLOW_STORAGE_KEY = 'cta_goods_workflow_v1';
  const EXPENSES_WORKFLOW_STORAGE_KEY = 'cta_expenses_workflow_v1';

  const loadGoodsWorkflowState = async () => {
    try {
      const raw = localStorage.getItem(GOODS_WORKFLOW_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.goodsDatasets && parsed.inquireDatasets) {
          return parsed;
        }
      }
    } catch (_) { }

    const [gData, sharedData] = await Promise.all([
      fetchJson('json/goods_data.json'),
      fetchJson('json/shared_master.json')
    ]);

    const masterItems = (sharedData && Array.isArray(sharedData.goodsItems) && sharedData.goodsItems.length > 0)
      ? sharedData.goodsItems
      : ['飛天', '生育禮盒', '賀匾', '法船'];

    const state = {
      goodsDatasets: (gData && gData.goodsDatasets && typeof gData.goodsDatasets === 'object') ? gData.goodsDatasets : {},
      inquireDatasets: (gData && gData.inquireDatasets && typeof gData.inquireDatasets === 'object') ? gData.inquireDatasets : {},
      goodsItemOptions: masterItems
    };
    safeSetStorage(GOODS_WORKFLOW_STORAGE_KEY, state);
    return state;
  };

  const saveGoodsWorkflowState = (state) => {
    if (!state || typeof state !== 'object') return;
    safeSetStorage(GOODS_WORKFLOW_STORAGE_KEY, state);
  };

  const syncGoodsRecordAcrossWorkflow = async (heqiKey, record, action = 'upsert') => {
    if (!heqiKey || !record) return;
    const state = await loadGoodsWorkflowState();
    const groupName = (heqiKey.split(' ')[0] || '').trim();

    if (!Array.isArray(state.goodsDatasets[heqiKey])) state.goodsDatasets[heqiKey] = [];
    if (!Array.isArray(state.inquireDatasets[heqiKey])) state.inquireDatasets[heqiKey] = [];

    const matchSame = (r) =>
      (r.id != null && record.id != null && r.id === record.id) ||
      (r.name === record.name && r.goodsItem === record.goodsItem && r.applyDate === record.applyDate && (r.member || '') === (record.member || ''));

    if (action === 'delete') {
      state.goodsDatasets[heqiKey] = state.goodsDatasets[heqiKey].filter(r => !matchSame(r));
      state.inquireDatasets[heqiKey] = state.inquireDatasets[heqiKey].filter(r => !matchSame(r));
      saveGoodsWorkflowState(state);
      try {
        const areaName = resolveAreaByHeqi(heqiKey);
        const rRaw = localStorage.getItem('cta_goodsreceive_state_v1');
        if (areaName && rRaw) {
          const rState = JSON.parse(rRaw);
          if (rState && rState.receiveDatasets && Array.isArray(rState.receiveDatasets[areaName])) {
            rState.receiveDatasets[areaName] = rState.receiveDatasets[areaName].filter(r =>
              !((r.workflowId != null && record.id != null && r.workflowId === record.id) ||
                (r.name === record.name && r.goodsItem === record.goodsItem && r.applyDate === record.applyDate && (r.member || '') === (record.member || '')))
            );
            safeSetStorage('cta_goodsreceive_state_v1', rState);
          }
        }
      } catch (_) { }
      return state;
    }

    const gList = state.goodsDatasets[heqiKey];
    const gIdx = gList.findIndex(matchSame);
    if (record.status === '已領取') {
      if (gIdx !== -1) gList.splice(gIdx, 1);
    } else if (gIdx !== -1) {
      gList[gIdx] = { ...gList[gIdx], ...record };
    } else {
      gList.unshift({ ...record });
    }

    const iqList = state.inquireDatasets[heqiKey];
    const iqIdx = iqList.findIndex(matchSame);
    const iqPayload = {
      year: record.year || '2026',
      groupName: record.groupName || groupName,
      creator: record.creator || getOperatorName(),
      ...record
    };
    if (iqIdx !== -1) {
      iqList[iqIdx] = { ...iqList[iqIdx], ...iqPayload };
    } else {
      iqList.unshift(iqPayload);
    }

    saveGoodsWorkflowState(state);

    // 同步寫入領取作業快取 (cta_goodsreceive_state_v1)
    try {
      const areaName = resolveAreaByHeqi(heqiKey);
      if (areaName) {
        let rState = null;
        try {
          const rRaw = localStorage.getItem('cta_goodsreceive_state_v1');
          if (rRaw) rState = JSON.parse(rRaw);
        } catch (_) { }
        if (!rState || typeof rState !== 'object' || !rState.receiveDatasets) {
          const gData = await fetchJson('json/goods_data.json');
          rState = {
            receiveDatasets: (gData && gData.receiveDatasets && typeof gData.receiveDatasets === 'object') ? gData.receiveDatasets : {}
          };
        }
        if (!Array.isArray(rState.receiveDatasets[areaName])) {
          rState.receiveDatasets[areaName] = [];
        }
        const rList = rState.receiveDatasets[areaName];
        const unitLabel = record.unitLabel || (groupName ? `${groupName} / 仁愛互愛 仁中協力` : areaName);
        const matchReceive = (r) =>
          (r.workflowId != null && record.id != null && r.workflowId === record.id) ||
          (r.name === record.name && r.goodsItem === record.goodsItem && r.applyDate === record.applyDate && (r.member || '') === (record.member || ''));

        const rIdx = rList.findIndex(matchReceive);
        if (record.status === '已領取') {
          if (rIdx !== -1) rList.splice(rIdx, 1);
        } else {
          const maxId = Object.values(rState.receiveDatasets).flat().reduce((m, r) => Math.max(m, Number(r.id || 0)), 0);
          const nowRec = getNowMsRecord();
          const receivePayload = {
            id: rIdx !== -1 ? rList[rIdx].id : (maxId + 1),
            workflowId: record.id != null ? record.id : undefined,
            memberId: record.memberId || '',
            unitLabel,
            name: record.name || '',
            goodsItem: record.goodsItem || '',
            applyDate: record.applyDate || '',
            processDate: record.processDate || nowRec.slash,
            member: record.member || '',
            charity: record.charity || '',
            dharmaName: record.dharmaName || '—',
            received: false,
            createdAtStr: (rIdx !== -1 && rList[rIdx].createdAtStr) ? rList[rIdx].createdAtStr : nowRec.fullMs,
            createdAtMs: (rIdx !== -1 && rList[rIdx].createdAtMs) ? rList[rIdx].createdAtMs : nowRec.ms,
            updatedAtStr: nowRec.fullMs,
            updatedAtMs: nowRec.ms
          };
          if (rIdx !== -1) rList[rIdx] = { ...rList[rIdx], ...receivePayload };
          else rList.unshift(receivePayload);
        }
        safeSetStorage('cta_goodsreceive_state_v1', rState);
      }
    } catch (_) { }

    return state;
  };

  const markGoodsReceivedAcrossWorkflow = async ({ area, unitLabel, name, goodsItem, applyDate, member, charity, embedDate, frameDate, finishDate }) => {
    const state = await loadGoodsWorkflowState();
    const heqiPrefix = cleanTrim(String(unitLabel || '').split('/')[0]);
    const allKeys = Array.from(new Set([
      ...Object.keys(state.goodsDatasets || {}),
      ...Object.keys(state.inquireDatasets || {})
    ]));

    const targetKeys = allKeys.filter(k => {
      if (heqiPrefix && k.startsWith(heqiPrefix)) return true;
      if (area && resolveAreaByHeqi(k) === area) return true;
      return false;
    });

    const isMatch = (r) => {
      if (!r || r.status === '已領取') return false;
      if (r.name !== name || r.goodsItem !== goodsItem) return false;
      if (applyDate && r.applyDate && r.applyDate !== applyDate) return false;
      if (member && r.member && r.member !== member) return false;
      if (charity && r.charity && r.charity !== charity) return false;
      return true;
    };

    const nowRec = getNowMsRecord();
    let updatedAny = false;

    targetKeys.forEach(k => {
      if (Array.isArray(state.goodsDatasets[k])) {
        const beforeLen = state.goodsDatasets[k].length;
        state.goodsDatasets[k] = state.goodsDatasets[k].filter(r => !isMatch(r));
        if (state.goodsDatasets[k].length !== beforeLen) updatedAny = true;
      }
      if (Array.isArray(state.inquireDatasets[k])) {
        state.inquireDatasets[k].forEach(r => {
          if (isMatch(r)) {
            r.status = '已領取';
            if (embedDate) r.embedDate = embedDate;
            if (frameDate) r.frameDate = frameDate;
            if (finishDate) r.finishDate = finishDate;
            r.updatedAtStr = nowRec.fullMs;
            r.updatedAtMs = nowRec.ms;
            updatedAny = true;
          }
        });
      }
    });

    if (updatedAny) {
      saveGoodsWorkflowState(state);
    }
    return updatedAny;
  };

  const loadExpensesWorkflowState = async () => {
    try {
      const raw = localStorage.getItem(EXPENSES_WORKFLOW_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.expenseDatasets && parsed.reviewDatasets && parsed.remitDatasets && parsed.inquireDatasets) {
          // 單一來源：已有 localStorage 快取時不再執行 hydratePayloadByPath
          let migrated = (parsed.workflowSchemaVersion !== 445);
          parsed.workflowSchemaVersion = 445;
          ['expenseDatasets', 'reviewDatasets', 'remitDatasets', 'inquireDatasets'].forEach(dsKey => {
            Object.values(parsed[dsKey] || {}).forEach(arr => {
              if (!Array.isArray(arr)) return;
              arr.forEach(item => {
                if (item && item.status === '已核可') {
                  item.status = '待匯款';
                  migrated = true;
                } else if (item && item.status === '已匯款') {
                  item.status = '已列帳';
                  if (!item.ledgerDate && item.remitDate) item.ledgerDate = item.remitDate;
                  migrated = true;
                }
              });
            });
          });
          ['expenseDatasets', 'reviewDatasets', 'remitDatasets'].forEach(dsKey => {
            Object.entries(parsed[dsKey] || {}).forEach(([hKey, items]) => {
              if (!Array.isArray(items)) return;
              const gName = (hKey.split(' ')[0] || '').trim();
              if (!Array.isArray(parsed.inquireDatasets[hKey])) parsed.inquireDatasets[hKey] = [];
              const targetList = parsed.inquireDatasets[hKey];
              items.forEach(item => {
                const exists = targetList.some(r =>
                  (r.id != null && item.id != null && r.id === item.id)
                );
                if (!exists) {
                  targetList.unshift({
                    year: item.year || '2026',
                    groupName: item.groupName || gName,
                    creator: item.creator || getOperatorName(),
                    remitDate: item.remitDate || '',
                    ledgerDate: item.ledgerDate || '',
                    activityName: item.type === '活動金' ? (item.activityName || item.name || '') : '',
                    personName: item.type === '聯誼金' ? (item.personName || item.name || '') : '',
                    ...item
                  });
                  migrated = true;
                }
              });
            });
          });
          if (migrated) safeSetStorage(EXPENSES_WORKFLOW_STORAGE_KEY, parsed);
          return parsed;
        }
      }
    } catch (_) { }

    const expData = await fetchJson('json/expenses_data.json');

    const state = {
      workflowSchemaVersion: 445,
      expenseDatasets: (expData && expData.expenseDatasets && typeof expData.expenseDatasets === 'object') ? expData.expenseDatasets : {},
      reviewDatasets: (expData && expData.reviewDatasets && typeof expData.reviewDatasets === 'object') ? expData.reviewDatasets : {},
      remitDatasets: (expData && expData.remitDatasets && typeof expData.remitDatasets === 'object') ? expData.remitDatasets : {},
      inquireDatasets: (expData && expData.inquireDatasets && typeof expData.inquireDatasets === 'object') ? expData.inquireDatasets : {},
      expenseItemsByCategory: (expData && expData.expenseItemsByCategory && typeof expData.expenseItemsByCategory === 'object')
        ? expData.expenseItemsByCategory
        : { '活動金': [], '聯誼金': [] }
    };
    ['expenseDatasets', 'reviewDatasets', 'remitDatasets'].forEach(dsKey => {
      Object.entries(state[dsKey] || {}).forEach(([hKey, items]) => {
        if (!Array.isArray(items)) return;
        const gName = (hKey.split(' ')[0] || '').trim();
        if (!Array.isArray(state.inquireDatasets[hKey])) state.inquireDatasets[hKey] = [];
        const targetList = state.inquireDatasets[hKey];
        items.forEach(item => {
          const exists = targetList.some(r =>
            (r.id != null && item.id != null && r.id === item.id)
          );
          if (!exists) {
            targetList.unshift({
              year: item.year || '2026',
              groupName: item.groupName || gName,
              creator: item.creator || getOperatorName(),
              remitDate: item.remitDate || '',
              ledgerDate: item.ledgerDate || '',
              activityName: item.type === '活動金' ? (item.activityName || item.name || '') : '',
              personName: item.type === '聯誼金' ? (item.personName || item.name || '') : '',
              ...item
            });
          }
        });
      });
    });
    safeSetStorage(EXPENSES_WORKFLOW_STORAGE_KEY, state);
    return state;
  };

  const saveExpensesWorkflowState = (state) => {
    if (!state || typeof state !== 'object') return;
    safeSetStorage(EXPENSES_WORKFLOW_STORAGE_KEY, state);
  };


  const buildDefaultGoodsManageSampleState = (sharedJson, baseManageJson, stockJson) => {
    const shiftDaysHyphen = (offsetDays) => {
      const d = new Date();
      d.setDate(d.getDate() + offsetDays);
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    const day0 = shiftDaysHyphen(0);
    const day1 = shiftDaysHyphen(-1);
    const day2 = shiftDaysHyphen(-2);
    const day3 = shiftDaysHyphen(-3);
    const sampleTs = `${day0} 09:00:00.000`;
    const sampleMs = Date.now();
    const opName = getOperatorName();

    const warehouses = (sharedJson && Array.isArray(sharedJson.hqWarehouses)) ? sharedJson.hqWarehouses : ['花蓮本會', '內湖倉儲', '三重國際倉儲', '台中清水'];
    const regionalWarehouses = (sharedJson && Array.isArray(sharedJson.regionalWarehouses)) ? sharedJson.regionalWarehouses : ['北', '中', '南', '東'];
    const areaWarehouses = (baseManageJson && Array.isArray(baseManageJson.areaWarehouses)) ? baseManageJson.areaWarehouses : [];
    const areaWarehouseRegions = (baseManageJson && baseManageJson.areaWarehouseRegions) ? baseManageJson.areaWarehouseRegions : {};
    const goodsItems = (sharedJson && Array.isArray(sharedJson.goodsItems)) ? sharedJson.goodsItems : ['飛天', '生育禮盒', '賀匾', '法船'];
    const diffReasons = (baseManageJson && Array.isArray(baseManageJson.diffReasons)) ? baseManageJson.diffReasons : [];
    const sMap = (stockJson && stockJson.safetyStocksByWarehouse) || {};
    const getS = (wh, it, fb) => (sMap[wh] && sMap[wh][it] != null) ? Number(sMap[wh][it]) : fb;

    const sampleVendorIn = [
      { id: 1, movementId: 101, date: day3, warehouse: '花蓮本會', goodsItem: '飛天', inQty: 30, operator: opName, createdAtStr: `${day3} 09:00:00.000`, createdAtMs: sampleMs - 259200000, updatedAtStr: `${day3} 09:00:00.000`, updatedAtMs: sampleMs - 259200000 },
      { id: 2, movementId: 102, date: day2, warehouse: '內湖倉儲', goodsItem: '飛天', inQty: 35, operator: opName, createdAtStr: `${day2} 09:30:00.000`, createdAtMs: sampleMs - 172800000, updatedAtStr: `${day2} 09:30:00.000`, updatedAtMs: sampleMs - 172800000 },
      { id: 3, movementId: 103, date: day1, warehouse: '花蓮本會', goodsItem: '飛天', inQty: 20, operator: opName, createdAtStr: `${day1} 10:00:00.000`, createdAtMs: sampleMs - 86400000, updatedAtStr: `${day1} 10:00:00.000`, updatedAtMs: sampleMs - 86400000 },
      { id: 4, movementId: 104, date: day1, warehouse: '三重國際倉儲', goodsItem: '生育禮盒', inQty: 25, operator: opName, createdAtStr: `${day1} 11:00:00.000`, createdAtMs: sampleMs - 82800000, updatedAtStr: `${day1} 11:00:00.000`, updatedAtMs: sampleMs - 82800000 },
      { id: 5, movementId: 105, date: day0, warehouse: '台中清水', goodsItem: '賀匾', inQty: 20, operator: opName, createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 6, movementId: 106, date: day0, warehouse: '花蓮本會', goodsItem: '法船', inQty: 15, operator: opName, createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
    ];

    const sampleTransfers = [
      { id: 1, signInId: 1, date: day2, mode: '出庫', outWarehouse: '花蓮本會', inWarehouse: '北', goodsItem: '飛天', outQty: 10, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day2} 10:00:00.000`, createdAtMs: sampleMs - 170000000, updatedAtStr: `${day2} 10:00:00.000`, updatedAtMs: sampleMs - 170000000 },
      { id: 2, signInId: 2, date: day2, mode: '出庫', outWarehouse: '花蓮本會', inWarehouse: '南', goodsItem: '飛天', outQty: 10, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day2} 10:15:00.000`, createdAtMs: sampleMs - 169000000, updatedAtStr: `${day2} 10:15:00.000`, updatedAtMs: sampleMs - 169000000 },
      { id: 3, signInId: 3, date: day2, mode: '出庫', outWarehouse: '北', inWarehouse: '台北', goodsItem: '飛天', outQty: 8, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day2} 14:00:00.000`, createdAtMs: sampleMs - 155000000, updatedAtStr: `${day2} 14:00:00.000`, updatedAtMs: sampleMs - 155000000 },
      { id: 4, signInId: 4, date: day2, mode: '出庫', outWarehouse: '南', inWarehouse: '台南', goodsItem: '飛天', outQty: 12, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day2} 14:30:00.000`, createdAtMs: sampleMs - 153000000, updatedAtStr: `${day2} 14:30:00.000`, updatedAtMs: sampleMs - 153000000 },
      { id: 5, signInId: 5, date: day1, mode: '出庫', outWarehouse: '內湖倉儲', inWarehouse: '中', goodsItem: '飛天', outQty: 15, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 09:30:00.000`, createdAtMs: sampleMs - 85000000, updatedAtStr: `${day1} 09:30:00.000`, updatedAtMs: sampleMs - 85000000 },
      { id: 6, signInId: 6, date: day1, mode: '調貨', outWarehouse: '北', inWarehouse: '中', goodsItem: '飛天', outQty: 6, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 11:20:00.000`, createdAtMs: sampleMs - 79000000, updatedAtStr: `${day1} 11:20:00.000`, updatedAtMs: sampleMs - 79000000 },
      { id: 7, signInId: 7, date: day1, mode: '出庫', outWarehouse: '中', inWarehouse: '台中', goodsItem: '飛天', outQty: 10, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 15:00:00.000`, createdAtMs: sampleMs - 65000000, updatedAtStr: `${day1} 15:00:00.000`, updatedAtMs: sampleMs - 65000000 },
      { id: 8, signInId: 8, date: day1, mode: '出庫', outWarehouse: '南', inWarehouse: '高雄', goodsItem: '飛天', outQty: 8, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 15:30:00.000`, createdAtMs: sampleMs - 63000000, updatedAtStr: `${day1} 15:30:00.000`, updatedAtMs: sampleMs - 63000000 },
      { id: 9, signInId: 9, date: day0, mode: '出庫', outWarehouse: '花蓮本會', inWarehouse: '北', goodsItem: '飛天', outQty: 15, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 10, signInId: 10, date: day0, mode: '出庫', outWarehouse: '花蓮本會', inWarehouse: '南', goodsItem: '飛天', outQty: 15, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 11, signInId: 11, date: day0, mode: '出庫', outWarehouse: '北', inWarehouse: '台北', goodsItem: '飛天', outQty: 10, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 12, signInId: 12, date: day0, mode: '出庫', outWarehouse: '中', inWarehouse: '台中', goodsItem: '飛天', outQty: 8, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 13, signInId: 13, date: day0, mode: '出庫', outWarehouse: '南', inWarehouse: '台南', goodsItem: '飛天', outQty: 10, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 14, signInId: 14, date: day0, mode: '出庫', outWarehouse: '內湖倉儲', inWarehouse: '東', goodsItem: '飛天', outQty: 10, operator: opName, signed: false, returned: false, status: '待簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 15, signInId: 15, date: day1, mode: '出庫', outWarehouse: '三重國際倉儲', inWarehouse: '北', goodsItem: '生育禮盒', outQty: 12, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: `${day1} 14:00:00.000`, createdAtMs: sampleMs - 68000000, updatedAtStr: `${day1} 14:00:00.000`, updatedAtMs: sampleMs - 68000000 },
      { id: 16, signInId: 16, date: day0, mode: '出庫', outWarehouse: '北', inWarehouse: '大安', goodsItem: '生育禮盒', outQty: 8, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
      { id: 17, signInId: 17, date: day0, mode: '出庫', outWarehouse: '台中清水', inWarehouse: '中', goodsItem: '賀匾', outQty: 10, operator: opName, signed: true, returned: false, status: '已簽收', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
    ];

    const sampleSignIns = sampleTransfers.map(t => ({
      id: t.signInId,
      transferId: t.id,
      date: t.date,
      outWarehouse: t.outWarehouse,
      goodsItem: t.goodsItem,
      outQty: t.outQty,
      operator: t.operator,
      inWarehouse: t.inWarehouse,
      signed: t.signed,
      returned: false,
      status: t.status,
      createdAtStr: t.createdAtStr,
      createdAtMs: t.createdAtMs,
      updatedAtStr: t.updatedAtStr,
      updatedAtMs: t.updatedAtMs
    }));

    const sampleDiffs = [
      { id: 1, movementId: 201, date: day1, warehouse: '花蓮本會', goodsItem: '飛天', diffQty: -1, diffReason: '包裝不完整有瑕疵', operator: opName, createdAtStr: `${day1} 16:00:00.000`, createdAtMs: sampleMs - 60000000, updatedAtStr: `${day1} 16:00:00.000`, updatedAtMs: sampleMs - 60000000 },
      { id: 2, movementId: 202, date: day1, warehouse: '東', goodsItem: '飛天', diffQty: 2, diffReason: '到貨點收誤差', operator: opName, createdAtStr: `${day1} 16:10:00.000`, createdAtMs: sampleMs - 59000000, updatedAtStr: `${day1} 16:10:00.000`, updatedAtMs: sampleMs - 59000000 }
    ];

    const sampleInv = {
      '花蓮本會': {
        '飛天': {
          safetyStock: getS('花蓮本會', '飛天', 5),
          openingStock: 80,
          movements: [
            { id: 101, date: day3, warehouse: '廠商', inQty: 30, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day3} 09:00:00.000`, createdAtMs: sampleMs - 259200000, updatedAtStr: `${day3} 09:00:00.000`, updatedAtMs: sampleMs - 259200000 },
            { id: 111, date: day2, warehouse: '北', inQty: 0, outQty: 10, diffQty: 0, diffReason: '', createdAtStr: `${day2} 10:00:00.000`, createdAtMs: sampleMs - 170000000, updatedAtStr: `${day2} 10:00:00.000`, updatedAtMs: sampleMs - 170000000 },
            { id: 112, date: day2, warehouse: '南', inQty: 0, outQty: 10, diffQty: 0, diffReason: '', createdAtStr: `${day2} 10:15:00.000`, createdAtMs: sampleMs - 169000000, updatedAtStr: `${day2} 10:15:00.000`, updatedAtMs: sampleMs - 169000000 },
            { id: 103, date: day1, warehouse: '廠商', inQty: 20, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 10:00:00.000`, createdAtMs: sampleMs - 86400000, updatedAtStr: `${day1} 10:00:00.000`, updatedAtMs: sampleMs - 86400000 },
            { id: 201, date: day1, warehouse: '花蓮本會', inQty: 0, outQty: 0, diffQty: -1, diffReason: '包裝不完整有瑕疵', createdAtStr: `${day1} 16:00:00.000`, createdAtMs: sampleMs - 60000000, updatedAtStr: `${day1} 16:00:00.000`, updatedAtMs: sampleMs - 60000000 },
            { id: 113, date: day0, warehouse: '北', inQty: 0, outQty: 15, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 114, date: day0, warehouse: '南', inQty: 0, outQty: 15, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          regionalStocks: []
        },
        '法船': {
          safetyStock: getS('花蓮本會', '法船', 3),
          openingStock: 50,
          movements: [
            { id: 106, date: day0, warehouse: '廠商', inQty: 15, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          regionalStocks: []
        }
      },
      '內湖倉儲': {
        '飛天': {
          safetyStock: getS('內湖倉儲', '飛天', 5),
          openingStock: 60,
          movements: [
            { id: 102, date: day2, warehouse: '廠商', inQty: 35, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 09:30:00.000`, createdAtMs: sampleMs - 172800000, updatedAtStr: `${day2} 09:30:00.000`, updatedAtMs: sampleMs - 172800000 },
            { id: 115, date: day1, warehouse: '中', inQty: 0, outQty: 15, diffQty: 0, diffReason: '', createdAtStr: `${day1} 09:30:00.000`, createdAtMs: sampleMs - 85000000, updatedAtStr: `${day1} 09:30:00.000`, updatedAtMs: sampleMs - 85000000 }
          ],
          regionalStocks: []
        }
      },
      '三重國際倉儲': {
        '生育禮盒': {
          safetyStock: getS('三重國際倉儲', '生育禮盒', 4),
          openingStock: 60,
          movements: [
            { id: 104, date: day1, warehouse: '廠商', inQty: 25, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 11:00:00.000`, createdAtMs: sampleMs - 82800000, updatedAtStr: `${day1} 11:00:00.000`, updatedAtMs: sampleMs - 82800000 },
            { id: 116, date: day1, warehouse: '北', inQty: 0, outQty: 12, diffQty: 0, diffReason: '', createdAtStr: `${day1} 14:00:00.000`, createdAtMs: sampleMs - 68000000, updatedAtStr: `${day1} 14:00:00.000`, updatedAtMs: sampleMs - 68000000 }
          ],
          regionalStocks: []
        }
      },
      '台中清水': {
        '賀匾': {
          safetyStock: getS('台中清水', '賀匾', 4),
          openingStock: 55,
          movements: [
            { id: 105, date: day0, warehouse: '廠商', inQty: 20, outQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 117, date: day0, warehouse: '中', inQty: 0, outQty: 10, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          regionalStocks: []
        }
      }
    };

    const sampleRegionalInv = {
      '北': {
        '飛天': {
          safetyStock: getS('北', '飛天', 2),
          openingStock: 90,
          movements: [
            { id: 121, date: day2, warehouse: '花蓮本會', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 10:00:00.000`, createdAtMs: sampleMs - 170000000, updatedAtStr: `${day2} 10:00:00.000`, updatedAtMs: sampleMs - 170000000 },
            { id: 122, date: day2, warehouse: '台北', inQty: 0, outQty: 8, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 14:00:00.000`, createdAtMs: sampleMs - 155000000, updatedAtStr: `${day2} 14:00:00.000`, updatedAtMs: sampleMs - 155000000 },
            { id: 123, date: day1, warehouse: '中', inQty: 0, outQty: 0, transferQty: -6, diffQty: 0, diffReason: '', createdAtStr: `${day1} 11:20:00.000`, createdAtMs: sampleMs - 79000000, updatedAtStr: `${day1} 11:20:00.000`, updatedAtMs: sampleMs - 79000000 },
            { id: 124, date: day0, warehouse: '花蓮本會', inQty: 15, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 125, date: day0, warehouse: '台北', inQty: 0, outQty: 10, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '生育禮盒': {
          safetyStock: getS('北', '生育禮盒', 2),
          openingStock: 45,
          movements: [
            { id: 126, date: day1, warehouse: '三重國際倉儲', inQty: 12, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 14:00:00.000`, createdAtMs: sampleMs - 68000000, updatedAtStr: `${day1} 14:00:00.000`, updatedAtMs: sampleMs - 68000000 },
            { id: 127, date: day0, warehouse: '大安', inQty: 0, outQty: 8, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '賀匾': { safetyStock: getS('北', '賀匾', 2), openingStock: 35, movements: [], areaStocks: [] },
        '法船': { safetyStock: getS('北', '法船', 1), openingStock: 30, movements: [], areaStocks: [] }
      },
      '中': {
        '飛天': {
          safetyStock: getS('中', '飛天', 2),
          openingStock: 80,
          movements: [
            { id: 128, date: day1, warehouse: '內湖倉儲', inQty: 15, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 09:30:00.000`, createdAtMs: sampleMs - 85000000, updatedAtStr: `${day1} 09:30:00.000`, updatedAtMs: sampleMs - 85000000 },
            { id: 129, date: day1, warehouse: '北', inQty: 0, outQty: 0, transferQty: 6, diffQty: 0, diffReason: '', createdAtStr: `${day1} 11:20:00.000`, createdAtMs: sampleMs - 79000000, updatedAtStr: `${day1} 11:20:00.000`, updatedAtMs: sampleMs - 79000000 },
            { id: 130, date: day1, warehouse: '台中', inQty: 0, outQty: 10, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 15:00:00.000`, createdAtMs: sampleMs - 65000000, updatedAtStr: `${day1} 15:00:00.000`, updatedAtMs: sampleMs - 65000000 },
            { id: 131, date: day0, warehouse: '台中', inQty: 0, outQty: 8, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '生育禮盒': { safetyStock: getS('中', '生育禮盒', 2), openingStock: 40, movements: [], areaStocks: [] },
        '賀匾': {
          safetyStock: getS('中', '賀匾', 2),
          openingStock: 40,
          movements: [
            { id: 132, date: day0, warehouse: '台中清水', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '法船': { safetyStock: getS('中', '法船', 1), openingStock: 30, movements: [], areaStocks: [] }
      },
      '南': {
        '飛天': {
          safetyStock: getS('南', '飛天', 2),
          openingStock: 85,
          movements: [
            { id: 133, date: day2, warehouse: '花蓮本會', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 10:15:00.000`, createdAtMs: sampleMs - 169000000, updatedAtStr: `${day2} 10:15:00.000`, updatedAtMs: sampleMs - 169000000 },
            { id: 134, date: day2, warehouse: '台南', inQty: 0, outQty: 12, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 14:30:00.000`, createdAtMs: sampleMs - 153000000, updatedAtStr: `${day2} 14:30:00.000`, updatedAtMs: sampleMs - 153000000 },
            { id: 135, date: day1, warehouse: '高雄', inQty: 0, outQty: 8, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 15:30:00.000`, createdAtMs: sampleMs - 63000000, updatedAtStr: `${day1} 15:30:00.000`, updatedAtMs: sampleMs - 63000000 },
            { id: 136, date: day0, warehouse: '花蓮本會', inQty: 15, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 137, date: day0, warehouse: '台南', inQty: 0, outQty: 10, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ],
          areaStocks: []
        },
        '生育禮盒': { safetyStock: getS('南', '生育禮盒', 2), openingStock: 45, movements: [], areaStocks: [] },
        '賀匾': { safetyStock: getS('南', '賀匾', 2), openingStock: 35, movements: [], areaStocks: [] },
        '法船': { safetyStock: getS('南', '法船', 1), openingStock: 30, movements: [], areaStocks: [] }
      },
      '東': {
        '飛天': {
          safetyStock: getS('東', '飛天', 2),
          openingStock: 50,
          movements: [
            { id: 202, date: day1, warehouse: '東', inQty: 0, outQty: 0, transferQty: 0, diffQty: 2, diffReason: '到貨點收誤差', createdAtStr: `${day1} 16:10:00.000`, createdAtMs: sampleMs - 59000000, updatedAtStr: `${day1} 16:10:00.000`, updatedAtMs: sampleMs - 59000000 }
          ],
          areaStocks: []
        },
        '生育禮盒': { safetyStock: getS('東', '生育禮盒', 1), openingStock: 30, movements: [], areaStocks: [] },
        '賀匾': { safetyStock: getS('東', '賀匾', 1), openingStock: 25, movements: [], areaStocks: [] },
        '法船': { safetyStock: getS('東', '法船', 1), openingStock: 20, movements: [], areaStocks: [] }
      }
    };

    const sampleAreaInv = {
      '台北': {
        '飛天': {
          safetyStock: getS('台北', '飛天', 2),
          openingStock: 20,
          movements: [
            { id: 141, date: day2, warehouse: '北', inQty: 8, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 14:00:00.000`, createdAtMs: sampleMs - 155000000, updatedAtStr: `${day2} 14:00:00.000`, updatedAtMs: sampleMs - 155000000 },
            { id: 142, date: day2, warehouse: '中山和氣一', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 16:00:00.000`, createdAtMs: sampleMs - 148000000, updatedAtStr: `${day2} 16:00:00.000`, updatedAtMs: sampleMs - 148000000 },
            { id: 143, date: day0, warehouse: '北', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 144, date: day0, warehouse: '大同和氣二', inQty: 0, outQty: 3, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ]
        }
      },
      '大安': {
        '生育禮盒': {
          safetyStock: getS('大安', '生育禮盒', 2),
          openingStock: 12,
          movements: [
            { id: 145, date: day0, warehouse: '北', inQty: 8, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 146, date: day0, warehouse: '大安和氣一', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ]
        }
      },
      '台中': {
        '飛天': {
          safetyStock: getS('台中', '飛天', 2),
          openingStock: 18,
          movements: [
            { id: 147, date: day1, warehouse: '中', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 15:00:00.000`, createdAtMs: sampleMs - 65000000, updatedAtStr: `${day1} 15:00:00.000`, updatedAtMs: sampleMs - 65000000 },
            { id: 148, date: day1, warehouse: '西屯和氣一', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 16:30:00.000`, createdAtMs: sampleMs - 58000000, updatedAtStr: `${day1} 16:30:00.000`, updatedAtMs: sampleMs - 58000000 },
            { id: 149, date: day0, warehouse: '中', inQty: 8, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 150, date: day0, warehouse: '北屯和氣二', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ]
        }
      },
      '(大林)嘉義': {
        '飛天': {
          safetyStock: getS('(大林)嘉義', '飛天', 2),
          openingStock: 10,
          movements: []
        }
      },
      '台南': {
        '飛天': {
          safetyStock: getS('台南', '飛天', 2),
          openingStock: 25,
          movements: [
            { id: 151, date: day2, warehouse: '南', inQty: 12, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 14:30:00.000`, createdAtMs: sampleMs - 153000000, updatedAtStr: `${day2} 14:30:00.000`, updatedAtMs: sampleMs - 153000000 },
            { id: 152, date: day2, warehouse: '永康和氣', inQty: 0, outQty: 3, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day2} 16:15:00.000`, createdAtMs: sampleMs - 147000000, updatedAtStr: `${day2} 16:15:00.000`, updatedAtMs: sampleMs - 147000000 },
            { id: 153, date: day0, warehouse: '南', inQty: 10, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs },
            { id: 154, date: day0, warehouse: '仁德和氣', inQty: 0, outQty: 4, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: sampleTs, createdAtMs: sampleMs, updatedAtStr: sampleTs, updatedAtMs: sampleMs }
          ]
        }
      },
      '高雄': {
        '飛天': {
          safetyStock: getS('高雄', '飛天', 2),
          openingStock: 15,
          movements: [
            { id: 155, date: day1, warehouse: '南', inQty: 8, outQty: 0, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 15:30:00.000`, createdAtMs: sampleMs - 63000000, updatedAtStr: `${day1} 15:30:00.000`, updatedAtMs: sampleMs - 63000000 },
            { id: 156, date: day1, warehouse: '三民和氣二', inQty: 0, outQty: 2, transferQty: 0, diffQty: 0, diffReason: '', createdAtStr: `${day1} 17:00:00.000`, createdAtMs: sampleMs - 55000000, updatedAtStr: `${day1} 17:00:00.000`, updatedAtMs: sampleMs - 55000000 }
          ]
        }
      }
    };

    return {
      warehouses: [...warehouses],
      regionalWarehouses: [...regionalWarehouses],
      areaWarehouses: [...areaWarehouses],
      areaWarehouseRegions: { ...areaWarehouseRegions },
      goodsItems: [...goodsItems],
      diffReasons: [...diffReasons],
      inventoryDatasets: sampleInv,
      regionalInventoryDatasets: sampleRegionalInv,
      areaInventoryDatasets: sampleAreaInv,
      vendorInRecords: sampleVendorIn,
      signInRecords: sampleSignIns,
      transferOutRecords: sampleTransfers,
      diffRecords: sampleDiffs,
      counters: {
        nextVendorRecordId: sampleVendorIn.length + 1,
        nextSignInRecordId: sampleSignIns.length + 1,
        nextTransferRecordId: sampleTransfers.length + 1,
        nextDiffRecordId: sampleDiffs.length + 1,
        nextMovementId: 300
      }
    };
  };

  const resetAndApplyAllSiteDefaults = async () => {
    // 1. 清除所有舊快取
    clearAllCtaStorage();
    try {
      Object.keys(sessionStorage).forEach(k => {
        if (k.toLowerCase().startsWith('cta_') && k !== 'cta_demo_mode') {
          sessionStorage.removeItem(k);
        }
      });
    } catch (_) { }

    // 2. 並行抓取全站各模組最新預設 JSON 資料
    const readFresh = (p) => fetchJson(p);

    const [
      sharedJson,
      goodsManageJson,
      goodsMasterJson,
      remitBankJson,
      rolePermJson,
      incomeMasterJson
    ] = await Promise.all([
      readFresh('json/shared_master.json'),
      readFresh('json/goods_manage_data.json'),
      readFresh('json/goods_data.json'),
      readFresh('json/remit_bank_data.json'),
      readFresh('json/role_permissions_data.json'),
      readFresh('json/data.json')
    ]);

    // 3. 重新套用寫入全部模組預設範例資料
    // (a) 活動、聯誼金流程 & 聯誼物資流程
    await Promise.all([
      loadExpensesWorkflowState(),
      loadGoodsWorkflowState()
    ]);

    // (b) 倉庫管理員設定
    if (sharedJson && sharedJson.managersByWarehouse) {
      safeSetStorage('cta_stockmanager_state_v1', {
        managersByWarehouse: sharedJson.managersByWarehouse
      });
    }

    // (c) 人員設定
    if (sharedJson && sharedJson.crewAssignments) {
      safeSetStorage('cta_setupcrew_state_v1', {
        crewAssignments: sharedJson.crewAssignments
      });
    }

    // (d) 作業區設定
    if (sharedJson) {
      safeSetStorage('cta_setupwork_state_v1', {
        workAreas: sharedJson.workAreas || ['台北'],
        allTeams: sharedJson.allTeams || [],
        areaAssignments: sharedJson.areaAssignments || {}
      });
    }

    // (e) 作業區倉庫設定
    if (sharedJson) {
      safeSetStorage('cta_setupworkstock_state_v1', {
        relayWarehouses: sharedJson.regionalWarehouses || ['北', '中', '南', '東'],
        areaWarehousesByRelay: sharedJson.areaWarehousesByRelay || {},
        allTeams: sharedJson.allTeams || [],
        warehouseAssignments: sharedJson.warehouseAssignments || {}
      });
    }

    // (f) 安全庫存量設定
    if (sharedJson && sharedJson.safetyStocksByWarehouse) {
      safeSetStorage('cta_goodsstock_state_v1', {
        safetyStocksByWarehouse: sharedJson.safetyStocksByWarehouse
      });
    }

    // (g) 物資庫存管理（直接套用完整的預設範例總表，含近 4 天流水帳與各倉庫存）
    const defaultGoodsManageState = buildDefaultGoodsManageSampleState(sharedJson, goodsManageJson, sharedJson);
    safeSetStorage('cta_goodsmanage_state_v1', defaultGoodsManageState);

    // (h) 聯誼物資領取作業
    if (goodsMasterJson && goodsMasterJson.receiveDatasets) {
      safeSetStorage('cta_goodsreceive_state_v1', {
        receiveDatasets: goodsMasterJson.receiveDatasets
      });
    }

    // (i) 匯款帳戶設定
    if (remitBankJson && Array.isArray(remitBankJson.accounts)) {
      safeSetStorage('cta_remitbank_state_v1', {
        accounts: remitBankJson.accounts
      });
    }

    // (j) 角色權限設定
    if (rolePermJson && Array.isArray(rolePermJson.roles)) {
      safeSetStorage('cta_role_permissions_v1', {
        roles: rolePermJson.roles
      });
    }

    // (k) 資料異動（清除新流程快取，重新開啟時自動初始化最新種子資料）
    try { localStorage.removeItem('cta_member_changes_workflow_v4'); } catch (_) { }
  };

  const syncExpenseRecordAcrossWorkflow = async (heqiKey, record, stageAction = 'upsert') => {
    if (!heqiKey || !record) return;
    const state = await loadExpensesWorkflowState();
    const groupName = (heqiKey.split(' ')[0] || '').trim();

    ['expenseDatasets', 'reviewDatasets', 'remitDatasets', 'inquireDatasets'].forEach(dsKey => {
      if (!Array.isArray(state[dsKey][heqiKey])) state[dsKey][heqiKey] = [];
    });

    const matchSame = (r) =>
      (r.id != null && record.id != null && r.id === record.id) ||
      (r.id == null && record.id == null && r.name === record.name && r.type === record.type && r.applyDate === record.applyDate && Number(r.amount || 0) === Number(record.amount || 0));

    if (stageAction === 'delete') {
      ['expenseDatasets', 'reviewDatasets', 'remitDatasets', 'inquireDatasets'].forEach(dsKey => {
        state[dsKey][heqiKey] = state[dsKey][heqiKey].filter(r => !matchSame(r));
      });
      saveExpensesWorkflowState(state);
      return state;
    }

    const normalized = {
      year: record.year || '2026',
      groupName: record.groupName || groupName,
      creator: record.creator || getOperatorName(),
      activityName: record.type === '活動金' ? (record.activityName || record.name || '') : '',
      personName: record.type === '聯誼金' ? (record.personName || record.name || '') : '',
      ...record
    };

    const upsertTo = (list, itemObj) => {
      const idx = list.findIndex(matchSame);
      if (idx !== -1) list[idx] = { ...list[idx], ...itemObj };
      else list.unshift({ ...itemObj });
    };
    const removeFrom = (list) => {
      const idx = list.findIndex(matchSame);
      if (idx !== -1) list.splice(idx, 1);
    };

    if (normalized.status === '已核可') normalized.status = '待匯款';
    if (normalized.status === '已匯款') normalized.status = '已列帳';
    const st = normalized.status;
    if (st === '新申請' || st === '待修正') {
      upsertTo(state.expenseDatasets[heqiKey], normalized);
      removeFrom(state.reviewDatasets[heqiKey]);
      removeFrom(state.remitDatasets[heqiKey]);
      upsertTo(state.inquireDatasets[heqiKey], normalized);
    } else if (st === '待審核') {
      removeFrom(state.expenseDatasets[heqiKey]);
      upsertTo(state.reviewDatasets[heqiKey], normalized);
      removeFrom(state.remitDatasets[heqiKey]);
      upsertTo(state.inquireDatasets[heqiKey], normalized);
    } else if (st === '待匯款') {
      removeFrom(state.expenseDatasets[heqiKey]);
      removeFrom(state.reviewDatasets[heqiKey]);
      upsertTo(state.remitDatasets[heqiKey], normalized);
      upsertTo(state.inquireDatasets[heqiKey], normalized);
    } else if (st === '已列帳') {
      removeFrom(state.expenseDatasets[heqiKey]);
      removeFrom(state.reviewDatasets[heqiKey]);
      removeFrom(state.remitDatasets[heqiKey]);
      upsertTo(state.inquireDatasets[heqiKey], normalized);
    }

    saveExpensesWorkflowState(state);
    return state;
  };


  // ==================== 十四、共用倉庫層級三選一元件（本會 / 管理作業區 / 作業區） ====================
  const createWarehouseTierSelector = ({
    radioName,
    hqSelectId,
    regionSelectId,
    areaSelectId,
    getHqList = () => [],
    getRegionList = () => [],
    getAreaMap = () => ({}),
    onAnyChange = null
  }) => {
    const getTier = () => {
      const checked = document.querySelector(`input[name="${radioName}"]:checked`);
      return checked ? checked.value : 'hq';
    };

    const getTierLabel = (tier = getTier()) => {
      if (tier === 'hq') return '本會倉庫';
      if (tier === 'region') return '管理作業區倉庫';
      if (tier === 'area') return '作業區倉庫';
      return '';
    };

    const clearErrors = () => {
      [hqSelectId, regionSelectId, areaSelectId].forEach(fid => {
        const el = $(fid);
        if (el) el.classList.remove('highlight-error');
      });
    };

    const triggerBluePulse = (el) => {
      if (!el || el.disabled || el.classList.contains('hidden')) return;
      el.classList.remove('blue-pulse');
      void el.offsetWidth;
      el.classList.add('blue-pulse');
    };

    const syncAreaOptions = (regionFilter = '', preserveArea = false) => {
      const areaSel = $(areaSelectId);
      if (!areaSel) return;
      const prevArea = preserveArea ? areaSel.value : '';
      const hasRegion = Boolean(regionFilter);
      const areaMap = getAreaMap() || {};
      const candidates = hasRegion && Array.isArray(areaMap[regionFilter])
        ? areaMap[regionFilter]
        : [];
      const validArea = candidates.includes(prevArea) ? prevArea : '';
      areaSel.disabled = !hasRegion;
      areaSel.innerHTML = `<option value="" ${validArea ? '' : 'selected'} disabled>請選擇</option>` +
        candidates.map(a => `<option value="${escapeAttr(a)}" ${a === validArea ? 'selected' : ''}>${escapeAttr(a)}</option>`).join('');
    };

    const syncUI = (preserveValues = false) => {
      const tier = getTier();
      const hqSel = $(hqSelectId);
      const regSel = $(regionSelectId);
      const areaSel = $(areaSelectId);
      if (!hqSel || !regSel || !areaSel) return;

      clearErrors();
      if (!preserveValues) {
        hqSel.value = '';
        regSel.value = '';
        syncAreaOptions('', false);
      }

      hqSel.classList.toggle('hidden', tier !== 'hq');
      regSel.classList.toggle('hidden', tier === 'hq');
      areaSel.classList.toggle('hidden', tier !== 'area');

      if (tier === 'area') {
        syncAreaOptions(regSel.value.trim(), preserveValues);
      }

      if (!preserveValues) {
        triggerBluePulse(tier === 'hq' ? hqSel : regSel);
      }
    };

    const populate = (preserveValues = false) => {
      const hqSel = $(hqSelectId);
      const regSel = $(regionSelectId);
      if (!hqSel || !regSel) return;
      const prevHq = preserveValues ? hqSel.value : '';
      const prevReg = preserveValues ? regSel.value : '';
      const hqList = getHqList() || [];
      const regList = getRegionList() || [];

      hqSel.innerHTML = `<option value="" ${prevHq ? '' : 'selected'} disabled>請選擇</option>` +
        hqList.map(wh => `<option value="${escapeAttr(wh)}" ${wh === prevHq ? 'selected' : ''}>${escapeAttr(wh)}</option>`).join('');

      regSel.innerHTML = `<option value="" ${prevReg ? '' : 'selected'} disabled>請選擇</option>` +
        regList.map(rg => `<option value="${escapeAttr(rg)}" ${rg === prevReg ? 'selected' : ''}>${escapeAttr(rg)}</option>`).join('');

      syncUI(preserveValues);
    };

    const reset = () => {
      const defaultRadio = document.querySelector(`input[name="${radioName}"][value="hq"]`);
      if (defaultRadio) defaultRadio.checked = true;
      syncUI(false);
    };

    const setSelection = (tier, warehouse, relay = '') => {
      const targetTier = ['hq', 'region', 'area'].includes(tier) ? tier : 'hq';
      const radio = document.querySelector(`input[name="${radioName}"][value="${targetTier}"]`);
      if (radio) radio.checked = true;
      syncUI(false);
      if (targetTier === 'hq') {
        if ($(hqSelectId)) $(hqSelectId).value = warehouse || '';
      } else if (targetTier === 'region') {
        if ($(regionSelectId)) $(regionSelectId).value = warehouse || '';
      } else {
        if ($(regionSelectId)) $(regionSelectId).value = relay || '';
        syncAreaOptions(relay || '', false);
        if ($(areaSelectId)) $(areaSelectId).value = warehouse || '';
      }
      clearErrors();
    };

    const getSelection = ({ validate = false } = {}) => {
      const tier = getTier();
      const hqSel = $(hqSelectId);
      const regSel = $(regionSelectId);
      const areaSel = $(areaSelectId);
      clearErrors();

      let relay = '';
      let warehouse = '';
      let invalidEl = null;
      let errorMsg = '';

      if (tier === 'hq') {
        warehouse = hqSel ? hqSel.value.trim() : '';
        if (validate && !warehouse) {
          if (hqSel) hqSel.classList.add('highlight-error');
          invalidEl = hqSel;
          errorMsg = '請先選擇「本會倉庫」！';
        }
      } else if (tier === 'region') {
        warehouse = regSel ? regSel.value.trim() : '';
        if (validate && !warehouse) {
          if (regSel) regSel.classList.add('highlight-error');
          invalidEl = regSel;
          errorMsg = '請先選擇「管理作業區倉庫」！';
        }
      } else {
        relay = regSel ? regSel.value.trim() : '';
        warehouse = areaSel ? areaSel.value.trim() : '';
        if (validate) {
          if (!relay) {
            if (regSel) regSel.classList.add('highlight-error');
            invalidEl = regSel;
            errorMsg = '請先選擇「管理作業區倉庫」，再選擇「作業區倉庫」！';
          } else if (!warehouse) {
            if (areaSel) areaSel.classList.add('highlight-error');
            invalidEl = areaSel;
            errorMsg = '請先選擇「作業區倉庫」！';
          }
        }
      }

      return { tier, tierLabel: getTierLabel(tier), relay, warehouse, invalidEl, errorMsg };
    };

    document.querySelectorAll(`input[name="${radioName}"]`).forEach(radio => {
      radio.addEventListener('change', () => {
        syncUI(false);
        if (typeof onAnyChange === 'function') onAnyChange('tier');
      });
    });

    [hqSelectId, regionSelectId, areaSelectId].forEach(fid => {
      const el = $(fid);
      if (el) {
        el.addEventListener('animationend', () => el.classList.remove('blue-pulse'));
      }
    });

    if ($(hqSelectId)) {
      $(hqSelectId).addEventListener('change', () => {
        clearErrors();
        if (typeof onAnyChange === 'function') onAnyChange('hq');
      });
    }
    if ($(regionSelectId)) {
      $(regionSelectId).addEventListener('change', (e) => {
        clearErrors();
        if (getTier() === 'area') {
          syncAreaOptions(e.currentTarget.value.trim(), false);
          triggerBluePulse($(areaSelectId));
        }
        if (typeof onAnyChange === 'function') onAnyChange('region');
      });
    }
    if ($(areaSelectId)) {
      $(areaSelectId).addEventListener('change', () => {
        clearErrors();
        if (typeof onAnyChange === 'function') onAnyChange('area');
      });
    }

    return {
      getTier,
      getTierLabel,
      clearErrors,
      syncAreaOptions,
      syncUI,
      populate,
      reset,
      setSelection,
      getSelection
    };
  };

  // ==================== 十五、共用表格多欄位排序工具 ====================
  const createTableSorter = ({
    numericKeys = ['inQty', 'outQty', 'diffQty', 'receiveQty', 'transferQty', 'stockQty'],
    fixedOrderMap = {}
  } = {}) => {
    const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });
    const numSet = new Set(numericKeys);

    const sortRows = (rows, sortState, fallbackDateDesc = false) => {
      const list = Array.isArray(rows) ? [...rows] : [];
      const { key, dir } = sortState || {};
      if (!key || !dir) return list;
      const factor = dir === 'asc' ? 1 : -1;
      const fixedList = Array.isArray(fixedOrderMap[key]) ? fixedOrderMap[key] : null;

      return list.sort((a, b) => {
        let cmp = 0;
        if (numSet.has(key)) {
          cmp = Number(a[key] || 0) - Number(b[key] || 0);
        } else if (key === 'date') {
          cmp = String(a.date || '').localeCompare(String(b.date || ''));
          if (cmp === 0) cmp = getRecordTimeMs(a) - getRecordTimeMs(b);
        } else {
          const sa = String(a[key] || '').trim();
          const sb = String(b[key] || '').trim();
          if (!sa && !sb) {
            cmp = 0;
          } else if (!sa) {
            return 1;
          } else if (!sb) {
            return -1;
          } else if (fixedList) {
            const ia = fixedList.indexOf(sa);
            const ib = fixedList.indexOf(sb);
            cmp = (ia !== -1 && ib !== -1) ? (ia - ib) : strokeCollator.compare(sa, sb);
          } else {
            cmp = strokeCollator.compare(sa, sb);
          }
        }
        if (cmp !== 0) return cmp * factor;
        if (fallbackDateDesc && key !== 'date') {
          const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
          if (dateCmp !== 0) return dateCmp;
          const msCmp = getRecordTimeMs(b) - getRecordTimeMs(a);
          if (msCmp !== 0) return msCmp;
        }
        if (fallbackDateDesc) return Number(b.id || 0) - Number(a.id || 0);
        return 0;
      });
    };

    const buildSortableTh = (label, sortKey, currentState, extraClass = '') => {
      const isActive = currentState && currentState.key === sortKey && Boolean(currentState.dir);
      const dir = isActive ? currentState.dir : '';
      const icon = dir === 'asc' ? '▲' : (dir === 'desc' ? '▼' : '⇅');
      const ariaSort = dir === 'asc' ? 'ascending' : (dir === 'desc' ? 'descending' : 'none');
      const cls = [extraClass, 'sortable', isActive ? 'is-sorted' : ''].filter(Boolean).join(' ');
      return `<th class="${cls}" data-sort="${sortKey}" aria-sort="${ariaSort}" title="點擊排序">${label}<span class="sort-icon" aria-hidden="true">${icon}</span></th>`;
    };

    const cycleSortState = (currentState, clickedKey, customNumKeys = null) => {
      if (clickedKey === 'date') {
        return {
          key: 'date',
          dir: (currentState.key === 'date' && currentState.dir === 'desc') ? 'asc' : 'desc'
        };
      }
      const isNumeric = Array.isArray(customNumKeys) ? customNumKeys.includes(clickedKey) : numSet.has(clickedKey);
      const firstDir = isNumeric ? 'desc' : 'asc';
      const secondDir = isNumeric ? 'asc' : 'desc';
      if (currentState.key !== clickedKey) return { key: clickedKey, dir: firstDir };
      if (currentState.dir === firstDir) return { key: clickedKey, dir: secondDir };
      return { key: 'date', dir: 'desc' };
    };

    return { sortRows, buildSortableTh, cycleSortState };
  };


  // ==================== 十六、共用明細彈窗模板（活動／聯誼金 & 會員繳款明細） ====================
  const buildExpenseDetailHtml = (record, {
    groupName = '',
    groupCode = '',
    defaultStatus = '待審核',
    extraTopGridHtml = ''
  } = {}) => {
    if (!record) return '';
    const isActivity = record.type === '活動金';
    const itemsRowsHtml = (record.items || []).map((it, idx) => `
      <tr>
        <td class="center">${idx + 1}</td>
        <td>${escapeHtml(it.name)}</td>
        <td class="num-col">${money(it.amount)}</td>
      </tr>
    `).join('') || `<tr><td colspan="3" class="empty">無品項細項資料</td></tr>`;

    const specificHtml = isActivity
      ? `
        <div class="claim-grid-4">
          <div class="claim-field">
            <label>組別名稱</label>
            <input type="text" class="claim-control" value="${escapeAttr(groupName)}" readonly>
          </div>
          <div class="claim-field">
            <label>組別代碼</label>
            <input type="text" class="claim-control" value="${escapeAttr(groupCode)}" readonly>
          </div>
          <div class="claim-field">
            <label>活動別</label>
            <input type="text" class="claim-control" value="${escapeAttr(record.activityName || record.name || '')}" readonly>
          </div>
          <div class="claim-field">
            <label>活動日期</label>
            <input type="text" class="claim-control" value="${escapeAttr(record.activityDate || record.applyDate || '')}" readonly>
          </div>
        </div>
        <div class="table-scroll">
          <table class="detail-table" id="claim-items-table">
            <thead>
              <tr>
                <th class="center u-s-f7882570">序</th>
                <th>品項名稱</th>
                <th class="num-col">金額</th>
              </tr>
            </thead>
            <tbody>${itemsRowsHtml}</tbody>
          </table>
        </div>
      `
      : `
        <div class="fellowship-lookup-row">
          <div class="claim-field">
            <label>委員號</label>
            <input type="text" class="claim-control" value="${escapeAttr(record.member || '—')}" readonly>
          </div>
          <div class="claim-field">
            <label>慈誠號</label>
            <input type="text" class="claim-control" value="${escapeAttr(record.charity || '—')}" readonly>
          </div>
        </div>
        <div class="claim-grid-6 u-s-1015cafb u-s-1e5e8376">
          <div class="claim-field">
            <label>姓名</label>
            <input type="text" class="claim-control" value="${escapeAttr(record.personName || record.name || '')}" readonly>
          </div>
          <div class="claim-field">
            <label>法號</label>
            <input type="text" class="claim-control" value="${escapeAttr(record.dharmaName || '—')}" readonly>
          </div>
          <div class="claim-field">
            <label>組別名稱</label>
            <input type="text" class="claim-control" value="${escapeAttr(groupName)}" readonly>
          </div>
          <div class="claim-field">
            <label>組別代碼</label>
            <input type="text" class="claim-control" value="${escapeAttr(groupCode)}" readonly>
          </div>
          <div class="claim-field">
            <label>項目</label>
            <input type="text" class="claim-control" value="${escapeAttr(record.fellowshipItem || '—')}" readonly>
          </div>
          <div class="claim-field">
            <label>與申請人關係</label>
            <input type="text" class="claim-control" value="${escapeAttr(record.relation || '—')}" readonly>
          </div>
        </div>
      `;

    const safeRemark = escapeAttr(record.remark || '');
    return `
      <div class="claim-category-bar">
        <span class="claim-category-label">支出類別：</span>
        <div class="choice claim-category-choice u-s-8a6cbcdf">
          <label class="is-disabled"><input type="radio" name="detail-claim-category-${escapeAttr(String(record.id || '0'))}" value="活動金" ${isActivity ? 'checked' : ''} disabled>活動金</label>
          <label class="is-disabled"><input type="radio" name="detail-claim-category-${escapeAttr(String(record.id || '0'))}" value="聯誼金" ${!isActivity ? 'checked' : ''} disabled>聯誼金</label>
        </div>
      </div>
      <div class="claim-grid-6">
        <div class="claim-field">
          <label>作業日期</label>
          <input type="text" class="claim-control" value="${escapeAttr(record.processDate || '—')}" readonly>
        </div>
        <div class="claim-field">
          <label>填表人</label>
          <input type="text" class="claim-control" value="${escapeAttr(record.creator || getOperatorName())}" readonly>
        </div>
        <div class="claim-field">
          <label>目前狀態</label>
          <input type="text" class="claim-control" value="${escapeAttr(record.status || defaultStatus)}" readonly>
        </div>
        <div class="claim-field">
          <label>申請日</label>
          <input type="text" class="claim-control" value="${escapeAttr(record.applyDate || '—')}" readonly>
        </div>
        <div class="claim-field">
          <label>金額</label>
          <input type="text" class="claim-control num-col" value="${money(record.amount)}" readonly>
        </div>
        <div class="claim-field">
          <label>單據 / 張</label>
          <input type="text" class="claim-control" value="${record.receiptCount != null ? record.receiptCount : 0}" readonly>
        </div>
      </div>
      <div class="claim-field u-s-96ff2721 u-s-ad055b80">
        <label>備註</label>
        <input type="text" class="claim-control" value="${safeRemark || '無備註內容'}" readonly>
      </div>
      ${specificHtml}
      ${extraTopGridHtml}
    `;
  };

  const buildMemberDetailHtml = (member, {
    year = '2026',
    heqiName = '',
    unitLabel = '',
    heqiFieldLabel = '和氣名稱',
    unitFieldLabel = '組別名稱',
    subheaderHtml = '',
    remarkEditable = false
  } = {}) => {
    const payments = Array.isArray(member && member.payments) ? member.payments : [];
    const sortedPaymentsHtml = [...payments]
      .sort((a, b) => Number(b.month) - Number(a.month))
      .map(p => `<tr>
        <td>${escapeHtml(p.month)} 月</td>
        <td class="pay-date-cell">${escapeHtml(p.date || '')}</td>
        <td class="pay-date-cell">${escapeHtml(p.settleDate || '')}</td>
        <td class="pay-date-cell">${escapeHtml(p.ledgerDate || '')}</td>
        <td class="num-col">${money(p.amount)}</td>
      </tr>`)
      .join('') || '<tr><td colspan="5" class="empty u-s-c8537b5c">目前尚無繳款紀錄</td></tr>';

    const safeRemark = escapeAttr((member && member.remark) || '');
    const remarkInputHtml = remarkEditable
      ? `<input type="text" id="remark-input" class="remark-input" placeholder="請輸入備註內容..." value="${safeRemark}">`
      : `<input type="text" class="remark-input" disabled placeholder="無備註內容" value="${safeRemark}">`;

    return `
      <div class="member-section-title">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4a6b9c" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
        基本資料
      </div>
      ${(() => {
        const isFemale = member && (member.gender === '女' || member.unitType === '組' || (!member.charity && Boolean(member.member)));
        const genderDisplay = (member && member.gender) || (isFemale ? '女' : '男');
        const selfCodes = [member && member.member, isFemale ? '' : (member && member.charity)]
          .map(v => String(v || '').trim())
          .filter(Boolean)
          .join(' / ') || '—';
        const hasSpouse = Boolean(member && member.spouseName && member.spouseName !== '—');
        const spouseCodesDisplay = hasSpouse
          ? ((member && member.spouseId && member.spouseId !== '—' ? member.spouseId : (member && member.member ? member.member : '—')))
          : '—';
        return `
      <div class="detail-grid member-info-grid">
        <div class="member-info-card"><small>受證年度</small><div class="member-info-val">${escapeHtml((member && member.certYear) || '2010')}</div></div>
        <div class="member-info-card"><small>${escapeHtml(heqiFieldLabel)}</small><div class="member-info-val">${escapeHtml(heqiName)}</div></div>
        <div class="detail-grid-span-2 member-info-card"><small>${escapeHtml(unitFieldLabel)}</small><div class="member-info-val">${escapeHtml(unitLabel)}</div></div>

        <div class="member-info-card"><small>委員 / 慈誠號</small><div class="member-info-val">${escapeHtml(selfCodes)}</div></div>
        <div class="member-info-card"><small>姓名（性別）</small><div class="member-info-val">${escapeHtml((member && member.name) || '—')}（${escapeHtml(genderDisplay)}）</div></div>
        <div class="member-info-card"><small>法號</small><div class="member-info-val">${escapeHtml((member && member.dharmaName) || '—')}</div></div>
        <div class="member-info-card"><small>存歿</small><div class="member-info-val">${escapeHtml((member && member.alive) || '存')}</div></div>

        <div class="member-info-card"><small>配偶委員 / 慈誠號</small><div class="member-info-val">${escapeHtml(spouseCodesDisplay)}</div></div>
        <div class="member-info-card"><small>配偶姓名</small><div class="member-info-val">${escapeHtml(hasSpouse ? member.spouseName : '—')}</div></div>
        <div class="member-info-card"><small>配偶法號</small><div class="member-info-val">${escapeHtml(hasSpouse ? (member.spouseDharma || '—') : '—')}</div></div>
        <div class="member-info-card"><small>配偶存歿</small><div class="member-info-val">${escapeHtml(hasSpouse ? (member.spouseAlive || '—') : '—')}</div></div>
      </div>`;
      })()}

      <div class="u-s-ad055b80">
        <label class="u-s-137275e7">備註：</label>
        ${remarkInputHtml}
      </div>

      <div>
        <div class="member-section-title has-toolbar">
          <div class="u-s-597f459d">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5a4291" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
            ${escapeHtml(year)} 年繳款明細
          </div>
          ${subheaderHtml}
        </div>
        <div class="table-scroll u-s-fd9b23d1">
          <table class="detail-table member-payments-table">
            <thead>
              <tr>
                <th>繳款月份</th>
                <th>作業日</th>
                <th>結帳日</th>
                <th>列帳日</th>
                <th class="num-col">金額</th>
              </tr>
            </thead>
            <tbody>${sortedPaymentsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  };


  const setBreadcrumbSubPath = (baseLabel, subLabel = '') => {
    const crumb = $('page-crumb') || document.querySelector('nav.crumb');
    if (!crumb) return;
    // Remove any previously injected dynamic sub-crumb nodes
    crumb.querySelectorAll('.dynamic-crumb-part').forEach(el => el.remove());

    let currentStrong = $('crumb-current') || crumb.querySelector('strong:last-of-type');
    if (!currentStrong) return;

    if (!subLabel) {
      currentStrong.textContent = baseLabel;
      return;
    }

    // Replace currentStrong with: <span>baseLabel</span> <span class="sep">/</span> <strong id="crumb-current">subLabel</strong>
    const baseSpan = document.createElement('span');
    baseSpan.className = 'dynamic-crumb-part';
    baseSpan.textContent = baseLabel;

    const sepSpan = document.createElement('span');
    sepSpan.className = 'sep dynamic-crumb-part';
    sepSpan.textContent = '/';

    crumb.insertBefore(baseSpan, currentStrong);
    crumb.insertBefore(sepSpan, currentStrong);
    currentStrong.textContent = subLabel;
  };


  document.addEventListener('DOMContentLoaded', () => {
    const yrEl = $('current-year-display');
    if (yrEl) {
      const curYear = String(new Date().getFullYear());
      if (yrEl.tagName === 'SELECT') {
        yrEl.innerHTML = `<option value="${curYear}" selected>${curYear}</option>`;
      }
      yrEl.value = curYear;
    }
  });

  const getExportTimestamp = (dateObj = new Date()) => {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}${pad2(d.getHours())}${pad2(d.getMinutes())}`;
  };

  const normalizeXieliName = (val) => String(val || '').trim().replace(/\s*\((?:隊|組)\)\s*$/, '');

  const mergeIncomeDatasets = (primaryList, inquireList) => {
    const result = [];
    const primaryHeqiUnitSet = new Set();

    const makeHeqiUnitKey = (year, heqi, unit) =>
      `${String(year || '2026').trim()}|${String(heqi || '').trim()}|${String(unit || '組').trim() === '隊' ? '隊' : '組'}`;

    (Array.isArray(primaryList) ? primaryList : []).forEach(ds => {
      if (!ds || typeof ds !== 'object') return;
      const unit = String(ds.unit || '組').trim() === '隊' ? '隊' : '組';
      const cloned = {
        ...ds,
        unit,
        rows: Array.isArray(ds.rows) ? ds.rows.map(r => ({
          ...r,
          payments: Array.isArray(r.payments) ? r.payments.map(p => ({ ...p })) : []
        })) : []
      };
      primaryHeqiUnitSet.add(makeHeqiUnitKey(cloned.year, cloned.heqi, unit));
      result.push(cloned);
    });

    (Array.isArray(inquireList) ? inquireList : []).forEach(ds => {
      if (!ds || typeof ds !== 'object') return;
      const unit = String(ds.unitType || ds.unit || '組').trim() === '隊' ? '隊' : '組';
      const huKey = makeHeqiUnitKey(ds.year, ds.heqi, unit);
      if (primaryHeqiUnitSet.has(huKey)) return;

      const members = Array.isArray(ds.members) ? ds.members : (Array.isArray(ds.rows) ? ds.rows : []);
      result.push({
        year: String(ds.year || '2026'),
        heqi: String(ds.heqi || '').trim(),
        xieli: normalizeXieliName(ds.xieli),
        unit,
        rows: members.map(r => ({
          ...r,
          payments: Array.isArray(r.payments) ? r.payments.map(p => ({ ...p })) : []
        }))
      });
    });

    return result;
  };

  const buildHeqiMappings = (sharedMaster = {}) => {
    const heqiToCodeMap = new Map([
      ['三民和氣一', 'KHH01'],
      ['三民和氣二', 'KHH02'],
      ['永康和氣', 'ETE04'],
      ['仁德和氣', 'ETE05']
    ]);
    const codeToHeqiMap = new Map();

    const allTeams = Array.isArray(sharedMaster && sharedMaster.allTeams) ? sharedMaster.allTeams : [];
    allTeams.forEach(t => {
      if (t && t.code && t.name) {
        heqiToCodeMap.set(String(t.name).trim(), String(t.code).trim());
        codeToHeqiMap.set(String(t.code).trim(), String(t.name).trim());
      }
    });

    heqiToCodeMap.forEach((code, name) => {
      if (!codeToHeqiMap.has(code)) codeToHeqiMap.set(code, name);
    });

    return { heqiToCodeMap, codeToHeqiMap };
  };

  const autoInitFilterSelectWidths = () => {
    document.querySelectorAll('.filters select').forEach(sel => {
      if (sel.dataset.autoWidthBound === '1') return;
      sel.dataset.autoWidthBound = '1';
      const minW = 128;
      const sync = bindSelectAutoWidth(sel.id || sel, { minWidth: minW, extraPadding: 80 });
      sel._syncAutoWidth = sync;
      // Also observe programmatic .value changes via reset/query buttons without firing fake 'change' events
      const formPanel = sel.closest('.filters');
      if (formPanel) {
        formPanel.querySelectorAll('button').forEach(btn => {
          if (!btn.dataset.syncSelectBound) {
            btn.dataset.syncSelectBound = '1';
            btn.addEventListener('click', () => {
              setTimeout(() => {
                formPanel.querySelectorAll('select').forEach(s => {
                  if (typeof s._syncAutoWidth === 'function') s._syncAutoWidth();
                });
              }, 0);
            });
          }
        });
      }
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInitFilterSelectWidths);
  } else {
    autoInitFilterSelectWidths();
  }

  // ==================== 二十一、全站「總人數（含...）」標題統一精簡為「總人數」 ====================
  const normalizeAllHeadcountLabels = (root = document.body) => {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue && /總人數[（(]含[^）)]*[）)]/.test(n.nodeValue)) {
        n.nodeValue = n.nodeValue.replace(/總人數[（(]含[^）)]*[）)]/g, '總人數');
      }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => normalizeAllHeadcountLabels(document.body));
  } else {
    normalizeAllHeadcountLabels(document.body);
  }

  // ==================== 十七、四大收入報表共用邏輯 (ReportHelper) ====================
  const REPORT_QUARTER_ORDER = ['Q1', 'Q2', 'Q3', 'Q4'];
  const REPORT_QUARTER_META = {
    Q1: { label: '第一季 03/31', quarterLabel: '第一季', suffix: '03-31', quarterNum: 1, months: [1, 2, 3] },
    Q2: { label: '第二季 06/30', quarterLabel: '第二季', suffix: '06-30', quarterNum: 2, months: [4, 5, 6] },
    Q3: { label: '第三季 09/30', quarterLabel: '第三季', suffix: '09-30', quarterNum: 3, months: [7, 8, 9] },
    Q4: { label: '第四季 12/31', quarterLabel: '第四季', suffix: '12-31', quarterNum: 4, months: [10, 11, 12] }
  };

  const getCurrentQuarterKey = () => {
    const m = new Date().getMonth() + 1;
    if (m <= 3) return 'Q1';
    if (m <= 6) return 'Q2';
    if (m <= 9) return 'Q3';
    return 'Q4';
  };

  const pickNearestQuarterKey = (availableQuarters) => {
    if (!Array.isArray(availableQuarters) || availableQuarters.length === 0) return '';
    const curKey = getCurrentQuarterKey();
    if (availableQuarters.includes(curKey)) return curKey;
    const curIdx = REPORT_QUARTER_ORDER.indexOf(curKey);
    let best = availableQuarters[0];
    let bestDiff = 99;
    availableQuarters.forEach(q => {
      const diff = Math.abs(REPORT_QUARTER_ORDER.indexOf(q) - curIdx);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = q;
      }
    });
    return best;
  };

  const formatSettleDateTitle = (year, quarterKey) => {
    const y = String(year || '2026').trim();
    const meta = REPORT_QUARTER_META[quarterKey] || REPORT_QUARTER_META.Q4;
    return `${y}年 ${meta.quarterLabel}`;
  };

  const computeQuarterSettleDate = (dateStr, fallbackYear = getCurrentYear()) => {
    const raw = String(dateStr || getTodayDates().slash).trim().replace(/-/g, '/');
    const pts = raw.split('/');
    const y = pts[0] || String(fallbackYear || getCurrentYear());
    const m = Number(pts[1] || 1);
    if (m <= 3) return `${y}/03/31`;
    if (m <= 6) return `${y}/06/30`;
    if (m <= 9) return `${y}/09/30`;
    return `${y}/12/31`;
  };

  const resolveSettleQuarterMonth = (p) => {
    const rawDate = String((p && (p.settleDate || p.date)) || '').trim().replace(/-/g, '/');
    if (rawDate) {
      const pts = rawDate.split('/');
      if (pts.length >= 2) {
        const dm = Number(pts[1] || 0);
        if (dm >= 1 && dm <= 12) return dm;
      }
    }
    return Number((p && p.month) || 0);
  };

  const getPaymentsInQuarter = (memberObj, quarterKey, listedOnly = false) => {
    const meta = REPORT_QUARTER_META[quarterKey] || REPORT_QUARTER_META.Q4;
    const allowedMonths = new Set(meta.months);
    const payments = Array.isArray(memberObj && memberObj.payments) ? memberObj.payments : [];
    return payments.filter(p => {
      const m = resolveSettleQuarterMonth(p);
      if (!allowedMonths.has(m) || Number(p.amount || 0) <= 0) return false;
      return listedOnly ? Boolean(String(p.ledgerDate || '').trim()) : true;
    });
  };

  const datasetHasPaidInQuarter = (ds, quarterKey) => {
    const rows = Array.isArray(ds && ds.rows) ? ds.rows : [];
    return rows.some(r => getPaymentsInQuarter(r, quarterKey).length > 0);
  };

  const formatRatio = (paid, total) => (
    total > 0 ? `${((paid / total) * 100).toFixed(2)}%` : '0.00%'
  );

  const getEffectiveAreaAssignments = (setupWorkData = {}) => {
    let assignments = (setupWorkData && setupWorkData.areaAssignments && typeof setupWorkData.areaAssignments === 'object')
      ? JSON.parse(JSON.stringify(setupWorkData.areaAssignments))
      : {};
    let hasStored = false;
    try {
      const raw = localStorage.getItem('cta_setupwork_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.areaAssignments && typeof parsed.areaAssignments === 'object') {
          assignments = JSON.parse(JSON.stringify(parsed.areaAssignments));
          hasStored = true;
        }
      }
    } catch (_) { }

    if (!Array.isArray(assignments['高雄'])) assignments['高雄'] = [];
    ['KHH01', 'KHH02'].forEach(c => {
      if (!assignments['高雄'].includes(c)) assignments['高雄'].unshift(c);
    });
    if (!Array.isArray(assignments['台南'])) assignments['台南'] = [];
    if (!assignments['台南'].includes('ETE04')) assignments['台南'].unshift('ETE04');

    return assignments;
  };

  const populateScopeDropdowns = ({ areaSel, regSel, sharedMaster = {}, syncAreaWidth = () => { }, syncRegionWidth = () => { } }) => {
    const areaByRelay = (sharedMaster && sharedMaster.areaWarehousesByRelay && typeof sharedMaster.areaWarehousesByRelay === 'object')
      ? sharedMaster.areaWarehousesByRelay
      : {
        '北': ['台北', '大安', '蘆洲'],
        '中': ['台中'],
        '南': ['(大林)嘉義', '台南', '高雄', '屏東'],
        '東': ['職志', '玉里', '花蓮', '宜蘭', '台東', '澎湖']
      };
    const regions = Array.isArray(sharedMaster.regionalWarehouses) && sharedMaster.regionalWarehouses.length > 0
      ? sharedMaster.regionalWarehouses
      : ['北', '中', '南', '東'];

    const allAreas = [];
    regions.forEach(rg => {
      (areaByRelay[rg] || []).forEach(a => {
        if (!allAreas.includes(a)) allAreas.push(a);
      });
    });

    if (areaSel) {
      areaSel.innerHTML = `<option value="" selected>請選擇</option>` +
        allAreas.map(a => `<option value="${escapeAttr(a)}">${escapeAttr(a)}</option>`).join('');
    }
    if (regSel) {
      regSel.innerHTML = `<option value="" selected>請選擇</option>` +
        regions.map(r => `<option value="${escapeAttr(r)}">${escapeAttr(r)}</option>`).join('');
    }
    syncAreaWidth();
    syncRegionWidth();
  };

  const syncQuarterDropdownOptions = ({ yearSel, quarterSel, allDatasetList = [], preserveSelection = true, syncQuarterWidth = () => { } }) => {
    const year = yearSel.value.trim();
    const prevQuarter = preserveSelection ? quarterSel.value.trim() : '';
    const yearDatasets = allDatasetList.filter(ds => String(ds.year || '2026') === year);

    let availableQuarters = REPORT_QUARTER_ORDER.filter(qKey =>
      yearDatasets.some(ds => datasetHasPaidInQuarter(ds, qKey))
    );
    if (availableQuarters.length === 0) availableQuarters = [...REPORT_QUARTER_ORDER];

    const validQuarter = (preserveSelection && availableQuarters.includes(prevQuarter))
      ? prevQuarter
      : pickNearestQuarterKey(availableQuarters);

    quarterSel.innerHTML = `<option value="" ${validQuarter ? '' : 'selected'} disabled>請選擇</option>` +
      availableQuarters.map(qKey => `<option value="${qKey}" ${qKey === validQuarter ? 'selected' : ''}>${REPORT_QUARTER_META[qKey].label}</option>`).join('');

    syncQuarterWidth();
  };

  const REGION_ORDER_LIST = ['北', '中', '南', '東'];
  const AREA_TO_REGION_MAP = {
    '台北': '北', '大安': '北', '蘆洲': '北',
    '台中': '中',
    '(大林)嘉義': '南', '嘉義': '南', '大林': '南', '台南': '南', '高雄': '南', '屏東': '南',
    '職志': '東', '玉里': '東', '花蓮': '東', '宜蘭': '東', '台東': '東', '澎湖': '東'
  };

  const getRegionRankForHeqi = (heqiName, sharedMaster = null) => {
    const clean = cleanTrim(heqiName);
    if (!clean) return 99;
    if (sharedMaster && sharedMaster.areaAssignments && sharedMaster.areaWarehousesByRelay) {
      const code = window.CTA.getHeqiCode ? window.CTA.getHeqiCode(clean, sharedMaster) : '';
      if (code) {
        for (const [aName, codes] of Object.entries(sharedMaster.areaAssignments)) {
          if (Array.isArray(codes) && codes.includes(code)) {
            const rg = AREA_TO_REGION_MAP[aName];
            if (rg) return REGION_ORDER_LIST.indexOf(rg);
          }
        }
      }
    }
    const areaName = resolveAreaByHeqi(clean);
    const rg = AREA_TO_REGION_MAP[areaName] || '南';
    const idx = REGION_ORDER_LIST.indexOf(rg);
    return idx === -1 ? 99 : idx;
  };

  const compareHeqiByRegionAndStroke = (a, b, sharedMaster = null) => {
    const strokeCol = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });
    const nameA = cleanTrim(typeof a === 'object' && a ? (a.name || a.heqiName || a.heqi || '') : a);
    const nameB = cleanTrim(typeof b === 'object' && b ? (b.name || b.heqiName || b.heqi || '') : b);
    const rA = getRegionRankForHeqi(nameA, sharedMaster);
    const rB = getRegionRankForHeqi(nameB, sharedMaster);
    if (rA !== rB) return rA - rB;
    return strokeCol.compare(nameA, nameB);
  };

  const getHeqiFormStatus = (year, heqi, baseIncomeMasterJson = null, allDatasetList = []) => {
    const yStr = String(year || '2026').trim();
    const hStr = cleanTrim(heqi);
    if (!hStr) return '草稿中';
    const yh = `${yStr}|${hStr}`;
    try {
      const rawM = localStorage.getItem('cta_income_master_state_v1');
      if (rawM) {
        const parsedM = JSON.parse(rawM) || {};
        if (parsedM[yh] && parsedM[yh].status) {
          return cleanTrim(parsedM[yh].status);
        }
      }
    } catch (_) { }

    const revList = (baseIncomeMasterJson && baseIncomeMasterJson.reviewData && Array.isArray(baseIncomeMasterJson.reviewData.heqiList))
      ? baseIncomeMasterJson.reviewData.heqiList
      : [];
    const revItem = revList.find(it => String(it.year || '2026').trim() === yStr && cleanTrim(it.name) === hStr);
    if (revItem && revItem.statusText) {
      return cleanTrim(revItem.statusText);
    }

    const matchedDs = (Array.isArray(allDatasetList) ? allDatasetList : []).filter(ds =>
      String(ds.year || '2026').trim() === yStr && cleanTrim(ds.heqi) === hStr
    );
    if (matchedDs.some(ds => Boolean(ds.submitted))) return '待審核';
    if (matchedDs.some(ds => Boolean(ds.rejected))) return '待修正';
    return '草稿中';
  };

  const syncHeqiReportFilterOptions = ({
    yearSel, quarterSel, heqiSel, allDatasetList = [],
    preserveSelection = true, syncQuarterWidth = () => { }, syncHeqiWidth = () => { }
  }) => {
    const prevHeqi = preserveSelection ? heqiSel.value.trim() : '';
    const heqiSet = new Set(['三民和氣二', '三民和氣一']);
    allDatasetList.forEach(ds => {
      if (ds.heqi) heqiSet.add(String(ds.heqi).trim());
    });
    const allHeqis = Array.from(heqiSet).sort((a, b) => compareHeqiByRegionAndStroke(a, b));
    const validHeqi = allHeqis.includes(prevHeqi) ? prevHeqi : '';

    heqiSel.innerHTML = `<option value="" ${validHeqi ? '' : 'selected'} disabled>請選擇</option>` +
      allHeqis.map(h => `<option value="${escapeAttr(h)}" ${h === validHeqi ? 'selected' : ''}>${escapeAttr(h)}</option>`).join('');

    syncQuarterDropdownOptions({ yearSel, quarterSel, allDatasetList, preserveSelection, syncQuarterWidth });
    syncHeqiWidth();
  };

  const resolveGroupedAreas = ({ area, region, sharedMaster = {}, setupWorkData = {}, codeToHeqiMap = new Map() }) => {
    const areaAssignments = getEffectiveAreaAssignments(setupWorkData);
    const areaByRelay = (sharedMaster && sharedMaster.areaWarehousesByRelay) || {};

    let targetAreas = [];
    if (area) targetAreas = [area];
    else if (region) targetAreas = Array.isArray(areaByRelay[region]) ? [...areaByRelay[region]] : [];

    const groups = [];
    const seenCodes = new Set();

    targetAreas.forEach(aName => {
      const codes = Array.isArray(areaAssignments[aName]) ? areaAssignments[aName] : [];
      const heqis = [];
      codes.forEach(code => {
        const cleanCode = String(code || '').trim();
        if (!cleanCode || seenCodes.has(cleanCode)) return;
        seenCodes.add(cleanCode);
        const heqiName = codeToHeqiMap.get(cleanCode) || cleanCode;
        heqis.push({ code: cleanCode, name: heqiName });
      });
      if (heqis.length > 0) {
        heqis.sort((a, b) => compareHeqiByRegionAndStroke(a.name, b.name, sharedMaster));
        groups.push({ areaName: aName, heqis });
      }
    });

    return groups;
  };

  const ReportHelper = {
    QUARTER_ORDER: REPORT_QUARTER_ORDER,
    QUARTER_META: REPORT_QUARTER_META,
    getCurrentQuarterKey,
    pickNearestQuarterKey,
    formatSettleDateTitle,
    computeQuarterSettleDate,
    getPaymentsInQuarter,
    datasetHasPaidInQuarter,
    formatRatio,
    getEffectiveAreaAssignments,
    populateScopeDropdowns,
    syncQuarterDropdownOptions,
    syncHeqiReportFilterOptions,
    resolveGroupedAreas,
    compareHeqiByRegionAndStroke,
    getHeqiFormStatus
  };

  // ==================== 十八、全站統一資料存取與 API 轉接層 (DataStore) ====================
  const requestApiOrStorage = async ({
    endpoint = '',
    method = 'POST',
    payload = {},
    saveLocal = null
  }) => {
    const localSnapshot = typeof saveLocal === 'function' ? saveLocal() : null;
    if (!CONFIG.enableApi || !endpoint) {
      return { ok: true, mode: 'local-storage', data: localSnapshot };
    }
    const baseUrl = String(CONFIG.apiBaseUrl || '/api').replace(/\/$/, '');
    const url = endpoint.startsWith('http') || endpoint.startsWith('/') ? endpoint : `${baseUrl}/${endpoint}`;
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(payload)
      });
      if (res && res.ok) {
        const data = await res.json().catch(() => null);
        return { ok: true, mode: 'api', data };
      }
      return { ok: false, mode: 'api', status: res ? res.status : 0, data: localSnapshot };
    } catch (err) {
      console.warn(`API [${url}] 連線失敗，已自動降級為本地暫存模式：`, err);
      return { ok: true, mode: 'local-storage-fallback', data: localSnapshot, error: err };
    }
  };

  const createDataStore = ({ storageKey, jsonPaths = [], apiEndpoint = '', normalize = (x) => x }) => {
    const load = async (forceRemote = false) => {
      if (!forceRemote && storageKey) {
        try {
          const raw = localStorage.getItem(storageKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') return normalize(parsed);
          }
        } catch (_) { }
      }

      if (CONFIG.enableApi && apiEndpoint) {
        const apiRes = await requestApiOrStorage({ endpoint: apiEndpoint, method: 'GET' });
        if (apiRes.ok && apiRes.mode === 'api' && apiRes.data) {
          const normalized = normalize(apiRes.data);
          if (storageKey) safeSetStorage(storageKey, normalized);
          return normalized;
        }
      }

      const paths = Array.isArray(jsonPaths) ? jsonPaths : [jsonPaths];
      const results = await Promise.all(paths.filter(Boolean).map(p => fetchJson(p)));
      const merged = results.length === 1 ? results[0] : Object.assign({}, ...results.filter(Boolean));
      const normalized = normalize(merged || {});
      if (storageKey) safeSetStorage(storageKey, normalized);
      return normalized;
    };

    const save = async (data, { endpoint = apiEndpoint, method = 'POST', payload = null } = {}) => {
      return requestApiOrStorage({
        endpoint,
        method,
        payload: payload || data,
        saveLocal: () => {
          if (storageKey) safeSetStorage(storageKey, data);
          return data;
        }
      });
    };

    return { load, save };
  };

  // ==================== 十九、頁面樣板共用元件（分頁切片、和氣選單、全選同步） ====================
  const paginateList = (list, pager) => {
    const arr = Array.isArray(list) ? list : [];
    const perPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(arr.length / perPage));
    const currentPage = Math.min(Math.max(1, pager.getPage()), totalPages);
    const startIndex = (currentPage - 1) * perPage;
    const pageData = arr.slice(startIndex, startIndex + perPage);
    pager.render(arr.length, totalPages, currentPage);
    return { pageData, startIndex, currentPage, totalPages };
  };

  const createHeqiFilterCombo = ({
    getOptions,
    beforeOpen = null,
    onEnter = null,
    onSelect = null,
    onInput = null,
    emptyText = '無相符和氣組別'
  }) => createComboSelect({
    inputId: 'filter-heqi',
    autoWidth: true,
    wrapId: 'heqi-combo-wrap',
    menuId: 'heqi-combo-menu',
    clearBtnId: 'btn-clear-heqi',
    toggleBtnId: 'btn-toggle-heqi',
    getOptions,
    beforeOpen,
    emptyText,
    onSelect,
    onInput,
    onEnter
  });

  const createTableCheckAll = ({
    tbodyId,
    checkAllId,
    selectedSet,
    checkboxSelector = '.submit-row-checkbox',
    onAfterToggle = null
  }) => {
    const checkAll = $(checkAllId);
    const sync = () => {
      if (!checkAll) return;
      const boxes = Array.from(document.querySelectorAll(`#${tbodyId} ${checkboxSelector}:not(:disabled)`));
      if (boxes.length === 0) {
        checkAll.disabled = true;
        checkAll.checked = false;
        checkAll.indeterminate = false;
        return;
      }
      checkAll.disabled = false;
      const checkedCount = boxes.filter(cb => cb.checked).length;
      checkAll.checked = checkedCount === boxes.length;
      checkAll.indeterminate = checkedCount > 0 && checkedCount < boxes.length;
    };

    if (checkAll && !checkAll.dataset.ctaCheckAllBound) {
      checkAll.dataset.ctaCheckAllBound = '1';
      checkAll.addEventListener('change', (e) => {
        const isChecked = e.target.checked;
        document.querySelectorAll(`#${tbodyId} ${checkboxSelector}:not(:disabled)`).forEach(cb => {
          cb.checked = isChecked;
          const id = Number(cb.dataset.id);
          if (isChecked) selectedSet.add(id);
          else selectedSet.delete(id);
        });
        sync();
        if (typeof onAfterToggle === 'function') onAfterToggle(isChecked);
      });
    }

    const bindRows = () => {
      document.querySelectorAll(`#${tbodyId} ${checkboxSelector}`).forEach(cb => {
        cb.addEventListener('change', (e) => {
          const id = Number(e.currentTarget.dataset.id);
          if (e.currentTarget.checked) selectedSet.add(id);
          else selectedSet.delete(id);
          sync();
          if (typeof onAfterToggle === 'function') onAfterToggle(e.currentTarget.checked);
        });
      });
      sync();
    };

    return { sync, bindRows };
  };


  // 即時判斷是否具「夫妻同修」資格（連動同修設定 cta_couple_bindings_v1 / cta_couple_disabled_sys_v1）
  const isEffectiveCoupleMember = (r) => {
    if (!r) return false;
    return typeof hasSharedCommitteeSpouse === 'function'
      ? Boolean(hasSharedCommitteeSpouse(r))
      : Boolean(r.isCouple);
  };

  // 取得去重用的夫妻配對鍵值（共用委員號或人工雙委員號配對）
  const getCouplePairKey = (r) => {
    if (!r) return '';
    const myId = String(r.memberId || '').trim();
    if (myId && typeof findManualSpouseId === 'function') {
      const spId = String(findManualSpouseId(myId) || '').trim();
      if (spId) return 'pair:' + [myId, spId].sort().join('|');
    }
    const myMem = String(r.member || r.memberNo || '').trim();
    if (myMem && typeof findManualSpouseId === 'function') {
      const spMem = String(findManualSpouseId(myMem) || '').trim();
      if (spMem) return 'pair:' + [myMem, spMem].sort().join('|');
    }
    if (myMem) return 'mem:' + myMem;
    if (myId) return 'id:' + myId;
    const ch = String(r.charity || '').trim();
    const nm = String(r.name || '').trim();
    return ch ? 'ch:' + ch : ('nm:' + nm);
  };

  const dedupeCoupleRows = (rows, seenKeys) => {
    const out = [];
    rows.forEach(r => {
      const k = getCouplePairKey(r);
      if (!k || seenKeys.has(k)) return;
      seenKeys.add(k);
      out.push(r);
    });
    return out;
  };

  window.CTA = Object.assign(window.CTA || {}, {
    hydratePayloadByPath, getMasterLookupContext, resolveMemberFromCtx, hydrateMemberRow, getInactivePaymentKey, isInactiveMemberPaymentAllowed, setInactiveMemberPaymentAllowed, getManualCoupleBindingsCache, findManualSpouseId, isSysCoupleDisabled, findSpouseFromList, isMemberInactive, isCoupleActive, hasSharedCommitteeSpouse, isEffectiveCoupleMember, getCouplePairKey, dedupeCoupleRows, buildMemberStatusBadgesHtml, getMemberTransferStatusForYear, getMemberInactiveStatusForYear, getMemberAliveStatusForYear, getMemberChangeHistory,
    requestApiOrStorage, createDataStore, paginateList, createHeqiFilterCombo, createTableCheckAll,
    ReportHelper,
    setBreadcrumbSubPath,
    buildExpenseDetailHtml, buildMemberDetailHtml,
    ASSET_VERSION, CONFIG, jsonUrl, fetchJson, resolveAreaByHeqi,
    GOODS_WORKFLOW_STORAGE_KEY, EXPENSES_WORKFLOW_STORAGE_KEY,
    loadGoodsWorkflowState, saveGoodsWorkflowState, syncGoodsRecordAcrossWorkflow, markGoodsReceivedAcrossWorkflow,
    loadExpensesWorkflowState, saveExpensesWorkflowState, syncExpenseRecordAcrossWorkflow,
    getCurrentUser, getOperatorName,
    DEFAULT_LDAP_DIRECTORY, mergeLdapDirectory,
    safeSetStorage, createDebouncedStorageSaver,
    escapeHtml, sanitizeModalHtml, getStatusBadgeClass, isDemoMode,
    createShuttleBox, createWarehouseTierSelector, createTableSorter,
    $, cleanTrim, stripLeadingSpace, money, compareStroke, getCurrentYear, maskAccountLast5, escapeAttr,
    toHyphenDate, toSlashDate, getTodayDates, getNowMsRecord, syncRecordedFloorMs, parseTimestampMs, getRecordTimeMs,
    toast, alert: alertModal, closeAlert, confirm: confirmModal, closeConfirm, registerModalEsc,
    getPageList, createPagination,
    resolveOptionKey, measureControlTextWidth, syncComboAutoWidth, bindSelectAutoWidth, createComboSelect,
    bindFormLeaveGuard,
    openPersonSelectModal, closePersonSelectModal, lookupMemberByCode,
    sortByProcessDateDesc,
    sortByApplyDateDesc,
    clearAllCtaStorage, resetAndApplyAllSiteDefaults,
    compareIdAsc, sortMembersByUnit, bindShuttleDropZone, getExportTimestamp,
    normalizeXieliName, mergeIncomeDatasets, buildHeqiMappings
  });

  // ==================== 全站統一共用主檔（和氣代碼 + 最新人員名冊連動） ====================
  const HEQI_CODE_DEFAULT_MAP = {
    '仁德和氣': 'ETE05',
    '三民和氣一': 'KHH01',
    '三民和氣二': 'KHH02',
    '三峽和氣': 'NTN65',
    '大里和氣一': 'TXG01',
    '大里和氣二': 'TXG02',
    '永康和氣': 'ETE04',
    '安南和氣': 'ETE01',
    '市南和氣': 'ETE02',
    '市中和氣': 'ETE03',
    '學甲和氣': 'ETE13',
    '南花蓮和氣': 'HUN01',
    '花蓮和氣一': 'HUN02',
    '宜蘭': 'ILN01',
    '宜蘭和氣一': 'ILN01',
    '宜蘭和氣二': 'ILN02',
    '西屯和氣一': 'TXG05',
    '三重和氣一': 'NTP03'
  };

  // 全站統一「和氣組別（名稱 + 代碼）」清單：同步整合 data.json（含審核／列帳單位）、shared_master.json 與各作業現有資料集
  window.CTA.getUnifiedHeqiKeyOptions = async (extraKeys = []) => {
    const strokeCol = new Intl.Collator('zh-Hant-u-co-stroke', { sensitivity: 'variant', numeric: true });
    const [incomeJson, sharedMaster] = await Promise.all([
      window.CTA.fetchJson('json/data.json'),
      window.CTA.loadUnifiedSharedMaster()
    ]);
    const keyMap = new Map(); // heqiName -> fullKey ("和氣名稱 代碼")
    const registerHeqi = (rawStr) => {
      const cleaned = cleanTrim(rawStr);
      if (!cleaned) return;
      const parts = cleaned.split(/\s+/).filter(Boolean);
      const hName = parts[0] || '';
      if (!hName) return;
      const hCode = parts[1] || window.CTA.getHeqiCode(hName, sharedMaster);
      const fullKey = hCode ? `${hName} ${hCode}` : hName;
      if (!keyMap.has(hName)) keyMap.set(hName, fullKey);
    };

    const datasets = window.CTA.getLatestDatasets(incomeJson || []);
    datasets.forEach(ds => {
      if (ds && ds.heqi) registerHeqi(ds.heqi);
    });
    if (incomeJson && incomeJson.reviewData && Array.isArray(incomeJson.reviewData.heqiList)) {
      incomeJson.reviewData.heqiList.forEach(item => {
        if (item && item.name) registerHeqi(item.name);
      });
    }
    if (incomeJson && Array.isArray(incomeJson.ledgerData)) {
      incomeJson.ledgerData.forEach(item => {
        if (item && item.unit) registerHeqi(item.unit);
      });
    }
    (Array.isArray(extraKeys) ? extraKeys : []).forEach(k => registerHeqi(k));

    return Array.from(keyMap.entries())
      .sort((a, b) => compareHeqiByRegionAndStroke(a[0], b[0], sharedMaster))
      .map(entry => entry[1]);
  };

  window.CTA.getHeqiCode = (heqiName, sharedMaster = null) => {
    const h = cleanTrim(heqiName);
    if (!h) return '';
    if (sharedMaster && sharedMaster.heqiCodeMap && sharedMaster.heqiCodeMap[h]) {
      return sharedMaster.heqiCodeMap[h];
    }
    if (sharedMaster && Array.isArray(sharedMaster.allTeams)) {
      const found = sharedMaster.allTeams.find(t => cleanTrim(t.name) === h && cleanTrim(t.code));
      if (found) return cleanTrim(found.code);
    }
    return HEQI_CODE_DEFAULT_MAP[h] || 'ETE05';
  };


  // 取得最新資料異動工作流快取（含記憶體快取，避免同一畫面大量重複 JSON.parse）
  let _wfCacheRaw = null;
  let _wfCacheParsed = null;
  window.CTA.invalidateMemberChangesWorkflowCache = () => {
    _wfCacheRaw = null;
    _wfCacheParsed = null;
  };
  window.addEventListener('storage', (e) => {
    if (!e || e.key === 'cta_member_changes_workflow_v4' || e.key === null) {
      window.CTA.invalidateMemberChangesWorkflowCache();
    }
  });
  window.CTA.getMemberChangesWorkflowCache = () => {
    try {
      const wfRaw = localStorage.getItem('cta_member_changes_workflow_v4');
      if (!wfRaw) {
        _wfCacheRaw = null;
        _wfCacheParsed = null;
        return null;
      }
      if (wfRaw === _wfCacheRaw && _wfCacheParsed) {
        return _wfCacheParsed;
      }
      const parsed = JSON.parse(wfRaw);
      if (parsed && typeof parsed === 'object') {
        _wfCacheRaw = wfRaw;
        _wfCacheParsed = parsed;
        return parsed;
      }
    } catch (_) { }
    return null;
  };

  // 從唯一收入帳務總表 data.json 萃取組隊繳款資料集
  window.CTA.extractIncomeDatasets = (raw) => {
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.datasets)) return raw.datasets;
    return [];
  };

  // 從唯一收入帳務總表 data.json 轉換為收入查詢格式 ({year, heqi, xieli, unitType, members})
  window.CTA.extractInquireDatasets = (raw) => {
    const datasets = window.CTA.extractIncomeDatasets(raw);
    return datasets.map((ds, idx) => {
      const unit = String(ds.unit || ds.unitType || '組').trim() === '隊' ? '隊' : '組';
      const baseX = normalizeXieliName(ds.xieli);
      const members = Array.isArray(ds.rows) ? ds.rows : (Array.isArray(ds.members) ? ds.members : []);
      return {
        id: ds.id || `${ds.year || '2026'}-${ds.heqi || ''}-${baseX}-${unit}-${idx}`,
        year: String(ds.year || '2026'),
        heqi: cleanTrim(ds.heqi),
        xieli: `${baseX} (${unit})`,
        unitType: unit,
        members
      };
    });
  };

  // 取得最新組隊名冊資料集（優先合併資料異動核可後的 dbDatasets，並保留往生委員的歷史繳款紀錄供對帳與報表查核）
  window.CTA.getLatestDatasets = (baseDatasets = []) => {
    const base = window.CTA.extractIncomeDatasets(baseDatasets);
    const wf = window.CTA.getMemberChangesWorkflowCache();
    if (wf && Array.isArray(wf.dbDatasets) && wf.dbDatasets.length > 0) {
      const baseByMid = new Map();
      base.forEach(bDs => {
        (bDs.rows || []).forEach(br => {
          if (br && br.memberId && !baseByMid.has(br.memberId)) baseByMid.set(br.memberId, br);
        });
      });
      const merged = wf.dbDatasets.map(ds => ({
        ...ds,
        rows: Array.isArray(ds.rows) ? ds.rows.map(r => {
          const row = { ...r };
          if (isMemberInactive(row)) {
            row.inactive = true;
            row.memberStatus = '停用';
          }
          return row;
        }) : []
      }));
      // 補回舊快取可能被移除的往生委員歷史列並標記 alive='歿'
      base.forEach(bDs => {
        const tDs = merged.find(d =>
          String(d.year) === String(bDs.year) &&
          cleanTrim(d.heqi) === cleanTrim(bDs.heqi) &&
          cleanTrim(d.xieli) === cleanTrim(bDs.xieli) &&
          cleanTrim(d.unit) === cleanTrim(bDs.unit)
        );
        if (!tDs) return;
        (bDs.rows || []).forEach(bRow => {
          const exists = tDs.rows.some(r =>
            (bRow.memberId && r.memberId === bRow.memberId) ||
            (bRow.member && cleanTrim(r.member) === cleanTrim(bRow.member) && cleanTrim(r.name) === cleanTrim(bRow.name)) ||
            (bRow.charity && cleanTrim(r.charity) === cleanTrim(bRow.charity) && cleanTrim(r.name) === cleanTrim(bRow.name))
          );
          if (!exists) {
            tDs.rows.push({ ...bRow, alive: '歿' });
          }
        });
      });
      // 寫入時同步、讀取時單一來源：所有已核可異動已於核可當下直接寫入 dbDatasets，不再讀取時重播 applications
      return merged;
    }
    // 尚未初始化工作流快取時，依 data.json 的 changeLogs 與預設已核可異動補齊每列狀態（往生、轉出、轉入）
    const clonedBase = base.map(ds => {
      const logs = Array.isArray(ds.changeLogs) ? ds.changeLogs : [];
      return {
        ...ds,
        rows: Array.isArray(ds.rows) ? ds.rows.map(r => {
          const copy = { ...r };
          if (cleanTrim(copy.member) === '01982' && cleanTrim(copy.name) === '慈濟人30') {
            copy.alive = '歿';
            copy.deceasedDate = copy.deceasedDate || '2026/07/12';
          }
          if (isMemberInactive(copy)) {
            copy.inactive = true;
            copy.memberStatus = '停用';
          }
          logs.forEach(lg => {
            if (!lg) return;
            const hit = (lg.memberId && copy.memberId && lg.memberId === copy.memberId) ||
              (lg.member && cleanTrim(copy.member) === cleanTrim(lg.member) && (!lg.name || cleanTrim(copy.name) === cleanTrim(lg.name))) ||
              (lg.charity && cleanTrim(copy.charity) === cleanTrim(lg.charity) && (!lg.name || cleanTrim(copy.name) === cleanTrim(lg.name)));
            if (!hit) return;
            const st = cleanTrim(lg.status);
            if (st === '往生') {
              copy.alive = '歿';
              copy.deceasedDate = copy.deceasedDate || cleanTrim(lg.time);
            } else if (st === '轉出') {
              copy.transferredOut = true;
            } else if (st === '轉入') {
              copy.transferredInFromUnit = copy.transferredInFromUnit || cleanTrim(lg.detail) || '轉入';
              if (!Array.isArray(copy.changeHistory)) copy.changeHistory = [];
              if (!copy.changeHistory.some(h => h && h.id === lg.id)) {
                copy.changeHistory.push({ id: lg.id, date: cleanTrim(lg.time), type: '轉入', detail: cleanTrim(lg.detail) });
              }
            }
          });
          return copy;
        }) : []
      };
    });
    return clonedBase;
  };

  // 將已核可的組隊轉出/轉入與存歿異動同步套用至收入查詢資料集 (inquire_data)
  window.CTA.syncInquireDatasetsWithWorkflow = (inquireList = []) => {
    // 寫入時同步、讀取時單一來源：dbDatasets 已包含最新核可狀態，不再於查詢時重播 applications
    return Array.isArray(inquireList) ? inquireList : window.CTA.extractInquireDatasets(inquireList);
    const base = Array.isArray(inquireList) ? inquireList : window.CTA.extractInquireDatasets(inquireList);
    const wf = window.CTA.getMemberChangesWorkflowCache();
    if (!wf || !Array.isArray(wf.applications)) return base;

    const approvedApps = wf.applications.filter(a => a && a.status === '已核可' && !a.autoGenerated);
    if (approvedApps.length === 0) return base;

    const cloned = base.map(ds => ({
      ...ds,
      members: Array.isArray(ds.members) ? ds.members.map(m => ({
        ...m,
        payments: Array.isArray(m.payments) ? m.payments.map(p => ({ ...p })) : []
      })) : []
    }));

    const normX = (v) => String(v || '').trim().replace(/\s*\((?:隊|組)\)\s*$/, '');
    const matchMember = (r, app) =>
      (app.member && cleanTrim(r.member) === cleanTrim(app.member) && cleanTrim(r.name) === cleanTrim(app.name)) ||
      (app.charity && cleanTrim(r.charity) === cleanTrim(app.charity) && cleanTrim(r.name) === cleanTrim(app.name)) ||
      (cleanTrim(r.name) === cleanTrim(app.name) && (!app.code || cleanTrim(r.member) === cleanTrim(app.code) || cleanTrim(r.charity) === cleanTrim(app.code)));

    approvedApps.forEach(app => {
      const year = String(app.year || '2026');
      const unit = cleanTrim(app.unit) || '隊';
      const cType = cleanTrim(app.changeType);

      if (cType === '轉出' || cType === '轉入') {
        const fromH = cleanTrim(app.fromHeqi || app.heqi);
        const fromX = cleanTrim(app.fromXieli || app.xieli);
        const toH = cleanTrim(app.toHeqi);
        const toX = cleanTrim(app.toXieli);
        const toUnitFull = `${toH} - ${toX} (${unit})`;
        const fromUnitFull = `${fromH} - ${fromX} (${unit})`;
        let sourceProfile = null;
        cloned.forEach(ds => {
          if (cleanTrim(ds.unitType || ds.unit) !== unit) return;
          if (String(ds.year || '2026') !== year) return;
          if (cleanTrim(ds.heqi) === fromH && normX(ds.xieli) === fromX) {
            ds.members.forEach(m => {
              if (matchMember(m, app)) {
                m.transferredOut = true;
                m.transferToUnit = toUnitFull;
                m.transferDate = app.requestedDate || app.effectiveDate || '';
                sourceProfile = m;
              }
            });
          }
        });
        if (toH && toX) {
          let toDs = cloned.find(ds =>
            String(ds.year || '2026') === year &&
            cleanTrim(ds.heqi) === toH &&
            normX(ds.xieli) === toX &&
            cleanTrim(ds.unitType || ds.unit) === unit
          );
          if (!toDs) {
            toDs = {
              id: `${year}-${toH}-${toX}-${unit}`,
              year,
              heqi: toH,
              xieli: `${toX} (${unit})`,
              unitType: unit,
              members: []
            };
            cloned.push(toDs);
          }
          if (!toDs.members.some(m => matchMember(m, app))) {
            toDs.members.push({
              name: app.name,
              member: app.member || (sourceProfile ? sourceProfile.member : '') || '',
              charity: app.charity || (sourceProfile ? sourceProfile.charity : '') || '',
              certYear: (sourceProfile && sourceProfile.certYear) || '2010',
              dharmaName: app.dharmaName || (sourceProfile && sourceProfile.dharmaName) || '—',
              alive: '存',
              spouseId: (sourceProfile && sourceProfile.spouseId) || '—',
              spouseName: (sourceProfile && sourceProfile.spouseName) || '—',
              spouseDharma: (sourceProfile && sourceProfile.spouseDharma) || '—',
              spouseAlive: (sourceProfile && sourceProfile.spouseAlive) || '—',
              transferredOut: false,
              transferredInFromUnit: fromUnitFull,
              payments: []
            });
          }
        }
      } else if (cType === '往生' || cType === '存歿異動' || cType === '存' || cType === '歿') {
        const nextAlive = cleanTrim(app.aliveStatus) || (cType === '存' ? '存' : '歿');
        cloned.forEach(ds => {
          if (cleanTrim(ds.unitType || ds.unit) !== unit) return;
          ds.members.forEach(m => {
            if (matchMember(m, app)) {
              m.alive = nextAlive;
              if (nextAlive === '歿') m.deceasedDate = app.requestedDate || app.effectiveDate || '';
            }
          });
        });
      }
    });

    return cloned;
  };

  // 取得最新人員主檔（優先讀取資料異動核可後的 localStorage 最新組別與存歿狀態，否則讀取 member_master.json）
  window.CTA.loadUnifiedMemberDirectory = async () => {
    const sharedMaster = await window.CTA.fetchJson('json/shared_master.json');
    let rawMembers = null;
    try {
      const wfRaw = localStorage.getItem('cta_member_changes_workflow_v4');
      if (wfRaw) {
        const parsed = JSON.parse(wfRaw);
        if (parsed && Array.isArray(parsed.dbMembers) && parsed.dbMembers.length > 0) {
          rawMembers = parsed.dbMembers.map(m => ({ ...m }));
        }
      }
    } catch (_) { }
    if (!rawMembers) {
      const masterData = await window.CTA.fetchJson('json/member_master.json');
      rawMembers = (masterData && Array.isArray(masterData.members)) ? masterData.members : [];
      try {
        // 若尚未開啟過「資料異動」頁面初始化 localStorage，預設種子已核可異動（01982 慈濟人30 往生、11890 慈濟人22 轉出至三民和氣一）同步生效
        rawMembers = rawMembers.map(m => {
          const copy = { ...m };
          if (cleanTrim(copy.member) === '01982' && cleanTrim(copy.name) === '慈濟人30') copy.alive = '歿';
          if (cleanTrim(copy.charity) === '11890' && cleanTrim(copy.name) === '慈濟人22') {
            copy.heqi = '三民和氣一';
            copy.teamName = '互愛一 協力一';
          }
          return copy;
        });
      } catch (_) { }
    }

    return rawMembers.map(m => {
      const heqi = cleanTrim(m.heqi);
      const heqiCode = window.CTA.getHeqiCode(heqi, sharedMaster);
      return {
        memberId: m.memberId || '',
        name: cleanTrim(m.name) || '慈濟人1',
        member: cleanTrim(m.member),
        charity: cleanTrim(m.charity),
        dharmaName: cleanTrim(m.dharmaName) || '—',
        alive: cleanTrim(m.alive) || '存',
        inactive: isMemberInactive(m),
        memberStatus: isMemberInactive(m) ? '停用' : '正常',
        heqi,
        heqiCode,
        heqiKey: heqi ? `${heqi} ${heqiCode}` : '',
        teamName: cleanTrim(m.teamName) || '仁中協力',
        gender: cleanTrim(m.gender) || (cleanTrim(m.unitType) === '組' ? '女' : '男'),
        unitType: cleanTrim(m.unitType) || (cleanTrim(m.charity) ? '隊' : '組'),
        spouseName: cleanTrim(m.spouseName)
      };
    });
  };

  // 儲存請領單前即時二次檢核委員最新狀態（防止填表期間另一端已核可「轉出」、「停用」或「往生」）
  window.CTA.verifyMemberEligibilityForHeqi = async ({ member = '', charity = '', name = '', expectedHeqi = '' } = {}) => {
    const latestDir = await window.CTA.loadUnifiedMemberDirectory();
    const mCode = cleanTrim(member);
    const cCode = cleanTrim(charity);
    const pName = cleanTrim(name);
    const expH = cleanTrim(expectedHeqi);

    const candidates = latestDir.filter(d => {
      const codeMatch = (mCode && cleanTrim(d.member) === mCode) || (cCode && cleanTrim(d.charity) === cCode);
      if (!codeMatch) return false;
      return !pName || cleanTrim(d.name) === pName;
    });

    if (candidates.length === 0) {
      return { ok: false, message: '查無此委員最新主檔資料，請重新查詢確認！' };
    }

    if (expH) {
      if (candidates.every(d => cleanTrim(d.alive) === '歿')) {
        return { ok: false, message: `「${pName || candidates[0].name}」已往生，無法進行請領作業！` };
      }
      if (candidates.every(d => isMemberInactive(d))) {
        return { ok: false, message: `「${pName || candidates[0].name}」目前已停用，無法進行請領作業！` };
      }
      const inHeqi = candidates.filter(d => cleanTrim(d.heqi) === expH);
      if (inHeqi.length === 0) {
        const moved = candidates[0];
        const targetUnit = [cleanTrim(moved.heqi), cleanTrim(moved.teamName)].filter(Boolean).join(' - ');
        return {
          ok: false,
          message: `「${moved.name || pName}」隸屬「${targetUnit}」（非「${expH}」成員），不可於本和氣儲存或請領！`
        };
      }
    } else {
      if (candidates.every(d => cleanTrim(d.alive) === '歿')) {
        return { ok: false, message: `「${pName || candidates[0].name}」已往生，無法進行請領作業！` };
      }
      if (candidates.every(d => isMemberInactive(d))) {
        return { ok: false, message: `「${pName || candidates[0].name}」目前已停用，無法進行請領作業！` };
      }
    }

    return { ok: true };
  };


  // ==================== 二十、全站跨頁統一主檔與帳務連動層（Unified Sync Layer） ====================
  window.CTA.INCOME_MASTER_STORAGE_KEY = 'cta_income_master_state_v1';
  window.CTA.INCOME_LEDGER_STORAGE_KEY = 'cta_income_ledger_state_v1';
  window.CTA.REMIT_BANK_STORAGE_KEY = 'cta_remitbank_state_v1';

  // 1. 統一讀取全站共用主檔（合併 json/shared_master.json 與 5 支業務設定頁的 localStorage 異動）
  window.CTA.loadUnifiedSharedMaster = async () => {
    const base = (await window.CTA.fetchJson('json/shared_master.json')) || {};
    const unified = JSON.parse(JSON.stringify(base));

    const readJsonStorage = (key) => {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    };

    const sw = readJsonStorage('cta_setupwork_state_v1');
    if (sw && typeof sw === 'object') {
      if (Array.isArray(sw.workAreas)) unified.workAreas = sw.workAreas;
      if (Array.isArray(sw.allTeams)) unified.allTeams = sw.allTeams;
      if (sw.areaAssignments && typeof sw.areaAssignments === 'object') {
        unified.areaAssignments = sw.areaAssignments;
      }
    }

    const sws = readJsonStorage('cta_setupworkstock_state_v1');
    if (sws && typeof sws === 'object') {
      if (Array.isArray(sws.relayWarehouses)) unified.regionalWarehouses = sws.relayWarehouses;
      if (sws.areaWarehousesByRelay && typeof sws.areaWarehousesByRelay === 'object') {
        unified.areaWarehousesByRelay = sws.areaWarehousesByRelay;
      }
      if (Array.isArray(sws.allTeams)) unified.allTeams = sws.allTeams;
      if (sws.warehouseAssignments && typeof sws.warehouseAssignments === 'object') {
        unified.warehouseAssignments = sws.warehouseAssignments;
      }
    }

    const sc = readJsonStorage('cta_setupcrew_state_v1');
    if (sc && sc.crewAssignments && typeof sc.crewAssignments === 'object') {
      unified.crewAssignments = sc.crewAssignments;
    }

    const sm = readJsonStorage('cta_stockmanager_state_v1');
    if (sm && sm.managersByWarehouse && typeof sm.managersByWarehouse === 'object') {
      const ctx = await getMasterLookupContext();
      const hydratedMgrs = {};
      Object.keys(sm.managersByWarehouse).forEach(wh => {
        hydratedMgrs[wh] = (sm.managersByWarehouse[wh] || []).map(x => ({
          ldap: x.ldap,
          name: x.name || ctx.ldapDir[x.ldap] || x.ldap
        }));
      });
      unified.managersByWarehouse = hydratedMgrs;
    }

    const gs = readJsonStorage('cta_goodsstock_state_v1');
    if (gs && gs.safetyStocksByWarehouse && typeof gs.safetyStocksByWarehouse === 'object') {
      unified.safetyStocksByWarehouse = gs.safetyStocksByWarehouse;
    }

    return unified;
  };

  // 2. 統一讀取匯款帳戶主檔（合併 remit_bank_data.json 與 cta_remitbank_state_v1）
  window.CTA.loadUnifiedRemitAccounts = async () => {
    const base = (await window.CTA.fetchJson('json/remit_bank_data.json')) || {};
    const banks = Array.isArray(base.banks) ? base.banks : [];
    let accounts = Array.isArray(base.accounts) ? base.accounts : [];
    try {
      const raw = localStorage.getItem('cta_remitbank_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.accounts)) {
          const ctx = await getMasterLookupContext();
          accounts = parsed.accounts.map(acc => ({
            ...acc,
            staff: Array.isArray(acc.staff) ? acc.staff.map(s => ({
              ldap: s.ldap,
              name: s.name || ctx.ldapDir[s.ldap] || s.ldap
            })) : []
          }));
        }
      }
    } catch (_) { }
    return { banks, accounts };
  };

  window.CTA.findRemitAccountByHeqi = async (heqiNameOrKey) => {
    const rawStr = cleanTrim(heqiNameOrKey);
    if (!rawStr) return null;
    const parts = rawStr.split(/\s+/).filter(Boolean);
    const heqiName = parts[0] || rawStr;
    const explicitCode = parts[1] || '';

    const [sharedMaster, remitData] = await Promise.all([
      window.CTA.loadUnifiedSharedMaster(),
      window.CTA.loadUnifiedRemitAccounts()
    ]);
    const targetCode = explicitCode || window.CTA.getHeqiCode(heqiName, sharedMaster);
    const accounts = Array.isArray(remitData.accounts) ? remitData.accounts : [];

    const matchAccount = (acc, requireActive) => {
      if (!acc || (requireActive && acc.status !== '啟用')) return false;
      const teams = Array.isArray(acc.teams) ? acc.teams : [];
      return teams.some(t =>
        (targetCode && cleanTrim(t.code) === targetCode) ||
        cleanTrim(t.name) === heqiName
      );
    };

    return accounts.find(a => matchAccount(a, true)) || accounts.find(a => matchAccount(a, false)) || null;
  };

  // 3. 收入主控狀態與列帳清單跨頁同步（繳款 <-> 審核 <-> 列帳作業 <-> 收入查詢 <-> 四大報表）
  window.CTA.getIncomeMasterStateMap = () => {
    try {
      const raw = localStorage.getItem('cta_income_master_state_v1');
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (_) {
      return {};
    }
  };

  window.CTA.saveIncomeMasterStateMap = (map) => {
    if (!map || typeof map !== 'object') return;
    safeSetStorage('cta_income_master_state_v1', map);
  };

  window.CTA.loadUnifiedLedgerData = async (baseIncomeMaster = null) => {
    const masterJson = baseIncomeMaster || (await window.CTA.fetchJson('json/data.json')) || {};
    const baseList = Array.isArray(masterJson)
      ? masterJson
      : (Array.isArray(masterJson.ledgerData) ? masterJson.ledgerData : []);

    let ledgerItems = baseList.map(item => ({ ...item }));
    try {
      const raw = localStorage.getItem('cta_income_ledger_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) {
          ledgerItems = parsed.items.map(item => ({ ...item }));
        }
      }
    } catch (_) { }

    const masterMap = window.CTA.getIncomeMasterStateMap();
    ledgerItems.forEach(item => {
      const yh = `${String(item.year || '2026')}|${cleanTrim(item.unit)}`;
      const mState = masterMap[yh];
      if (mState && mState.status) {
        if (mState.status === '已列帳') {
          item.status = '已列帳';
          item.statusClass = 'approved';
        } else if (mState.status === '待列帳') {
          item.status = '待列帳';
          item.statusClass = 'pending';
        } else if (mState.status === '待審核' || mState.status === '待修正') {
          item.status = mState.status;
          item.statusClass = mState.status === '待審核' ? 'pending' : 'revise';
        }
      }
    });

    return ledgerItems;
  };

  window.CTA.saveUnifiedLedgerData = (items) => {
    if (!Array.isArray(items)) return;
    safeSetStorage('cta_income_ledger_state_v1', { items });
  };

  window.CTA.syncIncomeApprovalToLedger = async ({ year, heqiName, amount, statusText, remark = '' }) => {
    const y = String(year || '2026').trim();
    const h = cleanTrim(heqiName);
    if (!h) return;

    const ledgerItems = await window.CTA.loadUnifiedLedgerData();
    const nowRec = getNowMsRecord();
    let target = ledgerItems.find(d => String(d.year) === y && cleanTrim(d.unit) === h);

    if (statusText === '待列帳') {
      const [sharedMaster, matchedAcc] = await Promise.all([
        window.CTA.loadUnifiedSharedMaster(),
        window.CTA.findRemitAccountByHeqi(h)
      ]);
      const areaByRelay = (sharedMaster && sharedMaster.areaWarehousesByRelay) || {};
      const areaName = resolveAreaByHeqi(h);
      let regionName = '南';
      for (const [rg, areas] of Object.entries(areaByRelay)) {
        if (Array.isArray(areas) && areas.includes(areaName)) {
          regionName = rg;
          break;
        }
      }

      const bankLabel = matchedAcc
        ? `${matchedAcc.bankCode || ''} ${matchedAcc.bankName || ''}`.trim()
        : '004 臺灣銀行';
      const bankCode = matchedAcc ? (matchedAcc.bankCode || '004') : '004';
      const accName = matchedAcc ? (matchedAcc.accountName || getOperatorName()) : getOperatorName();
      const accNumber = matchedAcc ? (matchedAcc.accountNumber || '000000000000') : '000000000000';

      if (target) {
        target.status = '待列帳';
        target.statusClass = 'pending';
        target.date = nowRec.hyphen;
        if (Number(amount) > 0) target.amount = Number(amount);
        if (remark) target.remark = remark;
        target.updatedAtStr = nowRec.isoMs;
        target.updatedAtMs = nowRec.ms;
      } else {
        const nextId = ledgerItems.reduce((mx, r) => Math.max(mx, Number(r.id) || 0), 0) + 1;
        ledgerItems.unshift({
          id: nextId,
          year: y,
          area: regionName,
          unit: h,
          status: '待列帳',
          statusClass: 'pending',
          date: nowRec.hyphen,
          name: accName,
          bank: bankLabel,
          bankCode,
          account: accNumber,
          remark: remark || `${h} 審核通過待列帳`,
          amount: Number(amount || 0),
          createdAtStr: nowRec.isoMs,
          createdAtMs: nowRec.ms,
          updatedAtStr: nowRec.isoMs,
          updatedAtMs: nowRec.ms
        });
      }
    } else if (target) {
      target.status = statusText;
      target.statusClass = statusText === '待修正' ? 'revise' : 'pending';
      target.updatedAtStr = nowRec.isoMs;
      target.updatedAtMs = nowRec.ms;
    }

    window.CTA.saveUnifiedLedgerData(ledgerItems);
  };

  window.CTA.syncIncomeLedgerCompletion = async ({ year, heqiName, ledgerStatus }) => {
    const y = String(year || '2026').trim();
    const h = cleanTrim(heqiName);
    if (!h) return;

    const yh = `${y}|${h}`;
    const masterMap = window.CTA.getIncomeMasterStateMap();
    masterMap[yh] = Object.assign({}, masterMap[yh], { status: ledgerStatus });
    window.CTA.saveIncomeMasterStateMap(masterMap);

    let wf = window.CTA.getMemberChangesWorkflowCache();
    if (!wf && window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.loadWorkflowState === 'function') {
      wf = await window.CTA.MemberChangesWorkflow.loadWorkflowState();
    }
    if (!wf) {
      const dataRes = await window.CTA.fetchJson('json/data.json');
      wf = {
        accountSeparationV1: true,
        applications: [],
        dbDatasets: window.CTA.extractIncomeDatasets(dataRes),
        dbMembers: []
      };
    }

    const todaySlash = getTodayDates().slash;
    const isPosted = ledgerStatus === '已列帳';

    if (Array.isArray(wf.dbDatasets)) {
      wf.dbDatasets.forEach(ds => {
        if (String(ds.year || '2026') !== y || cleanTrim(ds.heqi) !== h) return;
        if (isPosted) {
          ds.submitted = false;
          ds.rejected = false;
        } else {
          ds.submitted = true;
          ds.rejected = false;
        }
        (ds.rows || []).forEach(r => {
          if (!Array.isArray(r.payments)) return;
          r.payments.forEach(p => {
            if (isPosted && !String(p.ledgerDate || '').trim()) {
              p.ledgerDate = todaySlash;
            }
          });
          r.paid = r.payments.filter(p => Boolean(String(p.ledgerDate || '').trim())).length;
        });
      });
    }

    if (window.CTA.MemberChangesWorkflow && typeof window.CTA.MemberChangesWorkflow.saveWorkflowState === 'function') {
      window.CTA.MemberChangesWorkflow.saveWorkflowState(wf);
    } else {
      safeSetStorage('cta_member_changes_workflow_v4', wf);
    }
  };

  // 人帳分離：統計名單總人數與異動明細（歿、轉出、轉入、停用），並格式化為「總人數（歿：X，轉出：Y，轉入：Z，停用：W）」
  window.CTA.calcHeadcountBreakdown = (rows = [], yearStr = '') => {
    const list = Array.isArray(rows) ? rows : [];
    const yPrefix = cleanTrim(yearStr);
    let deceased = 0;
    let transferredOut = 0;
    let transferredIn = 0;
    let inactive = 0;

    list.forEach(r => {
      if (!r) return;
      if (getMemberAliveStatusForYear(r, yPrefix).alive === '歿') {
        deceased += 1;
      }
      const tStatus = getMemberTransferStatusForYear(r, yPrefix, null);
      if (tStatus.isOut) transferredOut += 1;
      if (tStatus.isIn) transferredIn += 1;
      if (getMemberInactiveStatusForYear(r, yPrefix)) {
        inactive += 1;
      }
    });

    return {
      total: list.length,
      deceased,
      transferredOut,
      transferredIn,
      inactive
    };
  };

  const getHeadcountNotes = (stats) => {
    const notes = [];
    if (Number(stats.deceased || 0) > 0) notes.push(`歿 ${stats.deceased}`);
    if (Number(stats.transferredOut || 0) > 0) notes.push(`轉出 ${stats.transferredOut}`);
    if (Number(stats.transferredIn || 0) > 0) notes.push(`轉入 ${stats.transferredIn}`);
    if (Number(stats.inactive || 0) > 0) notes.push(`停用 ${stats.inactive}`);
    return notes;
  };

  window.CTA.formatHeadcountText = (rowsOrStats, yearStr = '') => {
    const stats = Array.isArray(rowsOrStats)
      ? window.CTA.calcHeadcountBreakdown(rowsOrStats, yearStr)
      : (rowsOrStats || { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 });
    const total = Number(stats.total || 0);
    const notes = getHeadcountNotes(stats);
    return notes.length > 0 ? `${total}（含：${notes.join('、')}）` : `${total}`;
  };

  window.CTA.formatHeadcountDisplay = (rowsOrStats, yearStr = '') => {
    const stats = Array.isArray(rowsOrStats)
      ? window.CTA.calcHeadcountBreakdown(rowsOrStats, yearStr)
      : (rowsOrStats || { total: 0, deceased: 0, transferredOut: 0, transferredIn: 0, inactive: 0 });
    const total = Number(stats.total || 0);
    const notes = getHeadcountNotes(stats);
    if (notes.length === 0) return `${total}`;
    const tip = escapeAttr(`含：${notes.join('、')}`);
    return `${total}<span class="headcount-note-badge" title="${tip}">註</span>`;
  };
})();
