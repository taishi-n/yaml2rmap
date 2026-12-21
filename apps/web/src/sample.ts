import type { Bodies, Ledger, Publication, recordCheck } from '../../../index.js'

// The Web app and the ZIP share the same fictional records. Names of venues
// and funding programmes are for illustration. No DOI is looked up online.
const university = { ja: '東都工業大学', en: 'Toto Institute of Technology' }
const graduateSchool = { ja: '京浜大学', en: 'Keihin University' }
const department = { ja: '理工学研究科 情報科学専攻' }
const faculty = { ja: '情報工学部 情報システム工学科' }
const society = { ja: '日本音響学会', en: 'Acoustical Society of Japan' }
const ieice = {
  ja: '電子情報通信学会',
  en: 'Institute of Electronics, Information and Communication Engineers',
}

type Person = readonly [ja: string, en: string]
const matsuda: Person = ['松田 悠介', 'Yusuke Matsuda']
const takahashi: Person = ['高橋 健一', 'Kenichi Takahashi']
const ito: Person = ['伊藤 直子', 'Naoko Ito']
const sasaki: Person = ['佐々木 拓也', 'Takuya Sasaki']
const okada: Person = ['岡田 祐一', 'Yuichi Okada']
const ogawa: Person = ['小川 玲子', 'Reiko Ogawa']
const hayashi: Person = ['林 俊介', 'Shunsuke Hayashi']
const miyazaki: Person = ['宮崎 健太', 'Kenta Miyazaki']
const fujita: Person = ['藤田 彩乃', 'Ayano Fujita']
const suzuki: Person = ['鈴木 陸', 'Riku Suzuki']
const tanaka: Person = ['田中 美咲', 'Misaki Tanaka']
const cho: Person = ['趙 旻秀', 'Minsu Cho']

function people(order: Person[], lang: 'ja' | 'en' = 'ja') {
  return order.map((name) => ({ name: name[lang === 'ja' ? 0 : 1] }))
}
function authorRoles(order: Person[]): Pick<Bodies['published_papers'], 'published_paper_owner_roles'> {
  if (order[0] === matsuda) return { published_paper_owner_roles: ['lead'] }
  if (order.at(-1) === matsuda) return { published_paper_owner_roles: ['last'] }
  return {}
}

const mainTitle = 'Online beamforming for rapid turn-taking in the Toto Meeting Corpus'
const mainAuthors = [matsuda, ogawa]
const mainVenue = 'Proc. ICASSP 2025'
const doiPrefix = '10.0000/corpus.'
const doi = doiPrefix + 'icassp.2025.2417'
export const samplePaper = 'published_papers/10007'
const journals = {
  ast: 'Acoustical Science and Technology',
  taslp: 'IEEE/ACM Transactions on Audio, Speech, and Language Processing',
  spl: 'IEEE Signal Processing Letters',
  taslpro: 'IEEE Transactions on Audio, Speech and Language Processing',
}
const proceedings = {
  icassp: 'ICASSP',
  interspeech: 'Interspeech',
  iwaenc: 'IWAENC',
  waspaa: 'WASPAA',
}
type PageRange = `${number}–${number}`
function pageFields(pages: PageRange) {
  const [starting_page, ending_page] = pages.split('–')
  return { starting_page: starting_page!, ending_page: ending_page! }
}

type Paper = [
  date: string,
  venue: keyof typeof journals | keyof typeof proceedings,
  authors: Person[],
  pages: PageRange,
  title: string,
  doiSuffix?: string,
  volume?: string,
  issue?: string,
]

