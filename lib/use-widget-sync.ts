/**
 * No-op outside iOS — the home-screen widget is iOS-only (expo-widgets'
 * Android support is still opt-in). See lib/use-widget-sync.ios.ts.
 */
export function useWidgetSync(_authResolved: boolean): void {}
