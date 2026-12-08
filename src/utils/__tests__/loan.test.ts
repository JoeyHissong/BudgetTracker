import { Bill, SplitFrequency } from '../../types';
import {
  compareSplitPayoff,
  estimateBillPayoff,
  estimateLoanPayoff,
  estimateSplitPayoff,
  formatMonthsRemaining,
  formatMonthsSaved,
} from '../loan';

describe('estimateLoanPayoff', () => {
  it('returns null when remaining balance is missing', () => {
    expect(estimateLoanPayoff(undefined, 100, 5)).toBeNull();
  });

  it('returns null when monthly payment is missing', () => {
    expect(estimateLoanPayoff(1000, undefined, 5)).toBeNull();
  });

  it('returns null when remaining balance is zero or negative', () => {
    expect(estimateLoanPayoff(0, 100, 5)).toBeNull();
    expect(estimateLoanPayoff(-50, 100, 5)).toBeNull();
  });

  it('returns null when monthly payment is zero or negative', () => {
    expect(estimateLoanPayoff(1000, 0, 5)).toBeNull();
    expect(estimateLoanPayoff(1000, -10, 5)).toBeNull();
  });

  it('computes simple division when there is no interest rate', () => {
    const result = estimateLoanPayoff(1200, 100, undefined);
    expect(result).toEqual({ monthsRemaining: 12, totalInterestRemaining: 0 });
  });

  it('computes simple division when the interest rate is zero', () => {
    const result = estimateLoanPayoff(1000, 250, 0);
    expect(result).toEqual({ monthsRemaining: 4, totalInterestRemaining: 0 });
  });

  it('rounds up fractional months for the zero-interest case', () => {
    const result = estimateLoanPayoff(1000, 300, 0);
    expect(result?.monthsRemaining).toBe(4);
  });

  it('computes an amortized payoff estimate with a positive interest rate', () => {
    // $10,000 balance, 6% APR, $300/mo payment.
    // Exact payoff time is ~36.56 months, so it should round up to 37.
    const result = estimateLoanPayoff(10000, 300, 6);
    expect(result).not.toBeNull();
    expect(result?.monthsRemaining).toBe(37);
    expect(result?.totalInterestRemaining).toBeGreaterThan(0);
    // Sanity check: total paid roughly equals balance + interest.
    expect(result!.monthsRemaining * 300).toBeCloseTo(
      10000 + result!.totalInterestRemaining,
      0,
    );
  });

  it('returns null when the payment does not cover accruing interest', () => {
    // $50,000 at 24% APR accrues $1000/mo in interest; a $50 payment can't keep up.
    const result = estimateLoanPayoff(50000, 50, 24);
    expect(result).toBeNull();
  });

  it('returns null when payment exactly equals monthly interest (no progress)', () => {
    // 12% APR on $10,000 accrues exactly $100/mo in interest.
    const result = estimateLoanPayoff(10000, 100, 12);
    expect(result).toBeNull();
  });
});

describe('estimateBillPayoff', () => {
  const baseLoan: Bill = {
    id: 'loan-1',
    name: 'Car Payment',
    amount: 310,
    category: 'Loan/Debt',
    dueDay: 8,
    note: '',
  };

  it('uses the bill amount as the projected payment, not the minimum', () => {
    // Paying $310/mo on a $1,000 balance at 0% is 4 months, even if the
    // lender's minimum is only $250. Projecting from the minimum would
    // ignore what the user actually pays.
    const bill: Bill = {
      ...baseLoan,
      amount: 310,
      remainingBalance: 1000,
      minimumPayment: 250,
      interestRate: 0,
    };
    expect(estimateBillPayoff(bill)).toEqual({
      monthsRemaining: 4,
      totalInterestRemaining: 0,
    });
  });

  it('falls back to amount when minimumPayment is not set', () => {
    const bill: Bill = {
      ...baseLoan,
      amount: 500,
      remainingBalance: 1000,
      interestRate: 0,
    };
    expect(estimateBillPayoff(bill)).toEqual({
      monthsRemaining: 2,
      totalInterestRemaining: 0,
    });
  });

  it('falls back to minimumPayment when amount is zero', () => {
    const bill: Bill = {
      ...baseLoan,
      amount: 0,
      remainingBalance: 1000,
      minimumPayment: 250,
      interestRate: 0,
    };
    expect(estimateBillPayoff(bill)).toEqual({
      monthsRemaining: 4,
      totalInterestRemaining: 0,
    });
  });

  it('returns null for a bill with no loan fields set', () => {
    expect(estimateBillPayoff(baseLoan)).toBeNull();
  });
});

describe('formatMonthsRemaining', () => {
  it('pluralizes "months" for values other than 1', () => {
    expect(formatMonthsRemaining(0)).toBe('0 months left');
    expect(formatMonthsRemaining(14)).toBe('14 months left');
  });

  it('uses singular "month" for exactly 1', () => {
    expect(formatMonthsRemaining(1)).toBe('1 month left');
  });
});

