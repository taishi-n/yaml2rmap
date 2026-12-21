import { Command } from 'commander'
import manifest from '../../../package.json' with { type: 'json' }
import { read, output } from './files.js'
import { assertValid, fail, readLedger, writeLedger, type Diagnostic, type Ledger } from '../../../index.js'

export const optError = (s: string): never => fail('USAGE', s)
export const withOutput = (cmd: Command, name: string) => cmd.option('-o, --output <file>', '出力先', name)

export function ledgerCommand(parent: Command, name: string, description: string, outputName?: string) {
  const cmd = parent.command(name).description(description).argument('[ledger]', 'YAML台帳', 'ledger.yaml')
  return outputName === undefined ? cmd : withOutput(cmd, outputName)
}

export async function load(path: string) {
  const x = readLedger(await read(path))
  assertValid(x)
  return x
}

export type Cli = ReturnType<typeof createCli>

export function createCli() {
  const command = new Command()
    .name('yaml2rmap')
    .version(manifest.version, '-V, --version', 'バージョンを表示')
    .description(
      '研究業績のYAML台帳と researchmap V2 一括JSONの相互変換。researchmap および JST の非公式ツール。',
    )
    .option('--json', '診断をJSON Linesで標準エラーに出力')
    .option('--force', '検証後に出力先を置換（移行元や比較原本は保護）')
    .helpOption('-h, --help', '使い方を表示')
    .helpCommand('help [command]', 'コマンドの説明')
    .exitOverride()
    .configureOutput({
      writeErr: () => {},
      writeOut: (s) =>
        process.stdout.write(
          s
            .replace(/Usage:/g, '使い方')
            .replace(/Commands:/g, 'コマンド')
            .replace(/Options:/g, 'オプション')
            .replace(/Arguments:/g, '引数'),
        ),
    })
    .addHelpText(
      'afterAll',
      '\n入力はUTF-8。台帳の既定名は ledger.yaml。入出力に - を指定すると標準入出力を使います。\n終了コード  0 成功  1 入出力エラー  2 引数エラー  3 検証失敗  4 照合失敗または中断',
    )
  const json = process.argv.includes('--json')
  const print = (s: unknown) => console.log(typeof s === 'string' ? s : JSON.stringify(s, null, json ? 0 : 2))
  const inform = (message: string, info: unknown = {}) =>
    console.error(json ? JSON.stringify({ message, info }) : message)
  function diagnose(d: Diagnostic) {
    console.error(
      json
        ? JSON.stringify(d)
        : [d.code, d.line ? d.line + '行目' : '', d.id, d.path, d.message].filter(Boolean).join(' '),
    )
  }
  const write = (path: string, text: string, protect: string[] = []) =>
    output(path, text, !!command.opts().force, protect)
  async function save(path: string, x: Ledger, protect: string[] = []) {
    assertValid(x)
    await write(path, writeLedger(x), protect)
  }
  return { command, json, print, inform, diagnose, write, save }
}
