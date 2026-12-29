// Screen code only. Matching is in search.js; sorting, labels and CSV are in helpers.js.
(function () {
  'use strict';
  const { search, loadCompanies, applyFilters } = window.CompanySearch;
  const { sortResults, matchLabel, toCSV } = window.Helpers;
  const PAGE_SIZE = 20;
  const $ = id => document.getElementById(id);
  const input = $('query'), auto = $('auto'), erase = $('erase'), list = $('results'), more = $('more');
  const stateSelect = $('state'), statusSelect = $('status'), sortSelect = $('sort');
  const message = $('message'), details = $('details'), exportButton = $('export');
  let companies = [], results = [], shown = 0, active = -1, options = [], timer;
  const MESSAGES = {
    empty: 'Type a name, former name or company number.',
    'too-vague': 'Add more of the name (at least 3 characters). Words like "Private Limited" are not enough.',
    'too-long': 'That is too long. Use up to 100 characters.',
    'no-match': 'No company matches your search.'
  };

  // textContent (never innerHTML), so typed or loaded text is never run as code.
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  const formatDate = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN',
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const formatRupees = value => new Intl.NumberFormat('en-IN',
    { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value));

  const badge = (text, kind) => el('span', text, 'badge ' + (kind || ''));
  const statusBadge = c => badge(c.status, c.status === 'Active' ? 'active' : 'inactive');
  function button(text, onClick) {
    const b = el('button', text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function card(result) {
    const c = result.company, item = el('li', '', 'card'), badges = el('p', '', 'badges');
    badges.append(statusBadge(c));
    if (matchLabel(result)) badges.append(badge(matchLabel(result)));
    item.append(badges, el('h2', c.name));
    if (c.old_name) item.append(el('p', 'Formerly ' + c.old_name, 'muted'));
    item.append(el('p', c.company_number, 'cin'), el('p', c.state + ' · Incorporated ' + formatDate(c.incorporated), 'muted'));
    const view = button('View details', () => openDetails(c));
    view.setAttribute('aria-label', 'View details of ' + c.name + ', ' + c.company_number);
    item.append(view);
    return item;
  }

  function openDetails(c) {
    const title = el('h2', c.name), data = el('dl'), actions = el('div');
    title.id = 'detail-name';
    [['CIN', c.company_number], ['Former name', c.old_name || 'None recorded'], ['State', c.state],
     ['Incorporated', formatDate(c.incorporated)], ['Status', c.status],
     ['Paid-up capital', formatRupees(c.paid_up_capital_inr)]].forEach(([k, v]) => data.append(el('dt', k), el('dd', v)));
    const copy = button('Copy CIN', () => {
      Promise.resolve().then(() => navigator.clipboard.writeText(c.company_number))
        .then(() => { copy.textContent = 'Copied'; })
        .catch(() => { copy.textContent = 'Could not copy. Select the CIN above.'; });
    });
    actions.append(copy, button('Close', () => details.close()));
    details.replaceChildren(title, data, actions);
    details.showModal();
  }

  function showMore() {
    results.slice(shown, shown + PAGE_SIZE).forEach(r => list.append(card(r)));
    shown = Math.min(shown + PAGE_SIZE, results.length);
    more.hidden = shown >= results.length;
    more.textContent = 'Show more (' + (results.length - shown) + ' left)';
  }

  function drawChips(filtering) {
    const chips = $('chips');
    chips.replaceChildren();
    [['State', stateSelect], ['Status', statusSelect]].forEach(([label, select]) => {
      if (!select.value) return;
      const chip = button(label + ': ' + select.value + ' ×', () => { select.value = ''; run(); input.focus(); });
      chip.setAttribute('aria-label', 'Remove filter ' + label + ': ' + select.value);
      chips.append(chip);
    });
    if (filtering) chips.append(button('Clear all filters', () => { stateSelect.value = statusSelect.value = ''; run(); input.focus(); }));
  }

  function run() {
    const outcome = search(input.value, companies);
    const state = stateSelect.value, status = statusSelect.value;
    const filtering = Boolean(state || status);
    let found = outcome.results;
    // No text but a filter chosen: browse the whole list, A to Z.
    const browsing = outcome.status === 'empty' && filtering;
    if (browsing) {
      found = companies.map(company => ({ company })).sort((a, b) =>
        a.company.name.localeCompare(b.company.name) ||
        a.company.incorporated.localeCompare(b.company.incorporated));
    }
    results = sortResults(applyFilters(found, state, status), sortSelect.value);
    drawChips(filtering);
    exportButton.disabled = !results.length;
    erase.hidden = !input.value;
    tips.hidden = outcome.status !== 'no-match';
    shown = 0;
    list.replaceChildren();
    suggestions.replaceChildren();
    const count = n => n + (n === 1 ? ' company' : ' companies');
    const hidden = found.length - results.length;
    if (outcome.status !== 'ok' && !browsing) {
      const typed = input.value.trim();
      message.textContent = typed && !/[a-z0-9]/i.test(typed)
        ? 'Use English letters or numbers to search.'
        : MESSAGES[outcome.status];
    } else if (results.length) {
      message.textContent = count(results.length) + ' found' +
        (hidden && !browsing ? ' (' + hidden + ' more hidden by your filters)' : '');
    } else if (browsing) {
      message.textContent = 'No company has this state and status. Change or clear a filter.';
    } else {
      message.textContent = count(hidden) + ' matched, but your filters hide ' +
        (hidden === 1 ? 'it' : 'them all') + '. Clear the filters to see ' +
        (hidden === 1 ? 'it.' : 'them.');
    }

    outcome.suggestions.forEach(c => {
      suggestions.append(button('Did you mean ' + c.company_number + ' (' + c.name + ')?', () => pick(c)));
    });
    showMore();
  }

  function closeAuto() {
    auto.hidden = true;
    options = [];
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function pick(company) {
    clearTimeout(timer);
    input.value = company.company_number; // the CIN picks exactly this one among namesakes
    closeAuto();
    run();
  }

  function suggest() {
    closeAuto();
    options = applyFilters(search(input.value, companies).results, stateSelect.value, statusSelect.value).slice(0, 6);
    auto.replaceChildren(...options.map((r, i) => {
      const c = r.company, li = el('li');
      li.id = 'option-' + i;
      li.setAttribute('role', 'option');
      li.append(el('strong', c.name), el('small', [c.state, c.status, c.company_number, r.matchedOn === 'former' ? 'formerly ' + c.old_name : ''].filter(Boolean).join(' · ')));
      li.addEventListener('mousedown', e => { e.preventDefault(); pick(c); });
      return li;
    }));
    auto.hidden = !options.length;
    input.setAttribute('aria-expanded', String(!auto.hidden));
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    closeAuto();
    erase.hidden = !input.value;
    timer = setTimeout(() => { run(); suggest(); }, 150); // wait for a pause in typing
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!options.length) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      active = active < 0 ? (step > 0 ? 0 : options.length - 1) : (active + step + options.length) % options.length;
      [...auto.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
      input.setAttribute('aria-activedescendant', 'option-' + active);
      auto.children[active].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      if (active >= 0) return pick(options[active].company);
      clearTimeout(timer);
      closeAuto();
      run();
    } else if (e.key === 'Escape') closeAuto();
  });
  input.addEventListener('blur', closeAuto);
  erase.addEventListener('click', () => { clearTimeout(timer); input.value = ''; closeAuto(); run(); input.focus(); });
  more.addEventListener('click', showMore);
  [stateSelect, statusSelect, sortSelect].forEach(s => s.addEventListener('change', run));
  exportButton.addEventListener('click', () => {
    clearTimeout(timer);
    run(); // export what the current text and filters give
    if (!results.length) return;
    const link = el('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + toCSV(results)], { type: 'text/csv;charset=utf-8' }));
    link.download = 'filesure-companies-' + results.length + '-results.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  loadCompanies('companies.csv').then(loaded => {
    companies = loaded;
    [[stateSelect, 'state'], [statusSelect, 'status']].forEach(([select, key]) => {
      [...new Set(companies.map(c => c[key]))].sort().forEach(v => select.add(new Option(v, v)));
    });
    const live = companies.filter(c => c.status === 'Active').length;
    [['Total companies', companies.length], ['Active', live], ['Not active', companies.length - live],
     ['States covered', stateSelect.options.length - 1]].forEach(([k, v]) => {
      const box = el('div');
      box.append(el('dt', k), el('dd', String(v)));
      $('stats').append(box);
    });
    [input, stateSelect, statusSelect, sortSelect].forEach(x => { x.disabled = false; });
    input.focus({ preventScroll: true });
    run();
  }).catch(() => {
    message.textContent = 'The company list could not be loaded. Check your connection and refresh. ' +
      'If you opened the file directly, start a local server instead (see README).';
  });
})();
