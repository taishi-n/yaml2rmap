# yaml2rmap

yaml2rmap は，研究業績を YAML で管理し，researchmap の一括 JSON を取り込んで更新用の差分を作成するツールです．

researchmap および JST の非公式ツールです．
本人の基本情報と20種の業績を扱います．
正本は手元の `ledger.yaml` です．
Web アプリ，CLI，ライブラリは同じ検証，変換，照合処理を使います．

## ブラウザで試す

[npm の配布ファイル](https://registry.npmjs.org/yaml2rmap/-/yaml2rmap-0.1.0.tgz)を展開し，`package/dist/yaml2rmap.html` をブラウザで開きます．
HTML は単独で動作し，Node.js やアカウントは不要です．
[利用手順](docs/quickstart.md)に見本を使った練習と，本人の業績を扱う手順をまとめています．

1. 「見本で試す」を選び，基本情報と20種の業績を含む架空の台帳を開きます．
2. 「年表」で2017～2026年度の業績，受賞，研究課題，経歴を確認します．「台帳全体」は80件，「公開用のみ」は76件です．
3. 「Crossref」で題名と掲載先の差異を確認し，「見本の応答で一括照合」で16件を照合します．
4. 「検証・変換」で「差分を表示」を押し，論文1件に査読情報を加える更新候補を確認します．
5. 「BibLaTeX」で助成番号 `JP00X00000` を指定し，関連する文献7件を保存します．

この操作に外部通信は不要です．
オンライン照合を明示した場合だけ Crossref に DOI を送ります．
researchmap への自動送信，テレメトリ，クラウド同期はありません．
見本を実際に登録しないでください．

## npm から使う

[Node.js](https://nodejs.org/) 24 以上で [yaml2rmap](https://www.npmjs.com/package/yaml2rmap) を利用できます．
Web 版を開くには次のコマンドを実行します．

```sh
npx yaml2rmap@0.1.0 gui
```

CLI や TypeScript のプロジェクトで使う場合は，プロジェクトにインストールします．

```sh
npm install yaml2rmap
npx yaml2rmap --help
npx yaml2rmap import researchmap.json -o ledger.yaml
npx yaml2rmap validate ledger.yaml
```

`researchmap.json` は本人が researchmap から取得した一括 JSON ファイルです．
年表のプレビューは標準で使えます．
CLI や API から静的な年表 HTML を生成する場合は，別途 `npm install sracc-taishi@0.1.0` を実行してください．

## 取込と更新

researchmap の一括 JSON は UTF-8 で1行1件の **JSONL** です．
取得した本人の元ファイルと編集した台帳を別々に保管します．
`local` には助成，謝辞原文，引用キー，確認履歴などを保存します．
会員IDが未設定でも業績を下書きし，YAML に保存して年表を表示できます．
新規登録の差分を作るときに台帳から本人を特定できなければ，登録先の会員IDを一度入力します．
各出力の用途は次のとおりです．

|出力|内容|確認事項|
|---|---|---|
|YAML 台帳|書誌と個人用情報|非公開で保管．編集中のデータは自動保存されない|
|復元 JSON|入力順の操作と本文|保管用．削除操作，取得専用項目や個人情報を含み得る|
|差分 JSON|既存の部分更新と新規業績|元の JSON が必要．対象IDと変更項目，配列全体を確認|
|BibLaTeX|論文，MISC，書籍|既定では非公開，未出版も対象．公開用には `--public` を指定|
|年表用 JSONL|公開を明示した登録済み業績から許可項目を抽出|タイトル，ID などの公開予定値を確認|

更新候補を本人が公式画面で取り込み，結果を再取得します．
移行前の YAML と JSON は保全し，移行後は別名で保存します．
同じ会員の原本を使い，台帳のすべての業績を種別と ID で対応付けます．
ID が変わった場合は両方の台帳で一意な DOI を補助に使います．
競合があれば停止します．
旧版 `rm-yaml/1` は引き続き読めます．
未登録の行を扱う場合は，行ごとの UUID を持つ `rm-yaml/2` へ移行します．
復旧には直前の YAML を使ってください．
JSON だけでは個人用情報を復旧できません．

## ソースから見本を使って試す

[Node.js](https://nodejs.org/en/about/previous-releases) 24 以上の ESM を使います．
以下はソースのルートで実行する例です．
出力先が存在する場合は別名を選んでください．

```sh
npm ci
npm run build
npm run web:zip
unzip -q artifacts/yaml2rmap-web.zip -d example
./dist/cli.js --help
./dist/cli.js import example/example.json -o ledger.yaml
./dist/cli.js validate ledger.yaml
./dist/cli.js export researchmap ledger.yaml --archive -o archive.json
./dist/cli.js export researchmap example/example.yaml --diff --base example/example.json -o changes.json
./dist/cli.js check crossref example/example.yaml --key published_papers/10007 --offline example/crossref-demo.json -o checked.yaml
./dist/cli.js review checked.yaml --pending
./dist/cli.js review checked.yaml --key published_papers/10007 --field title --accept --note 略記 -o reviewed.yaml
./dist/cli.js review reviewed.yaml --key published_papers/10007 --field title --undo -o undone.yaml
./dist/cli.js export biblatex reviewed.yaml --grant JP00X00000 --keywords -o papers.bib
./dist/cli.js migrate reviewed.yaml --dry-run
./dist/cli.js gui
```

`changes.json` には見本の論文に査読情報を追加する更新候補が1件入ります．
照合には出版済みの設定と助成を追加済みの `example.yaml` を使っています．
`--offline` を外すと実際に DOI を送信します．
[CLI と API の詳細](docs/usage.md)に助成の設定，年表，診断，移行，出力規則を掲載しています．

自分でビルドした配布物を別のプロジェクトで試す場合は，`npm run package` で生成したアーカイブを指定します．

```sh
npm install /path/to/yaml2rmap/artifacts/yaml2rmap-0.1.0.tgz
./node_modules/.bin/yaml2rmap --help
./node_modules/.bin/yaml2rmap gui --path
```

## 開発と再現試験

依存関係を導入したら，日常の検査には `npm run check` を使います．
生成物の整合性，型，lint，単体試験を順に確認します．
CLI と単一 HTML を手元で使う場合は `npm run build`，配布用のファイルまで作る場合は `npm run package` を実行します．

```sh
npm ci
npm run check
npm run package
```

`npm run package` はビルド後にローカルの npm パッケージを空のプロジェクトへ導入し，Web 版の ZIP を展開して内容を照合します．
検査したファイルと `SHA256SUMS` は `artifacts/` に保存します．
このコマンドには zip と unzip が必要です．
ブラウザ試験と組版試験を含む手順は[ビルドと配布の手順](docs/release.md)を参照してください．
実在の DOI を送信する `npm run test:live` は通常の検査や CI から独立しています．

### ソースの構成

| 場所 | 担当する処理 |
| --- | --- |
| `apps/cli/src/` | コマンドの登録，ファイルの保護，診断の表示 |
| `apps/web/src/` | 台帳の開閉，機能ごとの Vue コンポーネント，`styles/` の画面別 CSS |
| `packages/core/src/` | 台帳のデータ型，助成，書誌の比較，確認状態と履歴 |
| `packages/formats/src/` | YAML と JSONL の入出力，検証，移行，差分，集計，BibLaTeX，年表への出力 |
| `packages/crossref/src/` | Crossref への問い合わせと保存済み応答の照合 |
| `schemas/`，`scripts/` | 項目辞書とスキーマ，コード生成，ビルド，配布物の作成 |
| `apps/web/src/sample.ts` | Web 版と配布 ZIP に共通の架空の台帳と照合用の応答 |
| `tests/` | `fixtures/` の試験データ，`unit/` の単体試験，`e2e/` のブラウザ試験，`integration/` の結合試験 |

項目辞書 `schemas/fields.json` を変更したら，`npm run generate` を実行し，スキーマ，型，検証器の差分を確認します．
GitHub Actions は Node.js 24 と 26 で検査します．
公開ジョブはありません．

## ライセンス

Copyright © 2026 taishi-n

本体，文書，見本データは [CC BY-NC 4.0](LICENSE.md) です．
第三者のライブラリと任意の年表連携の出典や利用条件は [NOTICE](NOTICE.md) を参照してください．

## 参照版と制限

2026年12月18日に [researchmap V2 取得・更新 API 設計書](https://researchmap.jp/outline/v2api/v2API.pdf) V4.8（2026年11月18日改定）を参照しました．
[互換性の記録](docs/compatibility.md)に試作の試験と設計判断を記載しています．

単一 API レスポンス，配列 JSON，代理人管理，アカウント作成，添付ファイル本体，強制追加や削除候補の生成には対応しません．
外部編集との三者マージ，権限，コード表，類似業績判定を含むサーバー側検査は再現しません．
合成データでの往復試験から，本番での受理や助成の適否は判断できません．
