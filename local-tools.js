// Optional panel for the local tool server on Mac. Without a server the host
// never reports tools, and nothing on this page changes.
window.LocalTools = (() => {
  'use strict';
  const bridge = window.chrome?.webview;
  const box = document.getElementById('local-tools');
  const api = { on: false, button };
  if (!bridge || !box) return api;
  const esc = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const names = {
    design: L('디자인팀', 'Design'),
    research: L('리서치팀', 'Research'),
    office: L('사무팀', 'Office'),
    seo: L('SEO팀', 'SEO'),
    marketing: L('마케팅팀', 'Marketing'),
    ads: L('광고팀', 'Ads'),
    social: L('소셜 미디어팀', 'Social'),
    automation: L('자동화팀', 'Automation'),
    growth: L('성장팀', 'Growth'),
    expert: L('전문가팀', 'Expert'),
    product: L('제품개발팀', 'Product'),
    other: L('그 밖의 팀', 'Other teams'),
  };
  const switches = {
    web: [L('인터넷', 'Web'), L('웹 검색과 웹페이지 읽기', 'Search the web and read pages')],
    browser: [L('브라우저', 'Browser'), L('브라우저로 사이트를 열고 조작하기', 'Open and operate sites')],
    write: [
      L('파일 쓰기', 'Write files'),
      L('작업 폴더에 파일 만들고 고치기', 'Create and edit files in the work folder'),
    ],
    run: [L('명령 실행', 'Run commands'), L('작업 폴더에서 코드 실행하기', 'Run code in the work folder')],
  };
  let data = null,
    desk = 'design',
    query = '',
    expected = '';

  function button() {
    return api.on
      ? btn(
          'localTools',
          ic('stack', 17) + '<span>' + L('도구', 'Tools') + '</span>',
          'barbtn',
          L('팀별 도구와 권한', 'Tools and permissions by team'),
          `aria-label="${L('도구', 'Tools')}"`
        )
      : '';
  }
  function ask(op, more = {}) {
    expected = crypto.randomUUID();
    bridge.postMessage({ op, id: expected, ...more });
  }
  function rows() {
    const text = query.trim().toLowerCase();
    const list = (Array.isArray(data.tools) ? data.tools : []).filter((tool) =>
      text
        ? [tool.name, tool.kind, tool.about].join(' ').toLowerCase().includes(text)
        : !Array.isArray(tool.teams) || tool.teams.includes(desk)
    );
    if (!list.length) return `<li class="lt-none">${L('맞는 도구가 없어요.', 'No matching tools.')}</li>`;
    return list.map((tool) => `<li><b>${esc(tool.name)}</b><span>${esc(tool.about)}</span></li>`).join('');
  }
  function draw() {
    const head = `<header><h2 id="localToolsTitle">${L('로컬 도구', 'Local tools')}</h2><button type="button" data-lt="close" aria-label="${L('닫기', 'Close')}">✕</button></header>`;
    if (!data?.ready) {
      box.innerHTML = head + `<p class="lt-note">${L('도구 정보를 불러오고 있어요.', 'Loading tools…')}</p>`;
      return;
    }
    const recent = (Array.isArray(data.recent) ? data.recent : [])
      .map((row) => `<li><span>${esc(names[row.team] || row.team)}</span><b>${esc(row.tool)}</b></li>`)
      .reverse()
      .join('');
    box.innerHTML =
      head +
      `<div class="lt-body"><nav aria-label="${L('팀', 'Teams')}">${data.desks
        .map(
          (d) =>
            `<button type="button" data-desk="${esc(d)}" aria-pressed="${d === desk}">${esc(names[d] || d)}</button>`
        )
        .join('')}</nav><div class="lt-main">` +
      (data.failed
        ? `<p class="lt-note" role="alert">${L('권한을 저장하지 못했어요.', 'The permission was not saved.')}</p>`
        : '') +
      `<section><h3>${L('권한', 'Permissions')}</h3>${data.switches
        .map((name) => {
          const [title, about] = switches[name] || [name, ''];
          const checked = data.perms?.[desk]?.[name] === true ? 'checked' : '';
          return `<label><input type="checkbox" data-switch="${esc(name)}" ${checked}/><span><b>${esc(title)}</b><small>${esc(about)}</small></span></label>`;
        })
        .join('')}</section>` +
      `<section><h3>${L('쓸 수 있는 도구', 'Available tools')}</h3><input type="search" value="${esc(query)}" placeholder="${L('전체에서 찾기', 'Search all tools')}" aria-label="${L('도구 찾기', 'Find tools')}"/><ul class="lt-list">${rows()}</ul></section>` +
      (recent
        ? `<section><h3>${L('최근에 쓴 도구', 'Recently used')}</h3><ul class="lt-recent">${recent}</ul></section>`
        : '') +
      '</div></div>';
  }
  function open() {
    if (!api.on) return;
    draw();
    if (!box.open) box.showModal();
    ask('tools');
  }
  bridge.addEventListener('message', ({ data: message }) => {
    if (message?.type === 'ready') {
      const on = message.tools === true;
      if (on === api.on) return;
      api.on = on;
      if (!on && box.open) box.close();
      // The host can answer before the deferred page scripts have run.
      queueMicrotask(() => {
        if (typeof chromeUI === 'function') chromeUI();
      });
    }
    if (message?.type !== 'tools' || message.id !== expected) return;
    const focused = document.activeElement?.dataset?.switch;
    const top = box.querySelector('.lt-main')?.scrollTop || 0;
    data = { ...(message.failed ? data : {}), ...message };
    draw();
    const main = box.querySelector('.lt-main');
    if (main) main.scrollTop = top;
    if (focused) box.querySelector(`[data-switch="${CSS.escape(focused)}"]`)?.focus();
  });
  box.addEventListener('click', (event) => {
    const target = event.target.closest('button');
    if (target?.dataset.lt === 'close') box.close();
    if (!target?.dataset.desk) return;
    desk = target.dataset.desk;
    query = '';
    draw();
    box.querySelector(`[data-desk="${CSS.escape(desk)}"]`)?.focus();
  });
  box.addEventListener('change', (event) => {
    const name = event.target.dataset.switch;
    if (name) ask('setTools', { desk, name, on: event.target.checked });
  });
  box.addEventListener('input', (event) => {
    if (event.target.type !== 'search') return;
    query = event.target.value;
    box.querySelector('.lt-list').innerHTML = rows();
  });
  return Object.assign(api, { open });
})();
