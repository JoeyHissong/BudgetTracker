import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BillInstallmentWithStatus, BillWithStatus } from '../hooks/useBills';
import { getCategoryInfo } from '../constants/categories';
import { useCurrency } from '../contexts/CurrencyContext';
import { formatDueDate, isPastDue } from '../utils/date';
import {
  compareSplitPayoff,
  estimateBillPayoff,
  formatMonthsRemaining,
  formatMonthsSaved,
} from '../utils/loan';
import { ThemeColors } from '../constants/theme';
import { useTheme } from '../contexts/ThemeContext';

interface Props {
  installment: BillInstallmentWithStatus;
  month: Date;
  onTogglePaid: (billId: string, installmentIndex?: number) => void;
  onPress: (bill: BillWithStatus) => void;
}

const BillListItem: React.FC<Props> = ({ installment, month, onTogglePaid, onPress }) => {
  const { formatCurrency } = useCurrency();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { bill, dueDay, amount, isPaid, index, totalInstallments } = installment;
  const isSplit = totalInstallments > 1;
  const categoryInfo = getCategoryInfo(bill.category);
  const overdue = !isPaid && isPastDue(month, dueDay);
  // Only show the loan/interest details once per bill, on its first
  // installment of the month, rather than repeating them on every checkbox.
  const payoff =
    bill.category === 'Loan/Debt' && index === 0 ? estimateBillPayoff(bill) : null;
  const splitComparison =
    bill.category === 'Loan/Debt' && index === 0 && bill.splitFrequency
      ? compareSplitPayoff(bill, bill.splitFrequency)
      : null;

  return (
    <Pressable
      style={styles.row}
      onPress={() => onPress(bill)}
      accessibilityRole="button"
      accessibilityLabel={`${bill.name}${isSplit ? `, payment ${index + 1} of ${totalInstallments}` : ''}, ${formatCurrency(
        amount,
      )}, ${isPaid ? 'paid' : 'unpaid'}`}
    >
      <View style={[styles.iconWrap, { backgroundColor: categoryInfo.color + '22' }]}>
        <Text style={styles.icon}>{categoryInfo.emoji}</Text>
      </View>
      <View style={styles.details}>
        <Text style={styles.name} numberOfLines={1}>
          {bill.name}
        </Text>
        <Text style={[styles.meta, overdue && styles.overdueMeta]}>
          {isSplit ? `Payment ${index + 1}/${totalInstallments} · ` : ''}
          {formatDueDate(month, dueDay)}
          {overdue ? ' · Overdue' : ''}
        </Text>
        {bill.category === 'Loan/Debt' &&
          (bill.remainingBalance !== undefined || bill.interestRate !== undefined) && (
            <Text style={styles.loanMeta} numberOfLines={1}>
              {bill.remainingBalance !== undefined
                ? `${formatCurrency(bill.remainingBalance)} left`
                : ''}
              {bill.remainingBalance !== undefined && bill.interestRate !== undefined
                ? ' · '
                : ''}
              {bill.interestRate !== undefined
                ? `${bill.interestRate}% APR`
                : ''}
              {payoff ? ` · ${formatMonthsRemaining(payoff.monthsRemaining)}` : ''}
            </Text>
          )}
        {splitComparison &&
          (splitComparison.monthsSaved > 0 || splitComparison.interestSaved > 0) && (
            <Text style={styles.loanMeta} numberOfLines={1}>
              {bill.splitFrequency === 'weekly' ? 'Weekly' : 'Biweekly'} plan:{' '}
              {splitComparison.monthsSaved > 0
                ? formatMonthsSaved(splitComparison.monthsSaved)
                : 'same payoff time'}
              {splitComparison.interestSaved > 0
                ? ` · ~${formatCurrency(splitComparison.interestSaved)} saved`
                : ''}
            </Text>
          )}
      </View>
      <Text style={styles.amount}>{formatCurrency(amount)}</Text>
      <Pressable
        onPress={() => onTogglePaid(bill.id, isSplit ? index : undefined)}
        style={[styles.checkbox, isPaid && styles.checkboxChecked]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isPaid }}
        accessibilityLabel={`Mark ${bill.name}${
          isSplit ? ` payment ${index + 1} of ${totalInstallments}` : ''
        } as ${isPaid ? 'unpaid' : 'paid'}`}
        hitSlop={8}
      >
        {isPaid && <Text style={styles.checkmark}>✓</Text>}
      </Pressable>
    </Pressable>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 16,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    iconWrap: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    icon: {
      fontSize: 18,
    },
    details: {
      flex: 1,
    },
    name: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
    },
    meta: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
    },
    overdueMeta: {
      color: colors.danger,
      fontWeight: '600',
    },
    loanMeta: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
    },
    amount: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
      marginRight: 12,
    },
    checkbox: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxChecked: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    checkmark: {
      color: colors.onSuccess,
      fontSize: 15,
      fontWeight: '700',
    },
  });

export default BillListItem;
