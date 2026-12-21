<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportBibLaTeX, publications, type Language, type Ledger } from '../../../index.js'
import { download, outputName } from './files.js'
import Icon from './Icon.vue'
const props = defineProps<{ ledger: Ledger; work: string }>()
const scope = ref('all'),
  grant = ref(Object.keys(props.ledger.local?.grants ?? {})[0] ?? '')
const selected = ref(props.work),
  language = ref<Language>('en'),
  keywords = ref(false),
  publicOnly = ref(false),
  name = ref(outputName('bib'))
const bib = computed(() => {
  try {
    if ((scope.value === 'one' && !selected.value) || (scope.value === 'grant' && !grant.value))
      throw Error('抽出対象を選択してください。')
    return exportBibLaTeX(props.ledger, {
      language: language.value,
      keywords: keywords.value,
      publicOnly: publicOnly.value,
      ...(scope.value === 'one'
        ? { key: selected.value }
        : scope.value === 'grant'
          ? { grant: grant.value }
          : {}),
    })
  } catch (e) {
    return { text: '', count: 0, warnings: [(e as Error).message] }
  }
})
</script>

<template>
  <div class="twoCols">
    <section class="panel padded">
      <h2>BibLaTeX の出力設定</h2>
      <label
        >対象範囲<select v-model="scope">
          <option value="all">全文献</option>
          <option value="one">文献を指定</option>
          <option value="grant">助成を指定</option>
        </select></label
      >
      <label v-if="scope === 'one'"
        >文献<select v-model="selected">
          <option v-for="w in publications(ledger)" :key="w.key" :value="w.key">
            {{ w.title }} ({{ w.key }})
          </option>
        </select></label
      >
      <label v-if="scope === 'grant'"
        >助成<select v-model="grant">
          <option v-for="(g, k) in ledger.local?.grants" :key="k" :value="k">
            {{ g.program }} {{ g.number }}
          </option>
        </select></label
      >
      <label
        >優先言語<select v-model="language">
          <option value="en">英語</option>
          <option value="ja">日本語</option>
        </select></label
      >
      <label class="inline"><input type="checkbox" v-model="keywords" />助成番号を keywords に含める</label>
      <label class="inline"><input type="checkbox" v-model="publicOnly" />公開用に限定する</label>
      <p>
        {{
          publicOnly
            ? '公開が明示された登録済みかつ出版済みの文献に限定します。'
            : '非公開・未出版も含みます。共有前に公開用に切り替えてください。'
        }}
      </p>
      <label>出力ファイル名<input v-model="name" /></label>
      <button class="primary" :disabled="!bib.text" @click="name = download('bib', name, bib.text)">
        <Icon name="download" />BibLaTeX を保存
      </button>
    </section>
    <section class="panel padded">
      <h2>プレビュー {{ bib.count }} 件</h2>
      <details v-if="bib.warnings.length" :open="!bib.text">
        <summary>確認事項（{{ bib.warnings.length }}）</summary>
        <p v-for="w in bib.warnings" :key="w">{{ w }}</p>
      </details>
      <pre v-if="bib.text">{{ bib.text }}</pre>
      <p v-else>出力できる文献がありません。</p>
    </section>
  </div>
</template>
