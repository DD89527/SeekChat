  function installEnhancedSearch() {
    'use strict';

    const headerForm = '#nsk-head form.search-box';
    const headerInput = 'input[name="q"][aria-label]';
    const listInput = '#nsc-app-shell #nsc-feed-search';
    const historyKey = 'nscLocalSearch';
    const active = () => document.body.classList.contains('nsc-app-active');
    let ui;
    let current;
    let restored = false;
    let resetFilter = false;

    function make(tag, className, text) {
      const el = document.createElement(tag);
      if (className) el.className = className;
      if (text !== undefined) el.textContent = text;
      return el;
    }

    function button(text, action, className = 'nsc-mini-btn') {
      const el = make('button', className, text);
      el.type = 'button';
      el.addEventListener('click', action);
      return el;
    }

    function sameOriginUrl(raw) {
      if (!raw) return null;
      try {
        const url = new URL(raw, location.origin);
        return url.origin === location.origin ? url : null;
      } catch {
        return null;
      }
    }

    function postUrl(raw) {
      const url = sameOriginUrl(raw);
      return /^\/post-\d+(?:-\d+)?$/.test(url?.pathname || '') ? url : null;
    }

    function avatarUrl(raw) {
      const url = sameOriginUrl(raw);
      return url?.pathname.startsWith('/avatar/') ? url.href : '';
    }


    async function getResults(query, page, signal) {
      const url = new URL('/search', location.origin);
      url.searchParams.set('q', query);
      if (page > 1) url.searchParams.set('page', String(page));
      const response = await fetch(url, { credentials: 'same-origin', signal });
      if (sameOriginUrl(response.url)?.pathname !== '/search') {
        throw new Error('搜索未能加载，请重试');
      }
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const frame = doc.querySelector('#nsk-frame');
      if (!response.ok) {
        if (response.status === 404 && frame?.textContent.includes('搜索词含有违规字符')) {
          throw new Error('搜索词含有 NodeSeek 不支持的字符');
        }
        if (response.status === 404 && /(?:没有|未)找[到著]|暂无(?:匹配|搜索结果)|没有(?:搜索)?结果/.test(frame?.textContent || '')) {
          return { items: [], next: false };
        }
        throw new Error('搜索未能加载，请重试');
      }
      const list = frame?.querySelector('ul.post-list');
      if (!frame || (!list && !doc.title.includes('NodeSeek-搜索'))) {
        throw new Error('搜索未能加载，请重试');
      }

      const items = [];
      const seen = new Set();
      for (const item of list ? parsePostListFromDoc(list) : []) {
        const link = postUrl(item.url);
        if (!link || !item.title || seen.has(item.postId) || isMemberHidden(item.author)) continue;
        seen.add(item.postId);
        items.push({ ...item, href: link.href, avatar: avatarUrl(item.avatar) });
      }

      const next = [...doc.querySelectorAll('a[aria-label][href]')].some((anchor) => {
        const link = sameOriginUrl(anchor.getAttribute('href'));
        return link?.pathname === '/search' && link.searchParams.get('q') === query &&
          Number(link.searchParams.get('page')) === page + 1;
      });
      return { items, next };
    }

    function historyView(snapshot) {
      try {
        const old = history.state;
        if (old !== null && (typeof old !== 'object' || Array.isArray(old))) return;
        const value = { ...old };
        if (snapshot) value[historyKey] = snapshot;
        else if (historyKey in value) delete value[historyKey];
        else return;
        history.replaceState(value, '');
      } catch {
        // Search still works if history is unavailable.
      }
    }

    function snapshot(view) {
      return { query: view.query, page: view.page, scroll: ui.list.scrollTop };
    }

    function openSearchPost(event, item, url) {
      if (event.defaultPrevented || event.button !== 0 ||
          event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      for (const link of ui.list.querySelectorAll('.nsc-site-search-result')) {
        const selected = link === event.currentTarget;
        link.classList.toggle('is-selected', selected);
        if (selected) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
      const targetFloor = /^#\d+$/.test(url.hash) ? url.hash.slice(1) : '';
      void openPostInChat({ ...item, url: url.pathname + url.search, targetFloor });
    }

    function render(view) {
      if (view !== current || !ui) return;
      const { list, pager, pageLabel, previous, next, pane } = ui;
      list.replaceChildren();
      const available = Boolean(view.result);
      previous.disabled = view.page <= 1 || view.loading;
      next.disabled = !view.result?.next || view.loading;
      pager.hidden = view.page <= 1 && !view.result?.next;
      pageLabel.textContent = `第 ${view.page} 页`;
      list.setAttribute('aria-busy', String(view.loading));
      pane.classList.add('nsc-site-search-open');
      if (!available || view.result.items.length === 0) {
        const status = make('div', 'nsc-site-search-status', view.loading ? '正在搜索…' :
          view.error || '未找到匹配的帖子');
        status.setAttribute('role', 'status');
        list.append(status);
        if (view.error) {
          list.append(button('重试', () => show(view.query, view.page),
            'nsc-mini-btn nsc-site-search-retry'));
        }
        return;
      }
      const entries = document.createDocumentFragment();
      for (const item of view.result.items) {
        const url = postUrl(item.href);
        if (!url) continue;
        const link = make('a', 'nsc-topic-item nsc-site-search-result');
        link.href = url.href;
        if (item.postId === state.currentPostId) {
          link.classList.add('is-selected');
          link.setAttribute('aria-current', 'true');
        }
        const src = avatarUrl(item.avatar);
        if (src) {
          const avatar = make('img', 'nsc-topic-avatar');
          avatar.src = src;
          avatar.alt = '';
          avatar.loading = 'lazy';
          link.append(avatar);
        } else {
          const initials = make('span', 'nsc-topic-avatar-fb', item.author?.slice(0, 1) || 'S');
          initials.setAttribute('aria-hidden', 'true');
          link.append(initials);
        }
        const body = make('div', 'nsc-topic-body');
        const meta = make('div', 'nsc-topic-meta nsc-site-search-meta');
        const activity = [`回复 ${item.replies}`, item.timeText].filter(Boolean).join(' · ');
        meta.append(
          make('span', 'nsc-site-search-author', [item.author, item.category].filter(Boolean).join(' · ')),
          make('span', 'nsc-site-search-activity', activity),
        );
        body.append(
          make('div', 'nsc-topic-title', item.title),
          meta,
        );
        link.append(body);
        link.addEventListener('click', (event) => openSearchPost(event, item, url));
        entries.append(link);
      }
      list.append(entries);
      list.scrollTop = view.scroll || 0;
      historyView(snapshot(view));
    }

    function clearListFilter() {
      resetFilter = true;
      ui.input.value = '';
      ui.input.dispatchEvent(new Event('input', { bubbles: true }));
      resetFilter = false;
    }

    function finishSearch() {
      if (!current || !ui) return;
      const query = current.query;
      current.controller?.abort();
      current = null;
      ui.pane.classList.remove('nsc-site-search-open');
      ui.list.replaceChildren();
      ui.input.placeholder = '筛选当前列表';
      ui.input.setAttribute('aria-label', '筛选当前列表，按回车搜索全站');
      clearListFilter();
      const top = document.querySelector(`${headerForm} ${headerInput}`);
      if (top?.value === query) top.value = '';
      historyView(null);
    }

    function show(query, page = 1, saved = {}) {
      if (!ui || !query) return;
      if (!current) clearListFilter();
      current?.controller?.abort();
      const view = current = { query, page, scroll: saved.scroll || 0 };
      ui.input.value = query;
      ui.input.placeholder = '搜索全站';
      ui.input.setAttribute('aria-label', '搜索全站');
      const top = document.querySelector(`${headerForm} ${headerInput}`);
      if (top) top.value = query;
      view.loading = true;
      render(view);
      historyView({ query, page, scroll: view.scroll });
      view.controller = new AbortController();
      getResults(query, page, view.controller.signal).then((result) => {
        view.result = result;
      }).catch((error) => {
        if (error.name !== 'AbortError') view.error = error instanceof TypeError ? '搜索未能加载，请重试' : error.message;
      }).finally(() => {
        view.loading = false;
        render(view);
      });
    }

    function restoreSearch() {
      const saved = history.state?.[historyKey];
      if (typeof saved?.query !== 'string' || !saved.query.trim() ||
          !Number.isSafeInteger(saved.page) || saved.page < 1) return;
      show(saved.query, saved.page, saved);
    }

    function openSearch(event, input) {
      if (!input) return;
      if (!ui) mount();
      if (!ui) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const query = input.value.trim();
      if (!query) {
        input.focus();
        return;
      }
      if (event.repeat) return;
      show(query);
    }

    window.addEventListener('keydown', (event) => {
      if (!active() || event.key !== 'Enter' || event.isComposing || event.keyCode === 229 ||
          event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement &&
          event.target.matches(`${listInput}, ${headerForm} ${headerInput}`)) {
        openSearch(event, event.target);
      }
    }, true);

    window.addEventListener('submit', (event) => {
      if (!active() || !(event.target instanceof HTMLFormElement) || !event.target.matches(headerForm)) return;
      openSearch(event, event.target.querySelector(headerInput));
    }, true);

    window.addEventListener('click', (event) => {
      if (!active() || !(event.target instanceof Element)) return;
      if (current && event.target.closest('#nsc-app-shell .nsc-pane-nav .nsc-nav-item')) {
        finishSearch();
      }
      const icon = event.target.closest('svg, input[type="submit"], button[type="submit"]');
      const form = icon?.parentElement;
      if (form?.matches(headerForm)) openSearch(event, form.querySelector(headerInput));
    }, true);

    window.addEventListener('input', (event) => {
      if (current && active() && !resetFilter && event.target === ui?.input) {
        event.stopImmediatePropagation();
      }
    }, true);

    window.addEventListener('pagehide', () => {
      if (current && ui) historyView(snapshot(current));
    });

    function mount() {
      const input = document.querySelector(listInput);
      const pane = input?.closest('.nsc-pane-list');
      const head = input?.closest('.nsc-list-head');
      if (!input || !pane || !head) return;
      if (ui?.input !== input) {
        const row = make('div', 'nsc-site-search-row');
        const submit = button('搜全站', (event) => { if (active()) openSearch(event, input); },
          'nsc-mini-btn nsc-site-search-submit');
        const heading = make('div', 'nsc-site-search-heading');
        const exit = button('×', () => {
          finishSearch();
          input.focus();
        });
        exit.setAttribute('aria-label', '关闭搜索结果');
        heading.append(make('span', '', '搜索结果'), exit);
        const list = make('div', 'nsc-topic-scroll nsc-site-search-list');
        list.setAttribute('aria-label', '搜索结果');
        const pager = make('div', 'nsc-site-search-pager');
        pager.hidden = true;
        const previous = button('上一页', () => {
          if (current?.page > 1) show(current.query, current.page - 1);
        });
        const next = button('下一页', () => {
          if (current?.result?.next) show(current.query, current.page + 1);
        });
        const pageLabel = make('span');
        pager.append(previous, pageLabel, next);
        pane.append(list, pager);
        input.placeholder = '筛选当前列表';
        input.setAttribute('aria-label', '筛选当前列表，按回车搜索全站');
        input.before(heading, row);
        row.append(input, submit);
        ui = { pane, input, list, pager, previous, next, pageLabel };
        if (current) render(current);
      }
      if (active() && !restored) {
        restored = true;
        restoreSearch();
      }
    }

    const style = document.createElement('style');
    style.textContent = `
      #nsc-app-shell .nsc-site-search-row { display: flex; gap: 6px; align-items: center; }
      #nsc-app-shell .nsc-site-search-row #nsc-feed-search { flex: 1 1 auto; min-width: 0; }
      #nsc-app-shell .nsc-site-search-submit { flex: none; height: 28px; white-space: nowrap; }
      body.nsc-app-active #nsk-head form.search-box > svg { pointer-events: auto; cursor: pointer; }
      #nsc-app-shell .nsc-site-search-heading,
      #nsc-app-shell .nsc-site-search-list,
      #nsc-app-shell .nsc-site-search-pager { display: none; }
      #nsc-app-shell .nsc-site-search-open .nsc-list-title-row,
      #nsc-app-shell .nsc-site-search-open #nsc-list-toolbar,
      #nsc-app-shell .nsc-site-search-open #nsc-topic-scroll { display: none; }
      #nsc-app-shell .nsc-site-search-open .nsc-site-search-heading {
        display: flex; justify-content: space-between; align-items: center; font-size: 14px; font-weight: 700;
      }
      #nsc-app-shell .nsc-site-search-open .nsc-site-search-list { display: block; }
      #nsc-app-shell .nsc-site-search-open .nsc-site-search-pager:not([hidden]) {
        display: flex; align-items: center; justify-content: space-between;
        padding: 7px 10px; border-top: 1px solid var(--nsc-border); font-size: 11px; color: var(--nsc-muted);
      }
      #nsc-app-shell .nsc-site-search-pager button:disabled { opacity: .45; cursor: default; }
      #nsc-app-shell .nsc-site-search-result { text-decoration: none; color: var(--nsc-text); }
      #nsc-app-shell .nsc-site-search-author { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      #nsc-app-shell .nsc-site-search-activity { flex: none; margin-inline-start: auto; white-space: nowrap; }
      #nsc-app-shell .nsc-site-search-status { padding: 19px 8px 8px; text-align: center; font-size: 12px; color: var(--nsc-muted); }
      #nsc-app-shell .nsc-site-search-retry { display: flex; width: fit-content; margin: 0 auto; }
    `;
    document.head.append(style);
    new MutationObserver(mount).observe(document.body, {
      childList: true, attributes: true, attributeFilter: ['class'],
    });
    mount();
  }
