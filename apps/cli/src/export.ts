import { Option, type Command } from 'commander'
import { renderTimeline } from '../../../sracc.js'
import {
  buildChanges,
  excludeReasons,
  exportBibLaTeX,
  fail,
  parseResearchmap,
  projectPublic,
  serializeResearchmap,
  type Language,
  type TimelineSettings,
} from '../../../index.js'
import { read } from './files.js'
import { ledgerCommand, load, optError, type Cli } from './cli.js'

const lang = (cmd: Command) =>
  cmd.addOption(new Option('--language <lang>', '優先言語').choices(['ja', 'en']))

const skipReasons: Record<string, string> = {
  'after-last-year': '最終年度より後',
  'missing-date': '日付が未入力',
  'missing-title': '題名・名称が未入力',
  'invalid-date': '日付が不正',
  private: '非公開',
  unsupported: '年表の対象外',
  unmatched: '表示する分類に該当しません',
}

export function registerExportCommands({ command, write, inform }: Cli) {
  function reportExclusions(excluded: ReturnType<typeof projectPublic>['excluded']) {
    for (const e of excluded)
      inform(`台帳 ${e.index + 1} 件目 ${e.key} を除外 ${excludeReasons[e.reason]}`, e)
  }
  const exp = command.command('export').description('一括JSON，BibLaTeX，年表用JSONLを出力')
  ledgerCommand(exp, 'researchmap', '保管用の復元または更新候補を出力', '-')
    .option('--archive', '操作行を含む保管用の復元')
    .option('--diff', '差分だけを出力')
    .option('--base <file>', '比較元の一括JSONL')
    .action(async (path: string, o) => {
      const x = await load(path)
      if (!!o.archive === !!o.diff || (o.diff && !o.base) || (o.archive && o.base))
        optError('--archive または --diff --base 原本を指定してください。')
      if (o.archive) {
        await write(o.output, serializeResearchmap(x), [path])
        return
      }
      const result = buildChanges(x, parseResearchmap(await read(o.base)))
      for (const c of result.summary) inform(`${c.operation} ${c.id} ${c.fields.join('，')}`, c)
      inform(result.records.length + ' 件 / ' + result.bytes + ' バイト')
      await write(o.output, result.jsonl, [path, o.base])
    })
  lang(
    ledgerCommand(
      exp,
      'biblatex',
      '論文，MISC，書籍を出力。既定では非公開と未出版を含む',
      'publications.bib',
    ),
  )
    .option('--key <type/id>', '個別抽出')
    .option('--grant <id>', '助成IDまたは番号で抽出')
    .option('--keywords', '助成番号を含める')
    .option('--public', '公開かつ出版済みの登録済み文献に限定')
    .action(async (path: string, o) => {
      const bib = exportBibLaTeX(await load(path), {
        key: o.key,
        grant: o.grant,
        language: o.language,
        keywords: o.keywords,
        publicOnly: o.public,
      })
      for (const w of bib.warnings) inform(w)
      if (!bib.count) fail('EMPTY', '対象の文献がありません。')
      await write(o.output, bib.text, [path])
    })
  ledgerCommand(exp, 'sracc', '年表用JSONLを出力', 'timeline.jsonl')
    .option('--preview', '公開予定のJSONLを標準出力で確認し保存しない')
    .action(async (path: string, o) => {
      const r = projectPublic(await load(path))
      reportExclusions(r.excluded)
      if (!r.jsonl) fail('EMPTY', '年表に出力できる公開業績がありません。')
      await write(o.preview ? '-' : o.output, r.jsonl, [path])
    })
  lang(ledgerCommand(command, 'timeline', '公開年表をHTMLで出力（要 sracc-taishi 0.1.0）', 'timeline.html'))
    .option('--start-month <n>', '年度開始月（暦年は1）')
    .option('--last-year <year>', '最終年度')
    .option('--combined', '論文誌と国際会議をまとめる')
    .addOption(
      new Option('--first-author <mode>', '筆頭著者の判定').choices([
        'lead',
        'none',
        'lead-or-corresponding',
      ]),
    )
    .action(async (path: string, o) => {
      const prefs: TimelineSettings = {}
      if (o.language) prefs.language = o.language as Language
      if (o.startMonth) prefs.startMonth = Number(o.startMonth)
      if (o.lastYear) prefs.lastYear = Number(o.lastYear)
      if (o.combined) prefs.splitPapers = false
      if (o.firstAuthor) prefs.firstAuthor = o.firstAuthor
      const r = await renderTimeline(await load(path), prefs)
      reportExclusions(r.excluded)
      for (const s of r.skipped)
        inform(`年表で除外 ${s.sourceLine} 件目 ${s.key} ${skipReasons[s.reason] ?? s.reason}`, s)
      if (!r.html) fail('EMPTY', '年表に表示できる公開業績がありません。')
      await write(o.output, r.html, [path])
    })
}
