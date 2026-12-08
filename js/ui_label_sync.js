(() => {
  'use strict';

  const LABEL_MAP = {
    '確認送出': '送出',
    '儲存設定': '儲存'
  };

  const normalizeButtons = () => {
    document.querySelectorAll('button.btn').forEach(btn => {
      const txt = (btn.textContent || '').trim();
      if (LABEL_MAP[txt]) {
        btn.textContent = LABEL_MAP[txt];
      }
    });

    // Ensure form footer button order is always: Save/Submit -> Leave -> Delete
    const claimFooter = document.getElementById('claim-form-footer');
    if (claimFooter) {
      const saveBtn = document.getElementById('btn-form-save');
      const leaveBtn = document.getElementById('btn-form-leave');
      const delBtn = document.getElementById('btn-form-delete');
      if (saveBtn && leaveBtn && delBtn) {
        const order = [saveBtn, leaveBtn, delBtn];
        const current = Array.from(claimFooter.children);
        if (current.length === 3 && (current[0] !== saveBtn || current[1] !== leaveBtn || current[2] !== delBtn)) {
          order.forEach(el => claimFooter.appendChild(el));
        }
      }
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    normalizeButtons();
    const observer = new MutationObserver(() => normalizeButtons());
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  });
})();
