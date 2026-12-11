<script setup lang="ts">
import { MAX_LIST_THEME_LENGTH, MAX_SET_TRACKS, type TrackDraft } from '#shared/types/music-set'

const { t, te } = useI18n()
const toast = useToast()
const name = ref('')
const theme = ref('')
const count = ref(12)
const secret = ref('')
const rows = ref<(TrackDraft & { key: number })[]>([])
const pending = ref<'generate' | 'save' | null>(null)
const feedback = ref('')
let nextKey = 0

const headers = computed(() => ({ 'x-admin-secret': secret.value }))
const maxYear = new Date().getFullYear()

function addTrack() {
  rows.value.push({ key: nextKey++, title: '', artist: '', releaseYear: maxYear })
}

function showError(error: unknown) {
  const response = error as { data?: { statusMessage?: string, data?: { tracks?: string[] } } }
  const code = response.data?.statusMessage
  const key = `sets.errors.${code}`
  feedback.value = code && te(key) ? t(key) : t('sets.requestError')
  const tracks = response.data?.data?.tracks
  if (code === 'SET_TRACKS_UNVERIFIED' && tracks?.length) {
    feedback.value += ' ' + tracks.join(', ')
  }
}

async function generate() {
  pending.value = 'generate'
  feedback.value = ''
  try {
    const suggestions = await $fetch('/api/sets/generate', {
      method: 'POST',
      headers: headers.value,
      body: { theme: theme.value.trim() || name.value, count: count.value }
    })
    if (suggestions.length < count.value) {
      toast.add({ title: t('sets.verifiedPartial', { count: suggestions.length }), color: 'warning' })
    }
    for (const song of suggestions) {
      rows.value.push({
        ...song,
        youtubeId: song.youtubeId ?? undefined,
        key: nextKey++
      })
    }
  } catch (error) {
    showError(error)
  } finally {
    pending.value = null
  }
}

async function save() {
  pending.value = 'save'
  feedback.value = ''
  try {
    const result = await $fetch('/api/sets', {
      method: 'POST',
      headers: headers.value,
      body: { name: name.value, songs: rows.value.map(row => ({ ...row, startTime: row.startTime || 0 })) }
    })
    await navigateTo(`/sets/${result.id}`)
  } catch (error) {
    showError(error)
  } finally {
    pending.value = null
  }
}
</script>

<template>
  <UContainer class="max-w-4xl py-8 sm:py-12">
    <UButton
      to="/"
      variant="ghost"
      color="neutral"
      icon="i-lucide-arrow-left"
      :label="t('sets.back')"
    />
    <h1 class="my-5 text-3xl font-black text-highlighted">
      {{ t('sets.new') }}
    </h1>

    <form
      class="space-y-5"
      @submit.prevent="save"
    >
      <UCard>
        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField
            :label="t('sets.name')"
            required
          >
            <UInput
              v-model="name"
              class="w-full"
              maxlength="60"
              required
              :placeholder="t('sets.example')"
            />
          </UFormField>
          <UFormField
            :label="t('sets.secret')"
            required
          >
            <UInput
              v-model="secret"
              class="w-full"
              type="password"
              autocomplete="off"
              required
            />
          </UFormField>
          <UFormField
            :label="t('sets.theme')"
            :hint="t('sets.optional')"
          >
            <UInput
              v-model="theme"
              class="w-full"
              :maxlength="MAX_LIST_THEME_LENGTH"
              :placeholder="t('sets.example')"
            />
          </UFormField>
          <UFormField :label="t('sets.count')">
            <UInput
              v-model.number="count"
              class="w-full"
              type="number"
              min="1"
              :max="MAX_SET_TRACKS"
            />
          </UFormField>
        </div>
        <UButton
          class="mt-4"
          type="button"
          icon="i-lucide-list-music"
          :label="t('sets.generate')"
          :loading="pending === 'generate'"
          :disabled="!!pending || !secret || !(theme.trim() || name.trim()) || !Number.isInteger(count) || count < 1 || count + rows.length > MAX_SET_TRACKS"
          @click="generate"
        />
      </UCard>

      <UAlert
        v-if="feedback"
        color="error"
        :title="feedback"
      />

      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-xl font-bold text-highlighted">
          {{ t('sets.trackCount', { count: rows.length }) }}
        </h2>
        <UButton
          type="button"
          variant="outline"
          icon="i-lucide-plus"
          :label="t('sets.addTrack')"
          :disabled="!!pending || rows.length >= MAX_SET_TRACKS"
          @click="addTrack"
        />
      </div>

      <TrackDraftFields
        v-for="(row, index) in rows"
        :key="row.key"
        :model-value="row"
        :max-year="maxYear"
        :disabled="!!pending"
        youtube-only
        @remove="rows.splice(index, 1)"
      />

      <UButton
        type="submit"
        size="lg"
        icon="i-lucide-save"
        :label="t('sets.save')"
        :disabled="!!pending || !name.trim() || !secret || !rows.length"
        :loading="pending === 'save'"
      />
    </form>
  </UContainer>
</template>
