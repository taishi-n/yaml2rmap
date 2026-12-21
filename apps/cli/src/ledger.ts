import { migrateLedger, parseMappings, parseResearchmap, refreshLedger } from '../../../index.js'
import { read } from './files.js'
import { ledgerCommand, load, optError, withOutput, type Cli } from './cli.js'

export function registerLedgerCommands({ command, json, inform, save }: Cli) {
  withOutput(command.command('import <file>').description('一括JSONLを台帳に取り込む'), 'ledger.yaml').action(
    async (file: string, o) => {
      const original = parseResearchmap(await read(file))
      const { ledger } = migrateLedger(original)
      await save(o.output, ledger, [file])
      inform(ledger.records.length + ' 件を取り込みました。')
    },
  )
  ledgerCommand(command, 'validate', '台帳の文法，型，業務規則を検査').action(async (path: string) => {
    const x = await load(path)
    inform(x.records.length + ' 件を検証しました。', { count: x.records.length })
  })
  ledgerCommand(command, 'migrate', '仮IDを移行，または再取得したJSONLに文献設定を引き継ぐ', 'migrated.yaml')
    .option('--dry-run', '件数と対応を表示して保存しない')
    .option('--refresh <file>', '再取得した本人の一括JSONL')
    .option('--map <pairs...>', '手動の対応 元種別/ID=先種別/ID')
    .action(async (path: string, o) => {
      const x = await load(path)
      if (o.map && !o.refresh) optError('--map は --refresh と一緒に指定してください。')
      const manual = parseMappings(o.map ?? [])
      const { ledger, ...report } = o.refresh
        ? refreshLedger(x, parseResearchmap(await read(o.refresh)), manual)
        : migrateLedger(x)
      inform(
        `${report.from} → ${report.to} 行数 ${report.oldCount} → ${report.newCount}，助成 ${report.grants}，文献設定 ${report.publications}，関連 ${report.links}，履歴 ${report.events} 件`,
        report,
      )
      if (!json) for (const m of report.mapping) inform(`${m.from} → ${m.to} (${m.by})`)
      if (!o.dryRun) await save(o.output, ledger, o.refresh ? [path, o.refresh] : [path])
    })
}
