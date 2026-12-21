<script setup lang="ts">
import type { RiverGraph } from './river.js'

defineProps<{ graph: RiverGraph; yearIndex?: number }>()
const roles = (split: boolean) => (split ? (['first', 'other'] as const) : (['total'] as const))
// Match the precision of the reference renderer before CSS mixes the cell color.
const intensity = (count: number, peak: number) => (count / peak).toFixed(6)
</script>

<template>
  <table v-if="yearIndex !== undefined" class="riverYearBreakdown">
    <caption>
      {{
        graph.columns[yearIndex]!.year
      }}
    </caption>
    <thead>
      <tr>
        <th scope="col">{{ graph.en ? 'Category' : '種別' }}</th>
        <template v-if="graph.byAuthor">
          <th scope="col">{{ graph.firstShort }}</th>
          <th scope="col">{{ graph.otherLabel }}</th>
        </template>
        <th scope="col" v-if="graph.showTotal">{{ graph.en ? 'Count' : '件数' }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="s in graph.series" :key="s.kind">
        <th scope="row">{{ graph.label(s.kind) }}</th>
        <template v-if="s.split">
          <td>{{ s.counts[yearIndex]!.first }}</td>
          <td>{{ s.counts[yearIndex]!.other }}</td>
        </template>
        <td v-else-if="graph.byAuthor" colspan="2">–</td>
        <td v-if="graph.showTotal">{{ s.counts[yearIndex]!.total }}</td>
      </tr>
    </tbody>
  </table>
  <details v-else-if="graph.series.length" class="riverCounts">
    <summary>{{ graph.en ? 'Annual counts' : '年度別の件数' }}</summary>
    <div class="riverScale">
      {{ graph.en ? 'Count' : '件数' }} <span>0</span><i aria-hidden="true"></i><span>{{ graph.peak }}</span>
    </div>
    <div
      class="riverTable"
      tabindex="0"
      role="region"
      :aria-label="graph.en ? 'Annual counts' : '年度別の件数'"
    >
      <table>
        <thead>
          <tr>
            <th scope="col">{{ graph.en ? 'Category' : '種別' }}</th>
            <th scope="col" v-if="graph.byAuthor" class="riverRole">
              {{ graph.en ? 'Authorship' : '著者区分' }}
            </th>
            <th v-for="c in graph.columns" :key="c.year" scope="col">{{ c.year }}</th>
          </tr>
        </thead>
        <tbody v-for="s in graph.series" :key="s.kind">
          <tr v-for="role in roles(s.split)" :key="role">
            <th v-if="role === 'total'" scope="row" :colspan="graph.byAuthor ? 2 : 1">
              {{ graph.label(s.kind) }}
            </th>
            <template v-else>
              <th v-if="role === 'first'" scope="rowgroup" rowspan="2">{{ graph.label(s.kind) }}</th>
              <th scope="row" class="riverRole">
                {{ role === 'first' ? graph.firstLabel : graph.otherLabel }}
              </th>
            </template>
            <td
              v-for="(c, i) in s.counts"
              :key="i"
              :style="{ '--intensity': intensity(c[role], graph.peak) }"
              :class="{ hasCount: c[role] }"
            >
              {{ c[role] }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>
