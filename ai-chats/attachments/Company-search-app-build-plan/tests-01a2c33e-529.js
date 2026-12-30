// Run with:  node tests.js
// Every expected company number below was looked up in companies.csv.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { parseCSV, prepareCSV, loadCompanies, normalise, search, TIER } = require('./search.js');

const csv = fs.readFileSync(path.join(__dirname, 'companies.csv'), 'utf8');
const companies = prepareCSV(csv);
const numbers = q => search(q, companies).results.map(r => r.company.company_number);
const sorted = list => [...list].sort();

const MANTHAN_LOGISTICS = [
  'U16488TG1997PTC100685', 'U41667KA1994PTC104110', 'U36240MH2012PTC125756',
  'U10105KL2018PLC137675', 'U10578RJ2006PTC147813', 'U98736TG2000PTC157129',
  'U42931RJ2008PTC175761'
];

test('loads all 600 rows', () => assert.strictEqual(companies.length, 600));

test('CSV reader handles quotes, commas and Windows line ends', () => {
  assert.deepStrictEqual(parseCSV('a,b\r\n"one, two","say ""hi"""\r\n'),
    [{ a: 'one, two', b: 'say "hi"' }]);
});

test('wrong file or failed download is reported, not searched', async () => {
  assert.throws(() => prepareCSV('<html>Not found</html>'));
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: false, status: 404 });
  await assert.rejects(loadCompanies('missing.csv'), /404/);
  global.fetch = realFetch;
});

test('normalising treats Pvt Ltd and Private Limited the same', () => {
  assert.strictEqual(normalise('  Foo  PVT. LTD. '), 'foo private limited');
});

test('exact number, in any case and with spaces', () => {
  for (const q of ['U16488TG1997PTC100685', 'u16488 tg1997 ptc100685']) {
    assert.deepStrictEqual(numbers(q), ['U16488TG1997PTC100685']);
  }
});

test('part of a number', () => {
  assert.deepStrictEqual(numbers('PTC100685'), ['U16488TG1997PTC100685']);
  assert.strictEqual(search('10068', companies).status, 'too-vague');
});

test('one wrong digit is only a suggestion', () => {
  const out = search('U16488TG1997PTC100686', companies);
  assert.strictEqual(out.status, 'no-match');
  assert.deepStrictEqual(out.suggestions.map(c => c.company_number), ['U16488TG1997PTC100685']);
});

test('exact full name: current first, then former names', () => {
  const { results } = search('harbourly electricals pvt ltd', companies);
  assert.deepStrictEqual(results.slice(0, 3).map(r => [r.company.company_number, r.matchedOn, r.tier]), [
    ['U78609RJ2019PTC145210', 'current', TIER.FULL_NAME],
    ['U16488TG1997PTC100685', 'former', TIER.FULL_NAME],
    ['U80635KL2019PTC169733', 'former', TIER.FULL_NAME]
  ]);
  assert.strictEqual(results.length, 7);
});

test('a better former-name match beats a weaker current-name match', () => {
  assert.deepStrictEqual(numbers('harbourly trading pvt ltd'),
    ['U98736TG2000PTC157129', 'U23118KA1990PLC114796']);
});

test('spelling mistakes find every Manthan Logistics and nothing else', () => {
  assert.deepStrictEqual(sorted(numbers('manthn logistcs')), sorted(MANTHAN_LOGISTICS));
});

test('partial words, in any order', () => {
  assert.deepStrictEqual(sorted(numbers('manth log')), sorted(MANTHAN_LOGISTICS));
  assert.deepStrictEqual(sorted(numbers('logistics manthan')), sorted(MANTHAN_LOGISTICS));
});

test('a missing letter and an extra space', () => {
  assert.strictEqual(numbers('vasundhara chemicals').length, 5);
  assert.strictEqual(numbers('blue peak').length, 25); // 24 current names + 1 former
});

test('nothing unrelated is forced in', () => {
  for (const q of ['reliance', 'infosys', 'manthan logistics mumbai']) {
    assert.strictEqual(search(q, companies).status, 'no-match', q);
  }
});

test('empty, too short, generic and very long input', () => {
  const status = q => search(q, companies).status;
  assert.strictEqual(status('   '), 'empty');
  assert.strictEqual(status('ma'), 'too-vague');
  assert.strictEqual(status('private limited'), 'too-vague');
  assert.strictEqual(status('pvt ltd india'), 'too-vague');
  assert.strictEqual(status('!!!???'), 'too-vague');
  assert.strictEqual(status('a'.repeat(500)), 'too-long');
});

