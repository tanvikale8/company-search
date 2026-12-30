# FileSure company search (take-home)

Live page: https://tanvikale8.github.io/company-search/

State and status filters work with a text search or on their own.

Search logic (Step 1) and a basic search page (Step 2).

Run the page, then open http://localhost:8000

    python -m http.server 8000

Run the tests and terminal search:

    node tests.js
    node try.js "manthn logistcs"

Needs Node.js 18 or newer.

## How input is handled

- "Pvt Ltd", "(P) Ltd" and "pvtltd" are read as "Private Limited".
- A leading "M/s" or "CIN:" label is ignored.
- Each word in a company name can satisfy only one typed word.
- If nothing matches, a leading "Ms" / "Messrs" or a final "pv" / "lt" is dropped and the search retried.

## Known limitation

A short, half-typed piece such as `i`, `in`, `l`, `li`, `p` or `pr` is accepted when it
begins an unused "India", "Private" or "Limited" in a name. This keeps results from
disappearing while someone is still typing.

# FileSure company search (take-home)

Live page: https://tanvikale8.github.io/company-search/

State and status filters work with a text search or on their own.

Search logic (Step 1) and a basic search page (Step 2).

Run the page, then open http://localhost:8000

    python -m http.server 8000

Run the tests and terminal search:

    node tests.js
    node try.js "manthn logistcs"

Needs Node.js 18 or newer.

## How input is handled

- "Pvt Ltd", "(P) Ltd" and "pvtltd" are read as "Private Limited".
- A leading "M/s" or "CIN:" label is ignored.
- Each word in a company name can satisfy only one typed word.
- If nothing matches, a leading "Ms" / "Messrs" or a final "pv" / "lt" is dropped and the search retried.

## Known limitation

A short, half-typed piece such as `i`, `in`, `l`, `li`, `p` or `pr` is accepted when it
begins an unused "India", "Private" or "Limited" in a name. This keeps results from
disappearing while someone is still typing.

The page also has autocomplete, sorting, company details with Copy CIN, and CSV export of the matching companies (`helpers.js`).

## AI Chat Records

The `ai-chats` folder contains Markdown exports of the AI conversations used during the development of this project.

The page also has autocomplete, sorting, company details with Copy CIN, and CSV export of the matching companies (`helpers.js`).
