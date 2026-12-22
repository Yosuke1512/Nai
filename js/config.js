// 接続先と表示用の定数

export const SOURCES = {
  prod: {
    ws: 'wss://api.p2pquake.net/v2/ws',
    history: 'https://api.p2pquake.net/v2/history',
    jma: 'https://api.p2pquake.net/v2/jma/quake',
  },
  sandbox: {
    ws: 'wss://api-realtime-sandbox.p2pquake.net/v2/ws',
    history: 'https://api-v2-sandbox.p2pquake.net/v2/history',
    jma: null, // サンドボックスは /history のみ
  },
};
export const JMA_PAGE_SIZE = 100;
export const JMA_INITIAL_PAGES = 2; // /jma は 10 リクエスト/分 の制限がある
export const JMA_INITIAL_OFFSET = 90; // 最新100件は /history で取るので、重なりを少し残して飛ばす
export const HOUR = 3600e3;
export const DAY = 24 * HOUR;
export const JST_OFFSET = 9 * HOUR;
export const PREFS_KEY = 'quake-monitor:prefs:v1';

// 気象庁の震度の配色
export const SCALE = {
  0: { label: '0', color: '#FFFFFF' },
  10: { label: '1', color: '#F2F2FF' },
  20: { label: '2', color: '#00AAFF' },
  30: { label: '3', color: '#0041FF' },
  40: { label: '4', color: '#FAE696' },
  45: { label: '5弱', color: '#FFE600' },
  46: { label: '5弱以上', color: '#FFE600' },
  50: { label: '5強', color: '#FF9900' },
  55: { label: '6弱', color: '#FF2800' },
  60: { label: '6強', color: '#A50021' },
  70: { label: '7', color: '#B40068' },
};
export const SCALE_UNKNOWN = { label: '−', color: '#9a9893' };
export const LEGEND_SCALES = [10, 20, 30, 40, 45, 50, 55, 60, 70];
export const TYPE_LABEL = {
  ScalePrompt: '震度速報',
  Destination: '震源に関する情報',
  ScaleAndDestination: '震度・震源に関する情報',
  DetailScale: '各地の震度に関する情報',
  Foreign: '遠地地震に関する情報',
  Other: 'その他の情報',
};
export const TSUNAMI_LABEL = {
  None: 'なし',
  Unknown: '不明',
  Checking: '調査中',
  NonEffective: '若干の海面変動（被害の心配なし）',
  Watch: '津波注意報',
  Warning: '津波警報等',
};
export const TSUNAMI_GRADE = {
  MajorWarning: { label: '大津波警報', order: 0 },
  Warning: { label: '津波警報', order: 1 },
  Watch: { label: '津波注意報', order: 2 },
  Unknown: { label: '種類不明', order: 3 },
};
