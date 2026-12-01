import { Bill, SplitFrequency } from '../types';

export interface LoanPayoffEstimate {
  /** Number of months until the loan is paid off, rounded up to the next whole month. */
  monthsRemaining: number;
  /** Total interest paid over the remaining life of the loan, given a fixed payment and rate. */
  totalInterestRemaining: number;
}

/**
 * Estimates how many months are left to pay off a loan, given its remaining
 * balance, a fixed monthly payment, and an annual interest rate.
 *
 * Returns `null` when there isn't enough data to compute an estimate, or
 * when the monthly payment doesn't even cover the interest accruing each
 * month (the balance would never go down, so "months remaining" isn't a
 * meaningful finite number).
 *
 * This assumes a fixed payment and a fixed rate for the life of the loan
 * (standard monthly-compounding amortization). Real-world loans with
 * variable rates, fees, or irregular extra payments will drift from this
 * estimate over time.
 */
export const estimateLoanPayoff = (
  remainingBalance: number | undefined,
  monthlyPayment: number | undefined,
  annualInterestRate: number | undefined,
): LoanPayoffEstimate | null => {
  if (
    remainingBalance === undefined ||
    monthlyPayment === undefined ||
    remainingBalance <= 0 ||
    monthlyPayment <= 0
  ) {
    return null;
  }

  const rate = annualInterestRate ?? 0;
  const monthlyRate = rate / 100 / 12;

  if (monthlyRate <= 0) {
    const monthsRemaining = Math.ceil(remainingBalance / monthlyPayment);
    return { monthsRemaining, totalInterestRemaining: 0 };
  }

  // The payment must cover at least the interest accruing each month,
  // otherwise the balance never decreases (negative amortization).
  const monthlyInterest = monthlyRate * remainingBalance;
  if (monthlyPayment <= monthlyInterest) {
    return null;
  }

  const monthsExact =
    -Math.log(1 - (monthlyRate * remainingBalance) / monthlyPayment) /
    Math.log(1 + monthlyRate);

  if (!Number.isFinite(monthsExact)) {
    return null;
  }

  const monthsRemaining = Math.ceil(monthsExact);
  const totalInterestRemaining = Math.max(
    monthsRemaining * monthlyPayment - remainingBalance,
    0,
  );

  return { monthsRemaining, totalInterestRemaining };
};

/**
 * Convenience wrapper that pulls the relevant fields off a {@link Bill},
 * using `minimumPayment` as the monthly payment when set, falling back to
 * the bill's regular `amount` otherwise.
 */
export const estimateBillPayoff = (bill: Bill): LoanPayoffEstimate | null =>
  estimateLoanPayoff(
    bill.remainingBalance,
    bill.minimumPayment ?? bill.amount,
    bill.interestRate,
  );

/** e.g. "14 months left" or "1 month left" */
export const formatMonthsRemaining = (monthsRemaining: number): string =>
  `${monthsRemaining} ${monthsRemaining === 1 ? 'month' : 'months'} left`;

const DAYS_PER_SPLIT_PERIOD: Record<SplitFrequency, number> = {
  weekly: 7,
  biweekly: 14,
};

/** Number of split installments that make up one month's payment. */
const SPLIT_PERIODS_PER_MONTH: Record<SplitFrequency, number> = {
  weekly: 4,
  biweekly: 2,
};

const AVERAGE_DAYS_PER_MONTH = 365 / 12;

/** Maximum periods to simulate before giving up (100 years at the fastest cadence). */
const MAX_SPLIT_PERIODS = 52 * 100;

/**
 * Estimates payoff when a fixed payment is made every week or every two
 * weeks, rather than once a month, using simple daily interest accrued
 * between payments (annual rate / 365 * days elapsed).
 *
 * Splitting a monthly payment in half and paying it every two weeks (or in
 * quarters, paid weekly) works out to 26 (or 52) payments a year -- the
 * equivalent of 13 monthly payments instead of 12. That extra payment each
 * year chips away at principal faster and accrues less interest overall
 * than paying the same total once a month.
 *
 * Returns `null` under the same conditions as {@link estimateLoanPayoff}:
 * missing/non-positive inputs, or a payment that doesn't even cover the
 * interest accruing between payments.
 */
export const estimateSplitPayoff = (
  remainingBalance: number | undefined,
  paymentPerPeriod: number | undefined,
  frequency: SplitFrequency,
  annualInterestRate: number | undefined,
): LoanPayoffEstimate | null => {
  if (
    remainingBalance === undefined ||
    paymentPerPeriod === undefined ||
    remainingBalance <= 0 ||
    paymentPerPeriod <= 0
  ) {
    return null;
  }

  const dailyRate = (annualInterestRate ?? 0) / 100 / 365;
  const daysPerPeriod = DAYS_PER_SPLIT_PERIOD[frequency];

  let balance = remainingBalance;
  let totalInterest = 0;
  let periodsElapsed = 0;

  while (balance > 0) {
    const interest = balance * dailyRate * daysPerPeriod;
    if (paymentPerPeriod <= interest) {
      // Negative amortization: the balance would never go down.
      return null;
    }
    totalInterest += interest;
    balance = balance + interest - paymentPerPeriod;
    periodsElapsed += 1;
    if (periodsElapsed > MAX_SPLIT_PERIODS) {
      return null;
    }
  }

  const monthsRemaining = Math.ceil((periodsElapsed * daysPerPeriod) / AVERAGE_DAYS_PER_MONTH);
  return { monthsRemaining, totalInterestRemaining: totalInterest };
};

export interface SplitPayoffComparison extends LoanPayoffEstimate {
  /** Whole months saved versus paying the same total once a month. */
  monthsSaved: number;
  /** Interest saved versus paying the same total once a month. */
  interestSaved: number;
}

/**
 * Compares paying off a loan's bill via equal-sized weekly/biweekly
 * installments against paying the same total once a month (using
 * `minimumPayment`, falling back to `amount`), and reports the time and
 * interest that splitting saves.
 *
 * Returns `null` when either estimate can't be computed, e.g. there isn't
 * enough loan data on the bill, or the split payment doesn't cover accruing
 * interest.
 */
export const compareSplitPayoff = (
  bill: Bill,
  frequency: SplitFrequency,
): SplitPayoffComparison | null => {
  const monthlyPayment = bill.minimumPayment ?? bill.amount;
  const standard = estimateLoanPayoff(bill.remainingBalance, monthlyPayment, bill.interestRate);
  if (!standard) {
    return null;
  }

  const paymentPerPeriod = monthlyPayment / SPLIT_PERIODS_PER_MONTH[frequency];
  const split = estimateSplitPayoff(
    bill.remainingBalance,
    paymentPerPeriod,
    frequency,
    bill.interestRate,
  );
  if (!split) {
    return null;
  }

  return {
    ...split,
    monthsSaved: Math.max(standard.monthsRemaining - split.monthsRemaining, 0),
    interestSaved: Math.max(standard.totalInterestRemaining - split.totalInterestRemaining, 0),
  };
};

/** e.g. "4 months sooner" or "1 month sooner" */
export const formatMonthsSaved = (monthsSaved: number): string =>
  `${monthsSaved} ${monthsSaved === 1 ? 'month' : 'months'} sooner`;
