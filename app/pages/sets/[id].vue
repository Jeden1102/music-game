<script setup lang="ts">
import type { MusicSet } from '#shared/types/music-set'
import { QrcodeSvg } from 'qrcode.vue'

const { t } = useI18n()
const route = useRoute()
const origin = useRuntimeConfig().public.siteUrl || useRequestURL().origin
const { data: set, error, refresh } = await useFetch<MusicSet>(() => `/api/sets/${route.params.id}`)

const cardsPerSheet = 4 * 12
const confirmedIds = ref<Set<number>>()
const onlyConfirmed = ref(false)
const playbackCheckVersion = ref(0)

watch(() => set.value?.id, () => {
  confirmedIds.value = undefined
  onlyConfirmed.value = false
})

async function refreshTracks() {
  confirmedIds.value = undefined
  onlyConfirmed.value = false
  playbackCheckVersion.value += 1
  await refresh()
}

const printableSongs = computed(() => {
  const songs = set.value?.songs ?? []
  return onlyConfirmed.value ? songs.filter(song => confirmedIds.value?.has(song.id)) : songs
})

function updateConfirmed(ids: number[]) {
  confirmedIds.value = new Set(ids)
}

const sheets = computed(() => {
  const songs = printableSongs.value
  return Array.from({ length: Math.ceil(songs.length / cardsPerSheet) }, (_, index) =>
    songs.slice(index * cardsPerSheet, (index + 1) * cardsPerSheet)
  )
})
const printSide = ref<'front' | 'back'>('front')

useSeoMeta({ title: () => set.value?.name ?? t('sets.title') })

function cardUrl(id: number) {
  return new URL(`/listen/${id}`, origin).href
}

async function printCards(side: typeof printSide.value) {
  printSide.value = side
  await nextTick()
  window.print()
}
</script>

<template>
  <UContainer
    data-set-print
    :data-print-side="printSide"
    class="max-w-4xl py-8 sm:py-12"
  >
    <div class="print:hidden">
      <UButton
        to="/"
        variant="ghost"
        color="neutral"
        icon="i-lucide-arrow-left"
        :label="t('sets.back')"
      />
      <UAlert
        v-if="error"
        class="mt-5"
        color="error"
        :title="t('sets.loadError')"
      />
      <template v-else-if="set">
        <div class="my-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="wrap-break-word text-3xl font-black text-highlighted">
              {{ set.name }}
            </h1>
            <p class="mt-1 text-muted">
              {{ t('sets.trackCount', { count: set.songs.length }) }}
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <SetSongImport
              :key="set.id"
              :category-id="set.id"
              @imported="refreshTracks"
            />
            <UButton
              icon="i-lucide-printer"
              :label="t('sets.printFront')"
              :disabled="!printableSongs.length"
              @click="printCards('front')"
            />
            <UButton
              icon="i-lucide-printer"
              variant="outline"
              :label="t('sets.printBack')"
              :disabled="!printableSongs.length"
              @click="printCards('back')"
            />
          </div>
        </div>
        <p
          v-if="set.songs.length"
          class="mb-5 text-sm text-muted"
        >
          {{ t('sets.printHint') }}
        </p>
        <SetPlaybackCheck
          v-if="set.songs.length"
          :key="`${set.id}:${playbackCheckVersion}`"
          :category-id="set.id"
          :songs="set.songs"
          @confirmed="updateConfirmed"
          @deleted="refresh()"
        />
        <UCheckbox
          v-if="confirmedIds"
          v-model="onlyConfirmed"
          class="mb-5"
          :label="t('sets.onlyConfirmed', { count: confirmedIds.size })"
        />
      </template>
    </div>

    <div
      v-if="sheets.length"
      data-print-cards
    >
      <ul
        v-for="(sheet, index) in sheets"
        :key="index"
        data-print-sheet
      >
        <li
          v-for="song in sheet"
          :key="song.id"
          data-print-card
        >
          <NuxtLink
            :to="`/listen/${song.id}`"
            data-print-front
            :aria-label="t('sets.openCard')"
          >
            <QrcodeSvg
              :value="cardUrl(song.id)"
              :size="112"
              :margin="4"
              level="M"
            />
          </NuxtLink>
          <div
            data-print-answer
            :data-print-dense="song.title.length + song.artist.length + (set?.name.length ?? 0) > 150 ? 'true' : undefined"
          >
            <strong>{{ song.releaseYear }}</strong>
            <span>{{ song.title }}</span>
            <small>{{ song.artist }}</small>
            <span data-print-category>{{ set?.name }}</span>
          </div>
        </li>
      </ul>
    </div>
  </UContainer>
</template>
