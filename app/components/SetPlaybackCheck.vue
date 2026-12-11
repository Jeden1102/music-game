<script setup lang="ts">
import type { PlaybackTestIssue, PlaybackTestResult } from '#shared/utils/playback'
import type { MusicSet } from '#shared/types/music-set'

type CheckResult = 'played' | 'audio' | 'youtube' | 'unconfirmed' | 'unavailable' | 'quota' | 'notConfigured'

const { categoryId, songs } = defineProps<{ categoryId: number, songs: MusicSet['songs'] }>()
const emit = defineEmits<{ confirmed: [ids: number[]], deleted: [] }>()
const { t } = useI18n()
const toast = useToast()
const testOpen = ref(false)
const testId = ref<number>()
const batchIds = ref<number[]>([])
const batchIndex = ref(0)
const batchPlayed = ref(0)
const batchUnavailable = ref(0)
const batchRunning = computed(() => batchIndex.value < batchIds.value.length)
const batchTrackId = computed(() => batchIds.value[batchIndex.value])
const batchTrack = computed(() => songs.find(song => song.id === batchTrackId.value))

function stopBatch() {
  batchIds.value = []
  batchIndex.value = 0
}

watch(testOpen, (open) => {
  if (!open) stopBatch()
})
const testTracks = computed(() => songs.map(song => ({ label: `${song.artist} · ${song.title}`, value: song.id })))
const deleteOpen = ref(false)
const deleting = ref(false)
const secret = ref('')
const deleteError = ref('')
const results = ref<Partial<Record<number, CheckResult>>>({})
const issues = ref<Partial<Record<number, PlaybackTestIssue>>>({})
const running = ref(false)
const completed = computed(() => songs.filter(song => results.value[song.id]).length)
const confirmed = computed(() => songs.filter((song) => {
  const result = results.value[song.id]
  return result === 'played' || result === 'audio' || result === 'youtube'
}).map(song => song.id))
const ready = computed(() => confirmed.value.length)
const unavailable = computed(() => songs.filter(song => results.value[song.id] === 'unavailable'))
const otherResults = computed(() => songs.filter(song => results.value[song.id] && results.value[song.id] !== 'unavailable'))

function openPlaybackTest(id?: number) {
  stopBatch()
  testId.value = id ?? unavailable.value[0]?.id ?? songs[0]?.id
  testOpen.value = true
}

function startBatch() {
  batchIds.value = songs.map(song => song.id)
  batchIndex.value = 0
  batchPlayed.value = 0
  batchUnavailable.value = 0
  testId.value = undefined
  testOpen.value = true
}

function savePlaybackTest(id: string | number, result: PlaybackTestResult, issue?: PlaybackTestIssue) {
  if (!testOpen.value || (batchRunning.value && id !== batchTrackId.value)) return
  results.value[Number(id)] = result
  issues.value[Number(id)] = issue
  emit('confirmed', confirmed.value)
  if (batchRunning.value) {
    if (result === 'played') batchPlayed.value += 1
    if (result === 'unavailable') batchUnavailable.value += 1
    batchIndex.value += 1
  }
}

function formatIssue(issue?: PlaybackTestIssue) {
  if (typeof issue === 'number') return t('sets.playbackErrorCode', { code: issue })
  return issue ? t(`sets.playbackIssue.${issue}`) : ''
}

async function deleteUnavailable() {
  if (running.value || deleting.value || !unavailable.value.length) return
  deleting.value = true
  deleteError.value = ''
  try {
    const { count } = await $fetch(`/api/sets/${categoryId}/tracks`, {
      method: 'DELETE',
      headers: { 'x-admin-secret': secret.value },
      body: { ids: unavailable.value.map(song => song.id) }
    })
    toast.add({ title: t('sets.removedUnavailable', { count }), color: 'success' })
    deleteOpen.value = false
    emit('deleted')
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    deleteError.value = t(status === 401 ? 'sets.errors.ADMIN_UNAUTHORIZED' : 'sets.requestError')
  } finally {
    deleting.value = false
  }
}
let controller: AbortController | undefined

