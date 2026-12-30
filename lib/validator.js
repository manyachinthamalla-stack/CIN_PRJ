import { COMPANY_TYPES, STATE_CODES } from './codes.js';

export const MAX_IDENTIFIERS = 1000;
export const MAX_INPUT_LENGTH = 50000;

const CIN_LENGTH = 21;
const LLPIN_LENGTH = 8;

// A conservative plausibility check that also accommodates older records.
const MIN_INCORPORATION_YEAR = 1800;

function normalize(input) {
  // Normalize ASCII lowercase letters without changing Unicode characters.
  return input.trim().replace(/[a-z]/g, (letter) => letter.toUpperCase());
}

function identifyFormat(value) {
  // Recognize likely formats even when there is a typo or a missing character.
  if (/^[A-Z]{2,4}-/.test(value)) {
    return 'LLPIN';
  }
  if (/^[LU][0-9]/.test(value) || /^.[0-9]{5}/.test(value) || value.length >= 15) {
    return 'CIN';
  }
  if (/^[A-Z]{3}[0-9]/.test(value) || value.includes('-') || (/[0-9]/.test(value) && [7, 8].includes(value.length))) {
    return 'LLPIN';
  }
  return 'Unknown';
}

function validateCIN(result) {
  const { normalized: value, errors } = result;
  result.identifierType = 'CIN';

  if (value.length !== CIN_LENGTH) {
    errors.push(`A CIN must contain exactly ${CIN_LENGTH} characters. Found ${value.length}.`);
    if (/[^A-Z0-9]/.test(value)) {
      errors.push('A CIN can contain only letters and digits, with no spaces or punctuation.');
    }
    // The fixed field positions may have shifted, so only decode an exact-length CIN.
    return;
  }

  const listingCode = value[0];
  const industryCode = value.slice(1, 6);
  const stateCode = value.slice(6, 8);
  const yearCode = value.slice(8, 12);
  const companyTypeCode = value.slice(12, 15);
  const registrationNumber = value.slice(15, 21);

  if (listingCode === 'L' || listingCode === 'U') {
    result.listingStatus = listingCode === 'L' ? 'Listed' : 'Unlisted';
  } else {
    errors.push(`Invalid listing indicator "${listingCode}". Character 1 must be L (listed) or U (unlisted).`);
  }

  if (/^[0-9]{5}$/.test(industryCode)) {
    result.industryCode = industryCode;
  } else {
    errors.push(`Invalid industry code "${industryCode}". Characters 2–6 must be five digits.`);
  }

  if (!/^[A-Z]{2}$/.test(stateCode)) {
    errors.push(`Invalid state code "${stateCode}". Characters 7–8 must be two letters.`);
  } else if (!Object.hasOwn(STATE_CODES, stateCode)) {
    errors.push(`Unrecognized state code "${stateCode}" in characters 7–8.`);
  } else {
    result.stateCode = stateCode;
    result.state = STATE_CODES[stateCode];
  }

  const currentYear = new Date().getUTCFullYear();
  if (!/^[0-9]{4}$/.test(yearCode)) {
    errors.push(`Invalid incorporation year "${yearCode}". Characters 9–12 must be four digits.`);
  } else if (Number(yearCode) < MIN_INCORPORATION_YEAR || Number(yearCode) > currentYear) {
    errors.push(`Invalid incorporation year "${yearCode}". Expected ${MIN_INCORPORATION_YEAR}–${currentYear}.`);
  } else {
    result.year = Number(yearCode);
  }

  if (!/^[A-Z]{3}$/.test(companyTypeCode)) {
    errors.push(`Invalid company type code "${companyTypeCode}". Characters 13–15 must be three letters.`);
  } else if (!Object.hasOwn(COMPANY_TYPES, companyTypeCode)) {
    errors.push(`Unrecognized company type code "${companyTypeCode}" in characters 13–15.`);
  } else {
    result.companyTypeCode = companyTypeCode;
    result.companyType = COMPANY_TYPES[companyTypeCode];
  }

  if (/^[0-9]{6}$/.test(registrationNumber)) {
    result.registrationNumber = registrationNumber;
  } else {
    errors.push(`Invalid registration number "${registrationNumber}". Characters 16–21 must be six digits.`);
  }
}

