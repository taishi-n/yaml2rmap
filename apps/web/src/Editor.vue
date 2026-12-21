<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { addDraft, fields, header, keyOf, publicationTypes, type Ledger, type Data } from '../../../index.js'
import FieldEditor from './FieldEditor.vue'
import Icon from './Icon.vue'
import { canEdit, fieldName, initial, title } from './ui.js'
const props = defineProps<{
  ledger: Ledger
  index: number
  saved: Data | undefined
  pending: boolean
  invalidPath: string
}>()
const emit = defineEmits<{
  stage: [x: Ledger]
  apply: []
  reset: []
  select: [i: number]
  create: [x: Ledger]
  jump: [tab: string]
  error: [e: unknown]
}>()
const query = ref(''),
  filter = ref(''),
  addKey = ref(''),
  adding = ref(!props.ledger.records.length),
  newType = ref('published_papers')
const row = computed(() => props.ledger.records[props.index])
const type = computed(() => (row.value ? header(row.value)!.type : ''))
const def = computed(() => fields[type.value])
const body = computed(() => row.value?.merge ?? {})
const embargo = computed(
  () => type.value === 'research_data' && body.value.access_right === 'embargoed access',
)
const draft = computed(() => row.value?.insert?.id === undefined)
function requirement(key: string) {
  if (key === 'access_rights_date' && embargo.value) return '必須'
  if (def.value?.requiredNew.includes(key)) return draft.value ? '必須' : '新規登録時に必須'
  return '任意'
}
const lines = computed(() =>
  props.ledger.records
    .map((r, i) => ({ r, i, t: header(r)!.type, label: title(r) }))
    .filter(
      ({ r, t, label }) =>
        (!filter.value || t === filter.value) &&
        [keyOf(r), fields[t]?.title, label]
          .join(' ')
          .toLowerCase()
          .includes(query.value.trim().toLowerCase()),
    ),
)
const filteredOut = computed(() => !lines.value.some(({ i }) => i === props.index))
function clearFilters() {
  query.value = ''
  filter.value = ''
  nextTick(reveal)
}
// Show missing required inputs without creating empty strings in the ledger.
const requestedField = ref('')
const editable = computed(() => {
  const keys = new Set(Object.keys(body.value))
  if (requestedField.value) keys.add(requestedField.value)
  if (draft.value) for (const k of def.value?.requiredNew ?? []) keys.add(k)
  if (embargo.value) keys.add('access_rights_date')
  return [...keys].filter((k) => canEdit(k, def.value?.properties[k])).sort((a, b) => rank(a) - rank(b))
})
const available = computed(() =>
  Object.entries(def.value?.properties ?? {}).filter(
    ([k, s]) => canEdit(k, s) && !editable.value.includes(k),
  ),
)
function rank(k: string) {
  return requirement(k) !== '任意' ? 0 : k === 'display' ? 1 : k === 'authors' ? 2 : 3
}
const archive = computed(() =>
  Object.keys(body.value).filter(
    (k) =>
      !canEdit(k, def.value?.properties[k]) &&
      !/password|login_id|email|birth_date|nationality|gender/.test(k),
  ),
)
const recordList = ref<HTMLElement>()
const fieldList = ref<HTMLElement>()
const editBar = ref<HTMLElement>()

function revealListRow(event: FocusEvent) {
  const row = event.target
  if (row instanceof HTMLElement && row.matches(':focus-visible')) row.scrollIntoView({ block: 'nearest' })
}

function revealField(field: HTMLElement) {
  if (!editBar.value) return
  const rect = field.getBoundingClientRect()
  // Native focus scrolling cannot see the sticky controls covering the viewport.
  const alert = document.getElementById('ledger-error')
  const top = (alert?.getBoundingClientRect().bottom ?? 0) + 8
  const bottom = Math.min(innerHeight, editBar.value.getBoundingClientRect().top) - 8
  if (rect.top < top || rect.bottom > bottom) {
    const start = Math.max(top, (top + bottom - rect.height) / 2)
    window.scrollBy(0, rect.top - start)
  }
}

function onFieldFocus({ target }: FocusEvent) {
  if (target instanceof HTMLElement && target.matches(':focus-visible')) revealField(target)
}
function focusControl(selector: string) {
  const field = fieldList.value?.querySelector<HTMLElement>(selector)
  if (!field) return
  field.focus({ preventScroll: true })
  // A save shortcut can leave focus on the same field without firing focusin.
  revealField(field)
}
function focusInvalid() {
  focusControl('[aria-invalid="true"]')
}
function focusField(key: string) {
  requestedField.value = key
  focusAdded(key)
}
defineExpose({ focusInvalid, focusField, start })

