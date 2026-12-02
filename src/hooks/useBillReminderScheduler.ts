import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { Bill } from '../types';
import { useReminders } from '../contexts/ReminderContext';
import { cancelAllBillReminders, scheduleBillReminders } from '../notifications/billReminders';

/**
 * Keeps scheduled "bill due today" local notifications in sync with the
 * current bill list and reminder settings. Mount this once near the app
 * root - it cancels and recreates every bill reminder whenever `bills` or
 * the reminder settings change, so it shouldn't be mounted more than once.
 *
 * Also reschedules whenever the app returns to the foreground. Without
 * that, reminders only cover the next few months from the last time the
 * app happened to be open, so a user who doesn't open it for a while would
 * silently stop getting them.
 */
export const useBillReminderScheduler = (bills: Bill[], billsLoading: boolean): void => {
  const { remindersEnabled, reminderHour, isLoading: settingsLoading } = useReminders();
  const isReady = !billsLoading && !settingsLoading;

  // Keep the latest values in refs so the AppState listener doesn't need
  // to be re-subscribed every time bills or settings change.
  const latest = useRef({ bills, remindersEnabled, reminderHour, isReady });
  latest.current = { bills, remindersEnabled, reminderHour, isReady };

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!remindersEnabled) {
      cancelAllBillReminders().catch(error =>
        console.warn('Failed to cancel bill reminders', error),
      );
      return;
    }
    scheduleBillReminders(bills, reminderHour).catch(error =>
      console.warn('Failed to schedule bill reminders', error),
    );
  }, [bills, isReady, remindersEnabled, reminderHour]);

  useEffect(() => {
    const handleAppStateChange = (status: AppStateStatus) => {
      const current = latest.current;
      if (status !== 'active' || !current.isReady || !current.remindersEnabled) {
        return;
      }
      scheduleBillReminders(current.bills, current.reminderHour).catch(error =>
        console.warn('Failed to reschedule bill reminders', error),
      );
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, []);
};
