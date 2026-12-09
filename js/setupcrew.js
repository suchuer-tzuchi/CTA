document.addEventListener("DOMContentLoaded", () => {
  const { $, cleanTrim, escapeAttr, toast, alert: openAlertModal, confirm: openConfirmModal } = window.CTA;

  const SETUP_CREW_STORAGE_KEY = 'cta_setupcrew_state_v1';

  let ldapDirectory = {};          // { 'test1': '蘇1', 'test2': '林1', 'test3': '王1', ... }
  let allTeams = [];               // [{ code, name }]
  let savedCrewAssignments = {};   // { 'test1': ['ETE03', ...], 'test2': ['ETE05', ...], ... }
  let activeLdap = '';
  let draftAssignedCodes = [];     // 目前人員右側的組隊代碼陣列

  let shuttleBox = null;

  const crewStore = window.CTA.createDataStore({
    storageKey: SETUP_CREW_STORAGE_KEY,
    jsonPaths: ['json/shared_master.json', 'json/setup_crew_data.json'],
    apiEndpoint: 'setup-crew'
  });

  const saveStateToLocalStorage = () => crewStore.save({ crewAssignments: savedCrewAssignments });

  const loadInitialData = async () => {
    const [sharedRes, loaded] = await Promise.all([
      window.CTA.fetchJson('json/shared_master.json'),
      crewStore.load()
    ]);
    const baseData = Object.assign({}, sharedRes || {}, loaded || {});
    ldapDirectory = window.CTA.mergeLdapDirectory(baseData.ldapDirectory);
    allTeams = Array.isArray(baseData.allTeams) ? baseData.allTeams : [];

    savedCrewAssignments = (baseData.crewAssignments && typeof baseData.crewAssignments === 'object')
      ? { ...baseData.crewAssignments }
      : {};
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

  const syncDirtyStatusUI = () => {};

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
    dirtyUi: { isDirty: isCrewDirty, hintId: 'dirty-status-hint', resetBtnId: 'btn-reset-crew' }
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
      openAlertModal('查無此 LDAP 帳號，請確認後重新輸入。', () => ldapInput.focus());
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

  const dataReady = loadInitialData();
});
