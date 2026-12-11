<script setup lang="ts">
import type { TrackDraft } from '#shared/types/music-set'

defineProps<{ maxYear: number, disabled: boolean, hideRemove?: boolean, youtubeOnly?: boolean }>()
const emit = defineEmits<{ remove: [] }>()
const row = defineModel<TrackDraft>({ required: true })
const { t } = useI18n()
</script>

<template>
  <UCard>
    <div class="grid gap-3 sm:grid-cols-2">
      <UFormField
        :label="t('sets.trackTitle')"
        required
      >
        <UInput
          v-model="row.title"
          class="w-full"
          maxlength="200"
          required
        />
      </UFormField>
      <UFormField
        :label="t('sets.artist')"
        required
      >
        <UInput
          v-model="row.artist"
          class="w-full"
          maxlength="200"
          required
        />
      </UFormField>
      <UFormField
        :label="t('sets.year')"
        required
      >
        <UInput
          v-model.number="row.releaseYear"
          type="number"
          class="w-full"
          min="1900"
          :max="maxYear"
          required
        />
      </UFormField>
      <UFormField :label="t('sets.start')">
        <UInput
          v-model.number="row.startTime"
          type="number"
          class="w-full"
          min="0"
          max="3600"
          placeholder="0"
        />
      </UFormField>
      <UFormField
        v-if="!youtubeOnly"
        :label="t('sets.audio')"
        :hint="t('sets.optional')"
      >
        <UInput
          v-model="row.audioUrl"
          type="url"
          class="w-full"
          maxlength="2000"
          placeholder="https://"
        />
      </UFormField>
      <UFormField
        :label="t('sets.youtube')"
        :hint="t('sets.optional')"
      >
        <UInput
          v-model="row.youtubeId"
          class="w-full"
          maxlength="11"
          pattern="[A-Za-z0-9_\-]{11}"
        />
      </UFormField>
    </div>
    <UButton
      v-if="!hideRemove"
      class="mt-3"
      type="button"
      color="neutral"
      variant="ghost"
      icon="i-lucide-trash-2"
      :label="t('sets.removeTrack')"
      :disabled="disabled"
      @click="emit('remove')"
    />
  </UCard>
</template>
