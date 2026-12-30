# CIN Checker

A batch format checker for Indian Corporate Identity Numbers (CINs) and Limited Liability Partnership Identification Numbers (LLPINs). It decodes the information carried by each identifier using local validation rules.

**Live demo:** [https://cinproject.vercel.app](https://cinproject.vercel.app)

## AI conversation

- [Original Codex chat export (Markdown)](ai-chats/codex-chat.md)
- [Shared Codex conversation](https://chatgpt.com/s/cx_6b34fc342bf881918fc1204eb3bbadf9)

## Run locally

Use Node.js 22 or a compatible newer version. No dependency installation or database setup is required.

```sh
npm run dev
```

Open <http://127.0.0.1:3000> in a browser. Paste identifiers into the multiline field or select **Try example**, then check the results. The page displays format validity, decoded fields, individual validation errors and summary counts. Larger batches are paginated, and results adapt from a table on desktop to cards on phones.

Run the automated backend and API tests with:

```sh
npm test
```

## Project structure

| Path | Purpose |
| --- | --- |
| `public/` | HTML, CSS and browser JavaScript for the responsive frontend |
| `lib/validator.js` | Independent identifier and batch validation logic |
| `lib/codes.js` | State, ROC jurisdiction and company type mappings |
| `api/check.js` | Vercel serverless API |
| `server.js` | Local development server using the same API handler |
| `test/` | Automated validation and API tests |

The `vercel.json` configuration serves static assets from `public/` and allows Vercel to deploy the `api/` directory as serverless functions. No frontend compilation is required.

## Backend

The backend uses JavaScript and Node.js 22, with no third-party dependencies. The Vercel function at `api/check.js` calls the validation module in `lib/validator.js`. Lookup tables live in `lib/codes.js`.

### API

`POST /api/check` accepts a JSON object with a multiline `input` string.

```json
{
  "input": "L17110MH1973PLC019786\nAAA-1234\nX17110ZZ1973ABC019786"
}
```

The response contains a `results` array (one result per nonblank input line, in the same order) and a `summary` with total, valid and invalid counts. Each result includes the original text, normalized text, line number, identifier type, format validity, decoded fields and an array of specific validation errors. Unknown or unavailable values are represented by `null`.

- **200** — a batch was checked, including any incorrectly formatted individual identifiers.
- **400** — empty input, missing or wrongly typed input, or invalid JSON.
- **413** — the batch exceeds 1,000 nonblank identifiers or 50,000 characters.
- **405** — the request method is unsupported.

## Validation and decoding rules

A CIN has 21 characters, with the following fields.

| Positions | Field | Rule |
| --- | --- | --- |
| 1 | Listing indicator | `L` or `U` |
| 2–6 | Industry code | Five digits |
| 7–8 | State or ROC jurisdiction code | Two letters matching the lookup table |
| 9–12 | Incorporation year | Four digits, from 1800 through the current year |
| 13–15 | Company type | Three letters matching the lookup table |
| 16–21 | ROC registration number | Six digits |

The year range is an application-level plausibility check. State mappings include common historic and regional ROC codes, and company types include the commonly documented categories. Industry codes are checked for their five-digit form, allowing older codes as well as current ones. Registration numbers are retained as text to preserve leading zeros.

An LLPIN consists of three letters, a hyphen and four digits. Listing status is inapplicable to an LLP, and state and year are unavailable from its identifier.

The checker trims surrounding whitespace, normalizes lowercase ASCII letters, ignores blank lines and retains duplicates. It validates each full-length CIN independently by component and reports all detectable field errors. Length errors take priority when the CIN field positions would be ambiguous.

**Scope:** Validity here means passing the implemented format and code checks. Actual registration, current corporate details and identity can be verified through [MCA master data services](https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html).

## Research sources

- [MCA Corporate Data Management metadata](https://www.mcacdm.nic.in/docs/metadata.pdf) — CIN structure and encoded fields.
- [MoSPI Annual Survey of Industries instruction manual](https://mospi.gov.in/sites/default/files/publication_reports/Instruction.pdf) — field definitions and ownership codes.
- [MCA quarterly bulletin, April–June 2024](https://www.mca.gov.in/bin/dms/getdocument?mds=ufb472J7Xw4%252BNuStNOdCTQ%253D%253D&type=open) — state abbreviations.
- [MCA newsletter, June 2014](https://www.mca.gov.in/Ministry/pdf/Monthly_Newsletter_June_2014.pdf) — Telangana CIN code `TG`.
- [BBR Index methodology, Annex B](https://bizexpress.in/business-birth-rate/methodology/) — regional ROC code mappings derived from MCA incorporation records.
- [MCA one-person company guidance](https://mca.gov.in/content/dam/mca/pdf/mca-services/company-e-filing/incorporation-change-services/Incorporating%20a%20One%20Person%20Company%20OPC%20in%20India.pdf) and [MCA example records](https://www.mca.gov.in/Ministry/pdf/rocjaipurSTK7_04112019.pdf) — OPC classification.
- [Nidhi company registration example](https://shrinarayaninidhi.com/what-is-nidhi-company/) — `PLN` category in an issued CIN.
- [IndiaFilings LLPIN reference](https://www.indiafilings.com/llp-registration/registration-number) and [MCA LLP filing examples](https://www.mca.gov.in/content/mca/global/en/help-faq/faqs/e-filing2/revised-filing-steps-faqs-of-form-3-llp.html) — LLPIN format.
