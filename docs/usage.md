# CLI とライブラリの使い方

ブラウザだけで作業する場合は[初回の操作](quickstart.md)を参照してください．
以下の例は，Node.js 24 以上で `npm install yaml2rmap` を実行したプロジェクトで使えます．
ソースをビルドしたディレクトリでは `./node_modules/.bin/yaml2rmap` を `./dist/cli.js` に置き換えます．

## ファイルの入出力

| コマンド | 入力 | 既定の出力 |
| --- | --- | --- |
| `import` | 本人の一括 JSONL | `ledger.yaml` |
| `validate` | 台帳 | 診断 |
| `migrate` | 旧台帳，必要に応じて再取得した JSONL | `migrated.yaml` |
| `grant add` / `publication` | 台帳 | `funded.yaml` / `edited.yaml` |
| `grant list` / `summary` | 台帳 | 標準出力 |
| `check crossref` | 台帳，必要に応じて保存した応答 | `checked.yaml` |
| `review` | 台帳 | 一覧は標準出力，確認と取消は `reviewed.yaml` |
| `export researchmap` | 台帳，差分には比較元の JSONL も必要 | 標準出力 |
| `export biblatex` | 台帳 | `publications.bib` |
| `export sracc` / `timeline` | 台帳 | `timeline.jsonl` / `timeline.html` |
| `gui` | 同梱した HTML | 既定のブラウザで開く |

台帳名を省略すると `ledger.yaml` を読みます．
文字コードは UTF-8 です．
`-o` で出力名を指定でき，ファイル名 `-` は標準入力または標準出力を表します．
一度の実行で複数の入力を標準入力から読むことはできません．
`gui --path` で HTML の場所を確認でき，`gui -o yaml2rmap.html` でコピーを作れます．

既存の保存先は保護されます．
`--force` を付けたときだけ，検証後に同じディレクトリの一時ファイルから置き換えます．
移行元と比較原本は `--force` を付けても置き換えられません．
シェルのリダイレクトではシェル側で既存ファイルを上書きすることがあるため，`-o` を推奨します．

診断は標準エラー出力に送ります．
`--json` では1行に1件の JSON を出力します．
エラーには `severity`，`code`，`id`，`path`，`line`，`message` があり，特定できない ID や行番号は `null` です．
`line` は入力ファイルで対象レコードが始まる行を1から数えた値です．
コメントと空行も数えます．
たとえば，配布 ZIP の `example.yaml` の8件目の論文で，DOI のパスは `/records/7/merge/identifiers/doi` です．
パスの配列添字は0から数えます．
新しく追加した業績など，入力行がないレコードには台帳内の1始まりの通し番号を使います．
診断には ID や件数が出るため，手元で扱ってください．

| 終了コード | 意味 |
| --- | --- |
| 0 | 成功．差分が0件でも成功 |
| 1 | 入出力の失敗 |
| 2 | 引数の誤り |
| 3 | 検証失敗，競合，出力先の重複など |
| 4 | 照合失敗または中断．成功した文献がある場合はその分を保存 |

## 台帳の編集と更新候補

`records` の順序を維持して保存します．
同じ ID を対象とする複数の更新行も，それぞれの操作とコメントを保持して保存できます．
Web 版で著者の順序を変えると，氏名を同時に修正した場合にも，矢印で移動した著者に元のコメントが付きます．
取得した業績のキーは `種別/業績ID` です．
会員IDは新規業績の登録先となる研究者を表します．
業績を下書きする時点では会員IDを省略できます．
新規差分の作成時に，基本情報の `insert.id`，取得データの `rm:user_id`，以前の `insert.user_id` などから本人を特定します．
ID が分からない場合は Web 版の「登録先の研究者」で入力するか，YAML の `local.member_id` に `'R000000001'` のように本人の会員IDを指定してください．
台帳と比較元で複数の会員IDが見つかると，差分の出力を停止します．
新規登録の差分では各 `insert.user_id` に同じ会員IDが入り，既存業績の更新では `update.id` に業績IDが入ります．
日付は `'2025'`，`'2025-02'`，`'2025-02-16'` のように元の精度で記載します．
先頭がゼロの ID，年，文字列の巻号，数字だけのマッピングキーは引用符で囲みます．
YAML 1.2 の単一文書を使い，タグ，エイリアス，結合キー，重複キー，精度を保てない数値は使えません．

