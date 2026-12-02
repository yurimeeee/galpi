import type { Book } from './data/books';
import type { Sentence } from './data/sentences';
import { parseDotDate } from './date-utils';
import { activeReadingDays, computeStreaks, todayReadingMinutes } from './reading-goals';

/** What the home-screen widget renders. Plain JSON — it crosses into the widget extension. */
export type ReadingWidgetProps = {
  signedIn: boolean;
  todayMinutes: number;
  goalMinutes: number;
  streak: number;
  bookTitle: string | null;
  /** 0–100, or null when the book's total page count is unknown. */
  bookProgress: number | null;
  quote: string | null;
};

export type WidgetTimelineInput = {
  signedIn: boolean;
  books: Book[];
  sentences: Sentence[];
  readingLog: Record<string, number>;
  goalMinutes: number;
};

export const SIGNED_OUT_WIDGET: ReadingWidgetProps = {
  signedIn: false,
  todayMinutes: 0,
  goalMinutes: 0,
  streak: 0,
  bookTitle: null,
  bookProgress: null,
  quote: null,
};

function latestFirst(a: Sentence, b: Sentence): number {
  return (parseDotDate(b.date)?.getTime() ?? 0) - (parseDotDate(a.date)?.getTime() ?? 0);
}

function nextMidnight(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

/**
 * Two timeline entries: what the widget shows now, and what it should flip to
 * at midnight without the app running — today's minutes reset, and a streak
 * that wasn't extended today breaks. Mirrors computeStreaks, which counts back
 * from yesterday when today has no activity yet.
 */
export function buildWidgetTimeline(
  input: WidgetTimelineInput,
  now: Date = new Date(),
): { date: Date; props: ReadingWidgetProps }[] {
  if (!input.signedIn) return [{ date: now, props: SIGNED_OUT_WIDGET }];

  const { books, sentences, readingLog, goalMinutes } = input;
  const days = activeReadingDays(sentences, readingLog);
  const streak = computeStreaks(days).current;
  const todayMinutes = todayReadingMinutes(readingLog);
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const readToday = days.has(todayKey);

  const book = books.find((b) => b.status === 'reading') ?? null;
  const fromBook = book ? sentences.filter((s) => s.bookId === book.id) : [];
  const quote = [...(fromBook.length ? fromBook : sentences)].sort(latestFirst)[0]?.quote ?? null;

  const current: ReadingWidgetProps = {
    signedIn: true,
    todayMinutes,
    goalMinutes,
    streak,
    bookTitle: book?.title ?? null,
    bookProgress: book?.totalPages ? book.progress : null,
    quote,
  };
  const afterMidnight: ReadingWidgetProps = { ...current, todayMinutes: 0, streak: readToday ? streak : 0 };

  return [
    { date: now, props: current },
    { date: nextMidnight(now), props: afterMidnight },
  ];
}
