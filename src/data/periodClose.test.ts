import test from 'node:test';
import assert from 'node:assert/strict';
import { isFiscalYearLocked, normalizeFiscalYear } from './periodClose';

test('normalizes Persian and Arabic-Indic fiscal-year digits to canonical ASCII', () => {
  assert.equal(normalizeFiscalYear('۱۴۰۴/۰۹/۲۸'), '1404');
  assert.equal(normalizeFiscalYear('١٤٠٤/٠٩/٢٨'), '1404');
  assert.equal(normalizeFiscalYear('1404-09-28'), '1404');
});

test('matches locked years regardless of stored or document digit system', () => {
  assert.equal(isFiscalYearLocked(['۱۴۰۴'], '1404/09/28'), true);
  assert.equal(isFiscalYearLocked(['1404'], '۱۴۰۴/۰۹/۲۸'), true);
  assert.equal(isFiscalYearLocked(['١٤٠٤'], '۱۴۰۴/۰۹/۲۸'), true);
  assert.equal(isFiscalYearLocked(['1403'], '۱۴۰۴/۰۹/۲۸'), false);
});

test('rejects malformed fiscal dates instead of matching only their first four digits', () => {
  assert.equal(normalizeFiscalYear('1404garbage'), '');
  assert.equal(normalizeFiscalYear('1404/99/28'), '');
  assert.equal(normalizeFiscalYear('1404/09/99'), '');
  assert.equal(isFiscalYearLocked(['1404'], '1404garbage'), false);
  assert.equal(isFiscalYearLocked(['1404'], '1404/99/28'), false);
});

test('does not treat an empty or malformed date as a locked fiscal year', () => {
  assert.equal(isFiscalYearLocked(['1404'], ''), false);
  assert.equal(isFiscalYearLocked(['1404'], 'not-a-date'), false);
});

test('converts Gregorian date-input values to the corresponding Jalali fiscal year', () => {
  assert.equal(normalizeFiscalYear('2026-12-19'), '1405');
  assert.equal(isFiscalYearLocked(['1405'], '2026-12-19'), true);
  assert.equal(isFiscalYearLocked(['1404'], '2026-12-19'), false);
  assert.equal(normalizeFiscalYear('2025-03-21'), '1404');
});
