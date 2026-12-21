import { Option } from 'commander'
import {
  acknowledgementDraft,
  acknowledgementStatus,
  bibTypes,
  copyLedger,
  forGrant,
  grantFromProject,
  grantNumber,
  keyOf,
  prepareGrant,
  publications,
  reconcileLedger,
  selectedGrants,
  settings,
  unsafeKey,
  workAt,
} from '../../../index.js'
import { read } from './files.js'
import { ledgerCommand, load, optError, type Cli } from './cli.js'

export function registerPublicationCommands({ command, print, save }: Cli) {
  const grant = command.command('grant').description('助成台帳と謝辞を管理')
  ledgerCommand(grant, 'list', '助成別の文献IDと番号の記載状況を表示')
    .option('--grant <id>', '助成IDまたは番号')
    .option('--key <type/id>', '文献IDを指定し文案も表示')
    .action(async (path: string, o) => {
      const x = await load(path)
      const works = o.key ? [workAt(x, o.key)] : o.grant ? forGrant(x, o.grant) : publications(x)
      print(
        works.map((w) => {
          const grants = selectedGrants(x, w)
          return {
            key: w.key,
            grants: grants.map(({ key, grant }) => ({
              key,
              number: grantNumber(grant),
              status: acknowledgementStatus(grant, w.meta.acknowledgement),
            })),
            ...(o.key ? { draft: acknowledgementDraft(grants.map((g) => g.grant)) } : {}),
          }
        }),
      )
    })
  ledgerCommand(grant, 'add', '手入力または研究課題から助成を登録', 'funded.yaml')
    .requiredOption('--id <id>', '台帳内の助成ID')
    .option('--project <type/id>', '転記元の研究課題')
    .option('--program <program>', '制度名')
    .option('--number <number>', '助成番号')
    .action(async (path: string, o) => {
      const x = await load(path),
        y = copyLedger(x),
        grants = ((y.local ??= {}).grants ??= {})
      if (unsafeKey(o.id) || !/^[\w.-]+$/.test(o.id) || Object.hasOwn(grants, o.id))
        optError('未使用の英数字の助成IDを指定してください。')
      const r = o.project ? x.records.find((r) => keyOf(r) === o.project) : undefined
      if (o.project && !r) optError('指定の研究課題がありません。')
      const g = r ? grantFromProject(r) : { program: '', number: '' }
      if (o.program) g.program = o.program
      if (o.number) g.number = o.number
      grants[o.id] = prepareGrant(grants, g)
      await save(o.output, reconcileLedger(y, x))
    })
  ledgerCommand(command, 'publication', '文献の助成，謝辞，出版状況，書誌の補正を指定', 'edited.yaml')
    .requiredOption('--key <type/id>', '文献ID')
    .option('--funds <ids>', '関連する助成IDをコンマ区切りで全件指定')
    .option('--ack <file>', '掲載版の謝辞をUTF-8ファイルから読込')
    .option('--citekey <key>', '固定引用キー')
    .addOption(new Option('--entry-type <type>', 'BibLaTeX の文献種別').choices(bibTypes))
    .option('--editor <names...>', '編者名を掲載順に指定')
    .addOption(new Option('--status <value>', '出版状況').choices(['published', 'unpublished', 'unknown']))
    .action(async (path: string, o) => {
      const x = await load(path),
        y = copyLedger(x),
        p = settings(y, workAt(y, o.key).key)
      if (o.funds !== undefined) p.funds = o.funds.split(',').filter(Boolean)
      if (o.ack) p.acknowledgement = await read(o.ack)
      if (o.citekey) p.citekey = o.citekey
      if (o.entryType) p.entry_type = o.entryType
      if (o.editor) p.editors = o.editor
      if (o.status) p.status = o.status
      await save(o.output, reconcileLedger(y, x), o.ack ? [o.ack] : [])
    })
}
