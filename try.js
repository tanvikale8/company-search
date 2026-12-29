// Try a search from the terminal:  node try.js "manthn logistcs"
const fs = require('fs');
const path = require('path');
const { prepareCSV, search, TIER } = require('./search.js');

const companies = prepareCSV(fs.readFileSync(path.join(__dirname, 'companies.csv'), 'utf8'));
const { status, results, suggestions } = search(process.argv.slice(2).join(' '), companies);
const tierName = Object.fromEntries(Object.entries(TIER).map(([k, v]) => [v, k]));

console.log(`status: ${status}, results: ${results.length}`);
for (const r of results.slice(0, 15)) {
  const c = r.company;
  console.log(`- ${c.name} | ${c.state} | ${c.incorporated} | ${c.status} | ${c.company_number}`);
  console.log(`    matched ${r.matchedOn}: "${r.matchedName}" (${tierName[r.tier]})`);
}
if (results.length > 15) console.log(`...and ${results.length - 15} more`);
for (const c of suggestions) console.log(`Did you mean ${c.company_number} (${c.name})?`);