`local` には個人用の情報を保存します．
次は架空の例です．既存の `local` に同じキーを重ねないでください．

```yaml
local:
  grants:
    demo1: {program: JSPS KAKENHI, number: JP00X00000}
    demo2: {program: JST CREST, number: JPMJXX0000}
  publications:
    published_papers/10007:
      funds: [demo1, demo2]
      status: published
      citekey: Sample2025
      entry_type: inproceedings
      acknowledgement: 'This work was supported by JSPS KAKENHI Grant Number JP00X00000.'
```

```sh
./node_modules/.bin/yaml2rmap import researchmap.json -o ledger.yaml
./node_modules/.bin/yaml2rmap validate ledger.yaml --json
./node_modules/.bin/yaml2rmap export researchmap ledger.yaml --archive -o archive.json
./node_modules/.bin/yaml2rmap export researchmap ledger.yaml --diff --base researchmap.json -o changes.json
```

- **保管用の復元**では，`local` と未登録行の `local.uuid` を除き，元の各行の操作と本文を出力します．元の JSON 値と配列の順序が復元の基準です．
- **更新候補**では，取得時と同じ種別と ID を持つ行から，変更した最上位項目だけを `update` と `doc` に書きます．査読だけを外すと，本文は `{"referee":false}` になります．配列や言語別の値は最上位項目全体が変更対象です．
- **新規業績**は `insert` と `merge` で出力します．公開範囲の既定値は `closed` です．Web 版の「新規業績」または API の `addDraft` で UUID を作成できます．新規業績だけを扱う場合は空の JSONL を比較元に指定できます．
- **出力を止める場合**には，比較元なし，ID の不一致，行の削除，空値での消去，配列の短縮，入れ子のキーの消失，未知項目・取得専用項目・添付情報・アカウント情報の変更，10,000,000 バイト超過などがあります．既存の `update`，`force`，`similar_merge`，`delete` は保管専用です．

ID 付きの取得データを取り込むと，`local.base_sha256` に並び順や空白によらない照合値を記録します．
この値がない旧台帳では，比較元の取り違えをすべて検出できません．
他の場所で編集した可能性があれば，再取得した内容と元の書誌を確認してください．
台帳の検証に合格しても，送信用の必須条件を満たすとは限りません．
`--diff` が表示する ID と変更項目を見て，ファイルの内容を確認してから，本人が公式画面で操作します．

### 識別子の検査

更新候補に `identifiers` が含まれると，その中のすべての値が検査対象になります．
元の台帳や保管用の復元では，値を自動で修正しません．
たとえば，ISSN に誤りがある論文でも，査読の有無だけを更新することはできます．
同じ論文の DOI を更新するときは `identifiers` 全体を出力するため，ISSN も確認してください．

| 項目 | 新規登録・更新候補の条件 |
| --- | --- |
| `issn`，`e_issn` | `0317-8471`，`03178471` などの8桁．末尾は数字または X，x．空白，`/`，`,`，`\|` で区切った場合も各番号のチェックディジットを検査 |
| `isbn` | 10桁，または 978，979 で始まる13桁．チェックディジットを検査．`0-306-40615-2` のようなハイフンや桁の間の空白に対応 |
| `asin`，`ean` | 書籍等出版物の半角英数字 |

形式の検査では，その番号が実際に発行されたか，対象の出版物に対応するかは分かりません．

研究分野を新規登録するときや分類番号を変更するときは，大分類 `discipline_number` に半角の A と数字3桁，小分類 `item_number` に半角の A と数字5桁を指定します．
出力時に確認するのは番号の書式です．
分類の組み合わせは公式のコード表で確認してください．

## 旧データの移行と再取得

```sh
./node_modules/.bin/yaml2rmap migrate old.yaml --dry-run
./node_modules/.bin/yaml2rmap migrate old.yaml -o migrated.yaml
./node_modules/.bin/yaml2rmap migrate migrated.yaml --refresh fresh.json --dry-run
./node_modules/.bin/yaml2rmap migrate migrated.yaml --refresh fresh.json -o refreshed.yaml
```

