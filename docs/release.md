# ビルドと配布の手順

本体，文書，見本データのライセンスは [CC BY-NC 4.0](../LICENSE.md) です．
ルートの `yaml2rmap` を npm で配布します．
GitHub Actions は検査専用で，npm への公開は手動で行います．

## 0.1.0 のリリース内容

Web 版，CLI，TypeScript から，researchmap の一括 JSON の取込，YAML の編集，更新用の差分作成，書誌照合，BibLaTeX 出力，年表の作成ができます．
既存の `rm-yaml/1` を読み込めます．
未登録の業績は `rm-yaml/2` の UUID で識別します．
登録内容の削除，添付ファイルの転送，researchmap への自動送信には対応していません．
対応する項目と保存形式は[互換性の記録](compatibility.md)を参照してください．

## 再現手順

Node.js 24 以上，npm，zip，unzip を使います．
ブラウザ試験には Playwright の3種類のブラウザ，組版試験には LuaLaTeX，LuaTeX-ja，BibLaTeX，Biber，pdftotext が必要です．
開発用のブラウザや TeX は単一 HTML の利用には不要です．
初回の依存取得と配布試験の空環境への導入時には，パッケージ取得のための通信が発生します．
個人用ファイルはソースツリーの外で管理します．

```sh
npm ci
npm run check
npm run package
./node_modules/.bin/playwright install chromium firefox webkit
npm run test:e2e
npm run test:tex
```

- `npm run check` で `check:generated`，`typecheck`，`lint`，`test` を順に実行します．
- `npm run package` で `build`，`test:pack`，`web:zip` を順に実行します．公開や登録は行いません．
- `npm run dev` は開発時のみ使います．Vite が表示した URL の `/yaml2rmap.html` を開きます．配布用 HTML と同じファイル制約や通信制限の試験には `npm run build` と `npm run test:e2e` を使います．
- `npm run build` は `dist/` を再作成します．ビルド用のディレクトリに台帳や手作業で作成したファイルを置かないでください．
- `npm run test:e2e` はビルドした HTML を Chromium，Firefox，WebKit で開きます．失敗した試験のスクリーンショットとトレースは `test-results/` に残ります．
- `npm run test:tex` は和英の見本と全7文献種別の BibLaTeX を作成し，Biber のデータモデル検査，LuaLaTeX の組版，PDF から抽出した題名や人名の照合を行います．
- `npm run test:pack` は `npm pack` の内容を許可リストと照合し，空のプロジェクトでローカルの tarball，次いで任意依存を導入します．本体，CLI，単一 HTML，型定義，任意の年表連携を検証します．既存の同名 npm パッケージを呼び出しません．
- `npm run web:zip` では HTML，架空の入力と応答，説明書，ライセンス，出典を圧縮し，展開時の内容を全件比較します．
- 実在の公開 DOI を使う `npm run test:live` は別コマンドです．通常の検査と CI では実行しません．researchmap への送信機能はありません．

## 成果物

| ファイル | 用途 |
| --- | --- |
| `dist/yaml2rmap.html` | インストール不要の Web アプリ |
| `artifacts/yaml2rmap-web.zip` | Web アプリと練習用のファイル一式 |
| `artifacts/yaml2rmap-0.1.0.tgz` | ESM，型定義，CLI，単一 HTML，文書を収録した npm パッケージ |
| `artifacts/SHA256SUMS` | 配布用の ZIP と tarball の SHA-256 |
| `dist/THIRD-PARTY.txt` | 同梱した依存ライブラリのライセンス |

`test:pack` と `web:zip` は，それぞれの試験が成功した後に配布ファイルと `SHA256SUMS` を更新します．
同じソースから両方を作り直すには `npm run package` を使います．
作成後は次のコマンドで照合できます．

```sh
(cd artifacts && shasum -a 256 -c SHA256SUMS)
```

配布候補のファイル一覧は `tar -tzf artifacts/yaml2rmap-0.1.0.tgz` と `unzip -Z1 artifacts/yaml2rmap-web.zip` で確認できます．
旧アプリ，公式 PDF，個人用の YAML，認証情報，実サービスの応答，ブラウザの試験記録は配布対象外です．
Web 版と ZIP の見本は `apps/web/src/sample.ts` で定義しています．
`npm run web:zip` が比較元，台帳，確認済みの台帳，模擬応答の4ファイルを作ります．
`tests/fixtures` には行番号や旧形式の互換性などを検証するための小さな台帳を置いています．
試験用のデータを本人の台帳に差し替えないでください．

## 仕様変更時の確認

1. [公式の仕様書類](https://researchmap.jp/public/other-document/specification)の版，項目の節，更新可否を照合して `schemas/fields.json` を修正します．
2. `npm run generate` で Draft 2020-12 の保存・新規・更新用スキーマ，型，ブラウザ用の検証器を再生成します．生成物と辞書をまとめて確認します．
3. 既存の保存例が読めることを確認し，変更箇所の往復，送信制限，移行に関する試験を加えます．
4. 任意の `sracc-taishi` を更新するときは，公開 API，型の境界，項目表，利用条件を再確認します．18種の取込，公開範囲，年度計算，受賞，表示の後始末，任意依存の有無の試験を実行します．
5. Node.js 24，26 の両方で検査します．CI ではブラウザ試験と組版を Node.js 24 で実行します．

構成には [npm workspaces](https://docs.npmjs.com/cli/using-npm/workspaces/)，[yaml](https://eemeli.org/yaml/) の Document API，[Ajv の standalone 検証器](https://ajv.js.org/standalone.html)を使っています．
`packages/` と `apps/` の各 workspace は非公開です．
本体が提供するパッケージは1つです．

## npm への公開

管理者は `npm whoami` でアカウントを確認し，公開する版と [NOTICE](../NOTICE.md) を確認します．
上記の試験を行い，`npm pack --dry-run` の一覧と照合した tarball をそのまま公開します．
以下は 0.1.0 の例です．

```sh
npm publish ./artifacts/yaml2rmap-0.1.0.tgz --access public --dry-run
npm publish ./artifacts/yaml2rmap-0.1.0.tgz --access public
npm view yaml2rmap@0.1.0 version dist.integrity
```

公開後はレジストリの `dist.integrity` と手元の tarball の SHA-512 を照合します．
空のプロジェクトで `npm install yaml2rmap@0.1.0` を実行し，ESM，型，CLI，HTML を確認します．
