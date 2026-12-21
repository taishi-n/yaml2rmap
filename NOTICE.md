# 出典と利用条件

yaml2rmap は researchmap および JST の非公式ツールです．
本体，文書，見本データは Copyright © 2026 taishi-n，[CC BY-NC 4.0](LICENSE.md) です．
同梱の第三者ライブラリには各ライセンスが適用されます．
単一 HTML の末尾と npm パッケージの `dist/THIRD-PARTY.txt` に，ブラウザに組み込む依存と検証器のライセンスを収録しています．
CLI の Commander.js は [MIT](https://github.com/tj/commander.js/blob/master/LICENSE) です．

項目辞書は提供された試作の辞書に基づき，[researchmap の仕様書類](https://researchmap.jp/public/other-document/specification)と照合しました．
見本の研究者，業績，DOI，助成番号，照合結果は架空のデータです．
公式の設計書，旧アプリ，実アカウントのデータは配布ファイルに含みません．

## 任意の年表連携

[taishi-n/sracc-taishi](https://github.com/taishi-n/sracc-taishi/tree/6b630b3f22bc7470131b5eba046036f5651c304a) 0.1.0 は Copyright © 2026 taishi-n，[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.ja) のソフトウェアです．
直接描画を利用する際は，上流の [LICENSE.md](https://github.com/taishi-n/sracc-taishi/blob/6b630b3f22bc7470131b5eba046036f5651c304a/LICENSE.md) と [NOTICE.md](https://github.com/taishi-n/sracc-taishi/blob/6b630b3f22bc7470131b5eba046036f5651c304a/NOTICE.md) を確認してください．
表示と非営利の条件を含みます．
上流の着想元は松田裕貴氏の [SuccessRiver AcademicCareerChart (SRACC)](https://github.com/yukimatJP/SuccessRiverAcademicCareerChartJS) です．
標準の CLI，Web アプリ，npm 配布物には上流の実装，CSS，Font Awesome の星画像を同梱しません．
Web 版の年表プレビューは `sracc-taishi@0.1.0` の標準スタイルを参考に，配色，寸法，凡例，年度ごとの内訳を再現しています．
描画処理とスタイルは本ツールで作成し，星とリボンも CSS で描いています．
直接描画を選ぶと，別途導入したパッケージの公開 API を呼びます．
CLI で出力する静的 HTML のスタイルは本ツールで作成し，星はテキストで表示します．
