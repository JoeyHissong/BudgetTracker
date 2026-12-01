import { Bill } from '../../types';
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

  it('uses minimumPayment when set, instead of amount', () => {
    const bill: Bill = {
      ...baseLoan,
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
  it('returns null when remaining balance or payment is missing or non-positive', () => {
    expect(estimateSplitPayoff(undefined, 150, 'biweekly', 6)).toBeNull();
    expect(estimateSplitPayoff(10000, undefined, 'biweekly', 6)).toBeNull();
    expect(estimateSplitPayoff(0, 150, 'biweekly', 6)).toBeNull();
    expect(estimateSplitPayoff(10000, 0, 'biweekly', 6)).toBeNull();
  });

  it('matches simple division when there is no interest rate, for both frequencies', () => {
    // $1200 balance, $50 every two weeks (= $100/mo equivalent), 0% APR.
    expect(estimateSplitPayoff(1200, 50, 'biweekly', 0)).toEqual({
      monthsRemaining: 12,
      totalInterestRemaining: 0,
    });
    // $1200 balance, $25 every week (= $100/mo equivalent), 0% APR.
    expect(estimateSplitPayoff(1200, 25, 'weekly', 0)).toEqual({
      monthsRemaining: 12,
      totalInterestRemaining: 0,
    });
  });

  it('pays off sooner with less interest than the same total paid monthly, with a positive rate', () => {
    const monthly = estimateLoanPayoff(10000, 300, 6);
    const biweekly = estimateSplitPayoff(10000, 150, 'biweekly', 6);
    const weekly = estimateSplitPayoff(10000, 75, 'weekly', 6);

    expect(monthly).not.toBeNull();
    expect(biweekly).not.toBeNull();
    expect(weekly).not.toBeNull();

    expect(biweekly!.monthsRemaining).toBeLessThan(monthly!.monthsRemaining);
    expect(biweekly!.totalInterestRemaining).toBeLessThan(monthly!.totalInterestRemaining);
    expect(weekly!.monthsRemaining).toBeLessThanOrEqual(monthly!.monthsRemaining);
    expect(weekly!.totalInterestRemaining).toBeLessThan(monthly!.totalInterestRemaining);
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
    expect(result!.monthsSaved).toBeGreaterThan(0);
    expect(result!.interestSaved).toBeGreaterThan(0);
  });

  it('uses minimumPayment over amount when set', () => {
    const bill: Bill = { ...baseLoan, amount: 500, minimumPayment: 300 };
    const result = compareSplitPayoff(bill, 'biweekly');
    expect(result).toEqual(compareSplitPayoff(baseLoan, 'biweekly'));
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
