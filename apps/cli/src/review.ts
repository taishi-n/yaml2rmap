import { checkCrossref, publications, readJson, reviewDifference, workAt } from '../../../index.js'
import { reviewRows } from '../../../packages/core/src/history.js'
import { read } from './files.js'
import { ledgerCommand, load, optError, type Cli } from './cli.js'

export function registerReviewCommands({ command, json, inform, diagnose, save, print }: Cli) {
  const check = command.command('check').description('外部書誌と照合する')
  ledgerCommand(check, 'crossref', '指定DOIのみを Crossref に送信。--offline では通信しない', 'checked.yaml')
    .option('--published', '出版済みで単一のDOIを持つ文献を一括照合')
    .option('--key <type/id>', '文献を1件指定')
    .option('--offline <files...>', '保存済み応答JSONを指定')
    .action(async (path: string, o) => {
      if (!!o.key === !!o.published) optError('--key または --published を指定してください。')
      const x = await load(path)
      const responses = o.offline
        ? await Promise.all((o.offline as string[]).map(async (f) => readJson(await read(f))))
        : undefined
      const controller = new AbortController(),
        cancel = () => controller.abort()
      process.once('SIGINT', cancel)
      try {
        const r = await checkCrossref(x, {
          key: o.key,
          published: o.published,
          signal: controller.signal,
          ...(responses ? { responses } : {}),
        })
        for (const d of r.diagnostics) diagnose(d)
        if (r.success) await save(o.output, r.ledger, o.offline ?? [])
        inform('照合成功 ' + r.success + ' 件。', { success: r.success })
        if (r.diagnostics.length) process.exitCode = 4
      } finally {
        process.off('SIGINT', cancel)
      }
    })
  ledgerCommand(command, 'review', '確認状況を一覧，または確認を記録，取消', 'reviewed.yaml')
    .option('--pending', '未確認の差異だけを一覧')
    .option('--values', '台帳と取得値の比較内容を標準出力に表示')
    .option('--history', '日時，操作，項目，理由の履歴を表示')
    .option('--key <type/id>', '文献ID')
    .option('--field <field>', '比較項目ID')
    .option('--accept', '現在の差異を確認済みにする')
    .option('--undo', '確認を取り消す')
    .option('--note <note>', '理由')
    .action(async (path: string, o) => {
      const x = await load(path)
      if (
        (o.history && (o.pending || o.values)) ||
        ((o.accept || o.undo) && (o.history || o.pending || o.values))
      )
        optError('履歴，一覧，確認・取消のうち1つを指定してください。')
      if (o.accept || o.undo) {
        if (!o.key || !o.field || (o.accept && o.undo))
          optError('--key と --field，および --accept か --undo が必要です。')
        await save(o.output, reviewDifference(x, o.key, o.field, { undo: o.undo, note: o.note }))
        return
      }
      const works = o.key ? [workAt(x, o.key)] : publications(x)
      if (o.history) {
        const events = works
          .flatMap((w) =>
            (w.meta.crossref?.history ?? [])
              .filter((e) => !o.field || o.field === e.field)
              .map(({ at, action, field, note }) => ({ key: w.key, at, action, field, note: note ?? '' })),
          )
          .sort((a, b) => a.at.localeCompare(b.at))
        print(events)
        return
      }
      const rows = works.flatMap((w) => {
        const audit = w.meta.crossref
        return reviewRows(audit, o.pending)
          .filter(({ field }) => !o.field || o.field === field)
          .map(({ field, pair, state }) => ({
            key: w.key,
            field,
            state,
            ...(o.values
              ? {
                  local: pair.left,
                  crossref: pair.right,
                  checkedAt: audit?.last?.at,
                  source: audit?.last?.source,
                }
              : {}),
          }))
      })
      print(
        json || o.values
          ? rows
          : rows.map((r) => [r.key, r.field, r.state].join('\t')).join('\n') ||
              '該当する比較項目はありません。',
      )
    })
}