const colors = {
  played: 'success',
  audio: 'success',
  youtube: 'success',
  unconfirmed: 'warning',
  unavailable: 'error',
  quota: 'warning',
  notConfigured: 'warning'
} as const

function checkAudio(url: string, startTime: number, signal: AbortSignal): Promise<CheckResult> {
  if (signal.aborted) return Promise.resolve('unconfirmed')

  return new Promise((resolve) => {
    const audio = new Audio()
    const timeout = setTimeout(() => finish('unconfirmed'), 10000)
    const abort = () => finish('unconfirmed')

    function finish(result: CheckResult) {
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      audio.onloadedmetadata = null
      audio.onerror = null
      audio.removeAttribute('src')
      audio.load()
      resolve(result)
    }

    signal.addEventListener('abort', abort, { once: true })
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => finish(audio.duration > startTime ? 'audio' : 'unconfirmed')
    audio.onerror = () => finish('unavailable')
    audio.src = url
    audio.load()
  })
}

async function checkTrack(id: number, signal: AbortSignal): Promise<CheckResult> {
  try {
    const source = await $fetch(`/api/cards/${id}`, { signal, timeout: 35000, retry: 0 })
    if (source.source === 'audio') return checkAudio(source.audioUrl, source.startTime, signal)
    return source.verified ? 'youtube' : 'unconfirmed'
  } catch (error) {
    const response = error as { statusCode?: number, statusMessage?: string, data?: { statusMessage?: string } }
    const reason = response.data?.statusMessage ?? response.statusMessage
    if (reason === 'YOUTUBE_QUOTA_LIMIT') return 'quota'
    if (reason === 'YOUTUBE_SEARCH_NOT_CONFIGURED') return 'notConfigured'
    return response.statusCode === 404 || reason === 'PLAYBACK_UNAVAILABLE' ? 'unavailable' : 'unconfirmed'
  }
}

