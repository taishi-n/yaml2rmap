<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  acknowledgementDraft,
  acknowledgementStatus,
  bibTypes,
  forGrant,
  grantFromProject,
  prepareGrant,
  programs,
  workAt,
  type Grant,
  type Ledger,
  type Publication,
} from '../../../index.js'
import { title } from './ui.js'
import Icon from './Icon.vue'
const props = defineProps<{ ledger: Ledger; work: string; pending: boolean }>()
const emit = defineEmits<{
  stage: [x: Ledger]
  apply: []
  reset: []
  select: [k: string]
  error: [e: unknown]
  register: [g: Grant]
}>()
const grants = computed(() => props.ledger.local?.grants ?? {})
const meta = computed(() => (props.work ? workAt(props.ledger, props.work).meta : {}))
const selected = computed(() => (meta.value.funds ?? []).map((k) => grants.value[k]!).filter(Boolean))
const projects = computed(() =>
  props.ledger.records
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.insert?.type === 'research_projects' && r.merge),
)
const grant = ref<Grant>({ program: 'JSPS KAKENHI', number: '' }),
  project = ref(''),
  expanded = ref(false)
function transfer() {
  const r = props.ledger.records[Number(project.value)]
  grant.value = project.value && r ? grantFromProject(r) : { program: 'JSPS KAKENHI', number: '' }
}
function register() {
  try {
    emit('register', prepareGrant(grants.value, grant.value))
    expanded.value = false
    project.value = ''
    transfer()
  } catch (e) {
    emit('error', e)
  }
}
function change(k: keyof Publication, v: unknown) {
  const x = props.ledger
  const data = { ...meta.value }
  if (v === '') delete data[k]
  else data[k] = v
  emit('stage', {
    ...x,
    local: { ...x.local, publications: { ...x.local?.publications, [props.work]: data } },
  })
}
function toggle(k: string) {
  const ids = meta.value.funds ?? []
  change('funds', ids.includes(k) ? ids.filter((id) => id !== k) : [...ids, k])
}
function value(e: Event) {
  return (e.target as HTMLInputElement).value
}
</script>
<template>
  <div class="twoCols">
    <section class="panel padded">
      <div class="spread">
        <h2>助成台帳</h2>
        <button class="link" :disabled="pending" @click="expanded = !expanded">
          <Icon name="plus" />助成を登録
        </button>
      </div>
      <div v-if="expanded" class="well">
        <label
          >研究課題から転記<select v-model="project" @change="transfer">
            <option value="">手入力</option>
            <option v-for="{ r, i } in projects" :key="i" :value="String(i)">{{ title(r) }}</option>
          </select></label
        >
        <p v-if="project">
          課題業績ID {{ grant.project_id || '未登録' }} ／ 課題番号 {{ grant.grant_number || 'なし' }} ／
          体系的番号 {{ grant.national_grant_number || 'なし' }}
        </p>
        <label
          >制度名<input v-model="grant.program" list="programs" placeholder="制度名を選択または入力"
        /></label>
        <datalist id="programs"><option v-for="p in programs" :key="p" :value="p" /></datalist>
        <label>助成番号<input v-model="grant.number" placeholder="JP00X00000" /></label>
        <p>制度の推定と番号の整形だけを行います。採択通知の制度名と番号を確認してください。</p>
        <button class="primary" :disabled="pending" @click="register">登録する</button>
      </div>
      <p>番号を開くと、関連する文献を確認できます。</p>
      <details v-for="(g, k) in grants" :key="k">
        <summary>{{ g.program }} {{ g.number }}（{{ forGrant(ledger, String(k)).length }}件）</summary>
        <small>助成ID {{ k }} 課題業績ID {{ g.project_id ?? 'なし' }}</small>
        <div v-for="w in forGrant(ledger, String(k))" :key="w.key">
          <button class="link" @click="emit('select', w.key)">{{ w.title }}</button>
          <span class="tag">{{ acknowledgementStatus(g, w.meta.acknowledgement) }}</span>
        </div>
      </details>
    </section>
    <section v-if="work" class="panel padded">
      <h2>文献の設定</h2>
      <div class="row2">
        <label
          >出版状況<select :value="meta.status || 'unknown'" @change="change('status', value($event))">
            <option value="unknown">未確認</option>
            <option value="published">出版済み</option>
            <option value="unpublished">未出版</option>
          </select></label
        >
        <label
          >固定引用キー<input
            :value="meta.citekey"
            placeholder="Sample2025"
            @input="change('citekey', value($event))"
        /></label>
      </div>
      <h3>関連する助成</h3>
      <p v-if="!Object.keys(grants).length">「助成を登録」で追加してください。</p>
      <label v-for="(g, k) in grants" :key="k" class="inline">
        <input type="checkbox" :checked="meta.funds?.includes(String(k))" @change="toggle(String(k))" />{{
          g.program
        }}
        {{ g.number }}
        <span v-if="meta.funds?.includes(String(k))" class="tag">{{
          acknowledgementStatus(g, meta.acknowledgement)
        }}</span>
      </label>
      <div v-if="selected.length" class="well">
        <h3>謝辞の文案</h3>
        <p>{{ acknowledgementDraft(selected).ja }}</p>
        <p lang="en">{{ acknowledgementDraft(selected).en }}</p>
      </div>
      <label
        >掲載版の謝辞原文<textarea
          rows="4"
          :value="meta.acknowledgement"
          placeholder="掲載版の原文を貼り付けてください"
          @input="change('acknowledgement', value($event))"
        />
      </label>
      <small>番号の文字列を検査します。助成の事実や謝辞の適否は原文と手引きで確認してください。</small>
      <details>
        <summary>BibLaTeX の補正</summary>
        <label
          >文献種別<select :value="meta.entry_type || ''" @change="change('entry_type', value($event))">
            <option value="">自動選択</option>
            <option v-for="t in bibTypes" :key="t">{{ t }}</option>
          </select></label
        >
        <label>掲載先<input :value="meta.container" @input="change('container', value($event))" /></label>
        <label
          >編者（1行1名）<textarea
            :value="meta.editors?.join('\n')"
            @input="change('editors', value($event).split('\n'))"
          />
        </label>
        <small>書籍の一章（incollection）では編者を指定してください。</small>
        <label
          >記事番号<input :value="meta.article_number" @input="change('article_number', value($event))"
        /></label>
        <label
          >プレプリントの arXiv ID<input :value="meta.preprint" @input="change('preprint', value($event))"
        /></label>
        <label
          >団体著者名（1行1件）<textarea
            :value="meta.literal_authors?.join('\n')"
            @input="change('literal_authors', value($event).split('\n'))"
          />
        </label>
      </details>
      <div class="inline">
        <button class="primary" :disabled="!pending" @click="emit('apply')">文献設定を確定</button
        ><button :disabled="!pending" @click="emit('reset')">元に戻す</button>
      </div>
    </section>
  </div>
</template>
