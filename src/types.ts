export type BillCategory =
  | 'Rent/Mortgage'
  | 'Utilities'
  | 'Internet/Phone'
  | 'Subscriptions'
  | 'Insurance'
  | 'Loan/Debt'
  | 'Other';

/** How often a loan's payment is split into smaller installments. */
export type SplitFrequency = 'weekly' | 'biweekly';

export interface Bill {
  id: string;
  name: string;
  amount: number;
  category: BillCategory;
  /** Day of the month the bill is due, 1-31 (clamped to the month's actual length). */
  dueDay: number;
  note: string;
  /**
   * Loan-specific details, only meaningful when category is 'Loan/Debt'.
   * Kept optional so existing non-loan bills are unaffected.
   */
  /** Annual interest rate as a percentage, e.g. 5.25 for 5.25%. */
  interestRate?: number;
  /** Remaining principal balance owed on the loan. */
  remainingBalance?: number;
  /** Minimum required payment per period, if different from `amount`. */
  minimumPayment?: number;
  /** Name of the lender or institution the loan is with. */
  lender?: string;
  /**
   * Optional plan to pay this loan in smaller installments every week or
   * every two weeks instead of one lump sum per month. The split payments
   * add up to the same amount, but paying more often means the extra
   * payment that accrues each year chips away at principal faster and
   * accrues less total interest. This is purely a projection shown to the
   * user; it doesn't change the bill's due date or how payments are
   * tracked.
   */
  splitFrequency?: SplitFrequency;
}

/**
 * Tracks that a given bill (or, for a split bill, one specific installment
 * of it) was marked paid for a given "YYYY-MM" month.
 */
export interface PaymentRecord {
  billId: string;
  monthKey: string;
  /**
   * 0-based index of the installment this record marks paid, for a bill
   * with `splitFrequency` set. Omitted for a bill paid as a single
   * whole-month payment.
   */
  installmentIndex?: number;
}

export type PayFrequency = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly';

export interface PaySchedule {
  /** Take-home amount received on each payday. */
  amount: number;
  frequency: PayFrequency;
  /**
   * ISO "YYYY-MM-DD" date of a known past or upcoming payday. Used as the
   * recurrence anchor for 'weekly' and 'biweekly' schedules.
   */
  anchorDate: string;
  /**
   * Day of the month (1-31, clamped to the month's actual length) used for
   * 'monthly' schedules, and as the first payday of the month for
   * 'semimonthly' schedules.
   */
  dayOfMonth: number;
  /** Second day of the month (1-31) for 'semimonthly' schedules only. */
  secondDayOfMonth?: number;
}
