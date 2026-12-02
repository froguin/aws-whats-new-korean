import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import AppLayout from '@cloudscape-design/components/app-layout';
import Box from '@cloudscape-design/components/box';
import Alert from '@cloudscape-design/components/alert';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Link from '@cloudscape-design/components/link';
import Pagination from '@cloudscape-design/components/pagination';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import TopNavigation from '@cloudscape-design/components/top-navigation';
import Button from '@cloudscape-design/components/button';
import Header from '@cloudscape-design/components/header';
import PropertyFilter from '@cloudscape-design/components/property-filter';
import Badge from '@cloudscape-design/components/badge';
import ColumnLayout from '@cloudscape-design/components/column-layout';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import Flashbar from '@cloudscape-design/components/flashbar';
import Popover from '@cloudscape-design/components/popover';
import { applyMode, Mode } from '@cloudscape-design/global-styles';

// 화면 폭에 따라 한쪽만 쓰는 Table(PC)/Cards(모바일)와 설정 모달은 필요할 때 따로 내려받는다.
// 제네릭 컴포넌트의 타입이 지워지지 않도록 원래 타입으로 단언한다.
const Table = lazy(() => import('@cloudscape-design/components/table')) as unknown as typeof import('@cloudscape-design/components/table').default;
const SplitPanel = lazy(() => import('@cloudscape-design/components/split-panel')) as unknown as typeof import('@cloudscape-design/components/split-panel').default;
const Cards = lazy(() => import('@cloudscape-design/components/cards')) as unknown as typeof import('@cloudscape-design/components/cards').default;
const CollectionPreferences = lazy(() => import('@cloudscape-design/components/collection-preferences')) as unknown as typeof import('@cloudscape-design/components/collection-preferences').default;

interface Summary { what_changed?: string; why_it_matters?: string }
interface Article {
  id: string; title: string; titleEn: string;
  summary: string | Summary; description: string;
  target: string; features: string; regions: string;
  status: string; url: string; pubDate: string;
}

