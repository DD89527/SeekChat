  const enhancedProgressTitles = [
    '等级进度',
    '今日发帖可得鸡腿',
    '今日评论可得鸡腿',
    '今日签到获得鸡腿',
    '今日免费投喂鸡腿额度',
  ];

  function extractEnhancedProgress(doc) {
    if (doc?.location?.pathname !== '/progress') return null;
    const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
    const rows = new Map();
    for (const bar of doc.querySelectorAll('.p-bar')) {
      const title = text(bar.previousElementSibling);
      if (!enhancedProgressTitles.includes(title)) continue;
      const value = text(bar.querySelector('.progress-text'));
      const [left, right] = [...(bar.lastElementChild?.children || [])].map(text);
      const quantity = value.match(/^(\d+)\s*\/\s*(\d+)$/);
      if (!quantity || !left || !right) continue;
      const available = Number(quantity[2]) > 0;
      const width = bar.querySelector('.inside-bar')?.style.width || '';
      if (available && !/^-?\d+(?:\.\d+)?%$/.test(width)) continue;
      const percent = available ? Math.max(0, Math.min(100, parseFloat(width))) : 0;
      rows.set(title, { title, value, left, right, percent });
    }
    return enhancedProgressTitles.every((title) => rows.has(title)) ? enhancedProgressTitles.map((title) => rows.get(title)) : null;
  }

  function fetchEnhancedProgress() {
    return new Promise((resolve, reject) => {
      const frame = document.createElement('iframe');
      frame.hidden = true;
      frame.title = 'NodeSeek 原版等级进度';
      frame.src = '/progress';
      let timer;
      let observer;
      function finish(error, rows) {
        frame.onload = null;
        observer?.disconnect();
        clearTimeout(timer);
        frame.remove();
        if (error) reject(error);
        else resolve(rows);
      }
      frame.onload = () => {
        observer?.disconnect();
        const doc = frame.contentDocument;
        if (!doc?.documentElement || doc.location?.pathname !== '/progress') return;
        const read = () => {
          const rows = extractEnhancedProgress(doc);
          if (rows) finish(null, rows);
        };
        observer = new MutationObserver(read);
        observer.observe(doc.documentElement, {
          subtree: true, childList: true, characterData: true, attributes: true,
          attributeFilter: ['style'],
        });
        read();
      };
      timer = setTimeout(() => finish(new Error("未能读取等级进度，请刷新或打开原版页面。")), 12000);
      document.body.append(frame);
    });
  }

  function makeProgressElement(tag, className, contents) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (contents !== undefined) el.textContent = contents;
    return el;
  }

  function renderNativeProgressRow(row) {
    const card = makeProgressElement('section', 'nsc-native-progress-card');
    const heading = makeProgressElement('div', 'nsc-native-progress-heading');
    heading.append(makeProgressElement('span', '', row.title), makeProgressElement('span', 'nsc-native-progress-value', row.value));
    const track = makeProgressElement('div', 'nsc-native-progress-track');
    track.setAttribute('aria-hidden', 'true');
    const fill = makeProgressElement('div', 'nsc-native-progress-fill');
    fill.style.width = `${row.percent}%`;
    track.append(fill);
    const scale = makeProgressElement('div', 'nsc-native-progress-scale');
    scale.append(makeProgressElement('span', '', row.left), makeProgressElement('span', '', row.right));
    card.append(heading, track, scale);
    return card;
  }
  function renderEnhancedProgress(body, subbar) {
    const progress = state.hubData.progress;
    const label = makeProgressElement("span", "", "账号等级与每日互动额度");
    label.style.cssText = "font-size:12px;color:var(--nsc-muted);";
    const refresh = makeProgressElement("button", "nsc-mini-btn", progress.loading ? "读取中…" : "刷新");
    refresh.type = "button";
    refresh.disabled = progress.loading;
    refresh.addEventListener("click", () => loadHubProgress(true));
    subbar.append(label, refresh);

    const panel = makeProgressElement("div", "nsc-native-progress");
    panel.setAttribute("aria-busy", String(progress.loading));
    panel.append(...(progress.data || []).map(renderNativeProgressRow));
    if (!progress.data || progress.error) {
      const note = makeProgressElement("div", "nsc-native-progress-note", progress.error
        ? (progress.data ? "未能刷新，当前显示上次结果。" : progress.error)
        : "正在读取等级进度…");
      note.setAttribute("role", "status");
      panel.append(note);
    }
    body.append(panel);
  }
