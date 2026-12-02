import { Bill, SplitFrequency } from '../types';
import { getBillInstallments } from './installments';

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
 * using the bill's regular `amount` as the projected monthly payment (the
 * amount actually budgeted and tracked each month), falling back to
 * `minimumPayment` only when no amount is set.
 */
export const estimateBillPayoff = (bill: Bill): LoanPayoffEstimate | null =>
  estimateLoanPayoff(
    bill.remainingBalance,
    bill.amount > 0 ? bill.amount : bill.minimumPayment,
    bill.interestRate,
  );

/** e.g. "14 months left" or "1 month left" */
export const formatMonthsRemaining = (monthsRemaining: number): string =>
  `${monthsRemaining} ${monthsRemaining === 1 ? 'month' : 'months'} left`;

/**
 * Number of split installments per month. This intentionally matches
 * {@link getBillInstallments}: a "weekly" plan is 4 installments a month and
 * a "biweekly" plan is 2, both anchored to the bill's due day. It is not a
 * true every-7/14-days schedule, which would produce 52/26 payments a year.
 */
const SPLIT_PERIODS_PER_MONTH: Record<SplitFrequency, number> = {
  weekly: 4,
  biweekly: 2,
};

const AVERAGE_DAYS_PER_MONTH = 365 / 12;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Maximum months to simulate before giving up (100 years). */
const MAX_SCHEDULE_MONTHS = 12 * 100;

interface SplitPayoffInputs {
  remainingBalance: number | undefined;
  /** Total amount paid per month, split across the plan's installments. */
  monthlyPayment: number | undefined;
  frequency: SplitFrequency;
  annualInterestRate: number | undefined;
  /** Due day the installments are anchored to, matching the bill. */
  dueDay: number;
  /** First day of the projection. Defaults to today. */
  startDate?: Date;
}

/**
 * Simulates the app's actual split schedule: {@link getBillInstallments}
 * produces the same 4 (weekly) or 2 (biweekly) installments per month that
 * the bill list and reminders use, and interest accrues daily between those
 * real calendar due dates.
 *
 * Because the installments add up to the same monthly total as a single
 * payment, splitting does not create an extra payment each year. Any
 * savings come only from paying earlier in the month, so they are usually
 * modest and may not change the whole-month payoff estimate.
 */
const simulateSplitPayoff = ({
  remainingBalance,
  monthlyPayment,
  frequency,
  annualInterestRate,
  dueDay,
  startDate = new Date(),
}: SplitPayoffInputs): LoanPayoffEstimate | null => {
  if (
    remainingBalance === undefined ||
    monthlyPayment === undefined ||
    remainingBalance <= 0 ||
    monthlyPayment <= 0
  ) {
    return null;
  }

  const dailyRate = (annualInterestRate ?? 0) / 100 / 365;
  const projectionStart = new Date(startDate);
  projectionStart.setHours(0, 0, 0, 0);

  const templateBill: Bill = {
    id: '',
    name: '',
    amount: monthlyPayment,
    category: 'Loan/Debt',
    dueDay,
    note: '',
    splitFrequency: frequency,
  };

  let balance = remainingBalance;
  let totalInterest = 0;
  let cursor = projectionStart;

  for (let monthOffset = 0; monthOffset < MAX_SCHEDULE_MONTHS; monthOffset++) {
    const monthDate = new Date(
      projectionStart.getFullYear(),
      projectionStart.getMonth() + monthOffset,
      1,
    );

    for (const installment of getBillInstallments(templateBill, monthDate)) {
      const dueDate = new Date(
        monthDate.getFullYear(),
        monthDate.getMonth(),
        installment.dueDay,
      );
      // Only the first month can contain installments that already
      // passed before the projection starts; skip those. Later months are
      // fully in the future, and multiple installments may share a date
      // (e.g. an early-due weekly bill clamped to the 1st), so same-day
      // payments must all be applied with zero days of interest between
      // them. An installment due exactly today is still upcoming.
      if (
        monthOffset === 0 &&
        dueDate.getTime() < projectionStart.getTime()
      ) {
        continue;
      }

      const daysElapsed = Math.max(
        Math.round((dueDate.getTime() - cursor.getTime()) / MS_PER_DAY),
        0,
      );
      const interest = balance * dailyRate * daysElapsed;
      if (dailyRate > 0 && installment.amount <= interest) {
        // Negative amortization: this payment doesn't cover the interest
        // accrued since the previous installment.
        return null;
      }

      totalInterest += interest;
      balance = balance + interest - installment.amount;
      cursor = dueDate;

      if (balance <= 0) {
        const daysToPayoff = Math.round(
          (cursor.getTime() - projectionStart.getTime()) / MS_PER_DAY,
        );
        return {
          monthsRemaining: Math.max(
            Math.ceil(daysToPayoff / AVERAGE_DAYS_PER_MONTH),
            1,
          ),
          totalInterestRemaining: totalInterest,
        };
      }
    }
  }

  return null;
};

/**
 * Estimates payoff for a weekly/biweekly installment plan using the same
 * schedule as the bill list: `paymentPerPeriod` is the amount per
 * installment, `dueDay` (defaulting to the 28th) anchors the schedule, and
 * `startDate` (defaulting to today) is the first day of the projection.
 *
 * Returns `null` under the same conditions as {@link estimateLoanPayoff}:
 * missing/non-positive inputs, or a payment that doesn't cover accruing
 * interest.
 */
export const estimateSplitPayoff = (
  remainingBalance: number | undefined,
  paymentPerPeriod: number | undefined,
  frequency: SplitFrequency,
  annualInterestRate: number | undefined,
  dueDay: number = 28,
  startDate?: Date,
): LoanPayoffEstimate | null => {
  if (paymentPerPeriod === undefined || paymentPerPeriod <= 0) {
    return null;
  }
  return simulateSplitPayoff({
    remainingBalance,
    monthlyPayment: paymentPerPeriod * SPLIT_PERIODS_PER_MONTH[frequency],
    frequency,
    annualInterestRate,
    dueDay,
    startDate,
  });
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
  // Project from the amount actually budgeted/paid each month. The minimum
  // is a fallback for bills without a regular amount, not an override:
  // paying more than the minimum is the whole point of a payoff plan.
  const monthlyPayment = bill.amount > 0 ? bill.amount : bill.minimumPayment;
  if (monthlyPayment === undefined) {
    return null;
  }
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
    bill.dueDay,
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
