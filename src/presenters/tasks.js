import { sortTasks, taskBucket, addDays, weekLessons, isoDate, BUCKETS } from "../logic.js";
import { taskId, linkTask, guessSubject, guessKind, KIND_TYPE } from "../models/tasks.js";
import { relinkTasks, occurrences, slotLabel, subjectsWithTypes, kindOf } from "../schedule.js";

export function tasksPresenter({ state, store, calendar, view, toast, renderAll }) {
  const { liveTasks, touch, saveTasks } = store;
  const { planDays, currentMonday, weekDays, subjectKinds, isRealDate } = calendar;

  function listed(t) {
    return t.lesson?.date && !t.done ? { ...t, published: isRealDate(t.lesson.date) } : t;
  }

  function hot(now) {
    return sortTasks(liveTasks()).filter((t) => !t.done && t.due && ["overdue", "today", "week"].includes(taskBucket(t, now))).slice(0, 5).map(listed);
  }

  /** Пару, к которой привязана задача, перенесли — сдвигаем срок. */
  function relinkMine() {
    const cur = currentMonday();
    const weeks = [-1, 0, 1, 2, 3, 4, 5].map((k) => addDays(cur, 7 * k));
    const real = new Set(weeks.filter((m) => weekLessons(weekDays(m, null, false)) > 0).map(isoDate));
    const changes = Object.values(state.changes).flatMap((c) => c.list);
    const moved = relinkTasks(state.tasks, weeks.flatMap((m) => weekDays(m, null, false)), changes, real);
    // Задачи «к следующей практике», когда практики ещё нет в расписании: как только появилась — ставим срок.
    const plan = planDays();
    const found = state.tasks.filter((t) => t.lesson?.pending && !t.done && !t.deleted).flatMap((t) => {
      const o = occurrences(plan, t.lesson.subject, t.lesson.type, new Date(), 1)[0];
      return o ? [linkTask(t, o, t.lesson.type)] : [];
    });
    found.forEach(touch);
    if (found.length || moved.length) saveTasks();
    if (found.length) {
      const t = found[0];
      toast(found.length === 1 ? `«${t.title}»: пара появилась в расписании, срок — ${slotLabel(t.lesson.date, t.lesson.start)}` : `У ${found.length} задач появилась пара в расписании`);
    }
    if (moved.length) {
      toast(moved.length === 1 ? `Срок задачи «${moved[0].title}» сдвинут: пару перенесли` : `Сдвинуты сроки ${moved.length} задач: пары перенесли`);
    }
  }

  function renderTasks(now = new Date()) {
    const sorted = sortTasks(liveTasks());
    const groups = Object.fromEntries(BUCKETS.map(([k]) => [k, []]));
    for (const t of sorted) groups[taskBucket(t, now)].push(listed(t));
    const plan = planDays();
    const quick = subjectsWithTypes(plan, now).slice(0, 4).map(({ subject }) => ({
      subject, lesson: occurrences(plan, subject, null, now, 1)[0],
    }));
    view.show({ now, groups, quick, urgent: groups.overdue.length + groups.today.length });
  }

  function toggle(id) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    task.done = !task.done;
    task.doneAt = task.done ? Date.now() : null;
    touch(task);
    saveTasks();
    renderAll();
  }

  function add(title, subject, type) {
    const lesson = subject && occurrences(planDays(), subject, type || null, new Date(), 1)[0];
    if (subject && !lesson) return false;
    const task = { id: taskId(), title, subject: lesson?.title || guessSubject(title, state.days),
      kind: guessKind(title), due: null, notes: "", done: false, created: Date.now() };
    if (lesson) {
      linkTask(task, lesson, lesson.type);
      toast(`Добавлено к ${lesson.title} · ${slotLabel(lesson.date, lesson.start)}`);
    }
    state.tasks.push(touch(task));
    saveTasks();
    renderAll();
    return true;
  }

  const draft = { subject: "", custom: false, type: null, when: "none", kind: "lab", kindTouched: false, showAll: false, occ: [], keep: null };

  function openTask(id) {
    state.editingId = id;
    const t = id ? state.tasks.find((x) => x.id === id) : null;
    const subjects = subjectsWithTypes(planDays()).map((x) => x.subject);
    Object.assign(draft, {
      subject: t?.lesson?.subject || t?.subject || "",
      type: t?.lesson?.type || null,
      kind: t?.kind || "lab",
      kindTouched: !!t,
      showAll: false,
      keep: t?.lesson && !t.lesson.pending ? { ...t.lesson } : null,
      typeAuto: true,
      moreKinds: false,
      when: t?.lesson?.pending ? "wait" : t?.lesson ? "keep" : t?.due ? "custom" : "first",
    });
    draft.custom = !!draft.subject && !subjects.includes(draft.subject);
    draft.title = t?.title || "";
    view.fields(t, draft.custom ? draft.subject : "");
    renderTaskForm();
    view.open(!t);
  }

  function renderTaskForm() {
    const now = new Date();
    const plan = planDays();
    const subs = subjectsWithTypes(plan, now);
    const known = subs.find((x) => x.subject === draft.subject);
    let shown = draft.showAll ? subs : subs.slice(0, 5);
    if (known && !shown.includes(known)) shown = [...shown, known];
    // Виды пар: те, что у предмета бывали за семестр. Остальные — под «Другая…» (например, практику ещё не ставили).
    const own = known && !draft.custom ? subjectKinds(draft.subject, known.types) : new Set();
    const rest = known && !draft.custom ? ["лек", "практ", "лаб"].filter((k) => !own.has(k)) : [];
    const shownKinds = [...own].filter((k) => KIND_TYPE[k]).concat(draft.moreKinds ? rest : []);
    if (draft.type && !shownKinds.includes(kindOf(draft.type))) {
      if (rest.includes(kindOf(draft.type))) draft.moreKinds = true, shownKinds.push(...rest.filter((k) => !shownKinds.includes(k)));
      else draft.type = null;
    }
    if (!draft.type && known && known.types.size === 1 && own.size === 1 && draft.typeAuto !== false) draft.type = [...known.types][0];
    // К какой паре сдавать.
    draft.occ = known && !draft.custom ? occurrences(plan, draft.subject, draft.type, now, 3) : [];
    const keepIdx = draft.keep ? draft.occ.findIndex((o) => o.date === draft.keep.date && o.start === draft.keep.start && o.title === draft.keep.subject) : -1;
    if (draft.when === "keep" && keepIdx >= 0) draft.when = keepIdx;
    const canWait = known && !draft.custom && draft.type && !draft.occ.length;
    if (draft.when === "first") draft.when = draft.occ.length ? 0 : canWait ? "wait" : "none";
    if (draft.when === "wait" && !canWait) draft.when = draft.occ.length ? 0 : "none";
    if (typeof draft.when === "number" && draft.when >= draft.occ.length) draft.when = draft.occ.length ? 0 : "none";
    if (draft.when === "keep" && (!draft.keep || draft.keep.subject !== draft.subject)) draft.when = draft.occ.length ? 0 : "none";
    // Тип задания: по виду пары, пока не выбрали сами.
    if (!draft.kindTouched) {
      const ty = String(draft.type || draft.occ[0]?.type || "").toLowerCase();
      const guessed = guessKind(draft.title);
      draft.kind = guessed !== "other" ? guessed : ty.startsWith("лаб") ? "lab" : ty.startsWith("практ") || ty.startsWith("сем") ? "hw" : "other";
    }
    view.form({ now, draft, shown, subs, known, rest, shownKinds, canWait });
  }

  function select({ subj, subjMore, subjCustom, kindsMore, type, when, kind }, customSubject) {
    if (subj !== undefined) Object.assign(draft, { subject: subj, custom: false, type: null, typeAuto: true, moreKinds: false, when: "first" });
    else if (subjMore !== undefined) draft.showAll = true;
    else if (subjCustom !== undefined) Object.assign(draft, { custom: true, subject: customSubject, type: null, when: draft.when === "none" ? "none" : "custom" });
    else if (kindsMore !== undefined) draft.moreKinds = true;
    else if (type !== undefined) Object.assign(draft, { type: type || null, typeAuto: false, when: "first" });
    else if (when !== undefined) draft.when = /^\d$/.test(when) ? Number(when) : when;
    else if (kind) Object.assign(draft, { kind, kindTouched: true });
    renderTaskForm();
  }

  function submit({ title, subject, notes, due }) {
    if (!title) return;
    const t = state.tasks.find((x) => x.id === state.editingId);
    const data = {
      title,
      subject: draft.custom ? subject : draft.subject,
      kind: draft.kind,
      notes,
    };
    const target = t ? Object.assign(t, data) : { id: taskId(), ...data, done: false, created: Date.now() };
    if (typeof draft.when === "number") linkTask(target, draft.occ[draft.when], draft.type);
    else if (draft.when === "keep") { /* срок и пара прежние */ delete target.moved; }
    else if (draft.when === "wait") { target.lesson = { subject: draft.subject, type: draft.type, pending: true }; target.due = null; delete target.moved; }
    else {
      delete target.lesson; delete target.moved;
      target.due = draft.when === "custom" && due ? new Date(due).toISOString() : null;
    }
    touch(target);
    if (!t) state.tasks.push(target);
    saveTasks();
    view.close();
    renderAll();
  }

  function remove() {
    const t = state.tasks.find((x) => x.id === state.editingId);
    if (t) {
      for (const key of Object.keys(t)) if (key !== "id") delete t[key];
      touch(t).deleted = true;
    }
    saveTasks();
    view.close();
    renderAll();
  }

  view.bind({
    toggle, add, edit: openTask, select, submit, remove,
    title(text) {
      draft.title = text;
      if (!draft.kindTouched) renderTaskForm();
    },
  });

  return { render: renderTasks, relinkMine, hot, create: () => openTask(null) };
}
