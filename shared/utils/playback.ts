export const CLIP_START_SECONDS = 20
export const CLIP_LENGTH_SECONDS = 30
export const PLAYBACK_TEST_SECONDS = 5

export type PlaybackTestResult = 'played' | 'unavailable' | 'unconfirmed'
export type PlaybackTestIssue = number | 'noSource' | 'sourceError' | 'timeout'

export function clipStartTime(configuredTime: number, duration?: number): number {
  return duration && Number.isFinite(duration) && duration > 0 && configuredTime >= duration
    ? 0
    : configuredTime
}
