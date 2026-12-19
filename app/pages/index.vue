<script setup lang="ts">
import { CLIP_LENGTH_SECONDS, CLIP_START_SECONDS } from '#shared/utils/playback'
import { maxPlaybackSeconds, readPlaybackSettings, savePlaybackSettings } from '~/utils/playbackSettings'

const { t } = useI18n()
const { data: sets, error, refresh } = await useFetch('/api/sets')

const settings = ref({ startTime: CLIP_START_SECONDS, clipLength: CLIP_LENGTH_SECONDS })
const toast = useToast()

onMounted(() => {
  settings.value = readPlaybackSettings()
})

function saveSettings() {
  try {
    savePlaybackSettings(settings.value)
    toast.add({ title: t('sets.settingsSaved'), color: 'success' })
  } catch {
    toast.add({ title: t('sets.settingsError'), color: 'error' })
  }
}
</script>

<template>
  <UContainer class="max-w-4xl py-10 sm:py-16">
    <div class="mb-9 flex flex-wrap items-end justify-between gap-5">
      <div>
        <h1 class="text-4xl font-black tracking-tight text-highlighted">
          {{ t('sets.title') }}
        </h1>
        <p class="mt-2 text-muted">
          {{ t('sets.intro') }}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UButton
          to="/admin/catalog"
          icon="i-lucide-library"
          size="lg"
          variant="outline"
          :label="t('catalog.title')"
        />
        <UButton
          to="/sets/new"
          icon="i-lucide-plus"
          size="lg"
          :label="t('sets.new')"
        />
      </div>
    </div>

    <UCard class="mb-6">
      <h2 class="font-bold text-highlighted">
        {{ t('sets.settings') }}
      </h2>
      <p class="mt-1 text-sm text-muted">
        {{ t('sets.settingsHint') }}
      </p>
      <form
        class="mt-4 grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]"
        @submit.prevent="saveSettings"
      >
        <UFormField :label="t('sets.start')">
          <UInput
            v-model.number="settings.startTime"
            type="number"
            class="w-full"
            min="0"
            :max="maxPlaybackSeconds"
            required
          />
        </UFormField>
        <UFormField :label="t('sets.clipLength')">
          <UInput
            v-model.number="settings.clipLength"
            type="number"
            class="w-full"
            min="1"
            :max="maxPlaybackSeconds"
            required
          />
        </UFormField>
        <UButton
          type="submit"
          class="justify-center"
          icon="i-lucide-check"
          :label="t('catalog.save')"
        />
      </form>
    </UCard>

    <UAlert
      v-if="error"
      color="error"
      :title="t('sets.loadError')"
    >
      <template #actions>
        <UButton
          :label="t('sets.retry')"
          @click="refresh()"
        />
      </template>
    </UAlert>
    <p
      v-else-if="!sets?.length"
      class="rounded-xl border border-dashed border-default p-8 text-center text-muted"
    >
      {{ t('sets.empty') }}
    </p>
    <ul
      v-else
      class="grid gap-3 sm:grid-cols-2"
    >
      <li
        v-for="set in sets"
        :key="set.id"
      >
        <NuxtLink
          :to="`/sets/${set.id}`"
          class="flex items-center gap-4 rounded-xl border border-default bg-elevated p-5 hover:border-primary"
        >
          <UIcon
            name="i-lucide-disc-3"
            class="size-7 shrink-0 text-primary"
          />
          <div class="min-w-0 flex-1">
            <h2 class="wrap-break-word text-lg font-bold text-highlighted">{{ set.name }}</h2>
            <p class="text-sm text-muted">{{ t('sets.trackCount', { count: set._count.songs }) }}</p>
          </div>
          <UIcon
            name="i-lucide-chevron-right"
            class="size-5 shrink-0 text-muted"
          />
        </NuxtLink>
      </li>
    </ul>
  </UContainer>
</template>
