import { Bill } from '../../types';
import { getBillInstallments } from '../installments';

// January 2026 has 31 days.
const JAN_2026 = new Date(2026, 0, 1);
// February 2026 has 28 days.
const FEB_2026 = new Date(2026, 1, 1);

const baseBill: Bill = {
  id: 'bill-1',
  name: 'Car Loan',
  amount: 300,
  category: 'Loan/Debt',
  dueDay: 5,
  note: '',
};

describe('getBillInstallments', () => {
  it('returns a single installment matching the bill when there is no split frequency', () => {
    expect(getBillInstallments(baseBill, JAN_2026)).toEqual([
      { index: 0, dueDay: 5, amount: 300 },
    ]);
  });

  it('splits into two even installments two weeks apart for biweekly, ending on the due day', () => {
    const bill: Bill = { ...baseBill, dueDay: 19, splitFrequency: 'biweekly' };
    expect(getBillInstallments(bill, JAN_2026)).toEqual([
      { index: 0, dueDay: 5, amount: 150 },
      { index: 1, dueDay: 19, amount: 150 },
    ]);
  });

  it('splits into four even installments a week apart for weekly, ending on the due day', () => {
    const bill: Bill = { ...baseBill, dueDay: 26, splitFrequency: 'weekly' };
    expect(getBillInstallments(bill, JAN_2026)).toEqual([
      { index: 0, dueDay: 5, amount: 75 },
      { index: 1, dueDay: 12, amount: 75 },
      { index: 2, dueDay: 19, amount: 75 },
      { index: 3, dueDay: 26, amount: 75 },
    ]);
  });

  it('anchors the last installment on a due day at the end of the month, instead of repeating it', () => {
    // This was the reported bug: a bill due the 31st split biweekly must
    // NOT produce two installments both due the 31st.
    const bill: Bill = { ...baseBill, dueDay: 31, splitFrequency: 'biweekly' };
    expect(getBillInstallments(bill, JAN_2026)).toEqual([
      { index: 0, dueDay: 17, amount: 150 },
      { index: 1, dueDay: 31, amount: 150 },
    ]);
  });

  it('anchors the last installment on a due day at the end of a short month', () => {
    const bill: Bill = { ...baseBill, dueDay: 28, splitFrequency: 'weekly' };
    expect(getBillInstallments(bill, FEB_2026)).toEqual([
      { index: 0, dueDay: 7, amount: 75 },
      { index: 1, dueDay: 14, amount: 75 },
      { index: 2, dueDay: 21, amount: 75 },
      { index: 3, dueDay: 28, amount: 75 },
    ]);
  });

  it('puts the rounding remainder on the last installment so parts sum to the full amount', () => {
    const bill: Bill = { ...baseBill, amount: 100, splitFrequency: 'weekly' };
    const installments = getBillInstallments(bill, JAN_2026);
    // 100 / 4 = 25 exactly, no remainder case; use an amount that doesn't divide evenly.
    const unevenBill: Bill = { ...baseBill, amount: 100.01, splitFrequency: 'weekly' };
    const unevenInstallments = getBillInstallments(unevenBill, JAN_2026);
    const total = unevenInstallments.reduce((sum, i) => sum + i.amount, 0);
    expect(Math.round(total * 100) / 100).toBe(100.01);
    expect(installments.reduce((sum, i) => sum + i.amount, 0)).toBe(100);
  });

  it('clamps an early installment to the 1st when stepping back would go negative', () => {
    // Due day 5, weekly: stepping back 7/14/21 days all go below day 1,
    // so those installments clamp to day 1 instead of going negative.
    const bill: Bill = { ...baseBill, dueDay: 5, splitFrequency: 'weekly' };
    expect(getBillInstallments(bill, JAN_2026)).toEqual([
      { index: 0, dueDay: 1, amount: 75 },
      { index: 1, dueDay: 1, amount: 75 },
      { index: 2, dueDay: 1, amount: 75 },
      { index: 3, dueDay: 5, amount: 75 },
    ]);
  });
});
