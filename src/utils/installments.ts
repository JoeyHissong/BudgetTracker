import { Bill, SplitFrequency } from '../types';
import { clampDueDay, daysInMonth } from './date';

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
 * week or every two weeks. Any rounding remainder (when the amount doesn't
 * divide evenly) is added to the last installment, so the parts always sum
 * exactly to the bill's full amount.
 *
 * The normal schedule works backward from the bill's due day, so the final
 * installment lands on the actual deadline. That keeps late-month bills
 * from being pushed into the next month and preserves as much time as
 * possible before each payment.
 *
 * When that backward schedule would start before the 1st, the schedule
 * instead starts on the due day and steps forward. This avoids collapsing
 * early-month installments onto the 1st: a weekly bill due on the 3rd lands
 * on the 3rd, 10th, 17th, and 24th.
 *
 * For the rare early-month case where neither full-cadence schedule fits
 * inside the month, the installments are spread evenly from the 1st through
 * the due day. This keeps every installment within the month and avoids
 * duplicate due dates.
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

  const backwardDueDays = Array.from({ length: count }, (_, index) => {
    const stepsBeforeLast = count - 1 - index;
    return lastDueDay - stepsBeforeLast * step;
  });

  let dueDays: number[];
  if (backwardDueDays[0] >= 1) {
    dueDays = backwardDueDays;
  } else {
    const forwardDueDays = Array.from(
      { length: count },
      (_, index) => lastDueDay + index * step,
    );

    if (forwardDueDays[count - 1] <= daysInMonth(month)) {
      dueDays = forwardDueDays;
    } else {
      // Neither exact cadence fits inside this month. Spread the
      // installments across the available early-month days instead of
      // bunching them onto the 1st or pushing them past month end.
      dueDays = Array.from({ length: count }, (_, index) =>
        Math.round(1 + ((lastDueDay - 1) * index) / (count - 1)),
      );
    }
  }

  const installments: BillInstallment[] = dueDays.map((dueDay, index) => ({
    index,
    dueDay,
    amount: baseAmount,
  }));

  const remainder = roundToCents(bill.amount - baseAmount * count);
  if (remainder !== 0) {
    const last = installments[installments.length - 1];
    last.amount = roundToCents(last.amount + remainder);
  }

  return installments;
};
