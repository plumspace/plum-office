'use strict';
// Only the desktop host checks the official clients. No login data enters storage.
const Connections = (() => {
  const names = { codex: 'Codex', claude: 'Claude Code', antigravity: 'Antigravity' };
  const icons = { codex: 'terminal', claude: 'sonnet', antigravity: 'antigravity' };
  const colors = { codex: '#92afff', claude: '#efa980', antigravity: '#82d6c5' };
  let ids = ['codex', 'claude'],
    gemini = [];
  const provider = (k) =>
    Pipeline.models[k]?.startsWith('agy-')
      ? 'antigravity'
      : Pipeline.models[k]?.startsWith('claude-')
        ? 'claude'
        : 'codex';
  let requestedProfile = null;
  const matchesProfile = (k, useDefault) =>
    provider(k) !== 'codex' || (k === 'codex_default') === !!useDefault;
  const forProfile = (keys) => keys.filter((k) => matchesProfile(k, requestedProfile ?? db.codexDefault));
  const available = (k) =>
    matchesProfile(k, plan.codexDefault) &&
    (provider(k) !== 'antigravity' || gemini.includes(Pipeline.models[k]));
  const services = (keys) =>
    Object.keys(names)
      .filter((p) => keys.some((k) => k !== 'neon' && provider(k) === p))
      .map((p) => names[p])
      .join(' · ');
  const leader = (keys) =>
    [
      'sol',
      'codex_default',
      'sonnet',
      'hydrogen',
      'gemini_neon',
      'carbon',
      'terra',
      'astra',
      'opus',
      'helium',
      'luna',
      'haiku',
    ].find((k) => keys.includes(k));
  const alternative = (m, keys) => {
    const groups = [
      ['sol', 'sonnet', 'gemini_neon'],
      ['astra', 'opus', 'carbon'],
      ['luna', 'haiku', 'helium'],
      ['terra', 'sonnet', 'hydrogen'],
    ];
    const matches = groups.filter((list) => list.includes(m)).flat();
    return matches.find((k) => k !== m && keys.includes(k)) || leader(keys);
  };
  const label = (k) => models[k] + ' · ' + names[provider(k)];
  const fastOptions = (keys, m) =>
    Director.quickChoices(keys)
      .map((k) => opt(k, label(k), m))
      .join('');
  const dialog = $('connections');
  const stateLabel = {
    checking: L('확인 중', 'Checking'),
    ready: L('로그인 확인', 'Signed in'),
    signedOut: L('로그인 필요', 'Sign in required'),
    missing: L('설치 필요', 'Not installed'),
    unknown: L('확인 실패', 'Check failed'),
  };
  const bridge = window.chrome?.webview;
  const rpc = new Map();
  let supported = false,
    statusMap = {},
    selection = {},
    step = 0,
    checking = false,
    busy = false,
    notice = '',
    plan = {},
    session = 0;
  function exchange(op, fields = {}, expected = op) {
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(null), 18000);
      function finish(data) {
        clearTimeout(timer);
        rpc.delete(id);
        resolve(data);
      }
      rpc.set(id, { expected, finish });
      try {
        bridge.postMessage({ op, id, ...fields });
      } catch {
        finish(null);
      }
    });
  }
  function receive({ data }) {
    const request = rpc.get(data?.id);
    if (request && data.type === request.expected) request.finish(data);
  }
  function status() {
    if (!supported)
      return (
        '<span><i class="dot ' +
        (ui.live.length ? 'good' : 'warn') +
        '"></i>' +
        (ui.live.length ? L('Codex 감지', 'Codex detected') : L('직접 전달 모드', 'Manual mode')) +
        '</span><span class="desktop">' +
        (ui.live.length
          ? L('텍스트 전용', 'Text only')
          : L(`자동 실행은 ${desktopOS} 앱에서`, `Use the ${desktopOS} app to run models`)) +
        '</span>'
      );
    const summary = services(ui.live);
    return (
      btn(
        'connections',
        '<i class="dot ' +
          (summary ? 'good' : 'warn') +
          '"></i>' +
          (summary || (checking ? L('AI 확인 중', 'Checking services') : L('AI 연결', 'AI connections'))) +
          ic('right', 11),
        'providerStatus',
        L('AI 연결 설정 열기', 'Open AI connections')
      ) +
      '<span class="desktop">' +
      (summary
        ? window.LocalTools?.on
          ? L('로컬 도구 사용', 'Local tools on')
          : L('텍스트 전용', 'Text only')
        : L('직접 전달 모드', 'Manual mode')) +
      '</span>'
    );
  }
  function entry() {
    return supported
      ? btn(
          'connections',
          ic('flow', 17) +
            '<b>' +
            L('AI 연결', 'AI connections') +
            '</b><span class="stretch"></span><span>' +
            h(services(ui.live) || L('직접 전달', 'Manual')) +
            '</span>' +
            ic('right', 14),
          'providerEntry',
          L('AI 연결 관리', 'Manage AI connections')
        )
      : '';
  }
  const chosen = () => ids.filter((k) => selection[k] && statusMap[k] === 'ready');
  const selectedKeys = () =>
    Object.keys(Pipeline.models).filter((k) => available(k) && chosen().includes(provider(k)));
  const toggle = (id, checked, label) =>
    `<span class="switch"><input type="checkbox" id="${id}" aria-label="${label}" ${checked ? 'checked' : ''}><i></i></span>`;
  function serviceRow(k) {
    const state = statusMap[k] || 'checking',
      ready = state === 'ready';
    const note =
      state === 'checking'
        ? L('설치와 로그인 상태를 확인하고 있어요.', 'Checking installation and sign-in status.')
        : state === 'missing'
          ? k === 'antigravity'
            ? L(
                'Antigravity CLI를 설치한 뒤 다시 확인하세요.',
                'Install the Antigravity CLI, then check again.'
              )
            : L('공식 프로그램을 설치한 뒤 다시 확인하세요.', 'Install the official CLI, then check again.')
          : state === 'unknown'
            ? k === 'antigravity'
              ? L(
                  'CLI 버전과 계정에서 사용할 수 있는 Gemini 모델을 확인하세요.',
                  'Check your CLI version and available Gemini models.'
                )
              : L(
                  '정식 설치본과 로그인 상태를 확인한 뒤 다시 시도하세요.',
                  'Check your installation and sign-in status, then retry.'
                )
            : state === 'signedOut'
              ? isMac
                ? L(
                    '로그인 안내를 열고 터미널에서 공식 CLI에 로그인하세요.',
                    'Open the sign-in guide and sign in to the official CLI in Terminal.'
                  )
                : L(
                    '공식 프로그램에서 본인 계정으로 로그인하세요.',
                    'Sign in with your account in the official CLI.'
                  )
              : Object.keys(Pipeline.models)
                  .filter((m) => available(m) && provider(m) === k)
                  .map((m) => models[m].replace(/^Gemini /, ''))
                  .join(' · ');
    const a = ready
      ? toggle('use-' + k, selection[k], L(names[k] + ' 사용', 'Enable ' + names[k]))
      : state === 'checking'
        ? ''
        : '<button class="pl-btn" data-provider="' +
          k +
          '" data-action="' +
          (state === 'missing' || state === 'unknown' ? 'install' : 'login') +
          '">' +
          (state === 'missing' || state === 'unknown'
            ? L('설치 안내', 'Install guide')
            : isMac
              ? L('로그인 안내', 'Sign-in guide')
              : L('로그인', 'Sign in')) +
          ic('out', 13) +
          '</button>';
    return `<div class="client ${k} ${ready && selection[k] ? 'active' : ''}">
    <span class="clientIcon">${ic(icons[k], 23)}</span>
    <div><div class="clientTitle"><b>${names[k]}</b><small class="${state}">${stateLabel[state]}</small></div><p>${note}</p></div>
    ${a}</div>`;
  }
  function side() {
    return `<aside class="setupRail"><div class="setupBrand">${logo}Plum Office</div>
   <div class="setupIndex">${[L('AI 연결', 'AI connections'), L('업무 배정', 'Routing')]
     .map(
       (title, i) =>
         '<button class="pl-row" data-action="step' +
         i +
         '" ' +
         (i === step ? 'aria-current="step"' : i === 1 && !chosen().length ? 'disabled' : '') +
         '><i>' +
         (i < step ? ic('check', 14) : i + 1) +
         '</i>' +
         title +
         '</button>'
     )
     .join('')}</div>
   <div class="setupMap" aria-hidden="true">
    <svg viewBox="0 0 196 108" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">
    <path d="M98 34v20M30 76V62q0-8 8-8h120q8 0 8 8v14${ids.length === 3 ? 'M98 54v22' : ''}" stroke-dasharray="3 4"/>
    <g transform="translate(98 24)"><path d="M-26 0 0 13 26 0v8L0 21-26 8Z" fill="#4264a9" stroke="none"/><path d="M-26-8 0 5 26-8v8L0 13-26 0Z" fill="#6189da" stroke="none"/><path d="m-26-8 26-13 26 13-26 13Z" fill="#94b5ff" stroke="none"/></g>
    ${ids.map((k, i) => '<g transform="translate(' + (30 + (136 * i) / (ids.length - 1)) + ' 86)" stroke="' + (chosen().includes(k) ? colors[k] : '#737b8b') + '"><rect x="-18" y="-14" width="36" height="28" rx="7" fill="#222731"/><path transform="translate(-11 -11) scale(.92)" d="' + glyphs[icons[k]] + '"/></g>').join('')}
    </svg>
    <b>${chosen().length ? L(chosen().length + '개 서비스 선택', chosen().length + (chosen().length === 1 ? ' service selected' : ' services selected')) : isMac ? L('내 Mac에서 연결', 'Connect on this Mac') : L('내 PC에서 연결', 'Connect on this PC')}</b>
    <p>${L('이 기기에 선택한 설정과<br>작업 기록을 저장해요.', 'Settings and work history stay on this device.')}</p></div>
   </aside>`;
  }
  function callNotice() {
    const cap = 1 + plan.limit + (plan.review ? 3 : 0);
    return plan.pause
      ? L(
          'CEO가 한 번 호출된 뒤 멈춰요. 계획을 확인하고 승인하면 최대 ' + (cap - 1) + '회 더 호출해요.',
          'Review the plan after one CEO call. Approving it allows up to ' +
            (cap - 1) +
            ' more call' +
            (cap === 2 ? '' : 's') +
            '.'
        )
      : L(
          'CEO가 선택한 팀이 바로 일해요. 한 요청에 최대 ' + cap + '회 호출해요.',
          'Teams start automatically. Each request can use up to ' + cap + ' calls.'
        );
  }
  function policyPage() {
    const keys = selectedKeys(),
      lead = keys.includes(plan.model) ? plan.model : leader(keys);
    const fast = Director.quickModel(
      keys,
      plan.fast || { claude: 'haiku', antigravity: 'helium', codex: 'luna' }[provider(lead)]
    );
    plan.model = lead;
    plan.fast = fast;
    return `<div class="setupFields">
   <label><span>${ic('astra', 17)}<b>${L('총괄 CEO', 'CEO planner')}</b></span><select id="setupCEO">${keys.map((k) => opt(k, label(k), lead)).join('')}</select></label>
   <label><span>${ic('auto', 17)}<b>${L('빠른 질문', 'Quick answer')}</b></span><select id="setupFast">${fastOptions(keys, fast)}</select></label>
   <label><span>${ic('team', 17)}<b>${L('참여 부서', 'Team limit')}</b></span><select id="setupLimit">${Planner.teams
     .slice(0, 11)
     .map((_, i) =>
       opt(
         String(i + 1),
         L('최대 ' + (i + 1) + '개 팀', 'Up to ' + (i + 1) + (i ? ' teams' : ' team')),
         String(plan.limit)
       )
     )
     .join('')}</select></label>
   </div>
   <label class="setupReview"><div><b>${L('부서에 전달하기 전에 확인', 'Approve the plan before teams start')}</b><p id="callNotice" aria-live="polite">${callNotice()}</p></div>${toggle('setupPause', plan.pause, L('부서에 전달하기 전에 확인', 'Approve the plan before teams start'))}</label>
   <label class="setupReview"><div><b>${L('관련 채팅방 찾기', 'Find related rooms')}</b><p>${L('첫 호출 때 CEO가 최근 방 제목과 분류를 최대 24개까지 받아요. 끄면 현재 방이나 직접 선택한 방만 참고해요.', 'The CEO can receive up to 24 recent room titles and categories. Turn this off to share only the current or selected room.')}</p></div>${toggle('setupRooms', plan.roomList, L('관련 채팅방 찾기', 'Find related rooms'))}</label>
   <p class="setupHint">${ic('flow', 16)}<span>${L('첫 호출에 첨부 자료를 최대 1,600자까지 보내요. ', 'The first call includes up to 1,600 characters of attachments. ')}${chosen().length > 1 ? L('이후 선택한 서비스 간에 자료와 앞 단계 결과가 공유될 수 있어요.', 'Later steps may share attachment text and results across the selected services.') : L('빠른 질문은 CEO 배정 없이 한 번만 호출해요.', 'Quick answers skip planning and use just one call.')}</span></p>`;
  }
  function draw(focus) {
    const first = !db.providers,
      count = chosen().length;
    const previous = focus || document.activeElement?.id;
    const currentPane = dialog.querySelector('.setupMain');
    const y = dialog.open && currentPane?.dataset.step === String(step) ? currentPane.scrollTop : 0;
    const manualHint = L(
      '복사한 요청을 다른 AI 앱에 전달하고, 돌아온 답변을 붙여 넣으세요.',
      'Copy the request into another AI app, then paste the answer here.'
    );
    dialog.innerHTML =
      side() +
      `<div class="setupWork">
    <div class="setupHeader"><span>${first ? L('처음 설정', 'Set up') : L('연결 설정', 'Connections')} <em>/</em> ${L(step + 1 + '단계', 'Step ' + (step + 1) + ' of 2')}</span><span class="stretch"></span>${languageButton()}
    ${first ? '' : '<button class="icon" data-action="close" aria-label="' + L('닫기', 'Close') + '">' + ic('close', 17) + '</button>'}</div>
    <section class="setupMain" data-step="${step}">
     <h2 id="connectTitle" tabindex="-1">${step ? L('누가 먼저 요청을 받을까요?', 'Who takes the first request?') : L('사용할 AI를 선택하세요', 'Choose your AI services')}</h2>
     <p>${step ? L('총괄과 빠른 질문 담당을 정하세요. 부서별 모델은 설정에서 바꿀 수 있어요.', 'Choose models for planning and quick answers. You can set team preferences later.') : isMac ? L('Mac의 터미널에서 각 서비스의 공식 CLI에 로그인하세요. Plum Office에는 API 키를 입력하지 않아요.', 'Sign in to each official CLI in Terminal on this Mac. Plum Office never asks for API keys.') : L('이 PC의 공식 프로그램에서 로그인해요. Plum Office에는 API 키를 입력하지 않아요.', 'Sign in through each service’s official command-line app on this PC. Plum Office never asks for API keys.')}</p>
     ${
       step
         ? policyPage()
         : `<div class="setupLine"><b>${isMac ? L('이 Mac의 서비스', 'Services on this Mac') : L('이 PC의 서비스', 'Services on this PC')}</b><button data-action="probe" class="quiet" ${checking ? 'disabled' : ''}>${ic('refresh', 14)}${checking ? L('확인 중', 'Checking') : L('다시 확인', 'Check again')}</button></div>
     <div class="clientList">${ids.map(serviceRow).join('')}</div>
     ${chosen().includes('codex') ? `<label class="setupReview codex-profile"><div><b>${L('Codex CLI 기본 모델만 사용', 'Use the Codex CLI default model')}</b><p>${L('계정에서 위 모델을 지원하지 않을 때 켜세요. Codex는 모델명 지정 없이 추론량만 선택해요.', 'Use this if the named Codex models are unavailable. The CLI picks the model. Plum sets the reasoning effort.')}</p></div>${toggle('setupCodexDefault', !!plan.codexDefault, L('Codex CLI 기본 모델만 사용', 'Use the Codex CLI default model'))}</label>` : ''}
     <p class="setupHint">${ic('shield', 16)}<span>${L('연결 확인은 모델을 호출하지 않아요. 요청을 보낼 때 각 서비스에 로그인한 계정의 요금과 한도가 적용돼요.', 'Checks make no model calls. Provider rates and account limits apply to requests.')}</span></p>`
     }
     <div class="setupNotice" role="status">${h(notice)}</div>
     ${!step && !count && !checking && !notice ? '<p class="manualHint">' + manualHint + '</p>' : ''}
    </section>
    <footer>${
      step
        ? '<button data-action="step0" class="pl-btn">' + L('이전', 'Back') + '</button>'
        : '<button data-action="manual" class="quiet" title="' +
          h(manualHint) +
          '" aria-description="' +
          h(manualHint) +
          '">' +
          (first
            ? L('연결 없이 시작', 'Use manual mode')
            : ui.live.length
              ? L('모두 끄고 직접 전달', 'Switch to manual')
              : L('직접 전달 유지', 'Stay in manual mode')) +
          '</button>'
    }
    <span class="stretch"></span><button data-action="${step ? 'apply' : 'step1'}" class="pl-btn pl-action" ${!count || checking ? 'disabled' : ''}>
    ${busy ? L('적용 중', 'Applying') : step ? (first ? L('시작하기', 'Get started') : L('적용하기', 'Apply')) : L('다음 단계', 'Next')}${ic('arrow', 16)}</button></footer>
   </div>`;
    if (busy) dialog.querySelectorAll('button,input,select').forEach((n) => (n.disabled = true));
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.setupMain').scrollTop = y;
    if (notice) dialog.querySelector('.setupNotice').scrollIntoView({ block: 'nearest' });
    if (previous && dialog.contains($(previous))) $(previous).focus({ preventScroll: true });
  }
  function readPolicy() {
    const cfg = Executive.policy();
    return {
      ...cfg,
      codexDefault: !!db.codexDefault,
      model: db.ceo?.model || cfg.model,
      fast: db.ceo?.fast,
      pause: db.ceo?.pause ?? !ids.some((k) => db.providers?.[k]),
    };
  }
  async function probe(auto = false) {
    const round = ++session;
    checking = true;
    step = 0;
    notice = '';
    statusMap = {};
    if (!auto) draw();
    statusLine();
    const skip = auto && ids.includes('antigravity') && !db.providers?.antigravity;
    const result = await exchange('providers', skip ? { skipAntigravity: true } : {});
    if (round !== session) return;
    checking = false;
    gemini = Array.isArray(result?.geminiModels) ? result.geminiModels : [];
    for (const id of ids) {
      statusMap[id] =
        Object.hasOwn(stateLabel, result?.[id]) && result[id] !== 'checking' ? result[id] : 'unknown';
      if (
        id === 'antigravity' &&
        statusMap[id] === 'ready' &&
        !Object.keys(Pipeline.models).some((k) => provider(k) === id && available(k))
      )
        statusMap[id] = 'unknown';
      if (statusMap[id] !== 'ready') selection[id] = false;
    }
    if (!result)
      notice = L(
        '연결 확인이 지연되고 있어요. 잠시 후 다시 확인하세요.',
        'The check timed out. Please try again.'
      );
    if (auto) {
      const keys = selectedKeys();
      if (
        !ids.some((id) => db.providers[id] && !selection[id]) &&
        (!db.ceo?.model || keys.includes(db.ceo.model)) &&
        (!db.ceo?.fast || Director.quickChoices(keys).includes(db.ceo.fast))
      )
        return apply(false, true);
      if (skip && result) return probe();
      notice = L(
        '이전에 사용한 서비스나 모델을 찾지 못했어요. 설정을 확인하세요.',
        'A previously selected service or model is unavailable. Check your settings.'
      );
    }
    if (!db.providers && !chosen().length) {
      const first = ids.find((k) => statusMap[k] === 'ready');
      if (first) selection[first] = true;
    }
    draw();
    statusLine();
  }
  function open() {
    if (!supported || busy) return;
    if (inProgress.size || (pipe.freeSlots < 1 && ui.live.length)) {
      toast(
        L(
          '실행 중인 요청을 마친 뒤 연결을 바꿀 수 있어요.',
          'Wait for running requests to finish before changing connections.'
        )
      );
      return;
    }
    if ($('dialog').open) $('dialog').close();
    selection = { ...db.providers };
    plan = readPolicy();
    return probe();
  }
  function boot(host) {
    if (supported) return;
    if (host?.antigravity === true) ids = Object.keys(names);
    supported = true;
    bridge.addEventListener('message', receive);
    selection = { ...db.providers };
    plan = readPolicy();
    if (db.providers && !ids.some((k) => selection[k])) return statusLine();
    return probe(!!db.providers);
  }
  function dismiss() {
    if (busy) return;
    ++session;
    checking = false;
    dialog.close();
    statusLine();
  }
  async function apply(manual, restore = false) {
    if (busy || (!manual && (!chosen().length || checking))) return;
    ++session;
    checking = false;
    busy = true;
    const choice = Object.fromEntries(ids.map((k) => [k, !manual && chosen().includes(k)]));
    if (!restore) draw();
    requestedProfile = !!plan.codexDefault;
    const reply = await exchange('enableProviders', choice, 'ready');
    requestedProfile = null;
    busy = false;
    if (!reply?.enabled || ids.some((k) => !!choice[k] !== ui.live.some((m) => provider(m) === k))) {
      notice = L(
        '연결을 적용하지 못했어요. 로그인 상태를 다시 확인하세요.',
        'Could not apply the connections. Check your sign-in status.'
      );
      step = 0;
      draw();
      return;
    }
    if (restore) {
      render();
      return;
    }
    const wasManual = db.providers && !ids.some((k) => db.providers[k]);
    db.providers = choice;
    db.codexDefault = !!plan.codexDefault;
    const d = draft();
    if (!manual) {
      db.ceo = {
        ...db.ceo,
        model: plan.model,
        fast: plan.fast,
        limit: plan.limit,
        pause: plan.pause,
        roomList: plan.roomList,
      };
    }
    if (manual || wasManual) {
      const mode = manual ? 'auto' : 'ceo';
      for (const room of db.items) {
        const task = room.draft;
        if (task.team || !['auto', 'ceo'].includes(task.mode)) continue;
        if (manual || task === d || !task.modeSet) task.mode = mode;
      }
      try {
        localStorage.setItem('plum.office.defaultMode', mode);
      } catch {
        ui.problem = true;
      }
    }
    d.models = [];
    dismiss();
    flush();
    render();
    if (!historyRow() && !d.team) $('ask').focus();
    toast(
      ui.problem
        ? L(
            '연결했지만 이 기기에 설정을 저장하지 못했어요.',
            'Changes applied, but settings could not be saved on this device.'
          )
        : manual
          ? L('직접 전달로 설정했어요.', 'Manual mode is on.')
          : L(services(ui.live) + ' 연결을 적용했어요.', 'Connected to ' + services(ui.live) + '.')
    );
  }
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (!busy) {
      if (db.providers) dismiss();
      else apply(true);
    }
  });
  dialog.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id.startsWith('use-')) {
      const key = el.id.slice(4);
      selection[key] = el.checked;
      if (el.checked && chosen().length > 1 && chosen().some((k) => !db.providers?.[k])) plan.pause = true;
      draw();
      return;
    }
    if (el.id === 'setupCodexDefault') {
      plan.codexDefault = el.checked;
      if (plan.model && provider(plan.model) === 'codex') plan.model = el.checked ? 'codex_default' : 'sol';
      if (plan.fast && provider(plan.fast) === 'codex') plan.fast = el.checked ? 'codex_default' : 'luna';
      draw('setupCodexDefault');
      return;
    }
    if (el.id === 'setupCEO') plan.model = el.value;
    if (el.id === 'setupFast') plan.fast = el.value;
    if (el.id === 'setupLimit') plan.limit = Number(el.value);
    if (el.id === 'setupPause') plan.pause = el.checked;
    if (el.id === 'setupRooms') plan.roomList = el.checked;
    if (el.id === 'setupLimit' || el.id === 'setupPause') $('callNotice').textContent = callNotice();
  });
  dialog.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-action]');
    if (!b || b.disabled || busy) return;
    const { action, provider: p } = b.dataset;
    if (action === 'close') return dismiss();
    if (action === 'step0' || action === 'step1') {
      step = Number(action.slice(-1));
      notice = '';
      draw();
      $('connectTitle').focus({ preventScroll: true });
      return;
    }
    if (action === 'probe') return probe();
    if (action === 'apply' || action === 'manual') return apply(action === 'manual');
    if (!ids.includes(p) || !['install', 'login'].includes(action)) return;
    b.disabled = true;
    const round = session;
    const response = await exchange('providerAction', { provider: p, action });
    if (round !== session || !dialog.open) return;
    b.disabled = false;
    notice = response?.ok
      ? action === 'login'
        ? isMac
          ? L(
              '안내에 따라 터미널에서 로그인한 뒤 ‘다시 확인’을 누르세요.',
              'Follow the guide to sign in from Terminal, then select “Check again”.'
            )
          : L(
              '공식 프로그램에서 로그인한 뒤 ‘다시 확인’을 누르세요.',
              'Sign in through the official app, then select “Check again”.'
            )
        : L(
            '공식 안내에 따라 설치한 뒤 ‘다시 확인’을 누르세요.',
            'Follow the installation guide, then select “Check again”.'
          )
      : isMac
        ? L(
            `${names[p]} 공식 안내를 열지 못했어요. 터미널에서 설치와 로그인 상태를 확인하세요.`,
            `Could not open the ${names[p]} guide. Check installation and sign-in status in Terminal.`
          )
        : L(
            '공식 프로그램을 열지 못했어요. ' + names[p] + '을 직접 열어 설치와 로그인을 확인하세요.',
            'Could not open ' + names[p] + '. Check the installation and sign in directly.'
          );
    dialog.querySelector('.setupNotice').textContent = notice;
    dialog.querySelector('.setupNotice').scrollIntoView({ block: 'nearest' });
  });
  return {
    boot,
    open,
    status,
    entry,
    leader,
    forProfile,
    provider,
    services,
    names,
    alternative,
    fastOptions,
    get supported() {
      return supported;
    },
  };
})();
