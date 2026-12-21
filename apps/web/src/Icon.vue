<script setup lang="ts">
defineProps<{ name: string }>()
const paths: Record<string, string> = {
  open: 'M3 19V5h7l2 3h9v3M3 19l3-8h16l-3 8Z',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4',
  plus: 'M5 12h14M12 5v14',
  edit: 'M4 20l5-1L21 7l-4-4L5 15Zm10-14 4 4M4 5h6M4 9h4',
  convert: 'M3 7h18l-4-4M21 17H3l4 4',
  stats: 'M4 20V9m6 11V4m6 16v-7m5 7H2',
  funds: 'M3 6h18v14H3zM3 6l12-4v4M15 11h6v5h-6a2.5 2.5 0 0 1 0-5Z',
  review: 'M14 14l7 7M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-10 0 2 2 4-4',
  bib: 'M12 6C8 3 5 4 2 4v15c3 0 6-1 10 2 4-3 7-2 10-2V4c-3 0-6-1-10 2Zm0 0v15',
  timeline: 'M3 4v16h18M7 7h7m-4 5h10M6 17h6',
  lock: 'M6 10h12v11H6zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  up: 'M12 20V4m-6 6 6-6 6 6',
  down: 'M12 4v16m-6-6 6 6 6-6',
  check: 'M4 13l5 5L20 6',
  close: 'M6 6l12 12M6 18 18 6',
  search: 'M15 15l6 6m-4-11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  file: 'M5 3h9l5 5v13H5ZM14 3v6h5M9 12h6m-6 4h6',
}
</script>
<template>
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name]" />
  </svg>
</template>
