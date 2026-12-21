<script setup lang="ts">
import { computed, ref } from 'vue'
import { dict, displayOptions, list, object, str, type Field } from '../../../index.js'
import { editItem, moveItem, previousItems } from './edit.js'
import { canEdit, labels, fieldName, iconLabel, initial, show } from './ui.js'
import Icon from './Icon.vue'
const props = defineProps<{
  spec: Field
  value: unknown
  saved: unknown
  label: string
  path: string
  description: string
  invalidPath: string
}>()
const emit = defineEmits<{ change: [value: unknown]; added: [path: string] }>()
const control = computed(() => ({
  'aria-label': props.label,
  'data-path': props.path,
  'aria-describedby':
    props.invalidPath === props.path ? 'ledger-error-text ' + props.description : props.description,
  'aria-invalid': props.invalidPath === props.path ? true : undefined,
}))
const obj = computed(() => dict(props.value)),
  arr = computed(() => list(props.value)),
  previous = computed(() => previousItems(arr.value, props.saved))
const subfields = computed(() => [
  ...new Set([...(props.spec.write?.required ?? []), ...Object.keys(obj.value)]),
])
const available = computed(() =>
  Object.entries(props.spec.properties ?? {}).filter(
    ([k, s]) => !subfields.value.includes(k) && canEdit(k, s),
  ),
)
const choice = ref('')
const options = computed(
  () =>
    props.spec.write?.enum ??
    props.spec.enum ??
    (/(?:^|\/)display_/.test(props.path) ? displayOptions : Object.keys(props.spec['x-options'] ?? {})),
)
function set(k: string, v: unknown) {
  emit('change', { ...obj.value, [k]: v })
  choice.value = ''
}
function add(key: string | number, spec: Field) {
  if (typeof key === 'number') emit('change', editItem(arr.value, key, initial(spec)))
  else set(key, initial(spec))
  emit('added', props.path + '/' + key)
}
function booleanChoice(e: Event) {
  const value = (e.target as HTMLSelectElement).value
  emit('change', value === '' ? '' : value === 'true')
}
</script>
<template>
  <div v-if="value === null" class="inline">
    <code>null</code><button @click="emit('change', initial(spec))">入力する</button>
  </div>
  <div v-else-if="spec.items" class="nested">
    <div v-for="(item, i) in arr" :key="i" :data-field="path + '/' + i" class="listItem">
      <FieldEditor
        :label="label + ' ' + (i + 1)"
        :path="path + '/' + i"
        :description="description"
        :invalid-path="invalidPath"
        :spec="spec.items"
        :value="item"
        :saved="previous[i]"
        @change="emit('change', editItem(arr, i, $event))"
        @added="emit('added', $event)"
      />
      <div v-if="arr.length > 1" class="inline compact">
        <button
          v-if="i"
          v-bind="iconLabel(label + ' ' + (i + 1) + ' を上へ')"
          @click="emit('change', moveItem(arr, saved, i, i - 1))"
        >
          <Icon name="up" />
        </button>
        <button
          v-if="i + 1 < arr.length"
          v-bind="iconLabel(label + ' ' + (i + 1) + ' を下へ')"
          @click="emit('change', moveItem(arr, saved, i, i + 1))"
        >
          <Icon name="down" />
        </button>
      </div>
    </div>
    <button class="link" @click="add(arr.length, spec.items)">＋ {{ label }}を追加</button>
  </div>
  <div v-else-if="spec.properties && object(value)" class="nested">
    <div v-for="k in subfields" :key="k" :data-field="path + '/' + k" class="subfield">
      <span class="subLabel"
        >{{ fieldName(k, spec.properties[k] ?? { type: '' }) }}
        <span v-if="spec.write?.required?.includes(k)" :id="'need-' + path + '/' + k" class="required"
          >この行では必須</span
        >
      </span>
      <FieldEditor
        v-if="canEdit(k, spec.properties[k])"
        :label="label + ' ' + fieldName(k, spec.properties[k]!)"
        :spec="spec.properties[k]!"
        :path="path + '/' + k"
        :description="spec.write?.required?.includes(k) ? 'need-' + path + '/' + k : description"
        :invalid-path="invalidPath"
        :value="Object.hasOwn(obj, k) ? obj[k] : initial(spec.properties[k]!)"
        :saved="dict(saved)[k]"
        @change="set(k, $event)"
        @added="emit('added', $event)"
      />
      <span v-else class="muted">{{ show(obj[k]) }}（保管専用）</span>
    </div>
    <div v-if="available.length > 3" class="inline">
      <select v-model="choice" :aria-label="label + ' の項目'">
        <option value="">追加する項目</option>
        <option v-for="[k, s] in available" :key="k" :value="k">{{ fieldName(k, s) }} ({{ k }})</option>
      </select>
      <button :disabled="!choice" @click="add(choice, spec.properties[choice]!)">追加</button>
    </div>
    <div v-else-if="available.length" class="inline">
      <button v-for="[k, s] in available" :key="k" class="link" @click="add(k, s)">
        ＋ {{ fieldName(k, s) }}
      </button>
    </div>
  </div>
  <select
    v-else-if="spec.type === 'boolean' && typeof saved !== 'boolean'"
    v-bind="control"
    :value="String(value)"
    @change="booleanChoice"
  >
    <option value="">未選択</option>
    <option value="true">はい</option>
    <option value="false">いいえ</option>
  </select>
  <label v-else-if="spec.type === 'boolean'" class="inline"
    ><input
      type="checkbox"
      v-bind="control"
      :checked="value === true"
      @change="emit('change', ($event.target as HTMLInputElement).checked)"
    />{{ value ? 'はい' : 'いいえ' }}</label
  >
  <select
    v-else-if="options.length"
    :value="value"
    v-bind="control"
    @change="emit('change', ($event.target as HTMLSelectElement).value)"
  >
    <option v-if="!saved" value="">未選択</option>
    <option v-if="value && !options.includes(str(value))" :value="value">{{ value }}</option>
    <option v-for="opt in options" :key="opt" :value="opt">
      {{ labels[opt] ?? spec['x-options']?.[opt] ?? opt }}
    </option>
  </select>
  <textarea
    v-else-if="/profile|description|note|title/.test(path) || str(value).includes('\n')"
    rows="2"
    v-bind="control"
    :value="str(value)"
    @input="emit('change', ($event.target as HTMLTextAreaElement).value)"
  />
  <input
    v-else
    v-bind="control"
    :placeholder="spec.pattern ? 'YYYY / YYYY-MM / YYYY-MM-DD' : ''"
    :value="value"
    @input="emit('change', ($event.target as HTMLInputElement).value)"
  />
</template>
