<script setup lang="ts">
import {
  CLIP_LENGTH_SECONDS,
  PLAYBACK_TEST_SECONDS,
  clipStartTime,
  type PlaybackTestIssue,
  type PlaybackTestResult
} from '#shared/utils/playback'
import { loadYouTubeApi } from '~/utils/youtube'
import type { YouTubePlayer } from '~/types/youtube'

const {
  id,
  test = false,
  autoTest = false
} = defineProps<{ id: string | number, test?: boolean, autoTest?: boolean }>()
const emit = defineEmits<{
  tested: [
    id: string | number,
    result: PlaybackTestResult,
    issue?: PlaybackTestIssue
  ]
}>()

const { t } = useI18n()
const {
  data: clip,
  status,
  error,
  refresh
} = useFetch(`/api/cards/${id}`, {
  server: false,
  timeout: 35000,
  retry: 0,
  query: { mode: 'playback' }
})
const audio = ref<HTMLAudioElement>()
const youtubeHost = ref<HTMLDivElement>()
const playing = ref(false)
const playbackError = ref(false)
const youtubeReady = ref(false)
const testResult = ref<PlaybackTestResult>()
const errorCode = ref<number>()
const testIssue = ref<PlaybackTestIssue>()
const displayedSeconds = ref(0)
const clipEnded = ref(false)
const waitingForPlayback = ref(false)
let playbackStart = 0
let youtubePositionChecked = false
let testedSeconds = 0
let playbackTimer: ReturnType<typeof setTimeout> | undefined
let trackTimer: ReturnType<typeof setTimeout> | undefined
let automaticFinished = false

function finishTest(result: PlaybackTestResult, issue?: PlaybackTestIssue) {
  if (disposed || automaticFinished) return
  clearTimeout(playbackTimer)
  playbackTimer = undefined
  clearTimeout(trackTimer)
  testResult.value = result
  testIssue.value = issue
  automaticFinished = autoTest
  if (autoTest || result !== 'unconfirmed') emit('tested', id, result, issue)
}

function waitForPlaybackClick() {
  clearTimeout(playbackTimer)
  playbackTimer = undefined
  clearTimeout(trackTimer)
  waitingForPlayback.value = true
}

function handlePlayRejection(error: unknown) {
  if (disposed || automaticFinished) return
  if (
    (!test || autoTest)
    && (error as { name?: string })?.name === 'NotAllowedError'
  ) {
    waitForPlaybackClick()
  } else {
    handleAudioError()
  }
}

function startTestAttempt() {
  if (!test || testResult.value === 'played') return
  clearTimeout(playbackTimer)
  waitingForPlayback.value = false
  testResult.value = undefined
  testedSeconds = 0
  displayedSeconds.value = 0
  playbackTimer = setTimeout(() => finishTest('unconfirmed', 'timeout'), 20000)
}

let player: YouTubePlayer | undefined
let disposed = false

onMounted(() => {
  if (autoTest)
    trackTimer = setTimeout(() => finishTest('unconfirmed', 'timeout'), 50000)
})

watch(
  [clip, youtubeHost],
  async ([track, host], _, onCleanup) => {
    if (track?.source !== 'youtube' || !host) return

    let active = true
    let observer: IntersectionObserver | undefined
    let visible = false
    let started = false

    function startVisiblePlayback() {
      if (
        !active
        || automaticFinished
        || started
        || !visible
        || document.hidden
        || !player
      )
        return
      started = true
      observer?.disconnect()
      player.unMute()
      startTestAttempt()
      player.playVideo()
    }
    const readyTimeout = test
      ? setTimeout(() => {
          playbackError.value = true
          finishTest('unconfirmed')
        }, 12000)
      : undefined
    onCleanup(() => {
      active = false
      observer?.disconnect()
      document.removeEventListener('visibilitychange', startVisiblePlayback)
      clearTimeout(readyTimeout)
      player?.destroy()
      player = undefined
      youtubeReady.value = false
    })

    try {
      const api = await loadYouTubeApi()
      if (!active || disposed) return
      playbackStart = clipStartTime(track.startTime)
      youtubePositionChecked = false
      const mount = document.createElement('div')
      host.append(mount)
      player = new api.Player(mount, {
        videoId: track.youtubeId,
        width: '100%',
        height: '100%',
        playerVars: {
          start: Math.floor(playbackStart),
          autoplay: 0,
          playsinline: 1,
          origin: window.location.origin
        },
        events: {
          onReady: () => {
            if (!active) return
            clearTimeout(readyTimeout)
            youtubeReady.value = true
            if (test && !autoTest) return
            observer = new IntersectionObserver(
              ([entry]) => {
                visible = !!entry && entry.intersectionRatio > 0.5
                startVisiblePlayback()
              },
              { threshold: 0.51 }
            )
            observer.observe(host)
            document.addEventListener('visibilitychange', startVisiblePlayback)
          },
          onAutoplayBlocked: () => {
            if (!active || !autoTest) return
            waitForPlaybackClick()
          },
          onStateChange: ({ data, target }) => {
            if (!active) return
            playing.value = data === api.PlayerState.PLAYING
            if (playing.value) {
              if (!test && clipEnded.value) {
                clipEnded.value = false
                target.seekTo(playbackStart, true)
              }
              waitingForPlayback.value = false
            }
            if (data === api.PlayerState.ENDED) clipEnded.value = true
          },
          onError: ({ data }) => {
            if (!active) return
            waitingForPlayback.value = false
            playing.value = false
            errorCode.value = data
            playbackError.value = true
            if (test)
              finishTest(
                [100, 101, 150].includes(data) ? 'unavailable' : 'unconfirmed',
                data
              )
          }
        }
      })
    } catch {
      if (active && !disposed) {
        playbackError.value = true
        if (test) finishTest('unconfirmed')
      }
    }
  },
  { flush: 'post' }
)

