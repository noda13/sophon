# sophon

株（stock）、セキュリティ・技術（tech）、社会課題（issue）、経済（econ）の情報収集を、1 つの web アプリ、1 つの collector、1 つの型定義にまとめたリポジトリ。
収集したデータは JSON として `data` ブランチに置き、web アプリは GitHub Pages から配信する。

公開サイトは https://noda13.github.io/sophon/ 。

## 構成

- `src/collector`：source ごとのデータ収集。`src/collector/sources` に stock、tech、issue、econ の実装があり、`core` が LLM 呼び出しや入出力を担う
- `src/web`：React と TanStack Router の web アプリ
- `src/shared`：collector と web が共有する型（zod スキーマ）。両者が同じスキーマで JSON を読み書きする
- `data` ブランチ：収集結果の JSON。コードとは別に、履歴を持たない単一コミットで管理する。stock と、econ の指標やリスク評価は置かない（[公開する範囲](#公開する範囲)）
- `scripts/build-site.mjs`：vite build の結果に `data` ブランチの JSON を重ね、Pages 用の `dist/` を作る

GitHub Pages のパスは `/sophon/` 。
別のパスで配信するときは、ビルド時に環境変数 `SITE_BASE` で指定する。
Pages の公開元は Settings > Pages で「GitHub Actions」にしておく。

## コマンド

Node 26 以上と pnpm が要る。

| コマンド | 内容 |
|---|---|
| `pnpm install` | 依存関係のインストール |
| `pnpm dev` | 開発サーバーの起動。リポジトリ直下の `data/` を `/sophon/data/` として返す |
| `pnpm build` | web アプリのビルド（`vite build`） |
| `pnpm type-check` | 型検査（`tsc -b`） |
| `pnpm test` | テストの実行（`vitest run`） |
| `pnpm collect <source...\|all>` | 収集の実行。source は stock、tech、issue、econ |
| `pnpm collect:local <source...\|all>` | `.env` を読み込んで収集を実行する |
| `pnpm quotes <export\|import>` | ランキング上位の株価を [RSS で取り込む](#rss-で最新の株価を取り込むwindows) |
| `node scripts/build-site.mjs` | 配信物 `dist/` の組み立て。`data/` に `data` ブランチを checkout しておく |

収集結果の出力先は、環境変数 `SOPHON_DATA_DIR` で変えられる（既定は `data/`）。

## ワークフロー

`.github/workflows` には 3 つある。

- `ci.yml`：main への push と PR で、型検査、テスト、ビルドを実行する
- `collect.yml`：データの収集と公開
- `site.yml`：Pages への配信

`collect.yml` は cron で source ごとに起動する（UTC）。

| source | cron |
|---|---|
| tech | `17 17 * * *` |
| issue | `17 22 * * *` |
| econ | `17 0 * * *` |

手動で実行するときは workflow_dispatch の `source` 入力で `all`、`tech`、`issue`、`econ` から選ぶ。
実行できるのは `main` ブランチだけで、ほかのブランチを選ぶと collect ジョブは飛ばされる（API キーを `main` 以外のコードに渡さないため）。
実行は source が違っても直列に流す。publish ジョブは実行開始時点の `data` を元にした全体で `data` ブランチを置き換えるため、並列にすると先に公開された更新が消える。
待機できる run は 1 つだけなので、手動で続けて dispatch するときは、前の run が終わってから起動する。2 つ続けると、待機中の run が取り消される。

流れは次のとおり。

1. collect ジョブが `pnpm collect` を実行し、結果を artifact に渡す。API キーを持つのはこのジョブだけで、書き込み権限は持たない
2. publish ジョブが `data` ブランチの内容を置き換え、孤立コミット（親を持たないコミット）を作って `data` ブランチへ force push する。書き込み権限を持つのはこのジョブだけ
3. データに変更があれば、`site.yml` を呼んで Pages へ配信する

`site.yml` は `src/web`、`src/shared` などの変更を main に push したときにも単独で動く。

失敗した source があっても、データの公開と配信は行う。
そのうえでワークフローを失敗にする。

tech、issue、econ は、LLM を設定していないときに加え、LLM のバッチがすべて失敗したときも収集を失敗扱いにする。
判定に使うのは tech と econ では記事の要約、issue では分類である。
判定に使うバッチがない実行では、後段（tech はダイジェスト、issue はアイデア生成、econ は手元だけで実行するリスク評価）がすべて失敗すると失敗扱いにする。
一部の失敗は `partial` になる。

LLM で処理するのは、tech の要約、issue の分類、econ の要約とも 1 回の実行で 100 件までである。
issue のアイデア生成は 20 件までである。
issue の分類で社会課題ではないと判定した記事（`out_of_scope`）は、一覧、集計、アイデア生成から除く。
econ のリスク評価（手元だけで実行する）には、要約済みの新しい 50 件から関連度の高い順に 20 件を渡す。

notify ジョブは、`collect-failure` ラベルの Issue を source ごとに作る。
すでに開いている Issue があれば、新しい Issue は作らずコメントを追記する。
その source の収集が次に成功すると、Issue は自動で閉じる。
実行対象でなかった source の Issue は変更しない。
収集ジョブのタイムアウトや data の公開失敗のように source を特定できないときは、実行対象のすべてを失敗とみなす。

## ホーム

「今日の重要事項」には次を出す。

- セキュリティアップデート。`/tech` で使用技術を登録していれば関係するもの、未登録なら critical のみ
- 直近 7 日に追加された KEV、直近 7 日の重要度が高い security 記事、90 日以内の EOL
- 7 日以内の経済予定と、経済の総合リスク（総合リスクは開発サーバーだけ）
- 収集が `failed` / `partial`、またはデータが古い source の警告（古いとみなすのは stock が 80 時間、tech と issue が 36 時間、econ が 72 時間を超えたとき）

セキュリティアップデート、KEV、記事のうち、前回の訪問で見ていなかった項目には「新着」を付ける。
訪問日時と見た項目の ID はブラウザの localStorage にだけ保存する。30 分以内の再読み込みは同じ訪問とみなし、初回訪問では付けない。

## 公開する範囲

このリポジトリと公開サイトは公開されているので、市場の数値は公開せず、手元だけで扱う。
公開するのは tech、issue と、econ のニュースと経済予定である。

- stock は ETF も含めてすべて手元だけで扱う。`collect.yml` は収集しない
- econ の指標（Yahoo）と、指標を入力に使うリスク評価と総合リスクも手元だけで扱う。`collect.yml` は `SOPHON_PUBLIC_DATA=1` で収集し、指標を取得せず、リスク評価もしない
- `collect.yml` は `data` ブランチに残る `stock/` と econ の指標・リスク評価のファイルを毎回削除する
- `scripts/build-site.mjs` は、tech、issue と、econ の `news.json`、`events.json`、`meta.json` だけを `dist/` にコピーする
- 本番ビルドでは stock の画面と、econ の指標、リスク評価、総合リスクを出さない。`pnpm dev` ではすべて出る

手元では環境変数 `SOPHON_PUBLIC_DATA` を指定せずに `pnpm collect stock` や `pnpm collect econ` を実行し、`pnpm dev` で見る。
`data/` に `data` ブランチを取り込み直すと、手元で集めたデータは残らないことがある。

## econ の指標の推移

指標の推移は手元だけで扱う（[公開する範囲](#公開する範囲)）。

econ の収集は、指標の日次の値を `data/econ/indicators-history.json` に 90 日分残し、`/econ` に推移のグラフを出す。
30 日以上前の値がない指標は、Yahoo chart API から過去 3 か月分を取り直す。

## stock の収集

J-Quants の規約はデータの再配布を禁じている。
stock は手元で収集して開発サーバーで見る（[公開する範囲](#公開する範囲)）。

`pnpm collect` は `.env` を読まないので、環境変数はシェルで渡す。

```sh
JQUANTS_API_KEY=<key> pnpm collect stock
pnpm dev
```

`.env` に書く場合は、`pnpm collect:local` で読み込ませる。

```sh
pnpm collect:local stock
```

株価の基準日は、既定では実行日の 84 日（12 週間）前で、無料プランに合わせている。
有料の Light プランでは `JQUANTS_LAG_DAYS=0` を指定すると、直近の株価を取る。
画面には、株価の基準日を表示する。

`data/` に `data` ブランチを取り込み直すと、そこにない個別株のファイルは手元に残らないことがある。
成績推移は実行を重ねて蓄積するため、残したい場合は `performance.json` と `performance-state.json` を退避する。

取得する期間は過去 500 日分である。
リクエストの間隔は `/fins/summary` が 1.2 秒、ほかのエンドポイントが 13 秒である。

ランキングは、グレアム流、バフェット流、リンチ流、配当流と、この 4 視点を均等に合算した総合の 5 つを出す。
清原流は、無料プランで流動資産が取れないため無効にしている。
同点の銘柄は、益回り、ROE の高い順、コード順に並べる。

ネットキャッシュは、流動資産が取れないとき、現金同等物から負債（総資産 − 純資産）を引いた値で代替する。
実際より小さく出る保守的な値である。
指標は終値、自己資本比率、営業利益率（直近 12 か月）、増収率（直近の累計と前年同期の累計の比較）も持つ。
計算できない指標は null にし、画面では「—」と表示する。

採点や順位の付け方を変えたときは `run.ts` の `SCORING_VERSION` を上げる。成績推移は指数 100 から記録し直す。

時価総額は、決算の期末日より後、株価の基準日までの株式分割・併合を株式数に反映して計算する。
調整係数は日ごとにしか取れないため、基準日まで 200 日分を `adjustments.json` に蓄積する。
1 回の実行で取得するのは新しい順に最大 60 平日で、出そろうまでは未取得の日の分割・併合が反映されず、ログにその旨が出る。
取得に失敗した日はエラーとして記録し、次回に取り直す。

利益か純資産が欠けている銘柄が全体の 30% を超えると、データは書き出したうえで収集を失敗扱いにする。

`data/stock/` に書くファイルは次のとおり。

| ファイル | 内容 |
|---|---|
| `strategies.json` | 視点の一覧（無効なものを含む） |
| `stocks.json` | 全銘柄の指標 |
| `ranking-<id>.json` | 有効な視点ごとのランキング |
| `stocks/<code>.json` | 銘柄ごとの詳細 |
| `performance.json` | 視点ごとの成績推移 |
| `performance-state.json` | 次回の成績計算に使う持ち越し状態（配信物には含めない） |
| `adjustments.json` | 株式分割・併合の調整係数と取得済みの日（配信物には含めない） |
| `etf.json` | ETF の指標 |
| `latest.json` | RSS で取り込んだ最新の株価、指標、スコア |
| `rss/watchlist.csv`、`rss/quotes.csv` | RSS に渡す一覧と、Excel で保存した値 |

### RSS で最新の株価を取り込む（Windows）

無料プランの株価は約 12 週遅れなので、ランキング上位の銘柄の株価だけを MARKET SPEED II RSS で補える。
対象は、有効な 5 つのランキングの各上位 20 銘柄（重複は 1 つにまとめる）である。
MARKET SPEED II RSS が動く Windows の Excel で使う。

初回の準備は次のとおり。

1. Node 26 以上を入れ、`npm i -g pnpm@12.31.0` を実行する
2. このリポジトリを clone し、`pnpm install` を実行する
3. リポジトリ直下の `.env` に `JQUANTS_API_KEY` を書く。`SOPHON_DATA_DIR` は書かない（`collect:local` は `.env` を読むが `quotes` は読まないので、出力先が食い違う）
4. 別の端末の成績推移を引き継ぐときは、その端末の `data/stock/` を `data/stock/` にコピーする。Mac に退避した `data/stock-published-20261230/stock/` があれば、その中身を使う

使うときの流れは次のとおり。

1. `pnpm collect:local stock` で J-Quants から収集する（最長 40 分ほど。毎回でなくてよい）
2. `pnpm quotes export` で `data/stock/rss/watchlist.csv` を書き出す
3. MARKET SPEED II にログインし、Excel の RSS を接続してから `watchlist.csv` を開く。値が出たら「CSV UTF-8」で `data/stock/rss/quotes.csv` に保存する
4. `pnpm quotes import` で `data/stock/latest.json` を作る
5. `pnpm dev` を起動し、ランキングで見る

収集し直したら、`export` と `import` もやり直す。
`latest.json` の株価基準日がランキングと違うと、画面は最新の株価の列を出さず、取り直しを促す。

ランキングには、最新株価、株価基準日の終値からの騰落率、最新 PER、最新 PBR、配当利回り、最新スコアの列が加わる。
最新の値が付くのは上の対象の銘柄だけで、最新の株価なら上位に入る圏外の銘柄は拾えない。
騰落率が -30% 以下か +50% 以上の銘柄は、株式分割の疑いとして PER、PBR、配当利回り、スコアを出さない。

### ETF

stock の「ETF」タブは、国内と米国の ETF を比較する。点数や推奨は出さない。
データは Yahoo の chart API から過去 5 年分を取り、J-Quants のキーは使わない。

- 分配利回りは、直近 12 か月の分配金合計 ÷ 現在値（税引き前）。
- 騰落率は分配金込み、税引き前。分配金を権利落ち日の終値で再投資して計算する。画面の初期の並びは、円換算の 5 年の降順。
- 画面の騰落率は円換算で、米国 ETF だけドル建て（分配金込み）を下段に併記する。
- 最大下落率と値動きは、分配金を含まない現地通貨の価格で計算する。期間が足りない指標は「—」にする。
- 円換算の騰落率は、`JPY=X` の為替を掛けて計算する。
- Yahoo の分配金に混じる分割前の金額（1 回で価格の 5% を超えるもの）と、数日ずれた重複は、収集時に取り除く。
- 株式分割の前後に Yahoo が返す未調整の値は、収集時に補正する。説明できない段差がある銘柄は失敗扱いにする。
- 取得に失敗した銘柄は、前回の値を残す。

対象と信託報酬は `src/collector/sources/stock/etf-list.ts` に持つ。
信託報酬は運用会社の公式ページで確認した値だけを入れ、確認日と出典 URL を残す。

## tech の収集

悪用が確認された脆弱性は CISA の KEV（Known Exploited Vulnerabilities）カタログから取得する。
記事のタイトルと本文抜粋（300 字まで）に KEV の CVE があれば、重要度を「高」にする。
本文抜粋は要約の入力に使い、要約できた記事からは削除する。

EOL は、サポート中の全版と、終了から 180 日以内の版を残す。

修正版のある脆弱性は GitHub Advisory Database から取得する。
対象は、直近 14 日に公開された severity が critical か high のレビュー済み advisory で、取り下げ済みは除く。
ecosystem は npm、pip、go、composer、rubygems、maven、actions、rust、nuget である。
LLM は使わないので、概要は英語のままになる。
`GITHUB_TOKEN` があればレート制限の緩和に使い、なくても動く。

記事の画面は、上から KEV、セキュリティアップデート、EOL、記事一覧の順に並ぶ。
セキュリティアップデートは、KEV 掲載、severity、EPSS の順に並べる。
記事一覧は既定で security だけを表示し、全カテゴリは `?category=all` で表す。重要度でも絞り込める。
検索はタイトル、要約、配信元、CVE を対象にする。
EOL の残り日数は表示時に計算する。180 日以内の版と終了済みの版を近い順に出し、残りは折りたたむ。

「使用技術を設定」で、製品名とパッケージを登録できる。
`package.json` を貼り付けると、`dependencies` と `devDependencies` を npm パッケージとして取り込む。
登録内容はブラウザの localStorage にだけ保存し、外部へ送らない。
登録すると、該当する項目を先頭に寄せて「関係あり」の印を付ける。
「関係ありだけ表示」は `?mine=true` で表す。

- セキュリティアップデートは、ecosystem とパッケージ名の完全一致で判定する。影響範囲に使用中の版が入るかは判定しない
- KEV、EOL、記事は、登録した製品名の単語一致で判定する。パッケージ名は使わないので、記事なども絞り込むには製品名を登録する

ダイジェストは、直近 7 日に公開され、過去 3 日のダイジェストに載っていない記事から作る。日付は JST である。

`data/tech/` に書くファイルは次のとおり。

| ファイル | 内容 |
|---|---|
| `articles.json` | 記事と要約 |
| `eol.json` | 製品ごとのサポート期限 |
| `kev.json` | 直近 30 日に KEV へ追加された脆弱性。取得に失敗した回は前回の内容を残す |
| `advisories.json` | 直近 14 日に公開された脆弱性と、パッケージごとの影響範囲・修正版。取得に失敗した回は前回の内容を残す |
| `digest-latest.json` | 最新のダイジェスト |
| `digest/<date>.json`、`digest/index.json` | 日付ごとのダイジェストと、その一覧 |

## secrets

Settings > Secrets and variables > Actions に登録する。

| secret | 用途 |
|---|---|
| `GEMINI_API_KEY` | Gemini の API キー |
| `GROQ_API_KEY` | Groq の API キー |
| `RSSHUB_URL` | RSSHub の URL |
| `LLM_PROVIDER` | 任意。`groq` か `gemini` を指定する |

## LLM の既定

LLM は、キーが設定されているプロバイダを次の順に選ぶ。

1. Groq（`GROQ_API_KEY`）。モデルは `openai/gpt-oss-120b`
2. Gemini（`GEMINI_API_KEY`）。モデルは `gemini-flash-latest`
3. どちらのキーもなければ、LLM を使う処理を飛ばす

`LLM_PROVIDER` で指定したプロバイダのキーがあれば、その指定が優先される。
モデルは環境変数 `LLM_MODEL` で上書きできる。
