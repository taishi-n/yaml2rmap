<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowReactive, shallowRef, watch } from 'vue'
import {
  assertValid,
  buildChanges,
  copyLedger,
  keyOf,
  memberOf,
  parseMappings,
  parseResearchmap,
  refreshLedger,
  serializeResearchmap,
  validateLedger,
  type Changes,
  type Ledger,
} from '../../../index.js'
import { describeError, title } from './ui.js'
import { pick, fileText, download, outputName, type LedgerSource } from './files.js'
import Icon from './Icon.vue'
import { sampleAfterUpdate, sampleBase } from './sample.js'
const props = defineProps<{ ledger: Ledger; base: LedgerSource | null; sample: boolean }>()
const emit = defineEmits<{
  base: [x: LedgerSource | null]
  replace: [x: Ledger]
  destination: [x: Ledger]
  clearError: []
}>()
const errors = computed(() => validateLedger(props.ledger))
const result = shallowRef<Changes>(),
  diffName = ref(outputName('changes')),
  archiveName = ref(outputName('archive'))
const refresh = shallowRef<LedgerSource>(),
  mapping = ref(''),
  checked = ref(false)
const plan = shallowRef<ReturnType<typeof refreshLedger>>()
const entering = ref(false),
  member = ref(''),
  memberInput = ref<HTMLInputElement>(),
  memberError = ref('')
