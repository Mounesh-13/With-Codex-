import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateNewRegimeTax,
  calculateOldRegimeTax,
  calculateTaxes,
} from "./taxCalculator.ts";
import type { TaxCalculationInputs } from "./taxCalculator.ts";

const baseInputs: TaxCalculationInputs = {
  age: "below60",
  grossSalary: 0,
  basicSalary: 0,
  hraReceived: 0,
  rentPaid: 0,
  livesInMetro: false,
  deduction80c: 0,
  deduction80d: 0,
  deduction80tta: 0,
  homeLoanInterest: 0,
  npsContribution: 0,
};

test("Old regime rebate threshold: taxable income up to 5L => zero tax", () => {
  const inputs: TaxCalculationInputs = {
    ...baseInputs,
    grossSalary: 550_000, // taxable 5,00,000 after standard deduction
  };
  assert.equal(calculateOldRegimeTax(inputs), 0);
});

test("New regime rebate threshold: taxable income up to 7L => zero tax", () => {
  const inputs: TaxCalculationInputs = {
    ...baseInputs,
    grossSalary: 750_000, // taxable 7,00,000 after standard deduction
  };
  assert.equal(calculateNewRegimeTax(inputs), 0);
});

test("New regime marginal relief near 7L threshold applies correctly", () => {
  const inputs: TaxCalculationInputs = {
    ...baseInputs,
    grossSalary: 750_100, // taxable 7,00,100 => excess 100 => tax capped to 100 + 4% cess = 104
  };
  assert.equal(calculateNewRegimeTax(inputs), 104);
});

test("Equal taxes return 'either' recommendation", () => {
  const result = calculateTaxes(baseInputs);
  assert.equal(result.oldRegimeTax, result.newRegimeTax);
  assert.equal(result.savings, 0);
  assert.equal(result.recommendedRegime, "either");
});

test("Deduction-heavy input can make old regime better", () => {
  const inputs: TaxCalculationInputs = {
    ...baseInputs,
    grossSalary: 1_200_000,
    basicSalary: 600_000,
    hraReceived: 240_000,
    rentPaid: 300_000,
    livesInMetro: true,
    deduction80c: 150_000,
    deduction80d: 25_000,
    npsContribution: 50_000,
    homeLoanInterest: 200_000,
  };
  const result = calculateTaxes(inputs);
  assert.equal(result.recommendedRegime, "old");
});

test("No-deduction input can make new regime better", () => {
  const inputs: TaxCalculationInputs = {
    ...baseInputs,
    grossSalary: 1_200_000,
  };
  const result = calculateTaxes(inputs);
  assert.equal(result.recommendedRegime, "new");
});
