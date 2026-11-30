document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, escapeAttr, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;

  const SETUP_CREW_STORAGE_KEY = 'cta_setupcrew_state_v1';

  let ldapDirectory = {};          // { 'test1': '蘇1', 'test2': '林1', 'test3': '王1', ... }
  let allTeams = [];               // [{ code, name }]
  let savedCrewAssignments = {};   // { 'test1': ['ETE03', ...], 'test2': ['ETE05', ...], ... }
  let activeLdap = '';
  let draftAssignedCodes = [];     // 目前人員右側的組隊代碼陣列

  let shuttleBox = null;

  const saveStateToLocalStorage = () => {
    try {
      localStorage.setItem(SETUP_CREW_STORAGE_KEY, JSON.stringify({
        crewAssignments: savedCrewAssignments
      }));
    } catch (err) {
      console.error('儲存人員設定失敗：', err);
    }
  };

  const loadInitialData = async () => {
    let baseData = null;
    try {
      const [sharedRes, res] = await Promise.all([
        fetch('json/shared_master.json?v=429', { cache: 'no-store' }),
        fetch('json/setup_crew_data.json?v=429', { cache: 'no-store' })
      ]);
      const sharedJson = (sharedRes && sharedRes.ok) ? await sharedRes.json() : {};
      const pageJson = (res && res.ok) ? await res.json() : {};
      baseData = Object.assign({}, sharedJson, pageJson);
    } catch (err) {
      console.error('讀取 setup_crew_data.json 失敗：', err);
    }

    let cachedAssignments = null;
    try {
      const raw = localStorage.getItem(SETUP_CREW_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.crewAssignments && typeof parsed.crewAssignments === 'object') {
          cachedAssignments = parsed.crewAssignments;
          if ('allTeams' in parsed || 'ldapDirectory' in parsed) {
            localStorage.setItem(SETUP_CREW_STORAGE_KEY, JSON.stringify({ crewAssignments: cachedAssignments }));
          }
        }
      }
    } catch (_) {}

    if (baseData && typeof baseData === 'object') {
      const fallbackLdap = {
        chang01: '張1', chang02: '張2', lin01: '林1', lin02: '林2',
        su02: '蘇2', chiu01: '丘1', huang01: '黃1',
        kuo01: '郭1', kuo02: '郭2', wang01: '王1',
        chen01: '陳1', wu01: '吳1', test1: '蘇1', test2: '林1', test3: '王1'
      };
      const mergedLdap = Object.assign(
        {},
        fallbackLdap,
        (baseData.ldapDirectory && typeof baseData.ldapDirectory === 'object') ? baseData.ldapDirectory : {}
      );
      delete mergedLdap.shih01;
      delete mergedLdap.wang02;
      ldapDirectory = mergedLdap;
      allTeams = Array.isArray(baseData.allTeams) ? baseData.allTeams : [];
    }

    const rawAssign = cachedAssignments !== null
      ? cachedAssignments
      : ((baseData && baseData.crewAssignments && typeof baseData.crewAssignments === 'object') ? baseData.crewAssignments : {});
    savedCrewAssignments = { ...rawAssign };
    delete savedCrewAssignments.shih01;
    delete savedCrewAssignments.wang02;

    activeLdap = '';
    if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
  };

  const ldapInput = $('ldap-account-input');

  const resolveLdapKey = (rawVal) => {
    const cleaned = cleanTrim(rawVal);
    if (!cleaned) return '';
    const lower = cleaned.toLowerCase();
    const exactEntry = Object.entries(ldapDirectory).find(([ldap]) => ldap.toLowerCase() === lower);
    return exactEntry ? exactEntry[0] : '';
  };

  const formatPersonDisplay = (ldap) => {
    if (!ldap) return '';
    const name = ldapDirectory[ldap];
    return name ? `${name} (${ldap})` : ldap;
  };

  ldapInput.addEventListener('input', () => {
    ldapInput.classList.remove('highlight-error');
  });

  ldapInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeSearch();
    }
  });

  const getSavedCodesForLdap = (ldap) => {
    const raw = savedCrewAssignments[ldap];
    return Array.isArray(raw) ? [...raw] : [];
  };

  const isCrewDirty = () => {
    if (!activeLdap) return false;
    const saved = getSavedCodesForLdap(activeLdap);
    if (saved.length !== draftAssignedCodes.length) return true;
    const savedSet = new Set(saved);
    return draftAssignedCodes.some(c => !savedSet.has(c));
  };

  const syncDirtyStatusUI = () => {
    const dirty = isCrewDirty();
    const hintEl = $('dirty-status-hint');
    const resetBtn = $('btn-reset-crew');
    if (hintEl) {
      hintEl.textContent = dirty
        ? '您已調整組隊配置，請點擊「儲存」生效。'
        : '目前尚未有未儲存的變更';
      hintEl.style.color = dirty ? '#0869ed' : '#64748b';
      hintEl.style.fontWeight = dirty ? '600' : '400';
    }
    if (resetBtn) {
      resetBtn.disabled = !dirty;
    }
  };

  const loadLdapIntoDraft = (ldap) => {
    if (!ldap) {
      activeLdap = '';
      if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
      return;
    }
    activeLdap = ldap;
    if ($('shuttle-panel')) $('shuttle-panel').classList.remove('hidden');
    draftAssignedCodes = getSavedCodesForLdap(ldap);
    if (shuttleBox) shuttleBox.clearSelectionAndFilters();
    const personName = ldapDirectory[ldap] || ldap;
    $('notice-person-name').textContent = personName;
    $('right-person-label').textContent = personName;
    renderBothTables();
  };

  shuttleBox = window.CTA.createShuttleBox({
    getAllItems: () => allTeams,
    getAssignedCodes: () => draftAssignedCodes,
    setAssignedCodes: (next) => { draftAssignedCodes = next; },
    onAfterChange: syncDirtyStatusUI
  });

  const renderBothTables = () => shuttleBox.render();

  // 查詢 LDAP 帳號所屬組隊
  const executeSearch = async () => {
    await dataReady;
    const rawVal = cleanTrim(ldapInput.value);
    ldapInput.value = rawVal;
    ldapInput.classList.remove('highlight-error');

    if (!rawVal) {
      ldapInput.classList.add('highlight-error');
      openAlertModal('請先輸入「LDAP帳號」！', () => ldapInput.focus());
      return;
    }

    const matchedLdap = resolveLdapKey(rawVal);
    if (!matchedLdap) {
      ldapInput.classList.add('highlight-error');
      openAlertModal('此 LDAP 帳號無效！', () => ldapInput.focus());
      return;
    }

    const runQuery = () => {
      ldapInput.value = matchedLdap;
      $('table-loading').classList.remove('hidden');
      setTimeout(() => {
        loadLdapIntoDraft(matchedLdap);
        $('table-loading').classList.add('hidden');
      }, 150);
    };

    if (isCrewDirty() && activeLdap && activeLdap !== matchedLdap) {
      openConfirmModal(
        `「${escapeAttr(formatPersonDisplay(activeLdap))}」的組隊變更尚未儲存，確定要切換查詢「${escapeAttr(formatPersonDisplay(matchedLdap))}」嗎？`,
        { title: '切換人員確認', okClass: 'btn primary', okText: '確定' },
        runQuery
      );
    } else {
      runQuery();
    }
  };

  $('btn-search').addEventListener('click', executeSearch);

  $('btn-reset').addEventListener('click', () => {
    const runReset = () => {
      ldapInput.value = '';
      ldapInput.classList.remove('highlight-error');
      activeLdap = '';
      draftAssignedCodes = [];
      if (shuttleBox) shuttleBox.clearSelectionAndFilters();
      if ($('shuttle-panel')) $('shuttle-panel').classList.add('hidden');
    };

    if (isCrewDirty()) {
      openConfirmModal(
        `「${escapeAttr(formatPersonDisplay(activeLdap))}」的組隊變更尚未儲存，確定要清除嗎？`,
        { title: '清除確認', okClass: 'btn primary', okText: '確定' },
        runReset
      );
    } else {
      runReset();
    }
  });

  // 還原變更
  $('btn-reset-crew').addEventListener('click', () => {
    if (!isCrewDirty()) return;
    openConfirmModal(
      `確定要還原「<strong>${escapeAttr(formatPersonDisplay(activeLdap))}</strong>」尚未儲存的組隊變更嗎？`,
      { title: '還原確認', okClass: 'btn primary', okText: '確定' },
      () => {
        loadLdapIntoDraft(activeLdap);
        toast(`已還原「${formatPersonDisplay(activeLdap)}」的組隊設定`);
      }
    );
  });

  // 儲存人員組隊設定
  $('btn-save-crew').addEventListener('click', () => {
    if (!activeLdap) return;
    openConfirmModal(
      `確定要儲存「<strong>${escapeAttr(formatPersonDisplay(activeLdap))}</strong>」的所屬組隊設定（共 ${draftAssignedCodes.length} 筆）嗎？`,
      { title: '儲存確認', okClass: 'btn primary', okText: '確定' },
      () => {
        savedCrewAssignments[activeLdap] = [...draftAssignedCodes];
        saveStateToLocalStorage();
        syncDirtyStatusUI();
        toast(`已成功儲存「${formatPersonDisplay(activeLdap)}」的所屬組隊設定（共 ${draftAssignedCodes.length} 筆）。`);
      }
    );
  });

  window.CTA.bindFormLeaveGuard({
    isActive: () => isCrewDirty()
  });


  // ==================== 清空名單 & 觀看範例 / 套用範例 ====================
  const fetchFreshSetupCrewJson = async () => {
    const [sharedRes, res] = await Promise.all([fetch('json/shared_master.json?v=' + Date.now(), { cache: 'no-store' }), fetch('json/setup_crew_data.json?v=' + Date.now(), { cache: 'no-store' })]); if (!res || !res.ok) throw new Error('無法讀取 setup_crew_data.json'); const sObj = (sharedRes && sharedRes.ok) ? await sharedRes.json() : {}; const pObj = await res.json(); return Object.assign({}, sObj, pObj);
  };

  $('btn-clear-all-sample').addEventListener('click', () => {
    openConfirmModal(
      '確定要清空所有人員的所屬組隊設定與瀏覽器快取嗎？<br>清空後所有人員組隊配置將歸零（可隨時點擊「觀看範例」重新套用）。',
      { title: '清空名單確認', okClass: 'btn btn-danger-solid', okText: '確定清空' },
      () => {
        try { localStorage.removeItem(SETUP_CREW_STORAGE_KEY); } catch (_) {}
        savedCrewAssignments = {};
        draftAssignedCodes = [];
        if (shuttleBox) shuttleBox.clearSelectionAndFilters();
        saveStateToLocalStorage();
        if (activeLdap) renderBothTables();
        toast('已清空所有人員組隊設定與快取。');
      }
    );
  });

  const closeSampleModal = () => $('sample-data-modal').classList.add('hidden');
  $('close-sample-modal').addEventListener('click', closeSampleModal);
  $('btn-sample-modal-close').addEventListener('click', closeSampleModal);
  window.CTA.registerModalEsc('sample-data-modal', closeSampleModal);

  let cachedFreshCrewSample = null;

  $('btn-view-sample').addEventListener('click', async () => {
    await dataReady;
    try {
      cachedFreshCrewSample = await fetchFreshSetupCrewJson();
    } catch (_) {
      cachedFreshCrewSample = { ldapDirectory, allTeams, crewAssignments: savedCrewAssignments };
    }
    const sampleLdap = cachedFreshCrewSample.ldapDirectory || ldapDirectory;
    const sampleAssign = cachedFreshCrewSample.crewAssignments || {};
    const teamNameMap = new Map((cachedFreshCrewSample.allTeams || allTeams).map(t => [t.code, t.name]));
    const ldapEntries = Object.entries(sampleLdap).sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base', numeric: true }));

    $('sample-modal-title').textContent = '人員設定｜預設 LDAP 人員與所屬組隊範例總表';
    $('sample-data-modal-body').innerHTML = `
      <div style="background: #eef5ff; border: 1px solid #c9ddf8; border-radius: 8px; padding: 12px 16px; margin-bottom: 18px; color: #14264b; font-size: 14px; line-height: 1.65;">
        <strong>操作說明：</strong><br>
        • 下表為系統預設可用之 <strong>LDAP 帳號</strong> 與各人員所屬和氣組隊範例。<br>
        • 點擊下方「<strong>套用此範例資料至系統</strong>」，會自動清除瀏覽器舊快取並載入此份最新名單。
      </div>

      <div class="table-scroll" style="background: #fff;">
        <table class="detail-table" style="min-width: 680px;">
          <thead>
            <tr>
              <th class="center" style="width: 68px;">序號</th>
              <th style="width: 140px;">LDAP 帳號</th>
              <th style="width: 120px;">姓名</th>
              <th>預設所屬組隊</th>
            </tr>
          </thead>
          <tbody>
            ${ldapEntries.map(([code, name], idx) => {
              const codes = Array.isArray(sampleAssign[code]) ? sampleAssign[code] : [];
              const teamsText = codes.length > 0
                ? codes.map(c => `${escapeAttr(teamNameMap.get(c) || c)} (${escapeAttr(c)})`).join('、')
                : '<span class="blank">尚未分配組隊</span>';
              return `
                <tr>
                  <td class="center">${idx + 1}</td>
                  <td style="font-weight: 600; color: #0869ed;">${escapeAttr(code)}</td>
                  <td style="font-weight: 600;">${escapeAttr(name)}</td>
                  <td>${teamsText}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    $('sample-data-modal').classList.remove('hidden');
  });

  $('btn-load-sample-data').addEventListener('click', async () => {
    try { localStorage.removeItem(SETUP_CREW_STORAGE_KEY); } catch (_) {}
    const fresh = cachedFreshCrewSample || await fetchFreshSetupCrewJson();
    if (fresh && typeof fresh === 'object') {
      if (fresh.ldapDirectory && typeof fresh.ldapDirectory === 'object') {
        ldapDirectory = { ...fresh.ldapDirectory };
      }
      if (Array.isArray(fresh.allTeams)) {
        allTeams = fresh.allTeams;
      }
      savedCrewAssignments = (fresh.crewAssignments && typeof fresh.crewAssignments === 'object')
        ? JSON.parse(JSON.stringify(fresh.crewAssignments))
        : {};
    }
    saveStateToLocalStorage();
    closeSampleModal();
    if (activeLdap && ldapDirectory[activeLdap]) {
      loadLdapIntoDraft(activeLdap);
    }
    toast('已清除舊快取並套用最新範例資料至系統。');
  });

  const dataReady = loadInitialData();
});
