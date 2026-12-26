import type { Etf } from '../../../shared/schema/etf';

export type EtfEntry = Pick<
  Etf,
  'code' | 'name' | 'market' | 'category' | 'expenseRatioPct' | 'expenseRatioCheckedAt' | 'expenseRatioUrl'
> & { symbol: string };

// 信託報酬は運用会社の公式ページ・資料で確認した値（国内は税込）だけを入れ、確認できないものは null にする
const CHECKED_AT = '2026-12-26';

const entry =
  (market: EtfEntry['market'], suffix: string) =>
  (
    code: string,
    name: string,
    category: EtfEntry['category'],
    expenseRatioPct: number | null,
    expenseRatioUrl: string | null,
  ): EtfEntry => ({
    code,
    symbol: `${code}${suffix}`,
    name,
    market,
    category,
    expenseRatioPct,
    expenseRatioCheckedAt: expenseRatioPct === null ? null : CHECKED_AT,
    expenseRatioUrl,
  });

const jp = entry('JP', '.T');
const us = entry('US', '');

export const ETF_LIST: readonly EtfEntry[] = [
  jp('1306', 'NEXT FUNDS TOPIX連動型上場投信', 'index', 0.0546, 'https://nextfunds.jp/lineup/1306/'),
  jp('1475', 'iシェアーズ・コア TOPIX ETF', 'index', 0.0495, 'https://www.blackrock.com/jp/individual/ja/literature/fact-sheet/1475-ishares-core-topix-etf-fund-fact-sheet-ja-jp.pdf'),
  jp('1321', 'NEXT FUNDS 日経225連動型上場投信', 'index', 0.08239, 'https://nextfunds.jp/lineup/1321/'),
  jp('2558', 'MAXIS米国株式（S&P500）上場投信', 'index', 0.066, 'https://www.am.mufg.jp/pdf/koumokuromi/182558/182558_20260123.pdf'),
  jp('2559', 'MAXIS全世界株式（オール・カントリー）上場投信', 'index', 0.0858, 'https://www.am.mufg.jp/pdf/koumokuromi/182559/182559_20260908.pdf'),
  jp('1655', 'iシェアーズ S&P 500 米国株 ETF', 'index', 0.066, 'https://www.blackrock.com/jp/individual/ja/literature/fact-sheet/1655-ishares-s-p-500-etf-fund-fact-sheet-ja-jp.pdf'),
  jp('2631', 'MAXISナスダック100上場投信', 'index', 0.22, 'https://www.am.mufg.jp/pdf/koumokuromi/182631/182631_20260908.pdf'),
  jp('1545', 'NEXT FUNDS NASDAQ-100（為替ヘッジなし）連動型上場投信', 'index', 0.22, 'https://nextfunds.jp/lineup/1545/'),
  jp('1489', 'NEXT FUNDS 日経平均高配当株50指数連動型上場投信', 'dividend', 0.308, 'https://nextfunds.jp/lineup/1489/'),
  jp('1577', 'NEXT FUNDS 野村日本株高配当70連動型上場投信', 'dividend', 0.352, 'https://nextfunds.jp/lineup/1577/'),
  jp('1698', '上場インデックスファンド日本高配当（東証配当フォーカス100）', 'dividend', 0.308, 'https://www.amova-am.com/api/reports/prospectus?fundcode=616982'),
  jp('1478', 'iシェアーズ MSCI ジャパン高配当利回り ETF', 'dividend', 0.209, 'https://www.blackrock.com/jp/individual/ja/literature/fact-sheet/1478-ishares-msci-japan-high-dividend-etf-fund-fact-sheet-ja-jp.pdf'),
  jp('1494', 'One ETF 高配当日本株', 'dividend', 0.308, 'https://www.am-one.co.jp/fund/pdf/313005/313005_pr_c.pdf'),
  jp('2564', 'グローバルX MSCIスーパーディビィデンド-日本株式 ETF', 'dividend', 0.429, 'https://globalxetfs.co.jp/funds/2564/'),
  jp('2529', 'NEXT FUNDS 野村株主還元70連動型上場投信', 'dividend', 0.308, 'https://nextfunds.jp/lineup/2529/'),
  jp('1343', 'NEXT FUNDS 東証REIT指数連動型上場投信', 'reit', 0.1705, 'https://nextfunds.jp/lineup/1343/'),
  jp('1540', '純金上場信託（金の果実）', 'gold', 0.44, 'https://kikinzoku.tr.mufg.jp/ja/lineup/gold.html'),
  us('VOO', 'Vanguard S&P 500 ETF', 'index', 0.03, 'https://fund-docs.vanguard.com/F0968.pdf'),
  us('VTI', 'Vanguard Morningstar Total Stock Market ETF', 'index', 0.03, 'https://fund-docs.vanguard.com/F0970.pdf'),
  us('VT', 'Vanguard Total World Stock ETF', 'index', 0.06, 'https://fund-docs.vanguard.com/F3141.pdf'),
  us('VXUS', 'Vanguard Total International Stock ETF', 'index', 0.05, 'https://fund-docs.vanguard.com/F3369.pdf'),
  us('QQQ', 'Invesco QQQ ETF', 'index', 0.18, 'https://www.invesco.com/qqq-etf/en/home.html'),
  us('VYM', 'Vanguard High Dividend Yield ETF', 'dividend', 0.04, 'https://fund-docs.vanguard.com/F0923.pdf'),
  us('HDV', 'iShares Core High Dividend ETF', 'dividend', 0.08, 'https://www.ishares.com/us/products/239563/ishares-core-high-dividend-etf'),
  us('SCHD', 'Schwab U.S. Dividend Equity ETF', 'dividend', null, null),
  us('SPYD', 'State Street SPDR Portfolio S&P 500 High Dividend ETF', 'dividend', 0.07, 'https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-portfolio-sp-500-high-dividend-etf-spyd'),
  us('VIG', 'Vanguard Dividend Appreciation ETF', 'dividend', 0.04, 'https://fund-docs.vanguard.com/F0920.pdf'),
  us('DGRO', 'iShares Core Dividend Growth ETF', 'dividend', 0.08, 'https://www.ishares.com/us/products/264623/ishares-core-dividend-growth-etf'),
  us('AGG', 'iShares Core U.S. Aggregate Bond ETF', 'bond', 0.03, 'https://www.ishares.com/us/products/239458/ishares-core-total-us-bond-market-etf'),
  us('BND', 'Vanguard Total Bond Market ETF', 'bond', 0.03, 'https://fund-docs.vanguard.com/F0928.pdf'),
];
