'use strict';
let noticeTimer,
  dir,
  dirSkill = 0,
  refScratch = '',
  pendingChoice = null;
const modal = $('dialog');
function toast(msg) {
  $('notice').textContent = msg;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 2800);
}
function popup(title, body, foot = '', cls = '') {
  modal.className = cls;
  modal.innerHTML = `<div class="modalHead"><h2 id="dialogTitle">${title}</h2>${icon('close', 'close', L('닫기', 'Close'))}</div><div class="modalBody">${body}</div>${foot ? `<div class="modalFoot">${foot}</div>` : ''}`;
  if (!modal.open) modal.showModal();
}
function showHelp() {
  const sections = [
    [
      L('빠른 질문과 새 방', 'Quick questions and rooms'),
      L(
        `빠른 질문은 연결된 모델 한 곳에 보내요. ${desktopOS} 앱에서 “바로 묻기”를 누르면 한 번 전송돼요. 방 이름과 함께 “채팅방 만들어 줘”라고만 하면 기기에 빈 방을 만들어요.`,
        `Quick question uses one model. “Ask now” sends one request in the ${desktopOS} app. To create an empty room locally, type “Create a room called” followed by its name.`
      ),
    ],
    [
      L('CEO 자동 배정', 'CEO routing'),
      L(
        'CEO는 방과 팀, 모델과 추론량을 정해요. 계획을 받는 데도 계정 사용량이 들어요. 모델 설정에서 실행 전 확인, 다른 방 제목 제공, 검수를 바꿀 수 있어요. 팀은 최대 11곳, 동시 실행은 최대 3건이에요. 검수 중 한 차례 지원과 수정이 추가될 수 있어요.',
        'The CEO chooses a room, teams, models and reasoning effort. Planning uses your account quota too. In Models, control approval, room title sharing and review. Up to 11 teams can participate with three calls in flight. Review can add a helper and one revision.'
      ),
    ],
    [
      L('직접 전달과 비교', 'Manual handoff and comparison'),
      L(
        '직접 전달은 각 지시문을 원하는 AI에 복사하고 답을 붙여 넣는 방식이에요. 답변 비교에서 모델 이름을 가리고 두 원고를 비교하거나 문단을 골라 합칠 수 있어요.',
        'In Manual mode, copy each prompt to your preferred assistant and paste the reply. Compare answers hides the model names so you can judge two drafts and combine selected paragraphs.'
      ),
    ],
    [
      L('스킬 설치와 연결', 'Installing skills'),
      L(
        '팀과 스킬 관리에서 스킬 설치 · 관리를 열고, GitHub 주소나 npx skills add 명령을 붙여 넣으세요. 기기에 있는 폴더나 SKILL.md도 열 수 있어요. 원문과 연결할 업무를 확인하고 저장하세요. 스크립트는 실행하지 않아요.',
        'Open Teams and skills → Install & manage. Paste a GitHub URL or an npx skills add command, or open a folder or SKILL.md. Review the source and choose assignments before saving. Scripts never run.'
      ),
    ],
    [
      L('다시 쓸 배정', 'Reusable workflows'),
      L(
        '완료한 방의 더보기에서 배정을 저장하거나 사이드바에서 직접 만드세요. 다음에는 새 자료로 지정한 팀만 불러요. 원래 지시문과 답변은 복사하지 않아요. 실패한 경우 남은 단계만 다시 실행할 수 있어요.',
        'Save a workflow from a room’s options menu or build one in the sidebar. Run it on new material with the selected teams. Previous instructions and replies stay behind. If a branch fails, review and retry just the unfinished steps.'
      ),
    ],
    [
      L('결과와 사용량', 'Results and usage'),
      L(
        '사무실에서 현재 작업을 열고 요약에서 이 요청의 결과와 단계별 기록을 확인하세요. 제공자가 알리지 않은 토큰과 가격은 미집계로 표시해요. 계정 한도와 이 앱의 사용 기록은 따로 봐야 해요.',
        'Use Office to follow active tasks and Summary to inspect the current request. Missing tokens and prices are shown as unknown. Account limits and app activity are measured separately.'
      ),
    ],
    [
      L('저장과 전달 범위', 'Storage and sharing'),
      L(
        '자료는 이 기기의 앱 또는 브라우저에 저장돼요. 자동 실행은 요청과 포함한 자료를 선택한 서비스에 전달해요. 로컬 자료에서 방과 배정을 내보낼 수 있어요. 방을 삭제해도 서비스에 보낸 내용과 별도로 내보낸 파일은 남을 수 있어요.',
        'Your app or browser stores work locally. Automatic runs send requests and included text to the selected services. Use Local data to export rooms and workflows. Deleting a room does not remove provider history or exported files.'
      ),
    ],
    [
      L('단축키', 'Shortcuts'),
      L(
        `Enter는 옆 버튼 실행, Shift+Enter는 줄바꿈, ${shortcut('Enter')}는 전송 전 확인이에요. 입력창 밖에서 ${shortcut('I')}로 새 요청을 열고 ${shortcut('K')}로 검색하세요.`,
        `Enter activates the button next to your request. Shift+Enter adds a line. ${shortcut('Enter')} previews the plan. Outside a text field, ${shortcut('I')} creates a request and ${shortcut('K')} opens search.`
      ),
    ],
  ];
  if (isMac && window.chrome?.webview) {
    sections.push([
      L('Mac에서 파일 저장하기', 'Saving files on your Mac'),
      L(
        '결과나 로컬 자료를 내보낼 때 저장 창에서 파일 이름과 위치를 정하세요. 다른 Mac으로 옮길 때는 ‘로컬 자료’에서 JSON 파일로 저장한 다음 새 기기에서 가져오세요.',
        'Choose a name and folder in the Mac save dialog. To transfer work, export a JSON file from Local data and import it on the other Mac.'
      ),
    ]);
  }
  popup(
    L('Plum Office 사용 안내', 'Using Plum Office'),
    '<div class="guide">' +
      sections.map(([name, body]) => '<h3>' + h(name) + '</h3><p>' + h(body) + '</p>').join('') +
      '</div>',
    btn('archive', ic('backup') + L('로컬 자료', 'Local data'), 'quiet') +
      btn('close', L('확인', 'OK'), 'pl-btn pl-action')
  );
}
function confirmBox(title, msg, key, label, red = false) {
  popup(
    title,
    '<p>' + h(msg) + '</p>',
    btn('close', L('취소', 'Cancel'), 'quiet') + btn(key, label, 'pl-btn ' + (red ? 'redbtn' : 'pl-action'))
  );
}
async function writeClipboard(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // A local WebView may not grant the async Clipboard API. Keep the
    // selection inside the active modal so that the field is not inert.
    const previous = document.activeElement;
    const ta = document.createElement('textarea');
    ta.readOnly = true;
    ta.value = value;
    ta.className = 'ghost';
    (document.querySelector('dialog[open]') || document.body).appendChild(ta);
    try {
      ta.focus({ preventScroll: true });
      ta.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      ta.remove();
      previous?.focus({ preventScroll: true });
    }
  }
}
async function copy(value, key) {
  if (!value) return;
  if (!(await writeClipboard(value))) {
    readText(L('직접 복사해 주세요', 'Copy the selected text'), value);
    $('readText').select();
    return;
  }
  if (modal.open) {
    const b = modal.querySelector('[data-do="' + key + '"]');
    if (b) b.textContent = L('복사됨', 'Copied');
  } else toast(L('클립보드에 복사했어요.', 'Copied to clipboard.'));
}
function readText(title, text) {
  popup(
    title,
    `<textarea id="readText" readonly>${h(text)}</textarea>`,
    btn('copyRead', ic('copy') + L('복사', 'Copy'), 'pl-btn pl-action')
  );
}
function findRows() {
  const q = $('lookup').value.toLowerCase().trim();
  const matches = (str) => str.toLowerCase().includes(q);
  const tasks = db.items.filter(
    (t) =>
      !isBlank(t) &&
      matches(t.title + ' ' + t.draft.ask + ' ' + t.turns.map((r) => r.ask + ' ' + r.doc).join(' '))
  );
  const teams = Planner.activeTeams().filter((t) =>
    matches(
      teamName(t.id) +
        ' ' +
        t.role +
        ' ' +
        t.skills.map((s) => skillLabel(t.id, s.name) + ' ' + s.name).join(' ')
    )
  );
  $('found').innerHTML =
    SkillManager.search($('lookup').value) +
      tasks.map(rowButton).join('') +
      teams
        .map((t) =>
          btn('team:' + t.id, stamp(t.id) + h(teamName(t.id)) + `<small>${h(t.role)}</small>`, 'teamrow')
        )
        .join('') || L('<p>일치하는 업무나 팀이 없어요.</p>', '<p>No matching requests or teams.</p>');
}
function directory(id, skill) {
  if (!team(id)) id = 'design';
  if (skill == null) {
    const recommended = Planner.store.community.find((g) => g.team === id && g.recommended);
    skill = Math.max(
      0,
      team(id).skills.findIndex((s) => s.name === recommended?.skill)
    );
  }
  Skills.open(id, skill);
}
let selection = [],
  blocks = [],
  mergedText = '';
