import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
jest.mock('../data-service', () => ({}));

import { buildWidgetTimeline, SIGNED_OUT_WIDGET } from '../widget-snapshot';
import { book, sentence } from './fixtures';

const NOW = new Date(2026, 11, 2, 21, 30);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('buildWidgetTimeline', () => {
  it('shows a signed-out placeholder only', () => {
    const timeline = buildWidgetTimeline({ signedIn: false, books: [], sentences: [], readingLog: {}, goalMinutes: 30 }, NOW);
    expect(timeline).toEqual([{ date: NOW, props: SIGNED_OUT_WIDGET }]);
  });

  it('uses the first book being read and its latest 갈피', () => {
    const done = book({ status: 'done' });
    const reading = book({ title: '모순', status: 'reading', totalPages: 300, progress: 40 });
    const [now] = buildWidgetTimeline(
      {
        signedIn: true,
        books: [done, reading],
        sentences: [
          sentence('2026.12.01', { bookId: reading.id, quote: '어제 문장' }),
          sentence('2026.11.20', { bookId: reading.id, quote: '예전 문장' }),
          sentence('2026.12.02', { bookId: done.id, quote: '다른 책' }),
        ],
        readingLog: { '2026.12.02': 12 },
        goalMinutes: 30,
      },
      NOW,
    );
    expect(now.props).toMatchObject({ todayMinutes: 12, goalMinutes: 30, bookTitle: '모순', bookProgress: 40, quote: '어제 문장' });
  });

  it('hides progress when total pages are unknown', () => {
    const reading = book({ status: 'reading', progress: 0 });
    const [now] = buildWidgetTimeline({ signedIn: true, books: [reading], sentences: [], readingLog: {}, goalMinutes: 30 }, NOW);
    expect(now.props.bookProgress).toBeNull();
    expect(now.props.quote).toBeNull();
  });

  it('keeps the streak at midnight when today counted, and breaks it otherwise', () => {
    const base = { signedIn: true, books: [], goalMinutes: 30 };
    const readToday = buildWidgetTimeline(
      { ...base, sentences: [sentence('2026.12.01')], readingLog: { '2026.12.02': 5 } },
      NOW,
    );
    expect(readToday[0].props.streak).toBe(2);
    expect(readToday[1]).toEqual({ date: new Date(2026, 11, 3), props: { ...readToday[0].props, todayMinutes: 0, streak: 2 } });

    const notYet = buildWidgetTimeline({ ...base, sentences: [sentence('2026.12.01')], readingLog: {} }, NOW);
    expect(notYet[0].props.streak).toBe(1);
    expect(notYet[1].props.streak).toBe(0);
  });
});