function getStatusLabel(s: string): string {
  const raw = (s || '').replace(/[\[\]"]/g, '').trim().toLowerCase();
  // 베타는 '미리보기'로 흡수한다(실데이터상 0.4%, 정식 출시 이전 단계라는 의미는 동일).
  if (raw.includes('preview') || raw.includes('미리보기') || raw.includes('beta') || raw.includes('베타')) return '미리보기';
  if (raw.includes('retired') || raw.includes('deprecated') || raw.includes('지원 종료')) return '지원 종료';
  return '정식 출시'; // GA/launched 및 그 외(미매칭) 전부
}
function getStatusType(s: string): 'success' | 'info' | 'warning' | 'error' {
  const label = getStatusLabel(s);
  if (label === '미리보기') return 'info';
  if (label === '지원 종료') return 'error';
  return 'success';
}
function getSummary(s: string | Summary | null | undefined): string {
  if (!s) return '';
  if (typeof s === 'string') return s;
  return [s.what_changed, s.why_it_matters].filter(Boolean).join(' ');
}
function getWhatChanged(s: string | Summary | null | undefined): string {
  if (!s) return '';
  if (typeof s === 'string') return s;
  return s.what_changed || '';
}
function getWhyItMatters(s: string | Summary | null | undefined): string {
  if (!s) return '';
  if (typeof s === 'string') return '';
  return s.why_it_matters || '';
}

const shortDateFmt = new Intl.DateTimeFormat('ko-KR', { month: 'short', day: 'numeric' });
const fullDateFmt = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' });
function formatDate(d: string): string {
  if (!d) return '';
  const date = new Date(d);
  if (isNaN(date.getTime())) return '';
  return (date.getFullYear() === new Date().getFullYear() ? shortDateFmt : fullDateFmt).format(date);
}
function timeAgo(d: string): string {
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return '방금 전';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}일 전`;
  if (days < 30) return `${Math.floor(days / 7)}주 전`;
  if (days < 365) return `${Math.floor(days / 30)}개월 전`;
  return `${Math.floor(days / 365)}년 전`;
}
// 리전 코드 -> 한국어 이름. functions/region-resolver/handler.js의 표와 같다.
// 표에 이름이 없던 시절 코드(예: ap-southeast-7)로 저장된 기사도 이름으로 보이게 한다.
// 상용 리전이 없는 출시(GovCloud·European Sovereign Cloud 전용)는 'AWS GovCloud(미국)'처럼 파티션 이름이 저장되고,
// 표에 없는 값이므로 그대로 표시되어 리전 필터 옵션에도 나타난다. 전체 리전에는 포함되지 않는다.
const REGION_NAMES: Record<string, string> = {
  'us-east-1': '미국 동부(버지니아 북부)', 'us-east-2': '미국 동부(오하이오)',
  'us-west-1': '미국 서부(북부 캘리포니아)', 'us-west-2': '미국 서부(오레곤)',
  'ap-northeast-1': '아시아 태평양(도쿄)', 'ap-northeast-2': '아시아 태평양(서울)',
  'ap-northeast-3': '아시아 태평양(오사카)', 'ap-southeast-1': '아시아 태평양(싱가포르)',
  'ap-southeast-2': '아시아 태평양(시드니)', 'ap-southeast-3': '아시아 태평양(자카르타)',
  'ap-southeast-4': '아시아 태평양(멜버른)', 'ap-southeast-5': '아시아 태평양(말레이시아)',
  'ap-southeast-6': '아시아 태평양(뉴질랜드)', 'ap-southeast-7': '아시아 태평양(태국)',
  'ap-south-1': '아시아 태평양(뭄바이)', 'ap-south-2': '아시아 태평양(하이데라바드)',
  'ap-east-1': '아시아 태평양(홍콩)', 'ap-east-2': '아시아 태평양(타이베이)',
  'eu-west-1': '유럽(아일랜드)', 'eu-west-2': '유럽(런던)', 'eu-west-3': '유럽(파리)',
  'eu-central-1': '유럽(프랑크푸르트)', 'eu-central-2': '유럽(취리히)',
  'eu-north-1': '유럽(스톡홀름)', 'eu-south-1': '유럽(밀라노)', 'eu-south-2': '유럽(스페인)',
  'ca-central-1': '캐나다(중부)', 'ca-west-1': '캐나다 서부(캘거리)',
  'sa-east-1': '남아메리카(상파울루)',
  'mx-central-1': '멕시코(중부)',
  'me-south-1': '중동(바레인)', 'me-central-1': '중동(UAE)',
  'af-south-1': '아프리카(케이프타운)', 'il-central-1': '이스라엘(텔아비브)',
  'us-gov-west-1': 'AWS GovCloud(미국-서부)', 'us-gov-east-1': 'AWS GovCloud(미국-동부)',
  'cn-north-1': '중국(베이징)', 'cn-northwest-1': '중국(닝샤)',
  'eusc-de-east-1': 'AWS European Sovereign Cloud(독일)',
};
// 번역기는 글로벌 서비스나 리전이 불명확한 기사에 '모든 AWS 리전'을 저장한다.
// 화면에는 '전체 리전'으로 보이고, 리전 필터와 검색에서는 상용 리전 전체를 가진 것으로 본다.
const ALL_REGIONS_STORED = '모든 AWS 리전';
const ALL_REGIONS_LABEL = '전체 리전';
// 상용 리전만(리전 해석기와 같은 기준): 중국, GovCloud, European Sovereign Cloud는 별도 파티션이라 뺀다.
const COMMERCIAL_REGION_NAMES = Object.entries(REGION_NAMES)
  .filter(([code]) => !/^(cn|us-gov|eusc)-/.test(code))
  .map(([, name]) => name);

// 화면용: 표, 상세, 필터 드롭다운 옵션
function parseRegions(r: string): string[] {
  if (!r) return [];
  const names = r.split(/[,;]/).map(s => s.trim()).filter(Boolean)
    // 리전 해석기가 상용 리전만 남기기 전에 저장된 별도 파티션 코드(European Sovereign Cloud)는 뺀다.
    .filter(s => !/^eusc-/.test(s))
    .map(s => (s === ALL_REGIONS_STORED ? ALL_REGIONS_LABEL : REGION_NAMES[s] || s));
  return [...new Set(names)];
}

// 필터·검색용: '전체 리전' 기사는 상용 리전 이름을 모두 가진 것으로 본다.
// 예전 문구('모든 AWS 리전')로 검색해도 걸리게 원래 저장값도 넣는다.
function regionsForMatch(r: string): string[] {
  const list = parseRegions(r);
  return list.includes(ALL_REGIONS_LABEL)
    ? [...new Set([...list, ALL_REGIONS_STORED, ...COMMERCIAL_REGION_NAMES])]
    : list;
}

// 지연 로딩한 청크를 끝내 받지 못하면 빈 화면 대신 다시 불러오기 안내를 보여준다.
class ChunkErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Box textAlign="center" padding="l">
        <SpaceBetween size="s">
          <Box>화면을 불러오지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.</Box>
          <Button iconName="refresh" onClick={() => window.location.reload()}>새로고침</Button>
        </SpaceBetween>
      </Box>
    );
  }
}

// 기사 퍼머링크. id는 기사 GUID의 SHA-1(40자)이며 주소는 https://whats-new.awskr.net/#a/<id> 형식이다.
// 다른 사이트(reinvent.awskr.net 등)도 이 형식으로 링크하므로 바꾸지 않는다.
function permalinkId(hash: string): string | null {
  const m = hash.match(/^#a\/([0-9a-f]{40})$/i);
  return m ? m[1].toLowerCase() : null;
}
function articlePermalink(id: string): string {
  return `${window.location.origin}/#a/${id}`;
}

function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 768px)').matches);
  useEffect(() => {
    const mql = window.matchMedia('(max-width: 768px)');
    const h = (e: MediaQueryListEvent) => setMobile(e.matches);
    mql.addEventListener('change', h);
    return () => mql.removeEventListener('change', h);
  }, []);
  return mobile;
}

