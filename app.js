'use strict';

const bank = new Map(questionBank.map(question => [question.id, question]));
const subjects = ['软件工程', '操作系统', '数据库原理及应用'];
const storageKey = 'shangkai-review-v1';
const screen = document.querySelector('#screen');
const figure = document.querySelector('#figure');
const hideAnswers = document.querySelector('#hide-answers');
let refreshQuestion = null;
let storageAvailable = true;
let manualUpdate = false;
let state = { sessions: {}, mistakes: {} };
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) state = JSON.parse(saved);
} catch {
  storageAvailable = false;
}

function store() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, action, className = 'quiet') {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function reset(title, detail) {
  refreshQuestion = null;
  hideAnswers.checked = Boolean(state.hideAnswers);
  screen.replaceChildren(element('h1', title));
  if (detail) screen.append(element('p', detail, 'lede'));
  if (!storageAvailable) screen.append(element('p', '当前浏览器无法保存记录，请保持此页打开。', 'lede'));
  window.scrollTo(0, 0);
}

function tile(label, detail, action) {
  const node = button(label, action, 'card tile');
  node.append(element('span', detail));
  return node;
}

function list() {
  const section = element('div', null, 'stack');
  screen.append(section);
  return section;
}

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const random = Math.floor(Math.random() * (index + 1));
    [result[index], result[random]] = [result[random], result[index]];
  }
  return result;
}

function showHome() {
  reset('选一门课', '按题型专项练习');
  const courses = list();
  for (const subject of subjects) {
    const count = questionBank.filter(q => q.subject === subject).length;
    courses.append(tile(subject, count + ' 题', () => showKinds(subject)));
  }
  const pending = Object.values(state.mistakes).filter(record => record.pending).length;
  list().append(tile('错题本', pending + ' 题待重做', () => showMistakes()));
  const update = button('更新系统', () => refreshSystem(update, status));
  const status = element('p', null, 'meta');
  status.setAttribute('role', 'status');
  screen.append(update, status);
}

async function refreshSystem(control, status) {
  if (!window.confirm('更新系统会清除本机的错题、练习进度和成绩，确定继续吗？')) return;
  control.disabled = true;
  manualUpdate = true;
  status.textContent = '正在检查更新…';
  try {
    if (!/^https?:$/.test(location.protocol)) throw new Error('Requires hosted page');
    const manifest = new URL('./offline-files.js', location.href);
    manifest.searchParams.set('check', Date.now());
    const response = await fetch(manifest, { cache: 'no-store' });
    if (!response.ok) throw new Error('Update check failed');
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) await registration.update();
    localStorage.removeItem(storageKey);
    state = { sessions: {}, mistakes: {} };
    location.reload();
  } catch {
    manualUpdate = false;
    status.textContent = '更新未完成，请联网后重试。';
    control.disabled = false;
  }
}

function accuracy(score) {
  return new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })
    .format(score.correct / score.total);
}

function showKinds(subject) {
  reset(subject, '选择题型');
  const kinds = list();
  const pool = questionBank.filter(q => q.subject === subject);
  for (const kind of new Set(pool.map(q => q.kind))) {
    const ids = pool.filter(q => q.kind === kind).map(q => q.id);
    const key = subject + '/' + kind;
    const session = state.sessions[key];
    const detail = session?.queue.length ? '继续 · ' + (session.done + 1) + '/' + session.total : ids.length + ' 题';
    const last = state.results?.[key];
    const control = tile(kind, detail, () => start(key, ids, subject, kind));
    if (last) {
      const summary = element('span', '上轮正确率 ' + accuracy(last));
      control.lastElementChild.append(element('br'), summary);
    }
    kinds.append(control);
  }
  screen.append(button('返回科目', showHome));
}

function showMistakes(subject = null, history = false) {
  reset(subject || '错题本', history ? '错题历史' : '待重做');
  screen.append(button('返回首页', showHome));
  const records = Object.entries(state.mistakes).filter(([id, record]) => bank.has(id) && (history || record.pending));
  const items = list();
  if (!subject) {
    for (const name of subjects) {
      const count = records.filter(([id]) => bank.get(id).subject === name).length;
      items.append(tile(name, count + ' 题', () => showMistakes(name, history)));
    }
  } else {
    const ids = records.filter(([id]) => bank.get(id).subject === subject).map(([id]) => id);
    const key = 'errors/' + subject;
    const resume = state.sessions[key]?.queue.length;
    if (!history && (ids.length || resume)) {
      items.append(button(resume ? '继续重做' : '随机重做', () => start(key, ids, subject, '错题重做'), 'primary'));
    }
    for (const id of ids) {
      const q = bank.get(id);
      const record = state.mistakes[id];
      items.append(tile(q.stem.slice(0, 52), record.pending ? '待重做' : '已掌握',
        () => start('error/' + id, [id], subject, '错题重做')));
    }
    if (!ids.length) items.append(element('p', '这里暂时没有题目。', 'meta'));
  }
  const actions = element('div', null, 'actions');
  actions.append(button(history ? '查看待重做' : '查看历史', () => showMistakes(subject, !history)));
  if (subject) actions.append(button('返回错题本', () => showMistakes(null, history)));
  screen.append(actions);
}

