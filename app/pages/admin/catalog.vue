<script setup lang="ts">
import { MAX_LIST_THEME_LENGTH, MAX_SET_TRACKS, type TrackDraft } from '#shared/types/music-set'

type Resource = 'categories' | 'tracks'

const { t, te } = useI18n()
const toast = useToast()
const secret = ref('')
const tab = ref<Resource>('categories')
const headers = computed(() => ({ 'x-admin-secret': secret.value }))
const loadCatalog = () => $fetch('/api/admin/catalog', { headers: headers.value })
const catalog = ref<Awaited<ReturnType<typeof loadCatalog>>>()
const busy = ref(false)
const feedback = ref('')
const editorOpen = ref(false)
const batchOpen = ref(false)
const batchTheme = ref('')
const batchCount = ref(12)
const suggestions = ref<(TrackDraft & { key: number })[]>([])
let nextSuggestionKey = 0
const editingId = ref<number>()
const name = ref('')
const maxYear = new Date().getFullYear()
const track = ref<TrackDraft>({ title: '', artist: '', releaseYear: maxYear })
const categoryId = ref<number>()
const categoryFilter = ref<number>()
const deletion = ref<{ id: number, label: string }>()

const tabs = computed(() => (['categories', 'tracks'] as const).map(value => ({
  value,
  label: t(`catalog.${value}`)
})))
const categories = computed(() => (catalog.value?.categories ?? []).map(item => ({ label: item.name, value: item.id })))
const categoriesById = computed(() => new Map(categories.value.map(item => [item.value, item.label])))
const groups = computed(() => catalog.value?.categories)
const tracks = computed(() => catalog.value?.tracks.filter(song =>
  (!categoryFilter.value || song.categoryId === categoryFilter.value)
) ?? [])

const deleteOpen = computed({
  get: () => !!deletion.value,
  set: (open) => {
    if (!open && !busy.value) deletion.value = undefined
  }
})

watch(tab, () => {
  editorOpen.value = false
  batchOpen.value = false
  feedback.value = ''
})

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

async function unlock() {
  busy.value = true
  feedback.value = ''
  try {
    catalog.value = await loadCatalog()
  } catch (error) {
    showError(error)
  } finally {
    busy.value = false
  }
}

function openGroup(group?: { id: number, name: string }) {
  editingId.value = group?.id
  name.value = group?.name ?? ''
  editorOpen.value = true
}

function openTrack(song?: NonNullable<typeof catalog.value>['tracks'][number]) {
  batchOpen.value = false
  editingId.value = song?.id
  track.value = song
    ? {
        title: song.title,
        artist: song.artist,
        releaseYear: song.releaseYear,
        audioUrl: song.audioUrl ?? undefined,
        youtubeId: song.youtubeId ?? undefined,
        startTime: song.startTime
      }
    : { title: '', artist: '', releaseYear: maxYear }
  categoryId.value = song?.categoryId ?? categoryFilter.value ?? categories.value[0]?.value
  editorOpen.value = true
}

function openBatch() {
  editorOpen.value = false
  batchOpen.value = true
  categoryId.value = categoryFilter.value ?? categories.value[0]?.value
  batchTheme.value = ''
  suggestions.value = []
  feedback.value = ''
}

async function generateBatch() {
  if (!categoryId.value) return
  const theme = batchTheme.value.trim() || categoriesById.value.get(categoryId.value)
  if (!theme) return

  feedback.value = ''
  busy.value = true
  try {
    const result = await $fetch('/api/sets/generate', {
      method: 'POST',
      headers: headers.value,
      body: { theme, count: batchCount.value, categoryId: categoryId.value }
    })
    if (result.length < batchCount.value) {
      toast.add({ title: t('sets.verifiedPartial', { count: result.length }), color: 'warning' })
    }
    suggestions.value = result.map(song => ({
      ...song,
      youtubeId: song.youtubeId ?? undefined,
      key: nextSuggestionKey++
    }))
  } catch (error) {
    showError(error)
  } finally {
    busy.value = false
  }
}

function saveBatch() {
  return mutate('POST', undefined, {
    categoryId: categoryId.value,
    songs: suggestions.value.map(song => ({ ...song, startTime: song.startTime || 0 }))
  })
}

function viewTracks(id: number) {
  categoryFilter.value = id
  tab.value = 'tracks'
}

function confirmDelete(id: number, label: string) {
  deletion.value = { id, label }
  feedback.value = ''
}