// ── PropertyFilter definitions ──
const FILTERING_PROPERTIES = [
  { key: 'status', propertyLabel: '상태', groupValuesLabel: '상태 값', operators: ['=', '!='] as const },
  { key: 'target', propertyLabel: '대상', groupValuesLabel: '대상 값', operators: ['=', '!=', ':'] as const },
  { key: 'regions', propertyLabel: '리전', groupValuesLabel: '리전 값', operators: ['=', ':'] as const },
  { key: 'title', propertyLabel: '제목', groupValuesLabel: '제목 값', operators: [':'] as const },
];

const COLUMN_DEFS = [
  {
    id: 'status', header: '상태', width: 72, sortingField: 'status',
    cell: (item: Article) => <StatusIndicator type={getStatusType(item.status)}>{getStatusLabel(item.status)}</StatusIndicator>,
  },
  {
    id: 'pubDate', header: '날짜', width: 80, sortingField: 'pubDate',
    cell: (item: Article) => (
      <SpaceBetween direction="vertical" size="xxxs">
        <Box>{formatDate(item.pubDate)}</Box>
        <Box fontSize="body-s" color="text-body-secondary">{timeAgo(item.pubDate)}</Box>
      </SpaceBetween>
    ),
  },
  {
    id: 'title', header: '제목', sortingField: 'title',
    // 줄 바꿈 설정이 꺼져 있어도 제목은 줄을 바꾼다. 긴 제목이 표를 화면보다 넓혀
    // 오른쪽 리전 칸을 밀어내고 가로 스크롤을 만드는 것을 막는다.
    cell: (item: Article) => (
      <div style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
        <SpaceBetween direction="vertical" size="xxxs">
          <Box fontWeight="bold">{item.title || item.titleEn}</Box>
          {item.titleEn && item.title !== item.titleEn && (
            <Box fontSize="body-s" color="text-body-secondary">{item.titleEn}</Box>
          )}
        </SpaceBetween>
      </div>
    ),
  },
  {
    id: 'target', header: '대상', width: 130,
    cell: (item: Article) => item.target ? <Box fontSize="body-s">{item.target}</Box> : <Box>-</Box>,
  },
  {
    id: 'regions', header: '리전', width: 200, minWidth: 160,
    cell: (item: Article) => {
      const regions = parseRegions(item.regions);
      if (regions.length === 0) return <Box>-</Box>;
      const text = regions.join(', ');
      if (text.length <= 15) return <Box fontSize="body-s" color="text-body-secondary">{text}</Box>;
      return (
        <div onClick={e => e.stopPropagation()}>
          <Popover
            dismissButton={false} position="top" size="medium"
            triggerType="text"
            content={<Box fontSize="body-s">{text}</Box>}
          >
          <Box fontSize="body-s" color="text-body-secondary">
            {/* 셀 너비보다 길어지면 잘리지 않고 말줄임표로 줄인다. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, maxWidth: 176 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                {regions.length <= 2 ? text : regions[0]}
              </span>
              {regions.length > 2 && <Badge>+{regions.length - 1}</Badge>}
            </div>
          </Box>
          </Popover>
        </div>
      );
    },
  },
  {
    id: 'features', header: '주요 기능', width: 220,
    cell: (item: Article) => <Box fontSize="body-s" color="text-body-secondary">{item.features || '-'}</Box>,
  },
  {
    id: 'titleEn', header: '영문 제목', width: 280,
    cell: (item: Article) => <Box fontSize="body-s" color="text-body-secondary">{item.titleEn || '-'}</Box>,
  },
];

const DEFAULT_VISIBLE = ['status', 'pubDate', 'title', 'regions'];
const PAGE_SIZE_OPTIONS = [
  { value: 10, label: '10개' },
  { value: 25, label: '25개' },
  { value: 50, label: '50개' },
  { value: 100, label: '100개' },
];

export default function App() {
  const [items, setItems] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [selectedItems, setSelectedItems] = useState<Article[]>([]);
  const [splitOpen, setSplitOpen] = useState(false);
  const [sortingColumn, setSortingColumn] = useState<{ sortingField: string }>({ sortingField: 'pubDate' });
  const [sortingDescending, setSortingDescending] = useState(true);
  const [flashItems, setFlashItems] = useState<any[]>([]);
  const isMobile = useIsMobile();

  // PropertyFilter state
  const [query, setQuery] = useState<any>({ tokens: [], operation: 'and' });
  // CollectionPreferences state
  const [preferences, setPreferences] = useState({
    pageSize: 10,
    visibleContent: DEFAULT_VISIBLE,
    wrapLines: false,
    stripedRows: true,
  });
  const pageSize = isMobile ? 15 : preferences.pageSize;

  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem('theme');
    return saved ? saved === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
  });

  useEffect(() => {
    applyMode(dark ? Mode.Dark : Mode.Light);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    const mql = matchMedia('(prefers-color-scheme: dark)');
    const h = (e: MediaQueryListEvent) => setDark(e.matches);
    mql.addEventListener('change', h);
    return () => mql.removeEventListener('change', h);
  }, []);

  const fetchArticles = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError(null);
    try {
      // Static snapshot published to the site bucket by the backend publisher
      // (articles.json). Visitors read this cached file via CloudFront instead
      // of calling the runtime API, so no per-request compute is involved.
      const r: Response = await fetch(`/articles.json?t=${Date.now()}`, { signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d: { items?: Article[] } = await r.json();
      const all: Article[] = d.items || [];
      setItems(all);
      setFlashItems([{ type: 'success', content: `${all.length}개의 새로운 소식을 불러왔습니다.`, dismissible: true, dismissLabel: '닫기', onDismiss: () => setFlashItems([]), id: 'load-success' }]);
    } catch (e: any) {
      if (signal?.aborted) return;
      const msg = e.message?.startsWith('HTTP 5') ? '서버 오류가 발생했습니다.' :
                  e.message?.startsWith('HTTP 4') ? '요청을 처리할 수 없습니다.' :
                  '네트워크 연결을 확인해주세요.';
      setError(msg);
      setFlashItems([{ type: 'error', content: msg, dismissible: true, dismissLabel: '닫기', onDismiss: () => setFlashItems([]), id: 'load-error' }]);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchArticles(controller.signal);
    return () => controller.abort();
  }, [fetchArticles]);

  useEffect(() => {
    document.title = selectedItems[0]
      ? `${selectedItems[0].title} — AWS 새로운 소식 한국어 요약`
      : "AWS 새로운 소식 한국어 요약";
  }, [selectedItems]);

  // ── Permalink: #a/<기사 id> 로 열면 그 기사를 선택해 상세를 연다 ──
  // 기사를 고르면 주소도 그 기사로 바꿔(replaceState) 그대로 복사·공유할 수 있게 한다.
  // 처음 불러온 뒤, 새로고침으로 목록이 바뀐 뒤, 열린 탭에서 주소의 #a/<id>만 바꿨을 때(hashchange) 모두 적용한다.
  const [permalinkDone, setPermalinkDone] = useState(false);
  const openPermalink = useCallback(() => {
    const id = permalinkId(window.location.hash);
    if (!id) return;
    const found = items.find(i => i.id === id);
    if (!found) {
      setFlashItems([{ type: 'warning', content: '링크한 소식을 찾지 못했습니다. 목록에서 찾아보세요.', dismissible: true, dismissLabel: '닫기', onDismiss: () => setFlashItems([]), id: 'permalink-missing' }]);
      return;
    }
    // 정렬·필터가 바뀌었을 수 있으니 필터를 풀고 기본 정렬(최신순)에서 그 기사가 있는 페이지로 이동한다.
    setQuery({ tokens: [], operation: 'and' });
    setSortingColumn({ sortingField: 'pubDate' });
    setSortingDescending(true);
    const index = [...items].sort((a, b) => (b.pubDate || '').localeCompare(a.pubDate || '')).findIndex(i => i.id === id);
    setPage(Math.floor(Math.max(0, index) / pageSize) + 1);
    setSelectedItems([found]);
    setSplitOpen(true);
  }, [items, pageSize]);
  useEffect(() => {
    if (loading || !items.length) return;
    openPermalink();
    setPermalinkDone(true);
  }, [items, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!permalinkDone) return;
    window.addEventListener('hashchange', openPermalink);
    return () => window.removeEventListener('hashchange', openPermalink);
  }, [openPermalink, permalinkDone]);
  useEffect(() => {
    if (!permalinkDone) return;
    const id = selectedItems[0]?.id;
    const next = id ? `#a/${id}` : '';
    if (window.location.hash !== next) {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}${next}`);
    }
  }, [selectedItems, permalinkDone]);
  const copyPermalink = (item: Article) => {
    const url = articlePermalink(item.id);
    const fallback = () => { window.prompt('이 링크를 복사하세요', url); };
    if (!navigator.clipboard?.writeText) { fallback(); return; }
    navigator.clipboard.writeText(url).then(
      () => setFlashItems([{ type: 'success', content: '링크를 복사했습니다.', dismissible: true, dismissLabel: '닫기', onDismiss: () => setFlashItems([]), id: 'permalink-copied' }]),
      fallback,
    );
  };

  // ── Filtering ──
  // PropertyFilter는 element query 기반으로 좁은 화면에서도 스스로 반응형 렌더링하므로,
  // PC/모바일 모두 동일한 query(PropertyFilter) 기반 필터 로직을 사용한다.
  const filtered = useMemo(() => {
    let result = items;

    if (query.tokens.length > 0) {
      result = result.filter(item => {
        const checks = query.tokens.map((token: any) => {
          const t = (token.value || '').toLowerCase();

          // Free-text token (no property selected): search across all text fields
          if (!token.propertyKey) {
            if (!t) return true;
            const haystack = [
              item.title, item.titleEn, getSummary(item.summary),
              item.features, item.target, regionsForMatch(item.regions).join(', '),
            ].filter(Boolean).join(' ').toLowerCase();
            const matched = haystack.includes(t);
            return token.operator === '!=' ? !matched : matched;
          }

          // 리전은 화면·필터 옵션과 같은 이름 목록으로 비교한다(저장된 코드도 이름으로 바꿔서).
          // '='와 '!='는 여러 리전 중 하나와 같은지 본다. '전체 리전' 기사는 모든 상용 리전에 걸린다.
          if (token.propertyKey === 'regions') {
            const list = regionsForMatch(item.regions).map(r => r.toLowerCase());
            if (token.operator === '=') return list.includes(t);
            if (token.operator === '!=') return !list.includes(t);
            if (token.operator === ':') return list.join(', ').includes(t);
            return true;
          }

          let value = '';
          if (token.propertyKey === 'status') value = getStatusLabel(item.status);
          else if (token.propertyKey === 'target') value = item.target || '';
          else if (token.propertyKey === 'title') value = `${item.title} ${item.titleEn}`;
          else return true;

          const v = value.toLowerCase();
          if (token.operator === '=') return v === t;
          if (token.operator === '!=') return v !== t;
          if (token.operator === ':') return v.includes(t);
          return true;
        });
        return query.operation === 'and' ? checks.every(Boolean) : checks.some(Boolean);
      });
    }

    // Sort
    const field = sortingColumn.sortingField as keyof Article;
    result = [...result].sort((a, b) => {
      let va = '', vb = '';
      if (field === 'status') { va = getStatusLabel(a.status); vb = getStatusLabel(b.status); }
      else { va = (a[field] || '') as string; vb = (b[field] || '') as string; }
      return sortingDescending ? vb.localeCompare(va) : va.localeCompare(vb);
    });
    return result;
  }, [items, query, sortingColumn, sortingDescending]);

  const paged = useMemo(() => filtered.slice((page - 1) * pageSize, page * pageSize), [filtered, page, pageSize]);
  const detail = selectedItems[0];
  const latestDate = items[0]?.pubDate;

  // ── Unique values for PropertyFilter ──
  const filteringOptions = useMemo(() => {
    const statuses = [...new Set(items.map(i => getStatusLabel(i.status)))].sort();
    const targets = [...new Set(items.map(i => i.target).filter(Boolean))].sort();
    const regions = [...new Set(items.flatMap(i => parseRegions(i.regions)))].sort();
    return [
      ...statuses.map(v => ({ propertyKey: 'status', value: v })),
      ...targets.map(v => ({ propertyKey: 'target', value: v })),
      ...regions.map(v => ({ propertyKey: 'regions', value: v })),
    ];
  }, [items]);

  const selectItem = (item: Article) => { setSelectedItems([item]); setSplitOpen(true); };
  const onSelectionChange = ({ detail: d }: any) => {
    setSelectedItems(d.selectedItems);
    setSplitOpen(d.selectedItems.length > 0);
  };

  // ── i18n ──
  const splitPanelI18n = {
    preferencesTitle: '패널 설정', preferencesPositionLabel: '패널 위치',
    preferencesPositionDescription: '패널 표시 위치를 선택합니다.',
    preferencesPositionSide: '오른쪽', preferencesPositionBottom: '아래',
    preferencesConfirm: '확인', preferencesCancel: '취소',
    closeButtonAriaLabel: '상세 패널 닫기', openButtonAriaLabel: '상세 패널 열기',
    resizeHandleAriaLabel: '상세 패널 크기 조절',
  };
  const paginationAriaLabels = { nextPageLabel: '다음 페이지', previousPageLabel: '이전 페이지', pageLabel: (p: number) => `${p}페이지` };

  // ── SplitPanel detail ──
  const detailRegions = useMemo(() => detail ? parseRegions(detail.regions) : [], [detail]);
  const splitPanel = detail ? (
    <SplitPanel header={detail.title || detail.titleEn} hidePreferencesButton i18nStrings={splitPanelI18n}>
      <ColumnLayout columns={2} variant="text-grid">
        <SpaceBetween size="m">
          <KeyValuePairs
            columns={2}
            items={[
              { label: '상태', value: <StatusIndicator type={getStatusType(detail.status)}>{getStatusLabel(detail.status)}</StatusIndicator> },
              { label: '날짜', value: <Box>{formatDate(detail.pubDate)} <Box display="inline-block" color="text-body-secondary" fontSize="body-s">({timeAgo(detail.pubDate)})</Box></Box> },
              ...(detail.target ? [{ label: '대상', value: detail.target }] : []),
              ...(detailRegions.length > 0 ? [{ label: '리전', value: <Box fontSize="body-s">{detailRegions.join(', ')}</Box> }] : []),
            ]}
          />
          {detail.titleEn && detail.title !== detail.titleEn && (
            <Box color="text-body-secondary" fontSize="body-s">{detail.titleEn}</Box>
          )}
          <SpaceBetween direction="horizontal" size="m" alignItems="center">
            <Link href={detail.url} external>AWS 원문 보기</Link>
            <Button iconName="copy" variant="inline-link" onClick={() => copyPermalink(detail)}>링크 복사</Button>
          </SpaceBetween>
        </SpaceBetween>
        <SpaceBetween size="m">
          {getWhatChanged(detail.summary) && (
            <Box><Box variant="awsui-key-label">변경 사항</Box><Box>{getWhatChanged(detail.summary)}</Box></Box>
          )}
          {getWhyItMatters(detail.summary) && (
            <Box><Box variant="awsui-key-label">중요한 이유</Box><Box>{getWhyItMatters(detail.summary)}</Box></Box>
          )}
          {!getWhatChanged(detail.summary) && !getWhyItMatters(detail.summary) && getSummary(detail.summary) && (
            <Box><Box variant="awsui-key-label">요약</Box><Box>{getSummary(detail.summary)}</Box></Box>
          )}
          {detail.features && (
            <Box><Box variant="awsui-key-label">주요 기능</Box><Box>{detail.features}</Box></Box>
          )}
        </SpaceBetween>
      </ColumnLayout>
    </SplitPanel>
  ) : (
    <SplitPanel header="상세 정보" hidePreferencesButton i18nStrings={splitPanelI18n}>
      <Box textAlign="center" color="text-body-secondary" padding="l">
        목록에서 항목을 선택하면 상세 내용이 여기에 표시됩니다.
      </Box>
    </SplitPanel>
  );

  // ── Empty state ──
  const hasFilter = query.tokens.length > 0;
  const clearFilter = () => { setQuery({ tokens: [], operation: 'and' }); setPage(1); };
  const emptyContent = error ? (
    <Box textAlign="center" padding="l">
      <Alert type="error" action={<Button onClick={() => fetchArticles()} iconName="refresh">다시 시도</Button>}>{error}</Alert>
    </Box>
  ) : hasFilter ? (
    <Box textAlign="center" padding="l">
      <SpaceBetween size="s">
        <Box fontWeight="bold">검색 결과가 없습니다.</Box>
        <Box color="text-body-secondary">다른 검색어를 입력하거나 필터를 지워 보세요.</Box>
        <Button onClick={clearFilter}>필터 지우기</Button>
      </SpaceBetween>
    </Box>
  ) : (
    <Box textAlign="center" padding="l">표시할 업데이트가 없습니다.</Box>
  );

  const paginationEl = (
    <Pagination currentPageIndex={page} pagesCount={Math.ceil(filtered.length / pageSize) || 1}
      onChange={({ detail }) => setPage(detail.currentPageIndex)} ariaLabels={paginationAriaLabels} />
  );

  const descText = hasFilter
    ? `필터 결과 ${filtered.length}건 / 전체 ${items.length}건`
    : `전체 ${items.length}개${latestDate ? ` · 최근 업데이트: ${timeAgo(latestDate)}` : ''}`;

  const headerEl = (
    <Header
      counter={hasFilter ? `(${filtered.length}/${items.length})` : `(${items.length})`}
      description="AWS 공식 새로운 소식(What's New)을 한국어로 자동 번역·요약하여 제공합니다."
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          {detail && <Button href={detail.url} iconName="external" target="_blank" variant="normal">원문 보기</Button>}
          <Button iconName="refresh" onClick={() => fetchArticles()} loading={loading}>새로고침</Button>
        </SpaceBetween>
      }
    >
      새로운 소식
    </Header>
  );

  // ── Visible columns ──
  const visibleColumns = useMemo(
    () => COLUMN_DEFS.filter(c => preferences.visibleContent.includes(c.id)),
    [preferences.visibleContent]
  );

  // ── Shared PropertyFilter (PC + Mobile) ──
  // Cloudscape PropertyFilter는 element query로 좁은 화면에서도 스스로 반응형 렌더링하므로
  // PC/모바일 공용으로 사용한다. (필드 추천 드롭다운 + free-text 키워드 + 필드별 필터 모두 유지)
  const propertyFilterEl = (
    <PropertyFilter
      query={query}
      onChange={({ detail }) => { setQuery(detail); setPage(1); }}
      filteringProperties={FILTERING_PROPERTIES}
      filteringOptions={filteringOptions}
      filteringPlaceholder="키워드 검색 또는 상태·대상·리전 필터"
      filteringAriaLabel="릴리스 노트 필터"
      i18nStrings={{
        filteringAriaLabel: '릴리스 노트 필터',
        filteringPlaceholder: '키워드 검색 또는 상태·대상·리전 필터',
        groupValuesText: '값',
        groupPropertiesText: '속성',
        operatorsText: '연산자',
        operationAndText: '그리고',
        operationOrText: '또는',
        operatorLessText: '미만',
        operatorLessOrEqualText: '이하',
        operatorGreaterText: '초과',
        operatorGreaterOrEqualText: '이상',
        operatorContainsText: '포함',
        operatorDoesNotContainText: '미포함',
        operatorEqualsText: '같음',
        operatorDoesNotEqualText: '다름',
        editTokenHeader: '필터 편집',
        propertyText: '속성',
        operatorText: '연산자',
        valueText: '값',
        cancelActionText: '취소',
        applyActionText: '적용',
        clearFiltersText: '필터 지우기',
        removeTokenButtonAriaLabel: (token) => `${token.propertyLabel} ${token.operator} ${token.value} 제거`,
        enteredTextLabel: (text) => `"${text}" 사용`,
      }}
    />
  );

  // ── Mobile detail (full screen) ──
  const mobileDetail = detail ? (
    <SpaceBetween size="l">
      <Button iconName="arrow-left" variant="link" onClick={() => { setSelectedItems([]); }}>목록으로</Button>
      <SpaceBetween size="m">
        <Box variant="h2">{detail.title || detail.titleEn}</Box>
        {detail.titleEn && detail.title !== detail.titleEn && (
          <Box color="text-body-secondary" fontSize="body-s">{detail.titleEn}</Box>
        )}
        <SpaceBetween direction="horizontal" size="xs">
          <StatusIndicator type={getStatusType(detail.status)}>{getStatusLabel(detail.status)}</StatusIndicator>
          <Box color="text-body-secondary" fontSize="body-s">{formatDate(detail.pubDate)} ({timeAgo(detail.pubDate)})</Box>
        </SpaceBetween>
        {getWhatChanged(detail.summary) && (
          <Box><Box variant="awsui-key-label">변경 사항</Box><Box>{getWhatChanged(detail.summary)}</Box></Box>
        )}
        {getWhyItMatters(detail.summary) && (
          <Box><Box variant="awsui-key-label">중요한 이유</Box><Box>{getWhyItMatters(detail.summary)}</Box></Box>
        )}
        {!getWhatChanged(detail.summary) && !getWhyItMatters(detail.summary) && getSummary(detail.summary) && (
          <Box><Box variant="awsui-key-label">요약</Box><Box>{getSummary(detail.summary)}</Box></Box>
        )}
        {detail.target && <Box><Box variant="awsui-key-label">대상</Box><Box>{detail.target}</Box></Box>}
        {detail.features && <Box><Box variant="awsui-key-label">주요 기능</Box><Box>{detail.features}</Box></Box>}
        {detailRegions.length > 0 && <Box><Box variant="awsui-key-label">리전</Box><Box fontSize="body-s">{detailRegions.join(', ')}</Box></Box>}
        <SpaceBetween direction="horizontal" size="m" alignItems="center">
          <Link href={detail.url} external>AWS 원문 보기</Link>
          <Button iconName="copy" variant="inline-link" onClick={() => copyPermalink(detail)}>링크 복사</Button>
        </SpaceBetween>
      </SpaceBetween>
    </SpaceBetween>
  ) : null;

  // ── Mobile Cards ──
  const mobileCards = (
    <Cards
      loading={loading} loadingText="업데이트를 불러오는 중..."
      items={paged} trackBy="id"
      header={headerEl}
      filter={propertyFilterEl}
      pagination={paginationEl}
      ariaLabels={{ itemSelectionLabel: (_d, item) => (item as Article).title, selectionGroupLabel: '기사 선택' }}
      cardDefinition={{
        header: item => <div onClick={() => selectItem(item)} style={{ cursor: 'pointer' }}><Box fontWeight="bold">{item.title || item.titleEn}</Box></div>,
        sections: [
          { id: 'titleEn', content: item => item.titleEn && item.title !== item.titleEn ? <div onClick={() => selectItem(item)} style={{ cursor: 'pointer' }}><Box fontSize="body-s" color="text-body-secondary">{item.titleEn}</Box></div> : null },
          { id: 'meta', content: item => (
            <div onClick={() => selectItem(item)} style={{ cursor: 'pointer' }}>
              <SpaceBetween direction="horizontal" size="xs">
                <StatusIndicator type={getStatusType(item.status)}>{getStatusLabel(item.status)}</StatusIndicator>
                <Box color="text-body-secondary" fontSize="body-s">{formatDate(item.pubDate)}</Box>
              </SpaceBetween>
            </div>
          )},
        ],
      }}
      empty={emptyContent}
    />
  );

  // ── PC Table ──
  const desktopTable = (
    <Table
      loading={loading} loadingText="업데이트를 불러오는 중..."
      items={paged} trackBy="id"
      selectionType="single" selectedItems={selectedItems}
      onSelectionChange={onSelectionChange}
      onRowClick={({ detail: d }) => selectItem(d.item)}
      sortingColumn={sortingColumn} sortingDescending={sortingDescending}
      onSortingChange={({ detail }) => { setSortingColumn(detail.sortingColumn as any); setSortingDescending(detail.isDescending ?? false); setPage(1); }}
      stickyHeader stripedRows={preferences.stripedRows} wrapLines={preferences.wrapLines}
      variant="full-page"
      ariaLabels={{ itemSelectionLabel: (_d, item) => (item as Article).title, selectionGroupLabel: '기사 선택', tableLabel: 'AWS 릴리스 노트 목록' }}
      header={headerEl}
      filter={propertyFilterEl}
      pagination={paginationEl}
      preferences={
        <Suspense fallback={null}>
        <CollectionPreferences
          title="환경 설정"
          confirmLabel="확인"
          cancelLabel="취소"
          preferences={preferences}
          onConfirm={({ detail }) => setPreferences(detail as any)}
          pageSizePreference={{ title: '페이지 크기', options: PAGE_SIZE_OPTIONS }}
          visibleContentPreference={{
            title: '표시 컬럼',
            options: [{ label: '컬럼', options: COLUMN_DEFS.map(c => ({ id: c.id, label: c.header, editable: c.id !== 'title' })) }],
          }}
          wrapLinesPreference={{ label: '줄 바꿈', description: '긴 텍스트를 줄 바꿈하여 표시합니다.' }}
          stripedRowsPreference={{ label: '줄무늬 행', description: '행을 번갈아 음영 처리합니다.' }}
        />
        </Suspense>
      }
      columnDefinitions={visibleColumns}
      empty={emptyContent}
    />
  );

  return <>
    <TopNavigation
      identity={{ href: '/', title: "AWS What's New 한국어 요약" }}
      utilities={[
        {
          type: 'button',
          iconSvg: dark
            ? <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" width="20" height="20"><path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z"/></svg>
            : <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" width="20" height="20"><circle cx="10" cy="10" r="4"/><path d="M10 1v2m0 14v2m-7-9H1m18 0h-2m-1.3-5.3l-1.4 1.4M5.7 14.3l-1.4 1.4m0-11.4l1.4 1.4m8.6 8.6l1.4 1.4"/></svg>,
          title: dark ? '라이트 모드로 전환' : '다크 모드로 전환',
          onClick: () => setDark(d => !d),
          disableUtilityCollapse: true,
        },
        ...(!isMobile ? [{
          type: 'button' as const, text: 'GitHub',
          href: 'https://github.com/froguin/aws-whats-new-korean',
          external: true, disableUtilityCollapse: true,
        }] : []),
      ]}
    />
    <AppLayout
      navigationHide toolsHide
      splitPanelOpen={!isMobile && splitOpen}
      onSplitPanelToggle={({ detail }) => { setSplitOpen(detail.open); if (!detail.open) setSelectedItems([]); }}
      splitPanelPreferences={{ position: 'bottom' }}
      splitPanel={!isMobile ? <Suspense fallback={null}>{splitPanel}</Suspense> : undefined}
      notifications={<Flashbar items={flashItems} />}
      content={
        <ChunkErrorBoundary>
          <Suspense fallback={<Box textAlign="center" padding="l" color="text-body-secondary">불러오는 중...</Box>}>
            {isMobile ? (detail ? mobileDetail : mobileCards) : desktopTable}
          </Suspense>
        </ChunkErrorBoundary>
      }
    />
    <div style={{ backgroundColor: 'var(--color-background-cell-shaded, transparent)' }}>
      <Box textAlign="center" padding="s" color="text-body-secondary" fontSize="body-s">
        © {new Date().getFullYear()} AWS What's New 한국어 요약 · Powered by Amazon Nova · 비공식 프로젝트이며 AWS와 무관합니다.
      </Box>
    </div>
  </>;
}
