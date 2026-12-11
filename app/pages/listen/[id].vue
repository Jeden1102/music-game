<script setup lang="ts">
definePageMeta({ key: route => route.path, standalonePlayback: true })

const { t } = useI18n()
const route = useRoute()
useSeoMeta({ title: () => t('sets.listen'), robots: 'noindex, nofollow' })
</script>

<template>
  <CardPlayback :id="String(route.params.id)" />
</template>
