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
    } catch (_) {}
    return removedCount;
  };

  const $ = id => document.getElementById(id);

  // ==================== 一、字串、金額與日期格式化工具 ====================
  const cleanTrim = str => String(str || '').replace(/^[\s\u3000\u00A0\u200B-\u200D\uFEFF]+|[\s\u3000\u00A0\u200B-\u200D\uFEFF]+$/g, '');
  const stripLeadingSpace = str => String(str || '').replace(/^[\s\u3000\u00A0\u200B-\u200D\uFEFF]+/, '');
  const money = n => Number(n || 0).toLocaleString('zh-TW');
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
      .replace(/&lt;span style=&quot;color:\s*(#[0-9a-fA-F]{3,6})&quot;&gt;/gi, '<span style="color:$1">')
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
          if (p === '...') return `<span class="page-info" style="margin:0 2px;">…</span>`;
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
    wrapEl.style.minWidth = `${minWidth}px`;
    wrapEl.style.width = `${measureControlTextWidth(cleaned, inputEl, { minWidth, extraPadding })}px`;
  };

  const bindSelectAutoWidth = (selectId, { minWidth = 185, extraPadding = 56 } = {}) => {
    const sel = $(selectId);
    if (!sel) return () => {};
    sel.style.minWidth = `${minWidth}px`;
    sel.style.width = `${minWidth}px`;
    sel.style.maxWidth = '100%';
    sel.style.transition = 'width 0.15s ease';
    const sync = () => {
      const opt = sel.options[sel.selectedIndex];
      const text = (sel.value && opt) ? opt.textContent : '';
      sel.title = cleanTrim(text);
      sel.style.width = `${measureControlTextWidth(text, sel, { minWidth, extraPadding })}px`;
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

  // ==================== 七、法親編號查詢與「請選擇人員」彈窗 ====================
  const openPersonSelectModal = (candidates, searchedVal = '', onPick = null) => {
    ensureDialogBindings();
    const tbody = $('person-select-tbody');
    const modal = $('person-select-modal');
    if (!tbody || !modal) return;

    tbody.innerHTML = candidates.map((p, idx) => {
      const displayCharity = p.unitType === '組' ? '—' : (p.charity || '—');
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

  const lookupMemberByCode = ({ inputEl, directory = [], onMatched, onClear }) => {
    if (!inputEl) return;
    const kw = cleanTrim(inputEl.value);
    inputEl.value = kw;
    inputEl.classList.remove('highlight-error');

    if (!kw) {
      inputEl.classList.add('highlight-error');
      inputEl.focus();
      alertModal('請輸入「委員號」或「慈誠號」再按查詢！');
      return;
    }

    const matches = directory.filter(d => d.member === kw || d.charity === kw);
    if (matches.length === 0) {
      if (typeof onClear === 'function') onClear();
      inputEl.classList.add('highlight-error');
      alertModal('查無此委員號 / 慈誠號資料，請確認編號是否正確！');
      return;
    }

    if (matches.length > 1) {
      const sorted = [...matches].sort((a, b) => (a.unitType === '組' ? 0 : 1) - (b.unitType === '組' ? 0 : 1));
      openPersonSelectModal(sorted, kw, onMatched);
      return;
    }

    if (typeof onMatched === 'function') onMatched(matches[0], kw);
  };

  // ==================== 八、依申請日與毫秒時間戳排序（最新在最上方） ====================
  const sortByApplyDateDesc = (list) => {
    if (!Array.isArray(list)) return [];
    return [...list].sort((a, b) => {
      const da = String((a && a.applyDate) || '').trim().replace(/-/g, '/');
      const db = String((b && b.applyDate) || '').trim().replace(/-/g, '/');
      if (da !== db) {
        if (!da) return 1;
        if (!db) return -1;
        return db.localeCompare(da);
      }
      const ta = getRecordTimeMs(a);
      const tb = getRecordTimeMs(b);
      if (ta !== tb) {
        return tb - ta;
      }
      const pa = String((a && a.processDate) || '').trim().replace(/-/g, '/');
      const pb = String((b && b.processDate) || '').trim().replace(/-/g, '/');
      if (pa !== pb) {
        if (!pa) return 1;
        if (!pb) return -1;
        return pb.localeCompare(pa);
      }
      return Number((b && b.id) || 0) - Number((a && a.id) || 0);
    });
  };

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

  // ==================== 九、共用法親編號排序與雙向穿梭框元件 ====================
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
    onAfterChange = null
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
        const colSpan = side === 'right' ? 5 : 4;
        const emptyMsg = side === 'left' ? '無可選取的未分配組隊' : '尚未設定所屬組隊（可由左側移轉或拖曳加入）';
        tbodyEl.innerHTML = `<tr><td colspan="${colSpan}" class="empty" style="padding: 36px 12px;">${emptyMsg}</td></tr>`;
        return;
      }

      checkAllEl.disabled = false;
      checkAllEl.checked = checkedSet.size === list.length;
      checkAllEl.indeterminate = checkedSet.size > 0 && checkedSet.size < list.length;

      tbodyEl.innerHTML = list.map(team => {
        const isChecked = checkedSet.has(team.code);
        const delCellHtml = side === 'right'
          ? `<td class="center"><button type="button" class="btn btn-danger-solid small btn-del-right-row" data-code="${escapeAttr(team.code)}">刪除</button></td>`
          : '';
        return `
          <tr class="${isChecked ? 'is-checked' : ''}" draggable="true" data-side="${side}" data-code="${escapeAttr(team.code)}">
            <td class="center"><input type="checkbox" class="submit-row-checkbox row-chk" data-code="${escapeAttr(team.code)}" ${isChecked ? 'checked' : ''} aria-label="選取 ${escapeAttr(team.code)} ${escapeAttr(team.name)}"></td>
            <td class="center"><span class="shuttle-drag-handle" title="拖曳移動">⋮⋮</span></td>
            <td style="font-weight: 600; color: #14264b;">${escapeAttr(team.code)}</td>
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
    const devBtnIds = [
      'btn-clear-all-inventory',
      'btn-clear-all-sample',
      'btn-view-sample'
    ];
    devBtnIds.forEach(id => {
      const btn = $(id);
      if (btn) btn.classList.toggle('hidden', !demo);
    });

    const navRight = document.querySelector('.top-navbar .nav-right');
    if (navRight) {
      let resetAllBtn = $('btn-global-demo-reset');
      if (demo) {
        if (!resetAllBtn) {
          resetAllBtn = document.createElement('button');
          resetAllBtn.type = 'button';
          resetAllBtn.id = 'btn-global-demo-reset';
          resetAllBtn.className = 'btn danger small';
          resetAllBtn.style.marginRight = '12px';
          resetAllBtn.textContent = '重置全站展示資料';
          resetAllBtn.title = '清除所有模組快取並還原為初始展示資料';
          resetAllBtn.addEventListener('click', () => {
            confirmModal(
              '確定要清除全站所有模組的展示快取資料，並還原為初始狀態嗎？',
              { title: '重置全站展示資料', okClass: 'btn btn-danger-solid', okText: '確定重置' },
              () => {
                clearAllCtaStorage();
                try {
                  Object.keys(sessionStorage).forEach(k => {
                    if (k.toLowerCase().startsWith('cta_') && k !== 'cta_demo_mode') {
                      sessionStorage.removeItem(k);
                    }
                  });
                } catch (_) {}
                toast('已清除全站展示快取，即將重新載入...');
                setTimeout(() => window.location.reload(), 350);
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
    if (s === '待匯款' || s === '待列帳' || s === '待領取' || s === '待簽收' || s === '編輯中') return 'remit-wait';
    if (s === '已列帳' || s === '已領取' || s === '已簽收') return 'approved';
    if (s === '未編輯') return 'draft';
    return 'approved';
  };

  const escapeHtml = escapeAttr;
  const ASSET_VERSION = '453';

  const CONFIG = Object.assign({
    assetVersion: ASSET_VERSION,
    enableApi: false,
    apiBaseUrl: '/api',
    defaultUser: { ldap: 'su02', name: '蘇2' }
  }, window.CTA_CONFIG || {});

  const jsonUrl = (relPath) => {
    const cleanPath = String(relPath || '').split('?')[0];
    return `${cleanPath}?v=${CONFIG.assetVersion}`;
  };

  const fetchJson = (relPath) =>
    fetch(jsonUrl(relPath), { cache: 'no-store' })
      .then(res => (res && res.ok ? res.json() : null))
      .catch(() => null);

  const getCurrentUser = () => {
    try {
      const raw = sessionStorage.getItem('cta_current_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.name) return parsed;
      }
    } catch (_) {}
    return { ...CONFIG.defaultUser };
  };

  const getOperatorName = () => getCurrentUser().name || '蘇2';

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

  let quotaWarnedRecently = false;
  const safeSetStorage = (key, dataObj) => {
    try {
      const serialized = typeof dataObj === 'string' ? dataObj : JSON.stringify(dataObj);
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
          ? '瀏覽器暫存空間（localStorage）已滿，部分變更可能無法持久化儲存，請先清除舊快取！'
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
        if (parsed && parsed.goodsDatasets && parsed.inquireDatasets) return parsed;
      }
    } catch (_) {}

    const [gData, iqData] = await Promise.all([
      fetchJson('json/goods_data.json'),
      fetchJson('json/inquire_goods_data.json')
    ]);

    const state = {
      goodsDatasets: (gData && gData.goodsDatasets && typeof gData.goodsDatasets === 'object') ? gData.goodsDatasets : {},
      inquireDatasets: (iqData && iqData.inquireDatasets && typeof iqData.inquireDatasets === 'object') ? iqData.inquireDatasets : {},
      goodsItemOptions: (iqData && Array.isArray(iqData.goodsItemOptions) && iqData.goodsItemOptions.length > 0)
        ? iqData.goodsItemOptions
        : ['生育禮盒', '飛天', '賀匾', '法船']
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
    } catch (_) {}

    const [expData, revData, remData, iqData] = await Promise.all([
      fetchJson('json/expenses_data.json'),
      fetchJson('json/review_expenses_data.json'),
      fetchJson('json/remit_expenses_data.json'),
      fetchJson('json/inquire_expenses_data.json')
    ]);

    const state = {
      workflowSchemaVersion: 445,
      expenseDatasets: (expData && expData.expenseDatasets && typeof expData.expenseDatasets === 'object') ? expData.expenseDatasets : {},
      reviewDatasets: (revData && revData.reviewDatasets && typeof revData.reviewDatasets === 'object') ? revData.reviewDatasets : {},
      remitDatasets: (remData && remData.remitDatasets && typeof remData.remitDatasets === 'object') ? remData.remitDatasets : {},
      inquireDatasets: (iqData && iqData.inquireDatasets && typeof iqData.inquireDatasets === 'object') ? iqData.inquireDatasets : {},
      expenseItemsByCategory: (iqData && iqData.expenseItemsByCategory && typeof iqData.expenseItemsByCategory === 'object')
        ? iqData.expenseItemsByCategory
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


  // ==================== 十四、共用倉庫層級三選一元件（本會 / 中繼 / 作業區） ====================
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
      if (tier === 'region') return '中繼倉庫';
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
          errorMsg = '請先選擇「中繼倉庫」！';
        }
      } else {
        relay = regSel ? regSel.value.trim() : '';
        warehouse = areaSel ? areaSel.value.trim() : '';
        if (validate) {
          if (!relay) {
            if (regSel) regSel.classList.add('highlight-error');
            invalidEl = regSel;
            errorMsg = '請先選擇「中繼倉庫」，再選擇「作業區倉庫」！';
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

  window.CTA = Object.assign(window.CTA || {}, {
    ASSET_VERSION, CONFIG, jsonUrl, fetchJson, resolveAreaByHeqi,
    GOODS_WORKFLOW_STORAGE_KEY, EXPENSES_WORKFLOW_STORAGE_KEY,
    loadGoodsWorkflowState, saveGoodsWorkflowState, syncGoodsRecordAcrossWorkflow, markGoodsReceivedAcrossWorkflow,
    loadExpensesWorkflowState, saveExpensesWorkflowState, syncExpenseRecordAcrossWorkflow,
    getCurrentUser, getOperatorName,
    DEFAULT_LDAP_DIRECTORY, mergeLdapDirectory,
    safeSetStorage, createDebouncedStorageSaver,
    escapeHtml, sanitizeModalHtml, getStatusBadgeClass, isDemoMode,
    createShuttleBox, createWarehouseTierSelector, createTableSorter,
    $, cleanTrim, stripLeadingSpace, money, escapeAttr,
    toHyphenDate, toSlashDate, getTodayDates, getNowMsRecord, syncRecordedFloorMs, parseTimestampMs, getRecordTimeMs,
    toast, alert: alertModal, closeAlert, confirm: confirmModal, closeConfirm, registerModalEsc,
    getPageList, createPagination,
    resolveOptionKey, measureControlTextWidth, syncComboAutoWidth, bindSelectAutoWidth, createComboSelect,
    bindFormLeaveGuard,
    openPersonSelectModal, closePersonSelectModal, lookupMemberByCode,
    sortByApplyDateDesc,
    clearAllCtaStorage,
    compareIdAsc, sortMembersByUnit, bindShuttleDropZone
  });
})();
