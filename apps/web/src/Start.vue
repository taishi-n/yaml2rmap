<script setup lang="ts">
import { ref } from 'vue'
import Icon from './Icon.vue'
const emit = defineEmits<{ open: []; sample: []; blank: []; drop: [file?: File] }>()
const over = ref(false)
function drop(event: DragEvent) {
  over.value = false
  emit('drop', event.dataTransfer?.files[0])
}
</script>
<template>
  <main class="start">
    <div class="startTitle">
      <h1>研究業績台帳を開く</h1>
      <p>researchmap から取り込んだ業績を編集し、YAML ファイルに保存できます。</p>
    </div>
    <div class="startGrid">
      <section class="panel uploadCard">
        <div
          class="drop"
          :class="{ over }"
          @dragover.prevent="over = true"
          @dragleave="over = false"
          @drop.prevent="drop"
        >
          <div class="uploadIcon"><Icon name="upload" /></div>
          <h2>ここにファイルをドロップ</h2>
          <p>researchmap の一括 JSON または保存した YAML</p>
          <button class="primary large" @click="$emit('open')"><Icon name="open" />ファイルを選択</button>
        </div>
        <div class="blankLine">
          <span>手元にファイルがない場合</span
          ><button class="link" @click="$emit('blank')"><Icon name="plus" />空の台帳を作成</button>
        </div>
      </section>
      <section class="sampleCard">
        <svg class="art" aria-hidden="true" viewBox="0 0 300 155">
          <defs>
            <pattern id="grid" width="13" height="13" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.2" fill="#90bfb3" />
            </pattern>
          </defs>
          <rect x="16" y="14" width="257" height="123" rx="27" fill="url(#grid)" />
          <g transform="translate(52 44) rotate(-10)">
            <rect width="114" height="100" rx="6" fill="#8dbfaf" stroke="#1b5c57" stroke-width="2" />
            <path d="M16 1v98" stroke="#295a59" stroke-width="2" />
            <rect x="27" y="14" width="66" height="10" rx="2" fill="#e3f2e9" />
          </g>
          <g transform="translate(124 12) rotate(7)">
            <rect width="100" height="123" rx="5" fill="#185753" />
            <rect
              x="-4"
              y="-4"
              width="100"
              height="123"
              rx="5"
              fill="#fffef6"
              stroke="#185753"
              stroke-width="2"
            />
            <path d="M10 14h54M10 23h32" stroke="#185753" stroke-width="5" />
            <path d="M10 37h73M10 44h64M10 51h69M10 99h72M10 106h45" stroke="#adc8bf" stroke-width="3" />
            <path d="M15 84V72m14 12V63m14 21V67m14 17V56m14 28V61" stroke="#328c7d" stroke-width="9" />
            <path d="M73-4v24l7-5 7 5V-4" fill="#eb9c54" />
          </g>
          <circle cx="221" cy="108" r="22" fill="#ffdb9e" stroke="#185753" stroke-width="2" />
          <path d="m211 108 7 7 13-15" stroke="#185753" stroke-width="4" fill="none" stroke-linecap="round" />
        </svg>
        <h2>初めてお使いの方へ</h2>
        <p>見本の台帳で、業績の編集や年表の表示、書誌の照合を試せます。</p>
        <button class="sampleBtn large" @click="$emit('sample')">見本で試す<Icon name="arrow" /></button>
      </section>
    </div>
    <section class="intro">
      <h2>台帳でできること</h2>
      <div class="steps">
        <div>
          <Icon name="convert" />
          <h3>researchmap と交換</h3>
          <p>一括 JSON を読み込み、変更した項目を差分として書き出せます。</p>
        </div>
        <div>
          <Icon name="review" />
          <h3>書誌と謝辞を確認</h3>
          <p>Crossref と書誌を照合し、助成番号の記載や確認履歴を管理できます。</p>
        </div>
        <div>
          <Icon name="bib" />
          <h3>業績を再利用</h3>
          <p>台帳の年表を表示し、助成別の BibLaTeX や公開用の年表データを作成できます。</p>
        </div>
      </div>
    </section>
  </main>
</template>
