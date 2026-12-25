(() => {
  const STORAGE_KEY = 'pedagoplan_mobile_state_v1';

  const APC_PHASES = {
    ar: [
      { key: 'contexte', nom: '1. السياق (Le Contexte)', ratio: 0.12 },
      { key: 'destabilisation', nom: '2. الزعزعة (La Déstabilisation)', ratio: 0.13 },
      { key: 'construction', nom: '3. البناء (La Construction)', ratio: 0.40 },
      { key: 'integration', nom: '4. الإدماج (L’Intégration)', ratio: 0.22 },
      { key: 'transfert', nom: '5. النقل (Le Transfert)', ratio: 0.13 }
    ],
    fr: [
      { key: 'contexte', nom: '1. Le Contexte', ratio: 0.12 },
      { key: 'destabilisation', nom: '2. La Déstabilisation', ratio: 0.13 },
      { key: 'construction', nom: '3. La Construction', ratio: 0.40 },
      { key: 'integration', nom: '4. L’Intégration', ratio: 0.22 },
      { key: 'transfert', nom: '5. Le Transfert', ratio: 0.13 }
    ],
    en: [
      { key: 'contexte', nom: '1. Context', ratio: 0.12 },
      { key: 'destabilisation', nom: '2. Destabilization', ratio: 0.13 },
      { key: 'construction', nom: '3. Construction', ratio: 0.40 },
      { key: 'integration', nom: '4. Integration', ratio: 0.22 },
      { key: 'transfert', nom: '5. Transfer', ratio: 0.13 }
    ]
  };

  function defaultState() {
    return {
      settings: {
        teacherName: 'أستاذ التكوين المهني',
        geminiApiKey: '',
        geminiModel: 'gemini-2.5-flash',
        defaultLang: 'ar'
      },
      programmes: [
        {
          id: 'p1',
          titre: 'Installation sanitaire',
          specialite: 'Installation sanitaire',
          branche: 'BTP',
          niveau: 'CFPS',
          modules: [
            {
              id: 'm1',
              code: 'MQ.1',
              titre: "Systèmes de distribution d'eau froide et d'eau chaude sanitaire",
              volumeHoraire: 112,
              lessons: [
                { id: 'l1', code: 'L01', titre: 'Les outils de mesure et de traçage', nature: 'pratique', heures: 4, content: '' },
                { id: 'l2', code: 'L02', titre: 'Assemblage de tubes en Polypropylène (PPR)', nature: 'pratique', heures: 6, content: '' }
              ]
            }
          ]
        }
      ],
      sessions: [
        {
          id: 's1',
          programmeId: 'p1',
          moduleId: 'm1',
          lessonId: 'l1',
          date: new Date().toISOString().slice(0, 10),
          heureDebut: '08:00',
          dureeMinutes: 120,
          statut: 'planifiee',
          note: ''
        }
      ],
      scenarios: {}
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return { ...defaultState(), ...parsed, settings: { ...defaultState().settings, ...(parsed.settings || {}) } };
    } catch {
      return defaultState();
    }
  }

  let state = loadState();
  let currentView = 'dashboard';
  let activeScenarioSessionId = null;

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function toast(msg, type = 'info') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
  }

  function openModal(title, html) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = html;
    document.getElementById('modalBackdrop').classList.add('open');
  }

  function closeModal() {
    document.getElementById('modalBackdrop').classList.remove('open');
  }

  function findLesson(lessonId) {
    for (const p of state.programmes) {
      for (const m of p.modules) {
        const l = m.lessons.find((x) => x.id === lessonId);
        if (l) return { prog: p, mod: m, lesson: l };
      }
    }
    return null;
  }

  function allLessonsFlat() {
    const out = [];
    for (const p of state.programmes) {
      for (const m of p.modules) {
        for (const l of m.lessons) {
          out.push({ prog: p, mod: m, lesson: l });
        }
      }
    }
    return out;
  }

  function updateNetworkIndicator() {
    const dot = document.getElementById('netDot');
    const lbl = document.getElementById('netLabel');
    if (navigator.onLine) {
      dot.classList.remove('offline');
      lbl.textContent = 'متصل';
    } else {
      dot.classList.add('offline');
      lbl.textContent = 'دون إنترنت';
    }
  }

  async function callGemini(prompt) {
    const key = (state.settings.geminiApiKey || '').trim();
    if (!key) throw new Error('يرجى إدخال مفتاح Gemini API في تبويب الإعدادات أولاً.');
    if (!navigator.onLine) throw new Error('لا يوجد اتصال بالإنترنت. جميع الوظائف المحلية ما زالت تعمل.');

    const model = (state.settings.geminiModel || 'gemini-2.5-flash').trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4 }
      })
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(`فشل الاتصال بـ Gemini (${resp.status}). ${txt.slice(0, 120)}`);
    }
    const json = await resp.json();
    const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim();
    if (!text) throw new Error('لم يُرجع الذكاء الاصطناعي محتوى.');
    return text;
  }

  function buildApcPhases(totalMinutes, lang = 'ar') {
    const defs = APC_PHASES[lang] || APC_PHASES.ar;
    let allocated = 0;
    return defs.map((d, i) => {
      const mins = i === defs.length - 1
        ? Math.max(5, totalMinutes - allocated)
        : Math.max(5, Math.round((totalMinutes * d.ratio) / 5) * 5);
      allocated += mins;
      return {
        key: d.key,
        nom: d.nom,
        dureeMinutes: mins,
        activiteFormateur: '',
        activiteStagiaire: '',
        moyens: '',
        evaluation: ''
      };
    });
  }

  function renderDashboard(app) {
    const modsCount = state.programmes.reduce((s, p) => s + p.modules.length, 0);
    const lessonsCount = allLessonsFlat().length;
    const totalSessions = state.sessions.length;
    const doneSessions = state.sessions.filter((s) => s.statut === 'realisee').length;
    const pct = totalSessions ? Math.round((doneSessions / totalSessions) * 100) : 0;
    const next = [...state.sessions].filter((s) => s.statut !== 'realisee').sort((a, b) => (a.date || '').localeCompare(b.date || ''))[0];
    const nextInfo = next ? findLesson(next.lessonId) : null;

    app.innerHTML = `
      <h1 class="page-title">مرحباً، ${esc(state.settings.teacherName)}</h1>
      <p class="page-sub">ملخص سريع لبرنامجك التكويني (تعمل البيانات محلياً دون إنترنت)</p>

      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">البرامج</div><div class="kpi-val">${state.programmes.length}</div></div>
        <div class="kpi"><div class="kpi-label">المقاييس</div><div class="kpi-val cyan">${modsCount}</div></div>
        <div class="kpi"><div class="kpi-label">الدروس</div><div class="kpi-val">${lessonsCount}</div></div>
        <div class="kpi"><div class="kpi-label">نسبة الإنجاز</div><div class="kpi-val green">${pct}%</div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>تقدّم تنفيذ الحصص</h3>
          <span class="badge success">${doneSessions} / ${totalSessions}</span>
        </div>
        <div class="progress"><span style="width:${pct}%"></span></div>
      </div>

      <div class="card">
        <div class="card-header"><h3>الحصة القادمة</h3></div>
        ${next && nextInfo ? `
          <div class="list-item-title">${esc(nextInfo.lesson.titre)}</div>
          <div class="list-item-meta">${esc(nextInfo.mod.code)} — ${esc(nextInfo.mod.titre)}</div>
          <div class="list-item-meta">📅 ${esc(next.date)} | ⏰ ${esc(next.heureDebut)} (${next.dureeMinutes} د)</div>
          <div class="btn-row">
            <button class="btn btn-primary btn-sm" id="dashOpenScen">السيناريو البيداغوجي</button>
            <button class="btn btn-accent btn-sm" id="dashOpenContent">محتوى الدرس</button>
          </div>
        ` : '<div class="empty">لا توجد حصص قادمة مبرمجة.</div>'}
      </div>

      <div class="card">
        <div class="card-header"><h3>وصول سريع</h3></div>
        <div class="btn-row">
          <button class="btn btn-secondary btn-sm" data-go="programmes">+ برنامج / درس</button>
          <button class="btn btn-secondary btn-sm" data-go="planning">+ برمجة حصة</button>
          <button class="btn btn-secondary btn-sm" data-go="settings">نسخ احتياطي</button>
        </div>
      </div>
    `;

    if (next && nextInfo) {
      document.getElementById('dashOpenScen').onclick = () => {
        activeScenarioSessionId = next.id;
        navigate('scenarios');
      };
      document.getElementById('dashOpenContent').onclick = () => openLessonContentModal(next.lessonId);
    }
    app.querySelectorAll('[data-go]').forEach((b) => {
      b.onclick = () => navigate(b.dataset.go);
    });
  }

  function renderProgrammes(app) {
    app.innerHTML = `
      <div class="card-header" style="margin-bottom:10px;">
        <div>
          <h1 class="page-title">البرامج والمقاييس</h1>
          <p class="page-sub" style="margin:0;">إدارة التخصصات والمقاييس والدروس محلياً</p>
        </div>
        <button class="btn btn-primary btn-sm" id="btnNewProg">+ برنامج</button>
      </div>

      ${state.programmes.length ? state.programmes.map((p) => `
        <div class="card">
          <div class="card-header">
            <h3>${esc(p.titre)}</h3>
            <span class="badge">${esc([p.branche, p.niveau].filter(Boolean).join(' • ') || 'عام')}</span>
          </div>
          <div class="list-item-meta" style="margin-bottom:8px;">التخصص: ${esc(p.specialite || '—')}</div>
          ${p.modules.map((m) => `
            <div class="list-item">
              <div class="list-item-top">
                <div>
                  <div class="list-item-title">${esc(m.code)} — ${esc(m.titre)}</div>
                  <div class="list-item-meta">${m.volumeHoraire || 0} ساعة • ${m.lessons.length} درس</div>
                </div>
                <button class="btn btn-secondary btn-sm" data-add-lesson="${esc(m.id)}" data-prog="${esc(p.id)}">+ درس</button>
              </div>
              <div style="margin-top:8px;">
                ${m.lessons.map((l) => `
                  <div class="list-item" style="background:#fff;margin-bottom:6px;">
                    <div class="list-item-top">
                      <div>
                        <div class="list-item-title">${esc(l.code)} — ${esc(l.titre)}</div>
                        <div class="list-item-meta">${esc(l.nature)} • ${l.heures || 0} سا ${l.content ? '• <span class="badge success">محتوى محفوظ</span>' : ''}</div>
                      </div>
                      <button class="btn btn-accent btn-sm" data-content="${esc(l.id)}">المحتوى</button>
                    </div>
                  </div>
                `).join('') || '<div class="empty">لا توجد دروس بعد.</div>'}
              </div>
            </div>
          `).join('') || '<div class="empty">لا توجد مقاييس بعد.</div>'}
          <div class="btn-row">
            <button class="btn btn-secondary btn-sm" data-add-mod="${esc(p.id)}">+ مقياس</button>
            <button class="btn btn-danger btn-sm" data-del-prog="${esc(p.id)}">حذف البرنامج</button>
          </div>
        </div>
      `).join('') : '<div class="card empty">لا توجد برامج تكوينية بعد. اضغط «+ برنامج» للبدء.</div>'}
    `;

    document.getElementById('btnNewProg').onclick = () => {
      openModal('إضافة برنامج تكويني', `
        <form id="fProg">
          <label>عنوان البرنامج *</label><input name="titre" required placeholder="مثال: Installation sanitaire" />
          <label>التخصص</label><input name="specialite" placeholder="مثال: Installation sanitaire" />
          <div class="two-col">
            <div><label>الشعبة</label><input name="branche" placeholder="BTP" /></div>
            <div><label>المستوى</label><input name="niveau" placeholder="CFPS / BTS" /></div>
          </div>
          <div class="btn-row"><button type="submit" class="btn btn-primary">حفظ</button></div>
        </form>
      `);
      document.getElementById('fProg').onsubmit = (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        state.programmes.push({
          id: uid('p'),
          titre: fd.get('titre').trim(),
          specialite: fd.get('specialite').trim(),
          branche: fd.get('branche').trim(),
          niveau: fd.get('niveau').trim(),
          modules: []
        });
        saveState();
        closeModal();
        toast('تمت إضافة البرنامج.', 'success');
        render();
      };
    };

    app.querySelectorAll('[data-add-mod]').forEach((b) => {
      b.onclick = () => {
        const progId = b.dataset.addMod;
        openModal('إضافة مقياس', `
          <form id="fMod">
            <div class="two-col">
              <div><label>الرمز *</label><input name="code" required placeholder="MQ.1" /></div>
              <div><label>الحجم الساعي</label><input type="number" name="vh" value="102" min="1" /></div>
            </div>
            <label>اسم المقياس *</label><input name="titre" required />
            <div class="btn-row"><button type="submit" class="btn btn-primary">حفظ</button></div>
          </form>
        `);
        document.getElementById('fMod').onsubmit = (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const p = state.programmes.find((x) => x.id === progId);
          if (p) {
            p.modules.push({
              id: uid('m'),
              code: fd.get('code').trim(),
              titre: fd.get('titre').trim(),
              volumeHoraire: Number(fd.get('vh')) || 0,
              lessons: []
            });
            saveState();
          }
          closeModal();
          toast('تمت إضافة المقياس.', 'success');
          render();
        };
      };
    });

    app.querySelectorAll('[data-add-lesson]').forEach((b) => {
      b.onclick = () => {
        const { prog, addLesson } = b.dataset;
        openModal('إضافة درس', `
          <form id="fLesson">
            <div class="two-col">
              <div><label>الرمز</label><input name="code" placeholder="L03" /></div>
              <div><label>المدة (سا)</label><input type="number" step="0.5" name="heures" value="2" min="0.5" /></div>
            </div>
            <label>عنوان الدرس *</label><input name="titre" required />
            <label>طبيعة الدرس</label>
            <select name="nature">
              <option value="pratique">تطبيقي</option>
              <option value="theorique">نظري</option>
              <option value="mixte">مختلط</option>
              <option value="technique">تقني</option>
            </select>
            <div class="btn-row"><button type="submit" class="btn btn-primary">حفظ</button></div>
          </form>
        `);
        document.getElementById('fLesson').onsubmit = (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const p = state.programmes.find((x) => x.id === prog);
          const m = p?.modules.find((x) => x.id === addLesson);
          if (m) {
            m.lessons.push({
              id: uid('l'),
              code: fd.get('code').trim() || `L${String(m.lessons.length + 1).padStart(2, '0')}`,
              titre: fd.get('titre').trim(),
              nature: fd.get('nature'),
              heures: Number(fd.get('heures')) || 2,
              content: ''
            });
            saveState();
          }
          closeModal();
          toast('تمت إضافة الدرس.', 'success');
          render();
        };
      };
    });

    app.querySelectorAll('[data-content]').forEach((b) => {
      b.onclick = () => openLessonContentModal(b.dataset.content);
    });

    app.querySelectorAll('[data-del-prog]').forEach((b) => {
      b.onclick = () => {
        if (!confirm('هل تريد حذف هذا البرنامج ومقاييسه ودروسه؟')) return;
        state.programmes = state.programmes.filter((p) => p.id !== b.dataset.delProg);
        saveState();
        toast('تم حذف البرنامج.', 'warning');
        render();
      };
    });
  }

  function openLessonContentModal(lessonId) {
    const info = findLesson(lessonId);
    if (!info) return;
    const { mod, lesson } = info;
    openModal(`محتوى الدرس: ${lesson.titre}`, `
      <label>لغة المحتوى عند التوليد بالذكاء الاصطناعي</label>
      <select id="cntLangSel">
        <option value="ar" ${state.settings.defaultLang === 'ar' ? 'selected' : ''}>العربية</option>
        <option value="fr" ${state.settings.defaultLang === 'fr' ? 'selected' : ''}>Français</option>
        <option value="en" ${state.settings.defaultLang === 'en' ? 'selected' : ''}>English</option>
      </select>
      <label>محتوى الدرس التعليمي (قابل للتحرير والحفظ دون إنترنت)</label>
      <textarea id="cntEditor" style="min-height:220px;">${esc(lesson.content || '')}</textarea>
      <div class="btn-row">
        <button class="btn btn-primary btn-sm" id="btnSaveCnt">حفظ المحتوى</button>
        <button class="btn btn-accent btn-sm" id="btnGenCntAI">✨ توليد بـ Gemini AI</button>
      </div>
    `);
    document.getElementById('btnSaveCnt').onclick = () => {
      lesson.content = document.getElementById('cntEditor').value;
      saveState();
      toast('تم حفظ محتوى الدرس محلياً.', 'success');
      render();
    };
    document.getElementById('btnGenCntAI').onclick = async () => {
      const btn = document.getElementById('btnGenCntAI');
      const lang = document.getElementById('cntLangSel').value;
      const langName = lang === 'fr' ? 'French' : lang === 'en' ? 'English' : 'Arabic';
      btn.disabled = true;
      btn.textContent = 'جارٍ التوليد...';
      try {
        const prompt = `Write a complete, detailed vocational training lesson strictly in ${langName} (from title to references).\nModule: ${mod.code} - ${mod.titre}\nLesson: ${lesson.titre}\nNature: ${lesson.nature}\nInclude: 1) Objectives, 2) Detailed explanation of concepts, 3) Practical examples, 4) Exercise with model solution, 5) References. Do not include UI labels or placeholders.`;
        const txt = await callGemini(prompt);
        document.getElementById('cntEditor').value = txt;
        lesson.content = txt;
        saveState();
        toast('تم توليد وحفظ المحتوى التعليمي.', 'success');
      } catch (err) {
        toast(err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.textContent = '✨ توليد بـ Gemini AI';
      }
    };
  }

  function renderPlanning(app) {
    const flat = allLessonsFlat();
    const sorted = [...state.sessions].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    app.innerHTML = `
      <div class="card-header" style="margin-bottom:10px;">
        <div>
          <h1 class="page-title">التخطيط الزمني</h1>
          <p class="page-sub" style="margin:0;">متابعة الحصص وتسجيل الإنجاز محلياً</p>
        </div>
        <button class="btn btn-primary btn-sm" id="btnNewSess">+ حصة</button>
      </div>

      ${sorted.length ? sorted.map((s) => {
        const info = findLesson(s.lessonId);
        const stBadge = s.statut === 'realisee'
          ? '<span class="badge success">منفذة</span>'
          : s.statut === 'reportee'
            ? '<span class="badge warning">مؤجلة</span>'
            : '<span class="badge info">مبرمجة</span>';
        return `
          <div class="card">
            <div class="list-item-top">
              <div>
                <div class="list-item-title">${esc(info?.lesson?.titre || 'درس محذوف')}</div>
                <div class="list-item-meta">${esc(info?.mod?.code || '')} • 📅 ${esc(s.date)} • ⏰ ${esc(s.heureDebut)} (${s.dureeMinutes} د)</div>
              </div>
              ${stBadge}
            </div>
            <div class="btn-row">
              <button class="btn btn-secondary btn-sm" data-mark="${esc(s.id)}" data-st="realisee">✓ منفذة</button>
              <button class="btn btn-secondary btn-sm" data-mark="${esc(s.id)}" data-st="reportee">تأجيل</button>
              <button class="btn btn-primary btn-sm" data-scen="${esc(s.id)}">السيناريو</button>
              <button class="btn btn-danger btn-sm" data-del-sess="${esc(s.id)}">حذف</button>
            </div>
          </div>
        `;
      }).join('') : '<div class="card empty">لا توجد حصص مبرمجة بعد.</div>'}
    `;

    document.getElementById('btnNewSess').onclick = () => {
      if (!flat.length) return toast('أضف درساً أولاً من تبويب البرامج.', 'warning');
      openModal('برمجة حصة جديدة', `
        <form id="fSess">
          <label>الدرس *</label>
          <select name="lessonId">
            ${flat.map((x) => `<option value="${esc(x.lesson.id)}">${esc(x.mod.code)} — ${esc(x.lesson.titre)}</option>`).join('')}
          </select>
          <div class="two-col">
            <div><label>التاريخ</label><input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}" /></div>
            <div><label>الوقت</label><input type="time" name="heureDebut" value="08:00" /></div>
          </div>
          <label>مدة الحصة (بالدقائق)</label>
          <input type="number" name="dureeMinutes" value="120" min="15" step="15" />
          <div class="btn-row"><button type="submit" class="btn btn-primary">حفظ الحصة</button></div>
        </form>
      `);
      document.getElementById('fSess').onsubmit = (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const info = findLesson(fd.get('lessonId'));
        if (!info) return;
        state.sessions.push({
          id: uid('s'),
          programmeId: info.prog.id,
          moduleId: info.mod.id,
          lessonId: info.lesson.id,
          date: fd.get('date'),
          heureDebut: fd.get('heureDebut'),
          dureeMinutes: Math.max(15, Number(fd.get('dureeMinutes')) || 120),
          statut: 'planifiee',
          note: ''
        });
        saveState();
        closeModal();
        toast('تمت برمجة الحصة.', 'success');
        render();
      };
    };

    app.querySelectorAll('[data-mark]').forEach((b) => {
      b.onclick = () => {
        const s = state.sessions.find((x) => x.id === b.dataset.mark);
        if (s) { s.statut = b.dataset.st; saveState(); render(); }
      };
    });
    app.querySelectorAll('[data-scen]').forEach((b) => {
      b.onclick = () => { activeScenarioSessionId = b.dataset.scen; navigate('scenarios'); };
    });
    app.querySelectorAll('[data-del-sess]').forEach((b) => {
      b.onclick = () => {
        state.sessions = state.sessions.filter((x) => x.id !== b.dataset.delSess);
        saveState();
        render();
      };
    });
  }

  function renderScenarios(app) {
    if (!state.sessions.length) {
      app.innerHTML = `<h1 class="page-title">السيناريو البيداغوجي (APC)</h1><div class="card empty">أضف حصة أولاً من تبويب التخطيط لإعداد سيناريو بيداغوجي لها.</div>`;
      return;
    }
    if (!activeScenarioSessionId || !state.sessions.some((s) => s.id === activeScenarioSessionId)) {
      activeScenarioSessionId = state.sessions[0].id;
    }
    const sess = state.sessions.find((s) => s.id === activeScenarioSessionId);
    const info = findLesson(sess.lessonId);
    if (!state.scenarios[sess.id]) {
      state.scenarios[sess.id] = {
        langue: state.settings.defaultLang || 'ar',
        phases: buildApcPhases(sess.dureeMinutes, state.settings.defaultLang || 'ar')
      };
      saveState();
    }
    const scen = state.scenarios[sess.id];
    const sum = scen.phases.reduce((s, p) => s + (Number(p.dureeMinutes) || 0), 0);
    const valid = sum === Number(sess.dureeMinutes);

    app.innerHTML = `
      <h1 class="page-title">السيناريو البيداغوجي (APC)</h1>
      <p class="page-sub">تنظيم الحصة وفق المراحل الخمس</p>

      <div class="card">
        <label>الحصة</label>
        <select id="scenSessSel">
          ${state.sessions.map((s) => {
            const inf = findLesson(s.lessonId);
            return `<option value="${esc(s.id)}" ${s.id === sess.id ? 'selected' : ''}>${esc(inf?.lesson?.titre || 'درس')} — ${esc(s.date)} (${s.dureeMinutes} د)</option>`;
          }).join('')}
        </select>
        <label>لغة السيناريو</label>
        <select id="scenLangSel">
          <option value="ar" ${scen.langue === 'ar' ? 'selected' : ''}>العربية</option>
          <option value="fr" ${scen.langue === 'fr' ? 'selected' : ''}>Français</option>
          <option value="en" ${scen.langue === 'en' ? 'selected' : ''}>English</option>
        </select>
        <div class="alert ${valid ? 'alert-success' : 'alert-warning'}" style="margin-top:10px;margin-bottom:0;">
          مجموع أزمنة المراحل: <strong>${sum} د</strong> / مدة الحصة: <strong>${sess.dureeMinutes} د</strong>
          ${valid ? '✅ متطابق' : '⚠️ يرجى ضبط المجموع ليطابق مدة الحصة'}
        </div>
        <div class="btn-row">
          <button class="btn btn-secondary btn-sm" id="btnRedist">توزيع الزمن آلياً</button>
          <button class="btn btn-primary btn-sm" id="btnSaveScen">حفظ السيناريو</button>
          <button class="btn btn-accent btn-sm" id="btnGenScenAI">✨ اقتراح بالذكاء الاصطناعي</button>
        </div>
      </div>

      ${scen.phases.map((p, idx) => `
        <div class="phase-box" data-phase="${idx}">
          <div class="phase-head">
            <strong>${esc(p.nom)}</strong>
            <input type="number" min="0" step="5" value="${p.dureeMinutes}" data-f="dureeMinutes" style="width:76px;padding:6px 8px;" />
          </div>
          <label>نشاط الأستاذ</label>
          <textarea data-f="activiteFormateur">${esc(p.activiteFormateur || '')}</textarea>
          <label>نشاط المتربص</label>
          <textarea data-f="activiteStagiaire">${esc(p.activiteStagiaire || '')}</textarea>
          <label>الوسائل / التقويم</label>
          <input data-f="moyens" value="${esc(p.moyens || '')}" placeholder="الوسائل والموارد" />
        </div>
      `).join('')}
    `;

    document.getElementById('scenSessSel').onchange = (e) => {
      activeScenarioSessionId = e.target.value;
      render();
    };
    document.getElementById('scenLangSel').onchange = (e) => {
      scen.langue = e.target.value;
      const defs = APC_PHASES[scen.langue] || APC_PHASES.ar;
      scen.phases.forEach((p, i) => { if (defs[i]) p.nom = defs[i].nom; });
      saveState();
      render();
    };

    const readInputs = () => {
      app.querySelectorAll('.phase-box').forEach((box) => {
        const i = Number(box.dataset.phase);
        const ph = scen.phases[i];
        box.querySelectorAll('[data-f]').forEach((inp) => {
          const f = inp.dataset.f;
          ph[f] = f === 'dureeMinutes' ? (Number(inp.value) || 0) : inp.value;
        });
      });
    };

    document.getElementById('btnRedist').onclick = () => {
      const fresh = buildApcPhases(sess.dureeMinutes, scen.langue);
      scen.phases.forEach((p, i) => { p.dureeMinutes = fresh[i].dureeMinutes; p.nom = fresh[i].nom; });
      saveState();
      render();
    };

    document.getElementById('btnSaveScen').onclick = () => {
      readInputs();
      saveState();
      toast('تم حفظ السيناريو محلياً.', 'success');
      render();
    };

    document.getElementById('btnGenScenAI').onclick = async () => {
      const btn = document.getElementById('btnGenScenAI');
      const langName = scen.langue === 'fr' ? 'French' : scen.langue === 'en' ? 'English' : 'Arabic';
      btn.disabled = true;
      btn.textContent = 'جارٍ التوليد...';
      try {
        const prompt = `Return ONLY valid JSON (no markdown) for a 5-phase APC pedagogical scenario strictly in ${langName}.\nModule: ${info?.mod?.code} - ${info?.mod?.titre}\nLesson: ${info?.lesson?.titre}\nDuration: ${sess.dureeMinutes} minutes\nFormat: [{"activiteFormateur":"...","activiteStagiaire":"...","moyens":"..."}] with exactly 5 items matching: Context, Destabilization, Construction, Integration, Transfer.`;
        const raw = await callGemini(prompt);
        const m = raw.match(/\[[\s\S]*\]/);
        const arr = JSON.parse(m ? m[0] : raw);
        if (Array.isArray(arr) && arr.length === 5) {
          scen.phases.forEach((p, i) => {
            p.activiteFormateur = String(arr[i].activiteFormateur || '');
            p.activiteStagiaire = String(arr[i].activiteStagiaire || '');
            p.moyens = String(arr[i].moyens || '');
          });
          saveState();
          toast('تم توليد السيناريو البيداغوجي.', 'success');
          render();
        } else {
          throw new Error('استجابة الذكاء الاصطناعي لا تحتوي على 5 مراحل صالحة.');
        }
      } catch (err) {
        toast(err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.textContent = '✨ اقتراح بالذكاء الاصطناعي';
      }
    };
  }

  function renderSettings(app) {
    app.innerHTML = `
      <h1 class="page-title">الإعدادات والنسخ الاحتياطي</h1>
      <p class="page-sub">إعداد الذكاء الاصطناعي وحفظ/استعادة بياناتك محلياً</p>

      <div class="card">
        <div class="card-header"><h3>إعدادات الأستاذ والذكاء الاصطناعي</h3></div>
        <label>اسم الأستاذ</label>
        <input id="setTeacher" value="${esc(state.settings.teacherName)}" />
        <label>اللغة الافتراضية للتوليد</label>
        <select id="setLang">
          <option value="ar" ${state.settings.defaultLang === 'ar' ? 'selected' : ''}>العربية</option>
          <option value="fr" ${state.settings.defaultLang === 'fr' ? 'selected' : ''}>Français</option>
          <option value="en" ${state.settings.defaultLang === 'en' ? 'selected' : ''}>English</option>
        </select>
        <label>مفتاح Gemini API (اختياري — للتوليد عبر الإنترنت فقط)</label>
        <input id="setApiKey" type="password" value="${esc(state.settings.geminiApiKey)}" placeholder="AIza..." />
        <label>نموذج Gemini</label>
        <input id="setModel" value="${esc(state.settings.geminiModel)}" placeholder="gemini-2.5-flash" />
        <div class="btn-row">
          <button class="btn btn-primary" id="btnSaveSet">حفظ الإعدادات</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3>النسخ الاحتياطي ونقل البيانات</h3></div>
        <div class="alert alert-info">يمكنك تصدير جميع بياناتك في ملف JSON واستيرادها في أي وقت دون إنترنت.</div>
        <div class="btn-row">
          <button class="btn btn-secondary" id="btnExportJson">تصدير نسخة احتياطية JSON</button>
          <label class="btn btn-secondary" style="margin:0;">
            استيراد JSON
            <input type="file" id="inpImportJson" accept=".json,application/json" style="display:none;" />
          </label>
          <button class="btn btn-danger" id="btnResetDemo">إعادة ضبط البيانات</button>
        </div>
      </div>
    `;

    document.getElementById('btnSaveSet').onclick = () => {
      state.settings.teacherName = document.getElementById('setTeacher').value.trim() || 'أستاذ التكوين المهني';
      state.settings.defaultLang = document.getElementById('setLang').value;
      state.settings.geminiApiKey = document.getElementById('setApiKey').value.trim();
      state.settings.geminiModel = document.getElementById('setModel').value.trim() || 'gemini-2.5-flash';
      saveState();
      toast('تم حفظ الإعدادات.', 'success');
    };

    document.getElementById('btnExportJson').onclick = () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pedagoplan-mobile-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('تم تصدير النسخة الاحتياطية.', 'success');
    };

    document.getElementById('inpImportJson').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const txt = await file.text();
        const parsed = JSON.parse(txt);
        if (!Array.isArray(parsed.programmes)) throw new Error('ملف غير صالح.');
        state = { ...defaultState(), ...parsed };
        saveState();
        toast('تم استيراد النسخة الاحتياطية بنجاح.', 'success');
        render();
      } catch (err) {
        toast(`فشل الاستيراد: ${err.message}`, 'danger');
      }
    };

    document.getElementById('btnResetDemo').onclick = () => {
      if (!confirm('هل تريد استعادة البيانات الافتراضية؟ سيتم حذف التغييرات المحلية غير المصدَّرة.')) return;
      state = defaultState();
      saveState();
      toast('تمت إعادة الضبط.', 'warning');
      render();
    };
  }

  function navigate(view) {
    currentView = view;
    document.querySelectorAll('#bottomNav .nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === view);
    });
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function render() {
    const app = document.getElementById('app');
    if (currentView === 'dashboard') renderDashboard(app);
    else if (currentView === 'programmes') renderProgrammes(app);
    else if (currentView === 'planning') renderPlanning(app);
    else if (currentView === 'scenarios') renderScenarios(app);
    else if (currentView === 'settings') renderSettings(app);
  }

  document.querySelectorAll('#bottomNav .nav-btn').forEach((b) => {
    b.onclick = () => navigate(b.dataset.view);
  });
  document.getElementById('modalClose').onclick = closeModal;
  document.getElementById('modalBackdrop').onclick = (e) => {
    if (e.target.id === 'modalBackdrop') closeModal();
  };
  window.addEventListener('online', updateNetworkIndicator);
  window.addEventListener('offline', updateNetworkIndicator);

  updateNetworkIndicator();
  render();
})();
