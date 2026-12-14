/*
 * settings.js
 * Things you might want to change, in one place. Loaded before the rest of the app.
 */
'use strict';

// Regular-day bell schedules (period start times) from each school's Bell Schedule page on mcs4kids.com
const BELLS = {
  hs: {
    0: '07:26',
    1: '08:30',
    2: '09:34',
    3: '10:38',
    4: '11:42',
    5: '12:46',
    L: '12:46',
    6: '13:27',
    7: '14:31',
    8: '15:35',
  }, // Davis, Modesto High
  johansen: {
    0: '07:32',
    1: '08:30',
    2: '09:26',
    3: '10:22',
    4: '11:18',
    5: '12:14',
    L: '12:14',
    6: '13:43',
    7: '14:39',
    8: '15:35',
  }, // Hammer Time 12:55
  jh: { 0: '08:06', 1: '09:00', 2: '09:58', 3: '10:52', 4: '11:46', L: '11:46', 5: '12:25', 6: '13:19', 7: '14:13' }, // Mark Twain, Roosevelt
};

// the reasons in the red "Didn't come in" menu: key (saved with the pull-out) -> what people see
const WHY = { '': "Didn't come in", sport: 'Sport', absent: 'Absent', sick: 'Sick', test: 'Test' };

// grade check-ins for everyone. Each round is one day ('2027-01-08') or first day to last day
// ('2027-01-07 to 2027-01-08'); they're due on the last day.
// After the last round in `dates`, they keep going every `every` days (28 = every 4 weeks), the same
// days of the week. Closed weeks are skipped. If the boss moves one, add it to `dates`; rounds
// keep going from the last one listed. Change it here, then ./stamp.sh and publish.
const GRADE_CHECKINS = {
  dates: ['2026-12-03 to 2026-12-04', '2027-01-14 to 2027-01-15'],
  every: 28,
};
