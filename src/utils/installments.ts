import { Bill, SplitFrequency } from '../types';
import { clampDueDay } from './date';

export interface BillInstallment {
  /** 0-based index into this bill's installments for the given month. */
  index: number;
  /** Day of the month this installment is due, already clamped to the month's length. */
  dueDay: number;
  /** This installment's share of the bill's total monthly amount. */
  amount: number;
}

/** Number of installments per month for each split frequency. */
export const INSTALLMENTS_PER_MONTH: Record<SplitFrequency, number> = {
  weekly: 4,
  biweekly: 2,
};

const DAYS_BETWEEN_INSTALLMENTS: Record<SplitFrequency, number> = {
  weekly: 7,
  biweekly: 14,
};

const roundToCents = (value: number): number => Math.round(value * 100) / 100;

/**
 * Splits a bill's monthly amount into evenly-sized installments due every
 * week or every two weeks. The bill's normal due day is a fixed, final
 * deadline (e.g. a credit card due the 31st), so the *last* installment is
 * anchored there and earlier installments step backward from it, clamped
 * to no earlier than the 1st of the month. Any rounding remainder (when
 * the amount doesn't divide evenly) is added to the last installment, so
 * the parts always sum exactly to the bill's full amount.
 *
 * Stepping backward (rather than forward from the due day) avoids bunching
 * every installment onto the same day for bills due late in the month --
 * e.g. a biweekly split due the 31st lands on the 17th and the 31st, not
 * the 31st twice. The same bunching can still happen for the earlier
 * installments of bills due very early in the month, since there's no
 * previous month to borrow days from; there's no cross-month due-date
 * anchor for bills, only a day-of-month, so installments are always scoped
 * to a single calendar month.
 *
 * When a bill has no split frequency, this returns a single installment
 * matching the bill's own due day and full amount, so callers can treat
 * split and non-split bills the same way.
 */
export const getBillInstallments = (bill: Bill, month: Date): BillInstallment[] => {
  if (!bill.splitFrequency) {
    return [{ index: 0, dueDay: clampDueDay(month, bill.dueDay), amount: bill.amount }];
  }

  const count = INSTALLMENTS_PER_MONTH[bill.splitFrequency];
  const step = DAYS_BETWEEN_INSTALLMENTS[bill.splitFrequency];
  const baseAmount = roundToCents(bill.amount / count);
  const lastDueDay = clampDueDay(month, bill.dueDay);

  const installments: BillInstallment[] = Array.from({ length: count }, (_, index) => {
    const stepsBeforeLast = count - 1 - index;
    const dueDay = Math.max(lastDueDay - stepsBeforeLast * step, 1);
    return { index, dueDay, amount: baseAmount };
  });

  const remainder = roundToCents(bill.amount - baseAmount * count);
  if (remainder !== 0) {
    const last = installments[installments.length - 1];
    last.amount = roundToCents(last.amount + remainder);
  }

  return installments;
};