async function mutate(method: 'POST' | 'PATCH' | 'DELETE', id?: number, body?: object) {
  busy.value = true
  feedback.value = ''
  try {
    const path = id ? `/api/admin/catalog/${tab.value}/${id}` : `/api/admin/catalog/${tab.value}`
    const result = await $fetch<{ count?: number, skipped?: number }>(path, {
      method,
      headers: headers.value,
      body
    })
    if (result.skipped) {
      toast.add({
        title: t('catalog.batchSaved', { count: result.count ?? 0, skipped: result.skipped }),
        color: result.count ? 'success' : 'neutral'
      })
    }
    editorOpen.value = false
    if (method === 'POST') batchOpen.value = false
    deletion.value = undefined
    catalog.value = await loadCatalog()
    if (!categoriesById.value.has(categoryFilter.value ?? 0)) categoryFilter.value = undefined
  } catch (error) {
    showError(error)
  } finally {
    busy.value = false
  }
}

function save() {
  const body = tab.value === 'tracks'
    ? { ...track.value, startTime: track.value.startTime || 0, categoryId: categoryId.value }
    : { name: name.value }
  return mutate(editingId.value ? 'PATCH' : 'POST', editingId.value, body)
}

useSeoMeta({ title: () => t('catalog.title'), robots: 'noindex, nofollow' })
</script>

