// Search logic only: no screen code here, so it can be tested on its own.
// The same file works in the browser (window.CompanySearch) and in Node (require).
(function () {
  'use strict';

  const MAX_QUERY = 100;      // the longest name in the data is 45 characters
  const MIN_QUERY = 3;
  const MIN_NUMBER_PART = 6;
  const LEGAL_WORDS = ['private', 'limited'];
  const GENERIC_WORDS = [...LEGAL_WORDS, 'india']; // cannot identify a company alone
  const COLUMNS = ['company_number', 'name', 'old_name', 'state', 'incorporated',
                   'status', 'paid_up_capital_inr'];

  // Lower is better.
  const TIER = { NUMBER: 1, FULL_NAME: 2, CORE_NAME: 3, PARTIAL: 4, SPELLING: 5 };

  // ---------- 1. Loading ----------

  // Small CSV reader that copes with quotes, commas inside quotes and Windows line ends.
  function parseCSV(text) {
    const rows = [];
    let row = [], field = '', quoted = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }

    const [header, ...body] = rows.filter(r => r.some(v => v !== ''));
    if (!header) return [];
    return body.map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] || '').trim()])));
  }

  function prepareCSV(text) {
    const records = parseCSV(text);
    if (!records.length || !COLUMNS.every(c => c in records[0])) {
      throw new Error('The company list is empty or has unexpected columns.');
    }
    return records.map(prepare);
  }

  async function loadCompanies(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not load the company list (' + response.status + ').');
    return prepareCSV(await response.text());
  }

  // ---------- 2. Normalising ----------

  function normalise(text) {
    return String(text)
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\b(pvt|private) ?(ltd|limited)\b/g, 'private limited')
      .replace(/\bp (?=(ltd|limited)\b)/g, 'private ')
      .replace(/\bpvt\b/g, 'private')
      .replace(/\bltd\b/g, 'limited')
      .trim();
  }

  function prepareName(name) {
    if (!name) return null;
    const full = normalise(name);
    const words = full.split(' ');
    const core = words.filter(w => !GENERIC_WORDS.includes(w));
    // Neighbouring words glued together, so "bluepeaktrading" can still be found.
    return {
      original: name,
      full,
      core: core.join(' '),
      generic: words.filter(w => GENERIC_WORDS.includes(w)),
      // "uses" records which name words a target takes, so none can be used twice.
      targets: [
        ...words.map((w, i) => ({ word: w, isCore: !GENERIC_WORDS.includes(w), uses: [i] })),
        ...words.slice(1).map((w, i) => ({ word: words[i] + w, isCore: true, uses: [i, i + 1] }))
          .filter((t, i) => !GENERIC_WORDS.includes(words[i]) && !GENERIC_WORDS.includes(words[i + 1]))
      ]
    };
  }

  function prepare(record) {
    return {
      ...record,
      current: prepareName(record.name),
      former: prepareName(record.old_name)
    };
  }

  // ---------- 3. Matching ----------

  // Number of single-letter edits between two words. Swapping neighbours counts as one.
  function editDistance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
      }
    }
    return d[a.length][b.length];
  }

  const allowedEdits = word => word.length <= 3 ? 0 : word.length <= 7 ? 1 : 2;

  // Every way one typed word fits a name: 0 edits for a word beginning, else a spelling match.
  function wordOptions(typed, targets) {
    const options = [];
    for (const t of targets) {
      let edits = null;
      if (t.word.startsWith(typed)) edits = 0;
      else if (Math.abs(t.word.length - typed.length) <= allowedEdits(typed)) {
        const distance = editDistance(typed, t.word);
        if (distance <= allowedEdits(typed)) edits = distance;
      }
      if (edits !== null) options.push({ ...t, edits });
    }
    return options;
  }

  // Also try joining two typed words, so "blue peak" can find "bluepeak".
  function variants(words) {
    const list = [{ words, joined: -1, loose: true }];
    for (let i = 0; i < words.length - 1; i++) {
      list.push({
        words: [...words.slice(0, i), words[i] + words[i + 1], ...words.slice(i + 2)],
        joined: i,
        // A 1 or 2 letter word must not be swallowed as a "spelling mistake".
        loose: words[i].length >= 3 && words[i + 1].length >= 3
      });
    }
    return list;
  }

  // Every typed word must fit, and at least one must be a distinctive word.
  // Returns the total number of spelling edits, or null if the name does not match.
  function wordCost(words, name) {
    let best = null;
    for (const variant of variants(words)) {
      // Legal words ("pvt ltd") never rule a company out.
      const needed = variant.words
        .map((word, i) => ({ word, mustBeExact: i === variant.joined && !variant.loose }))
        .filter(n => !LEGAL_WORDS.includes(n.word));
      if (needed.length > name.full.split(' ').length) continue; // more words than the name has
      const choices = needed.map(n => wordOptions(n.word, name.targets)
        .filter(o => !n.mustBeExact || o.edits === 0));
      const total = cheapest(choices, 0, new Set(), false);
      if (total !== null && (best === null || total < best)) best = total;
    }
    return best;
  }

  // Give each typed word its own name word, using the fewest spelling edits.
  function cheapest(choices, index, used, hasCore) {
    if (index === choices.length) return hasCore ? 0 : null;
    let best = null;
    for (const o of choices[index]) {
      if (o.uses.some(u => used.has(u))) continue;
      o.uses.forEach(u => used.add(u));
      const rest = cheapest(choices, index + 1, used, hasCore || o.isCore);
      o.uses.forEach(u => used.delete(u));
      if (rest !== null && (best === null || rest + o.edits < best)) best = rest + o.edits;
    }
    return best;
  }

  function matchName(query, name) {
    if (!name) return null;
    let tier = null, edits = 0;
    if (query.full === name.full) tier = TIER.FULL_NAME;
    else if (query.core && query.core === name.core) tier = TIER.CORE_NAME;
    else {
      edits = wordCost(query.words, name);
      if (edits === null) return null;
      tier = edits === 0 ? TIER.PARTIAL : TIER.SPELLING;
    }
    // How different "private / limited / india" are: only used to break ties.
    const gap = GENERIC_WORDS.filter(
      w => query.generic.includes(w) !== name.generic.includes(w)).length;
    return { tier, edits, gap };
  }

  const isBetter = (a, b) => a.tier < b.tier || (a.tier === b.tier && a.edits < b.edits);

  // A company can match on both names. Keep the better one; on a tie, the current name.
  function matchCompany(query, company) {
    const current = matchName(query, company.current);
    const former = matchName(query, company.former);
    if (former && (!current || isBetter(former, current))) {
      return { company, ...former, matchedOn: 'former', matchedName: company.old_name };
    }
    return current && { company, ...current, matchedOn: 'current', matchedName: company.name };
  }

  // Order: match quality, spelling edits, current before former, then stable tie-breaks.
  function compareResults(a, b) {
    return a.tier - b.tier ||
      a.edits - b.edits ||
      (a.matchedOn === 'former') - (b.matchedOn === 'former') ||
      a.gap - b.gap ||
      a.company.name.localeCompare(b.company.name) ||
      a.company.incorporated.localeCompare(b.company.incorporated);
  }

  function searchNumber(number, companies) {
    const asResult = (company, tier) =>
      ({ company, tier, edits: 0, gap: 0, matchedOn: 'number', matchedName: company.company_number });
    const exact = companies.find(c => c.company_number === number);
    if (exact) return response('ok', [asResult(exact, TIER.NUMBER)]);
    if (number.length < MIN_NUMBER_PART) return response('too-vague');

    const partial = companies.filter(c => c.company_number.includes(number))
      .map(c => asResult(c, TIER.PARTIAL));
    if (partial.length) return response('ok', partial);

    // One wrong, missing or extra character: suggest it, never present it as a match.
    const near = number.length >= 20
      ? companies.filter(c => editDistance(number, c.company_number) === 1) : [];
    return response('no-match', [], near);
  }

  // status is one of: ok, no-match, empty, too-vague, too-long
  function response(status, results = [], suggestions = []) {
    return { status, results, suggestions };
  }

  function search(text, companies) {
    const raw = String(text || '').trim();
    if (!raw) return response('empty');
    if (raw.length > MAX_QUERY) return response('too-long');

    // Labels copied from documents: "M/s" before a name, "CIN:" before a number.
    const cleaned = raw
      .replace(/^m\s*\/\s*s\b\.?\s*/i, '')
      .replace(/^cin(\s*(no|number))?\b[\s.:#-]*(?=.*\d)/i, '');
    const full = normalise(cleaned);
    const compact = full.replace(/ /g, '').toUpperCase();
    if (compact.length < MIN_QUERY) return response('too-vague');

    // No company name in this list contains a digit, so digits mean a company number.
    // (Use the raw text so "ltd" style rewrites can never touch a number.)
    if (/\d/.test(cleaned)) {
      return searchNumber(cleaned.toUpperCase().replace(/[^A-Z0-9]/g, ''), companies);
    }

    const words = full.split(' ');
    const core = words.filter(w => !GENERIC_WORDS.includes(w));
    if (!core.length) return response('too-vague');
    const query = {
      full, words, core: core.join(' '),
      generic: words.filter(w => GENERIC_WORDS.includes(w))
    };

    let results = companies.map(c => matchCompany(query, c)).filter(Boolean);
    // Spelling guesses are shown only when nothing matches as typed.
    if (results.some(r => r.tier < TIER.SPELLING)) {
      results = results.filter(r => r.tier < TIER.SPELLING);
    }
    // Only when the text as typed found nothing: drop "Ms" / "M s" at the start,
    // or a half-typed "pvt" / "ltd" at the end, and search again.
    if (!results.length) {
      const retry = full.replace(/^(m s|ms|messrs) /, '').replace(/ (pv|lt)$/, '');
      if (retry !== full) return search(retry, companies);
    }
    results.sort(compareResults);
    return response(results.length ? 'ok' : 'no-match', results);
  }

  // Keep the ranked order; "" means "all". Works on search results or plain { company } items.
  function applyFilters(results, state, status) {
    return results.filter(r => (!state || r.company.state === state) &&
                               (!status || r.company.status === status));
  }

  const api = { applyFilters, parseCSV, prepareCSV, loadCompanies, normalise, editDistance, search, TIER };
  if (typeof module !== 'undefined') module.exports = api;
  else window.CompanySearch = api;
})();
