import type { Language } from '../../core/src/model.js'
// Original local stylesheet for the public HTML emitted by renderChart.
// The file has no JS dependencies. Focus and hover reveal the adjacent details.
const style = `
*{box-sizing:border-box}body{font:16px/1.6 system-ui,sans-serif;color:#162e3b;background:#f4f6f5;margin:0;padding:4vw}
main{max-width:1180px;margin:auto}h1{font-size:1.4rem}figure{padding:2rem;background:white;margin:0;border:1px solid #d9e2e3;border-radius:12px}
button{border:0;background:transparent;color:inherit;font:inherit;cursor:help;padding:3px}button:focus-visible{outline:3px solid #c06a21}
.river-scroll,.river-table-wrap{overflow:auto}.river-chart{min-width:calc(150px + var(--_sracc-year-count)*78px)}
ul,.river-legend,.river-legend-secondary,.river-medium-label{display:flex;gap:1rem;align-items:center;flex-wrap:wrap;padding:0;list-style:none}
.river-medium-label{gap:.4rem}.river-legend{font-size:.9rem;padding-bottom:.6rem}.river-legend ul{margin:.4rem 0}
.river-year-row,.river-output,.river-funding,.river-career{display:grid;grid-template-columns:140px 1fr;border-block-start:1px solid #dce5e6;padding:12px 0}
.river-year-cells,.river-publication-columns,.river-event-columns{display:grid;grid-template-columns:repeat(var(--_sracc-year-count),1fr);text-align:center}
.river-year-trigger,h3{font-size:.92rem;font-weight:bold;margin:0}
.river-year-column,.river-stack,.river-medium-stack{display:flex;flex-direction:column-reverse;gap:3px;align-items:center}
.river-year-column{border-inline-start:1px dashed #dde5e9;min-height:9rem}.river-stack,.river-medium-stack{width:100%}
[data-palette="0"]{--accent:#15655e}[data-palette="1"]{--accent:#af5423}[data-palette="2"]{--accent:#4474a3}[data-palette="3"]{--accent:#674886}[data-palette="4"]{--accent:#ac4b65}
.river-key.bar,.river-output-bar{display:block;height:14px;border-radius:3px;width:67%;background:var(--sracc-category-color,var(--accent,#477084))}
.river-key.bar{width:1.2rem;height:.8rem}.is-other{opacity:.66}.river-star-symbol:before,.is-awarded:before,.river-key.awarded:not(:has(.river-star-symbol)):before{content:"★";color:#c67c00;font:20px/1 sans-serif}
.is-awarded:before{color:white;font-size:14px;display:block;line-height:8px}.river-grant-row{height:32px;position:relative}
.river-grant{position:absolute;background:var(--sracc-funding-color,#316978);border-radius:5px;color:white;padding:3px;font-size:.87rem}
.river-grant-label{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.river-tooltip{display:none;position:fixed;inset:auto 1rem 1rem auto;max-width:min(90vw,38rem);max-height:60vh;overflow:auto;z-index:4;text-align:left;background:#132e3d;color:white;padding:1rem;box-shadow:0 5px 22px #1233;border-radius:10px}
.river-tooltip>*{display:block}.river-point:is(:hover,:focus) .river-tooltip,.river-legend-trigger:is(:hover,:focus)+.river-tooltip{display:block}
summary{cursor:pointer;font-weight:600;padding-block:.7rem}.river-count-scale{display:none}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
th,td{padding:.4rem .8rem;border-bottom:1px solid #9bb4be;text-align:right}th:first-child{text-align:left}footer{margin-top:1rem;color:#48616a;font-size:.8rem}
@media(max-width:620px){figure{padding:.7rem}body{padding:1rem}}
`
export function standaloneTimeline(figure: string, language: Language) {
  const title = language === 'ja' ? '研究業績と経歴の年表' : 'Academic career'
  return `<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${title}</title><style>${style}</style><main><h1>${title}</h1>${figure}<footer>yaml2rmap · sracc-taishi 0.1.0 (taishi-n, CC BY-NC 4.0) · github.com/taishi-n/sracc-taishi</footer></main></html>`
}
