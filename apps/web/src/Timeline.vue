<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  copyLedger,
  excludeReasons,
  projectPublic,
  dict,
  type Ledger,
  type TimelineSettings,
} from '../../../index.js'
import { describeError, title } from './ui.js'
import { download, outputName } from './files.js'
import Icon from './Icon.vue'
import RiverChart from './RiverChart.vue'
import { isPeriod, ledgerRows, publicRows, type EditTarget } from './river.js'
const props = defineProps<{ ledger: Ledger; pending: boolean }>()
const emit = defineEmits<{ stage: [x: Ledger]; apply: []; edit: [target?: EditTarget] }>()
const publicOnly = ref(false)
const localRows = computed(() => ledgerRows(props.ledger))
const preview = computed(() => {
  try {
    const projection = projectPublic(props.ledger)
    return { ...projection, rows: publicRows(projection), error: '' }
  } catch (e) {
    return { rows: [], keys: [], jsonl: '', excluded: [], error: describeError(e) }
  }
})
const name = ref(outputName('timeline')),
  confirmed = ref(false)
watch([preview, publicOnly], () => {
  confirmed.value = false
})
const awards = computed(() => localRows.value.filter((v) => v.key && v.row.insert!.type === 'awards'))
const bars = computed(() =>
  localRows.value.filter((v) => v.key && v.row.insert!.type !== 'awards' && !isPeriod(v.row)),
)
const spans = computed(() => localRows.value.filter((v) => v.key && isPeriod(v.row)))
const saved = props.ledger.local?.sracc ?? {}
const settings = ref<TimelineSettings>({
  language: saved.language ?? 'ja',
  startMonth: saved.startMonth ?? 4,
  firstAuthor: saved.firstAuthor ?? 'lead',
  splitPapers: saved.splitPapers ?? true,
})
const end = ref<number | string>(saved.lastYear ?? '')
const links = ref({ ...saved.awards })
const labels = ref(
  Object.fromEntries(
    spans.value.map(({ key }) => {
      const s = dict(saved.shortLabels?.[key])
      return [key, { label: typeof s.label === 'string' ? s.label : '', public: s.public === true }]
    }),
  ),
)
const options = computed(() => {
  const s: TimelineSettings = {
    ...saved,
    ...settings.value,
    awards: { ...links.value },
    shortLabels: { ...saved.shortLabels },
  }
  for (const [k, v] of Object.entries(labels.value)) {
    if (v.label.trim()) s.shortLabels![k] = { ...v }
    else delete s.shortLabels![k]
  }
  if (end.value !== '') s.lastYear = Number(end.value)
  else delete s.lastYear
  return s
})
watch(options, (s) => {
  const y = copyLedger(props.ledger)
  const local = (y.local ??= {})
  local.sracc = s
  emit('stage', y)
})
</script>
<template>
  <div class="stack">
    <section class="panel padded timelineCard">
      <div class="spread">
        <h2>年表プレビュー</h2>
        <div class="riverScope" role="group" aria-label="年表の表示範囲">
          <button :aria-pressed="!publicOnly" @click="publicOnly = false">台帳全体</button>
          <button :aria-pressed="publicOnly" @click="publicOnly = true">公開用のみ</button>
        </div>
      </div>
      <p v-if="publicOnly && preview.error" class="fileError">{{ preview.error }}</p>
      <RiverChart
        v-else
        :rows="publicOnly ? preview.rows : localRows"
        :settings="options"
        :public-only="publicOnly"
        @edit="emit('edit', $event)"
      />
    </section>
    <div class="twoCols wideLeft">
      <section class="panel padded">
        <h2>公開用 JSONL {{ preview.keys.length }} 件</h2>
        <p>
          年表の表示範囲にかかわらず、公開を明示した登録済みの業績だけを出力します。題名や日付がない業績もファイルには含まれます。
        </p>
        <div v-if="preview.rows.length" class="scrollList">
          <details v-for="{ key, row } in preview.rows" :key="key">
            <summary>
              {{ title(row) }} <small>{{ key }}</small>
            </summary>
            <pre>{{ JSON.stringify(row, null, 2) }}</pre>
          </details>
        </div>
        <p v-if="preview.error" class="fileError">{{ preview.error }}</p>
        <p v-else-if="!preview.keys.length">公開用に出力できる業績がありません。</p>
        <template v-else>
          <label class="inline"
            ><input type="checkbox" v-model="confirmed" />ID と公開予定の内容を確認しました</label
          >
          <div class="inline">
            <input v-model="name" aria-label="年表ファイル名" /><button
              class="primary"
              :disabled="!confirmed"
              @click="name = download('timeline', name, preview.jsonl)"
            >
              <Icon name="download" />年表用JSONLを出力
            </button>
          </div>
        </template>
        <details v-if="preview.excluded.length">
          <summary>出力対象外 {{ preview.excluded.length }} 件</summary>
          <p v-for="e in preview.excluded" :key="e.index">
            {{ e.index + 1 }} 件目 {{ e.key }} {{ excludeReasons[e.reason] }}
          </p>
        </details>
      </section>
      <section class="panel padded">
        <h2>年表の設定</h2>
        <p>
          設定はプレビューにすぐ反映されます。YAML に保存すると、次回も同じ設定で表示できます。公開用 JSONL
          には入りません。
        </p>
        <label
          >表示言語<select v-model="settings.language">
            <option value="ja">日本語</option>
            <option value="en">英語</option>
          </select></label
        >
        <div class="row2">
          <label
            >年度開始月<select v-model="settings.startMonth">
              <option v-for="i in 12" :key="i" :value="i">{{ i }} 月</option>
            </select></label
          >
          <label>最終年度<input type="number" min="1" max="9999" v-model="end" placeholder="自動" /></label>
        </div>
        <label class="inline"
          ><input type="checkbox" v-model="settings.splitPapers" />論文誌と国際会議を分ける</label
        >
        <label
          >筆頭著者の判定<select v-model="settings.firstAuthor">
            <option value="lead">筆頭のみ</option>
            <option value="lead-or-corresponding">筆頭または責任著者</option>
            <option value="none">区分しない</option>
          </select></label
        >
        <details v-if="!publicOnly && awards.length">
          <summary>受賞と業績の関連付け</summary>
          <label v-for="a in awards" :key="a.key"
            >{{ title(a.row) }}の対象<select v-model="links[a.key]">
              <option value="">独立した星</option>
              <option v-for="b in bars" :key="b.key" :value="b.key">{{ title(b.row) }}</option>
            </select></label
          >
        </details>
        <details v-if="!publicOnly && spans.length">
          <summary>期間の略称</summary>
          <p>許可した略称だけを「公開用のみ」と CLI の年表で使用します。</p>
          <div v-for="p in spans" :key="p.key">
            <label
              >{{ title(p.row) }}の略称<input
                v-model="labels[p.key]!.label"
                @input="labels[p.key]!.public = false" /></label
            ><label class="inline"
              ><input type="checkbox" v-model="labels[p.key]!.public" />この略称の公開を許可</label
            >
          </div>
        </details>
        <button :disabled="!pending" @click="emit('apply')">年表設定を確定</button>
      </section>
    </div>
  </div>
</template>
