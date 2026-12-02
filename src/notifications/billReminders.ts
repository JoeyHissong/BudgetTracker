import notifee, {
  AndroidImportance,
  AndroidNotificationSetting,
  AuthorizationStatus,
  TimestampTrigger,
  TriggerType,
} from '@notifee/react-native';
import { Bill } from '../types';
import { addMonths } from '../utils/date';
import { getBillInstallments } from '../utils/installments';

const CHANNEL_ID = 'bill-due-reminders';
const NOTIFICATION_ID_PREFIX = 'bill-due-';
/** How many upcoming months of due dates to keep scheduled at once. */
const MONTHS_AHEAD = 3;
/**
 * iOS only keeps the soonest 64 scheduled local notifications per app and
 * silently drops the rest. Stay a little under that so other notifications
 * the app may add later aren't immediately discarded.
 */
const MAX_SCHEDULED_REMINDERS = 60;

const notificationIdForBillInstallment = (
  billId: string,
  monthDate: Date,
  installmentIndex: number,
): string =>
  `${NOTIFICATION_ID_PREFIX}${billId}-${monthDate.getFullYear()}-${monthDate.getMonth()}-${installmentIndex}`;

const ensureAndroidChannel = async (): Promise<void> => {
  await notifee.createChannel({
    id: CHANNEL_ID,
    name: 'Bill due reminders',
    importance: AndroidImportance.HIGH,
  });
};

/**
 * Requests permission to display notifications (the Android 13+ runtime
 * prompt, or the iOS authorization dialog). Android versions before 13 grant
 * this automatically.
 */
export const requestNotificationPermission = async (): Promise<boolean> => {
  const settings = await notifee.requestPermission();
  return settings.authorizationStatus >= AuthorizationStatus.AUTHORIZED;
};

/**
 * On Android 12+, scheduling a notification for a precise future time
 * requires the user to grant the "Alarms & reminders" special permission
 * from system settings - it can't be requested via a normal runtime dialog.
 * Returns false (and leaves it to the caller to decide whether to send the
 * user to settings) if that permission isn't currently granted. Always
 * true on iOS and older Android versions, where it doesn't apply.
 */
export const canScheduleExactReminders = async (): Promise<boolean> => {
  const settings = await notifee.getNotificationSettings();
  return settings.android?.alarm !== AndroidNotificationSetting.DISABLED;
};

/** Opens the system settings screen where the user can grant the "Alarms & reminders" permission. */
export const openExactAlarmSettings = (): Promise<void> =>
  notifee.openAlarmPermissionSettings();

/**
 * Immediately displays a sample "bill due today" notification, so the user
 * can see what the real reminders will look like without waiting for an
 * actual due date.
 */
export const sendTestReminder = async (): Promise<void> => {
  await ensureAndroidChannel();
  await notifee.displayNotification({
    title: 'Bill due today',
    body: 'This is a test - your real reminders will look just like this.',
    android: {
      channelId: CHANNEL_ID,
      pressAction: { id: 'default' },
    },
  });
};

/** Cancels every previously scheduled "bill due today" reminder. */
export const cancelAllBillReminders = async (): Promise<void> => {
  const ids = await notifee.getTriggerNotificationIds();
  const billReminderIds = ids.filter(id => id.startsWith(NOTIFICATION_ID_PREFIX));
  if (billReminderIds.length > 0) {
    await notifee.cancelTriggerNotifications(billReminderIds);
  }
};

interface PlannedReminder {
  billId: string;
  billName: string;
  monthDate: Date;
  installmentIndex: number;
  installmentCount: number;
  dueDay: number;
  fireDate: Date;
  /**
   * When several installments of one bill clamp onto the same day, this is
   * how many were merged into this single reminder (0 when unmerged).
   */
  mergedInstallmentCount: number;
}

/**
 * Builds the list of reminders to schedule: one per bill per installment,
 * for the next few months, skipping dates already in the past. Installments
 * that clamp onto the same day (e.g. a weekly bill due the 5th, where the
 * first three all land on the 1st) are merged into a single reminder so the
 * user isn't pinged several times in one morning.
 *
 * Sorted soonest-first and capped at {@link MAX_SCHEDULED_REMINDERS}, since
 * iOS only retains the nearest 64 scheduled local notifications.
 */
const buildReminderPlan = (bills: Bill[], hour: number, now: Date): PlannedReminder[] => {
  const remindersByDay = new Map<string, PlannedReminder[]>();

  for (let offset = 0; offset < MONTHS_AHEAD; offset++) {
    const monthDate = addMonths(now, offset);
    for (const bill of bills) {
      const installments = getBillInstallments(bill, monthDate);
      for (const installment of installments) {
        const fireDate = new Date(
          monthDate.getFullYear(),
          monthDate.getMonth(),
          installment.dueDay,
          hour,
          0,
          0,
          0,
        );
        if (fireDate.getTime() <= now.getTime()) {
          continue;
        }

        const key = `${bill.id}-${fireDate.getFullYear()}-${fireDate.getMonth()}-${fireDate.getDate()}`;
        const existing = remindersByDay.get(key) ?? [];
        existing.push({
          billId: bill.id,
          billName: bill.name,
          monthDate,
          installmentIndex: installment.index,
          installmentCount: installments.length,
          dueDay: installment.dueDay,
          fireDate,
          mergedInstallmentCount: 0,
        });
        remindersByDay.set(key, existing);
      }
    }
  }

  return [...remindersByDay.values()]
    .map(group => {
      // Keep the first installment's identity so notification IDs stay
      // stable across reschedules; the body mentions the merged count.
      const [first] = group;
      return {
        ...first,
        mergedInstallmentCount: group.length > 1 ? group.length : 0,
      };
    })
    .sort((a, b) => a.fireDate.getTime() - b.fireDate.getTime())
    .slice(0, MAX_SCHEDULED_REMINDERS);
};

/**
 * (Re)schedules a "bill due today" local notification for every bill, for
 * each of the next few months, at the given hour (local time, on the
 * hour). Any previously scheduled bill reminders are cancelled first, so
 * this is safe to call again whenever the bill list or reminder time
 * changes.
 */
export const scheduleBillReminders = async (
  bills: Bill[],
  hour: number,
  now: Date = new Date(),
): Promise<void> => {
  await cancelAllBillReminders();
  if (bills.length === 0) {
    return;
  }

  await ensureAndroidChannel();

  const plan = buildReminderPlan(bills, hour, now);
  for (const reminder of plan) {
    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: reminder.fireDate.getTime(),
    };

    let body: string;
    if (reminder.mergedInstallmentCount > 1) {
      // Multiple installments of this bill land on the same day this month.
      body = `${reminder.billName} has ${reminder.mergedInstallmentCount} payments due today.`;
    } else if (reminder.installmentCount > 1) {
      body = `${reminder.billName} payment ${reminder.installmentIndex + 1} of ${reminder.installmentCount} is due today.`;
    } else {
      body = `${reminder.billName} is due today.`;
    }

    try {
      await notifee.createTriggerNotification(
        {
          id: notificationIdForBillInstallment(
            reminder.billId,
            reminder.monthDate,
            reminder.installmentIndex,
          ),
          title: 'Bill due today',
          body,
          android: {
            channelId: CHANNEL_ID,
            pressAction: { id: 'default' },
          },
        },
        trigger,
      );
    } catch (error) {
      // Don't let one failed trigger (e.g. missing exact-alarm permission
      // on Android 12+) stop the rest from being scheduled.
      console.warn('Failed to schedule a bill due reminder', error);
    }
  }
};
