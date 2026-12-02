import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { ReadingWidget } from '../widgets/reading-widget';
import { useAppStore } from './store';
import { buildWidgetTimeline } from './widget-snapshot';

/**
 * Keeps the home-screen widget's timeline in step with the store: on every
 * change to the inputs it renders, and again whenever the app returns to the
 * foreground (so a day rollover while backgrounded gets picked up). The
 * timeline itself carries a midnight entry, so the widget resets today's
 * minutes even if the app never opens. Mount once at the app root.
 */
export function useWidgetSync(authResolved: boolean): void {
  const uid = useAppStore((s) => s.user?.uid);
  const books = useAppStore((s) => s.books);
  const sentences = useAppStore((s) => s.sentences);
  const readingLog = useAppStore((s) => s.readingLog);
  const goalMinutes = useAppStore((s) => s.readingGoals.dailyMinutes);
  const loaded = useAppStore((s) => s.booksLoaded && s.sentencesLoaded && s.readingGoalsLoaded);
  const [foregroundTick, setForegroundTick] = useState(0);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setForegroundTick((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // Wait until auth is known, and for a signed-in user until their data has
    // arrived, so the widget never flashes an empty "0분" state.
    if (!authResolved || (uid && !loaded)) return;
    const timeline = buildWidgetTimeline({ signedIn: !!uid, books, sentences, readingLog, goalMinutes });
    try {
      ReadingWidget.updateTimeline(timeline);
    } catch (err) {
      console.warn('[widget] timeline update failed', err);
    }
  }, [authResolved, uid, loaded, books, sentences, readingLog, goalMinutes, foregroundTick]);
}