// The first papers follow the doctoral work. Collaborators change after the
// postdoc and students start to appear as first authors.
const papers: Paper[] = [
  [
    '2019-05',
    'icassp',
    [matsuda, ito, takahashi],
    '526–530',
    'Microphone pair selection for time delay estimation with a moving talker in Keihin Lecture Hall',
    'icassp.2019.0138',
  ],
  [
    '2020-05',
    'icassp',
    [matsuda, sasaki, ito, takahashi],
    '871–875',
    'Speech dereverberation with subband-dependent prediction delays in partitioned rooms',
    'icassp.2020.0214',
  ],
  [
    '2020-10',
    'interspeech',
    [sasaki, matsuda, ito, takahashi],
    '2782–2786',
    'Training voice activity detectors on sparsely labeled discussions from the Keihin Seminar Corpus',
  ],
  [
    '2021-01',
    'ast',
    [matsuda, ito, takahashi],
    '32–41',
    'Stability of intermicrophone delay estimates across seating layouts in the Keihin Seminar Corpus',
    'ast.42.32',
    '42',
    '1',
  ],
  [
    '2021-06',
    'icassp',
    [ito, matsuda, okada, takahashi],
    '491–495',
    'Clock drift estimation from matched speech onsets in asynchronous seminar recordings',
    'icassp.2021.0129',
  ],
  [
    '2021-08',
    'interspeech',
    [matsuda, sasaki, okada, takahashi],
    '3645–3649',
    'Online multichannel linear prediction with separate adaptation rates for speech and pauses',
    'interspeech.2021.1642',
  ],
  [
    '2022-02',
    'taslp',
    [matsuda, ito, okada, takahashi],
    '863–876',
    'Speech dereverberation for moving talkers with activity-dependent updates of multichannel prediction filters',
    'taslp.2022.863',
    '30',
  ],
  [
    '2022-05',
    'icassp',
    [okada, matsuda, sasaki, ito, takahashi],
    '721–725',
    'Sampling rate offset estimation from repeated phrases in the Keihin Seminar Corpus',
    'icassp.2022.0182',
  ],
  [
    '2022-09',
    'iwaenc',
    [matsuda, hayashi, ogawa],
    '1–5',
    'Microphone placement for distant speech recognition in rooms with movable partitions',
  ],
  [
    '2022-09',
    'interspeech',
    [sasaki, ito, matsuda, takahashi],
    '1546–1550',
    'Distinguishing backchannels from speaker changes using spatial cues in seminar recordings',
    'interspeech.2022.0789',
  ],
  [
    '2023-06',
    'icassp',
    [hayashi, matsuda, ogawa],
    '1–5',
    'Channel selection for meeting transcription under burst packet loss in distributed recordings',
    'icassp.2023.0624',
  ],
  [
    '2023-08',
    'spl',
    [matsuda, hayashi, ogawa],
    '1087–1091',
    'Recursive spatial covariance estimation for microphones with intermittent data loss',
    'spl.2023.1087',
    '30',
  ],
  [
    '2023-10',
    'waspaa',
    [cho, okada, matsuda, ito, takahashi],
    '1–5',
    'Calibration of asynchronous tabletop arrays from alternating speaker turns',
  ],
  [
    '2024-02',
    'taslp',
    [hayashi, matsuda, cho, ogawa],
    '1284–1297',
    'Distributed beamforming for meeting transcription with selective updates of spatial covariance matrices',
    'taslp.2024.1284',
    '32',
  ],
  [
    '2024-04',
    'icassp',
    [matsuda, hayashi, miyazaki, ogawa],
    '1136–1140',
    'Speaker tracking across microphone groups with intermittent spatial observations',
    'icassp.2024.0512',
  ],
  [
    '2024-09',
    'interspeech',
    [miyazaki, matsuda, ogawa],
    '2593–2597',
    'Target speaker extraction with short enrollment segments drawn from the Toto Meeting Corpus',
    'interspeech.2024.1098',
  ],
  [
    '2025-06',
    'ast',
    [matsuda, miyazaki, ogawa],
    '412–421',
    'Effect of covariance update intervals on speech enhancement immediately after a speaker change',
    'ast.46.412',
    '46',
    '3',
  ],
  [
    '2025-10',
    'waspaa',
    [fujita, matsuda, hayashi, ogawa],
    '1–5',
    'Streaming target speaker extraction during overlapping turns in the Toto Meeting Corpus',
  ],
  [
    '2026-05',
    'icassp',
    [suzuki, fujita, matsuda],
    '1–5',
    'Allocating look-ahead frames at utterance onsets for low-latency speech enhancement',
  ],
  [
    '2026-09',
    'taslpro',
    [miyazaki, matsuda, fujita, hayashi, ogawa],
    '3541–3554',
    'Adapting speaker embeddings at turn boundaries for low-latency target speaker extraction',
    'taslpro.2026.3541',
    '34',
  ],
]