const ids = q => numbers(q);
test('"M/s" before a name is ignored', () => {
  for (const q of ['M/s Manthan Logistics', 'M/S. Manthan Logistics', 'Ms Manthan Logistics']) {
    assert.deepStrictEqual(sorted(ids(q)), sorted(MANTHAN_LOGISTICS));
  }
});
test('a half-typed "pv" or "lt" at the end still finds the company', () => {
  for (const q of ['manthan logistics pv', 'manthan logistics lt', 'manthan logistics pvt lt']) {
    assert.deepStrictEqual(sorted(ids(q)), sorted(MANTHAN_LOGISTICS));
  }
  assert.strictEqual(search('reliance lt', companies).status, 'no-match');
});
test('a short unrelated word is not silently ignored', () => {
  for (const q of ['manthan logistics xy', 'manthan lt logistics', 'manthan logistics ab']) {
    assert.strictEqual(search(q, companies).status, 'no-match', q);
  }
});
test('a space inside a word still works, even with a spelling mistake', () => {
  assert.strictEqual(numbers('blue peek').length, 25);
});
const HARBOURLY = ['U78609RJ2019PTC145210', 'U16488TG1997PTC100685', 'U80635KL2019PTC169733',
  'U35672MH2006PTC114659', 'U51316GJ2005PLC151786', 'U53661WB1995PLC121783', 'U24342WB1990PLC180556'];
test('"(P) Ltd", "pvtltd" and "Pvt Ltd" give the same full ordered list', () => {
  for (const q of ['harbourly electricals pvt ltd', 'harbourly electricals (p) ltd',
                   'harbourly electricals (P) Limited', 'harbourly electricals pvtltd',
                   'harbourly electricals privatelimited']) {
    assert.deepStrictEqual(ids(q), HARBOURLY, q);
  }
});
test('a pasted CIN label is ignored', () => {
  for (const q of ['CIN: U16488TG1997PTC100685', 'CIN No. U16488TG1997PTC100685',
                   'CIN-U16488TG1997PTC100685']) {
    assert.deepStrictEqual(ids(q), ['U16488TG1997PTC100685']);
  }
});
test('a successful download loads all rows', async () => {
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: true, text: async () => csv });
  assert.strictEqual((await loadCompanies('companies.csv')).length, 600);
  global.fetch = realFetch;
});

test('one name word cannot satisfy two typed words', () => {
  const industries = ['Agro', 'Textiles', 'Trading', 'Healthcare', 'Steels', 'Infra',
    'Chemicals', 'Electricals', 'Software', 'Packaging', 'Logistics'];
  for (const q of [...industries.map(i => `Quillon ${i} q`),
                   'manthan manthan', 'manthan logistics logistics']) {
    assert.strictEqual(search(q, companies).status, 'no-match', q);
  }
});
test('a half-typed "India" still works', () => {
  for (const q of ['Quillon Agro i', 'Quillon Agro in']) {
    const { results } = search(q, companies);
    assert.strictEqual(results.length, 2, q);
    assert.ok(results.every(r => r.matchedName === 'Quillon Agro India Private Limited'));
  }
});
test('a half-typed "private" or "limited" still works', () => {
  assert.strictEqual(numbers('manthan logistics p').length, 6);
  assert.strictEqual(numbers('manthan logistics l').length, 7);
});

const { applyFilters } = require('./search.js');
const rows = parseCSV(csv);
const everyone = companies.map(company => ({ company }));
test('filters alone and together agree with the CSV', () => {
  for (const [state, status] of [['Kerala', ''], ['', 'Strike Off'], ['Kerala', 'Active']]) {
    const expected = rows.filter(r => (!state || r.state === state) && (!status || r.status === status));
    assert.strictEqual(applyFilters(everyone, state, status).length, expected.length);
  }
  assert.strictEqual(applyFilters(everyone, '', '').length, 600);
});
test('filters narrow a text search and keep its order', () => {
  const { results } = search('manthan logistics', companies);
  const out = applyFilters(results, 'Telangana', 'Active');
  assert.deepStrictEqual(out.map(r => r.company.company_number),
    ['U16488TG1997PTC100685', 'U98736TG2000PTC157129']);
  assert.strictEqual(applyFilters(results, 'Telangana', 'Amalgamated').length, 0);
});

const { sortResults, matchLabel, toCSV, FIELDS } = require('./helpers.js');
test('data: unique CINs and every field present', () => {
  assert.strictEqual(new Set(rows.map(r => r.company_number)).size, 600);
  assert.ok(rows.every(r => FIELDS.every(f => f === 'old_name' || r[f])));
});
test('every state and status combination matches the CSV', () => {
  for (const st of ['', ...new Set(rows.map(r => r.state))]) {
    for (const su of ['', ...new Set(rows.map(r => r.status))]) {
      const expected = rows.filter(r => (!st || r.state === st) && (!su || r.status === su)).map(r => r.company_number);
      assert.deepStrictEqual(applyFilters(everyone, st, su).map(r => r.company.company_number), expected);
    }
  }
});
test('sorting keeps relevance by default and reverses cleanly', () => {
  const { results } = search('harbourly trading pvt ltd', companies);
  assert.strictEqual(sortResults(results, 'relevance'), results);
  assert.strictEqual(sortResults(results, 'az')[0].company.name, 'Harbourly Trading Limited');
  assert.strictEqual(sortResults(results, 'za')[0].company.name, 'Manthan Logistics Private Limited');
  assert.strictEqual(results[0].matchedOn, 'former');
  assert.deepStrictEqual(results.map(matchLabel), ['Exact match · former name', 'Strong match']);
});
test('CSV export reads back unchanged', () => {
  assert.deepStrictEqual(parseCSV(toCSV(everyone)), rows);
  assert.ok(toCSV([{ company: { ...rows[0], name: '=1+1, "x"' } }]).includes('"\'=1+1, ""x"""'));
});