describe('estimateSplitPayoff', () => {
  // Fixed projection start so the schedule (which uses real calendar due
  // dates) is deterministic regardless of when the tests run.
  const start = new Date(2026, 11, 1); // Dec 1, 2026
  const atStart = (
    balance: number | undefined,
    paymentPerPeriod: number | undefined,
    frequency: SplitFrequency,
    rate: number | undefined,
    dueDay: number,
  ) => estimateSplitPayoff(balance, paymentPerPeriod, frequency, rate, dueDay, start);

  it('returns null when remaining balance or payment is missing or non-positive', () => {
    expect(estimateSplitPayoff(undefined, 150, 'biweekly', 6)).toBeNull();
    expect(estimateSplitPayoff(10000, undefined, 'biweekly', 6)).toBeNull();
    expect(estimateSplitPayoff(0, 150, 'biweekly', 6)).toBeNull();
    expect(estimateSplitPayoff(10000, 0, 'biweekly', 6)).toBeNull();
  });

  it('matches simple division when there is no interest rate, for both frequencies', () => {
    // $1200 balance, $50 every two weeks (= $100/mo equivalent), 0% APR.
    expect(atStart(1200, 50, 'biweekly', 0, 8)).toEqual({
      monthsRemaining: 12,
      totalInterestRemaining: 0,
    });
    // $1200 balance, $25 every week (= $100/mo equivalent), 0% APR.
    expect(atStart(1200, 25, 'weekly', 0, 8)).toEqual({
      monthsRemaining: 12,
      totalInterestRemaining: 0,
    });
  });

  it('pays less interest than the same total paid monthly, without inventing extra payments', () => {
    const monthly = estimateLoanPayoff(10000, 300, 6);
    const biweekly = atStart(10000, 150, 'biweekly', 6, 8);
    const weekly = atStart(10000, 75, 'weekly', 6, 8);

    expect(monthly).not.toBeNull();
    expect(biweekly).not.toBeNull();
    expect(weekly).not.toBeNull();

    // The split schedule adds up to the same 12 monthly payments a year,
    // so it should not claim a dramatically shorter payoff. Any savings
    // come from paying earlier in the month.
    expect(biweekly!.monthsRemaining).toBeGreaterThanOrEqual(
      monthly!.monthsRemaining - 1,
    );
    expect(weekly!.monthsRemaining).toBeGreaterThanOrEqual(
      monthly!.monthsRemaining - 1,
    );
    expect(biweekly!.totalInterestRemaining).toBeLessThan(
      monthly!.totalInterestRemaining,
    );
    expect(weekly!.totalInterestRemaining).toBeLessThan(
      monthly!.totalInterestRemaining,
    );
  });

  it('applies every installment on early-month split schedules', () => {
    // Early-month due dates used to collapse several installments onto the
    // 1st. They now spread across distinct dates, but all of them must
    // still reduce principal.
    const dueFifth = atStart(10000, 75, 'weekly', 6, 5);
    const dueFirst = atStart(10000, 75, 'weekly', 6, 1);

    expect(dueFifth).not.toBeNull();
    expect(dueFirst).not.toBeNull();
    // Spreading the same monthly total earlier in the month should never
    // cost more interest than spreading it later.
    expect(dueFirst!.totalInterestRemaining).toBeLessThan(
      dueFifth!.totalInterestRemaining,
    );
  });

  it('returns null when the split payment does not cover accruing interest', () => {
    // 24% APR on $50,000 accrues far more than a $25/biweekly payment covers.
    expect(estimateSplitPayoff(50000, 25, 'biweekly', 24)).toBeNull();
  });
});

describe('compareSplitPayoff', () => {
  const baseLoan: Bill = {
    id: 'loan-1',
    name: 'Car Payment',
    amount: 300,
    category: 'Loan/Debt',
    dueDay: 8,
    note: '',
    remainingBalance: 10000,
    interestRate: 6,
  };

  it('reports time and interest saved by splitting biweekly', () => {
    const result = compareSplitPayoff(baseLoan, 'biweekly');
    expect(result).not.toBeNull();
    // The split schedule pays the same annual total as monthly, so the
    // whole-month payoff time may be unchanged; any savings come from
    // paying earlier in the month.
    expect(result!.monthsSaved).toBeGreaterThanOrEqual(0);
    expect(result!.interestSaved).toBeGreaterThan(0);
    expect(result!.totalInterestRemaining).toBeLessThan(
      estimateLoanPayoff(10000, 300, 6)!.totalInterestRemaining,
    );
  });

  it('uses the bill amount over minimumPayment when set', () => {
    // The minimum is a floor, not what the user actually pays. Projecting
    // from $500 when the minimum is $300 would understate the real plan.
    const bill: Bill = { ...baseLoan, amount: 500, minimumPayment: 300 };
    const result = compareSplitPayoff(bill, 'biweekly');
    const expectedStandard = estimateLoanPayoff(10000, 500, 6)!;
    expect(result).not.toBeNull();
    expect(result!.totalInterestRemaining).toBeLessThan(
      expectedStandard.totalInterestRemaining,
    );
    // Different from a $300/mo bill, which is what the old code assumed.
    expect(result).not.toEqual(compareSplitPayoff(baseLoan, 'biweekly'));
  });

  it('returns null when there is no loan data to compare', () => {
    const bill: Bill = { ...baseLoan, remainingBalance: undefined, interestRate: undefined };
    expect(compareSplitPayoff(bill, 'biweekly')).toBeNull();
  });

  it('returns no savings (but not null) at 0% interest', () => {
    const bill: Bill = { ...baseLoan, interestRate: 0 };
    const result = compareSplitPayoff(bill, 'biweekly');
    expect(result).not.toBeNull();
    expect(result!.interestSaved).toBe(0);
  });
});

describe('formatMonthsSaved', () => {
  it('pluralizes "months" for values other than 1', () => {
    expect(formatMonthsSaved(0)).toBe('0 months sooner');
    expect(formatMonthsSaved(4)).toBe('4 months sooner');
  });

  it('uses singular "month" for exactly 1', () => {
    expect(formatMonthsSaved(1)).toBe('1 month sooner');
  });
});
