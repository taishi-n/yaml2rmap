<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import type { TimelineSettings } from '../../../index.js'
import Icon from './Icon.vue'
import RiverCounts from './RiverCounts.vue'
import { buildRiver, type EditTarget, type ledgerRows, type RiverItem, type RiverGraph } from './river.js'
const props = defineProps<{
  rows: ReturnType<typeof ledgerRows>
  settings: TimelineSettings
  publicOnly: boolean
}>()
defineEmits<{ edit: [target?: EditTarget] }>()
const graph = computed(() => buildRiver(props.rows, props.settings, props.publicOnly))
const media = computed(() => graph.value.series.filter((s) => s.kind !== 'award'))
const awards = computed(() => graph.value.series.find((s) => s.kind === 'award'))
const fiscalNote = computed(() => {
  const { startMonth: m, en } = graph.value
  if (m === 1) return en ? 'Each year runs from January to December.' : '各年は1月から12月までです。'
  if (!en) return `各年度は${m}月から翌年${m - 1}月までです。`
  const month = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' })
  return `Each fiscal year runs from ${month.format(Date.UTC(2000, m - 1))} to ${month.format(Date.UTC(2000, m - 2))}.`
})
const scroll = ref<HTMLElement>()
const earlier = ref(false),
  later = ref(false)
function measure() {
  const el = scroll.value
  if (!el) return
  const left = el.scrollLeft
  const right = el.scrollWidth - el.clientWidth - left
  earlier.value = left > 1
  later.value = right > 1
  el.style.setProperty('--off-left', left + 'px')
  el.style.setProperty('--off-right', right + 'px')
}
function pan(direction: number) {
  const el = scroll.value
  if (!el) return
  const step = el.querySelector('.riverYears > *')!.getBoundingClientRect().width
  el.scrollLeft += direction * step
}
const hint = ref<HTMLElement>()
type Info =
  { item: RiverItem } | { series: RiverGraph['series'][number] } | { value: number } | { yearIndex: number }