type Report = [
  date: string,
  authors: Person[],
  title: string,
  pages?: PageRange,
  englishTitle?: string,
  technicalReport?: [volume: string, issue: string],
]
const reports: Report[] = [
  [
    '2018-03',
    [matsuda, ito, takahashi],
    '講義室の通路を移動する話者に対する到来時間差推定精度の評価',
    '315–316',
  ],
  [
    '2019-03',
    [ito, matsuda, takahashi],
    '複数の卓上録音機で同時収録したセミナー音声の時刻ずれの測定',
    '487–488',
  ],
  [
    '2019-11',
    [matsuda, sasaki, takahashi],
    '可動間仕切りの開閉が多チャネル線形予測による残響除去に及ぼす影響',
    '19–24',
    'Effect of opening and closing a movable partition on speech dereverberation by multichannel linear prediction',
    ['119', '286'],
  ],
  [
    '2020-03',
    [sasaki, matsuda, ito, takahashi],
    '京浜セミナー音声コーパスを用いた音声区間検出に必要なラベル付きデータ量の検討',
    '645–646',
  ],
  ['2020-09', [matsuda, ito, takahashi], '座席配置を考慮した到来時間差推定用マイクロホン対の選択', '247–248'],
  [
    '2021-01',
    [okada, matsuda, ito, takahashi],
    '発話開始時刻を用いた卓上録音機間のクロックドリフトの推定',
    '43–48',
    'Clock drift estimation for tabletop recorders using speech onset times',
    ['120', '334'],
  ],
  [
    '2021-03',
    [matsuda, sasaki, okada, takahashi],
    '発話区間と休止区間で忘却係数を切り替える逐次型多チャネル残響除去',
    '319–320',
  ],
  [
    '2021-09',
    [sasaki, ito, matsuda, takahashi],
    '京浜セミナー音声コーパスにおける相づちと話者交替の音響的特徴の比較',
    '783–784',
  ],
  [
    '2021-09',
    [matsuda, ito, okada, takahashi],
    '移動話者に対する多チャネル線形予測フィルタの追従時間の評価',
    '351–354',
    'Measuring the adaptation time of multichannel linear prediction filters for moving talkers',
  ],
  [
    '2022-01',
    [ito, okada, matsuda, sasaki, takahashi],
    '繰り返し発話を用いた非同期録音機間のサンプリング周波数偏差の推定',
    '7–12',
    'Sampling rate offset estimation between asynchronous recorders using repeated utterances',
    ['121', '313'],
  ],
  [
    '2022-03',
    [matsuda, takahashi],
    '話者の移動後に残響除去フィルタを再推定するための観測区間長の検討',
    '463–464',
  ],
  [
    '2022-09',
    [hayashi, matsuda, ogawa],
    '可動間仕切りのある会議室におけるマイクロホン配置と音声認識精度の関係',
    '581–582',
  ],
  [
    '2022-11',
    [matsuda, hayashi, ogawa],
    '録音区間が部分的に重なる多チャネル信号からの空間共分散行列の推定',
    '25–30',
    'Spatial covariance estimation from partially overlapping multichannel recordings',
    ['122', '243'],
  ],
  [
    '2023-03',
    [cho, okada, matsuda, ito, takahashi],
    '話者交替を含む発話区間を用いた非同期マイクロホンアレイの校正',
    '367–368',
  ],
  [
    '2023-09',
    [hayashi, matsuda, cho, ogawa],
    '分散ビームフォーミングにおける空間共分散行列の送信頻度と音声認識率の関係',
    '475–478',
  ],
  [
    '2024-03',
    [miyazaki, matsuda, ogawa],
    '短い登録音声に含まれる母音の種類が目的話者抽出に及ぼす影響',
    '709–710',
  ],
  [
    '2024-07',
    [matsuda, ogawa],
    '空間共分散行列の更新間隔が話者交替時のビームフォーマの追従性に及ぼす影響',
    '55–60',
    'Effect of the spatial covariance update interval on beamformer adaptation at speaker changes',
    ['124', '112'],
  ],
  [
    '2024-09',
    [miyazaki, ogawa, matsuda],
    '分散マイクロホン間を移動する話者の位置推定における観測欠損の影響',
    '627–628',
  ],
  [
    '2025-03',
    [fujita, matsuda, hayashi, ogawa],
    '東都会議音声コーパスの発話重複区間における目的話者抽出性能の分析',
    '843–844',
  ],
  [
    '2025-09',
    [suzuki, fujita, matsuda],
    '対話音声の強調における先読み時間と発話冒頭のひずみの関係',
    '519–520',
  ],
  [
    '2025-12',
    [miyazaki, matsuda, fujita, hayashi, ogawa],
    '四者対話における話者交替前後の低遅延目的話者抽出',
    '31–36',
    'Low-latency target speaker extraction around turn boundaries in four-party conversations',
    ['125', '294'],
  ],
  [
    '2026-03',
    [tanaka, suzuki, matsuda],
    '小規模会議室におけるマイクロホン再設置前後の室内インパルス応答の比較',
    '293–294',
  ],
  ['2026-09', [fujita, tanaka, matsuda], '補聴器の処理遅延が話者交替直後の単語了解度に及ぼす影響', '883–886'],
  ['2027-03', [tanaka, fujita, matsuda], '東都会議音声コーパスを用いた話者交替時の聞き取り実験の設計'],
]

