// 株価や指標は再配布できず公開サイトに出せないため、開発サーバーでだけ出す
export const showsMarketData = (): boolean => import.meta.env.DEV;