const tip = ref<{ info: Info; left: number; top: number }>()
let trigger: HTMLElement | undefined
function dismiss() {
  trigger?.removeAttribute('aria-describedby')
  tip.value = undefined
  trigger = undefined
}
function details(item: RiverItem) {
  const { en, label, firstLabel, otherLabel } = graph.value
  const end = item.end === '9999' ? (en ? 'Present' : '現在') : item.end
  let role = ''
  if (item.lead === false) role = otherLabel + (en ? ' / unspecified' : '・区分未設定')
  else if (item.lead) role = firstLabel
  return {
    title: item.name,
    meta: [item.date + (end ? ' – ' + end : ''), label(item.kind), role].filter(Boolean).join(' · '),
    extra: [item.venue, ...item.stars.map((s) => '★ ' + s)].filter(Boolean).join(' ／ '),
  }
}
const detail = computed(() =>
  tip.value && 'item' in tip.value.info ? details(tip.value.info.item) : undefined,
)
async function show(event: Event, info: Info) {
  dismiss()
  trigger = event.currentTarget as HTMLElement
  if (event.type === 'focus' && trigger.matches(':focus-visible')) {
    trigger.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    measure()
  }
  trigger.setAttribute('aria-describedby', 'river-tip')
  tip.value = { info, left: 0, top: 0 }
  await nextTick()
  positionTip()
}
function positionTip() {
  if (!trigger || !hint.value || !tip.value || !scroll.value) return
  const rect = trigger.getBoundingClientRect(),
    viewport = scroll.value.getBoundingClientRect(),
    box = hint.value.getBoundingClientRect()
  const inPlot = scroll.value.contains(trigger)
  const min = inPlot ? viewport.left : 0
  const max = inPlot ? viewport.right : innerWidth
  if (rect.bottom < 0 || rect.top > innerHeight || rect.right < min || rect.left > max) return dismiss()
  const center = (Math.max(min, rect.left) + Math.min(max, rect.right)) / 2
  const margin = 12,
    gap = 10
  let left = center - box.width / 2
  let top = rect.bottom + gap
  if (rect.top >= box.height + gap + margin) {
    top = rect.top - box.height - gap
  } else if (top + box.height + margin > innerHeight) {
    // A full year's table may only fit to the side of its trigger.
    if (rect.right + gap + box.width + margin <= innerWidth) left = rect.right + gap
    else if (rect.left >= box.width + gap + margin) left = rect.left - box.width - gap
  }
  tip.value.left = Math.max(margin, Math.min(innerWidth - box.width - margin, left))
  tip.value.top = Math.max(margin, Math.min(innerHeight - box.height - margin, top))
}
const events = (info: Info) => ({
  pointerenter: (e: PointerEvent) => {
    if (e.pointerType === 'mouse') show(e, info)
  },
  focus: (e: FocusEvent) => show(e, info),
  click: (e: MouseEvent) => show(e, info),
  pointerleave: (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.currentTarget === trigger) dismiss()
  },
  blur: dismiss,
})
function escape(e: KeyboardEvent) {
  if (e.key === 'Escape') dismiss()
}
onMounted(() => {
  window.addEventListener('scroll', positionTip, true)
  window.addEventListener('pointerdown', dismiss, true)
  window.addEventListener('resize', positionTip)
  window.addEventListener('keydown', escape)
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', positionTip, true)
  window.removeEventListener('pointerdown', dismiss, true)
  window.removeEventListener('resize', positionTip)
  window.removeEventListener('keydown', escape)
})
watch(graph, dismiss)
watch(
  [scroll, () => props.publicOnly, () => graph.value.first, () => graph.value.last],
  (_, __, cleanup) => {
    const el = scroll.value
    if (!el) return
    el.scrollLeft = el.scrollWidth
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    cleanup(() => observer.disconnect())
  },
  { flush: 'post' },
)
function description(item: RiverItem) {
  const { meta, title, extra } = details(item)
  return [item.short, meta, title, extra].filter(Boolean).join(' · ')
}
function portion(months: number) {
  return ((months / (graph.value.columns.length * 12)) * 100).toFixed(6) + '%'
}
</script>
<template>
  <div v-if="graph.error" class="fileError" role="alert">{{ graph.error }}</div>
  <figure
    v-else-if="graph.columns.length"
    class="river"
    aria-label="年表プレビュー"
    :lang="graph.en ? 'en' : 'ja'"
  >
    <figcaption class="spread riverIntro">
      <p class="riverNote" role="status" lang="ja">
        {{
          publicOnly
            ? '公開用 JSONL の対象から、題名と日付のある業績を表示します。'
            : '非公開の業績や下書きも含めて、この端末で表示します。公開範囲は変わりません。'
        }}
      </p>
      <div class="riverRange">
        <small>{{ graph.items.length }}{{ graph.en ? ' records' : ' 件' }}</small>
        <template v-if="earlier || later">
          <button
            :disabled="!earlier"
            :aria-label="graph.en ? 'Earlier years' : '前の年度を表示'"
            @click="pan(-1)"
          >
            <Icon name="arrow" />
          </button>
          <small>{{ graph.first }}–{{ graph.last }}</small>
          <button
            :disabled="!later"
            :aria-label="graph.en ? 'Later years' : '次の年度を表示'"
            @click="pan(1)"
          >
            <Icon name="arrow" />
          </button>
        </template>
      </div>
    </figcaption>
    <div class="riverFrame">
      <div class="riverLegend">
        <div v-if="media.length" class="riverMedia">
          <button v-for="s in media" :key="s.kind" :data-medium="s.kind" v-on="events({ series: s })">
            <i class="riverKey" :style="{ background: graph.color(s.kind) }" aria-hidden="true"></i>
            {{ graph.label(s.kind) }}
          </button>
        </div>
        <div class="riverSymbols">
          <template v-if="graph.byAuthor">
            <button v-on="events({ value: graph.authors.first })">
              <i class="riverKey" aria-hidden="true"></i>{{ graph.firstShort }}
            </button>
            <button v-on="events({ value: graph.authors.other })">
              <i class="riverKey secondary" aria-hidden="true"></i>{{ graph.otherLabel }}
            </button>
          </template>
          <button v-if="awards" v-on="events({ series: awards })">
            <b class="riverBadge" aria-hidden="true">★</b>
            <i v-if="graph.standalone" class="riverMedal" aria-hidden="true"><b class="riverBadge">★</b></i>
            {{ graph.label('award') }}
          </button>
          <p class="riverFiscal">{{ fiscalNote }}</p>
        </div>
      </div>
      <div
        class="riverScroll"
        ref="scroll"
        @scroll="measure"
        tabindex="0"
        role="region"
        :aria-label="graph.en ? 'Career timeline' : '研究業績と経歴の年表'"
      >
        <div class="riverGrid" :style="{ '--years': graph.columns.length }">
          <div class="riverColumns riverLines" aria-hidden="true">
            <i v-for="c in graph.columns" :key="c.year"></i>
          </div>
          <div class="riverAxis"></div>
          <div class="riverColumns riverYears">
            <template v-for="(column, i) in graph.columns" :key="column.year">
              <button
                v-if="graph.series.length"
                :aria-label="column.year + (graph.en ? ' · Annual counts' : ' · 年度別の件数')"
                v-on="events({ yearIndex: i })"
              >
                <strong>{{ column.year }}</strong>
              </button>
              <strong v-else>{{ column.year }}</strong>
            </template>
          </div>
          <template v-if="graph.series.length">
            <h3 class="riverAxis riverOutput">{{ graph.en ? 'Research outputs' : '研究業績' }}</h3>
            <div>
              <div class="riverColumns">
                <div v-for="c in graph.columns" :key="c.year" :data-year="c.year" class="riverStack">
                  <button
                    v-for="bar in c.bars"
                    :key="bar.index"
                    class="riverBar"
                    :class="{ secondary: bar.lead === false, lead: bar.lead === true }"
                    :data-medium="bar.kind"
                    :style="{ '--ink': graph.color(bar.kind) }"
                    :aria-label="description(bar)"
                    v-on="events({ item: bar })"
                  >
                    <b v-if="bar.stars.length" class="riverBadge" aria-hidden="true">★</b>
                  </button>
                </div>
              </div>
              <div v-if="graph.standalone" class="riverColumns riverAwards">
                <div v-for="c in graph.columns" :key="c.year">
                  <button
                    v-for="star in c.stars"
                    :key="star.index"
                    class="riverStar"
                    :aria-label="description(star)"
                    v-on="events({ item: star })"
                  >
                    <i class="riverMedal" aria-hidden="true"><b class="riverBadge">★</b></i>
                  </button>
                </div>
              </div>
            </div>
          </template>
          <template v-for="band in graph.bands" :key="band.kind">
            <h3 class="riverAxis riverSection">{{ graph.label(band.kind) }}</h3>
            <div class="riverTrack" :style="{ '--ink': graph.color(band.kind) }">
              <div class="riverLane" v-for="(lane, i) in band.lanes" :key="i">
                <button
                  v-for="{ item } in lane"
                  :key="item.index"
                  class="riverSpan"
                  :class="{ point: !item.end }"
                  :style="{
                    '--start': portion(item.start - graph.first * 12),
                    '--duration': portion(
                      item.end ? item.until - item.start : Math.min(12, graph.limit - item.start),
                    ),
                  }"
                  :aria-label="description(item)"
                  v-on="events({ item })"
                >
                  <span class="riverSpanLabel">{{ item.short || item.name }}</span>
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
    <div
      v-if="tip"
      id="river-tip"
      ref="hint"
      class="riverTip"
      role="tooltip"
      :class="{ light: !detail }"
      :style="{ left: tip.left + 'px', top: tip.top + 'px' }"
    >
      <template v-if="detail">
        <strong>{{ detail.title }}</strong><span v-if="detail.extra">{{ detail.extra }}</span>
        <span>{{ detail.meta }}</span>
      </template>
      <RiverCounts v-else-if="'yearIndex' in tip.info" :graph="graph" :year-index="tip.info.yearIndex" />
      <template v-else-if="'series' in tip.info">
        <div v-if="tip.info.series.split" class="riverRoleTip">
          <span
            >{{ graph.firstShort }} <b>{{ tip.info.series.total.first }}</b></span
          >
          <span
            >{{ graph.otherLabel }} <b>{{ tip.info.series.total.other }}</b></span
          >
        </div>
        <b v-else>{{ tip.info.series.total.total }}</b>
      </template>
      <b v-else-if="'value' in tip.info">{{ tip.info.value }}</b>
    </div>
    <RiverCounts :graph="graph" />
    <small v-if="graph.yearOnly && graph.startMonth !== 1" class="riverFoot">
      {{ graph.en ? 'Year-only dates use the stated year.' : '年のみの日付は、その年の年度に配置します。' }}
    </small>
  </figure>
  <div v-else class="well riverEmpty">
    <template v-if="publicOnly && !rows.length">
      <strong>公開用の年表に表示できる業績がありません。</strong>
      <p>公開を明示した登録済みの業績が対象です。「台帳全体」で非公開の業績や下書きも確認できます。</p>
    </template>
    <template v-else-if="graph.nextYear">
      <strong>指定した年度までの記録がありません。</strong>
      <p>最終年度を {{ graph.nextYear }} 年度以降に変更してください。</p>
    </template>
    <template v-else>
      <strong>題名と日付のある業績を追加すると、ここに年表が表示されます。</strong>
      <p>論文の場合は、論文タイトルと出版年月日を入力してください。</p>
      <button v-if="!rows.length" @click="$emit('edit')">業績を入力</button>
    </template>
  </div>
  <details v-if="graph.skipped.length" class="riverMissing">
    <summary>表示できなかった業績 {{ graph.skipped.length }} 件</summary>
    <div class="scrollList">
      <div v-for="s in graph.skipped" :key="s.index" class="spread">
        <div>
          <strong>{{ s.name }}</strong>
          <small>{{ s.reason }}</small>
        </div>
        <button class="link" :aria-label="s.name + 'を編集'" @click="$emit('edit', s)">編集する</button>
      </div>
    </div>
  </details>
</template>
