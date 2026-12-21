<script setup lang="ts">
import { computed, nextTick, onErrorCaptured, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import {
  LedgerError,
  assertValid,
  copyLedger,
  equal,
  fields,
  keyOf,
  keepItemOrder,
  parseResearchmap,
  pendingReviews,
  publications,
  recordCheck,
  reconcileLedger,
  writeLedger,
  type Grant,
  type Ledger,
} from '../../../index.js'
import Start from './Start.vue'
import Icon from './Icon.vue'
import Editor from './Editor.vue'
import Funds from './Funds.vue'
import Review from './Review.vue'
import Summary from './Summary.vue'
import Bibliography from './Bibliography.vue'
import Convert from './Convert.vue'
import Timeline from './Timeline.vue'
import type { EditTarget } from './river.js'
import { editedFields } from './edit.js'
import { describeError } from './ui.js'
import {
  download,
  fileText,
  outputName,
  pick,
  parseLedgerFile,
  type LedgerDocument,
  type LedgerSource,
} from './files.js'
import { makeSample, sampleVersion, type SampleVersion } from './sample.js'
const tabs = [
  ['edit', '登録・編集'],
  ['convert', '検証・変換'],
  ['stats', '集計'],
  ['funds', '助成・謝辞'],
  ['review', 'Crossref'],
  ['bib', 'BibLaTeX'],
  ['timeline', '年表'],
] as const
const ledger = shallowRef<Ledger>(),
  base = shallowRef<LedgerSource | null>(null),
  stage = shallowRef<Ledger>()
const view = computed(() => stage.value ?? ledger.value!)
const name = ref(outputName('ledger')),
  tab = ref('edit'),
  index = ref(0),
  work = ref(''),
  sample = ref<SampleVersion>(false),
  dirty = ref(false),
  busy = ref(false)
const file = ref<HTMLInputElement>(),
  message = ref(''),
  error = ref(''),
  invalidPath = ref(''),
  epoch = ref(0)
let openRequest = 0
const works = computed(() => (ledger.value ? publications(ledger.value) : []))
const pending = computed(() => (ledger.value ? pendingReviews(ledger.value).length : 0))
const changed = computed(() => dirty.value || !!stage.value)
const currentTitle = computed(() => tabs.find(([key]) => key === tab.value)?.[1])
const navigation = ref<HTMLElement>()
const editor = ref<InstanceType<typeof Editor>>()

function revealTab(target: EventTarget | null) {
  const bar = navigation.value
  if (!bar || !(target instanceof HTMLElement)) return
  const item = target.getBoundingClientRect()
  const bounds = bar.getBoundingClientRect()
  // Keep vertical position when the Crossref count changes far down the page.
  if (item.left < bounds.left) bar.scrollLeft += Math.floor(item.left - bounds.left)
  else if (item.right > bounds.right - 4) bar.scrollLeft += Math.ceil(item.right - bounds.right) + 4
}
function revealCurrentTab() {
  revealTab(navigation.value?.querySelector('[aria-current]') ?? null)
}
watch([tab, pending, epoch], revealCurrentTab, { flush: 'post' })

function report(e: unknown) {
  invalidPath.value = ''
  error.value = describeError(e)
}
onErrorCaptured((e) => {
  report(e)
  return false
})
function beforeLeave(e: BeforeUnloadEvent) {
  if (changed.value || busy.value) {
    e.preventDefault()
    e.returnValue = true
  }
}
function shortcuts(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && ledger.value && !busy.value) {
    e.preventDefault()
    save()
  }
}
onMounted(() => {
  window.addEventListener('beforeunload', beforeLeave)
  window.addEventListener('keydown', shortcuts)
  window.addEventListener('resize', revealCurrentTab)
})
onUnmounted(() => {
  openRequest++
  window.removeEventListener('beforeunload', beforeLeave)
  window.removeEventListener('keydown', shortcuts)
  window.removeEventListener('resize', revealCurrentTab)
})
function discard() {
  return !busy.value && (!changed.value || confirm('未保存の変更を破棄してもよろしいですか？'))
}
function start(doc: LedgerDocument, sourceName = doc.sample ? 'example.json（見本）' : '新規業績のみ') {
  if (doc.migration && !confirm(doc.migration)) return
  assertValid(doc.ledger)
  if (!discard()) return
  openRequest++
  epoch.value++
  ledger.value = doc.ledger
  stage.value = undefined
  base.value = doc.base && { ledger: doc.base, name: doc.base.records.length ? sourceName : '新規業績のみ' }
  sample.value = doc.sample ? 'current' : sampleVersion(doc.ledger)
  tab.value = 'edit'
  dirty.value = !!doc.modified
  const first = works.value[0]
  index.value = sample.value && first ? first.index : 0
  work.value = first?.key ?? ''
  name.value = doc.filename ?? outputName('ledger')
  message.value = ''
  error.value = ''
}
async function open(f?: File) {
  if (!f) return
  const request = ++openRequest
  try {
    const text = await fileText(f)
    if (request === openRequest) start(parseLedgerFile(f.name, text), f.name)
  } catch (e) {
    if (request === openRequest) report(e)
  }
}
function select(i: number) {
  if (!apply()) return
  const record = ledger.value?.records[i]
  if (!record) return
  index.value = i
  const key = keyOf(record)
  if (works.value.some((w) => w.key === key)) work.value = key
}
function choose(k: string) {
  const w = works.value.find((w) => w.key === k)
  if (w) select(w.index)
}
function navigate(next: string) {
  if (!apply()) return revealCurrentTab()
  tab.value = next
  message.value = ''
  error.value = ''
  window.scrollTo(0, 0)
}
function replace(x: Ledger) {
  assertValid(x)
  ledger.value = x
  stage.value = undefined
  dirty.value = true
  error.value = ''
  message.value = '台帳に反映しました。YAML を保存してください。'
  if (!works.value.some((w) => w.key === work.value)) work.value = works.value[0]?.key ?? ''
  if (!x.records[index.value]) index.value = 0
}
function resetStage() {
  stage.value = undefined
  error.value = ''
}
function created(x: Ledger) {
  replace(x)
  select(x.records.length - 1)
  const type = x.records[index.value]!.insert!.type
  const first = fields[type]?.requiredNew[0]
  if (first) nextTick(() => editor.value?.focusField(first))
}
function refreshed(x: Ledger) {
  replace(x)
  name.value = 'refreshed.yaml'
}
function editSelected() {
  choose(work.value)
  navigate('edit')
}
function editFromTimeline(target?: EditTarget) {
  if (!apply()) return
  if (target) select(target.index)
  navigate('edit')
  nextTick(() => {
    if (target) editor.value?.focusField(target.field)
    else editor.value?.start()
  })
}
function apply() {
  if (!stage.value) return true
  try {
    const x = Object.assign(copyLedger(ledger.value!), stage.value)
    const moves = new Map<unknown[], number[]>()
    if (tab.value === 'edit') {
      const saved = ledger.value!.records[index.value]!.merge!
      const row = x.records[index.value]!
      const merge = editedFields(row.merge!, saved, row.insert?.id === undefined, moves)
      if (equal(merge, saved)) {
        resetStage()
        message.value = '入力内容に変更はありません。'
        return true
      }
      x.records = x.records.slice()
      x.records[index.value] = { ...row, merge }
    }
    assertValid(x)
    if (moves.size) keepItemOrder(ledger.value!, x, moves)
    replace(reconcileLedger(x, ledger.value!))
    return true
  } catch (e) {
    report(e)
    if (tab.value === 'edit' && e instanceof LedgerError) {
      const prefix = '/records/' + index.value + '/merge/'
      const field = e.diagnostics.find((d) => d.path.startsWith(prefix))
      if (field) {
        invalidPath.value = field.path.slice(prefix.length)
        nextTick(() => editor.value?.focusInvalid())
      }
    }
    return false
  }
}
function register(g: Grant) {
  const x = copyLedger(ledger.value!)
  const grants = ((x.local ??= {}).grants ??= {})
  grants['g-' + crypto.randomUUID()] = g
  replace(x)
}
function save() {
  try {
    if (!apply() || !ledger.value) return
    assertValid(ledger.value)
    name.value = download('ledger', name.value, writeLedger(ledger.value))
    dirty.value = false
    message.value = 'YAML のダウンロードを開始しました。保存先を確認してください。'
    error.value = ''
  } catch (e) {
    report(e)
  }
}
function reset() {
  if (discard()) {
    openRequest++
    ledger.value = undefined
    stage.value = undefined
    base.value = null
    dirty.value = false
    error.value = ''
    message.value = ''
  }
}
</script>

