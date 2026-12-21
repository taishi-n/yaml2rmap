<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  checkCrossref,
  dois,
  equal,
  publications,
  readJson,
  recordCheck,
  reviewDifference,
  workAt,
  type Ledger,
} from '../../../index.js'
import { beginChecks, reviewRows } from '../../../packages/core/src/history.js'
import { describeDiagnostic, show } from './ui.js'
import { fileText, pick } from './files.js'
import { sampleReference, type SampleVersion } from './sample.js'
import Icon from './Icon.vue'
const props = defineProps<{ ledger: Ledger; work: string; sample: SampleVersion }>()
const emit = defineEmits<{ replace: [x: Ledger]; edit: []; busy: [b: boolean]; error: [e: unknown] }>()
const pending = ref(false),
  all = ref(false),
  reason = ref<Record<string, string>>({}),
  progress = ref(''),
  controller = ref<AbortController>()
const work = computed(() => (props.work ? workAt(props.ledger, props.work) : undefined))
const doi = computed(() => (work.value ? dois(work.value.body) : []))
const demo = computed(() => sampleReference(doi.value))
const audit = computed(() => work.value?.meta.crossref)
watch(audit, (next, previous) => {
  for (const field of Object.keys(reason.value)) {
    if (next?.last?.doi !== previous?.last?.doi || !equal(next?.current[field], previous?.current[field]))
      delete reason.value[field]
  }
})
const rows = computed(() => reviewRows(audit.value, pending.value))
const events = computed(() =>
  publications(props.ledger)
    .filter((w) => all.value || w.key === props.work)
    .flatMap((w) => (w.meta.crossref?.history ?? []).map((e) => ({ ...e, key: w.key })))
    .reverse()
    .sort((a, b) => b.at.localeCompare(a.at)),
)
const actions: Record<string, string> = {
  check: '照合',
  edit: '台帳を編集',
  external: '外部編集',
  crossref: '取得値の変更',
  accept: '確認',
  reopened: '再確認',
  undo: '取消',
}
const sources: Record<string, string> = { api: 'オンライン', file: '応答ファイル', demo: '見本の応答' }
function decide(field: string, undo = false) {
  emit(
    'replace',
    reviewDifference(props.ledger, props.work, field, { note: reason.value[field] ?? '', undo }),
  )
  delete reason.value[field]
}
let responseRequest = 0
onUnmounted(() => responseRequest++)
async function offline(e: Event) {
  const f = pick(e)
  if (!f) return
  const request = ++responseRequest
  const x = props.ledger,
    key = props.work
  const current = () => request === responseRequest && x === props.ledger && key === props.work
  try {
    const text = await fileText(f)
    if (current()) emit('replace', recordCheck(x, key, readJson(text), { source: 'file' }))
  } catch (e) {
    if (current()) emit('error', e)
  }
}
async function offlineBatch(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return
  await check(true, files)
}
function demoBatch() {
  const batch = beginChecks(props.ledger)
  let count = 0
  for (const w of publications(props.ledger)) {
    const response = sampleReference(dois(w.body))
    if (!response || w.meta.status !== 'published') continue
    batch.record(w.key, response, { source: 'demo' })
    count++
  }
  if (count) emit('replace', batch.ledger)
  progress.value = '見本の応答で照合成功 ' + count + ' 件。'
}
async function check(batch: boolean, files?: File[]) {
  if (!files) {
    const text = batch ? '出版済みで単一のDOIを持つ文献すべてのDOI' : doi.value[0]
    if (!confirm(text + ' を Crossref に送信します。接続先にIPアドレスも伝わります。照合しますか？')) return
  }
  responseRequest++
  const abort = new AbortController()
  controller.value = abort
  emit('busy', true)
  progress.value = '照合中…'
  try {
    const responses = files
      ? await Promise.all(files.map(async (f) => readJson(await fileText(f))))
      : undefined
    const r = await checkCrossref(props.ledger, {
      ...(batch ? { published: true } : { key: props.work }),
      ...(responses ? { responses } : {}),
      signal: abort.signal,
      progress: (i, n) => {
        progress.value = `${i} / ${n} 件`
      },
    })
    if (r.success) emit('replace', r.ledger)
    progress.value = `照合成功 ${r.success} 件。` + r.diagnostics.map(describeDiagnostic).join(' ')
  } catch (e) {
    progress.value = ''
    emit('error', e)
  } finally {
    controller.value = undefined
    emit('busy', false)
  }
}
</script>
<template>
  <section class="panel padded">
    <div class="spread">
      <div>
        <h2>Crossref 照合</h2>
        <p>DOI {{ doi.join(' ／ ') || '未入力' }}</p>
      </div>
      <button @click="emit('edit')" :disabled="!!controller"><Icon name="edit" />台帳を修正</button>
    </div>
    <div class="inline reviewActions" v-if="!controller">
      <button
        v-if="demo && work?.meta.status !== 'unpublished'"
        class="primary"
        @click="emit('replace', recordCheck(ledger, props.work, demo, { source: 'demo' }))"
      >
        見本の応答で照合
      </button>
      <button v-if="sample === 'current'" @click="demoBatch">見本の応答で一括照合</button>
      <template v-else-if="!sample">
        <button
          class="primary"
          :disabled="doi.length !== 1 || work?.meta.status === 'unpublished'"
          @click="check(false)"
        >
          この文献を照合
        </button>
        <button @click="check(true)">出版済みを一括照合</button>
      </template>
      <label v-if="work?.meta.status !== 'unpublished'" class="button fileChoice"
        >応答JSONを開く<input type="file" accept=".json" @change="offline"
      /></label>
      <label class="button fileChoice"
        >保存した応答で一括照合<input
          type="file"
          accept=".json,application/json"
          multiple
          @change="offlineBatch"
      /></label>
    </div>
    <button v-else @click="controller?.abort()">照合を中断</button>
    <p role="status" v-if="progress">{{ progress }}</p>
    <p v-if="sample === 'previous'">
      以前の見本の照合には、保存時の ZIP にある crossref-demo.json を「応答JSONを開く」で選んでください。
    </p>
    <p v-else-if="sample">
      見本の DOI と照合結果は架空のものです。照合にはこの端末にある見本の応答を使います。外部に送信しません。
    </p>
    <p v-else>
      送信を確認した場合だけ Crossref に DOI
      を送ります。保存済みの応答を使う場合は通信しません。助成情報の未収録だけでは謝辞の有無は判断できません。
    </p>
    <p v-if="work?.meta.status === 'unpublished'">
      未出版の文献です。出版後に「助成・謝辞」で出版状況を変更してください。
    </p>
    <details>
      <summary>照合の基準と再確認</summary>
      <p>
        題名・掲載先は日英のどちらか、著者は姓名の前後を問わず人数と順序が合うかを確認します。全角・半角や大文字・小文字、句読点などの違いは無視します。イニシャルや略誌名を展開することはありません。
      </p>
      <p>
        出版年はオンライン版または冊子版などのいずれか、助成番号は重複を除いた候補と比べます。確認時と比べて台帳か取得値に変化があり、差異が残る項目だけを再確認します。新しい取得値を調べるには再度照合してください。
      </p>
    </details>
    <div v-if="audit?.last" class="spread well">
      <div>
        <strong>{{
          audit.suspended ? 'DOI 変更のため再照合が必要です' : '前回取得した値と現在の台帳を比較'
        }}</strong><br />
        <small
          >{{ audit.last.at }} ／ {{ sources[audit.last.source] ?? audit.last.source }} ／ 成功
          {{ audit.checks }} 回</small
        >
      </div>
      <label class="inline"><input type="checkbox" v-model="pending" />未確認の差異だけ</label>
    </div>
    <div v-if="rows.length" class="comparison">
      <div class="compareHeading"><b>比較項目</b><b>台帳</b><b>Crossref</b><b>確認状態</b></div>
      <div
        v-for="{ field, pair, state, pending: warn } in rows"
        :key="field"
        class="compareRow"
        :data-field="field"
      >
        <strong>{{ pair.label }}</strong>
        <div><small>台帳</small>{{ pair.left }}</div>
        <div><small>Crossref</small>{{ pair.right }}</div>
        <div>
          <span class="tag" :class="{ warn }">{{ state }}</span>
          <template v-if="pair.status === '要確認' && !controller">
            <template v-if="state === '確認済み'"
              ><p>{{ audit?.reviews[field]?.note }}</p>
              <button class="link" @click="decide(field, true)">確認を取り消す</button></template
            >
            <template v-else
              ><input
                v-model="reason[field]"
                :aria-label="pair.label + 'の確認理由'"
                placeholder="理由（任意）"
              /><button class="link" @click="decide(field)">確認済みにする</button></template
            >
          </template>
        </div>
      </div>
    </div>
    <p v-else-if="pending">該当する差異はありません。</p>
    <div class="spread">
      <h3>照合・修正履歴</h3>
      <label class="inline"><input v-model="all" type="checkbox" />全文献を表示</label>
    </div>
    <p v-if="!events.length">まだ履歴はありません。</p>
    <details v-for="(e, i) in events" :key="i">
      <summary>
        {{ actions[e.action] ?? e.action }} {{ e.field }} {{ e.note }} <small>{{ e.at }} {{ e.key }}</small>
      </summary>
      <p>変更前 {{ show(e.before) }}</p>
      <p>変更後 {{ show(e.after) }}</p>
    </details>
  </section>
</template>
