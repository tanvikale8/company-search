// Screen code only. All matching happens in search.js.
(function () {
  'use strict';
  const { search, loadCompanies, TIER } = window.CompanySearch;
  const PAGE_SIZE = 20;

  const input = document.getElementById('query');
  const message = document.getElementById('message');
  const list = document.getElementById('results');
  const suggestions = document.getElementById('suggestions');
  const more = document.getElementById('more');

  let companies = [];
  let results = [];
  let shown = 0;

  const MESSAGES = {
    empty: 'Type a name, former name or company number.',
    'too-vague': 'Add more of the name (at least 3 characters). Words like "Private Limited" are not enough.',
    'too-long': 'That is too long. Use up to 100 characters.',
    'no-match': 'No company matches. Try fewer words, a former name or the company number.'
  };

  // textContent (never innerHTML), so typed or loaded text is never run as code.
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function reason(result) {
    if (result.matchedOn === 'number') {
      return result.tier === TIER.NUMBER ? 'Exact company number' : 'Part of the company number';
    }
    const which = result.matchedOn === 'former' ? 'former name' : 'current name';
    return {
      [TIER.FULL_NAME]: 'Exact ' + which,
      [TIER.CORE_NAME]: 'Close match on ' + which,
      [TIER.PARTIAL]: 'Partial match on ' + which,
      [TIER.SPELLING]: 'Possible spelling match on ' + which
    }[result.tier];
  }

  const formatDate = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN',
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const formatRupees = value => new Intl.NumberFormat('en-IN',
    { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value));

  function card(result) {
    const c = result.company;
    const item = el('li');
    item.append(el('h2', c.name));
    if (c.old_name) item.append(el('p', 'Formerly ' + c.old_name, 'former'));
    item.append(el('p', reason(result), 'reason'));

    const details = el('dl');
    [['Company number', c.company_number], ['State', c.state],
     ['Incorporated', formatDate(c.incorporated)], ['Status', c.status],
     ['Paid-up capital', formatRupees(c.paid_up_capital_inr)]].forEach(([label, value]) => {
      const pair = el('div');
      const dd = el('dd', value);
      if (label === 'Status') dd.className = value === 'Active' ? 'active' : 'inactive';
      pair.append(el('dt', label), dd);
      details.append(pair);
    });
    item.append(details);
    return item;
  }

  function showMore() {
    results.slice(shown, shown + PAGE_SIZE).forEach(r => list.append(card(r)));
    shown = Math.min(shown + PAGE_SIZE, results.length);
    more.hidden = shown >= results.length;
    more.textContent = 'Show more (' + (results.length - shown) + ' left)';
  }

  function run() {
    const outcome = search(input.value, companies);
    results = outcome.results;
    shown = 0;
    list.replaceChildren();
    suggestions.replaceChildren();
    message.textContent = outcome.status === 'ok'
      ? results.length + (results.length === 1 ? ' company found' : ' companies found')
      : MESSAGES[outcome.status];

    outcome.suggestions.forEach(c => {
      const button = el('button', 'Did you mean ' + c.company_number + ' (' + c.name + ')?');
      button.type = 'button';
      button.addEventListener('click', () => { input.value = c.company_number; run(); });
      suggestions.append(button);
    });
    showMore();
  }

  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(run, 150); // wait for a pause in typing
  });
  more.addEventListener('click', showMore);

  loadCompanies('companies.csv').then(loaded => {
    companies = loaded;
    input.disabled = false;
    input.focus();
    run();
  }).catch(() => {
    message.textContent = 'The company list could not be loaded. Refresh the page to try again. ' +
      'If you opened the file directly, start a local server instead (see README).';
  });
})();
