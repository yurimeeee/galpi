import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  monospacedDigit,
  padding,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ReadingWidgetProps } from '../lib/widget-snapshot';

/**
 * Home-screen widget: today's reading minutes against the daily goal, the
 * current streak, and (medium size) the book being read with its latest 갈피.
 *
 * The 'widget' function is stringified at build time and evaluated inside the
 * widget extension, where @expo/ui's components and modifiers are globals —
 * so it must not reference anything defined outside its own body. Colors
 * mirror LIGHT_COLORS/DARK_COLORS in lib/theme.ts.
 */
function ReadingWidgetLayout(props: ReadingWidgetProps, env: WidgetEnvironment) {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#ECECEE' : '#202020';
  const muted = dark ? '#9A9AA2' : '#6B6B72';
  const card = dark ? '#232326' : '#FFFFFF';
  const accent = dark ? '#EFF092' : '#202020';

  if (!props.signedIn) {
    return (
      <VStack
        alignment="leading"
        spacing={6}
        modifiers={[containerBackground(card, 'widget'), widgetURL('galpi:///login'), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}
      >
        <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(ink)]}>갈피</Text>
        <Spacer />
        <Text modifiers={[font({ size: 13 }), foregroundStyle(muted)]}>로그인하면 오늘의 독서 기록이 보여요</Text>
      </VStack>
    );
  }

  const goal = props.goalMinutes > 0 ? props.goalMinutes : 0;
  const ratio = goal > 0 ? Math.min(1, props.todayMinutes / goal) : 0;
  const streakLabel = props.streak > 0 ? `${props.streak}일 연속 독서` : '오늘 첫 기록을 남겨보세요';

  const today = (
    <VStack alignment="leading" spacing={4} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
      <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(muted)]}>오늘 독서</Text>
      <HStack alignment="firstTextBaseline" spacing={2}>
        <Text modifiers={[font({ size: 34, weight: 'black' }), monospacedDigit(), foregroundStyle(ink)]}>
          {String(props.todayMinutes)}
        </Text>
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(muted)]}>
          {goal > 0 ? `/${goal}분` : '분'}
        </Text>
      </HStack>
      {goal > 0 ? <ProgressView value={ratio} modifiers={[tint(accent)]} /> : null}
      <Spacer />
      <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(ink), lineLimit(1)]}>{streakLabel}</Text>
    </VStack>
  );

  if (env.widgetFamily !== 'systemMedium' || !props.bookTitle) {
    return (
      <VStack modifiers={[containerBackground(card, 'widget'), widgetURL('galpi:///library')]}>{today}</VStack>
    );
  }

  return (
    <HStack alignment="top" spacing={16} modifiers={[containerBackground(card, 'widget'), widgetURL('galpi:///library')]}>
      {today}
      <VStack alignment="leading" spacing={4} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' })]}>
        <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(muted)]}>
          {props.bookProgress !== null ? `읽는 중 · ${props.bookProgress}%` : '읽는 중'}
        </Text>
        <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(ink), lineLimit(2)]}>{props.bookTitle}</Text>
        {props.quote ? (
          <Text modifiers={[font({ size: 12 }), foregroundStyle(muted), lineLimit(3), padding({ top: 2 })]}>
            {`“${props.quote}”`}
          </Text>
        ) : null}
      </VStack>
    </HStack>
  );
}

export const ReadingWidget = createWidget<ReadingWidgetProps>('ReadingWidget', ReadingWidgetLayout);