function paperVenue([date, venue]: Paper) {
  return venue in journals
    ? journals[venue as keyof typeof journals]
    : 'Proc. ' + proceedings[venue as keyof typeof proceedings] + ' ' + date.slice(0, 4)
}

function demoAuthors(order: Person[]) {
  return order.map(([, name]) => {
    const [given, family] = name.split(' ')
    return { given, family }
  })
}

// Keep the simulated responses independent of the editable ledger. Only the
// first record has intentional differences in its title and proceedings name.
export const sampleResponse = {
  message: {
    DOI: doi,
    title: [mainTitle + ' using blockwise covariance updates'],
    'container-title': [
      '2025 IEEE International Conference on Acoustics, Speech and Signal Processing (ICASSP)',
    ],
    author: demoAuthors(mainAuthors),
    issued: { 'date-parts': [[2025, 4]] },
    page: '1-5',
    funder: [
      { name: 'JSPS', award: ['JP00X00000'] },
      { name: 'JST', award: ['JPMJXX0000'] },
    ],
  },
}
const responses = [
  sampleResponse,
  ...papers.flatMap((paper) => {
    const [date, , authors, pages, title, suffix, volume, issue] = paper
    if (!suffix) return []
    return [
      {
        message: {
          DOI: doiPrefix + suffix,
          title: [title],
          'container-title': [paperVenue(paper)],
          author: demoAuthors(authors),
          issued: { 'date-parts': [date.split('-').map(Number)] },
          page: pages.replace('–', '-'),
          ...(volume && { volume }),
          ...(issue && { issue }),
        },
      },
    ]
  }),
]
// Previous editions used the same DOI suffixes for different titles.
const previousDois = new Set([
  '10.0000/urban-listening.2025.014',
  ...['10.0000/demo.', '10.0000/rooms.'].flatMap((prefix) =>
    responses.map(({ message }) => message.DOI.replace(doiPrefix, prefix)),
  ),
])

export function sampleReference(ids: string[]) {
  return ids.length === 1 ? responses.find((r) => r.message.DOI === ids[0]) : undefined
}
export type SampleVersion = 'current' | 'previous' | false
export function sampleVersion(ledger: Ledger): SampleVersion {
  // Example editions share record IDs. Keep earlier files offline without
  // offering a comparison or a refresh against this edition's records.
  for (const { insert, merge } of ledger.records) {
    if (insert?.type !== 'published_papers') continue
    const ids = (merge as Bodies['published_papers'] | undefined)?.identifiers?.doi
    if (!Array.isArray(ids)) continue
    if (ids.some((id) => previousDois.has(id))) return 'previous'
    if (sampleReference(ids)) return 'current'
  }
  return false
}

