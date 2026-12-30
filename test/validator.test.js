import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPANY_TYPES, STATE_CODES } from '../lib/codes.js';
import { checkBatch, MAX_IDENTIFIERS, MAX_INPUT_LENGTH, validateIdentifier } from '../lib/validator.js';

const CIN = 'L17110MH1973PLC019786';
const LLPIN = 'AAA-1234';

test('decodes a listed CIN and preserves the leading zero in its registration number', () => {
  assert.deepEqual(validateIdentifier(CIN), {
    line: 1,
    input: CIN,
    normalized: CIN,
    valid: true,
    identifierType: 'CIN',
    entityType: 'Company',
    listingStatus: 'Listed',
    stateCode: 'MH',
    state: 'Maharashtra',
    year: 1973,
    companyTypeCode: 'PLC',
    companyType: 'Public limited company',
    industryCode: '17110',
    registrationNumber: '019786',
    errors: [],
  });
});

test('decodes an unlisted private limited company', () => {
  const result = validateIdentifier('U74140DL2020PTC123456');
  assert.equal(result.valid, true);
  assert.equal(result.entityType, 'Company');
  assert.equal(result.listingStatus, 'Unlisted');
  assert.equal(result.state, 'Delhi');
  assert.equal(result.year, 2020);
  assert.equal(result.companyType, 'Private limited company');
});

test('decodes every supported company type', () => {
  for (const [code, name] of Object.entries(COMPANY_TYPES)) {
    const result = validateIdentifier(`U74999MH2020${code}000001`);
    assert.equal(result.valid, true, code);
    assert.equal(result.companyTypeCode, code);
    assert.equal(result.companyType, name);
  }
});

test('decodes every supported state code', () => {
  for (const [code, name] of Object.entries(STATE_CODES)) {
    const result = validateIdentifier(`U74999${code}2020PTC123456`);
    assert.equal(result.valid, true, code);
    assert.equal(result.stateCode, code);
    assert.equal(result.state, name);
  }
});

test('accepts documented older and regional state codes', () => {
  const samples = [
    ['U74140DL2020PTC123456', 'Delhi'],
    ['U70102TG2011PTC073728', 'Telangana'],
    ['U40108CT2003SGC015820', 'Chhattisgarh'],
    ['U40101UR2004GOI028675', 'Uttarakhand'],
    ['U01119OR2016PTC025173', 'Odisha'],
    ['U47820TZ2025PTC035172', 'Tamil Nadu'],
    ['U74999PY2018OPC008346', 'Puducherry'],
    ['U32111PN2024PLC236494', 'Maharashtra'],
  ];

  for (const [identifier, state] of samples) {
    const result = validateIdentifier(identifier);
    assert.equal(result.valid, true, identifier);
    assert.equal(result.state, state);
  }
});

test('maps regional registrar codes to their respective states', () => {
  const codes = {
    DC: 'Delhi',
    ME: 'Maharashtra',
    MR: 'Maharashtra',
    PN: 'Maharashtra',
    UW: 'Uttar Pradesh',
    WR: 'West Bengal',
  };

  for (const [code, state] of Object.entries(codes)) {
    const result = validateIdentifier(`U74999${code}2026PTC123456`);
    assert.equal(result.valid, true, code);
    assert.equal(result.state, state);
  }
});

test('accepts a legacy industry code and an older incorporation year', () => {
  const result = validateIdentifier('U99999MH1920PTC000691');
  assert.equal(result.valid, true);
  assert.equal(result.industryCode, '99999');
  assert.equal(result.year, 1920);
  assert.equal(result.registrationNumber, '000691');
});

test('an unlisted public company is still valid', () => {
  const result = validateIdentifier('U17110MH1973PLC019786');
  assert.equal(result.valid, true);
  assert.equal(result.listingStatus, 'Unlisted');
  assert.equal(result.companyType, 'Public limited company');
});

test('decodes LLPIN without inferring incorporation year or state', () => {
  const result = validateIdentifier(LLPIN);
  assert.equal(result.valid, true);
  assert.equal(result.identifierType, 'LLPIN');
  assert.equal(result.entityType, 'LLP');
  assert.equal(result.listingStatus, 'Not applicable');
  assert.equal(result.state, null);
  assert.equal(result.year, null);
  assert.equal(result.companyType, 'Limited liability partnership');
  assert.deepEqual(result.errors, []);
});

test('normalizes whitespace and lowercase for both identifier types', () => {
  const result = checkBatch(`  ${CIN.toLowerCase()}\n\t${LLPIN.toLowerCase()}  `);
  assert.deepEqual(result.summary, { total: 2, valid: 2, invalid: 0 });
  assert.equal(result.results[0].normalized, CIN);
  assert.equal(result.results[1].normalized, LLPIN);
});

test('reports an incorrect CIN length without misinterpreting shifted fields', () => {
  const result = validateIdentifier(CIN.slice(0, -1));
  assert.equal(result.valid, false);
  assert.equal(result.identifierType, 'CIN');
  assert.equal(result.state, null);
  assert.deepEqual(result.errors, ['A CIN must contain exactly 21 characters. Found 20.']);
});

test('reports internal whitespace without silently removing it', () => {
  const result = validateIdentifier('L17110 MH1973PLC019786');
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[1], /no spaces or punctuation/);
});

