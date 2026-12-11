<script setup lang="ts">
definePageMeta({ key: route => route.path })

const { t } = useI18n()
const route = useRoute()
useSeoMeta({ title: () => t('sets.listen'), robots: 'noindex, nofollow' })
</script>

<template>
  <UContainer class="max-w-lg py-10 text-center sm:py-16">
    <UCard>
      <UIcon
        name="i-lucide-audio-lines"
        class="mb-3 size-10 text-primary"
      />
      <h1 class="mb-5 text-3xl font-black text-highlighted">
        {{ t('sets.listen') }}
      </h1>

      <CardPlayback :id="String(route.params.id)" />
    </UCard>
  </UContainer>
</template>