function reveal() {
  const el = recordList.value?.querySelector<HTMLElement>('.selected')
  if (!el || !recordList.value) return
  const parent = recordList.value,
    rect = el.getBoundingClientRect(),
    bounds = parent.getBoundingClientRect()
  if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
    let top = rect.top
    let previous = el.previousElementSibling
    while (previous && rect.top - previous.getBoundingClientRect().top <= (bounds.height - rect.height) / 2) {
      top = previous.getBoundingClientRect().top
      previous = previous.previousElementSibling
    }
    parent.scrollTop += top - bounds.top
  }
}
onMounted(reveal)
watch(
  () => props.index,
  () => {
    addKey.value = ''
    requestedField.value = ''
    adding.value = false
    reveal()
  },
  { flush: 'post' },
)
function update(b: Data) {
  const records = props.ledger.records.slice()
  records[props.index] = { ...row.value, merge: b }
  emit('stage', { ...props.ledger, records })
}
function change(k: string, value: unknown) {
  update({ ...body.value, [k]: value })
  addKey.value = ''
}
async function focusAdded(path: string) {
  await nextTick()
  focusControl(`[data-field="${CSS.escape(path)}"] :is(input, textarea, select, button)`)
}
function addField() {
  const key = addKey.value
  change(key, initial(def.value!.properties[key]!))
  focusAdded(key)
}
function start() {
  adding.value = true
}
function selectRow(i: number) {
  adding.value = false
  emit('select', i)
}
function create() {
  try {
    const x = addDraft(props.ledger, newType.value)
    query.value = ''
    filter.value = ''
    adding.value = false
    emit('create', x)
  } catch (e) {
    emit('error', e)
  }
}
</script>
<template>
  <div class="editorGrid">
    <aside class="panel listPanel">
      <div class="listHead">
        <div class="spread">
          <h2>
            業績一覧 <small>{{ lines.length }}</small>
          </h2>
          <button class="link" :disabled="pending" @click="start"><Icon name="plus" />新規業績</button>
        </div>
        <label class="search"
          ><Icon name="search" /><input v-model="query" aria-label="業績を検索" placeholder="題名・ID で検索"
        /></label>
        <select v-model="filter" aria-label="種別で絞り込む">
          <option value="">すべての種別</option>
          <option v-for="(s, k) in fields" :key="k" :value="k">{{ s.title }}</option>
        </select>
      </div>
      <div class="recordList" ref="recordList" @focusin="revealListRow">
        <button
          v-for="{ r, i, t, label } in lines"
          :key="i"
          :data-index="i"
          :class="{ selected: i === index && !adding }"
          :aria-current="i === index && !adding"
          @click="selectRow(i)"
        >
          <span class="spread"
            ><span class="typeTag">{{ fields[t]?.title ?? t }}</span
            ><small>{{ header(r)?.id ?? '未登録' }}</small></span
          >
          <strong>{{ label }}</strong>
        </button>
        <p v-if="!lines.length" class="padded">該当する業績がありません。</p>
      </div>
    </aside>
    <section v-if="adding" class="panel padded">
      <h2>新しい業績を追加</h2>
      <p>業績の種別を選んでください。下書きは非公開で作成します。</p>
      <label
        >種別<select v-model="newType">
          <option v-for="[k, s] in Object.entries(fields).slice(1)" :key="k" :value="k">{{ s.title }}</option>
        </select></label
      >
      <div class="inline">
        <button class="primary" @click="create">入力を始める</button
        ><button v-if="row" @click="adding = false">キャンセル</button>
      </div>
    </section>
    <section v-else-if="row" class="panel recordPanel">
      <div v-if="filteredOut" class="filterNotice spread">
        <span role="status">表示中の {{ keyOf(row) || '未登録の業績' }} は検索結果に含まれていません。</span>
        <button class="link" @click="clearFilters">絞り込みを解除</button>
      </div>
      <div class="spread panelHead">
        <div>
          <small>{{ row.local ? '下書き（未登録）' : keyOf(row) || '未登録' }}</small>
          <h2>{{ def?.title ?? type }}</h2>
        </div>
        <div class="inline" v-if="publicationTypes.includes(type) && row.merge">
          <button @click="emit('jump', 'funds')">助成・謝辞</button
          ><button @click="emit('jump', 'review')">Crossref <Icon name="arrow" /></button>
        </div>
      </div>
      <template v-if="def && row.insert && row.merge">
        <p class="fieldHint">
          <template v-if="draft">「必須」は researchmap への新規登録に必要です。</template>
          任意の項目は空欄で構いません。欄を空にして確定すると、編集前の値に戻ります。
        </p>
        <div ref="fieldList" class="fields" @focusin="onFieldFocus">
          <div v-for="k in editable" :key="k" :data-field="k" class="field">
            <div class="fieldKey">
              <div class="fieldLabel">
                <strong>{{ fieldName(k, def.properties[k]!) }}</strong>
                <span :id="'need-' + k" :class="requirement(k) === '任意' ? 'optional' : 'required'">{{
                  requirement(k)
                }}</span>
              </div>
              <small>{{ k }}</small>
            </div>
            <FieldEditor
              :path="k"
              :description="'need-' + k"
              :invalid-path="invalidPath"
              :label="fieldName(k, def.properties[k]!)"
              :spec="def.properties[k]!"
              :value="Object.hasOwn(body, k) ? body[k] : initial(def.properties[k]!)"
              :saved="saved?.[k]"
              @change="change(k, $event)"
              @added="focusAdded"
            />
          </div>
          <div v-if="available.length" class="inline addField">
            <select v-model="addKey" aria-label="追加項目">
              <option value="">追加する項目を選択</option>
              <option v-for="[k, s] in available" :key="k" :value="k">
                {{ fieldName(k, s) }}（{{ requirement(k) }}）
              </option>
            </select>
            <button :disabled="!addKey" @click="addField"><Icon name="plus" />項目を追加</button>
          </div>
          <details v-if="archive.length">
            <summary>保管専用の項目（{{ archive.length }}）</summary>
            <pre>{{ JSON.stringify(Object.fromEntries(archive.map((k) => [k, body[k]])), null, 2) }}</pre>
          </details>
        </div>
        <div ref="editBar" class="editBar spread">
          <small>追加した空欄は保存されません。</small>
          <div class="inline">
            <button :disabled="!pending" @click="emit('reset')">元に戻す</button
            ><button :disabled="!pending" class="primary" @click="emit('apply')">
              <Icon name="check" />編集を確定
            </button>
          </div>
        </div>
      </template>
      <p v-else class="padded">この種別または操作行は復元専用です。</p>
    </section>
  </div>
</template>