<template>
  <header>
    <div class="top container">
      <button class="brand" aria-label="yaml2rmap ホーム" :disabled="busy" @click="reset">
        <svg width="34" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M2 22 18 30 34 22v5L18 35 2 27Z" fill="#81d4be" />
          <path d="M2 13 18 21 34 13v5L18 26 2 18Z" fill="#4bb59f" />
          <path d="m2 8 16-8 16 8-16 8Z" fill="#dbfff3" /></svg
        >yaml2rmap
      </button>
      <span class="brandSub">研究業績台帳</span>
      <span class="spacer" />
      <span class="local"><Icon name="lock" />ローカルで動作</span>
      <template v-if="ledger">
        <button class="headButton" :disabled="busy" @click="file?.click()"><Icon name="open" />開く</button>
        <button class="saveButton" :disabled="busy" @click="save"><Icon name="download" />YAML を保存</button>
      </template>
      <input
        ref="file"
        hidden
        type="file"
        accept=".json,.jsonl,.yaml,.yml"
        aria-label="台帳ファイル"
        @change="open(pick($event))"
      />
    </div>
  </header>
  <div v-if="error" id="ledger-error" class="error container spread" role="alert">
    <span id="ledger-error-text">{{ error }}</span><button
      class="link"
      aria-label="エラーを閉じる"
      @click="error = ''"
    >
      <Icon name="close" />
    </button>
  </div>
  <Start
    v-if="!ledger"
    @sample="start(makeSample(recordCheck))"
    @blank="start({ ledger: parseResearchmap(''), base: parseResearchmap('') })"
    @open="file?.click()"
    @drop="open"
  />
  <template v-else>
    <div class="tools">
      <nav ref="navigation" class="container" aria-label="機能" @focusin="revealTab($event.target)">
        <button
          v-for="[k, label] in tabs"
          :key="k"
          :aria-current="tab === k ? 'page' : undefined"
          :disabled="busy"
          @click="navigate(k)"
        >
          <Icon :name="k" />{{ label
          }}<span v-if="k === 'review' && pending" class="count">{{ pending }}</span>
        </button>
      </nav>
    </div>
    <main class="container workArea" :key="epoch">
      <h1 class="visuallyHidden">{{ currentTitle }}（研究業績台帳）</h1>
      <div class="spread filebar">
        <div class="inline">
          <Icon name="file" /><input
            class="filename"
            aria-label="YAML 保存名"
            title="YAML の保存名を変更"
            v-model="name"
            size="16"
          />
          <span v-if="sample" class="tag">{{ sample === 'previous' ? '以前の見本' : '見本' }}</span>
          <span v-if="changed" class="tag warn">{{ stage ? '編集中' : '未保存' }}</span>
          <small>{{ ledger.records.length }} 件</small>
        </div>
        <small role="status">{{
          message ||
          (sample ? '架空のデータです。実際の登録には使わないでください。' : '自動保存はありません。')
        }}</small>
      </div>
      <Editor
        v-if="tab === 'edit'"
        ref="editor"
        :ledger="view"
        :index="index"
        :saved="ledger.records[index]?.merge"
        :invalid-path="error ? invalidPath : ''"
        :pending="!!stage"
        @stage="stage = $event"
        @apply="apply"
        @reset="resetStage"
        @select="select"
        @jump="navigate"
        @create="created"
        @error="report"
      />
      <Convert
        v-else-if="tab === 'convert'"
        :ledger="ledger"
        :base="base"
        :sample="sample === 'current'"
        @base="base = $event"
        @replace="refreshed"
        @destination="replace"
        @clear-error="error = ''"
      />
      <template v-else-if="tab === 'funds' || tab === 'review'">
        <section class="panel workSelect">
          <label class="inline"
            >対象文献<select
              :disabled="busy || !works.length"
              :value="work"
              @change="choose(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="w in works" :key="w.key" :value="w.key">{{ w.title }} ({{ w.key }})</option>
            </select></label
          ><small v-if="!works.length">論文、MISC、書籍を先に追加してください。</small>
        </section>
        <Funds
          v-if="tab === 'funds'"
          :ledger="view"
          :work="work"
          :pending="!!stage"
          @stage="stage = $event"
          @apply="apply"
          @reset="resetStage"
          @select="choose"
          @register="register"
          @error="report"
        />
        <Review
          v-else-if="work"
          :key="work"
          :ledger="ledger"
          :sample="sample"
          :work="work"
          @replace="replace"
          @edit="editSelected"
          @busy="busy = $event"
          @error="report"
        />
      </template>
      <Timeline
        v-else-if="tab === 'timeline'"
        :ledger="ledger"
        :pending="!!stage"
        @stage="stage = $event"
        @apply="apply"
        @edit="editFromTimeline"
      />
      <Summary v-else-if="tab === 'stats'" :ledger="ledger" />
      <Bibliography v-else :ledger="ledger" :work="work" />
    </main>
  </template>
  <footer class="container">
    <span>yaml2rmap | researchmap および JST の非公式ツール</span
    ><span>Crossref のオンライン照合時のみ外部と通信します。</span>
  </footer>
</template>
