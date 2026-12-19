import { CLIP_LENGTH_SECONDS, CLIP_START_SECONDS } from '#shared/utils/playback'

const storageKey = 'musicline.playback'
export const maxPlaybackSeconds = 3600

export function readPlaybackSettings() {
  const defaults = { startTime: CLIP_START_SECONDS, clipLength: CLIP_LENGTH_SECONDS }
  if (typeof window === 'undefined') return defaults

  try {
    const { startTime, clipLength } = JSON.parse(window.localStorage.getItem(storageKey) || '{}')
    if (Number.isInteger(startTime) && startTime >= 0 && startTime <= maxPlaybackSeconds
      && Number.isInteger(clipLength) && clipLength >= 1 && clipLength <= maxPlaybackSeconds) {
      return { startTime: Number(startTime), clipLength: Number(clipLength) }
    }
  } catch {
    // Invalid settings or storage blocked by the browser.
  }
  return defaults
}

export function savePlaybackSettings(settings: ReturnType<typeof readPlaybackSettings>) {
  window.localStorage.setItem(storageKey, JSON.stringify(settings))
}