<template>
  <UContainer class="max-w-4xl space-y-5 py-8 sm:py-12">
    <UButton
      to="/"
      variant="ghost"
      color="neutral"
      icon="i-lucide-arrow-left"
      :label="t('sets.back')"
    />
    <h1 class="text-3xl font-black text-highlighted">
      {{ t('catalog.title') }}
    </h1>

    <UAlert
      v-if="feedback"
      color="error"
      :title="feedback"
    />

    <form
      v-if="!catalog"
      class="flex flex-wrap items-end gap-3"
      @submit.prevent="unlock"
    >
      <UFormField
        :label="t('sets.secret')"
        required
      >
        <UInput
          v-model="secret"
          type="password"
          autocomplete="off"
          required
        />
      </UFormField>
      <UButton
        type="submit"
        :label="t('catalog.unlock')"
        :loading="busy"
      />
    </form>

    <template v-else>
      <UTabs
        v-model="tab"
        :items="tabs"
        :content="false"
        :disabled="busy"
      />
      <div class="flex flex-wrap items-center gap-3">
        <UButton
          icon="i-lucide-plus"
          :label="t(`catalog.add.${tab}`)"
          :disabled="busy || (tab === 'tracks' && !categories.length)"
          @click="tab === 'tracks' ? openTrack() : openGroup()"
        />
        <template v-if="tab === 'tracks'">
          <UButton
            icon="i-lucide-list-music"
            variant="outline"
            :label="t('sets.generate')"
            :disabled="busy || !categories.length"
            @click="openBatch"
          />
          <USelect
            v-model="categoryFilter"
            :items="categories"
            :placeholder="t('catalog.categories')"
            :aria-label="t('catalog.categories')"
          />

          <UButton
            v-if="categoryFilter"
            variant="ghost"
            :label="t('catalog.clearFilters')"
            @click="categoryFilter = undefined"
          />
        </template>
      </div>

      <form
        v-if="batchOpen"
        class="space-y-4 rounded-lg border border-default p-4"
        @submit.prevent="saveBatch"
      >
        <h2 class="text-xl font-bold">
          {{ t('catalog.generateTracks') }}
        </h2>
        <div class="grid gap-3 sm:grid-cols-3">
          <UFormField
            :label="t('catalog.category')"
            required
          >
            <USelect
              v-model="categoryId"
              class="w-full"
              :items="categories"
              :disabled="busy"
              @update:model-value="suggestions = []"
            />
          </UFormField>

          <UFormField
            :label="t('sets.theme')"
            :hint="t('sets.optional')"
          >
            <UInput
              v-model="batchTheme"
              class="w-full"
              :maxlength="MAX_LIST_THEME_LENGTH"
              :placeholder="categoriesById.get(categoryId ?? 0)"
              :disabled="busy"
            />
          </UFormField>
          <UFormField :label="t('sets.count')">
            <UInput
              v-model.number="batchCount"
              class="w-full"
              type="number"
              min="1"
              :max="MAX_SET_TRACKS"
              :disabled="busy"
            />
          </UFormField>
        </div>
        <UButton
          type="button"
          icon="i-lucide-list-music"
          :label="t(suggestions.length ? 'catalog.regenerate' : 'sets.generate')"
          :disabled="busy || !categoryId || !Number.isInteger(batchCount) || batchCount < 1 || batchCount > MAX_SET_TRACKS"
          @click="generateBatch"
        />
        <TrackDraftFields
          v-for="suggestion in suggestions"
          :key="suggestion.key"
          :model-value="suggestion"
          :max-year="maxYear"
          :disabled="busy"
          youtube-only
          @remove="suggestions = suggestions.filter(song => song.key !== suggestion.key)"
        />
        <div class="flex flex-wrap gap-2">
          <UButton
            v-if="suggestions.length"
            type="submit"
            :label="t('catalog.appendTracks', { count: suggestions.length })"
            :disabled="busy"
          />
          <UButton
            type="button"
            variant="ghost"
            :label="t('catalog.cancel')"
            :disabled="busy"
            @click="batchOpen = false"
          />
        </div>
      </form>

      <form
        v-if="editorOpen"
        class="space-y-4 rounded-lg border border-default p-4"
        @submit.prevent="save"
      >
        <h2 class="text-xl font-bold">
          {{ t(editingId ? 'catalog.edit' : `catalog.add.${tab}`) }}
        </h2>
        <template v-if="tab === 'tracks'">
          <div class="flex flex-wrap gap-3">
            <UFormField
              :label="t('catalog.category')"
              required
            >
              <USelect
                v-model="categoryId"
                :items="categories"
              />
            </UFormField>
          </div>
          <TrackDraftFields
            :model-value="track"
            :max-year="maxYear"
            :disabled="busy"
            hide-remove
          />
        </template>
        <UFormField
          v-else
          :label="t('catalog.name')"
          required
        >
          <UInput
            v-model="name"
            maxlength="60"
            required
          />
        </UFormField>
        <div class="flex gap-2">
          <UButton
            type="submit"
            :label="t('catalog.save')"
            :loading="busy"
          />
          <UButton
            type="button"
            variant="ghost"
            :label="t('catalog.cancel')"
            :disabled="busy"
            @click="editorOpen = false"
          />
        </div>
      </form>

      <template v-if="tab === 'tracks'">
        <p
          v-if="!tracks.length"
          class="text-muted"
        >
          {{ t('catalog.empty') }}
        </p>
        <ul
          v-else
          class="divide-y divide-default rounded-lg border border-default bg-elevated"
        >
          <li
            v-for="song in tracks"
            :key="song.id"
            class="flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <div class="min-w-0 wrap-break-word">
              <p class="font-bold">
                {{ song.artist }} · {{ song.title }} ({{ song.releaseYear }})
              </p>
              <p class="text-sm text-muted">
                {{ categoriesById.get(song.categoryId) }}
              </p>
            </div>
            <div class="flex gap-2">
              <UButton
                :to="`/listen/${song.id}`"
                variant="ghost"
                :label="t('sets.play')"
              />
              <UButton
                variant="outline"
                :label="t('catalog.edit')"
                :disabled="busy"
                @click="openTrack(song)"
              />
              <UButton
                color="error"
                variant="ghost"
                :label="t('catalog.remove')"
                :disabled="busy"
                @click="confirmDelete(song.id, song.title)"
              />
            </div>
          </li>
        </ul>
      </template>
      <template v-else>
        <p
          v-if="!groups?.length"
          class="text-muted"
        >
          {{ t('catalog.empty') }}
        </p>
        <ul
          v-else
          class="divide-y divide-default rounded-lg border border-default bg-elevated"
        >
          <li
            v-for="group in groups"
            :key="group.id"
            class="flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <p class="min-w-0 font-bold wrap-break-word">
              {{ group.name }}
            </p>
            <div class="flex gap-2">
              <UButton
                variant="ghost"
                :label="t('catalog.tracks')"
                :disabled="busy"
                @click="viewTracks(group.id)"
              />
              <UButton
                variant="outline"
                :label="t('catalog.edit')"
                :disabled="busy"
                @click="openGroup(group)"
              />
              <UButton
                color="error"
                variant="ghost"
                :label="t('catalog.remove')"
                :disabled="busy"
                @click="confirmDelete(group.id, group.name)"
              />
            </div>
          </li>
        </ul>
      </template>

      <UModal
        v-model:open="deleteOpen"
        :title="t('catalog.deleteTitle', { name: deletion?.label ?? '' })"
        :dismissible="!busy"
      >
        <template #body>
          <p>{{ t(`catalog.deleteDescription.${tab}`) }}</p>

          <UAlert
            v-if="feedback"
            class="mt-4"
            color="error"
            :title="feedback"
          />
        </template>
        <template #footer>
          <UButton
            variant="ghost"
            :label="t('catalog.cancel')"
            :disabled="busy"
            @click="deleteOpen = false"
          />
          <UButton
            color="error"
            :label="t('catalog.remove')"
            :loading="busy"
            @click="mutate('DELETE', deletion?.id)"
          />
        </template>
      </UModal>
    </template>
  </UContainer>
</template>