async function checkSet() {
  if (running.value || testOpen.value || deleteOpen.value || deleting.value) return
  const run = new AbortController()
  controller = run
  if (ready.value === songs.length) results.value = {}
  const previous = new Set(confirmed.value)
  const remaining = songs.filter(song => !previous.has(song.id))
  for (const song of remaining) {
    results.value[song.id] = undefined
    issues.value[song.id] = undefined
  }
  const queue = remaining.map(song => song.id).values()
  running.value = true

  async function checkQueue() {
    for (const id of queue) {
      if (run.signal.aborted) break
      const result = await checkTrack(id, run.signal)
      if (!run.signal.aborted) results.value[id] = result
    }
  }

  try {
    await Promise.all([checkQueue(), checkQueue(), checkQueue(), checkQueue()])
    if (!run.signal.aborted) emit('confirmed', confirmed.value)
  } finally {
    running.value = false
  }
}

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <section class="mb-6 space-y-3 rounded-lg border border-default bg-elevated p-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <UButton
        icon="i-lucide-list-checks"
        variant="outline"
        :label="t(completed && ready < songs.length ? 'sets.recheckPlayback' : 'sets.checkPlayback')"
        :loading="running"
        :disabled="deleting || testOpen"
        @click="checkSet"
      />
      <UButton
        icon="i-lucide-play"
        variant="outline"
        :label="t('sets.testPlayback')"
        :disabled="running || deleting"
        @click="openPlaybackTest()"
      />
      <UButton
        icon="i-lucide-list-video"
        variant="outline"
        :label="t('sets.testAllPlayback')"
        :disabled="running || deleting || !songs.length"
        @click="startBatch"
      />
      <p
        v-if="running || completed"
        role="status"
        class="text-sm text-muted"
      >
        {{ t(running ? 'sets.checkProgress' : 'sets.checkSummary', { completed, ready, total: songs.length }) }}
      </p>
    </div>
    <UModal
      v-model:open="testOpen"
      :title="t(batchIds.length ? 'sets.testAllPlayback' : 'sets.testPlayback')"
    >
      <template #body>
        <div
          v-if="batchIds.length"
          class="space-y-3"
        >
          <p
            role="status"
            class="text-sm text-muted"
          >
            {{ t('sets.batchPlaybackProgress', { completed: batchIndex, total: batchIds.length, played: batchPlayed, unavailable: batchUnavailable, unconfirmed: batchIndex - batchPlayed - batchUnavailable }) }}
          </p>
          <template v-if="batchRunning && batchTrack">
            <p class="text-sm text-muted">
              {{ t('sets.batchPlaybackHint') }}
            </p>
            <p class="font-semibold">
              {{ batchTrack.artist }} · {{ batchTrack.title }}
            </p>
            <CardPlayback
              :id="batchTrack.id"
              :key="batchTrack.id"
              test
              auto-test
              @tested="savePlaybackTest"
            />
            <UButton
              color="neutral"
              variant="outline"
              :label="t('sets.stopPlaybackTest')"
              @click="testOpen = false"
            />
          </template>
        </div>
        <div
          v-else
          class="space-y-3"
        >
          <UFormField :label="t('sets.playbackTestTrack')">
            <USelect
              v-model="testId"
              :items="testTracks"
              class="w-full"
            />
          </UFormField>
          <p class="text-sm text-muted">
            {{ t('sets.playbackTestHint') }}
          </p>
          <CardPlayback
            v-if="testOpen && testId"
            :id="testId"
            :key="testId"
            test
            @tested="savePlaybackTest"
          />
        </div>
      </template>
    </UModal>
    <template v-if="completed">
      <p class="text-sm text-muted">
        {{ t('sets.checkHint') }}
      </p>
      <div
        v-if="unavailable.length"
        class="space-y-2 rounded-lg border border-default p-3"
      >
        <h3 class="font-semibold">
          {{ t('sets.unavailableTracks', { count: unavailable.length }) }}
        </h3>
        <ul class="list-disc space-y-1 ps-5 text-sm">
          <li
            v-for="song in unavailable"
            :key="song.id"
          >
            {{ song.artist }} · {{ song.title }}
            <span
              v-if="issues[song.id]"
              class="text-muted"
            >{{ formatIssue(issues[song.id]) }}</span>
            <UButton
              variant="ghost"
              size="sm"
              :label="t('sets.testPlayback')"
              :disabled="running || deleting"
              @click="openPlaybackTest(song.id)"
            />
          </li>
        </ul>
        <UModal
          v-model:open="deleteOpen"
          :title="t('sets.removeUnavailable')"
          :dismissible="!deleting"
        >
          <UButton
            icon="i-lucide-trash-2"
            color="error"
            variant="outline"
            :label="t('sets.removeUnavailable')"
            :disabled="running"
            @click="deleteError = ''"
          />
          <template #body>
            <form
              class="space-y-4"
              @submit.prevent="deleteUnavailable"
            >
              <p>{{ t('sets.confirmRemoveUnavailable', { count: unavailable.length }) }}</p>
              <UFormField
                :label="t('sets.secret')"
                required
              >
                <UInput
                  v-model="secret"
                  type="password"
                  autocomplete="off"
                  required
                  :disabled="deleting"
                />
              </UFormField>
              <UAlert
                v-if="deleteError"
                color="error"
                :description="deleteError"
              />
              <UButton
                type="submit"
                color="error"
                :label="t('catalog.remove')"
                :loading="deleting"
              />
            </form>
          </template>
        </UModal>
      </div>
      <ul
        v-if="otherResults.length"
        class="divide-y divide-default"
      >
        <li
          v-for="song in otherResults"
          :key="song.id"
          class="flex flex-wrap items-center justify-between gap-2 py-2"
        >
          <span class="min-w-0 wrap-break-word">{{ song.artist }} · {{ song.title }}</span>
          <div class="flex flex-wrap items-center gap-2">
            <UBadge
              :color="colors[results[song.id]!]"
              variant="subtle"
            >
              {{ t(`sets.checkResult.${results[song.id]}`) }}
            </UBadge>
            <span
              v-if="issues[song.id]"
              class="text-xs text-muted"
            >{{ formatIssue(issues[song.id]) }}</span>
            <UButton
              variant="ghost"
              size="sm"
              :label="t('sets.testPlayback')"
              :disabled="running || deleting"
              @click="openPlaybackTest(song.id)"
            />
          </div>
        </li>
      </ul>
    </template>
  </section>
</template>
