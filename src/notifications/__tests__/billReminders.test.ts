import notifee from '@notifee/react-native';
import { Bill } from '../../types';
import { scheduleBillReminders } from '../billReminders';

const mockNotifee = notifee as unknown as {
  createTriggerNotification: jest.Mock;
  cancelTriggerNotifications: jest.Mock;
  getTriggerNotificationIds: jest.Mock;
};

const makeBill = (id: string, overrides: Partial<Bill> = {}): Bill => ({
  id,
  name: `Bill ${id}`,
  amount: 100,
  category: 'Subscriptions',
  dueDay: 20,
  note: '',
  ...overrides,
});

// 6 AM on Dec 1, 2026, so every December due date is still upcoming
// (reminders fire at 9 AM).
const NOW = new Date(2026, 11, 1, 6, 0, 0);

describe('scheduleBillReminders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNotifee.getTriggerNotificationIds.mockResolvedValue([]);
    mockNotifee.createTriggerNotification.mockResolvedValue('id');
  });

  it('schedules one reminder per bill for non-split bills', async () => {
    await scheduleBillReminders([makeBill('a'), makeBill('b')], 9, NOW);
    expect(mockNotifee.createTriggerNotification).toHaveBeenCalledTimes(6);
  });

  it('spreads reminders for early-month due dates instead of merging them on the 1st', async () => {
    const bill = makeBill('a', { dueDay: 5, splitFrequency: 'weekly' });
    await scheduleBillReminders([bill], 9, NOW);

    const decemberCalls = mockNotifee.createTriggerNotification.mock.calls.filter(
      ([notification]) => notification.id.includes('-2026-11-'),
    );
    const dueDates = decemberCalls
      .map(([, trigger]) => new Date(trigger.timestamp).getDate())
      .sort((a, b) => a - b);
    expect(dueDates).toEqual([5, 12, 19, 26]);
  });

  it('caps the number of scheduled reminders at the platform limit', async () => {
    // Each weekly bill produces 4 reminders per month, so 20 bills would
    // ask for 240 over three months. iOS only keeps the soonest 64, so the
    // plan must be capped.
    const bills = Array.from({ length: 20 }, (_, i) =>
      makeBill(`bill-${i}`, { dueDay: 5, splitFrequency: 'weekly' }),
    );
    await scheduleBillReminders(bills, 9, NOW);
    expect(mockNotifee.createTriggerNotification.mock.calls.length).toBeLessThanOrEqual(60);
  });

  it('schedules soonest reminders first', async () => {
    const bills = [
      makeBill('early', { dueDay: 2 }),
      makeBill('late', { dueDay: 25 }),
    ];
    await scheduleBillReminders(bills, 9, NOW);

    const timestamps = mockNotifee.createTriggerNotification.mock.calls.map(
      ([, trigger]) => trigger.timestamp,
    );
    expect(timestamps).toEqual([...timestamps].sort((a, b) => a - b));
  });

  it('skips reminders whose due date has already passed', async () => {
    const bill = makeBill('a', { dueDay: 1 });
    await scheduleBillReminders([bill], 9, new Date(2026, 11, 1, 12, 0, 0));
    // December's due date (the 1st at 9 AM) already passed relative to
    // noon on Dec 1, so only Jan and Feb should be scheduled.
    expect(mockNotifee.createTriggerNotification).toHaveBeenCalledTimes(2);
  });
});