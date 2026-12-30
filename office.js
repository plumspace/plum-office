'use strict';
const STORE = 'plum.office.v1';
const emptyDraft = () => ({
  ask: '',
  source: '',
  mode: Executive.defaultMode(),
  team: '',
  skill: '',
  include: true,
  models: [],
});
const makeTask = () => ({
  id: crypto.randomUUID(),
  title: L('새 업무', 'Untitled'),
  kind: 'file',
  draft: emptyDraft(),
  turns: [],
});
const isBlank = (t) =>
  !t.named &&
  !t.turns.length &&
  !t.draft.ask &&
  !t.draft.source &&
  !t.draft.team &&
  !t.draft.workflow &&
  untitled(t);
const ui = {
  preview: 0,
  side: innerWidth > 1010,
  focus: '',
  pick: 0,
  edit: false,
  review: false,
  get busy() {
    return inProgress.has(db.current);
  },
  live: [],
  problem: false,
  org: false,
  hideTeams: false,
};
let db = { items: [], current: '', prefs: {} },
  saveTimer;
let persisted = null,
  storageLock = '';
function validLocalData(data) {
  if (!data || !Array.isArray(data.items)) return false;
  const ids = new Set();
  for (const t of data.items) {
    if (
      !t ||
      typeof t.id !== 'string' ||
      ids.has(t.id) ||
      typeof t.title !== 'string' ||
      !Array.isArray(t.turns) ||
      typeof t.draft?.ask !== 'string' ||
      typeof t.draft.source !== 'string' ||
      !Array.isArray(t.draft.models)
    )
      return false;
    ids.add(t.id);
    if (t.draft.workflow) WorkflowCore.normalize(t.draft.workflow.steps);
    for (const r of t.turns) {
      if (
        typeof r?.ask !== 'string' ||
        !Array.isArray(r.steps) ||
        !Array.isArray(r.answers) ||
        !r.steps.length ||
        r.answers.length !== r.steps.length ||
        r.steps.some((s, i) => !s || !r.answers[i] || typeof r.answers[i].status !== 'string')
      )
        return false;
    }
  }
  if (data.workflows !== undefined) {
    if (!Array.isArray(data.workflows)) return false;
    for (const w of data.workflows) {
      if (typeof w?.name !== 'string' || typeof w.id !== 'string') return false;
      WorkflowCore.normalize(w.steps);
    }
  }
  return true;
}
try {
  persisted = localStorage.getItem(STORE);
  if (persisted !== null) {
    const old = JSON.parse(persisted);
    PlumLibrary.configure(old?.packages);
    Planner.configure(old?.skillSettings);
    if (!validLocalData(old)) throw Error();
    db = old;
    db.prefs ??= {};
  }
} catch {
  PlumLibrary.configure([]);
  Planner.configure(null);
  storageLock = persisted !== null ? 'invalid' : 'locked';
  ui.problem = true;
}
function persist(next) {
  if (storageLock) throw Error(storageLock);
  if (localStorage.getItem(STORE) !== persisted) {
    storageLock = 'conflict';
    throw Error('conflict');
  }
  const data = JSON.stringify(next);
  if (data !== persisted) localStorage.setItem(STORE, data);
  persisted = data;
}
window.addEventListener('storage', (e) => {
  if ((e.key === null || e.key === STORE) && e.newValue !== persisted) {
    storageLock = 'conflict';
    ui.problem = true;
    statusLine();
  }
});
function storageNotice() {
  if (storageLock === 'conflict')
    return L('다른 창에서 변경됨 · 내보내기', 'Changed in another window · Export');
  if (storageLock === 'invalid')
    return L('기존 자료 보호 중 · 저장 중지', 'Stored data protected · Saving off');
  return L('저장 실패 · 자료 내보내기', 'Save failed · Export your work');
}
if (db.items.some((t) => t.sample)) db.items = removePristineExamples(db.items);
if (!db.items.some((t) => t.id === db.current)) {
  const blank = db.items.find(isBlank);
  if (!blank) db.items.unshift(makeTask());
  db.current = (blank || db.items[0]).id;
}
function flush() {
  clearTimeout(saveTimer);
  try {
    persist(db);
    ui.problem = false;
  } catch {
    ui.problem = true;
  }
  statusLine();
  Brief.update();
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}
window.addEventListener('pagehide', flush);
const current = () => db.items.find((t) => t.id === db.current);
for (const t of db.items) {
  if (!t.draft.ask && !t.draft.source && !t.draft.team && t.draft.mode === 'auto' && !t.draft.modeSet)
    t.draft.mode = Executive.defaultMode();
  if (!modes.ceo && t.draft.mode === 'ceo') t.draft.mode = 'auto';
  for (const r of t.turns)
    if (!r.awaiting && !r.answers.some((a) => a.status === 'manual'))
      for (const a of r.answers)
        if (['running', 'waiting'].includes(a.status)) {
          a.status = 'error';
          a.error = L('창을 닫아 실행이 중단됐어요.', 'The window closed before this step finished.');
          if (r.mode === 'ceo') r.issue = a.error;
        }
}
let turn = current().version ?? current().turns.length - 1;
if (!Number.isInteger(turn) || turn < 0 || turn >= current().turns.length) turn = current().turns.length - 1;
const historyRow = () => current().turns[turn];
const draft = () => current().draft;
const unresolved = (r) => r?.awaiting || r?.answers.some((a) => a.status === 'manual');
const roomPending = () => current().turns.some(unresolved);
const finalStep = (r) => r.steps[r.finalIndex ?? r.steps.length - 1];
const chosenDoc = () => historyRow()?.doc || '';
function assignedSteps(d, webContext = false) {
  const list = Dispatch.plan({ ...d, prefs: db.prefs, webContext });
  const live = ui.live;
  const results = list.map((s, i) => {
    if (s.quick) return { ...s, model: Executive.policy().fast };
    let pick = db.favorites?.[s.team + '/' + s.skill];
    const cmp = d.mode === 'compare';
    const allow = (m) => m in models && (m !== 'neon' || (!cmp && i === list.length - 1));
    if (cmp && i === 1 && pick && pick === s.model) s.model = pick === 'sol' ? 'terra' : 'sol';
    if ((i === 0 || !cmp) && allow(pick)) {
      s.model = pick;
      s.reason = L('이 업무 지침에 저장한 모델을 사용해요.', 'Using the model you pinned for this skill.');
    }
    if (allow(d.models[i])) s.model = d.models[i];
    if (
      live.length &&
      s.model !== 'neon' &&
      !live.includes(s.model) &&
      !(cmp && live.length === 1 && (i === 1 || allow(d.models[i])))
    ) {
      s.model = Connections.alternative(s.model, live);
      s.reason = L(
        '연결된 모델 중 이 업무에 맞는 모델을 선택했어요.',
        'Selected an available model for this task.'
      );
    }
    if (['luna', 'haiku', 'helium'].includes(s.model)) s.effort = 'low';
    else if (s.effort === 'low') s.effort = 'medium';
    return s;
  });
  if (
    d.mode === 'compare' &&
    results.length === 2 &&
    !d.models[1] &&
    live.length === 1 &&
    results[0].model === results[1].model
  ) {
    results[1].model = results[0].model === 'sol' ? 'terra' : 'sol';
  }
  if (d.mode === 'compare' && results.length === 2 && !d.models[1] && live.length > 1) {
    const [first, second] = results;
    const other = live.filter((k) => Connections.provider(k) !== Connections.provider(first.model));
    if (other.length || first.model === second.model) {
      second.model = Connections.alternative(
        first.model,
        other.length ? other : live.filter((k) => k !== first.model)
      );
      second.effort = first.effort;
    }
  }
  return results;
}
const availableSteps = () => roomPlan(draft());
const isCompare = (r) => r?.mode === 'compare';
const hideName = (r) => isCompare(r) && !r.revealed && r.chosen == null && r.answers;
const answerName = (r, i) => (hideName(r) ? L('답변 ', 'Answer ') + indexLetter(i) : model(r.steps[i].model));
const manualIndex = (r) => r.answers.findIndex((a) => a.status === 'manual');
const getPrompt = (r, i) =>
  Planner.blocked([r.steps[i]])
    ? Skills.unavailable(r.steps[i])
    : r.mode === 'workflow'
      ? WorkflowCore.prompt(r, i)
      : r.mode === 'ceo'
        ? Executive.instruction(r, i)
        : Dispatch.prompt(r.work ? { ...r, ask: r.work } : r, i);