`rm-yaml/1` の未登録行では，`local.draft_ids` のキーが0始まりの位置です．
旧版の時点で取り違えがないことを確認してから移行します．
既存の UUID はそのまま使い，UUID がない行には新たに割り当てます．
新しい UUID は試行ごとに異なります．
移行後は `rm-yaml/2` の各未登録行の `local.uuid` と，`local.publications` の `種別/draft-UUID` が対応します．
年表の受賞と対象業績，期間の略称，助成の研究課題が旧仮IDを参照していれば，同じ対応表で付け替えます．
未登録行のない旧台帳は版を変えずに使えます．
UUID の重複や対応しない旧仮IDがあると移行を止めます．
台帳を外部で並べ替える場合は先に移行を完了してください．

再取得には同じ会員と判定できる原本が必要です．
本人の基本情報と，対応する業績を含めて取得してください．
個人用の設定の有無にかかわらず，すべての業績を新しい原本と1件ずつ対応させます．
同じ種別で ID が一致する行を優先し，一致する ID がなければ両側で一意な単一 DOI を使います．
同じ ID で DOI が異なる場合や，行が見つからない場合，候補が複数ある場合は移行を止めます．
同一の業績と確認できた場合に限り，次の形式で対応を指定します．

```sh
./node_modules/.bin/yaml2rmap migrate migrated.yaml --refresh fresh.json \
  --map published_papers/10007=published_papers/90007 --dry-run
```

対応を確認したら `--dry-run` を外し，`-o refreshed.yaml` を指定します．
異なる会員や種別の結合，複数行の同じ移行先への割り当てはできません．
操作の `insert.id` と本文の `rm:id` が矛盾すると，手動対応の指定にかかわらず，移行と差分の作成が止まります．
文献の助成，引用キー，履歴，年表の受賞や略称の関連を引き継ぎます．
書誌は再取得した内容に置き換わります．
未反映の書誌編集，独自キーのメモと業績との対応，旧 ID を含む自由記述は元の YAML と比較してください．
復旧には移行前の YAML とその比較元の JSONL を使います．

## 助成，謝辞，出版状況

```sh
./node_modules/.bin/yaml2rmap grant add ledger.yaml --id demo1 \
  --program 'JSPS KAKENHI' --number 00X00000 -o funded.yaml
./node_modules/.bin/yaml2rmap grant add funded.yaml --id demo2 \
  --project research_projects/10014 --program 'JST CREST' --number JPMJXX0000 -o grants.yaml
./node_modules/.bin/yaml2rmap publication grants.yaml --key published_papers/10007 \
  --funds demo1,demo2 --status published --citekey Sample2025 -o papers.yaml
./node_modules/.bin/yaml2rmap grant list papers.yaml --key published_papers/10007
./node_modules/.bin/yaml2rmap grant list papers.yaml --grant JP00X00000
```

- `local.grants` のキーは台帳内の管理用 ID です．`project_id` は researchmap 上の研究課題の業績 ID で，謝辞に記す助成番号とは異なります．
- `--project` で課題を指定すると，体系的番号 `national_grant_number`，課題番号 `grant_number` の順で候補を転記します．明示した `--program` と `--number` が優先されます．
- `--funds` は関連する助成 ID の全件をコンマ区切りで指定します．各文献には複数の助成を，各助成には複数の文献を登録できます．`--status` は `published`，`unpublished`，`unknown` から選びます．
- `grant list --key` の `draft` は和英の謝辞文案です．掲載版の謝辞原文は `publication --ack 原文.txt` で別途登録します．`acknowledgement` が空なら「未確認」，番号があれば「記載あり」，見つからなければ「番号を確認」です．