export function sampleBase(): Ledger {
  const records: Ledger['records'] = [
    {
      insert: { type: 'researchers', id: 'R000000001' },
      merge: {
        family_name: { ja: '松田', en: 'Matsuda' },
        given_name: { ja: '悠介', en: 'Yusuke' },
        affiliations: [{ affiliation: university, section: faculty, job: { ja: '助教' } }],
        degrees: [
          { degree: { ja: '博士（工学）' }, degree_institution: graduateSchool, degree_date: '2022-03' },
        ],
        profile: {
          ja: '複数のマイクロホンで収録した音声から、聞きたい話者の声を取り出す研究に取り組んでいます。現在は、会議のように発話が頻繁に入れ替わる場面での音声強調に関心があります。',
        },
      } satisfies Bodies['researchers'],
    },
  ]
  function add<K extends Exclude<keyof Bodies, 'researchers'>>(id: number, type: K, body: Bodies[K]) {
    records.push({
      insert: { type, id: String(id) },
      merge: { display: 'disclosed', major_achievement: false, ...body },
    })
  }
  add(10001, 'research_interests', { keyword: { ja: '音声強調', en: 'Speech enhancement' } })
  add(10002, 'research_areas', {
    discipline_number: 'A289',
    item_number: 'A61030',
    research_keyword: { ja: '音響信号処理' },
  })
  add(10003, 'research_experience', {
    affiliation: university,
    section: faculty,
    job: { ja: '助教', en: 'Assistant Professor' },
    from_date: '2024-04',
    to_date: '9999',
  })
  add(10004, 'education', {
    affiliation: graduateSchool,
    department,
    course: { ja: '博士後期課程' },
    from_date: '2019-04',
    to_date: '2022-03',
  })
  add(10005, 'committee_memberships', {
    committee_name: { ja: '研究発表会実行委員' },
    association: society,
    committee_type: 'society',
    from_date: '2024-10',
    to_date: '2025-09',
  })
  add(10006, 'awards', {
    award_name: { ja: '優秀論文賞', en: 'Outstanding Paper Award' },
    winners: { en: people(mainAuthors, 'en') },
    award_title: { en: mainTitle },
    association: university,
    award_date: '2026-03',
  })
  add(10007, 'published_papers', {
    paper_title: { en: mainTitle },
    publication_date: '2025-04',
    authors: { en: people(mainAuthors, 'en') },
    ...authorRoles(mainAuthors),
    identifiers: { doi: [doi] },
    published_paper_type: 'international_conference_proceedings',
    publication_name: { en: mainVenue },
    starting_page: '1',
    ending_page: '5',
    major_achievement: true,
  })
  add(10008, 'misc', {
    paper_title: { ja: '東都会議音声コーパスを用いた話者交替直後の音声強調性能の評価' },
    publication_date: '2024-09',
    publication_name: { ja: '日本音響学会2024年秋季研究発表会講演論文集' },
    authors: { ja: people([matsuda, miyazaki, ogawa]) },
    published_paper_owner_roles: ['lead'],
    misc_type: 'summary_national_conference',
    starting_page: '465',
    ending_page: '468',
  })
  add(10009, 'books_etc', {
    book_title: { ja: '音声情報処理の基礎と演習' },
    publication_date: '2025-04',
    authors: { ja: people([takahashi, ito, ogawa, hayashi, matsuda]) },
    publisher: { ja: '理工図書出版' },
    book_type: 'textbook',
    book_owner_role: 'contributor',
    book_owner_range: { ja: '第6章 マイクロホンアレイによる音声強調（pp. 113–136）' },
    total_page: '248',
  })
  add(10010, 'presentations', {
    presentation_title: { ja: '会議音声の収録におけるマイクロホン配置と音声強調の課題' },
    event: { ja: '音声・音響信号処理セミナー' },
    presenters: { ja: people([matsuda]) },
    from_event_date: '2025-08-08',
    invited: true,
    presentation_type: 'invited_oral_presentation',
  })
  add(10011, 'teaching_experience', {
    subject_name: { ja: 'ディジタル信号処理', en: 'Digital Signal Processing' },
    institution_name: university,
    from_date: '2024-04',
    to_date: '9999',
    teaching_experience_type: 'undergraduate_special_subjects',
  })
  add(10012, 'association_memberships', {
    academic_society_name: society,
    from_date: '2017-06',
    to_date: '9999',
  })
  add(10013, 'works', {
    work_title: { ja: '多チャネル音声の残響除去実験用 Python コード' },
    creators: { ja: people([matsuda, ito]) },
    work_type: 'software',
    from_date: '2022-03',
    see_also: [{ '@id': 'https://example.org/software/online-dereverb', label: 'url' }],
  })
  add(10014, 'research_projects', {
    research_project_title: {
      ja: '話者交替に追従する低遅延マイクロホンアレイ信号処理',
      en: 'Low-latency microphone array processing for conversational speech',
    },
    investigators: { ja: people([matsuda]) },
    system_name: { ja: '科学研究費助成事業' },
    offer_organization: { ja: '日本学術振興会' },
    category: { ja: '若手研究' },
    institution_name: university,
    from_date: '2024-04',
    to_date: '2027-03',
    research_project_owner_role: 'principal_investigator',
    overall_grant_amount: { total_cost: '3900000', direct_cost: '3000000', indirect_cost: '900000' },
    identifiers: { grant_number: ['00X00000'], national_grant_number: ['JP00X00000'] },
  })
  add(10015, 'industrial_property_rights', {
    industrial_property_right_title: { ja: '音声処理装置、音声処理方法及びプログラム' },
    industrial_property_right_type: 'patent_right',
    application_date: '2021-07-19',
    inventors: { ja: people([matsuda, ito, takahashi]) },
    applicants: [{ applicant: graduateSchool }],
  })
  add(10016, 'social_contribution', {
    social_contribution_title: { ja: '高校生向け公開講座「雑音の中から声を取り出す」' },
    social_contribution_roles: ['lecturer'],
    promoter: university,
    from_event_date: '2025-08-23',
  })
  add(10017, 'media_coverage', {
    media_coverage_title: { ja: '会議の声を聞き取りやすくするマイクロホン技術' },
    publisher: { ja: '東都工業大学広報誌' },
    publication_date: '2025-10-01',
  })
  add(10018, 'academic_contribution', {
    academic_contribution_title: { ja: '秋季研究発表会 音声強調セッション座長' },
    academic_contribution_roles: ['panel_chair_etc'],
    promoter: society,
    from_event_date: '2025-09',
  })
  add(10019, 'others', {
    other_title: { ja: '研究室の音声収録設備の共同利用手順書を作成' },
    from_date: '2023-07',
  })
  add(10020, 'research_data', {
    research_data_title: {
      ja: '小規模会議室における8チャネル室内インパルス応答データセット',
      en: 'Eight-channel room impulse responses measured in small meeting rooms',
    },
    creators: { ja: people([tanaka, suzuki, matsuda]), en: people([tanaka, suzuki, matsuda], 'en') },
    publisher: university,
    format: 'WAV',
    posted_date: '2026-03-18',
    see_also: [{ '@id': 'https://example.org/datasets/meeting-room-rir', label: 'url' }],
  })

  add(10021, 'education', {
    affiliation: graduateSchool,
    department,
    course: { ja: '博士前期課程' },
    from_date: '2017-04',
    to_date: '2019-03',
  })
  add(10022, 'education', {
    affiliation: university,
    department: { ja: '大学院情報工学研究科' },
    course: { ja: '特別研究学生' },
    from_date: '2019-04',
    to_date: '2020-03',
  })
  add(10023, 'research_experience', {
    affiliation: university,
    section: { ja: '情報通信研究センター' },
    job: { ja: '特任研究員', en: 'Postdoctoral Fellow' },
    from_date: '2022-04',
    to_date: '2024-03',
  })
  add(10024, 'research_experience', {
    affiliation: graduateSchool,
    section: { ja: '理工学部 情報科学科' },
    job: { ja: '非常勤講師', en: 'Part-time Lecturer' },
    from_date: '2023-04',
    to_date: '2025-03',
  })
  add(10025, 'committee_memberships', {
    committee_name: { ja: '応用音響研究専門委員会 幹事補佐' },
    committee_type: 'society',
    association: ieice,
    from_date: '2026-06',
    to_date: '9999',
    display: 'researchers_only',
  })
  add(10026, 'association_memberships', {
    academic_society_name: ieice,
    from_date: '2019-10',
    to_date: '9999',
  })
  add(10027, 'association_memberships', {
    academic_society_name: { ja: 'IEEE', en: 'IEEE' },
    from_date: '2019-01',
    to_date: '9999',
  })
  add(10028, 'association_memberships', {
    academic_society_name: { ja: '国際音声通信学会', en: 'International Speech Communication Association' },
    from_date: '2020-08',
    to_date: '9999',
  })
  add(10029, 'teaching_experience', {
    subject_name: { ja: '情報科学実験 II', en: 'Computer Science Laboratory II' },
    institution_name: graduateSchool,
    from_date: '2023-04',
    to_date: '2025-03',
  })
  add(10030, 'teaching_experience', {
    subject_name: { ja: '音響信号処理特論', en: 'Advanced Acoustic Signal Processing' },
    institution_name: university,
    from_date: '2025-10',
    to_date: '9999',
  })
  add(10031, 'research_projects', {
    research_project_title: { ja: '分散マイクロホンによる実環境対話の収録と理解' },
    investigators: { ja: people([ogawa, hayashi, ito, matsuda]) },
    offer_organization: { ja: '科学技術振興機構' },
    system_name: { ja: '戦略的創造研究推進事業 CREST' },
    institution_name: university,
    from_date: '2022-10',
    to_date: '2026-03',
    research_project_owner_role: 'coinvestigator',
    identifiers: { national_grant_number: ['JPMJXX0000'] },
  })
  add(10032, 'research_projects', {
    research_project_title: { ja: '音源の移動に頑健な多チャネル音声の残響除去' },
    investigators: { ja: people([matsuda]) },
    offer_organization: graduateSchool,
    system_name: { ja: '博士後期課程学生研究助成' },
    from_date: '2019-04',
    to_date: '2022-03',
    research_project_owner_role: 'principal_investigator',
  })
  add(10033, 'research_projects', {
    research_project_title: { ja: '対話中の聞き取りに及ぼす補聴器の処理遅延の影響' },
    investigators: { ja: people([matsuda]) },
    offer_organization: { ja: '科学技術振興機構' },
    system_name: { ja: '戦略的創造研究推進事業 さきがけ' },
    from_date: '2025-10',
    to_date: '2029-03',
    identifiers: { national_grant_number: ['JPMJXX0002'] },
    research_project_owner_role: 'principal_investigator',
  })
  add(10034, 'awards', {
    award_name: { ja: '学生発表奨励賞' },
    winners: { ja: people([matsuda]) },
    award_title: { ja: reports[8]![2] },
    association: society,
    award_date: '2022-03',
  })
  add(10035, 'awards', {
    award_name: { ja: '若手研究者奨励賞' },
    winners: { ja: people([matsuda]) },
    award_title: { ja: '時変音響環境における適応的残響除去に関する研究' },
    association: { ja: '京浜大学理工学部同窓会' },
    award_date: '2023-03',
  })
  add(10036, 'presentations', {
    presentation_title: { ja: '残響環境における音源位置推定のためのマイクロホン選択' },
    event: { ja: '音響信号処理研究交流会' },
    presenters: { ja: people([matsuda, ito, takahashi]) },
    from_event_date: '2019-08-20',
    presentation_type: 'poster_presentation',
  })
  add(10037, 'presentations', {
    presentation_title: { ja: '実環境での音声認識に向けたオンライン残響除去' },
    event: { ja: '京浜大学 情報科学専攻 博士論文講演会' },
    presenters: { ja: people([matsuda]) },
    from_event_date: '2022-03-04',
    invited: true,
  })
  add(10038, 'presentations', {
    presentation_title: { ja: '対話音声を用いた補聴実験の予備評価' },
    event: { ja: '聴覚支援技術に関する共同研究打合せ' },
    presenters: { ja: people([matsuda, fujita, tanaka]) },
    from_event_date: '2026-10-09',
    display: 'closed',
  })

  papers.forEach((paper, i) => {
    const [date, , authors, pages, title, suffix, volume, issue] = paper
    add(10101 + i, 'published_papers', {
      paper_title: { en: title },
      publication_date: date,
      authors: { en: people(authors, 'en') },
      publication_name: { en: paperVenue(paper) },
      languages: ['eng'],
      referee: true,
      published_paper_type: volume ? 'scientific_journal' : 'international_conference_proceedings',
      ...pageFields(pages),
      ...(volume && { volume }),
      ...(issue && { number: issue }),
      ...authorRoles(authors),
      ...(suffix && { identifiers: { doi: [doiPrefix + suffix] } }),
      display: i === 17 ? 'researchers_only' : 'disclosed',
    })
  })
  reports.forEach(([date, authors, title, pages, englishTitle, technical], i) => {
    const [year, month] = date.split('-')
    const season = month === '03' ? '春' : '秋'
    add(10201 + i, 'misc', {
      paper_title: { ja: title, ...(englishTitle && { en: englishTitle }) },
      authors: { ja: people(authors), ...(englishTitle && { en: people(authors, 'en') }) },
      ...authorRoles(authors),
      publication_date: date,
      languages: ['jpn'],
      publication_name: {
        ja: technical
          ? '電子情報通信学会技術研究報告'
          : `日本音響学会${year}年${season}季研究発表会講演論文集`,
      },
      misc_type: technical ? 'technical_report' : 'summary_national_conference',
      ...(technical && { publisher: ieice, volume: technical[0], number: technical[1] }),
      ...(pages && pageFields(pages)),
      display: i === 23 ? 'closed' : 'disclosed',
    })
  })
  return { version: 'rm-yaml/1', records }
}

