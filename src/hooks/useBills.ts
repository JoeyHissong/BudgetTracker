import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bill, BillCategory, PaymentRecord, SplitFrequency } from '../types';
import {
  loadBills,
  loadPayments,
  saveBills,
  savePayments,
} from '../storage/billStorage';
import { getMonthKey } from '../utils/date';
import { getBillInstallments } from '../utils/installments';

export interface NewBillInput {
  name: string;
  amount: number;
  category: BillCategory;
  dueDay: number;
  note: string;
  interestRate?: number;
  remainingBalance?: number;
  minimumPayment?: number;
  lender?: string;
  splitFrequency?: SplitFrequency;
}

export interface BillWithStatus extends Bill {
  /** True once every installment due this month (just one, for a non-split bill) is marked paid. */
  isPaid: boolean;
}

/** One occurrence of a bill within a month: the whole bill for a regular bill, or one of its split installments. */
export interface BillInstallmentWithStatus {
  /** Stable key for this occurrence, e.g. for list rendering: `${billId}:${index}`. */
  id: string;
  bill: BillWithStatus;
  index: number;
  /** How many installments this bill has this month (1 for a non-split bill). */
  totalInstallments: number;
  dueDay: number;
  amount: number;
  isPaid: boolean;
}

/** Groups a payment's billId + installmentIndex (undefined for a whole-bill payment) into one lookup key. */
const paidKey = (billId: string, installmentIndex: number | undefined): string =>
  `${billId}:${installmentIndex ?? 'full'}`;

export const useBills = (selectedMonth: Date) => {
  const [bills, setBills] = useState<Bill[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(async () => {
    const [storedBills, storedPayments] = await Promise.all([loadBills(), loadPayments()]);
    setBills(storedBills);
    setPayments(storedPayments);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    Promise.all([loadBills(), loadPayments()]).then(([storedBills, storedPayments]) => {
      if (isMounted) {
        setBills(storedBills);
        setPayments(storedPayments);
        setIsLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const persistBills = useCallback((next: Bill[]) => {
    setBills(next);
    saveBills(next);
  }, []);

  const persistPayments = useCallback((next: PaymentRecord[]) => {
    setPayments(next);
    savePayments(next);
  }, []);

  const addBill = useCallback(
    (input: NewBillInput) => {
      const bill: Bill = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        ...input,
      };
      persistBills([bill, ...bills]);
    },
    [bills, persistBills],
  );

  const updateBill = useCallback(
    (id: string, input: NewBillInput) => {
      persistBills(bills.map(bill => (bill.id === id ? { ...bill, ...input } : bill)));
    },
    [bills, persistBills],
  );

  const deleteBill = useCallback(
    (id: string) => {
      persistBills(bills.filter(bill => bill.id !== id));
      persistPayments(payments.filter(payment => payment.billId !== id));
    },
    [bills, payments, persistBills, persistPayments],
  );

  const monthKey = useMemo(() => getMonthKey(selectedMonth), [selectedMonth]);

  const paidKeysForMonth = useMemo(
    () =>
      new Set(
        payments
          .filter(payment => payment.monthKey === monthKey)
          .map(p => paidKey(p.billId, p.installmentIndex)),
      ),
    [payments, monthKey],
  );

  /**
   * Marks one occurrence of a bill paid/unpaid for the current month. Pass
   * `installmentIndex` for one installment of a split bill; omit it for a
   * regular, non-split bill (matching how non-split payments have always
   * been stored, with no installment index at all).
   */
  const togglePaid = useCallback(
    (billId: string, installmentIndex?: number) => {
      const key = paidKey(billId, installmentIndex);
      const isPaid = paidKeysForMonth.has(key);
      if (isPaid) {
        persistPayments(
          payments.filter(
            payment =>
              !(
                payment.billId === billId &&
                payment.monthKey === monthKey &&
                payment.installmentIndex === installmentIndex
              ),
          ),
        );
      } else {
        persistPayments([...payments, { billId, monthKey, installmentIndex }]);
      }
    },
    [payments, paidKeysForMonth, monthKey, persistPayments],
  );

  const installmentsForMonth: BillInstallmentWithStatus[] = useMemo(() => {
    const items = bills.flatMap(bill => {
      const installments = getBillInstallments(bill, selectedMonth);
      const isBillSplit = !!bill.splitFrequency;
      const billIsPaid = installments.every(installment =>
        paidKeysForMonth.has(
          paidKey(bill.id, isBillSplit ? installment.index : undefined),
        ),
      );
      const billWithStatus: BillWithStatus = { ...bill, isPaid: billIsPaid };

      return installments.map(installment => ({
        id: `${bill.id}:${installment.index}`,
        bill: billWithStatus,
        index: installment.index,
        totalInstallments: installments.length,
        dueDay: installment.dueDay,
        amount: installment.amount,
        isPaid: paidKeysForMonth.has(
          paidKey(bill.id, isBillSplit ? installment.index : undefined),
        ),
      }));
    });
    return items.sort((a, b) => a.dueDay - b.dueDay);
  }, [bills, selectedMonth, paidKeysForMonth]);

  const billsForMonth: BillWithStatus[] = useMemo(() => {
    const seen = new Map<string, BillWithStatus>();
    for (const installment of installmentsForMonth) {
      if (!seen.has(installment.bill.id)) {
        seen.set(installment.bill.id, installment.bill);
      }
    }
    return [...seen.values()].sort((a, b) => a.dueDay - b.dueDay);
  }, [installmentsForMonth]);

  const totalDue = useMemo(
    () => billsForMonth.reduce((sum, bill) => sum + bill.amount, 0),
    [billsForMonth],
  );

  const totalPaid = useMemo(
    () =>
      installmentsForMonth
        .filter(installment => installment.isPaid)
        .reduce((sum, installment) => sum + installment.amount, 0),
    [installmentsForMonth],
  );

  const totalRemaining = totalDue - totalPaid;

  return {
    isLoading,
    billsForMonth,
    installmentsForMonth,
    // Bills recur identically every month (there's no per-month bill
    // history), so last month's total due is the same as this month's.
    // Exposed under its own name so callers computing carry-over are
    // explicit about which month's total they mean.
    totalDue,
    totalDuePreviousMonth: totalDue,
    totalPaid,
    totalRemaining,
    addBill,
    updateBill,
    deleteBill,
    togglePaid,
    /** Re-reads bills and payments from storage, e.g. after a data import. */
    reload,
  };
};