onBeforeUnmount(() => {
  disposed = true
  clearStartCountdown()
  clearTimeout(playbackTimer)
  clearTimeout(trackTimer)
  audio.value?.pause()
})

function prepareAudio() {
  if (!audio.value || clip.value?.source !== 'audio') return
  playbackStart = clipStartTime(clip.value.startTime, audio.value.duration)
  audio.value.currentTime = playbackStart
  if (autoTest) {
    startTestAttempt()
    void audio.value.play().catch(handlePlayRejection)
  }
}

function alignYouTubeStart() {
  if (!player || youtubePositionChecked) return
  const duration = player.getDuration()
  if (!(duration > 0)) return

  youtubePositionChecked = true
  const start = clipStartTime(clip.value?.startTime ?? 0, duration)
  if (start !== playbackStart || player.getCurrentTime() < start - 1) {
    playbackStart = start
    player.seekTo(start, true)
  }
}

function pauseMedia() {
  player?.pauseVideo()
  audio.value?.pause()
}

watch(playing, (isPlaying, _, onCleanup) => {
  if (!isPlaying || (test && testResult.value === 'played')) return

  alignYouTubeStart()

  if (test && !playbackTimer) startTestAttempt()
  const currentTime = () =>
    player?.getCurrentTime() ?? audio.value?.currentTime ?? 0
  let previous = currentTime()
  let previousTick = performance.now()
  const interval = setInterval(() => {
    const current = currentTime()
    const delta = current - previous
    previous = current
    const now = performance.now()
    const wallSeconds = (now - previousTick) / 1000
    previousTick = now

    if (test) {
      if (
        !document.hidden
        && delta > 0
        && delta < 1
        && current >= playbackStart
      ) {
        testedSeconds += Math.min(delta, wallSeconds)
        displayedSeconds.value = Math.min(
          PLAYBACK_TEST_SECONDS,
          Math.floor(testedSeconds)
        )
      }
      if (testedSeconds < PLAYBACK_TEST_SECONDS) return
      clearInterval(interval)
      finishTest('played')
    } else {
      if (current < playbackStart + CLIP_LENGTH_SECONDS) return
      clearInterval(interval)
      clipEnded.value = true
    }

    pauseMedia()
    playing.value = false
  }, 200)
  onCleanup(() => clearInterval(interval))
})

watch(error, (failure) => {
  if (!test || !failure) return
  const reason = (failure.data as { statusMessage?: string } | undefined)
    ?.statusMessage
  finishTest(
    'unconfirmed',
    reason === 'PLAYBACK_UNAVAILABLE' ? 'noSource' : 'sourceError'
  )
})

function handleAudioError() {
  playing.value = false
  playbackError.value = true
  if (test) finishTest('unconfirmed')
}

function togglePlayback() {
  if (!playing.value) {
    startTestAttempt()
    if (clipEnded.value) {
      player?.seekTo(playbackStart, true)
      if (audio.value) audio.value.currentTime = playbackStart
      clipEnded.value = false
    }
  }
  if (clip.value?.source === 'youtube') {
    if (playing.value) player?.pauseVideo()
    else {
      player?.unMute()
      player?.playVideo()
    }
    return
  }

  if (!audio.value) return
  if (playing.value) audio.value.pause()
  else {
    void audio.value.play().catch(handlePlayRejection)
  }
}

const startCountdown = ref(0)
let startCountdownTimer: ReturnType<typeof setInterval> | undefined

