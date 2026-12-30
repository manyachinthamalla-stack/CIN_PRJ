const MAX_IDENTIFIERS = 1000;
const MAX_CHARACTERS = 50000;
const PAGE_SIZE = 20;

const EXAMPLE = [
  'L17110MH1973PLC019786',
  'U74140DL2020PTC123456',
  'AAA-1234',
  'X17110ZZ1973ABC019786',
  'ABC1234',
].join('\n');

const form = document.getElementById('check-form');
const input = document.getElementById('identifiers');
const lineCount = document.getElementById('line-count');
const characterCount = document.getElementById('character-count');
const inputError = document.getElementById('input-error');
const checkButton = document.getElementById('check-button');
const checkLabel = document.getElementById('check-label');
const emptyState = document.getElementById('empty-state');
const emptyTitle = document.getElementById('empty-title');
const emptyDescription = document.getElementById('empty-description');
const resultsContent = document.getElementById('result-content');
const announcement = document.getElementById('result-announcement');
const resultTable = document.getElementById('result-table');
const resultRange = document.getElementById('result-range');
const pagination = document.getElementById('pagination');
const previousButton = document.getElementById('previous-button');
const nextButton = document.getElementById('next-button');
const pageNumber = document.getElementById('page-number');

let activeRequest = null;
let results = [];
let currentPage = 0;

function formatNumber(value) {
  return value.toLocaleString('en-US');
}

function countIdentifiers(value) {
  return value.split(/\r\n|\n|\r/).filter((line) => line.trim() !== '').length;
}

function updateCounters() {
  const lines = countIdentifiers(input.value);
  const characters = input.value.length;

  lineCount.textContent = formatNumber(lines);
  characterCount.textContent = formatNumber(characters);
  lineCount.classList.toggle('over-limit', lines > MAX_IDENTIFIERS);
  characterCount.classList.toggle('over-limit', characters > MAX_CHARACTERS);
}

function showError(message, invalidInput = true) {
  inputError.textContent = message;
  inputError.hidden = false;
  if (invalidInput) input.setAttribute('aria-invalid', 'true');
}

function clearError() {
  inputError.hidden = true;
  inputError.textContent = '';
  input.removeAttribute('aria-invalid');
}

function setBusy(busy) {
  form.setAttribute('aria-busy', String(busy));
  checkButton.disabled = busy;
  checkLabel.textContent = busy ? 'Checking…' : 'Check identifiers';
}

function resetResults(title = 'Ready to check', description = 'Enter identifiers above and your results will appear here.') {
  results = [];
  currentPage = 0;
  resultTable.querySelectorAll('tbody').forEach((body) => body.remove());
  resultsContent.hidden = true;
  emptyState.hidden = false;
  emptyTitle.textContent = title;
  emptyDescription.textContent = description;
  announcement.textContent = '';
}

function onInputChange() {
  // Cancel a pending request so earlier input can never replace the current results.
  activeRequest?.abort();
  activeRequest = null;
  setBusy(false);
  clearError();
  updateCounters();
  resetResults();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function cell(label, value, detail = '', className = '') {
  const td = element('td', className);
  const mobileLabel = element('span', 'mobile-label', label);
  mobileLabel.setAttribute('aria-hidden', 'true');
  td.append(mobileLabel);

  if (value !== undefined) {
    td.append(element('span', value === null ? 'cell-muted' : '', value ?? '—'));
  }
  if (detail) td.append(element('span', 'cell-detail', detail));
  return td;
}

function identifierCell(result) {
  const td = cell('Identifier', undefined, '', 'identifier-cell');
  const long = result.normalized.length > 42;
  const display = long ? `${result.normalized.slice(0, 42)}…` : result.normalized;
  const code = element('code', 'identifier-value', display);
  let detail = `Line ${result.line}`;
  if (long) detail += ` · ${formatNumber(result.normalized.length)} characters`;
  if (result.normalized !== result.input) detail += ' · Normalized';
  td.append(code, element('span', 'cell-detail', detail));
  return td;
}

function statusCell(valid) {
  const td = cell('Format');
  const badge = element('span', `badge ${valid ? 'badge-valid' : 'badge-invalid'}`);
  const dot = element('span', 'status-dot');
  dot.setAttribute('aria-hidden', 'true');
  badge.append(dot, document.createTextNode(valid ? 'Valid' : 'Invalid'));
  td.append(badge);
  return td;
}

function entityCell(result) {
  if (result.entityType) return cell('Entity', result.entityType, result.identifierType);
  if (result.identifierType === 'CIN') return cell('Entity', 'Possible company', 'CIN');
  if (result.identifierType === 'LLPIN') return cell('Entity', 'Possible LLP', 'LLPIN');
  return cell('Entity', 'Unknown');
}

function codesCell(result) {
  const td = cell('Other codes', undefined, '', 'other-codes');
  if (!result.industryCode && !result.registrationNumber) {
    td.append(element('span', 'cell-muted', result.entityType === 'LLP' ? 'Not encoded' : '—'));
    return td;
  }

  const industry = element('span', 'other-code');
  industry.append(document.createTextNode('Industry'), element('code', '', result.industryCode ?? '—'));
  const registration = element('span', 'other-code');
  registration.append(document.createTextNode('Reg. no.'), element('code', '', result.registrationNumber ?? '—'));
  td.append(industry, registration);
  return td;
}

function issuesRow(errors) {
  const row = element('tr', 'issues-row');
  const td = element('td');
  td.colSpan = 8;
  const box = element('div', 'issue-box');
  const heading = element('p', '', errors.length === 1 ? '1 issue found' : `${errors.length} issues found`);
  const list = element('ul');
  for (const error of errors) list.append(element('li', '', error));
  box.append(heading, list);
  td.append(box);
  row.append(td);
  return row;
}

function renderResult(result) {
  const body = element('tbody');
  const row = element('tr', 'result-row');
  const isLLP = result.entityType === 'LLP';
  row.append(
    identifierCell(result),
    statusCell(result.valid),
    entityCell(result),
    cell('Listing', result.listingStatus),
    cell('State / UT', result.state ?? (isLLP ? 'Not encoded' : null), result.stateCode),
    cell('Year', result.year ?? (isLLP ? 'Not encoded' : null)),
    cell('Company type', result.companyType, result.companyTypeCode),
    codesCell(result),
  );
  body.append(row);
  if (result.errors.length) body.append(issuesRow(result.errors));
  return body;
}

function renderPage() {
  const start = currentPage * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, results.length);
  const pages = Math.ceil(results.length / PAGE_SIZE);

  resultTable.querySelectorAll('tbody').forEach((body) => body.remove());
  const rows = document.createDocumentFragment();
  for (const result of results.slice(start, end)) rows.append(renderResult(result));
  resultTable.append(rows);

  if (results.length === 1) {
    resultRange.textContent = 'Showing 1 result';
  } else {
    resultRange.textContent = `Showing ${formatNumber(start + 1)}–${formatNumber(end)} of ${formatNumber(results.length)} results`;
  }

  pagination.hidden = pages <= 1;
  pageNumber.textContent = `${currentPage + 1} / ${pages}`;
  previousButton.disabled = currentPage === 0;
  nextButton.disabled = currentPage >= pages - 1;
}