`JSPS KAKENHI`，`MEXT KAKENHI`，`JST CREST`，`JST PRESTO`，`JST ACT-X` では全角英数字や英字の大小を整え，科研費なら省略された JP を補い，JP と英数字8文字の形式を確認します．
その他の制度には制度名と番号を直接入力できます．
Web 版と `grant add` は，制度名の前後の空白を除き，番号を整えたうえで，同じ制度と番号の組み合わせを重複登録しないようにします．
たとえば，見本の `JSPS KAKENHI` に `00x00000` を追加すると，登録済みの `JP00X00000` と一致するため `DUPLICATE_GRANT` になります．
既存の台帳で同じ番号に複数の助成が対応する場合は，`--grant` に台帳の管理用 ID を指定してください．
管理用 ID と他の助成の番号が同じ場合は，管理用 ID を優先します．
同じ制度の同じ助成番号は謝辞の文案に1回だけ記載し，BibLaTeX の `keywords` でも同じ番号をまとめます．
制度名の推定，番号の形式や一致は，採択や助成の適用を証明しません．
提出先と採択通知を確認し，[JSPS の案内](https://www.jsps.go.jp/j-grantsinaid/16_rule/syaji.html)，[CREST](https://www.jst.go.jp/kisoken/crest/manual/guide_crest.pdf)，[さきがけ](https://www.jst.go.jp/kisoken/presto/manual/prestomanual.pdf)，[ACT-X](https://www.jst.go.jp/kisoken/act-x/manual/guide_act-x.pdf) の該当年度の手引きに合わせて文案を調整してください．

## Crossref の照合と差異の確認

```sh
./node_modules/.bin/yaml2rmap check crossref papers.yaml --key published_papers/10007 \
  --offline crossref-demo.json -o checked.yaml
./node_modules/.bin/yaml2rmap review checked.yaml --pending
./node_modules/.bin/yaml2rmap review checked.yaml --pending --values
./node_modules/.bin/yaml2rmap review checked.yaml --key published_papers/10007 \
  --field title --accept --note '掲載時の略記を確認' -o reviewed.yaml
./node_modules/.bin/yaml2rmap review reviewed.yaml --key published_papers/10007 \
  --field title --undo -o undone.yaml
./node_modules/.bin/yaml2rmap review undone.yaml --history --key published_papers/10007
```

`review` の通常の一覧には ID と確認状態を表示します．
`--values` を付けると台帳と前回取得時の値，取得日時と取得元が，`--history` では日時，操作，項目と理由が標準出力に表示されます．
表示内容には個人用の記録が含まれるため，共有ログに残さないでください．
`--offline` に保存済みの応答 JSON を1件以上指定すると，ファイルにない DOI も含めて通信しません．
1ファイルにつき1件の REST API 応答または `message` の内容を指定します．
`--offline` を外したときは対象 DOI を URL に含めて [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) に GET します．
オンライン照合では接続先に IP アドレスなど通常の接続情報も伝わります．
`--key` では未出版を除く単一 DOI の文献，`--published` では明示的に `published` とした単一 DOI の文献が対象です．
一括照会は同一 DOI をまとめ，直列で行います．
[レート制限](https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/)の応答ヘッダーを参照し，429，サーバー側エラー，通信失敗では原則として2回まで再試行します．
タイムアウトは1回15秒で，Ctrl+C で中断できます．
404，形式エラー，DOI の不一致などで失敗した場合，その文献の前回成功時の結果と確認を保持します．

| 比較項目 ID | 判定 |
| --- | --- |
| `doi` | DOI の URL や `doi:` を除き，小文字にそろえる |
| `title`，`container` | 日英いずれかの表記と，取得した先頭の題名・掲載先を比較 |
| `authors` | 日英いずれかの著者列で人数と順序を比較．姓名の前後を許容 |
| `year` | オンライン版，冊子版，発行年などの候補のいずれかと一致 |
| `volume`，`issue` | 巻と号を個別に比較 |
| `pages` | 頁範囲の空白やダッシュをそろえて比較．記事番号も候補 |
| `grant:管理ID` | 各助成番号を相手側の全候補の集合と比較．記号や JP 接頭辞の違いを許容 |

題名・掲載先・著者などでは Unicode の NFKC 正規化，英字の小文字化，タグ・空白・記号の除去などを行います．
翻訳，略誌名の展開，イニシャルからの姓名の推測はしません．
助成番号の未収録だけで謝辞漏れとは判断できません．

`local.publications` 内の `crossref` に，成功回数 `checks`，最終取得時の情報 `last`，前回の台帳値 `local`，現在の比較表 `current`，有効な確認 `reviews`，UTC の履歴 `history` を保存します．
値の許容規則とは別に，確認時の両側の値と現在の値を比較します．
差異が残る項目の値が変わると「再確認」，一致すると「一致」，欠落すると「照合できず」になります．
DOI を変更すると旧判定を停止します．
元の DOI に戻しても以前の確認は自動復活しません．
索引の更新時刻だけの変化は確認に影響しません．
確認理由は任意です．
Web 版で確認理由の入力中に応答を読み直すと，比較する値が変わった項目の入力だけが消えます．
オンライン照合，ファイル読込，見本を取得元として区別します．

台帳を開くと前回取得した情報と比較します．
最新情報の取得には明示的な再照合が必要です．
外部編集は保存済みの比較値がある項目についてのみ検出でき，履歴を残すには読込後に YAML を保存します．
照合で書誌そのものを更新することはありません．

## BibLaTeX

```sh
./node_modules/.bin/yaml2rmap export biblatex papers.yaml --grant demo1 --keywords -o grant.bib
./node_modules/.bin/yaml2rmap export biblatex papers.yaml --key published_papers/10007 --language ja -o one.bib
./node_modules/.bin/yaml2rmap export biblatex papers.yaml --public -o public.bib
```

`--key` と `--grant` はどちらか一方を指定します．
省略すると論文，MISC，書籍等出版物の全件が対象です．
通常は非公開，未登録，未出版も含みます．
`--public` では `insert.id` があり，`display: disclosed` と `status: published` を明示した文献に限定し，個人設定でプレプリントに指定したものを除きます．
`--keywords` の指定時だけ助成番号を含めます．
掲載版の謝辞原文，確認理由，履歴は含めません．

| 出力種別 | 自動選択する条件 | 掲載先など |
| --- | --- | --- |
| `article` | 論文の `scientific_journal`，`research_institution` | `journaltitle` |
| `inproceedings` | 論文の `international_conference_proceedings`，`symposium`，`research_society` | `booktitle` |
| `incollection` | 論文の `in_book` | `booktitle` |
| `book` | `report` 以外の書籍等出版物 | `publisher` |
| `thesis` | 論文の `master_thesis`，`doctoral_thesis`，`others`（その他の学位論文） | `institution`，`type` |
| `report` | MISC の `technical_report`，書籍の `report` | `institution`，`type` |
| `misc` | 個人設定のプレプリント，その他の MISC，分類不明の論文 | `howpublished` |

`local.publications` の各文献に `entry_type` を指定すると，表よりも優先します．
`container` で掲載先を補正できます．
書籍の一章（`incollection`）には編者名も必要です．
Web 版では「助成・謝辞」の「BibLaTeX の補正」を開き，「編者」に1行1名で入力します．
CLI では次のように文献種別と編者名を指定できます．

```sh
./node_modules/.bin/yaml2rmap publication ledger.yaml --key published_papers/10007 \
  --entry-type incollection --editor '見本 花子' 'E. Example' -o chapter.yaml
```

編者名は `local.publications` の文献ごとに `editors` の文字列配列として保存し，researchmap の差分には含めません．
編者が未入力の `incollection` には警告を出します．
著者名から編者を推測することはありません．

`citekey` は半角英数字と `_`，`.`，`:`，`-` で指定し，同じ出力内の重複を拒否します．
未指定なら種別と ID を使います．
登録前後で同じ引用キーを使う場合は明示的に固定してください．

優先言語は英語で，`--language ja` では日本語を優先します．
題名などの優先言語の値が未入力か空白だけなら，もう一方の言語を使います．
著者を言語間で合成しません．
名前は登録順を保ち，漢字・仮名を含む人名や団体名は波括弧で囲みます．
必要に応じて `literal_authors` に，分解しない著者の表記を文字列配列で指定します．
題名全体を波括弧で保護し，TeX の特殊文字を処理します．
頁には `pages`，記事番号には `article_number` に対応する `eid` を使います．
DOI，ISBN，ISSN は先頭の値を使います．
ISSN の指定がない場合は eISSN を使います．
ISBN，ISSN の形式またはチェックディジットに誤りがある場合は，該当する番号を `.bib` から除き，Web 版の確認事項と CLI の標準エラー出力で知らせます．
台帳には元の値が残ります．
`article` には `issn` を，`book`，`incollection`，`inproceedings` には `isbn` を出力します．
標準の BibLaTeX でその文献種別に専用の欄がない識別子，出版者，巻号，頁などは `note` にまとめます．
使用するスタイルによっては `note` が参考文献に印字されます．
`preprint` に arXiv ID を指定すると `eprint` と `eprinttype` が付きます．
書誌の `identifiers.arxiv_id` がある出版済み論文にも arXiv ID を併記できます．
[BibLaTeX](https://ctan.org/pkg/biblatex) のスタイルに合わせて警告と出力を確認してください．

## 集計と年表

```sh
./node_modules/.bin/yaml2rmap summary ledger.yaml --start-month 4
./node_modules/.bin/yaml2rmap export sracc ledger.yaml --preview
./node_modules/.bin/yaml2rmap export sracc ledger.yaml -o timeline.jsonl
```

集計は台帳の行を数えます．
操作適用後の公開件数とは異なります．
年度開始月の既定は4月，暦年は1月です．
期間は開始日を使います．
日付のない行を `undated`，年のみで年度を決められない行を `undetermined` として年度別集計から外します．
`unchecked` は未照合または DOI 変更で判定を停止した文献数，`pending` は要確認・再確認の項目数，`unverified` は謝辞未入力または番号の確認が必要な関連の数です．
仮IDの移行を待つ文献は `unmigrated` に数えます．
対応付けが済むまで，この文献の照合や助成に関する件数は集計しません．

### Web 版の年表プレビュー

「年表」を開くと，入力中の変更を確定してから現在の台帳を端末上で描画します．
「台帳全体」では非公開や研究者限定の業績，未登録の下書きも確認できます．
「公開用のみ」では公開用 JSONL の内容を読み取って描画します．
公開用の略称は `public: true` を指定したものに限ります．
表示範囲を切り替えても，研究業績や公開用 JSONL の内容は変わりません．

プレビューの配色と配置は，`sracc-taishi@0.1.0` の標準スタイルと本ツールの種別設定に合わせています．
凡例を選ぶと全期間の件数，年度を選ぶと種別や著者区分ごとの内訳を表示します．
論文の棒の太さと濃淡は「筆頭著者の判定」に従います．
「区分しない」を選ぶと，論文も他の業績と同様に種別ごとの合計を表示します．
受賞を関連付けた業績の棒には星が付き，独立した受賞にはリボン付きの星が付きます．
「年度別の件数」では，関連付けた業績の発表年度にかかわらず受賞年度に数えます．
表の濃淡は，表示中のセルの最大件数を基準にしています．
研究課題や経歴などは期間線で表示します．
終了日がない期間は開始点を示し，`'9999'` は継続中として表示します．
年だけの日付は記載された年度に配置するため，年度別集計とは件数が異なる場合があります．
最終年度の既定値は UTC の現在日が属する年度です．
題名や日付の不足，最終年度より後の日付などは「表示できなかった業績」から確認できます．
題名の優先言語が空白だけのときは，もう一方の言語で表示します．
期間が200年度を超えるときは，日付と最終年度の確認を求めます．

### 公開用のファイル

年表用 JSONL には，日付を持つ18種の `insert` と `merge` のうち，`display: disclosed` が明記された登録済み業績だけを含めます．
本人の基本情報，研究分野，キーワード，未知種別，非公開，研究者限定，公開範囲のない行，未登録行，操作行を除きます．
`insert.id` を優先し，外側の ID がなく未登録を示す UUID や宛先指定のない取得データでは `merge['rm:id']` を補助に使います．
この補助は年表に限ります．
既存の文献を助成や照合履歴と関連付けたり，BibLaTeX に出力したりする場合は，`insert.id` を含む原本を使ってください．
学歴の `cource` は出力コピーでのみ `course` に補完し，期間終了の `'9999'` は継続中として扱います．
研究費金額，メール，著者名の配列，DOI，謝辞，添付情報，`local` などは渡しません．
題名や所属などの自由記述自体に機密情報がないか，公開前にプレビューで確認してください．

CLI や API で公開用の静的 HTML を直接描画するときは，[利用条件](../NOTICE.md)を確認した上で別途 `sracc-taishi` を導入します．
Web 版のプレビューは独自に描画するため，追加のインストールは不要です．

```sh
npm install sracc-taishi@0.1.0
./node_modules/.bin/yaml2rmap timeline ledger.yaml --start-month 4 --last-year 2026 \
  --language ja --first-author lead -o timeline.html
```

`--combined` で論文誌と国際会議をまとめられます．
筆頭著者の区分は `lead`，`lead-or-corresponding`，`none` から選びます．
設定は次の形式で保存できます．CLI の指定が優先されます．

```yaml
local:
  sracc:
    language: ja
    startMonth: 4
    lastYear: 2026
    splitPapers: true
    firstAuthor: lead
    awards:
      awards/10006: published_papers/10007
    shortLabels:
      research_projects/10014: {label: '信号処理', public: true}
```

台帳では `種別/ID`，年表の内部では `種別:ID` を使います．
受賞は指定した対象が表示されるときだけ結び付け，それ以外は独立した星にします．
題名からの推測はしません．
公開用の年表では `public: true` とした略称だけを使います．
この設定は JSONL には含めません．
年表では許可リストによる事前除外と，日付欠損などによる取込側のスキップを区別します．
CLI の `timeline` では最終年度より後に始まる業績も，台帳内の位置，業績キー，理由を添えて報告します．
全件が対象外なら `EMPTY` で終了し，HTML は作成しません．
静的 HTML は CSS と星の文字を内蔵し，外部通信を必要としません．

## ESM API

Node.js 24 以上で `yaml2rmap` を import します．
次は比較元と同じ21区分の見本を使った例です．
ライブラリは結果を文字列で返し，保存先は呼び出し側が決めます．

```ts
import { readFile, writeFile } from 'node:fs/promises'
import {
  parseResearchmap, copyLedger, writeLedger, readLedger, validateLedger,
  buildChanges, serializeResearchmap, exportBibLaTeX,
} from 'yaml2rmap'

const base = parseResearchmap(await readFile('example.json', 'utf8'))
const draft = copyLedger(base)
const paper = draft.records.find(r => r.insert?.type === 'published_papers')
if (!paper?.merge) throw new Error('見本の論文を確認してください')
paper.merge.referee = false
const yaml = writeLedger(draft)
const current = readLedger(yaml)
const errors = validateLedger(current)
if (errors.length) throw new Error(errors[0]?.message)
const changes = buildChanges(current, base)
console.log(changes.summary)
const options = { flag: 'wx', mode: 0o600 }
await writeFile('ledger.yaml', yaml, options)
await writeFile('archive.json', serializeResearchmap(current), options)
await writeFile('papers.bib', exportBibLaTeX(current).text, options)
```

`Ledger`，`Entry`，`Bodies`，`Diagnostic` などの型を同梱しています．
`validateLedger` は診断の配列を返します．
変換を中止した場合は `LedgerError.diagnostics` で詳細を取得できます．
書誌を直接編集する際は，`copyLedger` で入力のコメントや位置の情報を引き継ぎ，確定時に `reconcileLedger(編集後, 編集前, 時計)` で比較履歴を記録します．
`readLedger` は外部編集の検出時に渡された時計を使います．
`migrateLedger` と `addDraft` には UUID 生成関数を指定できます．
`addDraft(x, 'published_papers')` で会員ID未指定の論文を追加し，`writeLedger` で下書きを保存できます．
従来どおり第3引数で会員IDを指定した場合は，その行の `insert.user_id` に記録します．

```ts
import {
  readLedger, comparePublication, recordCheck, reviewDifference, pendingReviews,
} from 'yaml2rmap'
import { readFile } from 'node:fs/promises'

const clock = () => new Date('2026-12-18T00:00:00Z')
const key = 'published_papers/10007'
const x = readLedger(await readFile('example.yaml', 'utf8'), clock)
const response = JSON.parse(await readFile('crossref-demo.json', 'utf8'))
const pairs = comparePublication(x, key, response)
const checked = recordCheck(x, key, response, { clock, source: 'file' })
if (pairs.title?.status === '要確認') {
  const y = reviewDifference(checked, key, 'title', { clock, note: '見本の略記' })
  console.log(pendingReviews(y))
}
```

`checkCrossref` の引数には `fetch`，`clock`，`wait`，`signal`，`timeoutMs`，`retries` を指定できます．
保存した複数の応答を照合するには `checkCrossref(x, { published: true, responses })` を使います．
`responses` を空配列にした場合もネットワークには接続しません．

`projectPublic(x)` は `jsonl`，事前除外した `excluded`，出力行に対応する台帳の1始まりの通し番号 `sourceLines`，業績キー `keys` を返します．
直接描画には `yaml2rmap/sracc` から `renderTimeline` を import します．
`await renderTimeline(x, { startMonth: 4 })` で，`html`，`figure`，`input`，`excluded`，`skipped` を取得できます．
`skipped` は出力の `line` に加えて台帳の `sourceLine` と `key` を持ちます．
最終年度より後の業績には `reason` に `after-last-year` が入ります．
独自の分類は信頼できるプログラムから `groups` の関数で指定できます．
台帳に書かれた関数は評価しません．

ブラウザに動的に組み込む場合は，`const view = await mountTimeline(host, x)` で初期化し，破棄時に `view.dispose()` を呼びます．
同じ要素への再描画でも前のリスナーを解除します．
ホスト側で図のスタイルを用意してください．
上流の標準 CSS は星の表示で外部に接続するため，オフライン用途には本ツールの静的 HTML を使います．
