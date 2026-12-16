document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const { $, cleanTrim, money, escapeHtml, fetchJson, alert: alertModal, openPersonSelectModal, createPagination } = window.CTA;
  const getCurrentYear = () => String(new Date().getFullYear());

  let baseMasterJson = null;
  let baseDataJson = null;
  let masterMembers = [];
  let dataEntries = [];
  let currentPaymentsList = [];
  let currentRange = { startYear: getCurrentYear(), endYear: getCurrentYear() };

  const refreshLatestData = () => {
    const wfCache = window.CTA.getMemberChangesWorkflowCache();
    masterMembers = (wfCache && Array.isArray(wfCache.dbMembers) && wfCache.dbMembers.length > 0)
      ? wfCache.dbMembers
      : ((baseMasterJson && Array.isArray(baseMasterJson.members)) ? baseMasterJson.members : []);
    dataEntries = window.CTA.getLatestDatasets(baseDataJson || []);
  };

  const dataReady = Promise.all([
    fetchJson('json/member_master.json'),
    fetchJson('json/data.json')
  ]).then(([mmJson, dJson]) => {
    baseMasterJson = mmJson;
    baseDataJson = dJson;
    refreshLatestData();
  }).catch(err => {
    console.error('載入歷史繳款資料失敗：', err);
  });

  const padCode = (raw) => {
    const cleaned = cleanTrim(raw);
    const digits = cleaned.replace(/\D/g, '');
    return (digits && digits.length < 5) ? digits.padStart(5, '0') : cleaned;
  };

  const buildDirectory = () => {
    const map = new Map();
    const upsertPerson = (item) => {
      if (!item || !item.name) return;
      const uType = item.unitType || item.unit || '組';
      const isFemale = item.gender === '女' || uType === '組';
      const m = String(item.member || '').trim();
      const c = isFemale ? '' : String(item.charity || '').trim();
      const key = `${item.name}|${m}|${c}|${uType}`;
      if (!map.has(key)) {
        map.set(key, {
          name: item.name || '',
          dharmaName: item.dharmaName || '—',
          member: m,
          charity: c,
          unitType: uType,
          heqi: item.heqi || '',
          teamName: item.teamName || [item.heqi, item.xieli].filter(Boolean).join(' ')
        });
      }
    };

    masterMembers.forEach(upsertPerson);
    dataEntries.forEach(ds => {
      (ds.rows || []).forEach(r => upsertPerson({
        ...r,
        unitType: ds.unit || '組',
        heqi: ds.heqi || '',
        xieli: ds.xieli || ''
      }));
    });

    return Array.from(map.values());
  };

  const collectPaymentsForPerson = (person, startYear, endYear) => {
    const sy = Number(startYear);
    const ey = Number(endYear);
    const seen = new Set();
    const collected = [];
    let resolvedUnit = person.teamName || person.heqi || '—';

    const isSamePerson = (r, dsUnit) => {
      if (!r) return false;
      if (person.unitType && dsUnit && person.unitType !== dsUnit) {
        return false;
      }
      if (person.member && r.member === person.member && (!person.name || r.name === person.name)) return true;
      if (person.charity && r.charity === person.charity && (!person.name || r.name === person.name)) return true;
      if (!person.member && !person.charity && person.name && r.name === person.name) return true;
      return false;
    };

    const addPayments = (yearStr, heqi, xieli, unitType, r) => {
      const yNum = Number(yearStr);
      if (yNum < sy || yNum > ey) return;
      if (heqi) {
        const cleanX = String(xieli || '').replace(/\s*\((?:隊|組)\)\s*$/, '').trim();
        resolvedUnit = cleanX ? `${heqi} - ${cleanX} (${unitType})` : `${heqi} (${unitType})`;
      }
      const cleanXUnit = String(xieli || '').replace(/\s*\((?:隊|組)\)\s*$/, '').trim();
      const fallbackUnitLabel = heqi ? (cleanXUnit ? `${heqi} - ${cleanXUnit} (${unitType})` : `${heqi} (${unitType})`) : '—';
      (r.payments || []).forEach(p => {
        const m = Number(p.month || 0);
        const pUnit = p.paidUnit || fallbackUnitLabel;
        const dedupKey = `${yNum}-${m}-${pUnit}-${p.date || ''}-${p.amount || 0}`;
        if (seen.has(dedupKey)) return;
        seen.add(dedupKey);
        collected.push({
          year: yNum,
          month: m,
          paidUnit: pUnit,
          date: p.date || '',
          settleDate: p.settleDate || '',
          ledgerDate: p.ledgerDate || '',
          amount: Number(p.amount || 0)
        });
      });
    };

    dataEntries.forEach(ds => {
      (ds.rows || []).forEach(r => {
        if (isSamePerson(r, ds.unit)) {
          addPayments(ds.year, ds.heqi, ds.xieli, ds.unit || '組', r);
        }
      });
    });



    collected.sort((a, b) => (b.year - a.year) || (b.month - a.month) || String(b.date).localeCompare(String(a.date)));
    return { payments: collected, unitLabel: resolvedUnit };
  };

  const renderPaymentsTable = () => {
    const tbody = $('hp-tbody');
    if (currentPaymentsList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty" style="padding: 28px;">此年份區間尚無繳款紀錄</td></tr>';
      pager.render(0, 1, 1);
      return;
    }

    const perPage = pager.getPerPage();
    const totalPages = Math.max(1, Math.ceil(currentPaymentsList.length / perPage));
    const curPage = Math.min(Math.max(1, pager.getPage()), totalPages);
    const startIdx = (curPage - 1) * perPage;
    const pageRows = currentPaymentsList.slice(startIdx, startIdx + perPage);

    pager.render(currentPaymentsList.length, totalPages, curPage);

    tbody.innerHTML = pageRows.map((p, idx) => {
      const monthDisplay = currentRange.startYear !== currentRange.endYear ? `${p.year}/${p.month}月` : `${p.month} 月`;
      return `
        <tr>
          <td class="center">${startIdx + idx + 1}</td>
          <td>${escapeHtml(p.paidUnit || '—')}</td>
          <td>${escapeHtml(p.date || '—')}</td>
          <td class="center">${escapeHtml(monthDisplay)}</td>
          <td>${escapeHtml(p.settleDate || '—')}</td>
          <td>${escapeHtml(p.ledgerDate || '')}</td>
          <td class="num-col">${money(p.amount)}</td>
        </tr>
      `;
    }).join('');
  };

  const pager = createPagination({
    onChange: () => renderPaymentsTable()
  });

  const renderHistoryResult = (person, startYear, endYear) => {
    const { payments, unitLabel } = collectPaymentsForPerson(person, startYear, endYear);
    currentPaymentsList = payments;
    currentRange = { startYear, endYear };

    $('hp-info-member').textContent = person.member || '—';
    $('hp-info-charity').textContent = person.charity || '—';
    $('hp-info-name').textContent = person.name || '—';
    $('hp-info-unit').textContent = unitLabel || '—';

    const totalSum = payments.reduce((sum, p) => sum + p.amount, 0);
    $('hp-total-count-pill').textContent = `繳費次數：${payments.length}`;
    $('hp-total-amount-pill').textContent = `合計金額：NT$ ${money(totalSum)}`;

    pager.setPage(1);
    renderPaymentsTable();

    $('hp-empty-state').classList.add('hidden');
    $('hp-result-area').classList.remove('hidden');
    $('hp-export-actions').classList.remove('hidden');
    document.title = `歷史繳款紀錄_${window.CTA.getExportTimestamp()}`;
  };

  const executeSearch = async (presetPerson = null) => {
    const startYear = $('hp-start-year').value;
    const endYear = $('hp-end-year').value;
    if (Number(startYear) > Number(endYear)) {
      alertModal('起始年份需小於或等於結束年份，請重新選擇。', () => $('hp-start-year').focus());
      return;
    }

    const inputEl = $('hp-code-input');
    const kw = padCode(inputEl.value);
    inputEl.value = kw;
    inputEl.classList.remove('highlight-error');

    if (!kw && !presetPerson) {
      inputEl.classList.add('highlight-error');
      alertModal('請輸入「委員號 / 慈誠號」再按查詢！', () => inputEl.focus());
      return;
    }

    await dataReady;
    refreshLatestData();

    if (presetPerson) {
      renderHistoryResult(presetPerson, startYear, endYear);
      return;
    }

    const dir = buildDirectory();
    const matches = dir.filter(d => {
      const m = padCode(d.member);
      const c = padCode(d.charity);
      return m === kw || c === kw || d.name === kw;
    });

    if (matches.length === 0) {
      inputEl.classList.add('highlight-error');
      alertModal('查無此委員號 / 慈誠號資料，請確認編號是否正確！', () => inputEl.focus());
      return;
    }

    const triggerRender = (picked) => {
      $('hp-loading').classList.remove('hidden');
      setTimeout(() => {
        renderHistoryResult(picked, startYear, endYear);
        $('hp-loading').classList.add('hidden');
      }, 220);
    };

    if (matches.length > 1) {
      const sorted = [...matches].sort((a, b) => (a.unitType === '組' ? 0 : 1) - (b.unitType === '組' ? 0 : 1));
      openPersonSelectModal(sorted, kw, (picked) => triggerRender(picked));
      return;
    }

    triggerRender(matches[0]);
  };

  $('btn-hp-search').addEventListener('click', () => executeSearch());

  $('hp-code-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeSearch();
    }
  });

  $('hp-code-input').addEventListener('input', (e) => {
    e.target.classList.remove('highlight-error');
  });

  $('btn-hp-reset').addEventListener('click', () => {
    const curYr = getCurrentYear();
    $('hp-start-year').value = curYr;
    $('hp-end-year').value = curYr;
    $('hp-code-input').value = '';
    $('hp-code-input').classList.remove('highlight-error');
    currentPaymentsList = [];
    pager.setPage(1);
    pager.render(0, 1, 1);
    $('hp-result-area').classList.add('hidden');
    $('hp-export-actions').classList.add('hidden');
    $('hp-empty-state').classList.remove('hidden');
    document.title = '收入管理｜歷史繳款紀錄';
  });

  $('btn-print-history').addEventListener('click', () => {
      document.title = `歷史繳款紀錄_${window.CTA.getExportTimestamp()}`;
      window.print();
    });


  window.addEventListener('storage', (e) => {
    if (e.key === 'cta_member_changes_workflow_v4' && baseDataJson) {
      refreshLatestData();
      if (!$('hp-result-area').classList.contains('hidden')) {
        executeSearch();
      }
    }
  });

  (function initFromQueryParams() {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code') || params.get('member') || params.get('charity') || params.get('name') || '';
    const curYr = getCurrentYear();
    const syParam = params.get('startYear') || curYr;
    const eyParam = params.get('endYear') || curYr;
    if ([...$('hp-start-year').options].some(o => o.value === syParam)) $('hp-start-year').value = syParam;
    if ([...$('hp-end-year').options].some(o => o.value === eyParam)) $('hp-end-year').value = eyParam;

    if (codeParam) {
      $('hp-code-input').value = codeParam;
      if (params.get('auto') === '1') {
        dataReady.then(() => {
          const memberParam = params.get('member') || '';
          const charityParam = params.get('charity') || '';
          const nameParam = params.get('name') || '';
          const dir = buildDirectory();
          const exact = dir.find(d =>
            (memberParam && d.member === memberParam && (!nameParam || d.name === nameParam)) ||
            (charityParam && d.charity === charityParam && (!nameParam || d.name === nameParam))
          );
          if (exact) {
            executeSearch(exact);
          } else {
            executeSearch();
          }
        });
      }
    }
  })();
});