function showResults({ results: items, summary }) {
  results = items;
  currentPage = 0;

  document.getElementById('total-count').textContent = formatNumber(summary.total);
  document.getElementById('valid-count').textContent = formatNumber(summary.valid);
  document.getElementById('invalid-count').textContent = formatNumber(summary.invalid);
  announcement.textContent = `${summary.total} checked. ${summary.valid} valid, ${summary.invalid} invalid.`;

  emptyState.hidden = true;
  resultsContent.hidden = false;
  renderPage();

  // Bring results into view when there is not enough room to see the first row.
  if (resultTable.getBoundingClientRect().top + 100 > window.innerHeight) {
    document.getElementById('results-heading').focus({ preventScroll: true });
    document.getElementById('results').scrollIntoView({ block: 'start' });
  }
}

function inputProblem(value) {
  if (value.length > MAX_CHARACTERS) {
    return `The input has ${formatNumber(value.length)} characters. Please limit it to ${formatNumber(MAX_CHARACTERS)}.`;
  }

  const lines = countIdentifiers(value);
  if (lines === 0) return 'Enter at least one CIN or LLPIN.';
  if (lines > MAX_IDENTIFIERS) {
    return `You entered ${formatNumber(lines)} identifiers. Check up to ${formatNumber(MAX_IDENTIFIERS)} at a time.`;
  }

  return null;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError();
  const value = input.value;
  const problem = inputProblem(value);

  if (problem) {
    showError(problem);
    resetResults();
    input.focus();
    return;
  }

  const controller = new AbortController();
  activeRequest?.abort();
  activeRequest = controller;
  setBusy(true);
  resetResults('Checking identifiers', 'Your results will be ready in a moment.');

  try {
    const response = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: value }),
      signal: controller.signal,
    });
    const data = await response.json();
    if (activeRequest !== controller) return;

    if (!response.ok) {
      showError(data.error || 'The identifiers could not be checked. Please try again.', [400, 413].includes(response.status));
      resetResults();
      return;
    }

    showResults(data);
  } catch {
    if (activeRequest !== controller) return;
    showError('We could not reach the checker. Please try again.', false);
    resetResults();
  } finally {
    if (activeRequest === controller) {
      activeRequest = null;
      setBusy(false);
    }
  }
});

input.addEventListener('input', onInputChange);

document.getElementById('example-button').addEventListener('click', () => {
  input.value = EXAMPLE;
  onInputChange();
  form.requestSubmit();
});

document.getElementById('clear-button').addEventListener('click', () => {
  input.value = '';
  onInputChange();
  input.focus();
});

previousButton.addEventListener('click', () => {
  if (currentPage > 0) {
    currentPage -= 1;
    renderPage();
  }
});

nextButton.addEventListener('click', () => {
  if ((currentPage + 1) * PAGE_SIZE < results.length) {
    currentPage += 1;
    renderPage();
  }
});

updateCounters();
