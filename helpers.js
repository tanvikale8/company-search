// Pure helpers for the screen, kept apart from the page so they can be tested.
(function () {
  'use strict';
  const byName = (a, b) => a.company.name.localeCompare(b.company.name) ||
    a.company.incorporated.localeCompare(b.company.incorporated);

  function sortResults(results, mode) {
    if (mode === 'az') return [...results].sort(byName);
    if (mode === 'za') return [...results].sort((a, b) => byName(b, a));
    return results; // "relevance" is the order search.js produced
  }

  // Tiers come from search.js: 1 number, 2 full name, 3 core name, 4 word starts, 5 spelling.
  function matchLabel(r) {
    if (!r.matchedOn) return '';
    if (r.matchedOn === 'number') return r.tier === 1 ? 'Exact CIN' : 'Partial CIN';
    const label = { 2: 'Exact match', 3: 'Strong match', 4: 'Partial match', 5: 'Possible spelling match' }[r.tier];
    return label + (r.matchedOn === 'former' ? ' · former name' : '');
  }

  const FIELDS = ['company_number', 'name', 'old_name', 'state', 'incorporated', 'status', 'paid_up_capital_inr'];
  function toCSV(results) {
    const cell = value => {
      let v = String(value);
      if (/^[=+\-@]/.test(v)) v = "'" + v; // stop spreadsheets running it as a formula
      return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    return [FIELDS, ...results.map(r => FIELDS.map(f => r.company[f]))]
      .map(row => row.map(cell).join(',')).join('\r\n');
  }

  const api = { sortResults, matchLabel, toCSV, FIELDS };
  if (typeof module !== 'undefined') module.exports = api;
  else window.Helpers = api;
})();
