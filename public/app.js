(() => {
  'use strict';

  // ---- DOM ----
  const deepseekKeyInput = document.getElementById('deepseekKeyInput');
  const openaiKeyInput = document.getElementById('openaiKeyInput');
  const saveKeysBtn = document.getElementById('saveKeysBtn');
  const keyStatus = document.getElementById('keyStatus');
  const textInput = document.getElementById('textInput');
  const charCount = document.getElementById('charCount');
  const analyzeBtn = document.getElementById('analyzeBtn');
  const loadingSection = document.getElementById('loadingSection');
  const loadingText = document.getElementById('loadingText');
  const errorSection = document.getElementById('errorSection');
  const errorMessage = document.getElementById('errorMessage');
  const retryBtn = document.getElementById('retryBtn');
  const resultsSection = document.getElementById('resultsSection');
  const summaryText = document.getElementById('summaryText');
  const reqCount = document.getElementById('reqCount');
  const requirementsList = document.getElementById('requirementsList');
  const taskGroupsEl = document.getElementById('taskGroups');
  const progressText = document.getElementById('progressText');
  const progressFill = document.getElementById('progressFill');
  const resetBtn = document.getElementById('resetBtn');
  const exportBtn = document.getElementById('exportBtn');
  const howtoModal = document.getElementById('howtoModal');
  const howtoTitle = document.getElementById('howtoTitle');
  const howtoBody = document.getElementById('howtoBody');
  const closeModal = document.getElementById('closeModal');
  const undoToast = document.getElementById('undoToast');
  const undoMessage = document.getElementById('undoMessage');
  const undoBtn = document.getElementById('undoBtn');
  const depthToggle = document.getElementById('depthToggle');
  const sourceModal = document.getElementById('sourceModal');
  const sourceTitle = document.getElementById('sourceTitle');
  const sourceBody = document.getElementById('sourceBody');
  const closeSourceModal = document.getElementById('closeSourceModal');

  let currentData = null;
  let completedTasks = new Set();
  let lockedTasks = new Set();
  let expandedSubTasks = {};
  let openContextPanels = {};
  let contextImages = {};
  let depthMode = 'quick';
  let analyzeImages = [];

  // ---- Undo System ----
  let undoStack = [];
  let undoTimer = null;
  const MAX_UNDO = 20;

  function snapshotState() {
    return {
      currentData: JSON.parse(JSON.stringify(currentData)),
      expandedSubTasks: JSON.parse(JSON.stringify(expandedSubTasks)),
      completedTasks: new Set(completedTasks),
      lockedTasks: new Set(lockedTasks)
    };
  }

  function pushUndo(label) {
    undoStack.push({ snapshot: snapshotState(), label });
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    showUndoToast(label);
  }

  function popUndo() {
    if (undoStack.length === 0) return;
    const s = undoStack.pop().snapshot;
    currentData = s.currentData;
    expandedSubTasks = s.expandedSubTasks;
    completedTasks = s.completedTasks;
    lockedTasks = s.lockedTasks;
    saveAll();
    renderResults(currentData);
    hideUndoToast();
  }

  function showUndoToast(label) {
    undoMessage.textContent = label;
    undoToast.style.display = 'flex';
    if (undoTimer) clearTimeout(undoTimer);
    undoTimer = setTimeout(hideUndoToast, 8000);
  }

  function hideUndoToast() {
    undoToast.style.display = 'none';
    if (undoTimer) { clearTimeout(undoTimer); undoTimer = null; }
  }

  undoBtn.addEventListener('click', popUndo);

  // ---- Storage ----
  const SK_DEEPSEEK = 'neiled_deepseek_key';
  const SK_OPENAI = 'neiled_openai_key';
  const SK_TASKS = 'neiled_tasks';
  const SK_LOCKED = 'neiled_locked';
  const SK_DATA = 'neiled_data';
  const SK_SUBTASKS = 'neiled_subtasks';
  const SK_DEPTH = 'neiled_depth';

  function saveAll() {
    saveResultData(currentData);
    saveTaskState();
    saveSubTasks();
  }
  function saveTaskState() {
    localStorage.setItem(SK_TASKS, JSON.stringify([...completedTasks]));
    localStorage.setItem(SK_LOCKED, JSON.stringify([...lockedTasks]));
  }
  function saveSubTasks() { localStorage.setItem(SK_SUBTASKS, JSON.stringify(expandedSubTasks)); }
  function saveResultData(data) { localStorage.setItem(SK_DATA, JSON.stringify(data)); }

  function loadSavedState() {
    const dKey = localStorage.getItem(SK_DEEPSEEK);
    if (dKey) deepseekKeyInput.value = dKey;
    const oKey = localStorage.getItem(SK_OPENAI);
    if (oKey) openaiKeyInput.value = oKey;
    if (dKey || oKey) { keyStatus.textContent = '✓ 已加载'; keyStatus.classList.add('saved'); }

    const savedDepth = localStorage.getItem(SK_DEPTH);
    if (savedDepth) { depthMode = savedDepth; updateDepthUI(); }

    const savedData = localStorage.getItem(SK_DATA);
    if (savedData) {
      try {
        currentData = JSON.parse(savedData);
        const st = localStorage.getItem(SK_TASKS);
        const sl = localStorage.getItem(SK_LOCKED);
        const ss = localStorage.getItem(SK_SUBTASKS);
        if (st) completedTasks = new Set(JSON.parse(st));
        if (sl) lockedTasks = new Set(JSON.parse(sl));
        if (ss) expandedSubTasks = JSON.parse(ss);
        renderResults(currentData);
      } catch { localStorage.removeItem(SK_DATA); }
    }
  }

  // ---- Depth Toggle ----
  function updateDepthUI() {
    depthToggle.querySelectorAll('.depth-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.depth === depthMode);
    });
  }

  depthToggle.addEventListener('click', (e) => {
    const btn = e.target.closest('.depth-btn');
    if (!btn) return;
    depthMode = btn.dataset.depth;
    localStorage.setItem(SK_DEPTH, depthMode);
    updateDepthUI();
  });

  // ---- API Keys ----
  document.querySelectorAll('.toggle-key-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.target);
      input.type = input.type === 'password' ? 'text' : 'password';
    });
  });

  saveKeysBtn.addEventListener('click', () => {
    const dk = deepseekKeyInput.value.trim();
    const ok = openaiKeyInput.value.trim();
    if (dk) localStorage.setItem(SK_DEEPSEEK, dk); else localStorage.removeItem(SK_DEEPSEEK);
    if (ok) localStorage.setItem(SK_OPENAI, ok); else localStorage.removeItem(SK_OPENAI);
    keyStatus.textContent = '✓ 已保存';
    keyStatus.classList.add('saved');
    setTimeout(() => { keyStatus.textContent = '仅存本地'; keyStatus.classList.remove('saved'); }, 2000);
  });

  textInput.addEventListener('input', () => { charCount.textContent = `${textInput.value.length} 字`; });

  // ---- Analyze Attachments (images + documents) ----
  const attachFileBtn = document.getElementById('attachFileBtn');
  const analyzeFileInput = document.getElementById('analyzeFileInput');
  const analyzeAttachments = document.getElementById('analyzeAttachments');
  const attachHint = document.getElementById('attachHint');
  const analyzeBtnTag = document.getElementById('analyzeBtnTag');

  let analyzeDocs = [];

  attachFileBtn.addEventListener('click', () => analyzeFileInput.click());

  analyzeFileInput.addEventListener('change', () => {
    const files = analyzeFileInput.files;
    if (!files.length) return;
    for (const f of files) {
      const isImage = f.type.startsWith('image/');
      const reader = new FileReader();
      reader.onload = (e) => {
        if (isImage) {
          analyzeImages.push(e.target.result);
        } else {
          analyzeDocs.push({ name: f.name, data: e.target.result });
        }
        renderAnalyzeAttachments();
      };
      reader.readAsDataURL(f);
    }
    analyzeFileInput.value = '';
  });

  function renderAnalyzeAttachments() {
    const hasImg = analyzeImages.length > 0;
    const hasDoc = analyzeDocs.length > 0;
    if (!hasImg && !hasDoc) {
      analyzeAttachments.style.display = 'none';
      attachHint.style.display = 'none';
      analyzeBtnTag.textContent = 'DeepSeek';
      return;
    }
    analyzeAttachments.style.display = 'flex';
    attachHint.style.display = 'inline';
    if (hasImg) {
      attachHint.textContent = '含图片 → GPT-4o';
      analyzeBtnTag.textContent = 'GPT-4o';
    } else {
      attachHint.textContent = `${analyzeDocs.length} 个文件`;
      analyzeBtnTag.textContent = 'DeepSeek';
    }

    let html = '';
    analyzeDocs.forEach((doc, i) => {
      const ext = doc.name.split('.').pop().toUpperCase();
      html += `<div class="analyze-file-chip">
        <span class="file-chip-icon">${ext === 'PDF' ? '📄' : '📝'}</span>
        <span class="file-chip-name">${escapeHtml(doc.name)}</span>
        <button class="file-chip-remove" data-type="doc" data-idx="${i}">✕</button>
      </div>`;
    });
    analyzeImages.forEach((img, i) => {
      html += `<div class="analyze-thumb"><img src="${img}" /><button class="analyze-thumb-remove" data-type="img" data-idx="${i}">✕</button></div>`;
    });

    analyzeAttachments.innerHTML = html;
    analyzeAttachments.querySelectorAll('.file-chip-remove, .analyze-thumb-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.idx);
        if (btn.dataset.type === 'doc') analyzeDocs.splice(idx, 1);
        else analyzeImages.splice(idx, 1);
        renderAnalyzeAttachments();
      });
    });
  }

  // ---- Analyze ----
  analyzeBtn.addEventListener('click', handleAnalyze);
  textInput.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') handleAnalyze(); });

  async function handleAnalyze() {
    const text = textInput.value.trim();
    const hasImg = analyzeImages.length > 0;
    const hasDoc = analyzeDocs.length > 0;
    if (!text && !hasImg && !hasDoc) return showError('请输入文本或附加文件');

    if (hasImg) {
      if (!openaiKeyInput.value.trim()) return showError('含图片需要 OpenAI API Key（GPT-4o 视觉）');
    } else {
      if (!deepseekKeyInput.value.trim()) return showError('请先在设置中填写 DeepSeek API Key');
    }

    let loadMsg = 'DeepSeek 正在分析...';
    if (hasImg) loadMsg = 'GPT-4o 正在分析图片与文本...';
    else if (hasDoc) loadMsg = 'DeepSeek 正在解析文件并分析...';
    showLoading(loadMsg);

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          deepseekKey: deepseekKeyInput.value.trim(),
          openaiKey: openaiKeyInput.value.trim(),
          images: hasImg ? analyzeImages : undefined,
          documents: hasDoc ? analyzeDocs : undefined,
          mode: depthMode,
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '请求失败');
      currentData = json.data;
      completedTasks = new Set();
      lockedTasks = new Set();
      expandedSubTasks = {};
      undoStack = [];
      analyzeImages = [];
      analyzeDocs = [];
      renderAnalyzeAttachments();
      saveAll();
      hideLoading();
      renderResults(currentData);
    } catch (err) { hideLoading(); showError(err.message); }
  }

  // ---- Sub-task helpers ----
  function buildExistingSteps(taskId) {
    const subs = expandedSubTasks[taskId] || [];
    if (!subs.length) return undefined;
    return subs.map(s => ({ title: s.title, done: completedTasks.has(s.id), locked: lockedTasks.has(s.id) }));
  }

  function applySubTaskResult(taskId, subTasksFromApi) {
    const oldSubs = expandedSubTasks[taskId] || [];
    oldSubs.forEach(s => { completedTasks.delete(s.id); lockedTasks.delete(s.id); });
    const newSubs = (subTasksFromApi || []).map((st, i) => {
      const newId = `${taskId}_sub_${i}`;
      if (st.done) completedTasks.add(newId);
      if (st.locked) lockedTasks.add(newId);
      return { ...st, id: newId };
    });
    expandedSubTasks[taskId] = newSubs;
    saveSubTasks();
    saveTaskState();
  }

  // ---- Expand (OpenAI) ----
  async function handleExpand(taskId, taskTitle, btnEl) {
    const openaiKey = openaiKeyInput.value.trim();
    if (!openaiKey) return showError('子任务拆解需要 OpenAI API Key');
    btnEl.disabled = true; btnEl.textContent = '拆解中...';
    const indicator = document.getElementById(`expand-loading-${taskId}`);
    if (indicator) indicator.style.display = 'flex';
    try {
      const res = await fetch('/api/expand', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskTitle, openaiKey, existingSteps: buildExistingSteps(taskId) })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '拆解失败');
      applySubTaskResult(taskId, json.data.sub_tasks);
      renderTaskGroups(currentData.task_groups || []);
      updateProgress();
    } catch (err) { showError(err.message); }
    finally { btnEl.disabled = false; btnEl.textContent = '拆解'; if (indicator) indicator.style.display = 'none'; }
  }

  // ---- HowTo (OpenAI) ----
  async function handleHowTo(taskTitle) {
    const openaiKey = openaiKeyInput.value.trim();
    if (!openaiKey) return showError('做法查询需要 OpenAI API Key');
    howtoTitle.textContent = taskTitle;
    howtoBody.innerHTML = '<div class="loading-spinner small"></div>';
    howtoModal.style.display = 'flex';
    try {
      const res = await fetch('/api/howto', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskTitle, openaiKey })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '查询失败');
      renderHowTo(json.data);
    } catch (err) {
      howtoBody.innerHTML = `<div class="error-card"><span class="error-icon">✕</span><p>${escapeHtml(err.message)}</p></div>`;
    }
  }

  function renderHowTo(data) {
    let html = '';
    if (data.steps?.length) html += `<div class="howto-section"><div class="howto-section-title">具体步骤</div><ol class="howto-steps">${data.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol></div>`;
    if (data.resources?.length) html += `<div class="howto-section"><div class="howto-section-title">推荐工具 / 网站</div>${data.resources.map(r => `<div class="resource-item"><div><div class="resource-name">${r.url ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener">${escapeHtml(r.name)}</a>` : escapeHtml(r.name)}</div><div class="resource-desc">${escapeHtml(r.description || '')}</div></div></div>`).join('')}</div>`;
    if (data.tips?.length) html += `<div class="howto-section"><div class="howto-section-title">注意事项</div><ul class="howto-tips">${data.tips.map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ul></div>`;
    howtoBody.innerHTML = html || '<p style="color:var(--text-muted)">暂无结果</p>';
  }

  closeModal.addEventListener('click', () => { howtoModal.style.display = 'none'; });
  howtoModal.addEventListener('click', (e) => { if (e.target === howtoModal) howtoModal.style.display = 'none'; });
  closeSourceModal.addEventListener('click', () => { sourceModal.style.display = 'none'; });
  sourceModal.addEventListener('click', (e) => { if (e.target === sourceModal) sourceModal.style.display = 'none'; });

  function handleShowSource(taskId, taskTitle, directSource) {
    sourceTitle.textContent = taskTitle;
    const src = directSource || findTaskById(taskId)?.source;
    if (!src) {
      sourceBody.innerHTML = '<p style="color:var(--text-muted)">该任务没有来源信息（可能是旧数据，重新拆解后即可查看）</p>';
    } else if (src.startsWith('AI推断')) {
      sourceBody.innerHTML = `<span class="source-label from-ai">AI 推断</span><div class="source-quote ai-inferred">${linkify(src.replace(/^AI推断[：:]?\s*/, ''))}</div>`;
    } else if (src.startsWith('用户锁定')) {
      sourceBody.innerHTML = `<span class="source-label from-lock">用户锁定</span><div class="source-quote user-locked">该步骤由用户手动锁定保留</div>`;
    } else if (src.startsWith('补充内容')) {
      sourceBody.innerHTML = `<span class="source-label from-context">补充内容摘录</span><div class="source-quote">${linkify(src.replace(/^补充内容[：:]?\s*/, ''))}</div>`;
    } else {
      sourceBody.innerHTML = `<span class="source-label from-text">原文摘录</span><div class="source-quote">${linkify(src)}</div>`;
    }
    sourceModal.style.display = 'flex';
  }

  function findTaskById(taskId) {
    if (!currentData) return null;
    for (const g of currentData.task_groups || []) {
      for (const t of g.tasks || []) {
        if (t.id === taskId) return t;
      }
    }
    for (const subs of Object.values(expandedSubTasks)) {
      for (const s of subs) {
        if (s.id === taskId) return s;
      }
    }
    return null;
  }

  // ---- UI States ----
  function showLoading(msg) { errorSection.style.display = 'none'; resultsSection.style.display = 'none'; loadingText.textContent = msg; loadingSection.style.display = 'block'; analyzeBtn.disabled = true; }
  function hideLoading() { loadingSection.style.display = 'none'; analyzeBtn.disabled = false; }
  function showError(msg) { errorSection.style.display = 'block'; errorMessage.textContent = msg; loadingSection.style.display = 'none'; }
  retryBtn.addEventListener('click', () => { errorSection.style.display = 'none'; handleAnalyze(); });

  // ============================================================
  // Render
  // ============================================================

  const PL = { high: '高', medium: '中', low: '低' };

  function renderResults(data) {
    if (!data) return;
    resultsSection.style.display = 'block';
    errorSection.style.display = 'none';
    summaryText.textContent = data.summary || '';
    reqCount.textContent = `${data.core_requirements?.length || 0} 项`;
    requirementsList.innerHTML = '';
    (data.core_requirements || []).forEach(req => {
      const div = document.createElement('div');
      div.className = 'req-item';
      div.innerHTML = `<h4>${escapeHtml(req.title)}</h4><p>${escapeHtml(req.description)}</p>`;
      requirementsList.appendChild(div);
    });
    renderTaskGroups(data.task_groups || []);
    updateProgress();
  }

  function renderTaskGroups(groups) {
    taskGroupsEl.innerHTML = '';
    groups.forEach((group, gi) => {
      const groupEl = document.createElement('div');
      const isGroupLocked = lockedTasks.has(group.id);
      groupEl.className = `task-group${isGroupLocked ? ' group-locked' : ''}`;
      const allTasks = getAllTasksInGroup(group);
      const doneCount = allTasks.filter(id => completedTasks.has(id)).length;

      groupEl.innerHTML = `
        <div class="task-group-header">
          <div class="task-group-title">
            ${isGroupLocked ? '<span class="lock-icon">🔒</span> ' : ''}${escapeHtml(group.title)}
            <span class="group-progress">${doneCount}/${allTasks.length}</span>
          </div>
          <div class="group-actions">
            <button class="group-action-btn add-todo-btn" data-group-idx="${gi}">+待办</button>
            <button class="group-action-btn group-lock-btn ${isGroupLocked ? 'active' : ''}" data-group-id="${group.id}">${isGroupLocked ? '解锁' : '锁定'}</button>
            <button class="group-action-btn group-delete-btn" data-group-id="${group.id}">删除</button>
            <span class="task-group-chevron">▼</span>
          </div>
        </div>
        <div class="task-list">
          ${(group.tasks || []).map(t => renderTaskItem(t, group.id)).join('')}
        </div>
      `;

      groupEl.querySelector('.task-group-chevron').addEventListener('click', (e) => { e.stopPropagation(); groupEl.classList.toggle('collapsed'); });
      groupEl.querySelector('.task-group-header').addEventListener('click', () => { groupEl.classList.toggle('collapsed'); });

      groupEl.querySelector('.group-lock-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        if (lockedTasks.has(group.id)) lockedTasks.delete(group.id); else lockedTasks.add(group.id);
        saveTaskState();
        renderTaskGroups(currentData.task_groups || []);
      });

      groupEl.querySelector('.group-delete-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        pushUndo(`已删除「${group.title}」`);
        currentData.task_groups.splice(gi, 1);
        saveAll();
        renderTaskGroups(currentData.task_groups || []);
        updateProgress();
      });

      const addTodoGroupBtn = groupEl.querySelector('.add-todo-btn');
      if (addTodoGroupBtn) {
        addTodoGroupBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          addGroupToTodo(group);
          addTodoGroupBtn.textContent = '✓ 已加入';
          addTodoGroupBtn.classList.add('added');
          setTimeout(() => { addTodoGroupBtn.textContent = '+待办'; addTodoGroupBtn.classList.remove('added'); }, 2000);
        });
      }

      bindTaskEvents(groupEl);
      taskGroupsEl.appendChild(groupEl);
    });
  }

  function renderTaskItem(task, groupId) {
    const done = completedTasks.has(task.id);
    const locked = lockedTasks.has(task.id);
    const hasSubs = expandedSubTasks[task.id]?.length > 0;
    const panelOpen = openContextPanels[task.id];

    let html = `
      <div class="task-item ${done ? 'completed' : ''} ${locked ? 'locked' : ''}" data-task-id="${task.id}" data-group-id="${groupId}" data-task-title="${escapeAttr(task.title)}">
        <div class="task-row">
          <div class="task-checkbox">${done ? '✓' : ''}</div>
          <div class="task-content"><div class="task-text">${locked ? '<span class="lock-icon">🔒</span> ' : ''}${linkify(task.title)}</div></div>
          <span class="task-priority ${task.priority || 'medium'}">${PL[task.priority] || '中'}</span>
        </div>
        <div class="task-actions">
          <button class="mini-btn lock-btn ${locked ? 'active' : ''}" data-task-id="${task.id}">${locked ? '解锁' : '锁定'}</button>
          <button class="mini-btn delete-btn" data-task-id="${task.id}" data-group-id="${groupId}" data-task-title="${escapeAttr(task.title)}" data-is-top="true">删除</button>
          <button class="mini-btn context-btn" data-task-id="${task.id}" data-task-title="${escapeAttr(task.title)}">补充</button>
          <button class="mini-btn expand-btn" data-task-id="${task.id}" data-task-title="${escapeAttr(task.title)}">${hasSubs ? '已拆解' : '拆解'}</button>
          <button class="mini-btn howto-btn" data-task-title="${escapeAttr(task.title)}">怎么做</button>
          <button class="mini-btn source-btn" data-task-id="${task.id}" data-task-title="${escapeAttr(task.title)}">依据</button>
          <button class="mini-btn add-single-todo-btn" data-task-id="${task.id}">+待办</button>
        </div>
      </div>
      <div class="expanding-indicator" id="expand-loading-${task.id}" style="display:none"><div class="loading-spinner"></div><span>AI 拆解中...</span></div>
    `;
    if (panelOpen) html += renderContextPanel(task.id, task.title);
    if (hasSubs) html += `<div class="sub-task-list">${expandedSubTasks[task.id].map(st => renderSubTaskItem(st, task.id)).join('')}</div>`;
    return html;
  }

  function renderSubTaskItem(task, parentId) {
    const done = completedTasks.has(task.id);
    const locked = lockedTasks.has(task.id);
    const hasSubs = expandedSubTasks[task.id]?.length > 0;
    const panelOpen = openContextPanels[task.id];

    let html = `
      <div class="task-item ${done ? 'completed' : ''} ${locked ? 'locked' : ''}" data-task-id="${task.id}" data-task-title="${escapeAttr(task.title)}">
        <div class="task-row">
          <div class="task-checkbox">${done ? '✓' : ''}</div>
          <div class="task-content"><div class="task-text">${locked ? '<span class="lock-icon">🔒</span> ' : ''}${linkify(task.title)}</div></div>
          <span class="task-priority ${task.priority || 'medium'}">${PL[task.priority] || '中'}</span>
        </div>
        <div class="task-actions">
          <button class="mini-btn lock-btn ${locked ? 'active' : ''}" data-task-id="${task.id}">${locked ? '解锁' : '锁定'}</button>
          <button class="mini-btn delete-btn" data-task-id="${task.id}" data-task-title="${escapeAttr(task.title)}">删除</button>
          <button class="mini-btn context-btn" data-task-id="${task.id}" data-task-title="${escapeAttr(task.title)}">补充</button>
          <button class="mini-btn howto-btn" data-task-title="${escapeAttr(task.title)}">怎么做</button>
          <button class="mini-btn source-btn" data-task-id="${task.id}" data-task-title="${escapeAttr(task.title)}">依据</button>
        </div>
      </div>
    `;
    if (panelOpen) html += renderContextPanel(task.id, task.title);
    if (hasSubs) html += `<div class="sub-task-list">${expandedSubTasks[task.id].map(st2 => renderSubTaskItem(st2, task.id)).join('')}</div>`;
    return html;
  }

  function renderContextPanel(taskId, taskTitle) {
    const imgs = contextImages[taskId] || [];
    return `
      <div class="context-panel" data-panel-task-id="${taskId}">
        <div class="context-panel-header">
          <div class="context-panel-title">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            补充内容
          </div>
          <button class="context-panel-close" data-close-task-id="${taskId}">✕</button>
        </div>
        <textarea class="context-textarea" id="context-text-${taskId}" placeholder="粘贴网页内容、文档片段..."></textarea>
        <div class="context-images-preview" id="context-imgs-${taskId}">
          ${imgs.map((img, i) => `<div class="context-img-thumb"><img src="${img}" /><button class="context-img-remove" data-remove-task="${taskId}" data-remove-idx="${i}">✕</button></div>`).join('')}
        </div>
        <div class="context-panel-actions">
          <button class="context-upload-btn" data-upload-task-id="${taskId}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
            图片
          </button>
          <input type="file" class="context-file-input" id="context-file-${taskId}" accept="image/*" multiple style="display:none" />
          <button class="context-submit-btn" data-submit-task-id="${taskId}" data-submit-task-title="${escapeAttr(taskTitle)}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            拆解
          </button>
        </div>
        <div class="context-provider-hint">${imgs.length > 0 ? '含图片 → GPT-4o' : '纯文本 → DeepSeek'}</div>
      </div>
    `;
  }

  // ============================================================
  // Events
  // ============================================================

  function bindTaskEvents(container) {
    container.querySelectorAll('.task-checkbox').forEach(cb => {
      cb.addEventListener('click', (e) => {
        e.stopPropagation();
        const taskId = cb.closest('.task-item').dataset.taskId;
        if (completedTasks.has(taskId)) completedTasks.delete(taskId); else completedTasks.add(taskId);
        saveTaskState();
        renderTaskGroups(currentData.task_groups || []);
        updateProgress();
      });
    });

    container.querySelectorAll('.expand-btn').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); handleExpand(btn.dataset.taskId, btn.dataset.taskTitle, btn); });
    });

    container.querySelectorAll('.howto-btn').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); handleHowTo(btn.dataset.taskTitle); });
    });

    container.querySelectorAll('.source-btn').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); handleShowSource(btn.dataset.taskId, btn.dataset.taskTitle); });
    });

    container.querySelectorAll('.lock-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.taskId;
        if (lockedTasks.has(id)) lockedTasks.delete(id); else lockedTasks.add(id);
        saveTaskState();
        renderTaskGroups(currentData.task_groups || []);
      });
    });

    container.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.taskId;
        const title = btn.dataset.taskTitle;
        const isTop = btn.dataset.isTop === 'true';
        const groupId = btn.dataset.groupId;
        if (isTop && groupId) handleDeleteTopTask(id, groupId, title);
        else handleDeleteSubTask(id, title);
      });
    });

    container.querySelectorAll('.context-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openContextPanels[btn.dataset.taskId] = true;
        if (!contextImages[btn.dataset.taskId]) contextImages[btn.dataset.taskId] = [];
        renderTaskGroups(currentData.task_groups || []);
      });
    });

    container.querySelectorAll('.context-panel-close').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        delete openContextPanels[btn.dataset.closeTaskId];
        delete contextImages[btn.dataset.closeTaskId];
        renderTaskGroups(currentData.task_groups || []);
      });
    });

    container.querySelectorAll('.context-upload-btn').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); document.getElementById(`context-file-${btn.dataset.uploadTaskId}`)?.click(); });
    });

    container.querySelectorAll('.context-file-input').forEach(input => {
      input.addEventListener('change', () => { handleImageUpload(input.id.replace('context-file-', ''), input.files); });
    });

    container.querySelectorAll('.context-img-remove').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tid = btn.dataset.removeTask;
        if (contextImages[tid]) { contextImages[tid].splice(parseInt(btn.dataset.removeIdx), 1); renderTaskGroups(currentData.task_groups || []); }
      });
    });

    container.querySelectorAll('.context-submit-btn').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); handleContextExpand(btn.dataset.submitTaskId, btn.dataset.submitTaskTitle, btn); });
    });

    container.querySelectorAll('.add-single-todo-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const task = findTaskById(btn.dataset.taskId);
        if (task) { addTaskToTodo(task); btn.textContent = '✓'; setTimeout(() => { btn.textContent = '+待办'; }, 1500); }
      });
    });
  }

  // ============================================================
  // Delete
  // ============================================================

  function handleDeleteTopTask(taskId, groupId, title) {
    pushUndo(`已删除「${title}」`);
    for (const g of currentData.task_groups) {
      if (g.id === groupId) {
        const idx = g.tasks.findIndex(t => t.id === taskId);
        if (idx !== -1) { completedTasks.delete(taskId); lockedTasks.delete(taskId); delete expandedSubTasks[taskId]; g.tasks.splice(idx, 1); }
        break;
      }
    }
    saveAll(); renderTaskGroups(currentData.task_groups || []); updateProgress();
  }

  function handleDeleteSubTask(taskId, title) {
    pushUndo(`已删除「${title}」`);
    for (const pid of Object.keys(expandedSubTasks)) {
      const subs = expandedSubTasks[pid];
      const idx = subs.findIndex(s => s.id === taskId);
      if (idx !== -1) {
        completedTasks.delete(taskId); lockedTasks.delete(taskId); delete expandedSubTasks[taskId]; subs.splice(idx, 1);
        reindexSubs(pid);
        saveAll(); renderTaskGroups(currentData.task_groups || []); updateProgress();
        return;
      }
    }
  }

  function reindexSubs(parentId) {
    (expandedSubTasks[parentId] || []).forEach((s, i) => {
      const oldId = s.id;
      const newId = `${parentId}_sub_${i}`;
      if (oldId !== newId) {
        if (completedTasks.has(oldId)) { completedTasks.delete(oldId); completedTasks.add(newId); }
        if (lockedTasks.has(oldId)) { lockedTasks.delete(oldId); lockedTasks.add(newId); }
        s.id = newId;
      }
    });
  }

  // ============================================================
  // Image & Context Expand
  // ============================================================

  function handleImageUpload(taskId, files) {
    if (!contextImages[taskId]) contextImages[taskId] = [];
    const readers = [];
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      readers.push(new Promise(r => { const fr = new FileReader(); fr.onload = (e) => r(e.target.result); fr.readAsDataURL(f); }));
    }
    Promise.all(readers).then(res => { contextImages[taskId].push(...res); renderTaskGroups(currentData.task_groups || []); });
  }

  async function handleContextExpand(taskId, taskTitle, btnEl) {
    const text = document.getElementById(`context-text-${taskId}`)?.value?.trim() || '';
    const images = contextImages[taskId] || [];
    if (!text && !images.length) return showError('请输入补充内容或上传图片');
    const hasImg = images.length > 0;
    if (hasImg && !openaiKeyInput.value.trim()) return showError('含图片需要 OpenAI Key');
    if (!hasImg && !deepseekKeyInput.value.trim()) return showError('请填写 DeepSeek Key');

    btnEl.disabled = true; btnEl.textContent = '拆解中...';
    const indicator = document.getElementById(`expand-loading-${taskId}`);
    if (indicator) indicator.style.display = 'flex';
    try {
      const res = await fetch('/api/context-expand', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskTitle, text, images: hasImg ? images : undefined, deepseekKey: deepseekKeyInput.value.trim(), openaiKey: openaiKeyInput.value.trim(), existingSteps: buildExistingSteps(taskId) })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '拆解失败');
      applySubTaskResult(taskId, json.data.sub_tasks);
      delete openContextPanels[taskId]; delete contextImages[taskId];
      renderTaskGroups(currentData.task_groups || []); updateProgress();
    } catch (err) { showError(err.message); btnEl.disabled = false; btnEl.textContent = '拆解'; }
    finally { if (indicator) indicator.style.display = 'none'; }
  }

  // ============================================================
  // Progress
  // ============================================================

  function getAllTasksInGroup(group) {
    const ids = [];
    (group.tasks || []).forEach(t => { ids.push(t.id); collectSubIds(t.id, ids); });
    return ids;
  }
  function collectSubIds(taskId, ids) {
    if (expandedSubTasks[taskId]) expandedSubTasks[taskId].forEach(st => { ids.push(st.id); collectSubIds(st.id, ids); });
  }
  function updateProgress() {
    let total = 0, done = 0;
    (currentData?.task_groups || []).forEach(g => { getAllTasksInGroup(g).forEach(id => { total++; if (completedTasks.has(id)) done++; }); });
    progressText.textContent = `${done} / ${total} 已完成`;
    progressFill.style.width = total > 0 ? `${(done / total) * 100}%` : '0%';
  }

  // ---- Reset ----
  resetBtn.addEventListener('click', () => {
    resultsSection.style.display = 'none';
    currentData = null; completedTasks = new Set(); lockedTasks = new Set(); expandedSubTasks = {}; undoStack = [];
    localStorage.removeItem(SK_DATA); localStorage.removeItem(SK_TASKS); localStorage.removeItem(SK_LOCKED); localStorage.removeItem(SK_SUBTASKS);
    textInput.focus();
  });

  // ---- Export ----
  exportBtn.addEventListener('click', () => {
    if (!currentData) return;
    let md = `# Neiled.AI 任务拆解报告\n\n## 概要\n${currentData.summary}\n\n## 核心需求\n`;
    (currentData.core_requirements || []).forEach((r, i) => { md += `### ${i + 1}. ${r.title}\n${r.description}\n\n`; });
    md += `## 任务清单\n`;
    (currentData.task_groups || []).forEach(g => {
      md += `### ${g.title}\n`;
      (g.tasks || []).forEach(t => {
        md += `- [${completedTasks.has(t.id) ? 'x' : ' '}] ${t.title} [${PL[t.priority] || '中'}]\n`;
        if (expandedSubTasks[t.id]) expandedSubTasks[t.id].forEach(st => { md += `  - [${completedTasks.has(st.id) ? 'x' : ' '}] ${st.title}\n`; });
      });
      md += '\n';
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `neiled-tasks-${new Date().toISOString().slice(0, 10)}.md`; a.click();
    URL.revokeObjectURL(url);
  });

  // ---- Helpers ----
  function escapeHtml(str) { const d = document.createElement('div'); d.textContent = str || ''; return d.innerHTML; }
  function escapeAttr(str) { return (str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function linkify(str) {
    const escaped = escapeHtml(str);
    return escaped.replace(
      /(https?:\/\/[^\s<>&"']+)/g,
      '<a href="$1" target="_blank" rel="noopener" class="task-link">$1</a>'
    );
  }

  // ============================================================
  // Tab Switching
  // ============================================================

  const sidebar = document.getElementById('sidebar');
  const panes = { analyze: document.getElementById('analyzePane'), todo: document.getElementById('todoPane'), settings: document.getElementById('settingsPane') };

  sidebar.addEventListener('click', (e) => {
    const tab = e.target.closest('.sidebar-tab');
    if (!tab) return;
    const target = tab.dataset.tab;
    sidebar.querySelectorAll('.sidebar-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === target));
    Object.entries(panes).forEach(([k, p]) => { if (p) p.classList.toggle('active', k === target); });
    if (target === 'todo') renderTodo();
  });

  // ============================================================
  // Todo List — Eisenhower Matrix with numbered groups
  // ============================================================

  const SK_TODO = 'neiled_todo';
  const SK_TODO_DONE = 'neiled_todo_done';
  const todoContent = document.getElementById('todoContent');
  const todoEmpty = document.getElementById('todoEmpty');
  const todoActions = document.getElementById('todoActions');
  const todoBadge = document.getElementById('todoBadge');

  const QUADRANTS = [
    { id: 'q1', label: '重要且紧急', color: '#ff6b6b', icon: '🔴' },
    { id: 'q2', label: '重要不紧急', color: '#fdcb6e', icon: '🟡' },
    { id: 'q3', label: '紧急不重要', color: '#4a9eff', icon: '🔵' },
    { id: 'q4', label: '不重要不紧急', color: '#666', icon: '⚪' },
  ];

  const KEYCAP = ['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟'];
  function keycap(n) { return n >= 1 && n <= 10 ? KEYCAP[n - 1] : `${n}.`; }

  let todoGroups = [];
  let todoDone = new Set();

  function loadTodo() {
    try {
      const d = localStorage.getItem(SK_TODO);
      if (d) todoGroups = JSON.parse(d);
      todoGroups.forEach(g => { if (!g.quadrant) g.quadrant = 'q1'; });
      const td = localStorage.getItem(SK_TODO_DONE);
      if (td) todoDone = new Set(JSON.parse(td));
    } catch {}
    updateTodoBadge();
  }

  function saveTodo() {
    localStorage.setItem(SK_TODO, JSON.stringify(todoGroups));
    localStorage.setItem(SK_TODO_DONE, JSON.stringify([...todoDone]));
    updateTodoBadge();
  }

  function updateTodoBadge() {
    let count = 0;
    todoGroups.forEach(g => (g.tasks || []).forEach(t => { if (!todoDone.has(t.id)) count++; }));
    if (count > 0) { todoBadge.textContent = count; todoBadge.style.display = 'flex'; }
    else { todoBadge.style.display = 'none'; }
  }

  function makeAnalysisSnapshot() {
    if (!currentData) return null;
    return {
      data: JSON.parse(JSON.stringify(currentData)),
      inputText: textInput.value,
      expandedSubTasks: JSON.parse(JSON.stringify(expandedSubTasks)),
      completedTasks: [...completedTasks],
      lockedTasks: [...lockedTasks],
    };
  }

  function addGroupToTodo(group, quadrant) {
    const gid = `todo_g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const tasks = (group.tasks || []).map((t, i) => ({
      id: `${gid}_t_${i}`, title: t.title, priority: t.priority, source: t.source || ''
    }));
    const q = quadrant || (group.tasks?.[0]?.priority === 'high' ? 'q1' : 'q2');
    todoGroups.push({ id: gid, title: group.title, tasks, quadrant: q, snapshot: makeAnalysisSnapshot() });
    saveTodo();
  }

  function addTaskToTodo(task, quadrant) {
    let misc = todoGroups.find(g => g.id === '__misc__');
    if (!misc) { misc = { id: '__misc__', title: '未分组任务', tasks: [], quadrant: quadrant || 'q2', snapshot: makeAnalysisSnapshot() }; todoGroups.push(misc); }
    const tid = `todo_misc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    misc.tasks.push({ id: tid, title: task.title, priority: task.priority, source: task.source || '' });
    saveTodo();
  }

  function groupsInQuadrant(qid) {
    return todoGroups.filter(g => (g.quadrant || 'q1') === qid);
  }

  function moveGroup(groupId, direction) {
    const group = todoGroups.find(g => g.id === groupId);
    if (!group) return;
    const qGroups = groupsInQuadrant(group.quadrant);
    const qIdx = qGroups.findIndex(g => g.id === groupId);
    const targetIdx = qIdx + direction;
    if (targetIdx < 0 || targetIdx >= qGroups.length) return;
    const gi1 = todoGroups.indexOf(qGroups[qIdx]);
    const gi2 = todoGroups.indexOf(qGroups[targetIdx]);
    [todoGroups[gi1], todoGroups[gi2]] = [todoGroups[gi2], todoGroups[gi1]];
    saveTodo(); renderTodo();
  }

  function moveTask(groupId, taskIdx, direction) {
    const group = todoGroups.find(g => g.id === groupId);
    if (!group) return;
    const target = taskIdx + direction;
    if (target < 0 || target >= group.tasks.length) return;
    [group.tasks[taskIdx], group.tasks[target]] = [group.tasks[target], group.tasks[taskIdx]];
    saveTodo(); renderTodo();
  }

  function changeQuadrant(groupId, newQ) {
    const group = todoGroups.find(g => g.id === groupId);
    if (group) { group.quadrant = newQ; saveTodo(); renderTodo(); }
  }

  function switchTab(tabId) {
    sidebar.querySelectorAll('.sidebar-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tabId));
    Object.entries(panes).forEach(([k, p]) => { if (p) p.classList.toggle('active', k === tabId); });
  }

  function loadHistory(groupId) {
    const group = todoGroups.find(g => g.id === groupId);
    if (!group?.snapshot) return;
    const s = group.snapshot;
    currentData = s.data;
    textInput.value = s.inputText || '';
    charCount.textContent = `${textInput.value.length} 字`;
    expandedSubTasks = s.expandedSubTasks || {};
    completedTasks = new Set(s.completedTasks || []);
    lockedTasks = new Set(s.lockedTasks || []);
    saveAll();
    renderResults(currentData);
    switchTab('analyze');
  }

  // ---- Render Todo ----

  function renderTodo() {
    const hasAny = todoGroups.length > 0;
    todoEmpty.style.display = hasAny ? 'none' : 'block';
    todoActions.style.display = hasAny ? 'flex' : 'none';
    todoContent.innerHTML = '';

    QUADRANTS.forEach(q => {
      const groups = groupsInQuadrant(q.id);
      const section = document.createElement('div');
      section.className = 'quadrant-section';
      section.dataset.qid = q.id;

      const taskCount = groups.reduce((s, g) => s + g.tasks.length, 0);
      const doneCount = groups.reduce((s, g) => s + g.tasks.filter(t => todoDone.has(t.id)).length, 0);

      section.innerHTML = `
        <div class="quadrant-header" style="--q-color:${q.color}">
          <span class="quadrant-dot" style="background:${q.color}"></span>
          <span class="quadrant-label">${q.label}</span>
          <span class="quadrant-count">${doneCount}/${taskCount}</span>
          <span class="quadrant-chevron">▼</span>
        </div>
        <div class="quadrant-body"></div>
      `;

      section.querySelector('.quadrant-header').addEventListener('click', () => section.classList.toggle('collapsed'));

      const body = section.querySelector('.quadrant-body');
      body.dataset.qid = q.id;

      if (!groups.length) {
        body.innerHTML = '<div class="quadrant-empty">拖入或添加任务到此象限</div>';
      } else {
        groups.forEach((group, idx) => {
          body.appendChild(buildTodoGroupEl(group, idx, groups.length, q));
        });
      }

      // Drop zone
      body.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        body.classList.add('drag-over');
        const afterEl = getDragAfterElement(body, e.clientY);
        let indicator = body.querySelector('.drop-indicator');
        if (!indicator) { indicator = document.createElement('div'); indicator.className = 'drop-indicator'; }
        if (afterEl) body.insertBefore(indicator, afterEl);
        else body.appendChild(indicator);
      });

      body.addEventListener('dragleave', (e) => {
        if (!body.contains(e.relatedTarget)) {
          body.classList.remove('drag-over');
          body.querySelector('.drop-indicator')?.remove();
        }
      });

      body.addEventListener('drop', (e) => {
        e.preventDefault();
        body.classList.remove('drag-over');
        body.querySelector('.drop-indicator')?.remove();
        const groupId = e.dataTransfer.getData('text/plain');
        if (!groupId) return;
        const group = todoGroups.find(g => g.id === groupId);
        if (!group) return;
        group.quadrant = q.id;
        const globalIdx = todoGroups.indexOf(group);
        todoGroups.splice(globalIdx, 1);
        const afterEl = getDragAfterElement(body, e.clientY);
        if (afterEl) {
          const afterId = afterEl.dataset.groupId;
          const afterIdx = todoGroups.findIndex(g => g.id === afterId);
          todoGroups.splice(afterIdx, 0, group);
        } else {
          todoGroups.push(group);
        }
        saveTodo(); renderTodo();
      });

      todoContent.appendChild(section);
    });

    updateTodoProgress();
  }

  function buildTodoGroupEl(group, idx, total, quadrant) {
    const el = document.createElement('div');
    el.className = 'task-group todo-group';
    el.draggable = true;
    el.dataset.groupId = group.id;
    const tasksDone = group.tasks.filter(t => todoDone.has(t.id)).length;
    const num = idx + 1;

    el.innerHTML = `
      <div class="task-group-header todo-group-header-stacked">
        <div class="todo-group-top-row">
          <div class="task-group-title">
            <span class="todo-num">${keycap(num)}</span>
            ${escapeHtml(group.title)}
          </div>
          <span class="task-group-chevron">▼</span>
        </div>
        <div class="todo-group-actions-row">
          <span class="group-progress">${tasksDone}/${group.tasks.length}</span>
          <button class="group-action-btn reorder-btn" ${idx === 0 ? 'disabled' : ''} data-gid="${group.id}" data-dir="-1" title="上移">▲</button>
          <button class="group-action-btn reorder-btn" ${idx === total - 1 ? 'disabled' : ''} data-gid="${group.id}" data-dir="1" title="下移">▼</button>
          <div class="q-selector">
            ${QUADRANTS.map(qo => `<button class="q-dot${qo.id === quadrant.id ? ' active' : ''}" data-gid="${group.id}" data-q="${qo.id}" title="${qo.label}" style="--dot-color:${qo.color}"></button>`).join('')}
          </div>
          ${group.snapshot ? `<button class="group-action-btn todo-history-btn" data-gid="${group.id}" title="回到分析">📜</button>` : ''}
          <button class="group-action-btn group-delete-btn" data-gid="${group.id}">删除</button>
        </div>
      </div>
      <div class="task-list">
        ${group.tasks.map((t, ti) => {
          const isDone = todoDone.has(t.id);
          return `<div class="task-item ${isDone ? 'completed' : ''}" data-todo-id="${t.id}" data-gid="${group.id}" data-ti="${ti}">
            <div class="task-row">
              <div class="task-checkbox todo-check">${isDone ? '✓' : ''}</div>
              <div class="task-content"><div class="task-text">${linkify(t.title)}</div></div>
              <span class="task-priority ${t.priority || 'medium'}">${PL[t.priority] || '中'}</span>
            </div>
            <div class="task-actions">
              <button class="mini-btn task-reorder-btn" ${ti === 0 ? 'disabled' : ''} data-gid="${group.id}" data-ti="${ti}" data-dir="-1">▲</button>
              <button class="mini-btn task-reorder-btn" ${ti === group.tasks.length - 1 ? 'disabled' : ''} data-gid="${group.id}" data-ti="${ti}" data-dir="1">▼</button>
              <button class="mini-btn todo-del-btn" data-gid="${group.id}" data-ti="${ti}">删除</button>
              ${t.source ? `<button class="mini-btn todo-source-btn" data-todo-id="${t.id}">依据</button>` : ''}
            </div>
          </div>`;
        }).join('')}
      </div>
    `;

    // Header collapse
    el.querySelector('.task-group-header').addEventListener('click', () => el.classList.toggle('collapsed'));

    // Group reorder
    el.querySelectorAll('.reorder-btn').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); moveGroup(btn.dataset.gid, parseInt(btn.dataset.dir)); });
    });

    // Quadrant change
    el.querySelectorAll('.q-dot').forEach(dot => {
      dot.addEventListener('click', (e) => { e.stopPropagation(); changeQuadrant(dot.dataset.gid, dot.dataset.q); });
    });

    // History
    el.querySelector('.todo-history-btn')?.addEventListener('click', (e) => { e.stopPropagation(); loadHistory(group.id); });

    // Delete group
    el.querySelector('.group-delete-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const gi = todoGroups.findIndex(g => g.id === group.id);
      if (gi !== -1) todoGroups.splice(gi, 1);
      saveTodo(); renderTodo();
    });

    // Task checkboxes
    el.querySelectorAll('.todo-check').forEach(cb => {
      cb.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = cb.closest('.task-item').dataset.todoId;
        if (todoDone.has(id)) todoDone.delete(id); else todoDone.add(id);
        saveTodo(); renderTodo();
      });
    });

    // Task reorder
    el.querySelectorAll('.task-reorder-btn').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); moveTask(btn.dataset.gid, parseInt(btn.dataset.ti), parseInt(btn.dataset.dir)); });
    });

    // Task delete
    el.querySelectorAll('.todo-del-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const g = todoGroups.find(gg => gg.id === btn.dataset.gid);
        if (!g) return;
        const ti = parseInt(btn.dataset.ti);
        const removed = g.tasks.splice(ti, 1);
        if (removed?.[0]) todoDone.delete(removed[0].id);
        if (g.tasks.length === 0) { const gi = todoGroups.indexOf(g); if (gi !== -1) todoGroups.splice(gi, 1); }
        saveTodo(); renderTodo();
      });
    });

    // Source
    el.querySelectorAll('.todo-source-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const task = todoGroups.flatMap(g => g.tasks).find(t => t.id === btn.dataset.todoId);
        if (task) handleShowSource(null, task.title, task.source);
      });
    });

    // Drag start/end
    el.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', group.id);
      e.dataTransfer.effectAllowed = 'move';
      requestAnimationFrame(() => el.classList.add('dragging'));
    });
    el.addEventListener('dragend', () => {
      el.classList.remove('dragging');
      document.querySelectorAll('.quadrant-body.drag-over').forEach(b => b.classList.remove('drag-over'));
      document.querySelectorAll('.drop-indicator').forEach(d => d.remove());
    });

    return el;
  }

  function updateTodoProgress() {
    const el = document.getElementById('todoProgressText');
    const fill = document.getElementById('todoProgressFill');
    let total = 0, done = 0;
    todoGroups.forEach(g => g.tasks.forEach(t => { total++; if (todoDone.has(t.id)) done++; }));
    el.textContent = `${done} / ${total}`;
    fill.style.width = total > 0 ? `${(done / total) * 100}%` : '0%';
  }

  // ---- Drag helper ----
  function getDragAfterElement(container, y) {
    const els = [...container.querySelectorAll('.todo-group:not(.dragging)')];
    return els.reduce((closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) return { offset, element: child };
      return closest;
    }, { offset: Number.NEGATIVE_INFINITY }).element;
  }

  // ---- Manual Add Task ----
  const todoAddInput = document.getElementById('todoAddInput');
  const todoAddBtn = document.getElementById('todoAddBtn');
  const todoAddQSelector = document.getElementById('todoAddQSelector');
  let manualAddQuadrant = 'q1';

  todoAddQSelector?.addEventListener('click', (e) => {
    const dot = e.target.closest('.q-dot');
    if (!dot) return;
    manualAddQuadrant = dot.dataset.q;
    todoAddQSelector.querySelectorAll('.q-dot').forEach(d => d.classList.toggle('active', d.dataset.q === manualAddQuadrant));
  });

  function addManualTask() {
    const title = todoAddInput.value.trim();
    if (!title) return;
    const gid = `todo_m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const tid = `${gid}_t_0`;
    todoGroups.push({ id: gid, title, tasks: [{ id: tid, title, priority: 'medium', source: '' }], quadrant: manualAddQuadrant, snapshot: null });
    todoAddInput.value = '';
    saveTodo(); renderTodo();
  }

  todoAddBtn?.addEventListener('click', addManualTask);
  todoAddInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') addManualTask(); });

  // "全部加入待办" button
  document.getElementById('addAllToTodoBtn')?.addEventListener('click', () => {
    if (!currentData?.task_groups?.length) return;
    currentData.task_groups.forEach(g => addGroupToTodo(g));
    showUndoToast(`已添加 ${currentData.task_groups.length} 个任务组到待办`);
  });

  // "清除已完成" button
  document.getElementById('clearDoneTodoBtn')?.addEventListener('click', () => {
    todoGroups.forEach(g => { g.tasks = g.tasks.filter(t => !todoDone.has(t.id)); });
    todoGroups = todoGroups.filter(g => g.tasks.length > 0);
    todoDone = new Set();
    saveTodo(); renderTodo();
  });

  // Export todo
  document.getElementById('exportTodoBtn')?.addEventListener('click', () => {
    let md = `# 待办清单\n\n`;
    QUADRANTS.forEach(q => {
      const groups = groupsInQuadrant(q.id);
      if (!groups.length) return;
      md += `## ${q.icon} ${q.label}\n\n`;
      groups.forEach((g, i) => {
        md += `### ${keycap(i + 1)} ${g.title}\n`;
        g.tasks.forEach(t => { md += `- [${todoDone.has(t.id) ? 'x' : ' '}] ${t.title}\n`; });
        md += '\n';
      });
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `todo-${new Date().toISOString().slice(0, 10)}.md`; a.click();
    URL.revokeObjectURL(url);
  });

  // ---- Electron mode ----
  if (window.electronAPI || new URLSearchParams(window.location.search).has('electron')) {
    document.body.classList.add('electron-mode');
    document.getElementById('electronHideBtn')?.addEventListener('click', () => window.electronAPI?.hidePanel());
    document.getElementById('electronQuitBtn')?.addEventListener('click', () => window.electronAPI?.quitApp());
    document.getElementById('electronFullscreenBtn')?.addEventListener('click', () => window.electronAPI?.toggleFullscreen());

    if (window.electronAPI?.onFullscreenChanged) {
      window.electronAPI.onFullscreenChanged((isFull) => {
        document.body.classList.toggle('electron-fullscreen', isFull);
        const icon = document.getElementById('fullscreenIcon');
        if (icon) {
          icon.innerHTML = isFull
            ? '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>'
            : '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>';
        }
        document.getElementById('electronHideBtn').style.display = isFull ? 'none' : '';
      });
    }
  }

  // ---- Boot ----
  loadSavedState();
  loadTodo();
})();