const newRecords = computed(() => props.ledger.records.filter((r) => r.local).length)
const destination = computed(
  () => props.ledger.local?.member_id ?? result.value?.records.find((r) => r.insert)?.insert?.user_id,
)
const methods = { id: 'ID一致', doi: 'DOI一致', manual: '手動', uuid: '未登録' }
watch([refresh, mapping, () => props.ledger], () => {
  plan.value = undefined
})
watch(
  () => [props.base, props.ledger],
  () => {
    result.value = undefined
    checked.value = false
    entering.value = false
    member.value = ''
    memberError.value = ''
  },
)
type Source = 'base' | 'refresh'
const reading = shallowReactive<Partial<Record<Source, File>>>({})
const readError = shallowReactive({ base: '', refresh: '' })
onBeforeUnmount(() => {
  delete reading.base
  delete reading.refresh
})
function setBase(source: LedgerSource | null) {
  delete reading.base
  readError.base = ''
  emit('base', source)
}
async function getFile(e: Event, target: Source) {
  const f = pick(e)
  if (!f) return
  // Invalidate the previous confirmation before any asynchronous file access.
  emit('clearError')
  if (target === 'base') setBase(null)
  else {
    refresh.value = undefined
    mapping.value = ''
    readError.refresh = ''
  }
  reading[target] = f
  try {
    const text = await fileText(f)
    if (reading[target] !== f) return
    const source = { name: f.name, ledger: parseResearchmap(text) }
    if (target === 'base') setBase(source)
    else refresh.value = source
  } catch (e) {
    if (reading[target] === f) readError[target] = f.name + '　' + describeError(e)
  } finally {
    if (reading[target] === f) delete reading[target]
  }
}
function askDestination() {
  result.value = undefined
  checked.value = false
  member.value = props.ledger.local?.member_id ?? ''
  memberError.value = ''
  entering.value = true
  nextTick(() => memberInput.value?.focus())
}
async function setDestination() {
  const id = member.value.trim()
  if (!/^R\d+$/.test(id)) {
    memberError.value = '会員IDは半角の R と数字で入力してください。'
    memberInput.value?.focus()
    return
  }
  const x = copyLedger(props.ledger)
  x.local = { ...x.local, member_id: id }
  try {
    memberOf(x)
    const original = props.base && memberOf(props.base.ledger)
    if (original && original !== id) throw Error('比較元と会員IDが異なります。')
  } catch (e) {
    memberError.value = describeError(e)
    memberInput.value?.focus()
    return
  }
  emit('destination', x)
  await nextTick()
  preview()
}
function preview() {
  if (!props.base) return
  emit('clearError')
  result.value = undefined
  checked.value = false
  if (newRecords.value && !memberOf(props.ledger) && !memberOf(props.base.ledger)) return askDestination()
  result.value = buildChanges(props.ledger, props.base.ledger)
}
function inspectTransfer() {
  if (!refresh.value) return
  emit('clearError')
  plan.value = refreshLedger(props.ledger, refresh.value.ledger, parseMappings(mapping.value.split('\n')))
}
function previewSampleTransfer() {
  delete reading.refresh
  emit('clearError')
  mapping.value = ''
  readError.refresh = ''
  refresh.value = { name: '査読情報を反映した見本', ledger: sampleAfterUpdate() }
  nextTick(inspectTransfer)
}
function transfer() {
  if (!plan.value || !refresh.value) return
  setBase(refresh.value)
  emit('replace', plan.value.ledger)
  refresh.value = undefined
}
function archive() {
  assertValid(props.ledger)
  archiveName.value = download('archive', archiveName.value, serializeResearchmap(props.ledger))
}
</script>
<template>
  <div class="twoCols wideLeft">
    <section class="panel padded">
      <h2>researchmap の更新候補</h2>
      <p>本人の元の一括 JSON と照合します。新規業績は非公開が初期値です。送信は行いません。</p>
      <div class="inline">
        <label class="fileChoice button"
          ><Icon name="open" />比較元の JSON を選択<input
            type="file"
            accept=".json,.jsonl"
            @change="getFile($event, 'base')"
        /></label>
        <button
          v-if="sample && !base && !reading.base"
          class="link"
          @click="setBase({ ledger: sampleBase(), name: 'example.json（見本）' })"
        >
          見本を比較元に指定
        </button>
        <button
          v-if="!base && !reading.base && ledger.records.every((r) => r.insert && !r.insert.id)"
          class="link"
          @click="setBase({ ledger: parseResearchmap(''), name: '新規業績のみ' })"
        >
          新規業績のみ
        </button>
      </div>
      <p v-if="readError.base" role="alert" class="fileError">{{ readError.base }}</p>
      <div class="well spread">
        <span v-if="reading.base" role="status">{{ reading.base.name }} を読込中です</span>
        <span v-else-if="base && !base.ledger.records.length && newRecords"
          >新規業績 {{ newRecords }} 件</span
        >
        <span v-else-if="base"
          >比較元 {{ base.ledger.records.length }} 件<br /><small>{{ base.name }}</small></span
        >
        <span v-else>比較元が必要です</span>
        <button class="primary" :disabled="!base || !!errors.length || entering" @click="preview">
          差分を表示
        </button>
      </div>
      <form v-if="entering" class="well" @submit.prevent="setDestination">
        <h3>登録先の研究者</h3>
        <p id="member-help">
          新規業績 {{ newRecords }} 件の登録先を指定します。ご本人の researchmap 会員IDを入力してください。
          YAML に保存すると、同じ台帳で次回からも使えます。
        </p>
        <label
          >会員ID<input
            ref="memberInput"
            v-model="member"
            placeholder="例）R000000001"
            :aria-invalid="!!memberError"
            :aria-describedby="memberError ? 'member-help member-error' : 'member-help'"
            @input="memberError = ''"
        /></label>
        <p v-if="memberError" id="member-error" role="alert" class="fileError">{{ memberError }}</p>
        <div class="inline">
          <button type="submit" class="primary">この会員IDで差分を表示</button>
          <button type="button" @click="entering = false">キャンセル</button>
        </div>
      </form>
      <div v-else-if="newRecords && destination" class="spread">
        <strong>登録先の研究者 {{ destination }}</strong>
        <button v-if="ledger.local?.member_id" class="link" @click="askDestination">登録先を変更</button>
      </div>
      <template v-if="result">
        <h3>変更 {{ result.records.length }} 件 {{ result.bytes.toLocaleString() }} バイト</h3>
        <p v-if="!result.records.length">変更はありません。</p>
        <template v-else>
          <div v-for="(s, i) in result.summary" :key="i" class="diff">
            <strong>{{ s.operation === 'update' ? '更新' : '新規' }} {{ s.id }}</strong>
            <pre>{{ JSON.stringify(result.records[i], null, 2) }}</pre>
          </div>
          <label class="inline"
            ><input type="checkbox" v-model="checked" />対象ID、公開範囲、配列全体を確認しました</label
          >
          <div class="inline">
            <input aria-label="差分ファイル名" v-model="diffName" /><button
              class="primary"
              :disabled="!checked"
              @click="diffName = download('changes', diffName, result.jsonl)"
            >
              <Icon name="download" />差分JSONを保存
            </button>
          </div>
        </template>
      </template>
    </section>
    <div class="stack">
      <section class="panel padded">
        <h2>台帳の検証</h2>
        <p v-if="!errors.length" class="inline ok">
          <Icon name="check" />{{ ledger.records.length }} 件を検証しました
        </p>
        <p v-for="(d, i) in errors" :key="i">{{ d.line }} 行目 {{ d.path }} {{ d.message }}</p>
        <h3>一括 JSON の復元</h3>
        <p>保管用です。操作行や個人情報を含むことがあります。更新用には差分を使ってください。</p>
        <div class="inline">
          <input v-model="archiveName" aria-label="復元ファイル名" /><button @click="archive">
            復元JSONを保存
          </button>
        </div>
      </section>
      <section class="panel padded">
        <h2>再取得したデータへの移行</h2>
        <p>基本情報を含む新しい一括 JSON を選び、旧台帳の助成、引用キー、確認履歴を引き継ぎます。</p>
        <label class="fileChoice button"
          >新しい一括 JSON を選択<input
            type="file"
            accept=".json,.jsonl"
            @change="getFile($event, 'refresh')"
        /></label>
        <button v-if="sample" class="link" @click="previewSampleTransfer">見本で移行をプレビュー</button>
        <p v-if="readError.refresh" role="alert" class="fileError">{{ readError.refresh }}</p>
        <p v-if="reading.refresh" role="status">{{ reading.refresh.name }} を読込中です</p>
        <template v-if="refresh">
          <p>
            新しい原本 {{ refresh.ledger.records.length }} 件<br /><small>{{ refresh.name }}</small>
          </p>
          <details>
            <summary>業績の対応を手動で指定</summary>
            <p>同一の業績だと確認できた場合だけ、移行元と移行先を指定してください。</p>
            <label
              >1行に1組の対応<textarea
                v-model="mapping"
                placeholder="published_papers/1=published_papers/2"
              />
            </label>
            <details v-for="(x, i) in [ledger, refresh.ledger]" :key="i">
              <summary>{{ i ? '新しい原本' : '元の台帳' }}のIDと題名</summary>
              <div
                class="scrollList"
                role="region"
                tabindex="0"
                :aria-label="(i ? '新しい原本' : '元の台帳') + 'のIDと題名'"
              >
                <p v-for="(r, j) in x.records" :key="j">
                  <code>{{ keyOf(r) }}</code> {{ title(r) }}
                </p>
              </div>
            </details>
          </details>
          <button @click="inspectTransfer">移行内容を確認</button>
          <div v-if="plan" class="well">
            <h3>台帳 {{ plan.oldCount }} 件 → {{ plan.newCount }} 件</h3>
            <p>
              助成 {{ plan.grants }} 件、文献設定 {{ plan.publications }} 件、関連 {{ plan.links }} 件、履歴
              {{ plan.events }} 件
            </p>
            <div class="scrollList" role="region" tabindex="0" aria-label="移行前後の業績の対応">
              <p v-for="m in plan.mapping" :key="m.from">{{ m.from }} → {{ m.to }}（{{ methods[m.by] }}）</p>
            </div>
            <p>
              書誌は新しい原本に置き換わり、未反映の編集は引き継ぎません。元の台帳を保存してから移行してください。
            </p>
            <button class="primary" @click="transfer">対応を確認して移行</button>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>