function stitch(rebuild = false) {
  if (!rebuild) {
    blocks = historyRow().answers.map((a) => a.text.trim().split(/\n\s*\n/));
    selection = [];
  }
  const ids = selection.map((k) => k.split('-').map(Number));
  const panel = blocks
    .map(
      (arr, i) =>
        `<section><h3>${L('답변', 'Answer')} ${indexLetter(i)}</h3>${arr
          .map((s, j) => {
            const id = i + '-' + j,
              rank = selection.indexOf(id);
            return btn(
              'piece:' + id,
              `<b>${rank < 0 ? '+' : rank + 1}</b><span>${h(s)}</span>`,
              rank < 0 ? 'piece' : 'piece picked',
              '',
              `aria-pressed="${rank >= 0}"`
            );
          })
          .join('')}</section>`
    )
    .join('');
  const footer =
    btn('clearPicks', L('비우기', 'Clear'), 'quiet') +
    btn(
      'join',
      L('선택한 ' + selection.length + '개 문단 편집', 'Edit selected (' + selection.length + ')'),
      'pl-btn pl-action',
      '',
      selection.length ? '' : 'disabled'
    );
  const view = `<p>${L('문단을 누른 순서로 원고가 완성돼요. 한 번 더 누르면 빠져요.', 'Select in reading order. Choose a paragraph again to remove it.')}</p><div class="picks">${panel}</div>`;
  const scroller = modal.querySelector('.modalBody'),
    y = scroller?.scrollTop || 0;
  popup(L('문단 골라 조합', 'Pick paragraphs'), view, footer, 'wideModal');
  if (rebuild) modal.querySelector('.modalBody').scrollTop = y;
  mergedText = ids.map(([i, j]) => blocks[i][j]).join('\n\n');
}
function favorite(s) {
  if (!s || !Planner.enabled(s.team, s.skill))
    return toast(L('활성화한 업무만 모델을 고정할 수 있어요.', 'Only active assignments can be pinned.'));
  const key = s.team + '/' + s.skill;
  db.favorites ??= {};
  const unset = db.favorites[key] === s.model;
  if (unset) delete db.favorites[key];
  else db.favorites[key] = s.model;
  toast(
    unset
      ? L(s.skill + ' 고정을 풀었어요.', 'Unpinned model for ' + skillLabel(s.team, s.skill) + '.')
      : L(
          s.skill + '에 ' + models[s.model] + '을 고정했어요.',
          'Pinned ' + models[s.model] + ' for ' + skillLabel(s.team, s.skill) + '.'
        )
  );
  renderRight();
  renderFeed();
  flush();
}
function settings() {
  popup(
    L('모델과 배정 설정', 'Models and routing'),
    `${Connections.entry()}${ExecutiveView.settings()}<h3 class="prefTitle">${L('팀별 기본 모델', 'Team defaults')}</h3>
 ${
   Object.keys(db.favorites || {}).length
     ? `<h3 class="prefTitle">${L('업무별 고정 모델', 'Pinned models')}</h3><small>${L('고정 모델을 팀 기본값보다 먼저 적용해요.', 'A skill pin overrides the team default.')}</small><div class="prefs">${Object.entries(
         db.favorites
       )
         .map(
           ([k, m]) =>
             `<label>${h(skillLabel(...k.split('/')))} ${model(m)} ${icon('clearFavorite:' + k, 'close', L('고정 해제', 'Unpin'))}</label>`
         )
         .join('')}</div>`
     : ''
 }
 <div class="settings">${Planner.teams
   .filter((t) => !t.archived && !t.removed)
   .map(
     (t) =>
       `<label>${stamp(t.id)}${h(teamName(t.id))}<select aria-label="${h(teamName(t.id))} ${L('기본 모델', 'default model')}" id="pref_${t.id}">${opt('', L('자동', 'Auto'), db.prefs[t.id] || '')}${modelOptions(db.prefs[t.id], true, 'preserve')}</select></label>`
   )
   .join('')}</div>
 <small>${L('자동으로 두면 CEO가 업무 난이도를 보고 선택해요. 업무 고정과 팀 설정을 우선하며, 빠른 질문은 낮은 추론으로 한 번만 실행해요. Neon은 직접 전달에서만 쓸 수 있어요.', 'Auto lets the CEO match a model to each task. Skill pins and team defaults come first. Quick questions take one low-effort call. Neon is a manual handoff.')}</small>`,
    btn('defaults', L('모두 자동', 'Reset teams'), 'quiet') +
      btn('savePrefs', L('설정 저장', 'Save settings'), 'pl-btn pl-action')
  );
}
function resetView() {
  ui.focus = '';
  ui.pick = ui.preview = 0;
  ui.edit = ui.review = ui.comparing = false;
  if (innerWidth <= 1010) ui.side = false;
}
function openTask(t, v = t.version ?? t.turns.length - 1) {
  db.current = t.id;
  turn = t.version = v;
  resetView();
  if (inProgress.has(t.id))
    ui.pick = Math.max(
      0,
      historyRow().answers.findIndex((a) => a.status === 'running')
    );
  if (unresolved(historyRow())) ui.focus = innerWidth <= 820 ? 'right' : '';
  modal.close();
  render();
  if (!historyRow()?.steps[0].quick) $('feed').scrollTop = 0;
  flush();
}
function create(d = {}) {
  const blank = db.items.find(isBlank);
  const t = blank || makeTask();
  if (!blank) db.items.unshift(t);
  t.draft = { ...emptyDraft(), ...d };
  if (d.ask) t.title = titleOf(d.ask) || L('새 업무', 'Untitled');
  else if (d.workflow) t.title = d.workflow.name;
  openTask(t);
  $('ask').focus();
}
function populate(change, showPlan = false) {
  const d = draft();
  if (change.ask !== undefined) d.decision = null;
  if (Object.keys(change).every((key) => key === 'source' || key === 'filename')) editDraft(change);
  else Object.assign(d, change, { models: [] });
  if (!current().turns.length && !current().named)
    current().title = titleOf(d.ask) || L('새 업무', 'Untitled');
  if (innerWidth <= 820) ui.focus = showPlan ? 'right' : '';
  else if (ui.focus === 'right') ui.focus = '';
  ui.review = showPlan && !!d.ask.trim();
  ui.edit = ui.comparing = false;
  modal.close();
  render();
  save();
  if (!showPlan) $('ask').focus();
}
// Keep a manual model choice while the role and task at that step stay the same.
function editDraft(change) {
  const d = draft();
  const before = d.models.some(Boolean) ? availableSteps().steps : null;
  Object.assign(d, change);
  if (!before) return;
  const after = d.ask.trim() ? availableSteps().steps : [];
  d.models = d.models.slice(0, after.length).map((model, i) => {
    const from = before[i],
      to = after[i];
    return from && from.team === to.team && from.skill === to.skill && !!from.quick === !!to.quick
      ? model
      : undefined;
  });
}
function showReview() {
  if (!draft().ask.trim()) return;
  ui.review = true;
  ui.focus = innerWidth <= 820 ? 'right' : '';
  ui.edit = false;
  renderTool();
  renderRight();
  renderFeed();
  renderSide();
  renderCompose();
  $('feed').scrollTop = 0;
  $('model0')?.focus();
}
function manualStep(r) {
  const i = r.answers.findIndex((a) => a.status === 'waiting');
  if (i >= 0) {
    r.answers[i] = { status: 'manual' };
    if (historyRow() === r) {
      ui.pick = i;
      ui.focus = innerWidth <= 820 ? 'right' : '';
    }
  } else finishRow(r);
}
function finishRow(r) {
  if (!isCompare(r) && r.answers.at(-1).text) r.doc = r.answers.at(-1).text;
  if (historyRow() === r && (r.doc || isCompare(r)))
    ui.focus = (innerWidth <= 820 && !r.steps[0].quick) || isCompare(r) ? 'right' : '';
}
function createRoomOnly() {
  const from = current(),
    d = draft();
  if (ui.busy || roomPending() || !d.ask.trim()) return;
  const plan = availableSteps();
  if (!plan.creation || plan.work) return;
  const room = !from.turns.length && !from.named ? from : makeTask();
  if (room !== from) {
    from.draft = emptyDraft();
    db.items.unshift(room);
  }
  room.title = plan.route.title;
  room.separate = room.named = true;
  room.draft = {
    ...emptyDraft(),
    source: d.source,
    filename: d.filename,
    team: d.team,
    skill: d.skill,
    mode: d.mode,
  };
  openTask(room, -1);
  toast(
    ui.problem
      ? L('방을 열었지만 이 기기에 저장하지 못했어요.', 'Room opened, but this device could not save it.')
      : L('‘' + room.title + '’ 채팅방을 만들었어요.', 'Created “' + room.title + '”.')
  );
  $('ask').focus();
}
async function startRequest(manual, instant = false) {
  if (
    current().archive ||
    (!ui.review && historyRow() && !instant) ||
    ui.busy ||
    roomPending() ||
    !draft().ask.trim()
  )
    return;
  const prepared = availableSteps();
  if (prepared.ceoPlan) return;
  if (Planner.blocked(prepared.steps)) {
    showReview();
    return;
  }
  if (prepared.creation && !prepared.work) return;
  if (prepared.wait) {
    toast(
      L(
        '다른 요청을 처리 중인 방이에요. 채팅방을 바꾸거나 잠시 기다려 주세요.',
        'That room is busy. Wait or choose another room.'
      )
    );
    showReview();
    return;
  }
  if (
    prepared.steps.some((s, i) => getPrompt(prepared, i).length > 48000) ||
    prepared.source.includes('\0') ||
    prepared.ask.includes('\0')
  ) {
    showReview();
    return;
  }
  if (instant && (!prepared.steps[0].quick || prepared.source || prepared.ask.length > 3000)) {
    showReview();
    return;
  }
  const r = {
    ask: prepared.ask,
    source: prepared.source,
    mode: prepared.mode,
    steps: prepared.steps,
    doc: '',
    external: manual,
    filename: prepared.include ? L('이전 대화와 자료', 'Previous context and reference') : prepared.filename,
  };
  const attachment = draft().source.trim();
  r.attachment = !!attachment;
  r.attachmentLength = attachment.length;
  r.attachmentName = draft().filename || '';
  if (prepared.work) r.work = prepared.work;
  if (prepared.workflow) r.workflow = prepared.workflow;
  if (prepared.literal === prepared.ask) r.literal = true;
  if (!manual && !r.workflow && pipe.freeSlots < slotsFor(r)) {
    toast(
      L('진행 중인 작업이 끝난 뒤 다시 실행해 주세요.', 'Wait for another task to finish and try again.')
    );
    return;
  }
  if (isCompare(r) && crypto.getRandomValues(new Uint8Array(1))[0] % 2) r.steps.reverse();
  if (!manual && r.workflow && r.steps.some((s) => !ui.live.includes(s.model))) {
    toast(L('배정의 모델을 연결하세요.', 'Connect the models in this workflow.'));
    return;
  }
  if (!manual && r.steps.some((s) => s.model !== 'neon' && !ui.live.includes(s.model))) {
    toast(L('모델 연결을 다시 확인하세요.', 'Recheck the model connection.'));
    return;
  }
  r.answers = r.steps.map(() => ({ status: 'waiting' }));
  const t = enterRoom(prepared, r);
  resetView();
  if (manual) {
    manualStep(r);
    render();
    flush();
    return;
  }
  return dispatchSteps(t, r);
}
async function dispatchSteps(t, r) {
  const parallel = isCompare(r),
    joined = !!r.steps[0].join;
  const native = r.workflow
    ? Recovery.remaining(r, 0).map((s) => ({ ...r.steps[s.index], i: s.index, needs: s.needs }))
    : r.steps.map((s, i) => ({ ...s, i })).filter((s) => s.model !== 'neon');
  if (!native.length) {
    r.external = true;
    manualStep(r);
    render();
    flush();
    return;
  }
  r.flowId ??= crypto.randomUUID();
  inProgress.set(t.id, r);
  render();
  flush();
  const results = await (r.workflow ? pipe.graph : pipe.start)({
    key: t.id,
    turn: r.flowId,
    steps: native.map((s) => ({
      team: s.quick ? L('빠른 답변', 'Quick answer') : teamName(s.team),
      usageTeam: s.quick ? 'quick' : s.team,
      model: s.model,
      effort: s.effort,
      needs: s.needs,
    })),
    parallel: parallel || (joined && native.length === 2),
    join: joined && native.length === 3,
    makePrompt: (i) => getPrompt(r, native[i].i),
    onUpdate: (j, state) => {
      const i = native[j].i;
      r.answers[i] = state;
      if (historyRow() === r) {
        if (state.status === 'running') ui.pick = i;
        renderFeed();
        renderRight();
      }
      renderSide();
      save();
    },
  });
  results.forEach((a, j) => (r.answers[native[j].i] = a));
  const failed = results.some((a) => a.status !== 'done');
  if (failed)
    r.answers = r.answers.map((a) =>
      a.status === 'waiting'
        ? { status: 'skipped', error: L('다른 단계에서 작업이 중단됐어요.', 'Another step was interrupted.') }
        : a
    );
  inProgress.delete(t.id);
  if (!failed && !r.workflow && native.length < r.steps.length) {
    r.external = true;
    manualStep(r);
  } else finishRow(r);
  if (historyRow() === r) render();
  else {
    renderSide();
    refreshSubmit();
    if (ui.review || !historyRow()) renderRight();
    toast(
      t.title +
        ' · ' +
        (failed
          ? L('작업 중단', 'Stopped')
          : unresolved(r)
            ? L('직접 전달 대기', 'Waiting for a reply')
            : L('완료', 'Done'))
    );
  }
  flush();
}
function setChoice(i) {
  const r = historyRow();
  r.chosen = i;
  r.merged = i === -1 ? mergedText : '';
  r.doc = original(r);
  r.revealed = true;
  ui.comparing = false;
  ui.edit = i === -1;
  render();
  save();
  if (ui.edit) $('doc').focus();
}
function blockEdit() {
  if (ui.busy) {
    toast(
      L('진행 중인 작업을 마치거나 중단한 뒤 바꿔 주세요.', 'Finish or stop the current task before editing.')
    );
    return true;
  }
  return false;
}
// Keep the original attachment separate from automatically appended context.
// Older records without a trustworthy boundary omit mixed material.
function originalAttachment(r) {
  const saved = typeof r.source === 'string' ? r.source : '';
  const source =
    r.attachment === true && Number.isInteger(r.attachmentLength) && r.attachmentLength > 0
      ? saved.slice(0, r.attachmentLength)
      : r.attachment === undefined &&
          r.mode !== 'ceo' &&
          r.parent === null &&
          r.filename &&
          !['Previous context and reference', '이전 대화와 자료'].includes(r.filename)
        ? saved
        : '';
  return { source, filename: source ? r.attachmentName || r.filename || L('첨부 자료', 'Reference') : '' };
}
function singleSelection(r) {
  const s = r.mode === 'single' && r.steps?.length === 1 ? r.steps[0] : null;
  return s && Planner.teams.some((t) => t.id === s.team && t.skills.some((k) => k.name === s.skill))
    ? { team: s.team, skill: s.skill }
    : { team: '', skill: '' };
}
function duplicateRequest(t, d, r) {
  const fresh = { include: false, explicitInclude: false, to: 'new', decision: null };
  const mode = r?.mode === 'ceo' && !modes.ceo ? 'auto' : r?.mode;
  if (!r) {
    create({ ...structuredClone(d), ...fresh });
    return;
  }
  const ask = r.work || r.ask;
  create({
    ask,
    ...originalAttachment(r),
    ...singleSelection(r),
    mode,
    workflow: r.workflow ? structuredClone(r.workflow) : undefined,
    literal: ask,
    ...fresh,
  });
}
function act(key) {
  const [k, id] = key.split(':'),
    t = current(),
    d = draft(),
    r = historyRow(),
    i = Number(id);
  if (k === 'usage' || k === 'roomUsage') {
    UsagePanel.show(k === 'roomUsage' ? 'room' : 'default');
    return;
  }
  if (k === 'ceoUsage') {
    if (r?.flowId) UsagePanel.openTurn(r.flowId);
    return;
  }
  if (k === 'localTools') {
    LocalTools.open();
    return;
  }
  if (k === 'building') {
    FloorView.open();
    return;
  }
  if (
    ui.busy &&
    ![
      'sidebar',
      'help',
      'open',
      'new',
      'recent',
      'search',
      'teams',
      'cancel',
      'source',
      'prompt',
      'pick',
      'close',
      'focus',
      'expand',
      'swap',
      'copyRead',
      'reveal',
      'copyAnswer',
      'ceoRead',
      'ceoAsk',
    ].includes(k)
  ) {
    blockEdit();
    return;
  }
  if (
    roomPending() &&
    [
      'attach',
      'quick',
      'review',
      'pin',
      'reuse',
      'detach',
      'unpin',
      'route',
      'checkRoute',
      'reviewRoute',
    ].includes(k)
  ) {
    modal.close();
    toast(
      L('진행 중인 요청을 마치거나 새 요청에서 시작하세요.', 'Finish the pending request or use New request.')
    );
    return;
  }
  if (k === 'pin' && !Planner.enabled(dir, team(dir)?.skills[dirSkill]?.name)) return;
  if (Archive.action(k)) return;
  if (t.archive) {
    if (k === 'pin') {
      create({
        team: dir,
        skill: team(dir).skills[dirSkill].name,
        mode: 'single',
        to: 'new',
        include: false,
      });
      return;
    }
    if (
      [
        'reuse',
        'reuseOK',
        'duplicate',
        'quick',
        'edit',
        'original',
        'originalOK',
        'accept',
        'run',
        'manual',
        'instant',
        'ceoSend',
        'ceoPlan',
        'ceoApprove',
        'review',
        'attach',
      ].includes(k)
    )
      return;
  }
  if (Workflows.action(k, id)) return;
  switch (k) {
    case 'resumeRun':
      Recovery.confirm();
      break;
    case 'ceoSend':
    case 'ceoPlan':
      Executive.send(k === 'ceoPlan');
      break;
    case 'editPlan':
      Approval.open();
      break;
    case 'ceoApprove':
      Executive.approve();
      break;
    case 'ceoRead':
      if (r?.answers[i]?.text)
        readText(
          teamName(r.steps[i].team) + ' · ' + h(skillLabel(r.steps[i].team, r.steps[i].skill)),
          r.answers[i].text
        );
      break;
    case 'ceoAsk':
      if (r) readText(L('CEO에게 전달한 요청', 'Request sent to the CEO'), r.ask);
      break;
    case 'createRoom':
      createRoomOnly();
      break;
    case 'literal':
      populate(
        { literal: d.ask.trim(), to: '', include: false, explicitInclude: false, decision: null },
        true
      );
      break;
    case 'route':
      showRoutes();
      break;
    case 'target':
      chooseRoom(id);
      break;
    case 'reviewRoute':
    case 'checkRoute':
      prepareAI();
      break;
    case 'turns':
      showTurns();
      break;
    case 'instant':
      startRequest(false, true);
      break;
    case 'jump':
      openTask(t, i);
      break;
    case 'answerCopy':
      copy(t.turns[i].doc, key);
      break;
    case 'export':
      confirmBox(
        L('HTML 파일로 저장할까요?', 'Save as HTML?'),
        L(
          '코드 원본에는 스크립트가 들어 있을 수 있어요. 파일을 열기 전에 내용을 확인해 주세요.',
          'The original code can contain scripts. Inspect it before opening the file.'
        ),
        'saveWeb',
        L('저장 위치 선택', 'Choose location')
      );
      break;
    case 'saveWeb':
      modal.close();
      saveHtml();
      break;
    case 'sidebar':
      ui.side = !ui.side;
      chromeUI();
      renderSide();
      break;
    case 'close':
      modal.close();
      break;
    case 'new':
      create();
      break;
    case 'versionOK':
      openTask(t, pendingChoice);
      break;
    case 'open':
      openTask(db.items.find((x) => x.id === id));
      break;
    case 'recent':
    case 'search':
      popup(
        L('채팅방과 팀 검색', 'Search rooms and teams'),
        `<input id="lookup" type="search" placeholder="${L('대화, 팀, 스킬 이름 또는 설치 명령', 'Room, team, skill or install command')}" aria-label="${L('검색어', 'Search')}"><div id="found"></div>`
      );
      findRows();
      $('lookup').focus();
      break;
    case 'teams':
      ui.hideTeams = !ui.hideTeams;
      renderSide();
      break;
    case 'directory':
      directory(r?.steps[ui.pick]?.team || d.team || 'design');
      break;
    case 'team':
      directory(id);
      break;
    case 'skill':
      directory(dir, i);
      break;
    case 'pin':
      if (d.mode === 'ceo' || d.workflow) {
        d.mode = 'single';
        delete d.workflow;
      }
      ui.side = innerWidth <= 1010 ? false : ui.side;
      populate({ team: dir, skill: team(dir).skills[dirSkill].name }, !!d.ask.trim());
      break;
    case 'unpin':
      populate({ team: '', skill: '', mode: Executive.defaultMode() });
      break;
    case 'settings':
      settings();
      break;
    case 'connections':
      Connections.open();
      break;
    case 'favorite':
      favorite(availableSteps().steps[i]);
      break;
    case 'saveChoice':
      favorite(r.steps[r.chosen]);
      break;
    case 'clearFavorite':
      delete db.favorites[id];
      flush();
      settings();
      renderFeed();
      renderRight();
      break;
    case 'defaults':
      Planner.teams.filter((t) => !t.archived && !t.removed).forEach((x) => ($('pref_' + x.id).value = ''));
      break;
    case 'savePrefs':
      ExecutiveView.saveSettings();
      db.prefs = Object.fromEntries(
        Planner.teams
          .filter((x) => !x.removed)
          .map((x) => [x.id, $('pref_' + x.id)?.value ?? db.prefs[x.id] ?? ''])
      );
      d.models = [];
      modal.close();
      flush();
      render();
      toast(
        ui.problem
          ? L('설정을 저장하지 못했어요.', 'Could not save settings.')
          : L('기본 모델을 저장했어요.', 'Default models saved.')
      );
      break;
    case 'help':
      showHelp();
      break;
    case 'rename':
      popup(
        L('채팅방 이름 변경', 'Rename room'),
        `<input id="name" maxlength="80" aria-label="${L('업무 이름', 'Room name')}" value="${h(t.title)}">`,
        btn('saveName', L('변경', 'Rename'), 'pl-btn pl-action')
      );
      $('name').select();
      break;
    case 'saveName':
      if (!$('name').value.trim()) return;
      t.title = $('name').value.trim();
      t.named = true;
      modal.close();
      renderSide();
      renderTool();
      save();
      break;
    case 'more':
      popup(
        h(t.title),
        `<div class="opts">${btn('rename', ic('edit') + L('이름 변경', 'Rename'))}${Workflows.saveButton(r)}${t.archive ? '' : btn('duplicate', ic('copy') + L('요청 복제', 'Duplicate request'))}${t.turns.length ? btn('archive', ic('backup') + L('대화 내보내기', 'Export conversation')) : ''}${btn('delete', ic('trash') + L('채팅방 삭제', 'Delete room'), 'danger')}</div>`
      );
      break;
    case 'duplicate':
      duplicateRequest(t, d, r);
      break;
    case 'delete':
      confirmBox(
        L('이 채팅방을 삭제할까요?', 'Delete this room?'),
        L(
          t.title + '에 저장한 요청과 자료, 편집한 결과가 이 기기에서 삭제돼요. 복원할 수 없어요.',
          'This permanently removes requests, references and edits in “' + t.title + '” from this device.'
        ),
        'deleteOK',
        L('삭제', 'Delete'),
        true
      );
      break;
    case 'deleteOK':
      db.items = db.items.filter((x) => x !== t);
      if (db.items.length) openTask(db.items[0]);
      else create();
      break;
    case 'source':
      readText(L('요청에 포함된 자료', 'Included material'), r.source);
      break;
    case 'reviewsource':
      readText(L('이번 요청에 포함할 자료', 'Material to send'), availableSteps().source);
      break;
    case 'prompt':
      readText(teamName(r.steps[i].team) + L(' 지시문', ' · Prompt'), getPrompt(r, i));
      break;
    case 'planprompt':
      if (Planner.blocked(availableSteps().steps)) {
        toast(Skills.unavailable(Planner.blocked(availableSteps().steps)));
        return;
      }
      if (availableSteps().warning) {
        toast(availableSteps().warning);
        return;
      }
      readText(
        L('예정 지시문', 'Prompt preview') +
          (d.workflow
            ? availableSteps().steps[i].needs.length > 0
              ? L(' · 실행 시 앞 단계 결과 추가', ' · Previous results added at run time')
              : ''
            : i && !isCompare(d) && (!availableSteps().steps[0].join || i === 2)
              ? L(' · 실행 시 앞 단계 결과 추가', ' · Previous results added at run time')
              : ''),
        getPrompt(availableSteps(), i)
      );
      break;
    case 'copyRead':
      copy($('readText').value, key);
      break;
    case 'adjust':
      ui.preview = i;
      renderFeed();
      $('model' + i)?.focus();
      break;
    case 'pick':
      ui.pick = i;
      renderFeed();
      break;
    case 'reuse':
      if (d.ask || d.source) {
        confirmBox(
          L('요청을 다시 준비할까요?', 'Reuse this request?'),
          L(
            '입력 중인 초안이 선택한 요청과 자료로 교체돼요.',
            'The selected request and references will replace your current draft.'
          ),
          'reuseOK',
          L('교체', 'Replace')
        );
        break;
      }
    case 'reuseOK': {
      if (r.workflow) {
        populate(
          {
            ...emptyDraft(),
            ask: r.ask,
            ...originalAttachment(r),
            workflow: r.workflow,
            mode: 'workflow',
            include: false,
            to: 'new',
          },
          true
        );
        break;
      }
      if (r.mode === 'ceo') {
        populate(
          {
            ...emptyDraft(),
            mode: modes.ceo ? 'ceo' : 'auto',
            ask: r.work || r.ask,
            ...originalAttachment(r),
            include: false,
            explicitInclude: false,
            to: t.id,
            literal: r.work || r.ask,
          },
          true
        );
        break;
      }
      const recover = !r.work && !r.literal && Rooms.creation(r.ask);
      populate(
        {
          ask: r.work || r.ask,
          ...(recover ? { source: '', filename: '' } : originalAttachment(r)),
          mode: recover ? Executive.defaultMode() : r.mode,
          include: false,
          explicitInclude: false,
          to: recover ? 'new' : t.id,
          ...singleSelection(r),
          literal: r.literal ? r.ask : '',
        },
        true
      );
      break;
    }
    case 'focus':
      ui.focus = id === 'both' ? '' : id;
      renderTool();
      break;
    case 'expand':
    case 'swap':
      ui.focus = ui.focus === 'right' ? '' : 'right';
      renderTool();
      break;
    case 'back':
      ui.review = false;
      ui.focus = '';
      render();
      break;
    case 'quick':
      populate({ ask: [d.ask, quickPhrases[id]].filter(Boolean).join('\n'), include: true, to: t.id });
      break;
    case 'attach':
      refScratch = d.filename || '';
      popup(
        L('참고 자료', 'Reference'),
        `<textarea id="reference" maxlength="45000" placeholder="${L('참고할 내용을 붙여 넣으세요.', 'Paste your reference text.')}">${h(d.source)}</textarea><small id="fileState">${h(refScratch || L('UTF-8 텍스트 파일 · 최대 45,000자', 'UTF-8 text file · 45,000 character limit'))}</small>`,
        btn('file', ic('file') + L('파일 열기', 'Open file'), 'pl-btn') +
          btn('saveRef', L('자료 반영', 'Apply'), 'pl-btn pl-action')
      );
      $('reference').focus();
      break;
    case 'file':
      $('attachment').click();
      break;
    case 'saveRef':
      if ($('reference').value.length > 45000) {
        $('fileState').textContent = L(
          '45,000자 이내로 줄여 주세요.',
          'Keep references within 45,000 characters.'
        );
        return;
      }
      populate({ source: $('reference').value.trim(), filename: refScratch }, ui.review);
      break;
    case 'detach':
      populate({ source: '', filename: '' }, ui.review);
      break;
    case 'mode':
      populate({ mode: id }, !!d.ask.trim());
      break;
    case 'review':
      showReview();
      break;
    case 'run':
    case 'manual':
      startRequest(k === 'manual');
      break;
    case 'cancel':
      Executive.cancel();
      break;
    case 'copyPrompt':
      if (!r || r.answers[i]?.status !== 'manual' || Planner.pending(r)) return;
      copy(getPrompt(r, i), key);
      break;
    case 'accept':
      if (!r?.paste?.trim() || manualIndex(r) < 0 || Planner.pending(r)) return;
      r.answers[manualIndex(r)] = { text: r.paste.trim(), status: 'done' };
      r.paste = '';
      manualStep(r);
      render();
      flush();
      break;
    case 'stopManual':
      confirmBox(
        L('직접 전달을 중단할까요?', 'Stop the manual handoff?'),
        L(
          '이미 반영된 단계의 결과는 유지돼요. 붙여 넣는 중인 답변은 사라져요.',
          'Completed steps are kept. The unsubmitted reply will be lost.'
        ),
        'stopOK',
        L('중단', 'Stop')
      );
      break;
    case 'stopOK':
      modal.close();
      r.answers = r.answers.map((a) =>
        a.status === 'done'
          ? a
          : { status: 'canceled', error: L('직접 전달을 중단했어요.', 'Manual handoff stopped.') }
      );
      r.paste = '';
      render();
      flush();
      break;
    case 'view':
    case 'edit':
      ui.edit = k === 'edit' ? !ui.edit : id === 'edit';
      renderRight();
      if (ui.edit) $('doc').focus();
      break;
    case 'copy':
      copy(r.doc, key);
      break;
    case 'copyAnswer':
      copy(r.answers[i].text, key);
      break;
    case 'original':
      confirmBox(
        L('처음 결과로 되돌릴까요?', 'Restore the original result?'),
        L('직접 수정한 내용이 사라져요.', 'You will lose your edits.'),
        'originalOK',
        L('되돌리기', 'Restore')
      );
      break;
    case 'originalOK':
      modal.close();
      r.doc = original(r);
      render();
      save();
      break;
    case 'toSource':
      create({ source: r.doc, include: false, filename: t.title, to: t.archive ? 'new' : '' });
      break;
    case 'reveal':
      r.revealed = !r.revealed;
      renderRight();
      renderFeed();
      save();
      break;
    case 'compare':
      ui.comparing = true;
      ui.focus = 'right';
      renderTool();
      renderRight();
      break;
    case 'doc':
      ui.comparing = false;
      renderRight();
      break;
    case 'stitch':
      if (!finalStep(r).web) stitch();
      break;
    case 'piece':
      if (selection.includes(id)) selection = selection.filter((k) => k !== id);
      else selection.push(id);
      stitch(true);
      break;
    case 'clearPicks':
      stitch();
      break;
    case 'choose':
    case 'mix':
    case 'join':
      if (k !== 'choose' && finalStep(r).web) break;
      if (k !== 'join') mergedText = '';
      modal.close();
      pendingChoice = k === 'choose' ? i : -1;
      if (r.doc && r.doc !== original(r))
        confirmBox(
          L('결과물을 바꿀까요?', 'Replace the result?'),
          L('직접 편집한 내용이 교체돼요.', 'Your edits will be replaced.'),
          'chooseOK',
          L('교체', 'Replace')
        );
      else setChoice(pendingChoice);
      break;
    case 'chooseOK':
      modal.close();
      setChoice(pendingChoice);
      break;
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (b && !b.disabled) act(b.dataset.do);
  if (e.target === modal) {
    const box = modal.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      modal.close();
  }
});
document.addEventListener('input', (e) => {
  const a = e.target;
  if (a.closest('#dialog.catalog,#dialog.packages')) return;
  if (a.id === 'keepSource' || a.id === 'archiveFile') return;
  if (a.id === 'lookup') {
    findRows();
    return;
  }
  if (a.id === 'reference') {
    refScratch = '';
    $('fileState').textContent = chars(a.value.length);
    return;
  }
  if (a.id === 'ask') {
    $('notice').hidden = true;
    const d = draft();
    editDraft({ ask: a.value, decision: null, literal: '' });
    if (!current().turns.length && !current().named)
      current().title = !a.value.trim() && d.workflow ? d.workflow.name : titleOf(a.value);
    if (ui.review && !d.ask.trim()) {
      ui.review = false;
      if (historyRow()) {
        renderTool();
        renderFeed();
        renderRight();
      }
    }
    if (!historyRow()) renderTool();
    refreshSubmit();
    renderSide();
    if (ui.review || !historyRow()) {
      renderRight();
      renderFeed();
    }
  }
  if (a.id === 'doc') {
    editResult(a.value);
    renderCompose();
    for (const k of ['copy', 'toSource', 'original', 'export', 'markdown']) {
      const node = $('right').querySelector('[data-do="' + k + '"]');
      if (node)
        node.disabled =
          k === 'original'
            ? a.value === original(historyRow())
            : k === 'export'
              ? !htmlPart(a.value)
              : !a.value;
    }
  }
  if (a.id === 'pasted') {
    historyRow().paste = a.value;
    $('accept').disabled = !a.value.trim();
  }
  save();
});
document.addEventListener('change', async (e) => {
  const a = e.target,
    v = a.value;
  if (a.closest('#dialog.catalog,#dialog.packages')) return;
  if (a.id === 'attachment') {
    const file = a.files[0];
    a.value = '';
    if (!file) return;
    try {
      if (file.size > 190000) throw Error();
      const data = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (data.includes('\0') || data.length > 45000) throw Error();
      if (!$('reference')) return;
      $('reference').value = data;
      refScratch = file.name;
      $('fileState').textContent = file.name + ' · ' + chars(data.length);
    } catch {
      if ($('fileState'))
        $('fileState').textContent = L(
          'UTF-8로 저장한 45,000자 이내의 텍스트 파일을 선택해 주세요.',
          'Select a UTF-8 text file of at most 45,000 characters.'
        );
    }
  }
  if (a.id === 'version' && !ui.busy) {
    if (
      draft().ask.trim() &&
      availableSteps().include &&
      availableSteps().route.target === current().id &&
      chosenDoc()
    ) {
      pendingChoice = Number(v);
      a.value = String(turn);
      confirmBox(
        L('첨부할 결과물도 바꿀까요?', 'Switch the included result too?'),
        L(
          '입력 중인 요청에 선택한 버전의 결과물이 함께 들어가요.',
          'Your draft will include the result from the selected version.'
        ),
        'versionOK',
        L('변경', 'Switch')
      );
    } else openTask(current(), Number(v));
  }
  if (a.id === 'roomContext') {
    editDraft({ include: a.checked, explicitInclude: a.checked });
    modal.close();
    showReview();
    save();
    return;
  }
  if (a.id === 'include') {
    editDraft({ include: a.checked, explicitInclude: a.checked });
    refreshSubmit();
    save();
    if (ui.review) {
      renderRight();
      renderFeed();
    }
  }
  if (a.id === 'mode')
    populate(
      {
        mode: v,
        workflow: undefined,
        modeSet: true,
        ...(v === 'ceo' ? { team: '', skill: '', decision: null } : {}),
      },
      !!draft().ask.trim() && ui.review
    );
  if (a.id === 'assigned') populate({ team: v, skill: '' }, true);
  if (a.id === 'assignedSkill') populate({ skill: v }, true);
  if (a.hasAttribute('data-index')) {
    draft().models[Number(a.dataset.index)] = v;
    ui.preview = Number(a.dataset.index);
    renderRight();
    renderFeed();
    save();
  }
});
window.addEventListener('keydown', (e) => {
  if ($('connections').open || composingKey(e) || $('meter').open || $('building').open) return;
  if (modal.open) {
    if (e.key === 'Enter' && e.target.id === 'name') act('saveName');
    return;
  }
  if (e.key === 'Escape') {
    if (innerWidth <= 1010 && ui.side) act('sidebar');
    else if (ui.review) act('back');
    else if (ui.focus) act('focus:both');
    return;
  }
  if (e.target.id === 'ask' && e.key === 'Enter') {
    if (e.shiftKey || e.altKey || e.defaultPrevented) return;
    e.preventDefault();
    const submit = $('review');
    if (e.repeat || e.target.disabled || !submit || submit.disabled) return;
    // Follow the visible composer action. Never infer consent to run a team plan.
    if (e.ctrlKey || e.metaKey) act('review');
    else submit.click();
    return;
  }
  if (isMac ? !e.metaKey : !e.ctrlKey) return;
  if (e.altKey || e.shiftKey || e.defaultPrevented || e.repeat) return;
  if (e.target.isContentEditable || ['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName)) return;
  // A Korean layout may supply a jamo instead of the Latin shortcut letter.
  const key = /^[a-z]$/i.test(e.key)
    ? e.key.toLowerCase()
    : /^Key[IK]$/.test(e.code)
      ? e.code.slice(3).toLowerCase()
      : '';
  if (key === 'i' || key === 'k') {
    e.preventDefault();
    act(key === 'i' ? 'new' : 'search');
  }
});
Blocks.bind($('right'), {
  read: () => chosenDoc(),
  change: (value) => {
    if (!historyRow() || ui.busy || ui.review) return;
    editResult(value);
    renderRight();
    save();
  },
  copy: (value) => copy(value, 'blocks'),
});
matchMedia('(max-width:1010px)').onchange = (e) => {
  ui.side = !e.matches;
  chromeUI();
  renderSide();
};
matchMedia('(max-width:820px)').onchange = () => {
  // Switching layouts must not hide the result while the user is editing it.
  if (ui.focus !== 'right' || !$('doc')) ui.focus = '';
  renderTool();
};
// A fast host can reply before the next deferred script. Start only after
// the skill views and approval controls needed by restored drafts are ready.
const pipe = Pipeline.connect(
  window.chrome?.webview,
  (_, live) => {
    ui.live = Connections.forProfile(live);
    statusLine();
    refreshSubmit();
    if (ui.review || !historyRow()) renderRight();
  },
  (e) => {
    UsagePanel.record(e);
    FloorView.record(e);
  },
  Connections.boot
);
render();
if (PlumLibrary.list().some((p) => p.enabled)) {
  PlumLibrary.load().then(() => {
    Planner.configure(db.skillSettings);
    renderSide();
    renderFeed();
    renderRight();
    Skills.refresh();
  });
}
