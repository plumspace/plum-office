'use strict';
(() => {
  const L = globalThis.L || ((ko) => ko);
  const models = Object.freeze({
    luna: 'gpt-6-luna',
    sol: 'gpt-6.1-sol',
    astra: 'gpt-6-astra',
    terra: 'gpt-6.1-terra',
    codex_default: 'gpt-codex-default',
    haiku: 'claude-haiku',
    sonnet: 'claude-sonnet',
    opus: 'claude-opus',
    gemini_neon: 'agy-gemini-4-neon',
    carbon: 'agy-gemini-4-carbon',
    helium: 'agy-gemini-helium',
    hydrogen: 'agy-gemini-4-hydrogen',
  });
  const error = (message) => ({ status: 'error', error: message });
  const canceled = () => ({ status: 'canceled', error: L('작업을 중단했어요.', 'Task stopped.') });

  function connect(bridge, onReady = () => {}, onUsage = () => {}, onHost = () => {}) {
    // One reservation per task (including the legacy undefined key), one id per native call.
    const active = new Map(),
      pending = new Map(),
      waiting = new Set();
    let available = [],
      capacity = 0,
      pingTimer,
      longSteps = false;

    function freeSlots() {
      let free = capacity;
      for (const run of active.values()) free -= run.slots;
      return Math.max(0, free);
    }

    // Graph nodes share the host's three slots with all rooms. Reserve the slot
    // before resolving a waiter, so two wake-ups cannot claim the same space.
    function wake() {
      for (const waiter of waiting) {
        const grant = !waiter.run.canceled && capacity > 0;
        if (grant && !freeSlots()) continue;
        waiting.delete(waiter);
        if (grant) waiter.run.slots++;
        waiter.resolve(grant);
      }
    }

    function ready(data) {
      clearTimeout(pingTimer);
      longSteps = data?.tools === true;
      available =
        data?.available === true && Array.isArray(data.models)
          ? Object.keys(models).filter((k) => data.models.includes(models[k]))
          : [];
      capacity = available.length
        ? Number.isInteger(data.parallel)
          ? Math.max(0, Math.min(3, data.parallel))
          : 3
        : 0;
      if (!capacity) available = [];
      wake();
      const keys = [...available];
      queueMicrotask(() => {
        onReady(keys.length > 0, keys);
        if (data?.providers && !data.enabled) onHost(data);
      });
    }
    function receive({ data }) {
      if (data?.type === 'ready') return ready(data);
      const job = pending.get(data?.id);
      if (!job) return;
      if (job.run.canceled) return job.finish(canceled());
      const message = typeof data.message === 'string' ? data.message.trim() : '';
      switch (data.type) {
        case 'started':
        case 'progress':
          job.progress(message || L('작업을 시작했어요.', 'Task started.'));
          break;
        case 'done':
          job.finish(
            typeof data.text === 'string' && data.text.trim()
              ? { status: 'done', text: data.text }
              : error(L('답변이 비어 있어요.', 'The model returned an empty reply.')),
            data.usage
          );
          break;
        case 'error':
          job.finish(error(message || L('작업에 실패했어요.', 'The task failed.')));
          break;
        case 'canceled':
          job.finish(canceled());
          break;
      }
    }
    if (bridge) {
      try {
        bridge.addEventListener('message', receive);
        pingTimer = setTimeout(() => ready(null), 5000);
        bridge.postMessage({ op: 'ping' });
      } catch {
        ready(null);
      }
    } else ready(null);

    function cancel(key) {
      const run = active.get(key);
      if (!run || run.canceled) return;
      run.canceled = true;
      wake();
      for (const [id, job] of pending) {
        if (job.run !== run) continue;
        try {
          bridge.postMessage({ op: 'cancel', id });
          job.finish(canceled());
        } catch {
          job.finish(
            error(
              L(
                '중단 요청을 전달하지 못했어요. 실행 창을 확인해 주세요.',
                'Could not send the stop request. Check the desktop app.'
              )
            )
          );
        }
      }
    }

    function send(run, step, prompt, progress) {
      const id = crypto.randomUUID();
      const request = {
        op: 'start',
        id,
        team: step.team,
        prompt,
        model: models[step.model],
        effort: step.effort,
      };
      // A send id identifies one invocation. All branches of a request share a turn id.
      // Neither prompts nor replies enter the accounting path.
      const meta = {
        id,
        turn: run.turn,
        room: run.room,
        team: step.usageTeam || step.team,
        model: request.model,
        effort: step.effort,
        started: Date.now(),
      };
      function report(status, usage) {
        try {
          onUsage({ ...meta, at: Date.now(), status, usage });
        } catch {
          console.error(L('사용량 표시를 갱신하지 못했어요.', 'Could not refresh usage.'));
        }
      }
      return new Promise((resolve) => {
        function finish(result, usage) {
          if (!pending.delete(id)) return;
          clearTimeout(timer);
          report(result.status, usage);
          resolve(result);
        }
        // The native host stops a step after ten minutes, or twenty with local
        // tools. Handle a lost reply as well.
        const limit = longSteps ? 1220000 : 620000;
        const timer = setTimeout(() => {
          finish(
            error(
              L(
                '실행 창에서 응답이 없어요. 연결 상태를 확인해 주세요.',
                'The desktop app did not respond. Check your connection.'
              )
            )
          );
          try {
            bridge.postMessage({ op: 'cancel', id });
          } catch {}
        }, limit);
        pending.set(id, { run, finish, progress });
        report('running');
        if (run.canceled) return;
        try {
          bridge.postMessage(request);
        } catch {
          finish(error(L('실행 요청을 전달하지 못했어요.', 'Could not send the task to the desktop app.')));
        }
      });
    }

    async function runPlan(
      {
        key,
        room = key,
        turn,
        steps,
        parallel = false,
        join = false,
        makePrompt,
        onUpdate = () => {},
        signal,
      },
      graph
    ) {
      if (!Array.isArray(steps) || !steps.length) return [];
      const route = Array.from(steps, (s) => ({
        team: s?.team,
        usageTeam: s?.usageTeam,
        model: s?.model,
        effort: s?.effort ?? 'medium',
        needs: !graph || s?.needs === undefined ? [] : Array.isArray(s.needs) ? [...s.needs] : null,
      }));
      function emit(index, state) {
        // UI errors must not strand a running job or break cancellation.
        try {
          onUpdate(index, { ...state });
        } catch {
          console.error(L('작업 상태를 표시하지 못했습니다.', 'Could not display the task status.'));
        }
        return state;
      }
      const fail = (message) => route.map((_, i) => emit(i, error(message)));
      if (active.has(key))
        return fail(
          L(
            '이 업무에서 진행 중인 작업을 먼저 마쳐 주세요.',
            'A task is already running in this room. Wait for it to finish.'
          )
        );
      if (!available.length || capacity < 1)
        return fail(
          L('Plum Office 앱의 AI 연결을 확인해 주세요.', 'Check your AI connections in Plum Office.')
        );
      if (
        graph
          ? route.length > 11
          : join
            ? route.length !== 3
            : parallel
              ? route.length !== 2
              : route.length > 3
      ) {
        return fail(L('실행 단계 수를 확인해 주세요.', 'Check the number of steps in the plan.'));
      }
      // Each reference must point strictly backward. Reject the whole plan
      // before even its first root is sent if any edge is invalid.
      if (
        graph &&
        route.some(
          ({ needs }, i) =>
            !needs ||
            needs.length > i ||
            new Set(needs).size !== needs.length ||
            needs.some((j) => !Number.isInteger(j) || j < 0 || j >= i)
        )
      ) {
        return fail(
          L('각 부서가 먼저 받아야 하는 작업 순서를 확인해 주세요.', 'Check the dependencies between teams.')
        );
      }
      if (route.some((s) => !available.includes(s.model)))
        return fail(
          L('직접 실행할 수 없는 모델이 포함돼 있어요.', 'One or more models cannot run on this device.')
        );
      if (
        route.some(
          (s) =>
            typeof s.team !== 'string' ||
            !s.team.trim() ||
            s.team.length > 40 ||
            /[\p{Cc}\p{Zl}\p{Zp}]/u.test(s.team) ||
            !['low', 'medium', 'high'].includes(s.effort)
        )
      ) {
        return fail(
          L('담당 팀과 추론 강도를 확인해 주세요.', 'Check the assigned team and reasoning effort.')
        );
      }
      const slots = graph ? 0 : parallel || join ? 2 : 1;
      if (slots > freeSlots()) {
        return fail(
          L(
            `동시 실행 한도는 ${capacity}개예요. 지금 ${freeSlots()}개가 비어 있고 이 업무에는 ${slots}개가 필요해요. 다른 작업이 끝나면 다시 실행해 주세요.`,
            `Concurrent calls: ${freeSlots()} of ${capacity} slots available. This task needs ${slots}. Try again when another task finishes.`
          )
        );
      }
      const run = { canceled: !!signal?.aborted, slots, room, turn: turn ?? crypto.randomUUID() };
      active.set(key, run);
      const stop = () => cancel(key);
      const skip = (i) =>
        emit(i, {
          status: 'skipped',
          error: run.canceled
            ? L('중단한 작업이에요.', 'Task stopped.')
            : L('앞 단계가 완료되지 않았어요.', 'A required step did not finish.'),
        });
      async function execute(i, prior = []) {
        if (run.canceled || prior.some((result) => result.status !== 'done')) return skip(i);
        if (!available.includes(route[i].model))
          return emit(
            i,
            error(L('모델 연결을 다시 확인하세요.', 'Check the model connection and try again.'))
          );
        let prompt;
        try {
          prompt = graph ? makePrompt(i) : makePrompt(i, prior.map((result) => result.text).join('\n\n'));
        } catch {
          return emit(i, error(L('요청문을 만들지 못했어요.', 'Could not prepare the prompt.')));
        }
        if (typeof prompt !== 'string' || !prompt.trim() || prompt.includes('\0')) {
          return emit(
            i,
            error(
              L('요청 내용을 확인해 주세요.', 'Check the request for empty text or unsupported characters.')
            )
          );
        }
        if (prompt.length > 48000)
          return emit(
            i,
            error(
              L(
                '이전 결과를 포함해 48,000자 이내로 줄여 주세요.',
                'Shorten the prompt to 48,000 characters or fewer, including previous results.'
              )
            )
          );
        const progress = (message) => emit(i, { status: 'running', message });
        progress(L('요청을 준비하고 있어요.', 'Preparing the request.'));
        const result = run.canceled ? canceled() : await send(run, route[i], prompt, progress);
        return emit(i, result);
      }
      const jobs = [];
      async function schedule(i) {
        const { needs } = route[i];
        if (needs.length) {
          const prior = await Promise.all(needs.map((j) => jobs[j]));
          if (prior.some((result) => result.status !== 'done')) return skip(i);
        }
        if (run.canceled) return skip(i);
        if (capacity < 1)
          return emit(
            i,
            error(L('모델 연결을 다시 확인하세요.', 'Check the model connection and try again.'))
          );
        if (freeSlots()) run.slots++;
        else {
          const granted = await new Promise((resolve) => waiting.add({ run, resolve }));
          if (!granted)
            return run.canceled
              ? skip(i)
              : emit(
                  i,
                  error(L('모델 연결을 다시 확인하세요.', 'Check the model connection and try again.'))
                );
        }
        try {
          return await execute(i);
        } finally {
          run.slots--;
          wake();
        }
      }
      try {
        signal?.addEventListener('abort', stop, { once: true });
        if (graph) {
          for (let i = 0; i < route.length; i++) jobs.push(schedule(i));
          return await Promise.all(jobs);
        }
        // Promise.all keeps the original team order even when the second answer arrives first.
        const results = parallel || join ? await Promise.all([execute(0), execute(1)]) : [];
        for (let i = results.length; i < route.length; i++) results.push(await execute(i, results));
        return results;
      } finally {
        active.delete(key);
        signal?.removeEventListener('abort', stop);
        wake();
      }
    }
    return {
      start: (options) => runPlan(options, false),
      graph: (options) => runPlan(options, true),
      cancel,
      get busy() {
        return active.size > 0;
      },
      get freeSlots() {
        return freeSlots();
      },
    };
  }
  const api = Object.freeze({ models, connect });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Pipeline = api;
})();