function clearStartCountdown() {
  clearInterval(startCountdownTimer)
  startCountdown.value = 0
}

function playFromStartScreen() {
  if (playing.value) {
    togglePlayback()
    return
  }
  if (startCountdown.value || !clip.value) return

  startCountdown.value = 3
  startCountdownTimer = setInterval(() => {
    startCountdown.value -= 1
    if (startCountdown.value > 0) return

    clearStartCountdown()
    if (clip.value?.source === 'youtube') {
      youtubeHost.value?.scrollIntoView({ behavior: 'instant', block: 'center' })
    }
    togglePlayback()
  }, 1000)
}

async function retry() {
  clearStartCountdown()
  waitingForPlayback.value = false
  clearTimeout(playbackTimer)
  playbackTimer = undefined
  clipEnded.value = false
  playbackError.value = false
  testResult.value = undefined
  errorCode.value = undefined
  playing.value = false
  clip.value = undefined
  await nextTick()
  await refresh()
}
</script>

<template>
  <section
    v-if="!test && !error && !playbackError"
    class="grid min-h-dvh place-items-center px-6"
  >
    <p
      v-if="startCountdown"
      role="status"
      class="text-8xl font-black tabular-nums"
      :aria-label="t('sets.countdownSeconds', { count: startCountdown })"
    >
      {{ startCountdown }}
    </p>
    <UButton
      v-else
      size="xl"
      class="min-h-16 rounded-full px-10 text-xl font-bold"
      :icon="playing ? 'i-lucide-pause' : 'i-lucide-play'"
      :label="t(playing ? 'sets.pause' : 'sets.play')"
      :loading="status === 'idle' || status === 'pending'"
      :disabled="!clip || (clip.source === 'youtube' && !youtubeReady)"
      @click="playFromStartScreen"
    />
  </section>
  <div :class="!test && 'mx-auto w-full max-w-2xl px-4 text-center'">
    <UAlert
      v-if="error || playbackError"
      color="error"
      :title="
        t(error?.statusCode === 404 ? 'sets.cardMissing' : 'sets.playError')
      "
    />
    <UButton
      v-if="!autoTest && (error || playbackError) && error?.statusCode !== 404"
      class="mt-4"
      :label="t('sets.retry')"
      @click="retry"
    />
    <p
      v-else-if="status === 'idle' || status === 'pending'"
      role="status"
      class="text-muted"
    >
      {{ t("sets.loading") }}
    </p>

    <UAlert
      v-if="testResult"
      class="my-3"
      :color="
        testResult === 'played'
          ? 'success'
          : testResult === 'unavailable'
            ? 'error'
            : 'warning'
      "
      :title="t(`sets.playbackTestResult.${testResult}`)"
      :description="
        typeof testIssue === 'string'
          ? t(`sets.playbackIssue.${testIssue}`)
          : errorCode
            ? t('sets.playbackErrorCode', { code: errorCode })
            : undefined
      "
    />

    <p
      v-if="test && playing && !testResult"
      role="status"
      class="my-2 text-sm text-muted"
    >
      {{
        t("sets.playbackSampleProgress", {
          seconds: displayedSeconds,
          total: PLAYBACK_TEST_SECONDS
        })
      }}
    </p>

    <audio
      v-if="clip?.source === 'audio' && !playbackError"
      ref="audio"
      :src="clip.audioUrl"
      preload="auto"
      @loadedmetadata="prepareAudio"
      @playing="
        playing = true;
        waitingForPlayback = false;
      "
      @pause="playing = false"
      @ended="
        playing = false;
        clipEnded = true;
      "
      @error="handleAudioError"
    />
    <UButton
      v-if="
        (!autoTest || waitingForPlayback)
          && clip
          && !playbackError
          && !error
          && test
      "
      class="mt-2"
      size="xl"
      :icon="playing ? 'i-lucide-pause' : 'i-lucide-play'"
      :label="t(playing ? 'sets.pause' : 'sets.play')"
      :disabled="clip.source === 'youtube' && !youtubeReady"
      @click="togglePlayback"
    />
    <p
      v-if="!test && clip?.source === 'youtube' && youtubeReady && !playing && !playbackError"
      class="mt-3 text-sm text-muted"
    >
      {{ t("sets.cardYouTubeNeedsTap") }}
    </p>
    <div
      v-if="clip?.source === 'youtube' && !playbackError"
      ref="youtubeHost"
      class="my-4 aspect-video min-h-[200px] bg-black"
    />

    <UAlert
      v-if="waitingForPlayback"
      color="warning"
      :description="
        t(
          test ? 'sets.playbackNeedsClick' : 'sets.cardPlaybackNeedsClick'
        )
      "
    />
  </div>
</template>