const stateText = {
  running: L('작업 중', 'Running'),
  done: L('완료', 'Done'),
  manual: L('직접 전달', 'Manual'),
  waiting: L('대기', 'Waiting'),
  canceled: L('중단', 'Stopped'),
  error: L('오류', 'Error'),
  skipped: L('건너뜀', 'Skipped'),
};
const tabs = (arr, selected, key) =>
  `<div class="tabs">${Object.entries(arr)
    .map(([id, label]) =>
      btn(key + ':' + id, label, selected === id ? 'selected' : '', '', `aria-pressed="${selected === id}"`)
    )
    .join('')}</div>`;
function statusLine() {
  $('status').innerHTML =
    `${Connections.status()}<span class="stretch"></span>${btn('roomUsage', ic('usage', 13) + '<span id="roomUsage"></span>', 'desktop meterRoom', L('현재 방 사용량', 'Room usage'), 'hidden')}${inProgress.size ? `<span class="liveLabel"><i class="dot running"></i>${L('진행 중 ' + inProgress.size + '건', inProgress.size + ' running')}</span>` : ''}<span class="desktop">${ic('team', 14)} ${Planner.activeTeams().length}${L('개 팀', ' teams')}</span><span class="desktop">${ic('book', 14)} ${Planner.teams.reduce((s, t) => s + t.skills.filter((k) => k.enabled !== false).length, 0)}${L('개 업무 지침', ' assignments')}</span><span class="${ui.problem ? 'danger' : ''}">${ic(ui.problem ? 'help' : 'check', 14)} ${ui.problem ? storageNotice() : L('이 기기에 자동 저장', 'Saved on this device')}</span>`;
  UsagePanel.updateBadges();
}
function chromeUI() {
  $('bar').innerHTML =
    `<div class="brandname">${logo}Plum Office</div>${icon('sidebar', 'side', L('목록 열기 또는 닫기', 'Toggle sidebar'))}${btn('building', ic('stack', 17) + '<span>' + L('사무실', 'Office') + '</span>', 'barbtn floor-open', L('사무실 현황', 'Office activity'))}${btn('search', ic('search') + '<span>' + L('채팅방과 팀 검색', 'Search rooms & teams') + '</span><kbd>' + shortcut('K', ' ') + '</kbd>', 'searchbar', L('업무와 팀 검색', 'Search rooms and teams'), keyAttribute('K'))}<span class="stretch"></span>${window.LocalTools?.button() || ''}${btn('usage', ic('usage', 17) + '<span>' + L('사용량', 'Usage') + '</span><small id="totalUsage" hidden></small>', 'barbtn meterOpen', L('사용량 상세', 'Usage details'))}${btn('settings', ic('settings') + '<span>' + L('모델 설정', 'Models') + '</span>', 'barbtn', L('모델 설정', 'Models'))}${languageButton()}${icon('help', 'help', L('사용 안내', 'Help'))}${Brief.toggle()}`;
  document.body.classList.toggle('rail', ui.side);
  $('shade').hidden = !(ui.side && innerWidth <= 1010);
  statusLine();
}
function rowButton(t, target) {
  const active = t.id === db.current,
    willMove = !active && t.id === target;
  return btn(
    'open:' + t.id,
    ic(t.kind) +
      `<span class="cut">${h(roomTitle(t))}</span>${t.archive ? '<small class="cat">' + L('보관', 'Archive') + '</small>' : willMove ? '<span class="destMark">' + ic('arrow', 13) + L('배정', 'Target') + '</span>' : t.category && !t.title.startsWith(categoryLabel(t.category)) ? `<small class="cat">${h(categoryLabel(t.category))}</small>` : !t.turns.length && t.draft.ask ? '<small class="cat">' + L('초안', 'Draft') + '</small>' : ''}${inProgress.has(t.id) ? '<i class="dot running" title="' + L('실행 중', 'Running') + '"></i>' : t.turns.some(unresolved) ? '<i class="dot warn"></i>' : ''}`,
    'taskrow ' + (active ? 'current' : willMove ? 'willMove' : ''),
    t.title,
    active ? 'aria-current="page"' : ''
  );
}
function renderSide() {
  FloorView.update();
  Brief.update();
  const all = db.items
    .filter((t) => !isBlank(t))
    .sort(
      (a, b) =>
        Number(inProgress.has(b.id)) - Number(inProgress.has(a.id)) ||
        Number(b.id === db.current) - Number(a.id === db.current)
    );
  const r = historyRow();
  const plan = draft().ask.trim() && !ui.busy && !roomPending() ? availableSteps() : null;
  const target = plan?.route.target;
  const involved = plan && (ui.review || !r) ? plan.steps : r?.steps || [];
  const targetIndex = all.findIndex((t) => t.id === target);
  if (targetIndex >= 4) all.splice(3, 0, ...all.splice(targetIndex, 1));
  const head = (key, label, n, closed) =>
    btn(key, ic(closed ? 'right' : 'down', 12) + label + `<small>${n}</small>`, 'sidehead');
  $('side').innerHTML =
    `<div class="sideTop">${btn('new', ic('plus', 18) + L('새 요청', 'New request') + '<span class="stretch"></span><kbd>' + shortcut('I', ' ') + '</kbd>', 'newbtn', L('새 요청', 'New request'), keyAttribute('I'))}${innerWidth <= 1010 ? icon('sidebar', 'close', L('목록 닫기', 'Close sidebar')) : ''}</div>
 <div class="sidescroll">
 ${
   all.length
     ? `<div class="navgroup">${head('recent', L('채팅방', 'Rooms'), all.length, false)}${all
         .slice(0, 4)
         .map((t) => rowButton(t, target))
         .join(
           ''
         )}${all.length > 4 ? btn('search', L('전체 보기 ', 'View all ') + ic('right', 12), 'textbtn') : ''}</div>`
     : ''
 }
 <div class="navgroup teams">${head('teams', L('AI 팀', 'AI teams'), Planner.activeTeams().length, ui.hideTeams)}
 ${
   ui.hideTeams
     ? ''
     : Planner.activeTeams()
         .map((t) => {
           let i = involved.findIndex((s) => s.team === t.id);
           let state = i >= 0 ? (ui.busy ? r?.answers[i]?.status : 'here') : '';
           return btn(
             'team:' + t.id,
             stamp(t.id) +
               `<span class="cut">${h(teamName(t.id))}</span>${i >= 0 ? `<i class="dot ${state}" title="${stateText[state] || L('이 업무에 참여', 'Assigned to this request')}"></i>` : ic('right', 13)}`,
             'teamrow ' + (i >= 0 ? 'active' : ''),
             t.role
           );
         })
         .join('')
 }</div></div>
 ${Workflows.link()}${Archive.button()}${btn('directory', ic('book') + L('팀과 스킬 관리', 'Teams and skills') + '<span class="stretch"></span>' + ic('right', 14), 'directory')}`;
}
function renderTool() {
  const t = current(),
    r = historyRow();
  const home = !r && !t.draft.ask.trim();
  document.body.classList.toggle('deskHome', home);
  if (home) ui.focus = '';
  if (home && isBlank(t)) {
    $('tool').replaceChildren();
    $('panels').className = '';
    return;
  }
  const narrow = innerWidth <= 820,
    compact = !!r?.steps[0].quick && r.answers[0].status === 'done' && !ui.review;
  $('tool').innerHTML =
    `<div class="crumb">${ic('folder', 17)}<span class="desktop">${L('채팅방', 'Rooms')} <em>/</em></span><b class="cut">${h(roomTitle(t))}</b>${icon('rename', 'edit', L('채팅방 이름 바꾸기', 'Rename room'))}</div><span class="stretch"></span>
 ${t.turns.length > 1 ? `${btn('turns', ic('chat', 15) + t.turns.length, 'barbtn turnList', L('대화 기록', 'Room history'), ui.busy ? 'disabled' : '')}<select id="version" ${ui.busy ? 'disabled' : ''} aria-label="${L('요청 기록', 'Request history')}">${t.turns.map((x, i) => opt(String(i), `${L('요청', 'Request')} ${i + 1} · ${x.ask.slice(0, 15)}`, String(turn))).join('')}</select>` : ''}
 ${home ? '' : narrow ? btn('swap', ui.focus === 'right' ? ic('flow') + L('업무', 'Task') : ic('file') + (ui.review || !r ? L('배정', 'Plan') : L('결과', 'Result')), 'barbtn') : tabs(compact ? { center: ic('chat') + L('대화', 'Chat'), right: ic('file') + L('결과', 'Result') } : { center: ic('flow') + L('업무', 'Task'), both: ic('compare') + L('함께 보기', 'Split'), right: ic('file') + (ui.review || !r ? L('배정', 'Plan') : L('결과', 'Result')) }, ui.focus || (compact ? 'center' : 'both'), 'focus')}
 ${icon('more', 'dots', L('채팅방 옵션', 'Room options'))}`;
  document.body.classList.toggle(
    'compactMode',
    !!r?.steps[0].quick && r.answers[0].status === 'done' && !ui.review && !ui.focus
  );
  $('panels').className = ui.focus;
}
function graph(r, plan = false) {
  const parallel = isCompare(r);
  const link = `<div class="link"><i></i></div>`;
  const nodes = r.steps.map((s, i) => {
    let status = r.answers?.[i]?.status || 'ready';
    let content = `<span class="sign">${stamp(s.team, 19)}${status === 'done' ? ic('check', 14) : ''}</span><b>${h(teamName(s.team))}</b><small>${answerName(r, i)}</small>`;
    return btn(
      (plan ? 'adjust:' : 'pick:') + i,
      content,
      'node ' + status + (i === (plan ? ui.preview : ui.pick) ? ' picked' : ''),
      skillLabel(s.team, s.skill),
      `style="--tone:${color[s.team]}"`
    );
  });
  if (r.steps[0].join) {
    const fork = `<svg class="branch" viewBox="0 0 52 120" preserveAspectRatio="none"><path d="M0 60H8C29 60 20 15 40 15H52M8 60C29 60 20 105 40 105H52" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>`;
    return `<div class="graph join"><div class="ceoNode">${logo}<b>${L('로컬', 'Local')}</b><small>${L('배정', 'Plan')}</small></div>${fork}<div class="duo">${nodes[0]}${nodes[1]}</div>${fork}${nodes[2]}</div>`;
  }
  return `<div class="graph ${parallel ? 'parallel' : ''} ${r.steps.length === 3 ? 'three' : ''}"><div class="ceoNode">${logo}<b>${L('로컬', 'Local')}</b><small>${L('업무 배정', 'Plan')}</small></div>${link}${parallel ? `<div class="pair">${nodes.join('')}</div>` : nodes.join(link)}</div>`;
}
function editResult(value) {
  const r = historyRow();
  r.doc = value;
  updateResultCounter(r, turn);
  // The quick chat and editor share a document. Keep the hidden tab up to date
  // without rebuilding the full conversation or losing its scroll position.
  if (!r.steps[0].quick) return;
  const reply = $('feed').querySelector('[data-reply="' + turn + '"]');
  if (reply) reply.innerHTML = formatted(value);
  const copyButton = $('feed').querySelector('[data-do="answerCopy:' + turn + '"]');
  if (copyButton) copyButton.disabled = !value;
}
function renderFeed() {
  const r = historyRow(),
    d = draft();
  if (r?.mode === 'archive') {
    $('feed').innerHTML = Archive.feed(r);
    return;
  }
  if ((ui.review || !r) && d.ask.trim()) {
    const plan = availableSteps(),
      count = plan.steps.length;
    if (plan.workflow) {
      $('feed').innerHTML = Workflows.feed(plan);
      return;
    }
    if (plan.ceoPlan) {
      if (!$('feed').querySelector('[data-floor="home"]')) $('feed').innerHTML = deskHome();
      return;
    }
    if (plan.creation && !plan.work) {
      $('feed').innerHTML =
        '<div class="conversation planning"><div class="by">' +
        logo +
        '<b>' +
        L('로컬', 'Local') +
        '</b><small>' +
        L('이 기기에서 처리', 'On this device') +
        '</small></div><h2>' +
        h(plan.route.title) +
        '</h2><p>' +
        L(
          '첫 요청부터 이 방에 저장해요. 이전 대화는 가져오지 않아요.',
          'This room starts with your next request and no previous context.'
        ) +
        '</p></div>';
      return;
    }
    ui.preview = Math.min(ui.preview || 0, count - 1);
    const step = plan.steps[ui.preview],
      info = team(step.team);
    const assigned = info.skills.find((s) => s.name === step.skill);
    const instructions = assigned?.extraChars
      ? assigned.guide.slice(0, -assigned.extraChars)
      : assigned?.guide;
    if (step.quick) {
      $('feed').innerHTML =
        `<div class="conversation planning"><div class="by">${logo}<b>${L('로컬', 'Local')}</b><small>${plan.decision?.roles ? L('총괄 검토 완료', 'Routing reviewed') : L('자동 배정', 'Auto assignment')}</small></div><h2>${h(d.ask.trim().slice(0, 140))}</h2><p>${plan.creation ? L('새 채팅방을 만들고 첫 작업을 맡겨요.', 'This opens a new room and sends the first task.') : L('한 번만 물어보고, 필요한 내용만 짧게 받아요.', 'One call for a short, direct answer.')}</p></div>`;
      return;
    }
    const note = plan.steps[0].join
      ? L(
          '두 팀이 따로 검토한 뒤 마지막 팀이 두 결과를 합쳐요.',
          'Two teams work separately. A third combines their findings.'
        )
      : isCompare(plan)
        ? L(
            '두 모델이 같은 자료를 받아 따로 답해요.',
            'Two models answer independently using the same material.'
          )
        : count === 1
          ? L('한 번의 요청으로 끝내요.', 'This takes one step.')
          : L(
              count + '단계로 나눠서 앞 팀의 결과를 이어받아요.',
              'Each of the ' + count + ' steps builds on the previous result.'
            );
    $('feed').innerHTML =
      `<div class="conversation planning"><div class="by">${logo}<b>${L('로컬', 'Local')}</b><span class="tag blue">${plan.decision?.roles ? L('총괄 검토 완료', 'Routing reviewed') : L('배정 미리보기', 'Preview plan')}</span><span class="stretch"></span><small>${L('아직 실행 전', 'Not started')}</small></div>
  <div><h2>${displayPlan(plan)}</h2><p>${note}</p></div>
  ${graph(plan, true)}
  <div class="stepinfo"><div class="stephead">${stamp(step.team)}<b>${teamName(step.team)}</b><span class="sub">${h(skillLabel(step.team, step.skill))}</span><span class="stretch"></span>${model(step.model)}</div>
  <div class="stepbody"><p>${h(instructions)}</p>${Skills.linked(step)}</div>
  ${btn('planprompt:' + ui.preview, ic('book', 15) + L('전달할 지시문 보기', 'View prompt') + ic('right', 14), 'handoff')}</div>
  ${plan.source ? btn('reviewsource', ic('attach', 15) + L('참고 자료 확인 · ', 'Review reference · ') + chars(plan.source.length), 'quiet') : ''}</div>`;
    return;
  }
  if (!r) {
    ui.preview = 0;
    $('feed').innerHTML = deskHome();
    return;
  }
  if (r.mode === 'workflow') {
    $('feed').innerHTML = Workflows.feed(r);
    return;
  }
  if (r.mode === 'ceo') {
    const feed = $('feed'),
      old = feed.querySelector('.ceoFeed .floor-inline');
    const shell = document.createElement('template');
    shell.innerHTML = ExecutiveView.feed(r);
    if (old && feed.dataset.flow === r.flowId) {
      const wrap = old.closest('.ceoFeed'),
        next = shell.content.firstElementChild;
      wrap.querySelector('.ceoRequestPanel').replaceWith(next.querySelector('.ceoRequestPanel'));
      wrap.querySelector('.ceoDecision').replaceWith(next.querySelector('.ceoDecision'));
      wrap.querySelector('.stepinfo').replaceWith(next.querySelector('.stepinfo'));
      FloorView.update();
    } else {
      feed.dataset.flow = r.flowId;
      feed.replaceChildren(shell.content);
      feed.scrollTop = 0;
    }
    return;
  }
  if (r.steps[0].quick && r.answers[0].status === 'done') {
    $('feed').innerHTML = `<div class="conversation compactThread">${current()
      .turns.slice(0, turn + 1)
      .map((x, i) =>
        x.steps[0].quick && x.answers[0].status === 'done'
          ? `<div class="bubble"><div>${h(x.ask)}</div></div><div class="by">${model(x.steps[0].model)}<span class="tag green">${x.work ? L('새 방 · 첫 답변', 'First answer in this room') : L('빠른 답변', 'Quick answer')}</span><span class="stretch"></span>${btn('answerCopy:' + i, ic('copy') + L('복사', 'Copy'), 'quiet', '', x.doc ? '' : 'disabled')}</div><article class="reading" data-reply="${i}">${formatted(x.doc)}</article>${resultCounter(x, x.doc, i)}`
          : btn('jump:' + i, ic('file') + h(titleOf(x.ask)), 'quiet')
      )
      .join('')}</div>`;
    // Older versions forwarded the entire creation command to the text model.
    // Let the user inspect the new route before executing anything.
    if (!r.work && !r.literal && Rooms.creation(r.ask)) {
      $('feed').insertAdjacentHTML(
        'beforeend',
        '<div class="conversation recoverRoom">' +
          btn('reuse', ic('plus', 15) + L('새 방으로 다시 준비', 'Set up a new room'), 'pl-btn') +
          '<small>' +
          L('새 방과 첫 작업을 실행 전에 확인해요.', 'Review the new room and first task before running.') +
          '</small></div>'
      );
    }
    $('feed').scrollTop = $('feed').scrollHeight;
    return;
  }
  const idx = Math.min(ui.pick, r.steps.length - 1),
    s = r.steps[idx],
    a = r.answers[idx];
  let body = a.text
    ? formatted(a.text)
    : `<p class="${a.error ? 'danger' : ''}">${h(a.error || a.message || (a.status === 'manual' ? L('지시문을 복사한 뒤 받은 답변을 입력하세요.', 'Copy the prompt, then paste the reply.') : L('앞 단계의 결과를 기다리고 있어요.', 'Waiting for the previous step.')))}</p>`;
  const parallel = isCompare(r);
  const heading = r.steps[0].join
    ? L('공동 작업', 'Parallel review')
    : parallel
      ? L('두 답변 비교', 'Compare answers')
      : r.steps.length > 1
        ? L('팀 간 협업', 'Team handoff')
        : L('단일 배정', 'One team');
  const next = r.steps[0].join ? 2 : idx + 1;
  const toNext = !parallel && idx < r.steps.length - 1 && r.answers[next].status;
  $('feed').innerHTML = `<div class="conversation">
 <div class="bubble"><div>${h(r.ask)}</div>${r.source ? btn('source', ic('attach', 15) + `<span class="cut">${r.filename ? h(r.filename) : L('참고 자료', 'Reference')}</span><small>${chars(r.source.length)}</small>${ic('right', 13)}`, 'filelink') : ''}</div>
 <div class="by">${logo}<b>${L('로컬', 'Local')}</b><span class="tag blue">${heading}</span><span class="stretch"></span>${btn('reuse', ic('undo', 14) + L('다시 요청', 'Reuse request'), 'quiet', '', '' + (ui.busy ? 'disabled' : ''))}</div>
 ${ui.busy && !r.steps[0].quick ? FloorView.inline() : graph(r)}
 <div class="stepinfo">
 <div class="stephead">${stamp(s.team, 17)}<b>${h(teamName(s.team))}</b><span class="sub">${h(skillLabel(s.team, s.skill))}</span><span class="stretch"></span><span class="tag ${a.status === 'done' ? 'green' : a.error ? 'red' : 'amber'}">${stateText[a.status]}</span>${icon('prompt:' + idx, 'book', L('이 단계의 지시문', 'Prompt for this step'))}</div>
 <div class="stepbody">${body}</div>
 ${toNext && ['running', 'done', 'manual'].includes(toNext) ? btn('pick:' + next, ic('flow', 15) + ' ' + teamName(r.steps[next].team) + (toNext === 'manual' ? L(' 전달 준비', ' · ready to send') : L('에 전달', ' · handoff')) + ic('arrow', 14), 'handoff') : ''}
 </div></div>`;
}
function renderCompose(fill = false) {
  $('bottom').hidden = !!current().archive;
  if (current().archive) {
    $('ask').value = '';
    $('ask').disabled = true;
    $('destination').replaceChildren();
    $('context').replaceChildren();
    $('clips').replaceChildren();
    $('controls').replaceChildren();
    return;
  }
  let d = draft(),
    r = historyRow();
  if (fill) $('ask').value = d.ask;
  $('ask').disabled = ui.busy || roomPending();
  $('ask').placeholder = r?.awaiting
    ? L('배정을 확인하거나 중단하세요', 'Review the plan or cancel it')
    : unresolved(r)
      ? L('직접 전달을 먼저 마쳐 주세요.', 'Finish the manual handoff first')
      : roomPending()
        ? L(
            '진행 중인 요청을 마치거나 새 요청에서 시작하세요.',
            'Finish the pending request or use New request.'
          )
        : ui.busy
          ? L('작업을 진행하고 있어요.', 'Working on your request…')
          : r
            ? L('이어서 묻거나 다른 주제로 요청하세요', 'Ask a follow-up or start a new topic')
            : L('총괄에게 질문하거나 업무를 맡기세요', 'Ask a question or describe a task');
  $('clips').innerHTML =
    (d.workflow
      ? btn('flows', ic('flow', 14) + h(d.workflow.name), 'clip') +
        icon('wfExit', 'close', L('저장한 배정 빼기', 'Clear workflow'))
      : '') +
    (d.source
      ? btn(
          'attach',
          ic('attach', 14) + h(d.filename || L('참고 자료', 'Reference')) + ' · ' + chars(d.source.length),
          'clip'
        ) + icon('detach', 'close', L('자료 빼기', 'Remove reference'))
      : '') +
    (d.team
      ? btn('team:' + d.team, ic(d.team, 14) + h(skillLabel(d.team, d.skill) || teamName(d.team)), 'clip') +
        icon('unpin', 'close', L('팀 자동 선택으로 복귀', 'Use automatic team selection'))
      : '');
  $('context').innerHTML = r?.awaiting
    ? btn('cancel', L('배정 중단', 'Cancel plan'), 'quiet')
    : ui.busy
      ? btn('cancel', ic('stop') + L('실행 중단', 'Stop'), 'pl-btn danger')
      : chosenDoc()
        ? `<label><input id="include" type="checkbox" ${d.include ? 'checked' : ''}>${L('결과물 함께 보내기', 'Include result')}</label><span class="stretch"></span>${shortCuts(r)}`
        : '';
  $('controls').innerHTML =
    `${icon('attach', 'attach', L('자료 붙여넣기 또는 텍스트 파일 추가', 'Paste a reference or attach a text file'))}<span class="split"></span>
 <label class="mode">${ic('flow', 16)}<select id="mode" aria-label="${L('배정 방식', 'Routing mode')}">${d.workflow ? opt('workflow', L('저장한 배정', 'Workflow'), d.mode) : ''}${Object.entries(
   modes
 )
   .map(([k, v]) => opt(k, v, d.mode))
   .join(
     ''
   )}</select>${ic('down', 13)}</label><span class="stretch"></span><kbd id="submitKey">Enter</kbd>${btn('review', ((ui.review || !r) && innerWidth > 820 && d.ask.trim() ? L('모델 선택 ', 'Choose models ') : L('배정 확인 ', 'Review plan ')) + ic('arrow', 15), 'pl-btn pl-action', '', 'id="review"')}`;
  refreshSubmit();
  $('bottom')
    .querySelectorAll('#controls button:not(#review), #controls select,#clips button')
    .forEach((b) => (b.disabled = ui.busy || roomPending()));
}
function rightHead(label, more = '', symbol = 'file') {
  return `<div class="rhead">${ic(symbol, 18)}<b>${label}</b>${more}<span class="stretch"></span>${icon('expand', ui.focus === 'right' ? 'contract' : 'expand', ui.focus === 'right' ? L('함께 보기', 'Split') : L('넓게 보기', 'Expand'))}</div>`;
}
function planPanel() {
  const d = draft();
  if (!d.ask.trim()) return '';
  const r = availableSteps();
  if (r.workflow) return Workflows.preview(r);
  if (r.ceoPlan) return ExecutiveView.preview(r);
  if (r.creation && !r.work)
    return (
      rightHead(L('새 채팅방', 'New room'), '', 'chat') +
      '<div class="rbody review">' +
      destination(r, true) +
      (r.source
        ? '<p>' +
          L('첨부한 자료는 새 방의 초안으로 옮겨요.', 'Attached references will move to the new draft.') +
          '</p>'
        : '') +
      '</div><div class="rfoot">' +
      (historyRow() ? btn('back', L('돌아가기', 'Back'), 'quiet') : '') +
      '<span class="stretch"></span>' +
      btn('createRoom', ic('plus') + L('방 만들기', 'Create room'), 'pl-btn pl-action') +
      '</div>'
    );
  const disabled = Planner.blocked(r.steps);
  if (!disabled && r.steps[0].quick && getPrompt(r, 0).length <= 48000 && !getPrompt(r, 0).includes('\0'))
    return lightPanel(r);
  const same = isCompare(r) && r.steps[0].model === r.steps[1].model;
  const live = r.steps.filter((s) => ui.live.includes(s.model));
  const canRun =
    ui.live.length && live.length && r.steps.every((s) => ui.live.includes(s.model) || s.model === 'neon');
  const full = canRun && pipe.freeSlots < slotsFor(r);
  const invalid =
    r.steps.some((s, i) => getPrompt(r, i).length > 48000) || r.source.includes('\0') || r.ask.includes('\0');
  const warning = disabled
    ? h(Skills.unavailable(disabled))
    : r.wait
      ? L(
          '이 방에서 다른 요청을 처리 중이에요. 기다리거나 새 채팅방을 선택하세요.',
          'This room is busy. Wait for it to finish or select a new room.'
        )
      : same
        ? L('비교할 모델을 서로 다르게 선택해 주세요.', 'Choose two different models to compare.')
        : invalid
          ? L(
              '지시문과 자료를 합쳐 48,000자 이내로 줄이고 특수 제어 문자를 빼 주세요.',
              'Keep each prompt including references within 48,000 characters and remove control characters.'
            )
          : '';
  return (
    rightHead(L('배정 계획', 'Plan'), `<span class="tag blue">${modes[d.mode]}</span>`, 'flow') +
    `<div class="rbody review">${destination(r, true)}
 <div class="fine">${r.source ? L('참고 자료 ' + chars(r.source.length) + ' 포함', 'Reference · ' + chars(r.source.length)) : L('요청문만 전달', 'Request only')} ${r.source ? btn('reviewsource', L('내용 확인', 'Inspect'), 'textbtn') : ''}</div>
 ${disabled ? Skills.repair(disabled) : ''}<div class="planrows">${r.steps
   .map(
     (s, i) => `<div class="planrow">
 <div class="row">${stamp(s.team, 19)}<b>${isCompare(r) ? L('답변 ', 'Answer ') + indexLetter(i) + ' · ' : ''}${teamName(s.team)}</b><small>${{ low: L('낮음', 'Low'), medium: L('보통', 'Medium'), high: L('높음', 'High') }[s.effort]} ${L('추론', 'reasoning')}</small>${btn('planprompt:' + i, L('지시문 ', 'Prompt ') + ic('right', 12), 'quiet')}</div>
 <p>${h(d.models[i] ? L('이번 요청에서 ' + models[s.model] + '을 선택했어요.', 'Selected ' + models[s.model] + ' for this request.') : s.reason)}</p>
 <div class="row"><span>${h(skillLabel(s.team, s.skill))}</span><select aria-label="${L(i + 1 + '단계 모델', 'Model for step ' + (i + 1))}" id="model${i}" data-index="${i}">${modelOptions(s.model, !isCompare(r) && i === r.steps.length - 1, isCompare(r) && ui.live.length === 1 ? 'manual' : '')}</select>${icon('favorite:' + i, 'pin', db.favorites?.[s.team + '/' + s.skill] === s.model ? L('이 지침의 고정 모델 해제', 'Unpin this skill’s model') : L(s.skill + '에 ' + models[s.model] + ' 고정', 'Pin ' + models[s.model] + ' for ' + skillLabel(s.team, s.skill)), `aria-pressed="${db.favorites?.[s.team + '/' + s.skill] === s.model}"`)}</div>
 </div>`
   )
   .join('')}</div>
 <label class="fine">${L('최종 담당 팀', 'Final team')}<select id="assigned">${opt('', L('자동 선택', 'Automatic'), d.team)}${d.team && !Planner.activeTeams().some((t) => t.id === d.team) ? opt(d.team, teamName(d.team) + L(' · 사용 불가', ' · Unavailable'), d.team) : ''}${Planner.activeTeams()}
   .map((t) => opt(t.id, teamName(t.id), d.team))
   .join('')}</select></label>
 ${
   team(d.team)
     ? `<label class="fine">${L('업무 지침', 'Skill')}<select id="assignedSkill">${opt('', L('자동 선택', 'Automatic'), d.skill)}${team(
         d.team
       )
         .skills.filter((s) => s.enabled !== false || s.name === d.skill)
         .map((s) =>
           opt(
             s.name,
             skillLabel(d.team, s.name) + (s.enabled === false ? L(' · 꺼짐', ' · Off') : ''),
             d.skill
           )
         )
         .join('')}</select></label>`
     : ''
 }
 <div class="asideNote">${full ? L('동시 실행할 자리가 부족해요. 다른 작업이 끝나면 실행할 수 있어요.', 'No free slots. Wait for another task to finish.') : warning ? `<strong class="danger">${warning}</strong>` : canRun ? L(`실행하면 입력한 내용과 포함한 자료를 ${h(Connections.services(live.map((s) => s.model)))}에 보내요. 예상 요청 ${live.length}회만큼 계정 사용량이 들어요.${live.length < r.steps.length ? ' Neon은 직접 전달해 주세요.' : ''}`, `This sends the request and references to ${h(Connections.services(live.map((s) => s.model)))}. Expect ${live.length} call${live.length === 1 ? '' : 's'} on your account.${live.length < r.steps.length ? ' Hand off to Neon manually.' : ''}`) : isCompare(r) && ui.live.length === 1 ? L('연결된 모델이 하나예요. 두 답을 직접 전달해 비교하거나 모델을 하나 더 연결하세요.', 'One model is connected. Compare manually or connect a second model.') : L(`직접 전달은 지시문을 복사하고 답변을 붙여 넣는 방식이에요. 자동 실행은 ${desktopOS} 앱에서 AI를 연결하면 사용할 수 있어요.`, `For a manual handoff, copy each prompt and paste the reply. Connect a provider in the ${desktopOS} app to run automatically.`)}</div>
 </div><div class="rfoot">${historyRow() ? btn('back', L('돌아가기', 'Back'), 'quiet') : ''}<span class="stretch"></span>${btn('manual', L('직접 전달', 'Manual'), 'pl-btn ' + (!canRun ? 'pl-action' : ''), '', warning ? 'disabled' : '')}${canRun ? btn('run', ic('send') + L('실행 ' + live.length + '회', 'Run · ' + live.length), 'pl-btn pl-action', '', full || warning ? 'disabled' : '') : ''}</div>`
  );
}
function modelOptions(m, allowNeon = true, scope = '') {
  const choices = ui.live.length && scope !== 'manual' ? [...ui.live] : Object.keys(Pipeline.models);
  if (scope === 'preserve' && Object.hasOwn(Pipeline.models, m) && !choices.includes(m)) choices.push(m);
  const groups = Object.keys(Connections.names).map((p) => {
    const items = choices
      .filter((k) => Connections.provider(k) === p)
      .map((k) =>
        opt(k, models[k] + (ui.live.length && !ui.live.includes(k) ? L(' · 미연결', ' · offline') : ''), m)
      )
      .join('');
    return items ? '<optgroup label="' + Connections.names[p] + '">' + items + '</optgroup>' : '';
  });
  if (allowNeon) groups.push(opt('neon', L('Neon · 직접 전달', 'Neon · Manual'), m));
  return groups.join('');
}
function manualPanel(r) {
  const off = Planner.pending(r);
  if (off)
    return (
      rightHead(L('직접 전달', 'Manual'), '', 'copy') +
      '<div class="rbody"><p class="danger">' +
      h(Skills.unavailable(off)) +
      '</p>' +
      Skills.repair(off) +
      '</div><div class="rfoot">' +
      btn('stopManual', L('전달 중단', 'Stop handoff'), 'quiet') +
      '</div>'
    );
  const i = manualIndex(r),
    s = r.steps[i];
  return (
    rightHead(
      L('직접 전달', 'Manual'),
      `<span class="tag amber">${i + 1} / ${r.steps.length}</span>`,
      'copy'
    ) +
    `<div class="rbody manual"><h2>${teamName(s.team)} · ${models[s.model]}</h2><p>${L('지시문을 복사해서 원하는 채팅에 보내고, 받은 답변을 아래에 붙여 넣으세요.', 'Send this prompt to your preferred assistant, then paste its reply below.')}</p>
 ${Skills.linked(s)}<textarea aria-label="${L('복사용 지시문', 'Prompt to copy')}" readonly>${h(getPrompt(r, i))}</textarea>
 ${btn('copyPrompt:' + i, ic('copy') + L('지시문 복사', 'Copy prompt'), 'pl-btn')}
 <label for="pasted">${L('받은 답변', 'Reply')}</label><textarea id="pasted" maxlength="92000" placeholder="${L('여기에 답변을 붙여 넣으세요', 'Paste the reply here')}">${h(r.paste || '')}</textarea></div>
 <div class="rfoot">${btn('stopManual', L('전달 중단', 'Stop handoff'), 'quiet')}<span class="stretch"></span>${btn('accept', i === r.steps.length - 1 ? L('결과에 반영', 'Use reply') : L('다음 단계로', 'Next step'), 'pl-btn pl-action', '', 'id="accept" ' + (r.paste?.trim() ? '' : 'disabled'))}</div>`
  );
}
function compareAgain(r) {
  if (!isCompare(r)) return '';
  const label = L('다시 비교', 'Compare again');
  return btn('compare', ic('compare') + '<span>' + label + '</span>', 'quiet', label);
}
function comparisonContent(r, i) {
  const a = r.answers[i];
  if (!a.text) return h(a.error || a.message || stateText[a.status]);
  const html = r.steps[i].web && htmlPart(a.text);
  if (!html) return formatted(a.text);
  const letter = indexLetter(i);
  const title = L('답변 ' + letter + ' 미리보기', 'Page ' + letter + ' preview');
  return (
    '<div class="webpane">' +
    staticFrame(html, title) +
    '</div>' +
    '<details class="compare-source"><summary>' +
    L('HTML 원문', 'HTML source') +
    '</summary><pre>' +
    h(a.text) +
    '</pre></details>'
  );
}
function resultPanel(r) {
  const output = r.doc || '';
  const comparing = isCompare(r) && r.chosen == null;
  const final = finalStep(r);
  if (comparing || ui.comparing) {
    const disableMerge = r.answers.every((a) => a.text) ? '' : 'disabled';
    const tools = final.web
      ? '<small>' +
        L(
          '페이지 하나를 선택하세요. 스크립트와 외부 연결은 꺼져 있어요.',
          'Choose one page. Scripts and network are off.'
        ) +
        '</small>'
      : btn(
          'stitch',
          ic('list') + L('문단 골라 조합', 'Pick paragraphs'),
          'pl-btn pl-action',
          '',
          disableMerge
        ) + btn('mix', L('전체 합치기', 'Combine all'), 'pl-btn', '', disableMerge);
    return (
      rightHead(
        L('답변 비교', 'Compare answers'),
        btn(
          'reveal',
          hideName(r) ? L('모델 보기', 'Reveal models') : L('모델 숨기기', 'Hide models'),
          'quiet',
          '',
          '' + (r.chosen != null ? 'disabled' : '')
        ),
        'compare'
      ) +
      `<div class="rbody comparing">${r.answers.map((a, i) => `<section><div class="row"><b>${L('답변', 'Answer')} ${indexLetter(i)}</b>${hideName(r) ? '' : model(r.steps[i].model)}${btn('choose:' + i, L('이 답변 선택', 'Choose this'), 'pl-btn', '', '' + (!a.text || ui.busy ? 'disabled' : ''))}</div>${a.text ? resultCounter(r, a.text, 'compare') : ''}<div class="reading">${comparisonContent(r, i)}</div></section>`).join('')}</div><div class="rfoot">${r.chosen != null ? btn('doc', L('편집으로 돌아가기', 'Back to editor'), 'quiet') : ''}<span class="stretch"></span>${tools}</div>`
    );
  }
  const status = (
    r.chosen != null && r.chosen >= 0 ? r.answers[r.chosen] : r.answers[r.finalIndex ?? r.answers.length - 1]
  ).status;
  if (status !== 'done')
    return (
      rightHead(L('작업 상태', 'Progress'), '', 'flow') +
      `<div class="rbody progress">${r.steps.map((s, i) => `<div class="planrow"><div class="row">${stamp(s.team)}<b>${teamName(s.team)}</b>${model(s.model)}<span class="stretch"></span><span class="tag ${r.answers[i].status === 'done' ? 'green' : 'amber'}">${stateText[r.answers[i].status]}</span></div><p>${h(r.answers[i].error || r.answers[i].message || s.reason)}</p>${r.answers[i].text ? btn('copyAnswer:' + i, L('단계 결과 복사', 'Copy output'), 'quiet') : ''}</div>`).join('')}${!ui.busy ? '<div class="archive-actions">' + Recovery.button(r) + btn('reuse', L('요청 다시 준비', 'Reuse request'), 'pl-btn') + '</div>' : ''}</div>`
    );
  if (final.web) return webResult(r);
  const label =
    r.chosen === -1
      ? L('답변 조합', 'Combined answer')
      : r.steps[r.chosen ?? r.finalIndex ?? r.steps.length - 1].skill;
  return (
    rightHead(
      L('결과물', 'Result'),
      `<span class="tag green">${r.issue ? L('검수 미완료', 'Review incomplete') : r.external ? L('직접 전달', 'Manual') : L('완료', 'Done')}</span>`
    ) +
    `<div class="docbar">${tabs({ read: L('미리보기', 'Preview'), edit: L('편집', 'Edit') }, ui.edit ? 'edit' : 'read', 'view')}<span class="stretch"></span>${compareAgain(r)}${icon('original', 'undo', L('처음 결과로 되돌리기', 'Restore original'), output === original(r) ? 'disabled' : '')}${icon('markdown', 'download', L('Markdown 저장', 'Save Markdown'), output ? '' : 'disabled')}${btn('copy', ic('copy') + L('복사', 'Copy'), 'pl-btn pl-action', '', output ? '' : 'disabled')}</div>
 <div class="paper ${ui.edit ? 'editing' : ''}"><div class="paperTop">${stamp(final.team, 16)} <b>${h(skillLabel(final.team, label))}</b><span>·</span>${r.chosen === -1 ? 'A + B' : model(r.steps[r.chosen ?? r.finalIndex ?? r.steps.length - 1].model)}</div>
 ${ui.edit ? `<textarea id="doc" spellcheck="false" aria-describedby="count" aria-label="${L('결과물 편집', 'Edit result')}">${h(output)}</textarea>` : `<article class="reading">${output ? Blocks.render(output) : L('편집을 눌러 내용을 입력하세요.', 'Select Edit to add text.')}</article>`}</div>
 <div class="rfoot">${resultCounter(r, output)}<span class="stretch"></span>${isCompare(r) && r.chosen >= 0 ? icon('saveChoice', 'pin', L('선택한 모델을 이 업무 지침에 고정', 'Pin the selected model for this skill')) : ''}${btn('toSource', ic('attach', 14) + L('새 업무에 첨부', 'Use in new request'), 'quiet', '', output ? '' : 'disabled')}${btn('edit', ic(ui.edit ? 'check' : 'edit', 14) + (ui.edit ? L('편집 완료', 'Done') : L('직접 수정', 'Edit')), 'pl-btn')}</div>`
  );
}
function original(r) {
  return r.chosen === -1
    ? r.merged || r.answers.map((a) => a.text).join('\n\n')
    : r.answers[r.chosen ?? r.finalIndex ?? r.answers.length - 1]?.text || '';
}
function renderRight() {
  const r = historyRow();
  if (r?.mode === 'archive') {
    $('right').innerHTML = Archive.result(r);
    return;
  }
  if (
    r?.mode === 'ceo' &&
    !ui.review &&
    (ui.busy || r.awaiting || r.finalIndex == null || r.answers[r.finalIndex]?.status !== 'done')
  ) {
    $('right').innerHTML = ExecutiveView.right(r);
    return;
  }
  $('right').innerHTML = ui.review || !r ? planPanel() : unresolved(r) ? manualPanel(r) : resultPanel(r);
}
function render() {
  document.body.classList.toggle(
    'compactMode',
    !!historyRow()?.steps[0].quick && historyRow().answers[0].status === 'done' && !ui.review && !ui.focus
  );
  chromeUI();
  renderSide();
  renderTool();
  renderFeed();
  renderCompose(true);
  renderRight();
}
