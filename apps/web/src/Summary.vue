<script setup lang="ts">
import { computed, ref } from 'vue'
import { fields, summarize, type Ledger } from '../../../index.js'

const props = defineProps<{ ledger: Ledger }>()
const month = ref(4)
const stats = computed(() => summarize(props.ledger, month.value))
</script>

<template>
  <div class="stack">
    <section class="panel padded">
      <div class="spread">
        <h2>台帳の集計</h2>
        <label class="inline"
          >年度開始月<select v-model="month">
            <option v-for="i in 12" :key="i" :value="i">{{ i }} 月</option>
          </select></label
        >
      </div>
      <div class="metrics">
        <div
          v-for="[key, val] in [
            ['台帳の行数', ledger.records.length],
            ['未照合の文献', stats.unchecked],
            ['未確認の差異', stats.pending],
            ['番号の要確認・未入力', stats.unverified],
          ]"
          :key="key"
        >
          <small>{{ key }}</small><b>{{ val }}</b>
        </div>
      </div>
      <p>
        保管中の行を集計します。期間は開始日を使い、日付なし
        {{ stats.undated }} 件と月が不明で年度を決められない
        {{ stats.undetermined }} 件は年度別の集計から外します。
      </p>
    </section>
    <div class="twoCols equal">
      <section v-for="(data, i) in [stats.types, stats.years, stats.grants]" :key="i" class="panel padded">
        <h2>{{ ['種別', '年度', '助成'][i] }}別の件数</h2>
        <p v-if="!Object.keys(data).length">該当する行はありません。</p>
        <div v-for="(n, k) in data" :key="k" class="barRow">
          <span>{{
            i === 0 ? (fields[k]?.title ?? k) : i === 2 ? (ledger.local?.grants?.[k]?.number ?? k) : k
          }}</span>
          <span class="bar"
            ><i :style="{ width: (100 * n) / Math.max(...Object.values(data), 1) + '%' }" /></span
          ><b>{{ n }}</b>
        </div>
      </section>
    </div>
  </div>
</template>
