<script setup lang="ts">
import { MAX_SET_TRACKS } from '#shared/types/music-set'

const { categoryId } = defineProps<{ categoryId: number }>()
const emit = defineEmits<{ imported: [] }>()
const { t, te } = useI18n()

const sample = JSON.stringify({
  songs: [{
    title: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    releaseYear: 1987,
    youtubeId: 'dQw4w9WgXcQ',
    startTime: 0,
    clipLength: 30
  }]
}, null, 2)

const open = ref(false)
const secret = ref('')
const json = ref('')
const busy = ref(false)
const feedback = ref('')
interface ImportResult {
  count: number
  skipped: number
  unverified: string[]
}

const result = ref<ImportResult>()

async function loadFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  feedback.value = ''
  result.value = undefined
  try {
    json.value = await file.text()
  } catch {
    feedback.value = t('sets.importFileError')
  }
}

async function submit() {
  if (busy.value) return
  feedback.value = ''
  result.value = undefined

  let payload: unknown
  try {
    payload = JSON.parse(json.value.replace(/^\uFEFF/, ''))
  } catch {
    feedback.value = t('sets.importInvalidJson')
    return
  }

  const songs = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && 'songs' in payload ? payload.songs : undefined
  if (!Array.isArray(songs) || !songs.length || songs.length > MAX_SET_TRACKS) {
    feedback.value = t('sets.importInvalidCount', { max: MAX_SET_TRACKS })
    return
  }

  busy.value = true
  try {
    result.value = await $fetch<ImportResult>('/api/admin/catalog/tracks', {
      method: 'POST',
      headers: { 'x-admin-secret': secret.value },
      body: { categoryId, songs, jsonImport: true }
    })
    if (result.value.count) emit('imported')
  } catch (error) {
    const response = (error as {
      data?: { statusMessage?: string, message?: string, data?: { tracks?: string[] } }
    }).data
    const key = `sets.errors.${response?.statusMessage}`
    feedback.value = te(key) ? t(key) : response?.message ?? t('sets.requestError')
    if (response?.data?.tracks?.length) {
      feedback.value += ' ' + response.data.tracks.join(', ')
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('sets.importJson')"
    :dismissible="!busy"
  >
    <UButton
      icon="i-lucide-file-json"
      variant="outline"
      :label="t('sets.importJson')"
    />
    <template #body>
      <form
        class="space-y-4"
        @submit.prevent="submit"
      >
        <p class="text-sm text-muted">
          {{ t('sets.importFormat', { max: MAX_SET_TRACKS }) }}
        </p>
        <div class="flex flex-wrap items-end justify-between gap-3">
          <UFormField :label="t('sets.importFile')">
            <UInput
              type="file"
              accept=".json,application/json"
              :disabled="busy"
              @change="loadFile"
            />
          </UFormField>
          <UButton
            type="button"
            variant="ghost"
            :label="t('admin.sample')"
            :disabled="busy"
            @click="json = sample"
          />
        </div>
        <UFormField
          :label="t('sets.importJson')"
          required
        >
          <UTextarea
            v-model="json"
            :placeholder="sample"
            :rows="11"
            spellcheck="false"
            class="w-full font-mono text-xs"
            required
            :disabled="busy"
          />
        </UFormField>
        <UFormField
          :label="t('sets.secret')"
          required
        >
          <UInput
            v-model="secret"
            type="password"
            autocomplete="off"
            class="w-full"
            required
            :disabled="busy"
          />
        </UFormField>
        <UAlert
          v-if="feedback"
          color="error"
          :description="feedback"
        />
        <UAlert
          v-if="result"
          color="success"
          :description="t('catalog.batchSaved', { count: result.count, skipped: result.skipped })"
        />
        <UAlert
          v-if="result?.unverified.length"
          color="warning"
          :title="t('sets.importUnverified', { count: result.unverified.length })"
          :description="result.unverified.join(', ')"
        />
        <UButton
          type="submit"
          :label="t('sets.importJson')"
          :loading="busy"
        />
      </form>
    </template>
  </UModal>
</template>