export function sampleAfterUpdate() {
  const ledger = sampleBase()
  ledger.records.find((r) => r.insert?.id === '10007')!.merge!.referee = true
  return ledger
}

export function makeSample(check: typeof recordCheck) {
  const base = sampleBase()
  const ledger = sampleAfterUpdate()
  const publications: Record<string, Publication> = {}
  for (const { insert, merge } of ledger.records) {
    if (!insert || !merge || !['published_papers', 'misc', 'books_etc'].includes(insert.type)) continue
    const key = insert.type + '/' + insert.id
    const meta: Publication = { status: key === 'misc/10224' ? 'unpublished' : 'published' }
    if (key === samplePaper) {
      meta.citekey = 'Matsuda2025Beamforming'
      meta.funds = ['crest', 'kakenhi']
      meta.acknowledgement = 'This work was supported by JSPS KAKENHI Grant Number JP00X00000.'
    } else if (['10111', '10112', '10114', '10115'].includes(String(insert.id))) {
      meta.funds = ['crest']
      meta.acknowledgement = 'This work was supported by JST CREST Grant Number JPMJXX0000, Japan.'
    } else if (['10116', '10117', '10118', '10119', '10120'].includes(String(insert.id))) {
      meta.funds = ['kakenhi']
      meta.acknowledgement = 'This work was supported by JSPS KAKENHI Grant Number JP00X00000.'
    } else if (key === 'misc/10008') meta.funds = ['kakenhi']
    publications[key] = meta
  }
  ledger.local = {
    grants: {
      kakenhi: { program: 'JSPS KAKENHI', number: 'JP00X00000', project_id: '10014' },
      crest: { program: 'JST CREST', number: 'JPMJXX0000', project_id: '10031' },
    },
    publications,
    sracc: {
      language: 'ja',
      startMonth: 4,
      lastYear: 2026,
      firstAuthor: 'lead',
      splitPapers: true,
      awards: { 'awards/10006': samplePaper, 'awards/10034': 'misc/10209' },
      shortLabels: {
        'education/10021': { label: '修士課程', public: true },
        'education/10004': { label: '博士課程', public: true },
        'education/10022': { label: '特別研究', public: true },
        'research_projects/10014': { label: '科研費・若手研究', public: true },
        'research_projects/10031': { label: 'CREST・分散収音', public: true },
        'research_projects/10032': { label: '博士課程研究助成', public: true },
        'research_projects/10033': { label: 'さきがけ', public: true },
        'committee_memberships/10005': { label: '実行委員', public: true },
        'committee_memberships/10025': { label: '幹事補佐', public: false },
      },
    },
  }
  const checked = check(ledger, samplePaper, sampleResponse, {
    source: 'demo',
    clock: () => new Date('2026-11-30T10:00:00Z'),
  })
  return { base, ledger: checked, sample: true }
}