test('collects all six independent CIN field errors', () => {
  const result = validateIdentifier('X17A10Z120X3A1C01978X');
  assert.equal(result.valid, false);
  assert.equal(result.identifierType, 'CIN');
  assert.equal(result.errors.length, 6);
  for (const [index, pattern] of [
    /listing indicator/,
    /industry code/,
    /state code/,
    /incorporation year/,
    /company type code/,
    /registration number/,
  ].entries()) {
    assert.match(result.errors[index], pattern);
  }
});

test('reports every unknown code and retains independently decoded fields', () => {
  const result = validateIdentifier('X17110ZZ1973ABC019786');
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 3);
  assert.match(result.errors[0], /"X"/);
  assert.match(result.errors[1], /"ZZ"/);
  assert.match(result.errors[2], /"ABC"/);
  assert.equal(result.year, 1973);
  assert.equal(result.registrationNumber, '019786');
  assert.equal(result.state, null);
});

test('rejects a nonnumeric industry code even when the first three characters are letters', () => {
  const result = validateIdentifier('LXX10AMH1973PLC019786');
  assert.equal(result.identifierType, 'CIN');
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /industry code/);
});

test('rejects a future or implausibly old year using the current year dynamically', () => {
  const currentYear = new Date().getUTCFullYear();
  for (const year of ['0000', '1799', String(currentYear + 1)]) {
    const result = validateIdentifier(`U74140DL${year}PTC123456`);
    assert.equal(result.valid, false);
    assert.equal(result.year, null);
    assert.match(result.errors[0], /Invalid incorporation year/);
  }

  for (const year of ['1800', String(currentYear)]) {
    const result = validateIdentifier(`U74140DL${year}PTC123456`);
    assert.equal(result.valid, true);
    assert.equal(result.year, Number(year));
  }
});

test('reports a missing LLPIN hyphen (while recognizing the four digits)', () => {
  const result = validateIdentifier('AAA1234');
  assert.equal(result.identifierType, 'LLPIN');
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /exactly 8 characters/);
  assert.match(result.errors[1], /hyphen at character 4/);
});

test('reports a misplaced or incorrect LLPIN separator', () => {
  const misplaced = validateIdentifier('AB-1234');
  assert.equal(misplaced.errors.length, 3);
  assert.match(misplaced.errors[1], /three letters/);
  assert.match(misplaced.errors[2], /hyphen at character 4/);

  const wrong = validateIdentifier('AAA_1234');
  assert.equal(wrong.errors.length, 1);
  assert.match(wrong.errors[0], /hyphen at character 4/);
});

test('reports multiple LLPIN character errors', () => {
  const result = validateIdentifier('A1B-12C4');
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /three letters/);
  assert.match(result.errors[1], /four digits/);
});

test('reports incorrect LLPIN registration digit length', () => {
  for (const input of ['AAA-123', 'AAA-12345']) {
    const result = validateIdentifier(input);
    assert.equal(result.valid, false);
    assert.equal(result.errors.length, 2);
    assert.match(result.errors[1], /four digits/);
  }
});

test('unrecognizable entries receive a description of both accepted formats', () => {
  const result = validateIdentifier('INVALID');
  assert.equal(result.valid, false);
  assert.equal(result.identifierType, 'Unknown');
  assert.equal(result.entityType, null);
  assert.match(result.errors[0], /21-character CIN or an 8-character LLPIN/);
});

test('does not turn non-ASCII lookalike letters into valid ASCII letters', () => {
  const result = validateIdentifier('ßA-1234');
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /three letters/);
});

test('handles mixed batches, blank lines, duplicates and all common newline styles', () => {
  const input = `${CIN}\r\n\r\n${LLPIN}\nINVALID\r${CIN}\n  `;
  const result = checkBatch(input);
  assert.deepEqual(result.summary, { total: 4, valid: 3, invalid: 1 });
  assert.deepEqual(result.results.map(({ line }) => line), [1, 3, 4, 5]);
  assert.deepEqual(result.results.map(({ normalized }) => normalized), [CIN, LLPIN, 'INVALID', CIN]);
});

test('rejects empty text, whitespace-only text, and non-string input', () => {
  for (const input of ['', ' \r\n\t']) {
    assert.equal(checkBatch(input).code, 'EMPTY_INPUT');
  }
  for (const input of [undefined, null, 123, [CIN]]) {
    assert.equal(checkBatch(input).code, 'INVALID_INPUT');
  }
});

test('allows 1,000 entries, but rejects a batch with 1,001 nonblank entries', () => {
  const input = Array(MAX_IDENTIFIERS).fill(CIN).join('\n\n');
  assert.deepEqual(checkBatch(input).summary, { total: 1000, valid: 1000, invalid: 0 });
  const rejected = checkBatch(`${input}\n${LLPIN}`);
  assert.equal(rejected.code, 'TOO_MANY_IDENTIFIERS');
  assert.match(rejected.error, /1,001 identifiers/);
});

test('handles an extremely long single entry and rejects text above the character limit', () => {
  const input = 'A'.repeat(MAX_INPUT_LENGTH);
  const result = checkBatch(input);
  assert.deepEqual(result.summary, { total: 1, valid: 0, invalid: 1 });
  assert.match(result.results[0].errors[0], /Found 50000/);
  const rejected = checkBatch(`${input}A`);
  assert.equal(rejected.code, 'INPUT_TOO_LONG');
  assert.match(rejected.error, /50,001 characters/);
});
