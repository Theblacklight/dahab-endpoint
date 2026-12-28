'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const tg = window.Telegram?.WebApp;
  try {
    tg?.ready();
    tg?.expand();
    tg?.disableVerticalSwipes?.();
    tg?.setHeaderColor?.('#050507');
    tg?.setBackgroundColor?.('#050507');
  } catch (_) {}

  const DEFAULT_CONFIG = {
    endpointPointer: 'https://dahab-endpoint.todaytodie2.workers.dev/url.txt',
    fallbackPointers: [
      'https://api.github.com/repos/Theblacklight/dahab-endpoint/contents/server_url.txt',
      'https://raw.githubusercontent.com/Theblacklight/dahab-endpoint/main/server_url.txt',
    ],
    nativeAppUrl: 'https://theblacklight.github.io/dahab-endpoint/',
    requestUrl: 'https://t.me/DahabTVGroup',
  };

  const BROWSE_SECTIONS = {
    movies: {
      title: 'الأفلام',
      type: 'movie',
      subcats: [
        { label: 'الكل', category: '' },
        { label: 'أفلام عربية', category: 'أفلام عربية' },
        { label: 'أفلام كلاسيكية', category: 'أفلام كلاسيكية' },
        { label: 'أفلام أجنبية', category: 'أفلام أجنبية' },
        { label: 'أفلام هندية', category: 'أفلام هندية' },
        { label: 'أفلام تركية', category: 'أفلام تركية' },
        { label: 'أفلام آسيوية', category: 'أفلام آسيوية' },
        { label: 'أفلام أنمي', category: 'أفلام أنمي' },
        { label: 'أفلام خليجية', category: 'أفلام خليجية' },
        { label: 'أفلام شامية ومغاربية', category: 'أفلام شامية ومغاربية' },
        { label: 'أفلام مدبلجة', category: 'أفلام مدبلجة' },
      ],
    },
    series: {
      title: 'المسلسلات',
      type: 'series',
      subcats: [
        { label: 'الكل', category: '' },
        { label: 'مسلسلات عربية', category: 'مسلسلات عربية' },
        { label: 'مسلسلات خليجي', category: 'مسلسلات خليجي' },
        { label: 'مسلسلات أجنبية', category: 'مسلسلات أجنبية' },
        { label: 'مسلسلات تركية', category: 'مسلسلات تركية' },
        { label: 'مسلسلات هندية', category: 'مسلسلات هندية' },
        { label: 'مسلسلات آسيوية', category: 'مسلسلات آسيوية' },
        { label: 'مسلسلات قصيرة', category: 'مسلسلات قصيرة' },
      ],
    },
    short_drama: { title: 'مسلسلات قصيرة', type: '', category: 'مسلسلات قصيرة' },
    anime: {
      title: 'أنمي',
      type: '',
      category: 'أنمي',
      subcats: [
        { label: 'مسلسلات أنمي', category: 'أنمي' },
        { label: 'أفلام أنمي', category: 'أفلام أنمي' },
      ],
    },
    programs: { title: 'البرامج', type: '', category: 'programs' },
    theater: { title: 'مسرحيات', type: 'theater', category: '' },
    wrestling: { title: 'عروض المصارعة', type: 'wrestling', category: '' },
    dahab_ai: { title: 'ذكاء دهب ✨', ai: true },
  };

  const state = {
    base: '',
    config: { ...DEFAULT_CONFIG },
    token: '',
    expires: 0,
    sessionPromise: null,
    page: 'home',
    catalog: new Map(),
    detail: null,
    playing: null,
    hls: null,
    generation: 0,
    subtitle: '',
    browsePage: 1,
    browseSubcat: '',
    searchVersion: 0,
    matchDay: 0,
    matchLiveOnly: false,
    matchesCache: {},
    channels: [],
    channelsLoaded: false,
    liveCat: 'الكل',
    radios: [],
    radiosLoaded: false,
    activeRadio: null,
  };

  const sameServer = /^\/miniapp(?:\/|$)/.test(location.pathname);
  const params = new URLSearchParams(location.search);
  const deepLink = params.get('w') || params.get('tgWebAppStartParam') || tg?.initDataUnsafe?.start_param || '';

  let history = [];
  let favorites = [];
  try {
    const saved = JSON.parse(localStorage.getItem('dahab.web.continue.v1') || '[]');
    if (Array.isArray(saved)) history = saved.filter(x => x && typeof x.id === 'string').slice(0, 40);
  } catch (_) {}
  try {
    const fav = JSON.parse(localStorage.getItem('dahab.web.favorites.v1') || '[]');
    if (Array.isArray(fav)) favorites = fav.filter(x => x && typeof x.id === 'string').slice(0, 100);
  } catch (_) {}

  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined && text !== null) el.textContent = String(text);
    if (cls) el.className = cls;
    return el;
  }

  function safeURL(value, base = state.base || location.href) {
    if (!value) return '';
    try {
      const url = new URL(String(value).trim(), base);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch (_) {
      return '';
    }
  }

  function nativeUrl() {
    return safeURL(state.config.nativeAppUrl) || DEFAULT_CONFIG.nativeAppUrl;
  }

  function setConn(text, cls = '') {
    const el = $('connection');
    if (!el) return;
    el.textContent = text;
    el.className = 'conn-pill' + (cls ? ' ' + cls : '');
  }

  function notice(message, withRetry = true) {
    const box = $('notice');
    box.replaceChildren(node('span', message));
    if (withRetry) {
      const retry = node('button', 'إعادة الاتصال', 'secondary');
      retry.type = 'button';
      retry.onclick = () => boot();
      box.append(retry);
    }
    box.hidden = false;
  }

  async function fetchTimed(url, options = {}, timeout = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  function parseEndpointOrigin(rawText) {
    const clean = String(rawText || '').replace(/^\uFEFF/, '').trim();
    const line = clean.split(/\r?\n/).map(s => s.trim()).find(s => /^https:\/\/[^\s]+$/i.test(s));
    if (!line) return '';
    try {
      const endpoint = new URL(line);
      if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) return '';
      return endpoint.origin;
    } catch (_) {
      return '';
    }
  }

  async function discover() {
    try {
      const cfgRes = await fetchTimed('./config.json?t=' + Date.now(), { cache: 'no-store' }, 8000);
      if (cfgRes.ok) {
        const parsed = await cfgRes.json();
        if (parsed && typeof parsed === 'object') {
          state.config = { ...DEFAULT_CONFIG, ...parsed };
        }
      }
    } catch (_) {}

    const nat = nativeUrl();
    if ($('drawer-native-link')) $('drawer-native-link').href = nat;
    if ($('native-download-btn')) $('native-download-btn').href = nat;
    if ($('player-native-fallback')) $('player-native-fallback').href = nat;

    if (sameServer) {
      state.base = location.origin;
      return state.base;
    }

    const candidates = [
      state.config.endpointPointer,
      ...(Array.isArray(state.config.fallbackPointers) ? state.config.fallbackPointers : DEFAULT_CONFIG.fallbackPointers),
    ].filter(u => typeof u === 'string' && u.startsWith('https://') && !u.includes('todaytodie2-collab'));

    for (const ptr of candidates) {
      try {
        const sep = ptr.includes('?') ? '&' : '?';
        const headers = ptr.includes('api.github.com') ? { Accept: 'application/vnd.github.raw+json' } : {};
        const res = await fetchTimed(`${ptr}${sep}t=${Date.now()}`, { cache: 'no-store', credentials: 'omit', headers }, 8000);
        if (!res.ok) continue;
        const origin = parseEndpointOrigin(await res.text());
        if (origin) {
          state.base = origin;
          return origin;
        }
      } catch (_) {}
    }
    throw new Error('تعذر اكتشاف رابط السيرفر الحي من Cloudflare Worker أو الاحتياط.');
  }

  async function session() {
    if (state.token && Date.now() < state.expires) return;
    if (!state.sessionPromise) {
      state.sessionPromise = (async () => {
        const res = await fetchTimed(state.base + '/api/web/session', {
          method: 'POST',
          credentials: 'omit',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ initData: tg?.initData || '' }),
        }, 12000);
        const body = await res.json();
        if (!res.ok) {
          throw new Error(
            body.error === 'rate_limited'
              ? 'طلبات كثيرة. انتظر قليلاً ثم حاول مجدداً.'
              : body.error === 'web_origin_not_allowed'
              ? 'نطاق الواجهة غير مسموح على الخادم.'
              : 'تعذر إنشاء جلسة آمنة مع السيرفر.'
          );
        }
        state.token = body.token;
        state.expires = Date.now() + Math.max(60, (body.expires_in || 1800) - 60) * 1000;
      })().finally(() => {
        state.sessionPromise = null;
      });
    }
    return state.sessionPromise;
  }

  async function api(path, query = {}, retry = true) {
    await session();
    const url = new URL(path, state.base);
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v) !== '') url.searchParams.set(k, String(v));
    });
    let response;
    try {
      response = await fetchTimed(
        url.href,
        { credentials: 'omit', cache: 'no-store', headers: { 'X-Dahab-Web-Session': state.token } },
        path.includes('/race') || path.includes('/matches/') ? 25000 : 18000
      );
    } catch (error) {
      if (retry && !sameServer) {
        state.token = '';
        await discover();
        return api(path, query, false);
      }
      throw error;
    }
    if (response.status === 401 && retry) {
      state.token = '';
      return api(path, query, false);
    }
    if (response.status === 502 || response.status === 503 || response.status === 530) {
      if (retry && !sameServer) {
        state.token = '';
        await discover();
        return api(path, query, false);
      }
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.ok === false) {
      const err = new Error(
        response.status === 429
          ? 'طلبات كثيرة. حاول بعد دقيقة.'
          : body.error === 'web_scope_denied'
          ? 'هذا القسم بانتظار تفعيل مسار الويب على السيرفر.'
          : body.error || 'تعذر تحميل المحتوى الآن.'
      );
      err.status = response.status;
      err.code = body.error || '';
      throw err;
    }
    return body;
  }

  function isFav(id) {
    return favorites.some(x => x.id === String(id));
  }

  function toggleFav(item) {
    const id = String(item.id);
    if (isFav(id)) {
      favorites = favorites.filter(x => x.id !== id);
    } else {
      favorites = [
        {
          id,
          title: item.title || item.name || 'دهب TV',
          poster: item.poster || item.image || '',
          type: item.type || 'movie',
          year: item.year || '',
        },
        ...favorites,
      ].slice(0, 100);
    }
    try {
      localStorage.setItem('dahab.web.favorites.v1', JSON.stringify(favorites));
    } catch (_) {}
  }

  function artwork(item, badgeText = '') {
    const wrap = node('div', '▶', 'poster');
    const src = item.poster || item.image;
    if (src) {
      const img = new Image();
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = '';
      const resolved = safeURL(src);
      if (resolved) {
        img.src = resolved;
        img.onerror = () => {
          if (!img.dataset.proxied && state.base && resolved.startsWith('http') && !resolved.startsWith(state.base)) {
            img.dataset.proxied = '1';
            img.src = `${state.base}/api/v1/poster?${new URLSearchParams({ url: resolved })}`;
          } else {
            img.remove();
          }
        };
        wrap.append(img);
      }
    }
    if (badgeText) wrap.append(node('span', badgeText, 'card-badge'));
    return wrap;
  }

  function typeLabel(t) {
    if (t === 'series') return 'مسلسل';
    if (t === 'wrestling') return 'مصارعة';
    if (t === 'theater') return 'مسرحية';
    if (t === 'anime') return 'أنمي';
    return 'فيلم';
  }

  function card(item, resume = false) {
    state.catalog.set(String(item.id), item);
    const button = node('button', undefined, 'card');
    button.type = 'button';
    const rating = Number(item.rating);
    const badge = rating > 0 && rating <= 10 ? `★ ${rating.toFixed(1)}` : '';
    const cover = artwork(item, badge);
    if (resume && item.duration > 0) {
      const progress = node('progress', undefined, 'progress');
      progress.max = item.duration;
      progress.value = item.position || 0;
      cover.append(progress);
    }
    const sub = [
      item.year,
      typeLabel(item.type),
      resume && item.episode ? `الحلقة ${item.episode}` : '',
    ].filter(Boolean).join(' · ');
    button.append(cover, node('strong', item.title || item.name || 'دهب TV'), node('small', sub));
    button.onclick = () => openDetail(String(item.id), resume ? item : null);
    return button;
  }

  function shelfSection(title, items, moreHash = '', resume = false) {
    const sec = node('section');
    const head = node('div', undefined, 'section-heading');
    head.append(node('h2', title));
    if (moreHash) {
      const a = node('a', 'عرض الكل ←');
      a.href = '#' + moreHash;
      head.append(a);
    }
    const shelf = node('div', undefined, 'shelf');
    items.slice(0, 20).forEach(it => shelf.append(card(it, resume)));
    if (!items.length) shelf.append(node('p', 'لا توجد عناصر متاحة حالياً.', 'muted'));
    sec.append(head, shelf);
    return sec;
  }

  function buildMatchCard(m) {
    const isLive = String(m.status || '').toLowerCase() === 'live';
    const btn = node('button', undefined, 'match-card' + (isLive ? ' live' : ''));
    btn.type = 'button';
    const meta = node('div', undefined, 'match-meta');
    meta.append(node('span', m.league || 'بطولة كرة قدم'));
    if (isLive) {
      meta.append(node('span', '● مباشر', 'live-dot'));
    } else {
      meta.append(node('span', m.statusText || m.time || ''));
    }

    const teams = node('div', undefined, 'match-teams');
    const homeCol = node('div', undefined, 'team-col');
    if (m.homeLogo && safeURL(m.homeLogo)) {
      const im = new Image();
      im.src = safeURL(m.homeLogo);
      im.alt = '';
      im.loading = 'lazy';
      im.onerror = () => im.remove();
      homeCol.append(im);
    }
    homeCol.append(node('span', m.home || m.homeTeam || 'الفريق 1'));

    const scoreBox = node('div', undefined, 'score-box');
    const hasScore = m.homeScore !== undefined && m.homeScore !== null && m.homeScore !== '' && (isLive || String(m.status).toLowerCase() === 'finished');
    scoreBox.append(node('div', hasScore ? `${m.homeScore} - ${m.awayScore}` : (m.time || 'VS'), 'score-num'));
    scoreBox.append(node('div', m.statusText || (isLive ? 'جارية الآن' : m.date || ''), 'score-sub'));

    const awayCol = node('div', undefined, 'team-col');
    if (m.awayLogo && safeURL(m.awayLogo)) {
      const im = new Image();
      im.src = safeURL(m.awayLogo);
      im.alt = '';
      im.loading = 'lazy';
      im.onerror = () => im.remove();
      awayCol.append(im);
    }
    awayCol.append(node('span', m.away || m.awayTeam || 'الفريق 2'));

    teams.append(homeCol, scoreBox, awayCol);
    btn.append(meta, teams);
    btn.onclick = () => openMatchDetail(m);
    return btn;
  }

  function buildChannelCard(ch) {
    const btn = node('button', undefined, 'channel-card');
    btn.type = 'button';
    const logoWrap = node('div', '📡', 'channel-logo');
    if (ch.logo && safeURL(ch.logo)) {
      const im = new Image();
      const rawLogo = safeURL(ch.logo);
      im.src = state.base && rawLogo.startsWith('http') && !rawLogo.startsWith(state.base)
        ? `${state.base}/api/v1/poster?${new URLSearchParams({ url: rawLogo })}`
        : rawLogo;
      im.alt = '';
      im.loading = 'lazy';
      im.onerror = () => {
        im.remove();
        logoWrap.textContent = '📡';
      };
      logoWrap.textContent = '';
      logoWrap.append(im);
    }
    const info = node('div', undefined, 'channel-info');
    info.append(node('strong', ch.name || 'قناة مباشرة'));
    info.append(node('small', ch.category || ch.package_group || 'بث مباشر'));
    if (ch.epg_now) {
      info.append(node('div', 'الآن: ' + ch.epg_now, 'channel-epg'));
    }
    btn.append(logoWrap, info);
    if (ch.quality) btn.append(node('span', ch.quality, 'ch-tag'));
    btn.onclick = () => playLiveChannel(ch);
    return btn;
  }

  function continueShelf() {
    const old = $('continue-section');
    if (!history.length) {
      if (old) old.remove();
      return;
    }
    const fresh = shelfSection('متابعة المشاهدة', history, 'library', true);
    fresh.id = 'continue-section';
    if (old) old.replaceWith(fresh);
    else $('home-sections').prepend(fresh);
  }

  async function loadHome() {
    const container = $('home-sections');
    container.replaceChildren();
    continueShelf();

    const tasks = await Promise.allSettled([
      api('/api/v1/sports/live', { day_offset: 0 }),
      api('/api/v1/catalog', { page: 1, limit: 18, sort: 'recent' }),
      api('/api/v1/catalog', { type: 'movie', page: 1, limit: 16 }),
      api('/api/v1/catalog', { type: 'series', page: 1, limit: 16 }),
      api('/api/v1/catalog', { category: 'مسلسلات قصيرة', page: 1, limit: 16 }),
      api('/api/v1/catalog', { type: 'wrestling', page: 1, limit: 16 }),
      api('/api/v1/catalog', { category: 'أنمي', page: 1, limit: 16 }),
      api('/api/v1/catalog', { type: 'theater', page: 1, limit: 14 }),
      api('/api/v1/ai/works'),
    ]);

    const val = i => (tasks[i].status === 'fulfilled' ? tasks[i].value : null);

    // Live matches highlight on Home
    const sports = val(0);
    if (sports && Array.isArray(sports.fixtures) && sports.fixtures.length) {
      const liveFirst = [...sports.fixtures].sort((a, b) => (a.status === 'live' ? 0 : 1) - (b.status === 'live' ? 0 : 1)).slice(0, 6);
      const sec = node('section');
      const head = node('div', undefined, 'section-heading');
      head.append(node('h2', `⚽ مباريات اليوم${sports.liveCount ? ` (${sports.liveCount} مباشر)` : ''}`));
      const a = node('a', 'كل المباريات ←');
      a.href = '#matches';
      head.append(a);
      const grid = node('div', undefined, 'matches-grid');
      liveFirst.forEach(m => grid.append(buildMatchCard(m)));
      sec.append(head, grid);
      container.append(sec);
    }

    const recentItems = (val(1)?.items || []).slice().sort((a, b) => (Number(b.addedAt) || 0) - (Number(a.addedAt) || 0));
    if (recentItems.length) {
      const feat = recentItems[0];
      $('hero-title').textContent = feat.title || 'دهب TV';
      $('hero-desc').textContent = `أحدث الإضافات المتاحة الآن بجودة عالية (${typeLabel(feat.type)}${feat.year ? ' · ' + feat.year : ''}).`;
      $('hero-play').hidden = false;
      $('hero-play').onclick = () => openDetail(String(feat.id));
      container.append(shelfSection('أحدث الإضافات', recentItems, 'movies'));
    }

    const movies = val(2)?.items || [];
    if (movies.length) container.append(shelfSection('أفلام تستحق المشاهدة', movies, 'movies'));

    const series = val(3)?.items || [];
    if (series.length) container.append(shelfSection('مسلسلات', series, 'series'));

    const shortDramas = val(4)?.items || [];
    if (shortDramas.length) container.append(shelfSection('مسلسلات قصيرة', shortDramas, 'short_drama'));

    const wrestling = val(5)?.items || [];
    if (wrestling.length) container.append(shelfSection('عروض المصارعة', wrestling, 'wrestling'));

    const anime = val(6)?.items || [];
    if (anime.length) container.append(shelfSection('أنمي', anime, 'anime'));

    const theater = val(7)?.items || [];
    if (theater.length) container.append(shelfSection('مسرحيات', theater, 'theater'));

    const aiWorks = val(8)?.items || [];
    if (aiWorks.length) container.append(shelfSection('ذكاء دهب ✨', aiWorks, 'dahab_ai'));
  }

  async function loadMatches(dayOffset = state.matchDay) {
    state.matchDay = dayOffset;
    document.querySelectorAll('#match-days .chip[data-day]').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.day) === dayOffset);
    });
    $('match-live-only').classList.toggle('active', state.matchLiveOnly);
    $('matches-status').textContent = 'جارٍ تحميل جدول المباريات…';
    $('matches-list').replaceChildren();
    try {
      const data = state.matchesCache[dayOffset] || (await api('/api/v1/sports/live', { day_offset: dayOffset }));
      state.matchesCache[dayOffset] = data;
      let list = Array.isArray(data.fixtures) ? [...data.fixtures] : [];
      if (state.matchLiveOnly) list = list.filter(m => String(m.status || '').toLowerCase() === 'live');
      list.sort((a, b) => (a.status === 'live' ? 0 : 1) - (b.status === 'live' ? 0 : 1));
      if (!list.length) {
        $('matches-status').textContent = state.matchLiveOnly ? 'لا توجد مباريات جارية الآن.' : 'لا توجد مباريات مدرجة لهذا اليوم.';
        return;
      }
      $('matches-status').textContent = `${list.length} مباراة${data.liveCount ? ` · ${data.liveCount} مباشر الآن` : ''}`;
      list.forEach(m => $('matches-list').append(buildMatchCard(m)));
    } catch (error) {
      $('matches-status').textContent = error.message;
      const box = node('div', undefined, 'native-cta-box');
      box.append(node('p', 'يمكنك متابعة المباريات عبر التطبيق الأصلي أو قسم القنوات الرياضية.', 'muted'));
      const a = node('a', 'فتح تطبيق دهب TV الأصلي', 'primary');
      a.href = nativeUrl();
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      box.append(a);
      $('matches-list').append(box);
    }
  }

  async function openMatchDetail(m) {
    const dlg = $('match-dialog');
    const body = $('match-body');
    body.replaceChildren(node('div', 'جارٍ تحميل تفاصيل المباراة والقنوات الناقلة…', 'match-detail-box muted'));
    if (!dlg.open) dlg.showModal();
    try {
      const det = await api('/api/v1/matches/detail', {
        home: m.home || m.homeTeam || '',
        away: m.away || m.awayTeam || '',
        league: m.league || '',
        date: m.date || '',
        status: m.status || '',
        event_id: m.eventId || '',
        league_slug: m.espnLeagueSlug || '',
      });
      const box = node('div', undefined, 'match-detail-box');
      box.append(node('h2', `${m.home || m.homeTeam} × ${m.away || m.awayTeam}`));
      box.append(node('p', [m.league, det.cairo_time || m.time, det.broadcaster].filter(Boolean).join(' · '), 'muted'));

      const streamsWrap = node('div', undefined, 'stream-list');
      const seenUrls = new Set();
      const addStreamBtn = (label, streamUrl, quality = '') => {
        const clean = safeURL(streamUrl);
        if (!clean || seenUrls.has(clean)) return;
        seenUrls.add(clean);
        const b = node('button', undefined, 'stream-btn');
        b.type = 'button';
        b.append(node('span', `▶ ${label}`), node('span', quality || 'HLS مباشر', 'ch-tag'));
        b.onclick = () => {
          dlg.close();
          playDirectStream({
            title: `${m.home || m.homeTeam} × ${m.away || m.awayTeam} — ${label}`,
            url: clean,
            isLive: true,
            isHls: true,
          });
        };
        streamsWrap.append(b);
      };

      if (det.stream_url) {
        addStreamBtn(det.broadcaster || 'البث المباشر الرئيسي', det.stream_url, det.verified_av ? 'متفحص HD' : 'مباشر');
      }
      (det.channels || []).forEach((ch, idx) => {
        if (ch.channel_uid) {
          const label = ch.name || `قناة ${idx + 1}`;
          const b = node('button', undefined, 'stream-btn');
          b.type = 'button';
          b.append(node('span', `▶ ${label}`), node('span', ch.quality || 'HLS مباشر', 'ch-tag'));
          b.onclick = () => {
            dlg.close();
            playLiveChannel({ ...ch, name: `${m.home || m.homeTeam} × ${m.away || m.awayTeam} — ${label}` });
          };
          streamsWrap.append(b);
          return;
        }
        const u = ch.stream_url || ch.play_url || '';
        if (u) addStreamBtn(ch.name || `قناة ${idx + 1}`, u, ch.quality || 'مباشر');
      });

      if (streamsWrap.childElementCount > 0) {
        box.append(node('h3', 'القنوات والبث المباشر'), streamsWrap);
      } else {
        const msg = det.broadcaster_status_message || 'لا يوجد بث مفتوح متاح لهذه المباراة حالياً (قد تكون مشفّرة أو لم تبدأ بعد).';
        box.append(node('p', msg, 'muted'));
        const actions = node('div', undefined, 'detail-actions');
        const goLive = node('button', '📡 تصفح القنوات الرياضية', 'primary');
        goLive.type = 'button';
        goLive.onclick = () => {
          dlg.close();
          state.liveCat = 'رياضة';
          location.hash = 'live';
        };
        const goNative = node('a', 'فتح في التطبيق الأصلي', 'secondary');
        goNative.href = nativeUrl();
        goNative.target = '_blank';
        goNative.rel = 'noopener noreferrer';
        actions.append(goLive, goNative);
        box.append(actions);
      }

      if (Array.isArray(det.events) && det.events.length) {
        box.append(node('h3', 'أحداث المباراة'));
        det.events.slice(0, 12).forEach(ev => {
          const line = [ev.minute ? `${ev.minute}'` : '', ev.type || '', ev.player || '', ev.team || ''].filter(Boolean).join(' · ');
          if (line) box.append(node('p', line, 'muted'));
        });
      }
      body.replaceChildren(box);
    } catch (error) {
      const box = node('div', undefined, 'match-detail-box');
      box.append(node('h2', `${m.home || m.homeTeam} × ${m.away || m.awayTeam}`), node('p', error.message, 'muted'));
      body.replaceChildren(box);
    }
  }

  async function loadLiveChannels() {
    $('live-status').textContent = state.channelsLoaded ? '' : 'جارٍ تحميل القنوات المباشرة…';
    if (!state.channelsLoaded) {
      try {
        const data = await api('/api/live/channels');
        state.channels = (data.channels || []).filter(c => c && (c.playable !== false) && (c.channel_uid || c.stream_url));
        state.channelsLoaded = true;
        $('live-count').textContent = `${state.channels.length} قناة`;
        const cats = ['الكل', 'رياضة', 'بي إن سبورت', 'MBC', 'مصر', 'السعودية', 'أخبار', 'أطفال', 'ترفيه', 'دراما', 'دينية'];
        (data.categories || []).forEach(c => {
          if (c && !cats.includes(c) && cats.length < 24) cats.push(c);
        });
        const catRow = $('live-cats');
        catRow.replaceChildren();
        cats.forEach(c => {
          const b = node('button', c, 'chip' + (c === state.liveCat ? ' active' : ''));
          b.type = 'button';
          b.onclick = () => {
            state.liveCat = c;
            catRow.querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x.textContent === c));
            renderLiveChannels();
          };
          catRow.append(b);
        });
      } catch (error) {
        $('live-status').textContent = error.message;
        $('live-grid').replaceChildren();
        return;
      }
    }
    renderLiveChannels();
  }

  function renderLiveChannels() {
    const q = ($('live-filter').value || '').trim().toLowerCase();
    const list = state.channels.filter(c => {
      const inCat =
        state.liveCat === 'الكل' ||
        String(c.category || '') === state.liveCat ||
        String(c.package_group || '') === state.liveCat ||
        (Array.isArray(c.categories) && c.categories.includes(state.liveCat));
      const inQ = !q || String(c.name || '').toLowerCase().includes(q) || String(c.category || '').toLowerCase().includes(q);
      return inCat && inQ;
    });
    $('live-status').textContent = list.length ? `عرض ${Math.min(list.length, 120)} من ${list.length} قناة` : 'لا توجد قنوات مطابقة.';
    const grid = $('live-grid');
    grid.replaceChildren();
    list.slice(0, 120).forEach(ch => grid.append(buildChannelCard(ch)));
  }

  async function loadRadios() {
    $('radio-status').textContent = state.radiosLoaded ? '' : 'جارٍ تحميل الإذاعات…';
    if (!state.radiosLoaded) {
      try {
        const data = await api('/api/v1/radio');
        state.radios = (data.stations || []).filter(s => s && (s.url || s.stream_url));
        state.radiosLoaded = true;
        $('radio-count').textContent = `${state.radios.length} إذاعة`;
      } catch (error) {
        $('radio-status').textContent = error.message;
        return;
      }
    }
    renderRadios();
  }

  function renderRadios() {
    const q = ($('radio-filter').value || '').trim().toLowerCase();
    const list = state.radios.filter(s => !q || String(s.name || '').toLowerCase().includes(q) || String(s.country || '').toLowerCase().includes(q));
    $('radio-status').textContent = list.length ? `${list.length} إذاعة متاحة` : 'لا توجد إذاعات مطابقة.';
    const grid = $('radio-grid');
    grid.replaceChildren();
    list.slice(0, 100).forEach(st => {
      const url = st.stream_url || st.url;
      const isAct = state.activeRadio && state.activeRadio.url === url;
      const btn = node('button', undefined, 'radio-card' + (isAct ? ' playing' : ''));
      btn.type = 'button';
      const info = node('div');
      info.append(node('strong', st.name || 'إذاعة'), node('small', st.country || 'مباشر', 'muted'));
      btn.append(info, node('span', isAct ? '🔊' : '▶'));
      btn.onclick = () => playRadio(st.name || 'إذاعة', url);
      grid.append(btn);
    });
  }

  function playRadio(name, rawUrl) {
    const audio = $('radio-audio');
    const clean = safeURL(rawUrl);
    if (!clean) return;
    const proxied = clean.startsWith('http://')
      ? `${state.base}/api/stream?${new URLSearchParams({ url: clean, clean: 'off' })}`
      : clean;
    state.activeRadio = { name, url: rawUrl };
    $('radio-bar-title').textContent = name;
    $('radio-bar-status').textContent = 'جارٍ تشغيل البث الصوتي…';
    $('radio-bar').hidden = false;
    $('radio-toggle').textContent = '⏸';
    audio.src = proxied;
    audio.play().then(() => {
      $('radio-bar-status').textContent = 'يُبث الآن مباشر';
    }).catch(() => {
      $('radio-bar-status').textContent = 'اضغط ▶ لبدء الصوت';
      $('radio-toggle').textContent = '▶';
    });
    renderRadios();
  }

  async function browse(reset = true) {
    const cfg = BROWSE_SECTIONS[state.page];
    if (!cfg) return;
    if (reset) {
      state.browsePage = 1;
      $('browse-items').replaceChildren();
      $('browse-title').textContent = cfg.title;
      const subRow = $('browse-subcats');
      if (cfg.subcats && cfg.subcats.length) {
        if (!cfg.subcats.some(s => s.category === state.browseSubcat)) {
          state.browseSubcat = cfg.subcats[0].category;
        }
        subRow.replaceChildren();
        cfg.subcats.forEach(sc => {
          const b = node('button', sc.label, 'chip' + (sc.category === state.browseSubcat ? ' active' : ''));
          b.type = 'button';
          b.onclick = () => {
            state.browseSubcat = sc.category;
            browse(true);
          };
          subRow.append(b);
        });
        subRow.hidden = false;
      } else {
        state.browseSubcat = cfg.category || '';
        subRow.hidden = true;
      }
    }

    $('load-more').disabled = true;
    $('browse-status').textContent = reset ? 'جارٍ التحميل…' : '';
    try {
      let res;
      if (cfg.ai) {
        res = await api('/api/v1/ai/works');
        const items = res.items || [];
        $('browse-count').textContent = `${items.length} عمل`;
        $('browse-status').textContent = items.length ? '' : 'لا توجد أعمال متاحة حالياً.';
        items.forEach(it => $('browse-items').append(card(it)));
        $('load-more').hidden = true;
        return;
      }
      const query = { page: state.browsePage, limit: 36 };
      if (cfg.type && !state.browseSubcat) query.type = cfg.type;
      if (state.browseSubcat) query.category = state.browseSubcat;
      else if (cfg.category) query.category = cfg.category;
      res = await api('/api/v1/catalog', query);
      const items = res.items || [];
      $('browse-count').textContent = res.total ? `${res.total} عمل` : `${items.length}`;
      $('browse-status').textContent = items.length || state.browsePage > 1 ? '' : 'لا توجد أعمال في هذا القسم حالياً.';
      items.forEach(it => $('browse-items').append(card(it)));
      $('load-more').hidden = !res.has_more;
      state.browsePage++;
    } catch (error) {
      $('browse-status').textContent = error.message;
    } finally {
      $('load-more').disabled = false;
    }
  }

  function renderLibrary() {
    const wrap = $('library-sections');
    wrap.replaceChildren();
    wrap.append(shelfSection('متابعة المشاهدة', history, '', true));
    wrap.append(shelfSection('المفضلة', favorites, '', false));
  }

  function closeDrawer() {
    $('drawer').hidden = true;
    $('drawer-scrim').hidden = true;
    $('drawer-open').setAttribute('aria-expanded', 'false');
  }

  function openDrawer() {
    $('drawer').hidden = false;
    $('drawer-scrim').hidden = false;
    $('drawer-open').setAttribute('aria-expanded', 'true');
  }

  async function route() {
    closeDrawer();
    const raw = location.hash.slice(1) || 'home';
    const valid = new Set(['home', 'matches', 'live', 'radio', 'library', 'search', 'native_features', ...Object.keys(BROWSE_SECTIONS)]);
    state.page = valid.has(raw) ? raw : 'home';

    $('home-view').hidden = state.page !== 'home';
    $('matches-view').hidden = state.page !== 'matches';
    $('live-view').hidden = state.page !== 'live';
    $('radio-view').hidden = state.page !== 'radio';
    $('browse-view').hidden = !BROWSE_SECTIONS[state.page];
    $('library-view').hidden = state.page !== 'library';
    $('search-view').hidden = state.page !== 'search';
    $('native-view').hidden = state.page !== 'native_features';

    document.querySelectorAll('.section-strip a').forEach(a => a.classList.toggle('active', a.dataset.strip === state.page));
    document.querySelectorAll('.drawer-list a').forEach(a => a.classList.toggle('active', a.dataset.drawer === state.page));
    document.querySelectorAll('.bottom-nav [data-page]').forEach(el => {
      if (el.dataset.page === state.page) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });

    if (state.page === 'search') $('search').focus();
    if (!state.base) return;
    if (state.page === 'matches') await loadMatches(state.matchDay);
    else if (state.page === 'live') await loadLiveChannels();
    else if (state.page === 'radio') await loadRadios();
    else if (state.page === 'library') renderLibrary();
    else if (BROWSE_SECTIONS[state.page]) {
      state.browseSubcat = '';
      await browse(true);
    }
  }

  // Search (VOD + Live Channels)
  let searchTimer;
  $('search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    const query = $('search').value.trim();
    const version = ++state.searchVersion;
    $('search-results').replaceChildren();
    $('search-channels').replaceChildren();
    $('search-channels-wrap').hidden = true;
    $('search-status').textContent = query ? 'جارٍ البحث…' : '';
    $('request-work').hidden = true;
    if (!query) return;

    const qLow = query.toLowerCase();
    if (state.channelsLoaded) {
      const chMatches = state.channels.filter(c => String(c.name || '').toLowerCase().includes(qLow)).slice(0, 8);
      if (chMatches.length) {
        chMatches.forEach(c => $('search-channels').append(buildChannelCard(c)));
        $('search-channels-wrap').hidden = false;
      }
    }

    searchTimer = setTimeout(async () => {
      try {
        const res = await api('/api/v1/search', { q: query });
        if (version !== state.searchVersion) return;
        const items = res.results?.items || res.items || [];
        $('search-results').replaceChildren(...items.map(it => card(it)));
        $('search-status').textContent = items.length ? `${items.length} نتيجة في المكتبة` : 'لم نجد العمل بعد.';
        const reqUrl = safeURL(state.config.requestUrl);
        if (reqUrl) {
          $('request-work').href = reqUrl;
          $('request-work').hidden = false;
        }
      } catch (error) {
        if (version === state.searchVersion) $('search-status').textContent = error.message;
      }
    }, 280);
  });

  // Details Dialog
  let detailVersion = 0;
  async function openDetail(id, resume = null) {
    const version = ++detailVersion;
    $('detail-body').replaceChildren(node('p', 'جارٍ تحميل التفاصيل…', 'detail-content story'));
    if (!$('details').open) $('details').showModal();
    try {
      const res = await api('/api/v1/detail', { id });
      if (version !== detailVersion || !$('details').open) return;
      const item = res.content;
      if (!item || !res.found) throw new Error('هذا العمل غير متاح حالياً.');
      state.detail = item;

      const intro = node('div', undefined, 'detail-intro');
      const text = node('div');
      const title = node('h2', item.title || 'دهب TV');
      title.id = 'detail-title';
      const rating = Number(item.rating);
      const meta = [item.year, rating > 0 && rating <= 10 ? `★ ${rating.toFixed(1)}` : '', typeLabel(item.type)].filter(Boolean).join(' · ');
      text.append(title, node('p', meta, 'muted'));
      intro.append(artwork(item), text);

      const content = node('div', undefined, 'detail-content');
      content.append(node('p', item.story || item.overview || item.description || 'استمتع بمشاهدة هذا العمل على دهب TV.', 'story'));

      const actions = node('div', undefined, 'detail-actions');
      const favBtn = node('button', isFav(item.id) ? '★ في المفضلة' : '☆ إضافة للمفضلة', 'secondary');
      favBtn.type = 'button';
      favBtn.onclick = () => {
        toggleFav(item);
        favBtn.textContent = isFav(item.id) ? '★ في المفضلة' : '☆ إضافة للمفضلة';
      };

      const episodes = (item.episodes || []).filter(ep => Number(ep.episodeNumber || ep.episode) > 0);
      if (episodes.length) {
        if (resume?.position > 0 && episodes.some(ep => Number(ep.season || 1) === Number(resume.season) && Number(ep.episodeNumber || ep.episode) === Number(resume.episode))) {
          const follow = node('button', `▶ تابع الحلقة ${resume.episode}`, 'primary');
          follow.type = 'button';
          follow.onclick = () => playItem(item, Number(resume.season), Number(resume.episode));
          actions.append(follow);
        }
        actions.append(favBtn);
        content.append(actions);

        const label = node('label', 'اختر الموسم', 'season-label');
        label.htmlFor = 'season';
        const select = node('select');
        select.id = 'season';
        const seasons = [...new Set(episodes.map(ep => Number(ep.season || 1)))].sort((a, b) => a - b);
        seasons.forEach(s => {
          const opt = node('option', `الموسم ${s}`);
          opt.value = s;
          select.append(opt);
        });
        if (resume && seasons.includes(Number(resume.season))) select.value = resume.season;
        const list = node('div', undefined, 'episode-list');
        const renderEps = () => {
          list.replaceChildren();
          episodes
            .filter(ep => Number(ep.season || 1) === Number(select.value))
            .sort((a, b) => Number(a.episodeNumber || a.episode) - Number(b.episodeNumber || b.episode))
            .forEach(ep => {
              const num = Number(ep.episodeNumber || ep.episode);
              const play = node('button', `▶ الحلقة ${num}${ep.title ? ' · ' + ep.title : ''}`);
              play.type = 'button';
              play.onclick = () => playItem(item, Number(select.value), num);
              list.append(play);
            });
        };
        select.onchange = renderEps;
        renderEps();
        content.append(label, select, list);
      } else {
        const play = node('button', resume?.position > 0 ? '▶ متابعة المشاهدة' : '▶ شاهد الآن (أعلى جودة)', 'primary');
        play.type = 'button';
        play.onclick = () => playItem(item, 0, 0);
        actions.append(play, favBtn);
        content.append(actions);
      }
      $('detail-body').replaceChildren(intro, content);
    } catch (error) {
      if (version === detailVersion) $('detail-body').replaceChildren(node('p', error.message, 'detail-content story'));
    }
  }

  // Progress & Media Lifecycle
  function saveProgress() {
    const cur = state.playing;
    const video = $('video');
    if (!cur || cur.isLive || !cur.id || !Number.isFinite(video.duration) || video.currentTime < 3) return;
    const old = history.filter(item => !(item.id === cur.id && item.season === cur.season && item.episode === cur.episode));
    history =
      video.ended || video.currentTime / video.duration > 0.96
        ? old
        : [{ id: cur.id, title: cur.title, poster: cur.poster || '', type: cur.type, year: cur.year, season: cur.season, episode: cur.episode, position: video.currentTime, duration: video.duration }, ...old].slice(0, 40);
    try {
      localStorage.setItem('dahab.web.continue.v1', JSON.stringify(history));
    } catch (_) {}
  }

  function releaseMedia() {
    state.generation++;
    state.hls?.destroy();
    state.hls = null;
    const video = $('video');
    video.onloadedmetadata = null;
    video.pause();
    video.removeAttribute('src');
    video.querySelectorAll('track').forEach(t => t.remove());
    video.load();
    if (state.subtitle) URL.revokeObjectURL(state.subtitle);
    state.subtitle = '';
    $('vlc').hidden = true;
    $('player-native-fallback').hidden = true;
    $('quality-wrap').hidden = true;
    $('server-wrap').hidden = true;
    $('player-live-badge').hidden = true;
    $('player-quality-badge').hidden = true;
  }

  let hlsLoading;
  function loadHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (!hlsLoading) {
      hlsLoading = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.6.13/dist/hls.min.js';
        script.onload = () => resolve(window.Hls);
        script.onerror = () => {
          hlsLoading = null;
          script.remove();
          reject(new Error('تعذر تحميل مشغل HLS. جرّب VLC أو التطبيق الأصلي.'));
        };
        document.head.append(script);
      });
    }
    return hlsLoading;
  }

  function populateHlsQualityPicker(hls) {
    const levels = hls.levels || [];
    if (levels.length <= 1) {
      $('quality-wrap').hidden = true;
      if (levels.length === 1 && levels[0].height) {
        $('player-quality-badge').textContent = `${levels[0].height}p`;
        $('player-quality-badge').hidden = false;
      }
      return;
    }
    const sel = $('quality-select');
    sel.replaceChildren();
    const autoOpt = node('option', 'تلقائي (أعلى جودة)');
    autoOpt.value = '-1';
    sel.append(autoOpt);

    const indexed = levels.map((lv, i) => ({ i, h: lv.height || 0, br: lv.bitrate || 0 })).sort((a, b) => (b.h - a.h) || (b.br - a.br));
    indexed.forEach(item => {
      const lbl = item.h ? `${item.h}p${item.h >= 1080 ? ' FHD' : item.h >= 720 ? ' HD' : ''}` : `${Math.round(item.br / 1000)} kbps`;
      const opt = node('option', lbl);
      opt.value = String(item.i);
      sel.append(opt);
    });

    // Start at highest quality instead of 480p
    const highestIdx = indexed[0].i;
    hls.startLevel = highestIdx;
    hls.nextLevel = highestIdx;
    sel.value = String(highestIdx);
    if (indexed[0].h) {
      $('player-quality-badge').textContent = `${indexed[0].h}p`;
      $('player-quality-badge').hidden = false;
    }

    sel.onchange = () => {
      const v = Number(sel.value);
      hls.currentLevel = v;
      if (v >= 0 && levels[v]?.height) {
        $('player-quality-badge').textContent = `${levels[v].height}p`;
      } else {
        $('player-quality-badge').textContent = 'تلقائي';
      }
    };
    $('quality-wrap').hidden = false;
  }

  async function attachStream(url, { isHls, isLive, generation, savedPos = 0 }) {
    const video = $('video');
    $('vlc').href = 'vlc-x-callback://x-callback-url/stream?url=' + encodeURIComponent(url);
    $('vlc').hidden = false;
    $('player-native-fallback').hidden = false;
    $('player-live-badge').hidden = !isLive;

    video.onloadedmetadata = () => {
      if (!isLive && savedPos > 0 && Number.isFinite(video.duration) && savedPos < video.duration - 15) {
        video.currentTime = savedPos;
      }
      if (video.videoHeight) {
        $('player-quality-badge').textContent = `${video.videoHeight}p`;
        $('player-quality-badge').hidden = false;
      }
    };

    const apple =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
      (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent));

    if (isHls && !(apple && video.canPlayType('application/vnd.apple.mpegurl'))) {
      const Hls = await loadHls();
      if (generation !== state.generation) return;
      if (!Hls?.isSupported()) throw new Error('المتصفح لا يدعم HLS. استخدم VLC أو التطبيق الأصلي.');
      state.hls = new Hls({
        enableWorker: false,
        lowLatencyMode: isLive,
        maxBufferLength: isLive ? 18 : 30,
        backBufferLength: isLive ? 12 : 30,
        capLevelToPlayerSize: false,
        abrEwmaDefaultEstimate: 5_000_000,
      });
      state.hls.loadSource(url);
      state.hls.attachMedia(video);
      state.hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (generation !== state.generation) return;
        populateHlsQualityPicker(state.hls);
        video.play().catch(() => {});
      });
      state.hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
        const lv = state.hls?.levels?.[data.level];
        if (lv?.height) {
          $('player-quality-badge').textContent = `${lv.height}p`;
          $('player-quality-badge').hidden = false;
        }
      });
      state.hls.on(Hls.Events.ERROR, async (_, data) => {
        if (!data.fatal || generation !== state.generation) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !sameServer) {
          $('player-status').textContent = 'تغيّر الاتصال — جارٍ إعادة اكتشاف السيرفر الحي…';
          try {
            const oldBase = state.base;
            await discover();
            if (state.base && state.base !== oldBase && url.startsWith(oldBase)) {
              const nextUrl = state.base + url.slice(oldBase.length);
              state.hls.loadSource(nextUrl);
              state.hls.startLoad();
              return;
            }
          } catch (_) {}
        }
        $('player-status').textContent = 'تعذر تشغيل البث في المتصفح. جرّب إعادة المحاولة أو فتح التطبيق الأصلي / VLC.';
      });
    } else {
      video.src = url;
      video.play().catch(() => {});
    }
  }

  async function addSubtitle(item, season, episode, generation) {
    try {
      const res = await api('/api/subtitles', { work_id: item.id, title: item.title || '', type: item.type || 'movie', season, episode, lang: 'ar' });
      const sub = (res.subtitles || []).find(s => ['ar', 'ara', 'arabic'].includes(String(s.lang || s.language || '').toLowerCase())) || (res.subtitles || [])[0];
      if (!sub || generation !== state.generation) return;
      let target = sub.sourceUrl || sub.download_url || sub.url;
      if (!target || !safeURL(target)) return;
      const parsed = new URL(target, state.base);
      if (parsed.pathname === '/api/subtitles/proxy' && parsed.origin === state.base) target = parsed.searchParams.get('url');
      if (!target || !safeURL(target)) return;
      const response = await fetchTimed(state.base + '/api/subtitles/proxy?' + new URLSearchParams({ url: target, fmt: 'vtt' }), { credentials: 'omit', cache: 'no-store' });
      if (!response.ok) return;
      const text = await response.text();
      if (generation !== state.generation || !text.trimStart().startsWith('WEBVTT')) return;
      state.subtitle = URL.createObjectURL(new Blob([text], { type: 'text/vtt' }));
      const track = node('track');
      track.kind = 'subtitles';
      track.label = 'العربية';
      track.srclang = 'ar';
      track.src = state.subtitle;
      track.default = true;
      $('video').append(track);
    } catch (_) {}
  }

  async function playItem(item, season, episode, force = false, serverIndex = null) {
    saveProgress();
    releaseMedia();
    state.playing = { ...item, season, episode, isLive: false };
    const generation = state.generation;
    if (!$('player').open) $('player').showModal();
    $('player-title').textContent = (item.title || 'دهب TV') + (episode ? ` · الحلقة ${episode}` : '');
    $('player-status').textContent = 'جارٍ اختيار أعلى سيرفر متفحص صوت وصورة…';
    $('player-retry').disabled = true;
    try {
      const q = { item_id: item.id, season, episode };
      if (force) q.force = 1;
      if (serverIndex !== null) q.server_index = serverIndex;
      const res = await api('/api/stream/race', q);
      if (generation !== state.generation) return;
      const url = safeURL(res.playback_url);
      if (!url || new URL(url).origin !== state.base) throw new Error('تعذر الحصول على رابط تشغيل آمن.');

      if (Array.isArray(res.available_servers) && res.available_servers.length > 0) {
        const sel = $('server-select');
        sel.replaceChildren();
        res.available_servers.forEach(s => {
          const opt = node('option', `${s.quality || 'Auto'} · ${s.name}${s.avVerified ? ' ✓' : ''}`);
          opt.value = String(s.index);
          sel.append(opt);
        });
        if (serverIndex !== null) sel.value = String(serverIndex);
        sel.onchange = () => playItem(item, season, episode, true, Number(sel.value));
        $('server-wrap').hidden = res.available_servers.length <= 1;
        if (res.available_servers[serverIndex || 0]?.quality) {
          $('player-quality-badge').textContent = res.available_servers[serverIndex || 0].quality;
          $('player-quality-badge').hidden = false;
        }
      }

      const saved = history.find(r => r.id === item.id && Number(r.season) === season && Number(r.episode) === episode);
      const isHls = Boolean(res.is_hls) || /\.m3u8(?:\?|$)/i.test(res.url || '');
      await attachStream(url, { isHls, isLive: false, generation, savedPos: saved?.position || 0 });
      $('player-status').textContent = /\.mkv|\/torrent\//i.test(url)
        ? 'قد يتطلب هذا الملف VLC أو التطبيق الأصلي للصوت/الصورة.'
        : 'البث جاهز بأعلى جودة متاحة.';
      addSubtitle(item, season, episode, generation);
    } catch (error) {
      if (generation === state.generation) {
        $('player-status').textContent = error.message;
        $('player-native-fallback').hidden = false;
      }
    } finally {
      if (generation === state.generation) $('player-retry').disabled = false;
    }
  }

  function toProxiedWatchUrl(rawUrl, referer = '') {
    const clean = safeURL(rawUrl);
    if (!clean) return '';
    if (state.base && clean.startsWith(state.base + '/api/')) return clean;
    const paramsObj = { url: clean };
    if (referer) paramsObj.referer = referer;
    return `${state.base}/api/watch?${new URLSearchParams(paramsObj)}`;
  }

  async function playLiveChannel(ch) {
    saveProgress();
    releaseMedia();
    state.playing = { title: ch.name || 'بث مباشر', isLive: true, isHls: true, channel: ch };
    const generation = state.generation;
    if (!$('player').open) $('player').showModal();
    $('player-title').textContent = ch.name || 'بث مباشر';
    $('player-live-badge').hidden = false;
    $('player-status').textContent = 'جارٍ تجهيز البث المباشر بأعلى جودة…';
    if (ch.quality) {
      $('player-quality-badge').textContent = ch.quality;
      $('player-quality-badge').hidden = false;
    }
    try {
      const candidates = [];
      if (ch.channel_uid) {
        const res = await fetchTimed(
          `${state.base}/api/live/play?${new URLSearchParams({ uid: ch.channel_uid })}`,
          { credentials: 'omit', cache: 'no-store' },
          12000
        );
        if (res.ok) {
          const data = await res.json();
          if (data?.primary?.url) candidates.push(data.primary);
          if (Array.isArray(data?.failover)) {
            data.failover.forEach(f => { if (f?.url) candidates.push(f); });
          }
        }
      }
      if (!candidates.length && ch.stream_url) {
        candidates.push({ url: ch.stream_url, quality: ch.quality || 'Live', kind: 'hls' });
      }
      if (!candidates.length) throw new Error('لا يوجد مصدر بث متاح لهذه القناة حالياً.');
      if (generation !== state.generation) return;

      const startCandidate = async idx => {
        const src = candidates[idx] || candidates[0];
        const proxied = safeURL(src.playback_url) || toProxiedWatchUrl(src.url, src.referer || '');
        const isHls = String(src.kind || '').toLowerCase() === 'hls' || /\.m3u8(?:\?|$)/i.test(src.url || '') || true;
        if (src.quality) {
          $('player-quality-badge').textContent = src.quality;
          $('player-quality-badge').hidden = false;
        }
        state.playing = { title: ch.name || 'بث مباشر', url: proxied, isLive: true, isHls, channel: ch };
        await attachStream(proxied, { isHls, isLive: true, generation });
        $('player-status').textContent = 'البث المباشر جاهز بأعلى جودة متاحة.';
      };

      if (candidates.length > 1) {
        const sel = $('server-select');
        sel.replaceChildren();
        candidates.forEach((c, idx) => {
          const opt = node('option', `${c.quality || 'مباشر'} · مصدر ${idx + 1}${c.verified ? ' ✓' : ''}`);
          opt.value = String(idx);
          sel.append(opt);
        });
        sel.onchange = () => {
          releaseMedia();
          state.playing = { title: ch.name || 'بث مباشر', isLive: true, isHls: true, channel: ch };
          startCandidate(Number(sel.value)).catch(err => { $('player-status').textContent = err.message; });
        };
        $('server-wrap').hidden = false;
      }

      await startCandidate(0);
    } catch (error) {
      if (generation === state.generation) {
        $('player-status').textContent = error.message;
        $('player-native-fallback').hidden = false;
      }
    }
  }

  async function playDirectStream({ title, url, isLive = true, isHls = true, quality = '' }) {
    saveProgress();
    releaseMedia();
    const proxied = toProxiedWatchUrl(url);
    state.playing = { title, url: proxied, isLive, isHls };
    const generation = state.generation;
    if (!$('player').open) $('player').showModal();
    $('player-title').textContent = title;
    $('player-status').textContent = 'جارٍ فتح البث المباشر بأعلى جودة…';
    if (quality) {
      $('player-quality-badge').textContent = quality;
      $('player-quality-badge').hidden = false;
    }
    try {
      if (!proxied) throw new Error('رابط البث غير صالح.');
      await attachStream(proxied, { isHls, isLive, generation });
      $('player-status').textContent = 'البث المباشر متصل.';
    } catch (error) {
      if (generation === state.generation) {
        $('player-status').textContent = error.message;
        $('player-native-fallback').hidden = false;
      }
    }
  }

  // Event Bindings
  let lastSaved = 0;
  $('video').addEventListener('timeupdate', () => {
    if (Date.now() - lastSaved > 5000) {
      saveProgress();
      lastSaved = Date.now();
    }
  });
  $('video').addEventListener('ended', saveProgress);
  $('video').addEventListener('error', () => {
    if (state.playing && $('video').getAttribute('src')) {
      $('player-status').textContent = 'تعذر تشغيل هذه الصيغة في متصفح تيليجرام. جرّب إعادة المحاولة أو VLC أو التطبيق الأصلي.';
      $('player-native-fallback').hidden = false;
    }
  });
  $('player').addEventListener('close', () => {
    saveProgress();
    releaseMedia();
    state.playing = null;
    continueShelf();
  });
  $('player-close').onclick = () => $('player').close();
  $('details-close').onclick = () => $('details').close();
  $('details').addEventListener('close', () => { detailVersion++; });
  $('match-close').onclick = () => $('match-dialog').close();
  $('player-retry').onclick = () => {
    if (!state.playing) return;
    if (state.playing.channel) playLiveChannel(state.playing.channel);
    else if (state.playing.isLive) playDirectStream(state.playing);
    else playItem(state.playing, state.playing.season, state.playing.episode, true);
  };
  $('fullscreen').onclick = async () => {
    const v = $('video');
    try {
      if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
      else {
        await v.requestFullscreen();
        await screen.orientation?.lock?.('landscape').catch(() => {});
      }
    } catch (_) {}
  };

  $('drawer-open').onclick = openDrawer;
  $('drawer-close').onclick = closeDrawer;
  $('drawer-scrim').onclick = closeDrawer;
  $('bottom-more').onclick = openDrawer;
  $('search-open').onclick = () => { location.hash = 'search'; };
  $('load-more').onclick = () => browse(false);
  $('live-filter').addEventListener('input', renderLiveChannels);
  $('radio-filter').addEventListener('input', renderRadios);

  document.querySelectorAll('#match-days .chip[data-day]').forEach(btn => {
    btn.onclick = () => loadMatches(Number(btn.dataset.day));
  });
  $('match-live-only').onclick = () => {
    state.matchLiveOnly = !state.matchLiveOnly;
    loadMatches(state.matchDay);
  };

  $('radio-toggle').onclick = () => {
    const a = $('radio-audio');
    if (a.paused) {
      a.play().catch(() => {});
      $('radio-toggle').textContent = '⏸';
    } else {
      a.pause();
      $('radio-toggle').textContent = '▶';
    }
  };
  $('radio-stop').onclick = () => {
    const a = $('radio-audio');
    a.pause();
    a.removeAttribute('src');
    a.load();
    state.activeRadio = null;
    $('radio-bar').hidden = true;
    renderRadios();
  };

  window.addEventListener('hashchange', route);
  window.addEventListener('pagehide', saveProgress);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveProgress(); });
  window.addEventListener('offline', () => setConn('غير متصل', 'err'));
  window.addEventListener('online', () => boot());

  let booting = false;
  async function boot() {
    if (booting) return;
    booting = true;
    $('notice').hidden = true;
    state.token = '';
    setConn('جارٍ الاتصال…');
    try {
      await discover();
      await session();
      setConn(tg?.initData ? 'متصل · Telegram' : 'متصل · دهب TV', 'ok');
      await loadHome();
      await route();
      if (deepLink) {
        const resume = { season: Number(params.get('season') || 1), episode: Number(params.get('episode') || 0) };
        await openDetail(deepLink, resume);
      }
    } catch (error) {
      setConn('غير متصل', 'err');
      notice(error.message || 'تعذر الوصول للسيرفر. تحقق من اتصالك ثم أعد المحاولة.');
    } finally {
      booting = false;
    }
  }

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }
  route();
  boot();
})();