function start(key, ids, subject, kind) {
  const existing = state.sessions[key];
  if (!existing?.queue.length || existing.queue.some(id => !bank.has(id))) {
    state.sessions[key] = { queue: shuffle(ids), total: ids.length, done: 0, correct: 0, subject, kind, current: null };
    store();
  }
  showQuestion(key);
}

function images(parent, paths = []) {
  for (const path of paths) {
    const trigger = button(null, () => {
      figure.querySelector('img').src = path;
      figure.showModal();
    }, 'picture');
    trigger.setAttribute('aria-label', '查看大图');
    const image = element('img');
    image.src = path;
    image.alt = '题目图示';
    trigger.append(image);
    parent.append(trigger);
  }
}

function finishAttempt(question, result) {
  const previous = state.mistakes[question.id];
  if (result === 'wrong') {
    state.mistakes[question.id] = { pending: true, errors: (previous?.errors || 0) + 1 };
  } else if (previous) {
    previous.pending = false;
  }
}

function showQuestion(key) {
  const session = state.sessions[key];
  if (!session.queue.length) {
    reset('本轮完成', session.subject + ' · ' + session.kind + ' · 已完成 ' + session.done + ' 题');
    if (!key.startsWith('error') && session.total > 0) {
      const score = element('section', null, 'card');
      if (Number.isInteger(session.correct)) {
        score.append(element('h2', '本轮正确率 ' + accuracy(session)),
          element('p', '答对 ' + session.correct + ' / ' + session.total + ' 题'));
      } else {
        score.append(element('p', '本轮有更新前的答题记录。下一完整轮可查看正确率。'));
      }
      screen.append(score);
    }
    list().append(button(key.startsWith('error') ? '返回错题本' : '返回题型',
      () => key.startsWith('error') ? showMistakes(session.subject) : showKinds(session.subject), 'primary'));
    return;
  }
  const question = bank.get(session.queue[0]);
  if (!session.current) {
    session.current = { order: shuffle(question.options?.map((_, index) => index) || []), selected: [], draft: '', result: null };
    store();
  }
  const current = session.current;
  const auto = Boolean(question.answer);
  const instant = question.kind === '单选题' || question.kind === '判断题';
  reset(session.kind, session.subject + ' · ' + (session.done + 1) + ' / ' + session.total);
  const progress = element('progress');
  progress.max = session.total;
  progress.value = session.done;
  progress.setAttribute('aria-label', '本轮进度');
  const card = element('article', null, 'card');
  screen.append(progress, card);
  const showReference = !question.options && !state.hideAnswers;
  if (!question.options) refreshQuestion = () => showQuestion(key);
  const fill = showReference && question.kind === '填空题'
    && question.stem.split(/_{2,}/).length === 2 && question.reference && !question.reference.includes('\n');
  const stem = element('p', question.stem, 'stem');
  if (fill) {
    const [before, after] = question.stem.split(/_{2,}/);
    const repeatedSuffix = ['继承', '图'].find(suffix => after.startsWith(suffix) && question.reference.endsWith(suffix));
    stem.replaceChildren(before, element('mark', question.reference, 'study-answer'),
      repeatedSuffix ? after.slice(repeatedSuffix.length) : after);
  }
  card.append(stem);
  images(card, question.images);
  const actions = element('div', null, 'actions');
  let submit;

  function result(value) {
    current.result = value;
    if (value !== 'review') finishAttempt(question, value);
    store();
    showQuestion(key);
    screen.querySelector('.feedback')?.scrollIntoView({ block: 'nearest' });
  }

  function goNext(skip) {
    const id = session.queue.shift();
    if (skip) session.queue.push(id);
    else {
      if (session.done === 0) session.correct = 0;
      session.done++;
      if (Number.isInteger(session.correct) && current.result === 'correct') session.correct++;
      if (!session.queue.length && !key.startsWith('error') && Number.isInteger(session.correct)) {
        state.results ??= {};
        state.results[key] = { correct: session.correct, total: session.total };
      }
    }
    session.current = null;
    store();
    showQuestion(key);
  }

  function updateSubmit() {
    if (!submit) return;
    submit.disabled = question.options ? current.selected.length === 0 : !current.draft.trim();
  }

  if (question.options) {
    const choices = element('div', null, 'stack');
    for (const [position, index] of current.order.entries()) {
      const control = button(null, () => {
        const selected = current.selected.includes(index);
        current.selected = question.kind === '多选题'
          ? selected ? current.selected.filter(item => item !== index) : [...current.selected, index]
          : [index];
        for (const [i, node] of [...choices.children].entries()) {
          node.setAttribute('aria-pressed', current.selected.includes(current.order[i]));
        }
        if (instant) return result(question.answer.includes(index) ? 'correct' : 'wrong');
        updateSubmit();
        store();
      }, 'choice');
      control.append(element('span', String.fromCharCode(65 + position), 'letter'), element('span', question.options[index]));
      control.setAttribute('aria-pressed', current.selected.includes(index));
      control.disabled = Boolean(current.result);
      if (current.result === 'wrong' && question.answer.includes(index)) control.dataset.correct = '';
      if (current.result === 'wrong' && current.selected.includes(index) && !question.answer.includes(index)) control.dataset.wrong = '';
      choices.append(control);
    }
    card.append(choices);
  } else {
    if (showReference && !fill) {
      const reference = element('section', null, 'study-reference');
      reference.append(element('h2', '参考答案'));
      if (question.reference) reference.append(element('p', question.reference, 'reference'));
      images(reference, question.referenceImages);
      card.append(reference);
    }
    const draft = element(auto ? 'input' : 'textarea', null, auto ? 'blank' : '');
    if (auto) draft.type = 'text';
    draft.value = current.draft;
    draft.placeholder = showReference ? '对照答案输入一遍' : '输入你的答案';
    draft.setAttribute('aria-label', draft.placeholder);
    draft.readOnly = Boolean(current.result);
    draft.addEventListener('input', () => {
      current.draft = draft.value;
      store();
      updateSubmit();
    });
    const fields = element('div', null, 'stack');
    fields.append(draft);
    card.append(fields);
  }

  if (!current.result) {
    submit = button(question.options ? '提交答案' : auto ? '核对输入' : '完成对照', () => {
      if (!auto) return result('review');
      const correct = question.options
        ? current.selected.length === question.answer.length && current.selected.every(index => question.answer.includes(index))
        : question.answer[0].some(answer => normalize(answer) === normalize(current.draft));
      result(correct ? 'correct' : 'wrong');
    }, 'primary');
    updateSubmit();
    if (!instant) actions.append(submit);
    actions.append(button('跳过', () => goNext(true)));
    if (question.options) actions.append(button('不会，查看答案', () => result('wrong')));
  } else {
    const feedback = element('section', null, 'feedback');
    feedback.dataset.result = current.result;
    feedback.setAttribute('role', 'status');
    const label = { correct: question.options ? '答对了' : '对照完成', wrong: '已加入错题本', review: '对照练习自评' }[current.result];
    feedback.append(element('h2', label));
    if (current.result !== 'correct') {
      if (question.options) {
        const reference = question.answer.map(index => question.options[index]).join('；');
        feedback.append(element('p', reference, 'reference'));
      }
      if (current.result === 'wrong' && (question.options || showReference) && question.explanation) feedback.append(element('p', question.explanation));
    }
    card.append(feedback);
    if (current.result === 'review') {
      actions.append(button('已完成', () => result('correct'), 'primary'), button('需要重练', () => result('wrong')));
    } else {
      actions.append(button(session.queue.length > 1 ? '下一题' : '完成本轮', () => goNext(false), 'primary'));
    }
  }
  card.append(actions);
}

function normalize(value) {
  return value.normalize('NFKC').replace(/\s+/g, '').replace(/、/g, ',');
}

figure.querySelector('button').addEventListener('click', () => figure.close());
document.querySelector('#home').addEventListener('click', showHome);
document.querySelector('#mistakes').addEventListener('click', () => showMistakes());
hideAnswers.addEventListener('change', () => {
  state.hideAnswers = hideAnswers.checked;
  store();
  refreshQuestion?.();
});
showHome();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !manualUpdate) location.reload();
    hadController = true;
  });
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
    // The static page is still usable online if offline storage is unavailable.
  });
}
