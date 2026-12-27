'use strict';
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const all = (s, root = document) => Array.from(root.querySelectorAll(s));
  const page = document.documentElement;
  const t = (ko, en) => (page.lang === 'ko' ? ko : en);
  page.classList.replace('no-js', 'js');
  // Edge treats local files as separate origins and can ignore download.
  // On a static host the regular relative links handle these downloads.
  if (location.protocol === 'file:') {
    for (const link of all('a[download][data-attachment]')) {
      link.addEventListener('click', (event) => {
        const bytes = Uint8Array.from(atob(link.dataset.attachment), (c) => c.charCodeAt(0));
        const file = new Blob([bytes], { type: 'application/octet-stream' });
        const save = document.createElement('a');
        save.download = link.download;
        save.href = URL.createObjectURL(file);
        event.preventDefault();
        save.click();
        setTimeout(() => URL.revokeObjectURL(save.href), 30000);
      });
    }
  }
  const theme = $('.theme-switch');
  function applyTheme(light) {
    page.classList.toggle('light', light);
    theme.setAttribute('aria-pressed', String(light));
    $('meta[name=theme-color]').content = light ? '#f8f9fb' : '#111318';
  }
  const themeKey = 'plum.site.light.v1';
  try {
    applyTheme(localStorage.getItem(themeKey) === '1');
  } catch {}
  theme.addEventListener('click', () => {
    const light = !page.classList.contains('light');
    applyTheme(light);
    try {
      localStorage.setItem(themeKey, light ? '1' : '0');
    } catch {}
  });
  const menu = $('.menu-switch'),
    header = $('header');
  const showMenu = (open) => {
    menu.setAttribute('aria-expanded', String(open));
    header.classList.toggle('expanded', open);
  };
  menu.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    showMenu(open);
    if (open) $('#main-nav a').focus({ preventScroll: true });
  });
  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target)) showMenu(false);
  });
  document.addEventListener('focusin', (e) => {
    if (!header.contains(e.target)) showMenu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && header.classList.contains('expanded')) {
      showMenu(false);
      menu.focus();
    }
  });
  const lang = $('[data-language]');
  function syncLocation() {
    lang.hash = location.hash;
    const section = document.getElementById(location.hash.slice(1));
    if (section?.tagName === 'DETAILS') section.open = true;
  }
  window.addEventListener('hashchange', syncLocation);
  // A second click on the same fragment does not generate hashchange.
  for (const link of all('a[href^="#"]')) {
    const section = document.getElementById(link.hash.slice(1));
    if (section?.tagName === 'DETAILS')
      link.addEventListener('click', () => {
        section.open = true;
      });
  }
  syncLocation();
  // Recorded workflow replay. The site opens no provider connection.
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const story = $('#workflow');
  const floor = $('#floor');
  const pins = all('[data-pin]');
  const paths = all('.plan-path', floor);
  const choices = all('[data-phase-choice]');
  const frames = ['ceo', 'design', 'product', 'product'];
  $('.pins', floor).removeAttribute('inert');
  // Direct choices take priority over scroll. Return from outside the story
  // to replay it. A press never moves the page or dispatches a model call.
  let manual = false;
  function replay(phase, id = frames[phase], direct = false, parallel = phase === 1) {
    floor.dataset.parallel = String(parallel);
    manual = direct;
    floor.toggleAttribute('data-manual', manual);
    const side = phase === 3 ? 'b' : 'a';
    floor.dataset.side = side;
    floor.dataset.phase = String(phase);
    floor.dataset.focus = id;
    for (const button of choices)
      button.setAttribute('aria-pressed', String(Number(button.dataset.phaseChoice) === phase));
    for (const part of all('[data-narrative]')) part.hidden = Number(part.dataset.narrative) !== phase;
    for (const b of all('[data-side-choice]'))
      b.setAttribute('aria-pressed', String(b.dataset.sideChoice === side));
    for (const label of all('[data-count]')) label.hidden = label.dataset.count !== side;
    $('[data-pin=ceo]').hidden = side === 'b';
    for (const pin of pins) pin.setAttribute('aria-pressed', String(pin.dataset.pin === id));
    for (const row of all('[data-status]')) row.hidden = row.dataset.status !== side + '-' + id;
    for (const path of paths) {
      const { from, to } = path.dataset;
      path.classList.toggle('selected', parallel ? from === 'ceo' : from === id || to === id);
    }
  }
  function focusTeam(id) {
    const phase = floor.dataset.side === 'b' ? 3 : id === 'product' ? 2 : id === 'ceo' ? 0 : 1;
    replay(phase, id, true);
  }
  for (const b of all('[data-side-choice]'))
    b.addEventListener('click', () => replay(b.dataset.sideChoice === 'b' ? 3 : 0, undefined, true));
  for (const b of choices)
    b.addEventListener('click', () => replay(Number(b.dataset.phaseChoice), undefined, true));
  for (const pin of pins) pin.addEventListener('click', () => focusTeam(pin.dataset.pin));
  $('[data-next-team]').addEventListener('click', () => {
    const available = pins.filter((pin) => !pin.hidden);
    const pos = available.findIndex((p) => p.dataset.pin === floor.dataset.focus);
    focusTeam(available[(pos + 1) % available.length].dataset.pin);
  });
  replay(0);
  $('a[href="#workflow"]').addEventListener('click', () => replay(0));
  // Sticky only if the entire figure fits. The document always scrolls normally.
  const progress = $('.reading-progress');
  const nav = all('nav a').map((link) => [link, $(link.hash)]);
  const download = $('.top-dl');
  let pendingFrame = false;
  let top = 0;
  let headerHeight = 0;
  let previous = -1;
  let pinned = false;
  const paint = () => {
    pendingFrame = false;
    const height = window.innerHeight;
    const bounds = story.getBoundingClientRect();
    const travel = bounds.height - floor.offsetHeight;
    const max = page.scrollHeight - height;
    const start = headerHeight + Math.min(210, height * 0.28);
    const current = nav.find(([, section]) => {
      const box = section.getBoundingClientRect();
      return box.top <= start && box.bottom > start;
    });
    const here = window.scrollY >= max - 2 ? nav[nav.length - 1] : current;
    if (manual && (bounds.bottom < 0 || bounds.top > height)) {
      manual = false;
      floor.removeAttribute('data-manual');
    }
    if (pinned && travel > 0 && !manual && !floor.querySelector(':focus-visible')) {
      const amount = (top - bounds.top) / travel;
      const phase = amount < 0.16 ? 0 : amount < 0.5 ? 1 : amount < 0.83 ? 2 : 3;
      if (
        phase !== Number(floor.dataset.phase) ||
        frames[phase] !== floor.dataset.focus ||
        (phase === 1 && floor.dataset.parallel !== 'true')
      )
        replay(phase);
    }
    // Carry the reader's current section into the other language without
    // adding entries to history or disturbing an open, more specific anchor.
    const target = document.getElementById(location.hash.slice(1));
    const readingStory =
      window.scrollY > 0 && bounds.top <= Math.max(top + 1, start) && bounds.bottom > headerHeight;
    const area = here?.[1] ?? (readingStory ? story : null);
    const box = target?.getBoundingClientRect();
    const anchor = area?.contains(target) && box.bottom > headerHeight && box.top < height ? target : area;
    const hash = anchor ? '#' + anchor.id : '';
    if (lang.hash !== hash) lang.hash = hash;
    if (previous !== here) {
      for (const [link] of nav) link.removeAttribute('aria-current');
      if (here) here[0].setAttribute('aria-current', 'location');
      if (here?.[1]?.id === 'download') download.setAttribute('aria-current', 'location');
      else download.removeAttribute('aria-current');
      previous = here;
    }
    progress.style.transform = 'scaleX(' + Math.max(0, Math.min(1, window.scrollY / Math.max(1, max))) + ')';
  };
  const queuePaint = () => {
    if (pendingFrame) return;
    pendingFrame = true;
    requestAnimationFrame(paint);
  };
  const measureStory = () => {
    headerHeight = header.offsetHeight;
    const spare = document.documentElement.clientHeight - headerHeight - floor.offsetHeight;
    pinned = motion.matches && spare >= 16;
    top = headerHeight + Math.max(8, Math.min(160, Math.round(spare / 2)));
    story.style.setProperty('--stick-top', top + 'px');
    story.classList.toggle('pinned', pinned);
    queuePaint();
  };
  $('[data-resume]').addEventListener('click', (event) => {
    if (event.currentTarget.matches(':focus-visible')) {
      story.tabIndex = -1;
      story.focus({ preventScroll: true });
    }
    manual = false;
    floor.removeAttribute('data-manual');
    queuePaint();
  });
  window.addEventListener('scroll', queuePaint, { passive: true });
  window.addEventListener('resize', measureStory);
  window.addEventListener('pageshow', measureStory);
  motion.addEventListener('change', measureStory);
  if ('ResizeObserver' in window) {
    const resize = new ResizeObserver(measureStory);
    resize.observe(floor);
    resize.observe(header);
    new ResizeObserver(queuePaint).observe(document.body);
  }
  measureStory();
  // Only start an entrance as it reaches the viewport. No JS-dependent
  // hidden content, including when moving with Tab or following deep links.
  if ('IntersectionObserver' in window && motion.matches) {
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          reveal.unobserve(entry.target);
          if (entry.boundingClientRect.top > 0 && !entry.target.matches(':focus-within'))
            entry.target.classList.add('arrived');
        }
      },
      { rootMargin: '0px 0px -4% 0px' }
    );
    for (const block of all(
      '[data-reveal],.section-key,.tour-grid,.edition-head,.edition-grid article,.num-copy,.report,.download-head,.asset,.checkfile,.setup,.changes > .frame'
    ))
      reveal.observe(block);
  }
  const dialog = $('#lightbox');
  const buttons = all('[data-scene]'),
    shots = all('[data-image]');
  const viewer = $('.viewer');
  let index = 0;
  const detailSources = shots.map((shot) => $('img', shot).src);
  const options = all('[data-closeup-choice]');
  function updateShot() {
    const shot = shots[index],
      img = $('img', shot);
    const src = viewer.dataset.closeup === 'true' ? detailSources[index] : shot.href;
    if (img.src !== src) img.src = src;
  }
  function frame(choice) {
    viewer.dataset.closeup = choice;
    for (const option of options)
      option.setAttribute('aria-pressed', String(option.dataset.closeupChoice === choice));
    updateShot();
  }
  for (const b of options) b.addEventListener('click', () => frame(b.dataset.closeupChoice));
  for (const shot of shots) {
    $('img', shot).addEventListener('load', (e) => {
      if (!shot.hidden && motion.matches && !dialog.open)
        e.currentTarget.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 180 });
    });
  }
  const fit = $('[data-fit]', dialog);
  const lightBody = $('.light-body', dialog);
  const lightImage = $('img', dialog);
  const centers = {
    handoff: [0.38, 0.43],
    approval: [0.79, 0.4],
    editor: [0.5, 0.33],
    skills: [0.51, 0.48],
    comparison: [0.34, 0.5],
  };
  function centerLightbox() {
    if (!dialog.open) return;
    const detail = shotOrigin !== 'installer' && viewer.dataset.closeup === 'true';
    const [x, y] = detail ? [0.5, 0.5] : centers[shots[lightIndex].dataset.image];
    if (lightImage.naturalWidth) {
      const pixels = lightImage.naturalWidth / (window.devicePixelRatio || 1);
      const preferred = window.innerWidth < 900 && detail ? 980 : 2000;
      lightImage.style.setProperty('--pixel-width', Math.floor(Math.min(preferred, pixels)) + 'px');
      lightImage.style.setProperty('--fit-limit', Math.floor(pixels * 0.88) + 'px');
    }
    lightBody.scrollTo({
      top: lightBody.scrollHeight * y - lightBody.clientHeight / 2,
      left: lightBody.scrollWidth * x - lightBody.clientWidth / 2,
      behavior: 'instant',
    });
  }
  function setActual(on) {
    fit.setAttribute('aria-pressed', String(on));
    dialog.classList.toggle('actual', on);
    centerLightbox();
  }
  fit.addEventListener('click', () => setActual(!dialog.classList.contains('actual')));
  lightImage.addEventListener('load', centerLightbox);
  window.addEventListener('resize', centerLightbox);
  lightImage.addEventListener('click', () => fit.click());
  function scene(i) {
    index = (i + shots.length) % shots.length;
    updateShot();
    $('#tour-mobile').textContent = $('.scene-caption', buttons[index]).textContent;
    for (const [j, pos] of shots.entries()) {
      pos.hidden = j !== index;
      buttons[j].setAttribute('aria-pressed', String(j === index));
    }
  }
  // A native dialog can restore focus before the close event runs. The
  // installer preview owns its position and leaves the gallery untouched.
  let shotOrigin,
    lightIndex = 0;
  function showImage(i, origin) {
    if (!dialog.open) shotOrigin = origin;
    lightIndex = (i + shots.length) % shots.length;
    const standalone = shotOrigin === 'installer';
    if (!standalone) scene(lightIndex);
    const shot = shots[lightIndex];
    const img = $('img', shot);
    lightImage.src = standalone ? shot.href : img.src;
    lightImage.alt = img.alt;
    $('strong', dialog).textContent = buttons[lightIndex].dataset.title;
    if (!dialog.open) {
      dialog.showModal();
      setActual(window.innerWidth < 900);
    } else centerLightbox();
  }
  for (const [i, b] of buttons.entries()) b.addEventListener('click', () => scene(i));
  for (const [i, a] of shots.entries())
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (typeof dialog.showModal === 'function') {
        e.preventDefault();
        showImage(i, 'image');
      }
    });
  $('[data-open-shot]').addEventListener('click', () => showImage(index, 'control'));
  $('[data-next]').addEventListener('click', () => showImage(lightIndex + 1));
  $('[data-prev]').addEventListener('click', () => showImage(lightIndex - 1));
  $('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      showImage(lightIndex + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  const installer = $('.skill-screen');
  installer.addEventListener('click', (event) => {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      typeof dialog.showModal !== 'function'
    )
      return;
    event.preventDefault();
    showImage(
      shots.findIndex((shot) => shot.dataset.image === 'skills'),
      'installer'
    );
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    const target =
      shotOrigin === 'installer' ? installer : shotOrigin === 'image' ? shots[index] : $('[data-open-shot]');
    target.focus({ preventScroll: true });
  });
  // The sample contains sizes and file names only. The selection lives on
  // this page and never downloads a repository, installs files or calls a model.
  const lab = $('.skill-lab');
  const power = $('.skill-power', lab);
  const ref = $('#skill-reference', lab);
  const destinations = all('[data-recipient]', lab);
  const describe = {
    design: t('디자인팀의 화면 설계에만 적용합니다.', 'Only Design receives it, for interface design.'),
    product: t('제품개발팀의 웹 구현에만 적용합니다.', 'Only Product receives it, for web implementation.'),
    seo: t('SEO팀의 제목·검색 설명에만 적용합니다.', 'Only SEO receives it, for titles and search snippets.'),
  };
  for (const input of [ref, ...destinations]) input.disabled = false;
  function renderSkill() {
    const enabled = power.getAttribute('aria-checked') === 'true';
    const picked = destinations.filter((input) => input.checked);
    const count = picked.length;
    lab.dataset.enabled = String(enabled);
    lab.dataset.linked = String(count > 0 && enabled);
    $('span', power).textContent = enabled ? t('사용 중', 'Enabled') : t('꺼짐', 'Disabled');
    for (const input of [ref, ...destinations]) {
      const id = input === ref ? 'reference' : input.dataset.recipient;
      $('[data-wire="' + id + '"]', lab).classList.toggle('linked', input.checked);
    }
    const amount = enabled && count ? Number(ref.checked ? lab.dataset.extra : lab.dataset.body) : 0;
    $('#skill-length').textContent = amount.toLocaleString('en-US') + t('자', ' chars');
    $('#scope-message').textContent = !enabled
      ? t('스킬을 껐습니다.', 'Skill disabled.')
      : !count
        ? t('연결할 업무를 선택하세요.', 'Choose an assignment.')
        : count === 1
          ? describe[picked[0].dataset.recipient]
          : t(
              '선택한 업무 ' + count + '개에만 적용합니다.',
              'Applies only to the ' + count + ' selected assignments.'
            );
    $('#scope-detail').textContent = !enabled
      ? t('연결 설정은 남고 지침은 빠집니다.', 'Your selections stay in place. No text is added.')
      : !count
        ? t(
            '선택한 업무가 없어 지침을 보내지 않습니다.',
            'No instructions are included until you link a task.'
          )
        : ref.checked
          ? t('SKILL.md 본문과 참고 문서를 포함합니다.', 'Includes the SKILL.md body and the reference.')
          : t('SKILL.md 본문만 포함합니다.', 'Includes only the SKILL.md body.');
  }
  power.addEventListener('click', () => {
    power.setAttribute('aria-checked', String(power.getAttribute('aria-checked') !== 'true'));
    renderSkill();
  });
  lab.addEventListener('change', renderSkill);
  const copyStatus = $('#command-response');
  $('[data-reset-skill]').addEventListener('click', () => {
    power.setAttribute('aria-checked', 'true');
    for (const input of [ref, ...destinations]) input.checked = input.defaultChecked;
    copyStatus.textContent = '';
    renderSkill();
  });
  renderSkill();
  const copyCommand = $('[data-copy-skill]');
  copyCommand.addEventListener('click', async () => {
    const ok = await copyText($('#sample-command'));
    copyStatus.textContent = ok
      ? t(
          '명령을 복사했습니다. 앱의 스킬 설치 창에 붙여 넣으세요.',
          'Command copied. Paste it into the skill installer in Plum Office.'
        )
      : t(
          '명령을 선택했습니다. 기기의 복사 기능을 사용하세요.',
          'Command selected. Use your device’s Copy action.'
        );
  });

  const cases = all('[data-case]');
  for (const b of cases)
    b.addEventListener('click', () => {
      for (const other of cases) other.setAttribute('aria-pressed', String(other === b));
      for (const block of all('[data-results]')) block.hidden = block.dataset.results !== b.dataset.case;
      for (const stage of all('[data-stage]')) stage.hidden = stage.dataset.stage !== b.dataset.case;
    });
  $('[data-event-study]').addEventListener('click', (event) => {
    if (!event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) $('[data-case=event]').click();
  });
  const cache = $('#cache');
  function refresh() {
    const mode = cache.checked ? 'flat' : 'normal';
    for (const value of all('[data-price]')) value.hidden = value.dataset.price !== mode;
  }
  cache.addEventListener('change', refresh);
  refresh();
  async function copyText(code) {
    try {
      await navigator.clipboard.writeText(code.textContent);
      return true;
    } catch {
      const selection = window.getSelection(),
        range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      return false;
    }
  }
  for (const b of all('[data-copy]')) {
    const code = $('code', b.closest('details'));
    b.addEventListener('click', async () => {
      const ok = await copyText(code);
      b.lastChild.nodeValue = ok
        ? t(' 복사 완료', ' Copied')
        : t(' 선택됨 · 직접 복사', ' Selected · copy manually');
    });
  }
  // Local check. Ignore the filename. Only compare the size and SHA-256.
  const input = $('#verify-file'),
    status = $('#file-status');
  const assets = all('.asset').map((section) => ({
    name: $('[data-download]', section).getAttribute('href').split('/').pop(),
    bytes: Number(section.dataset.bytes),
    digest: $('[data-digest]', section).textContent,
  }));
  let sequence = 0;
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    const attempt = ++sequence;
    const say = (msg, state = '') => {
      if (attempt === sequence) {
        status.textContent = msg;
        status.dataset.state = state;
      }
    };
    if (!file) {
      say(t('파일을 선택하세요.', 'Select a file.'));
      return;
    }
    say(t('파일 확인 중…', 'Checking…'));
    try {
      const possible = assets.filter((a) => a.bytes === file.size);
      const hash = possible.length ? await crypto.subtle.digest('SHA-256', await file.arrayBuffer()) : null;
      const actual =
        hash && Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('');
      const match = possible.find((a) => a.digest === actual);
      if (match) say(match.name + t(' · 일치', ' · Match'), 'ok');
      else
        say(
          t('배포 파일과 일치하지 않습니다. 실행하지 마세요.', 'No matching package. Do not run it.'),
          'bad'
        );
    } catch {
      say(
        t(
          '확인할 수 없습니다. PowerShell 명령으로 대조하세요.',
          'Unable to check. Use the PowerShell command.'
        ),
        'bad'
      );
    } finally {
      if (attempt === sequence) input.value = '';
    }
  });
})();
