import { CommanderError } from 'commander'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { LedgerError, issue, summarize } from '../../../index.js'
import { createCli, ledgerCommand, load } from './cli.js'
import { read } from './files.js'
import { registerLedgerCommands } from './ledger.js'
import { registerReviewCommands } from './review.js'
import { registerPublicationCommands } from './publications.js'
import { registerExportCommands } from './export.js'

const cli = createCli()
const { command, diagnose, print, write } = cli
registerLedgerCommands(cli)
registerReviewCommands(cli)
ledgerCommand(command, 'summary', '読取専用の台帳集計')
  .option('--start-month <n>', '年度開始月', '4')
  .action(async (path: string, o) => print(summarize(await load(path), Number(o.startMonth))))
registerPublicationCommands(cli)
registerExportCommands(cli)
command
  .command('gui')
  .description('単一HTMLを既定のブラウザで開く')
  .option('--path', 'ファイルの場所だけを表示')
  .option('-o, --output <file>', '単一HTMLをコピー')
  .action(async (o) => {
    const path = fileURLToPath(new URL('./yaml2rmap.html', import.meta.url))
    if (o.output) return write(o.output, await read(path), [path])
    if (o.path) {
      print(path)
      return
    }
    const [app, ...args] =
      process.platform === 'win32'
        ? ['explorer.exe', path]
        : [process.platform === 'darwin' ? 'open' : 'xdg-open', path]
    await promisify(execFile)(app!, args)
  })

try {
  await command.parseAsync(process.argv)
} catch (e) {
  if (e instanceof CommanderError) {
    if (e.exitCode !== 0) {
      diagnose(issue('USAGE', '引数を確認してください。--help で使い方を表示できます。'))
      process.exitCode = 2
    }
  } else if (e instanceof LedgerError) {
    for (const d of e.diagnostics) diagnose(d)
    process.exitCode = e.diagnostics[0]?.code === 'USAGE' ? 2 : 3
  } else {
    diagnose(issue('IO', 'ファイルを読み書きできません。パス，権限，保存先を確認してください。'))
    process.exitCode = 1
  }
}