function validateLLPIN(result) {
  const { normalized: value, errors } = result;
  result.identifierType = 'LLPIN';

  if (value.length !== LLPIN_LENGTH) {
    errors.push(`An LLPIN must contain exactly ${LLPIN_LENGTH} characters, including the hyphen. Found ${value.length}.`);
  }

  // Use the separator if present to identify the two parts even when it is misplaced.
  const separatorIndex = value.indexOf('-');
  const prefix = separatorIndex === -1 ? value.slice(0, 3) : value.slice(0, separatorIndex);
  let digits = value.slice(separatorIndex + 1);
  if (separatorIndex === -1) {
    // Distinguish a missing separator from a wrong separator at position four.
    digits = value.slice(/^[A-Z0-9]$/.test(value[3] ?? '') ? 3 : 4);
  }

  if (!/^[A-Z]{3}$/.test(prefix)) {
    errors.push('An LLPIN must start with three letters (characters 1–3).');
  }
  if (value[3] !== '-') {
    errors.push('An LLPIN must have a hyphen at character 4 (example: AAA-1234).');
  }
  if (!/^[0-9]{4}$/.test(digits)) {
    errors.push('An LLPIN must end with four digits (characters 5–8).');
  }
}

export function validateIdentifier(input, line = 1) {
  const normalized = normalize(input);
  const format = identifyFormat(normalized);
  const result = {
    line,
    input,
    normalized,
    valid: false,
    identifierType: 'Unknown',
    entityType: null,
    listingStatus: null,
    stateCode: null,
    state: null,
    year: null,
    companyTypeCode: null,
    companyType: null,
    industryCode: null,
    registrationNumber: null,
    errors: [],
  };

  if (format === 'CIN') {
    validateCIN(result);
  } else if (format === 'LLPIN') {
    validateLLPIN(result);
  } else {
    result.errors.push(`Expected a 21-character CIN or an 8-character LLPIN (AAA-1234). Found ${normalized.length} characters.`);
  }

  result.valid = result.errors.length === 0;

  if (result.valid && format === 'CIN') {
    result.entityType = 'Company';
  } else if (result.valid && format === 'LLPIN') {
    result.entityType = 'LLP';
    result.listingStatus = 'Not applicable';
    result.companyType = 'Limited liability partnership';
  }

  return result;
}

export function checkBatch(input) {
  if (typeof input !== 'string') {
    return { code: 'INVALID_INPUT', error: 'Provide the identifiers as text, one per line.' };
  }
  if (input.length > MAX_INPUT_LENGTH) {
    return { code: 'INPUT_TOO_LONG', error: `The input contains ${input.length.toLocaleString('en-US')} characters. The maximum is ${MAX_INPUT_LENGTH.toLocaleString('en-US')}. Shorten the input and try again.` };
  }

  const lines = input.split(/\r\n|\n|\r/)
    .map((value, index) => ({ value, line: index + 1 }))
    .filter(({ value }) => value.trim() !== '');

  if (lines.length === 0) {
    return { code: 'EMPTY_INPUT', error: 'Enter at least one CIN or LLPIN.' };
  }
  if (lines.length > MAX_IDENTIFIERS) {
    return { code: 'TOO_MANY_IDENTIFIERS', error: `You entered ${lines.length.toLocaleString('en-US')} identifiers. Check up to ${MAX_IDENTIFIERS.toLocaleString('en-US')} at a time.` };
  }

  const results = lines.map(({ value, line }) => validateIdentifier(value, line));
  const valid = results.filter((result) => result.valid).length;

  return {
    results,
    summary: { total: results.length, valid, invalid: results.length - valid },
  };
}
