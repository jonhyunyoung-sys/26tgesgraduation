/**
 * 퇴계스타그램 — 퇴계초 6학년 졸업 영상 제작소 프론트엔드 메인 앱 로직
 */
(function (global) {
  'use strict';

  const CONFIG = global.APP_CONFIG;
  const api = new global.ApiClient();

  const state = {
    mode: 'connecting',
    activeTab: 'feed',
    feedFilter: 'all',
    phraseFilter: 'all',
    songFilter: 'all',
    clientId: '',
    profile: null, // { className, name, avatar }
    consent: null, // { version, agreedAt, className, name }
    consentLocked: false,
    data: {
      posts: [],
      comments: [],
      phrases: [],
      songs: [],
      reports: [],
      consentCount: 0,
      padlet: { enabled: false, boardId: CONFIG.PADLET_BOARD_ID, liveUrl: CONFIG.PADLET_BOARD_URL },
      settings: { currentStage: 1, votingOpen: true, notice: '' },
    },
    rawImageFile: null,
    selectedFilter: 'none',
    pendingImage: null,
    pendingAction: null,
  };

  /* ── 유틸리티 & 보안 (XSS 방지 + 비속어 1차 필터) ───────────────────────── */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCaptionHtml(rawText) {
    const escaped = escapeHtml(rawText);
    return escaped.replace(/#([가-힣a-zA-Z0-9_]+)/g, '<span class="ig-hashtag">#$1</span>');
  }

  function containsBannedWord(text) {
    const normalized = String(text || '').toLowerCase().replace(/\s+/g, '');
    return CONFIG.BANNED_WORDS.some((word) => normalized.indexOf(word) >= 0);
  }

  function safeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('data:image/')
    ) {
      return trimmed;
    }
    return '';
  }

  function extractDriveFileId(url) {
    if (!url) return '';
    const m = url.match(/[?&]id=([a-zA-Z0-9_-]+)/) || url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : '';
  }

  function formatRelativeTime(iso) {
    if (!iso) return '방금 전';
    const diffMs = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(diffMs) || diffMs < 60 * 1000) return '방금 전';
    const min = Math.floor(diffMs / (60 * 1000));
    if (min < 60) return `${min}분 전`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}시간 전`;
    const day = Math.floor(hr / 24);
    if (day < 7) return `${day}일 전`;
    const d = new Date(iso);
    return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  }

  function getLabel(list, id, fallback = '') {
    const found = list.find((item) => item.id === id);
    return found ? `${found.emoji} ${found.label}` : fallback;
  }

  function el(id) {
    return document.getElementById(id);
  }

  function showToast(message, isError = false) {
    const container = el('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast${isError ? ' is-error' : ''}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  /* ── 클라이언트 ID · 사전 동의 · 스태프 프로필 ──────────────────────────── */
  function initConsentAndProfile() {
    let cid = localStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID);
    if (!cid) {
      cid = `stu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(CONFIG.STORAGE_KEYS.CLIENT_ID, cid);
    }
    state.clientId = cid;

    try {
      const rawProf = localStorage.getItem(CONFIG.STORAGE_KEYS.PROFILE);
      if (rawProf) {
        const parsed = JSON.parse(rawProf);
        if (parsed && parsed.name && parsed.className) {
          state.profile = parsed;
        }
      }
    } catch (_) {
      state.profile = null;
    }

    try {
      const rawConsent = localStorage.getItem(CONFIG.STORAGE_KEYS.CONSENT);
      if (rawConsent) {
        const parsed = JSON.parse(rawConsent);
        if (parsed && parsed.version === CONFIG.CONSENT_VERSION && parsed.name) {
          state.consent = parsed;
        }
      }
    } catch (_) {
      state.consent = null;
    }

    renderProfileButton();

    if (!state.consent) {
      openConsentModal(true);
    }
  }

  function hasValidConsent() {
    return Boolean(state.consent && state.consent.version === CONFIG.CONSENT_VERSION);
  }

  function saveProfile(profile) {
    state.profile = profile;
    localStorage.setItem(CONFIG.STORAGE_KEYS.PROFILE, JSON.stringify(profile));
    renderProfileButton();
  }

  function saveConsent(consentData) {
    state.consent = consentData;
    localStorage.setItem(CONFIG.STORAGE_KEYS.CONSENT, JSON.stringify(consentData));
  }

  function renderProfileButton() {
    const avatarEl = el('staffPassAvatar');
    const labelEl = el('staffPassLabel');
    if (state.profile) {
      avatarEl.textContent = state.profile.avatar || '📸';
      labelEl.textContent = `${state.profile.className} ${state.profile.name}`;
    } else {
      avatarEl.textContent = '👤';
      labelEl.textContent = '스태프 등록';
    }
  }

  function requireConsentAndProfile(callback) {
    if (!hasValidConsent()) {
      state.pendingAction = callback;
      openConsentModal(true);
      showToast('먼저 이용 약속 및 사진 공유 동의서에 서명해 주세요!', true);
      return;
    }
    if (state.profile && state.profile.name) {
      callback(state.profile);
      return;
    }
    state.pendingAction = callback;
    openProfileModal();
    showToast('먼저 반과 이름을 등록해 주세요!');
  }

  /* ── 모달 제어 & 사전 동의 게이트 ──────────────────────────────────────── */
  function openModal(id) {
    const modal = el(id);
    if (modal) modal.classList.remove('hidden');
  }

  function closeModal(id) {
    if (id === 'consentModal' && state.consentLocked) {
      showToast('모든 약속에 동의해야 퇴계스타그램을 이용할 수 있어요!', true);
      return;
    }
    const modal = el(id);
    if (modal) modal.classList.add('hidden');
    if (id === 'consentModal') {
      document.body.classList.remove('consent-locked');
    }
  }

  function openConsentModal(locked) {
    state.consentLocked = Boolean(locked);
    document.body.classList.toggle('consent-locked', state.consentLocked);
    el('consentCloseBtn').classList.toggle('hidden', state.consentLocked);

    const itemsWrap = el('consentItemsList');
    const preChecked = !locked && hasValidConsent();

    itemsWrap.innerHTML = CONFIG.CONSENT_ITEMS.map(
      (item) => `
      <label class="consent-item-label${preChecked ? ' is-checked' : ''}">
        <input type="checkbox" class="consent-checkbox" data-consent-id="${escapeHtml(item.id)}" ${preChecked ? 'checked' : ''} />
        <div>
          <div class="consent-item-title">${escapeHtml(item.title)}</div>
          <div class="consent-item-desc">${escapeHtml(item.desc)}</div>
        </div>
      </label>`
    ).join('');

    const clsVal = (state.profile && state.profile.className) || CONFIG.CLASSES[0];
    const nameVal = (state.profile && state.profile.name) || '';
    const avVal = (state.profile && state.profile.avatar) || CONFIG.AVATARS[0];

    el('consentClass').value = clsVal;
    el('consentName').value = nameVal;
    el('consentAvatarPicker').innerHTML = CONFIG.AVATARS.map(
      (av) =>
        `<button type="button" class="avatar-option${av === avVal ? ' selected' : ''}" data-avatar="${escapeHtml(av)}">${escapeHtml(av)}</button>`
    ).join('');

    updateConsentFormState();
    openModal('consentModal');
  }

  function updateConsentFormState() {
    const boxes = Array.from(el('consentItemsList').querySelectorAll('.consent-checkbox'));
    let checkedCount = 0;
    boxes.forEach((box) => {
      const label = box.closest('.consent-item-label');
      if (label) label.classList.toggle('is-checked', box.checked);
      if (box.checked) checkedCount += 1;
    });

    const total = CONFIG.CONSENT_ITEMS.length;
    el('consentProgressText').textContent = `${checkedCount} / ${total} 동의 완료`;

    const cls = el('consentClass').value;
    const name = el('consentName').value.trim();
    el('consentSignPreview').textContent = name
      ? `${cls} ${name} — 위 5가지 약속을 모두 지키며 즐겁게 참여하겠습니다.`
      : '위 5가지 약속을 모두 지키며 즐겁게 참여하겠습니다.';

    const allChecked = checkedCount === total && name.length > 0;
    el('consentSubmitBtn').disabled = !allChecked;
  }

  function openProfileModal() {
    const classSel = el('profileClass');
    const nameInput = el('profileName');
    const selectedAvatar = (state.profile && state.profile.avatar) || CONFIG.AVATARS[0];

    classSel.value = (state.profile && state.profile.className) || CONFIG.CLASSES[0];
    nameInput.value = (state.profile && state.profile.name) || '';

    el('avatarPicker').innerHTML = CONFIG.AVATARS.map(
      (av) =>
        `<button type="button" class="avatar-option${av === selectedAvatar ? ' selected' : ''}" data-avatar="${escapeHtml(av)}">${escapeHtml(av)}</button>`
    ).join('');

    openModal('profileModal');
  }

  /* ── 초기 정적 컨트롤 채우기 ────────────────────────────────────────────── */
  function populateStaticControls() {
    el('siteTitle').textContent = CONFIG.SITE_TITLE;
    el('siteSubtitle').textContent = CONFIG.SITE_SUBTITLE;

    const classOptionsHtml = CONFIG.CLASSES.map(
      (c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
    ).join('');
    el('profileClass').innerHTML = classOptionsHtml;
    el('consentClass').innerHTML = classOptionsHtml;

    el('postCategory').innerHTML = CONFIG.POST_CATEGORIES.filter((c) => c.id !== 'all')
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.emoji)} ${escapeHtml(c.label)}</option>`)
      .join('');

    el('postSection').innerHTML = CONFIG.VIDEO_SECTIONS.map(
      (s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.emoji)} ${escapeHtml(s.label)}</option>`
    ).join('');

    el('phraseSection').innerHTML = CONFIG.PHRASE_SECTIONS.filter((s) => s.id !== 'all')
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.emoji)} ${escapeHtml(s.label)}</option>`)
      .join('');

    el('songMood').innerHTML = CONFIG.SONG_MOODS.filter((m) => m.id !== 'all')
      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.emoji)} ${escapeHtml(m.label)}</option>`)
      .join('');

    el('adminStageSelect').innerHTML = CONFIG.STAGES.map(
      (st) => `<option value="${st.id}">${escapeHtml(st.title)}</option>`
    ).join('');

    el('reportReason').innerHTML = CONFIG.REPORT_REASONS.map(
      (r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`
    ).join('');

    el('hashtagBar').innerHTML = CONFIG.QUICK_HASHTAGS.map(
      (tag) => `<button type="button" class="hashtag-chip" data-add-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`
    ).join('');

    renderPhotoFilterBar();
  }

  function renderPhotoFilterBar() {
    el('photoFilterBar').innerHTML = CONFIG.PHOTO_FILTERS.map(
      (f) =>
        `<button type="button" class="ig-filter-chip${state.selectedFilter === f.id ? ' active' : ''}" data-photo-filter="${escapeHtml(f.id)}">${escapeHtml(f.label)}</button>`
    ).join('');
  }

  /* ── 데이터 로드 & 전체 렌더링 ─────────────────────────────────────────── */
  async function refreshAll() {
    setConnectionBadge('connecting');
    const result = await api.fetchAll();
    state.mode = result.mode;
    state.data = normalizeData(result.data);
    setConnectionBadge(result.mode);
    renderAll();
  }

  function normalizeData(raw) {
    const d = raw || {};
    return {
      posts: Array.isArray(d.posts) ? d.posts : [],
      comments: Array.isArray(d.comments) ? d.comments : [],
      phrases: Array.isArray(d.phrases) ? d.phrases : [],
      songs: Array.isArray(d.songs) ? d.songs : [],
      reports: Array.isArray(d.reports) ? d.reports : [],
      consentCount: Number(d.consentCount || 0),
      padlet: d.padlet || {
        enabled: false,
        boardId: CONFIG.PADLET_BOARD_ID,
        liveUrl: CONFIG.PADLET_BOARD_URL,
      },
      settings: {
        currentStage: Number((d.settings && d.settings.currentStage) || 1),
        votingOpen: d.settings ? d.settings.votingOpen !== false && d.settings.votingOpen !== 'false' : true,
        notice:
          (d.settings && d.settings.notice) ||
          '퇴계초 6학년 졸업 영상 제작소 퇴계스타그램! 예의와 사진 동의를 지켜 즐겁게 참여해요 🎬',
      },
    };
  }

  function setConnectionBadge(mode) {
    const badge = el('connectionBadge');
    const text = el('connectionText');
    const banner = el('demoBanner');
    badge.classList.remove('is-live', 'is-demo', 'is-connecting');

    if (mode === 'live') {
      badge.classList.add('is-live');
      text.textContent = '실시간 연결';
      banner.classList.add('hidden');
    } else if (mode === 'demo') {
      badge.classList.add('is-demo');
      text.textContent = '미리보기 모드';
      banner.classList.remove('hidden');
    } else {
      badge.classList.add('is-connecting');
      text.textContent = '연결 중...';
    }
  }

  function renderAll() {
    renderHero();
    renderStoryBar();
    renderFeed();
    renderPhraseFilters();
    renderPhrases();
    renderSongFilters();
    renderSongs();
    renderStudioDashboard();
  }

  /* ── 히어로 & 단계 표시 ────────────────────────────────────────────────── */
  function renderHero() {
    const { posts, phrases, songs, settings } = state.data;
    el('noticeText').textContent = settings.notice;
    el('statPostsCount').textContent = posts.length;
    el('statPhrasesCount').textContent = phrases.length;
    el('statSongsCount').textContent = songs.length;

    const totalVotes =
      phrases.reduce((acc, p) => acc + (Array.isArray(p.votedBy) ? p.votedBy.length : 0), 0) +
      songs.reduce((acc, s) => acc + (Array.isArray(s.votedBy) ? s.votedBy.length : 0), 0);
    el('statVotesCount').textContent = totalVotes;

    const current = Number(settings.currentStage || 1);
    el('stageStepper').innerHTML = CONFIG.STAGES.map((st) => {
      const cls = st.id < current ? 'is-done' : st.id === current ? 'is-current' : '';
      const mark = st.id < current ? '✅ ' : st.id === current ? '🔥 ' : '';
      return `<div class="stage-item ${cls}" title="${escapeHtml(st.desc)}">
        <span class="stage-item-title">${mark}${escapeHtml(st.title)}</span>
      </div>`;
    }).join('');

    const open = settings.votingOpen !== false;
    [el('phraseVotingStatus'), el('songVotingStatus')].forEach((pill) => {
      if (!pill) return;
      pill.className = `voting-pill ${open ? 'is-open' : 'is-closed'}`;
      pill.textContent = open ? '투표 진행 중' : '투표 마감됨';
    });

    const padlet = state.data.padlet || {};
    const pPill = el('padletStatusPill');
    const pBtn = el('openPadletBoardBtn');
    if (pPill) {
      const connected = state.mode === 'live' && padlet.enabled;
      pPill.classList.toggle('is-connected', Boolean(connected));
      pPill.textContent = connected
        ? `📌 ${padlet.boardTitle || '패들렛 보드'} 실시간 연동`
        : '📌 패들렛 보드 연결 대기';
    }
    if (pBtn) {
      pBtn.href = safeUrl(padlet.liveUrl) || CONFIG.PADLET_BOARD_URL;
    }
  }

  /* ── 탭 전환 ────────────────────────────────────────────────────────────── */
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-btn, .mobile-nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      const active = panel.id === `tab-${tabName}`;
      panel.classList.toggle('active', active);
      panel.classList.toggle('hidden', !active);
    });
  }

  /* ── 탭 1: 퇴계스타그램 스토리 바 & 피드 ────────────────────────────────── */
  function renderStoryBar() {
    const addStory = `
      <button type="button" class="ig-story-item is-add" data-story-action="add">
        <div class="ig-story-ring"><div class="ig-story-inner">＋</div></div>
        <span class="ig-story-label">내 사진</span>
      </button>`;

    const catStories = CONFIG.POST_CATEGORIES.map((cat) => {
      const active = state.feedFilter === cat.id;
      return `
        <button type="button" class="ig-story-item${active ? ' is-active' : ''}" data-feed-filter="${escapeHtml(cat.id)}">
          <div class="ig-story-ring"><div class="ig-story-inner">${escapeHtml(cat.emoji)}</div></div>
          <span class="ig-story-label">${escapeHtml(cat.label)}</span>
        </button>`;
    }).join('');

    el('storyBar').innerHTML = addStory + catStories;
  }

  function renderFeed() {
    const grid = el('feedGrid');
    const empty = el('feedEmpty');
    const list = state.data.posts
      .filter((p) => state.feedFilter === 'all' || p.category === state.feedFilter)
      .slice()
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    if (list.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    grid.innerHTML = list
      .map((post) => {
        const likedBy = Array.isArray(post.likedBy) ? post.likedBy : [];
        const isLiked = likedBy.includes(state.clientId);
        const postComments = state.data.comments.filter((c) => c.postId === post.id);
        const imgSrc = safeUrl(post.imageUrl);
        const driveId = extractDriveFileId(imgSrc);
        const catLabel = getLabel(CONFIG.POST_CATEGORIES, post.category, '📸 소식');
        const secLabel = getLabel(CONFIG.VIDEO_SECTIONS, post.section, '');

        return `
        <article class="ig-post-card" data-post-id="${escapeHtml(post.id)}">
          <div class="ig-post-header">
            <div class="ig-author-left">
              <div class="ig-avatar-ring">
                <div class="ig-avatar-inner">${escapeHtml(post.authorAvatar || '📸')}</div>
              </div>
              <div class="ig-author-meta">
                <div class="ig-author-name">
                  <span class="class-pill">${escapeHtml(post.authorClass)}</span>
                  <span>${escapeHtml(post.authorName)}</span>
                </div>
                <div class="ig-post-sub">${escapeHtml(catLabel)}${secLabel ? ' · ' + escapeHtml(secLabel) : ''}</div>
              </div>
            </div>
            <div class="ig-header-right">
              <button type="button" class="ig-report-btn" data-report-post="${escapeHtml(post.id)}" title="부적절한 글 신고하기" aria-label="신고하기">🚨</button>
            </div>
          </div>

          ${
            imgSrc
              ? `<div class="ig-photo-stage" data-dbltap-like="${escapeHtml(post.id)}">
                  <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(post.authorName)}의 퇴계스타그램 사진" loading="lazy" data-drive-id="${escapeHtml(driveId)}" />
                  <div class="ig-heart-burst" id="burst-${escapeHtml(post.id)}">❤️</div>
                  <button type="button" class="ig-zoom-btn" data-lightbox-post="${escapeHtml(post.id)}">크게 보기 🔍</button>
                </div>`
              : ''
          }

          <div class="ig-action-bar">
            <button type="button" class="ig-icon-action" data-like-post="${escapeHtml(post.id)}" aria-label="좋아요">
              <span>${isLiked ? '❤️' : '🤍'}</span>
            </button>
            <button type="button" class="ig-icon-action" data-focus-comment="${escapeHtml(post.id)}" aria-label="댓글 달기">
              <span>💬</span>
              <span class="action-count">${postComments.length}</span>
            </button>
            ${
              safeUrl(post.padletUrl)
                ? `<a class="post-padlet-link" href="${escapeHtml(safeUrl(post.padletUrl))}" target="_blank" rel="noopener noreferrer">📌 패들렛 ↗</a>`
                : ''
            }
          </div>

          <div class="ig-likes-line">좋아요 ${likedBy.length}개</div>

          <div class="ig-caption-box">
            <span class="ig-caption-author">${escapeHtml(post.authorClass)} ${escapeHtml(post.authorName)}</span>
            <span class="ig-caption-text">${formatCaptionHtml(post.caption)}</span>
          </div>

          ${
            postComments.length > 0
              ? `<div class="ig-comments-wrap">
                  ${postComments
                    .map(
                      (c) => `<div class="ig-comment-row">
                        <span class="ig-comment-author">${escapeHtml(c.authorClass)} ${escapeHtml(c.authorName)}</span>
                        <span>${escapeHtml(c.text)}</span>
                      </div>`
                    )
                    .join('')}
                </div>`
              : ''
          }

          <div class="ig-time-ago">${escapeHtml(formatRelativeTime(post.createdAt))}</div>

          <form class="ig-comment-bar" data-comment-form="${escapeHtml(post.id)}">
            <input type="text" class="ig-comment-input" id="comment-input-${escapeHtml(post.id)}" maxlength="120" placeholder="따뜻한 댓글 달기..." required />
            <button type="submit" class="ig-comment-submit">게시</button>
          </form>
        </article>`;
      })
      .join('');

    grid.querySelectorAll('img[data-drive-id]').forEach((img) => {
      img.addEventListener('error', function onErr() {
        const did = img.getAttribute('data-drive-id');
        if (did && !img.dataset.fallbackTried) {
          img.dataset.fallbackTried = '1';
          img.src = `https://lh3.googleusercontent.com/d/${did}=w1200`;
        }
      });
    });
  }

  /* ── 탭 2: 졸업 문구 투표 ──────────────────────────────────────────────── */
  function renderPhraseFilters() {
    el('phraseFilters').innerHTML = CONFIG.PHRASE_SECTIONS.map(
      (sec) =>
        `<button type="button" class="filter-chip${state.phraseFilter === sec.id ? ' active' : ''}" data-phrase-filter="${escapeHtml(sec.id)}">${escapeHtml(sec.emoji)} ${escapeHtml(sec.label)}</button>`
    ).join('');
  }

  function renderPhrases() {
    const container = el('phraseList');
    const empty = el('phraseEmpty');
    const votingOpen = state.data.settings.votingOpen !== false;

    const list = state.data.phrases
      .filter((p) => state.phraseFilter === 'all' || p.section === state.phraseFilter)
      .slice()
      .sort((a, b) => (b.votedBy ? b.votedBy.length : 0) - (a.votedBy ? a.votedBy.length : 0));

    if (list.length === 0) {
      container.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    const maxVotes = Math.max(1, ...list.map((p) => (Array.isArray(p.votedBy) ? p.votedBy.length : 0)));

    container.innerHTML = list
      .map((phrase, idx) => {
        const votedBy = Array.isArray(phrase.votedBy) ? phrase.votedBy : [];
        const isVoted = votedBy.includes(state.clientId);
        const pct = Math.round((votedBy.length / maxVotes) * 100);
        const secLabel = getLabel(CONFIG.PHRASE_SECTIONS, phrase.section, '✨ 자막');
        const rankCls = idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : '';
        const rankText = idx === 0 ? '🥇 1위' : idx === 1 ? '🥈 2위' : idx === 2 ? '🥉 3위' : `${idx + 1}위`;

        return `
        <article class="phrase-card">
          <div class="cinema-preview">
            <span class="cinema-badge">${escapeHtml(secLabel)}</span>
            <span class="rank-badge ${rankCls}">${rankText}</span>
            <p class="cinema-caption">“${escapeHtml(phrase.text)}”</p>
            <span class="cinema-sub">2026 퇴계초 6학년 졸업 기념 영상</span>
          </div>
          <div class="vote-bar-wrap">
            <div class="vote-progress-track">
              <div class="vote-progress-fill" style="width: ${pct}%"></div>
            </div>
            <div class="vote-card-footer">
              <span class="proposer-meta">제안: [${escapeHtml(phrase.authorClass)}] ${escapeHtml(phrase.authorName)}</span>
              <button type="button" class="vote-btn${isVoted ? ' is-voted' : ''}" data-vote-phrase="${escapeHtml(phrase.id)}" ${votingOpen ? '' : 'disabled'}>
                <span>${isVoted ? '✅ 선택함' : '👍 투표하기'}</span>
                <span>${votedBy.length}표</span>
              </button>
            </div>
          </div>
        </article>`;
      })
      .join('');
  }

  /* ── 탭 3: 배경음악 투표 ───────────────────────────────────────────────── */
  function renderSongFilters() {
    el('songFilters').innerHTML = CONFIG.SONG_MOODS.map(
      (m) =>
        `<button type="button" class="filter-chip${state.songFilter === m.id ? ' active' : ''}" data-song-filter="${escapeHtml(m.id)}">${escapeHtml(m.emoji)} ${escapeHtml(m.label)}</button>`
    ).join('');
  }

  function renderSongs() {
    const container = el('songList');
    const empty = el('songEmpty');
    const votingOpen = state.data.settings.votingOpen !== false;

    const list = state.data.songs
      .filter((s) => state.songFilter === 'all' || s.mood === state.songFilter)
      .slice()
      .sort((a, b) => (b.votedBy ? b.votedBy.length : 0) - (a.votedBy ? a.votedBy.length : 0));

    if (list.length === 0) {
      container.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    const maxVotes = Math.max(1, ...list.map((s) => (Array.isArray(s.votedBy) ? s.votedBy.length : 0)));

    container.innerHTML = list
      .map((song, idx) => {
        const votedBy = Array.isArray(song.votedBy) ? song.votedBy : [];
        const isVoted = votedBy.includes(state.clientId);
        const pct = Math.round((votedBy.length / maxVotes) * 100);
        const moodLabel = getLabel(CONFIG.SONG_MOODS, song.mood, '🎵 음악');
        const rankText = idx === 0 ? '🥇 1위' : idx === 1 ? '🥈 2위' : idx === 2 ? '🥉 3위' : `${idx + 1}위`;
        const ytSafe =
          safeUrl(song.youtubeUrl) ||
          `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.artist} ${song.title}`)}`;

        return `
        <article class="song-card">
          <div class="song-top">
            <div class="vinyl-disc" aria-hidden="true">🎵</div>
            <div class="song-info">
              <div class="song-badges">
                <span class="tag-badge">${escapeHtml(moodLabel)}</span>
                <span class="tag-badge is-section">${rankText}</span>
              </div>
              <h3 class="song-title">${escapeHtml(song.title)}</h3>
              <div class="song-artist">${escapeHtml(song.artist)}</div>
            </div>
          </div>

          ${song.reason ? `<p class="song-reason">“${escapeHtml(song.reason)}”</p>` : ''}

          <div class="song-links">
            <a class="yt-listen-btn" href="${escapeHtml(ytSafe)}" target="_blank" rel="noopener noreferrer">
              ▶ 유튜브 미리듣기
            </a>
          </div>

          <div class="vote-bar-wrap">
            <div class="vote-progress-track">
              <div class="vote-progress-fill" style="width: ${pct}%"></div>
            </div>
            <div class="vote-card-footer">
              <span class="proposer-meta">추천: [${escapeHtml(song.authorClass)}] ${escapeHtml(song.authorName)}</span>
              <button type="button" class="vote-btn${isVoted ? ' is-voted' : ''}" data-vote-song="${escapeHtml(song.id)}" ${votingOpen ? '' : 'disabled'}>
                <span>${isVoted ? '🎧 선택함' : '🎵 투표하기'}</span>
                <span>${votedBy.length}표</span>
              </button>
            </div>
          </div>
        </article>`;
      })
      .join('');
  }

  /* ── 탭 4: 제작 현황 ────────────────────────────────────────────────────── */
  function topBySection(items, key, val) {
    const filtered = items
      .filter((x) => x[key] === val)
      .slice()
      .sort((a, b) => (b.votedBy ? b.votedBy.length : 0) - (a.votedBy ? a.votedBy.length : 0));
    return filtered[0] || null;
  }

  function renderStudioDashboard() {
    const { posts, phrases, songs } = state.data;

    const topOpening = topBySection(phrases, 'section', 'opening');
    const topEnding = topBySection(phrases, 'section', 'ending');
    const topEmotional = topBySection(songs, 'mood', 'emotional');
    const topUpbeat = topBySection(songs, 'mood', 'upbeat');

    const combos = [
      {
        label: '🌅 오프닝 1위 문구',
        main: topOpening ? `“${topOpening.text}”` : '아직 후보가 없어요',
        sub: topOpening ? `${topOpening.votedBy.length}표 · ${topOpening.authorClass} ${topOpening.authorName}` : '',
      },
      {
        label: '🎉 엔딩 1위 문구',
        main: topEnding ? `“${topEnding.text}”` : '아직 후보가 없어요',
        sub: topEnding ? `${topEnding.votedBy.length}표 · ${topEnding.authorClass} ${topEnding.authorName}` : '',
      },
      {
        label: '💧 감동·회상 1위 음악',
        main: topEmotional ? `${topEmotional.artist} - ${topEmotional.title}` : '아직 후보가 없어요',
        sub: topEmotional ? `${topEmotional.votedBy.length}표 획득` : '',
      },
      {
        label: '🎉 신남·하이라이트 1위 음악',
        main: topUpbeat ? `${topUpbeat.artist} - ${topUpbeat.title}` : '아직 후보가 없어요',
        sub: topUpbeat ? `${topUpbeat.votedBy.length}표 획득` : '',
      },
    ];

    el('topComboPreview').innerHTML = combos
      .map(
        (c) => `<div class="combo-box">
          <div class="combo-label">${escapeHtml(c.label)}</div>
          <div class="combo-main">${escapeHtml(c.main)}</div>
          ${c.sub ? `<div class="combo-sub">${escapeHtml(c.sub)}</div>` : ''}
        </div>`
      )
      .join('');

    el('sectionProgressGrid').innerHTML = CONFIG.VIDEO_SECTIONS.map((sec) => {
      const cnt = posts.filter((p) => p.section === sec.id).length;
      const pct = Math.min(100, cnt * 25);
      return `<div class="sec-box">
        <div class="sec-box-top">
          <span>${escapeHtml(sec.emoji)} ${escapeHtml(sec.label)}</span>
          <span>${cnt}건</span>
        </div>
        <div class="vote-progress-track">
          <div class="vote-progress-fill" style="width:${pct}%"></div>
        </div>
      </div>`;
    }).join('');

    const classScores = {};
    CONFIG.CLASSES.forEach((cls) => {
      classScores[cls] = 0;
    });
    [...posts, ...phrases, ...songs].forEach((item) => {
      if (item.authorClass) {
        classScores[item.authorClass] = (classScores[item.authorClass] || 0) + 1;
      }
    });
    const ranked = Object.entries(classScores).sort((a, b) => b[1] - a[1]);
    const maxScore = Math.max(1, ...ranked.map((r) => r[1]));

    el('classParticipationList').innerHTML = ranked
      .map(([cls, score]) => {
        const w = Math.round((score / maxScore) * 100);
        return `<div class="class-rank-row">
          <span class="class-rank-name">${escapeHtml(cls)}</span>
          <div class="class-rank-bar-bg">
            <div class="class-rank-bar-fill" style="width:${w}%"></div>
          </div>
          <span class="class-rank-score">${score}건</span>
        </div>`;
      })
      .join('');
  }

  /* ── 관리자 모달 ────────────────────────────────────────────────────────── */
  function openAdminModal() {
    const { settings, consentCount } = state.data;
    el('adminStageSelect').value = String(settings.currentStage || 1);
    el('adminVotingOpen').value = settings.votingOpen !== false ? 'true' : 'false';
    el('adminNoticeInput').value = settings.notice || '';
    el('adminConsentSummary').textContent = `사전 동의서 서명 완료 학생 수: ${consentCount}건`;
    el('resetDemoBtn').classList.toggle('hidden', state.mode !== 'demo');

    renderAdminReportsList();
    renderAdminModerationList();
    openModal('adminModal');
  }

  function renderAdminReportsList() {
    const list = state.data.reports || [];
    if (list.length === 0) {
      el('adminReportsList').innerHTML =
        '<div class="mod-item"><span class="mod-item-text">접수된 신고가 아직 없습니다 ✨</span></div>';
      return;
    }
    el('adminReportsList').innerHTML = list
      .map((r) => {
        const post = state.data.posts.find((p) => p.id === r.postId);
        const targetLabel = post ? `${post.authorClass} ${post.authorName}: ${post.caption}` : r.postId;
        return `<div class="mod-item">
          <span class="mod-item-text">[${escapeHtml(r.reason)}] ${escapeHtml(r.reporterClass)} ${escapeHtml(r.reporterName)} 신고 → ${escapeHtml(targetLabel)}</span>
          ${
            post
              ? `<button type="button" class="mod-del-btn" data-admin-del-type="post" data-admin-del-id="${escapeHtml(r.postId)}">글 숨김/삭제</button>`
              : ''
          }
        </div>`;
      })
      .join('');
  }

  function renderAdminModerationList() {
    const items = [
      ...state.data.posts.map((p) => ({
        type: 'post',
        id: p.id,
        label: `[사진/소식] ${p.authorClass} ${p.authorName}: ${p.caption}`,
      })),
      ...state.data.phrases.map((p) => ({
        type: 'phrase',
        id: p.id,
        label: `[문구] ${p.text} (${(p.votedBy || []).length}표)`,
      })),
      ...state.data.songs.map((s) => ({
        type: 'song',
        id: s.id,
        label: `[음악] ${s.artist} - ${s.title} (${(s.votedBy || []).length}표)`,
      })),
    ];

    el('adminModerationList').innerHTML = items
      .map(
        (it) => `<div class="mod-item">
          <span class="mod-item-text">${escapeHtml(it.label)}</span>
          <button type="button" class="mod-del-btn" data-admin-del-type="${escapeHtml(it.type)}" data-admin-del-id="${escapeHtml(it.id)}">삭제</button>
        </div>`
      )
      .join('');
  }

  async function copyVoteSummary() {
    const topPhrases = state.data.phrases
      .slice()
      .sort((a, b) => (b.votedBy ? b.votedBy.length : 0) - (a.votedBy ? a.votedBy.length : 0))
      .slice(0, 5);
    const topSongs = state.data.songs
      .slice()
      .sort((a, b) => (b.votedBy ? b.votedBy.length : 0) - (a.votedBy ? a.votedBy.length : 0))
      .slice(0, 5);

    const lines = [
      `[${CONFIG.SITE_TITLE} 투표 요약]`,
      '',
      '💬 인기 졸업 문구 TOP 5',
      ...topPhrases.map((p, i) => `${i + 1}. "${p.text}" (${(p.votedBy || []).length}표)`),
      '',
      '🎵 인기 배경음악 TOP 5',
      ...topSongs.map((s, i) => `${i + 1}. ${s.artist} - ${s.title} (${(s.votedBy || []).length}표)`),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('투표 결과 요약을 클립보드에 복사했어요!');
    } catch (_) {
      showToast('복사에 실패했습니다. 브라우저 권한을 확인해 주세요.', true);
    }
  }

  /* ── 새 게시물 열기 헬퍼 ────────────────────────────────────────────────── */
  function handleOpenNewPost() {
    requireConsentAndProfile(() => {
      el('postForm').reset();
      clearPendingImage();
      openModal('postModal');
    });
  }

  function clearPendingImage() {
    state.rawImageFile = null;
    state.selectedFilter = 'none';
    state.pendingImage = null;
    el('postImageInput').value = '';
    el('photoPreviewImg').src = '';
    el('photoPreviewImg').style.filter = 'none';
    el('photoPreviewWrap').classList.add('hidden');
    el('photoFilterSection').classList.add('hidden');
    el('photoPlaceholder').classList.remove('hidden');
    renderPhotoFilterBar();
  }

  async function triggerLike(postId, showBurst) {
    if (showBurst) {
      const burst = el(`burst-${postId}`);
      if (burst) {
        burst.classList.remove('animate');
        void burst.offsetWidth;
        burst.classList.add('animate');
      }
    }
    try {
      const res = await api.toggleLike(postId, state.clientId);
      const post = state.data.posts.find((p) => p.id === postId);
      if (post && Array.isArray(res.likedBy)) {
        post.likedBy = res.likedBy;
        renderFeed();
      } else {
        await refreshAll();
      }
    } catch (err) {
      showToast(err.message || '좋아요 처리 실패', true);
    }
  }

  /* ── 이벤트 바인딩 ──────────────────────────────────────────────────────── */
  function bindEvents() {
    el('connectionBadge').addEventListener('click', refreshAll);
    el('retryConnectBtn').addEventListener('click', refreshAll);
    el('refreshFeedBtn').addEventListener('click', async () => {
      await refreshAll();
      showToast('피드를 새로고침했어요!');
    });

    el('staffPassBtn').addEventListener('click', () => {
      if (!hasValidConsent()) {
        openConsentModal(true);
        return;
      }
      openProfileModal();
    });
    el('viewConsentFromProfileBtn').addEventListener('click', () => {
      closeModal('profileModal');
      openConsentModal(false);
    });
    el('adminBtn').addEventListener('click', openAdminModal);

    // 탭 전환
    document.querySelectorAll('.tab-btn, .mobile-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // 새 게시물 열기 (헤더 +, 스토리 바, 모바일 중앙 +)
    el('headerNewPostBtn').addEventListener('click', handleOpenNewPost);
    el('openNewPostBtn').addEventListener('click', handleOpenNewPost);
    el('mobileNewPostBtn').addEventListener('click', handleOpenNewPost);

    // 모달 닫기 (사전 동의 잠금 중에는 닫기 차단)
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          closeModal(backdrop.id);
        }
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.consentLocked) {
        e.preventDefault();
        showToast('이용 약속에 모두 동의해야 시작할 수 있어요!', true);
      }
    });

    // 사전 동의 모달 인터랙션
    el('consentItemsList').addEventListener('change', updateConsentFormState);
    el('consentClass').addEventListener('change', updateConsentFormState);
    el('consentName').addEventListener('input', updateConsentFormState);
    el('consentAvatarPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('.avatar-option');
      if (!btn) return;
      el('consentAvatarPicker')
        .querySelectorAll('.avatar-option')
        .forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });

    el('consentForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const boxes = Array.from(el('consentItemsList').querySelectorAll('.consent-checkbox'));
      if (!boxes.every((b) => b.checked)) {
        showToast('5가지 약속에 모두 체크해 주세요!', true);
        return;
      }
      const className = el('consentClass').value;
      const name = el('consentName').value.trim();
      if (!name) {
        showToast('이름을 입력해 주세요!', true);
        return;
      }
      const selectedAv = el('consentAvatarPicker').querySelector('.avatar-option.selected');
      const avatar = selectedAv ? selectedAv.dataset.avatar : CONFIG.AVATARS[0];

      saveProfile({ className, name, avatar });
      saveConsent({
        version: CONFIG.CONSENT_VERSION,
        agreedAt: new Date().toISOString(),
        className,
        name,
      });

      state.consentLocked = false;
      closeModal('consentModal');
      showToast('🎉 약속에 동의해 주어 고마워요! 퇴계스타그램을 시작합니다!');

      api
        .recordConsent({
          clientId: state.clientId,
          authorClass: className,
          authorName: name,
          consentVersion: CONFIG.CONSENT_VERSION,
        })
        .catch(() => {});

      if (state.pendingAction) {
        const cb = state.pendingAction;
        state.pendingAction = null;
        cb(state.profile);
      }
    });

    // 스태프 아바타 선택 & 프로필 저장
    el('avatarPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('.avatar-option');
      if (!btn) return;
      el('avatarPicker')
        .querySelectorAll('.avatar-option')
        .forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });

    el('profileForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const className = el('profileClass').value;
      const name = el('profileName').value.trim();
      const selected = el('avatarPicker').querySelector('.avatar-option.selected');
      const avatar = selected ? selected.dataset.avatar : CONFIG.AVATARS[0];
      if (!name) {
        showToast('이름을 입력해 주세요!', true);
        return;
      }
      saveProfile({ className, name, avatar });
      closeModal('profileModal');
      showToast(`${className} ${name} 프로필이 저장되었어요!`);
      if (state.pendingAction) {
        const cb = state.pendingAction;
        state.pendingAction = null;
        cb(state.profile);
      }
    });

    // 스토리 하이라이트 바 클릭
    el('storyBar').addEventListener('click', (e) => {
      const addBtn = e.target.closest('[data-story-action="add"]');
      if (addBtn) {
        handleOpenNewPost();
        return;
      }
      const filterBtn = e.target.closest('[data-feed-filter]');
      if (filterBtn) {
        state.feedFilter = filterBtn.dataset.feedFilter;
        renderStoryBar();
        renderFeed();
      }
    });

    // 사진 업로드 & 인스타 필터 적용
    el('photoDropzone').addEventListener('click', (e) => {
      if (e.target.closest('#removePhotoBtn')) return;
      el('postImageInput').click();
    });

    el('postImageInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const preview = await global.compressImageFile(file, 1080, 0.82, 'none');
        state.rawImageFile = file;
        state.selectedFilter = 'none';
        state.pendingImage = preview;
        el('photoPreviewImg').src = preview.dataUrl;
        el('photoPreviewImg').style.filter = 'none';
        el('photoPlaceholder').classList.add('hidden');
        el('photoPreviewWrap').classList.remove('hidden');
        el('photoFilterSection').classList.remove('hidden');
        renderPhotoFilterBar();
      } catch (err) {
        showToast(err.message || '사진을 불러오지 못했습니다.', true);
      }
    });

    el('photoFilterBar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-photo-filter]');
      if (!btn) return;
      state.selectedFilter = btn.dataset.photoFilter;
      const found = CONFIG.PHOTO_FILTERS.find((f) => f.id === state.selectedFilter);
      el('photoPreviewImg').style.filter = found ? found.css : 'none';
      renderPhotoFilterBar();
    });

    el('removePhotoBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      clearPendingImage();
    });

    el('hashtagBar').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-add-tag]');
      if (!chip) return;
      const tag = chip.dataset.addTag;
      const ta = el('postCaption');
      const cur = ta.value.trim();
      if (!cur.includes(tag)) {
        ta.value = cur ? `${cur} ${tag}` : `${tag} `;
      }
      ta.focus();
    });

    el('postForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const caption = el('postCaption').value.trim();
      if (containsBannedWord(caption)) {
        showToast('친구를 배려해 비방·욕설 표현은 사용할 수 없어요.', true);
        return;
      }

      requireConsentAndProfile(async (profile) => {
        const btn = el('submitPostBtn');
        btn.disabled = true;
        btn.textContent = '올리는 중...';
        try {
          let imagePayload = state.pendingImage;
          if (state.rawImageFile && state.selectedFilter !== 'none') {
            const found = CONFIG.PHOTO_FILTERS.find((f) => f.id === state.selectedFilter);
            imagePayload = await global.compressImageFile(
              state.rawImageFile,
              1080,
              0.8,
              found ? found.css : 'none'
            );
          }

          await api.createPost({
            authorClass: profile.className,
            authorName: profile.name,
            authorAvatar: profile.avatar,
            category: el('postCategory').value,
            section: el('postSection').value,
            caption,
            imageBase64: imagePayload ? imagePayload.base64 : '',
            imageMimeType: imagePayload ? imagePayload.mimeType : '',
            imageFileName: imagePayload ? imagePayload.fileName : '',
            imageDataUrl: imagePayload ? imagePayload.dataUrl : '',
          });
          closeModal('postModal');
          clearPendingImage();
          await refreshAll();
          showToast('퇴계스타그램에 게시물을 공유했어요! 📸');
        } catch (err) {
          showToast(err.message || '올리기에 실패했습니다.', true);
        } finally {
          btn.disabled = false;
          btn.textContent = '공유하기';
        }
      });
    });

    // 문구 제안 모달 & 실시간 미리보기
    el('openNewPhraseBtn').addEventListener('click', () => {
      requireConsentAndProfile(() => {
        el('phraseForm').reset();
        updatePhrasePreview();
        openModal('phraseModal');
      });
    });

    el('phraseSection').addEventListener('change', updatePhrasePreview);
    el('phraseText').addEventListener('input', updatePhrasePreview);

    el('phraseForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = el('phraseText').value.trim();
      if (containsBannedWord(text)) {
        showToast('친구를 배려해 비방·욕설 표현은 사용할 수 없어요.', true);
        return;
      }
      requireConsentAndProfile(async (profile) => {
        const btn = el('submitPhraseBtn');
        btn.disabled = true;
        try {
          await api.addPhrase({
            section: el('phraseSection').value,
            text,
            authorClass: profile.className,
            authorName: profile.name,
            clientId: state.clientId,
          });
          closeModal('phraseModal');
          await refreshAll();
          showToast('졸업 문구 후보에 등록했어요! 💬');
        } catch (err) {
          showToast(err.message || '문구 등록에 실패했습니다.', true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    // 음악 추천 모달
    el('openNewSongBtn').addEventListener('click', () => {
      requireConsentAndProfile(() => {
        el('songForm').reset();
        openModal('songModal');
      });
    });

    el('songForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      requireConsentAndProfile(async (profile) => {
        const btn = el('submitSongBtn');
        btn.disabled = true;
        try {
          await api.addSong({
            mood: el('songMood').value,
            title: el('songTitle').value.trim(),
            artist: el('songArtist').value.trim(),
            reason: el('songReason').value.trim(),
            youtubeUrl: el('songYoutube').value.trim(),
            authorClass: profile.className,
            authorName: profile.name,
            clientId: state.clientId,
          });
          closeModal('songModal');
          await refreshAll();
          showToast('배경음악 후보에 등록했어요! 🎵');
        } catch (err) {
          showToast(err.message || '음악 등록에 실패했습니다.', true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    // 필터 위임 (문구 / 음악)
    el('phraseFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-phrase-filter]');
      if (!btn) return;
      state.phraseFilter = btn.dataset.phraseFilter;
      renderPhraseFilters();
      renderPhrases();
    });

    el('songFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-song-filter]');
      if (!btn) return;
      state.songFilter = btn.dataset.songFilter;
      renderSongFilters();
      renderSongs();
    });

    // 피드 내 좋아요, 댓글 포커스, 크게 보기, 신고
    el('feedGrid').addEventListener('click', (e) => {
      const likeBtn = e.target.closest('[data-like-post]');
      if (likeBtn) {
        requireConsentAndProfile(() => triggerLike(likeBtn.dataset.likePost, false));
        return;
      }

      const focusBtn = e.target.closest('[data-focus-comment]');
      if (focusBtn) {
        const input = el(`comment-input-${focusBtn.dataset.focusComment}`);
        if (input) input.focus();
        return;
      }

      const zoomBtn = e.target.closest('[data-lightbox-post]');
      if (zoomBtn) {
        const post = state.data.posts.find((p) => p.id === zoomBtn.dataset.lightboxPost);
        if (post && safeUrl(post.imageUrl)) {
          el('lightboxImg').src = safeUrl(post.imageUrl);
          el('lightboxMeta').textContent = `${post.authorAvatar || '📸'} [${post.authorClass}] ${post.authorName} · ${formatRelativeTime(post.createdAt)}`;
          el('lightboxCaption').textContent = post.caption || '';
          openModal('lightboxModal');
        }
        return;
      }

      const reportBtn = e.target.closest('[data-report-post]');
      if (reportBtn) {
        const postId = reportBtn.dataset.reportPost;
        requireConsentAndProfile(() => {
          el('reportForm').reset();
          el('reportPostId').value = postId;
          openModal('reportModal');
        });
      }
    });

    // 인스타 더블탭 좋아요
    el('feedGrid').addEventListener('dblclick', (e) => {
      if (e.target.closest('[data-lightbox-post]')) return;
      const stage = e.target.closest('[data-dbltap-like]');
      if (!stage) return;
      const postId = stage.dataset.dbltapLike;
      requireConsentAndProfile(() => triggerLike(postId, true));
    });

    // 피드 댓글 작성
    el('feedGrid').addEventListener('submit', async (e) => {
      const form = e.target.closest('[data-comment-form]');
      if (!form) return;
      e.preventDefault();
      const postId = form.dataset.commentForm;
      const input = form.querySelector('.ig-comment-input');
      const text = input.value.trim();
      if (!text) return;
      if (containsBannedWord(text)) {
        showToast('친구를 배려해 비방·욕설 표현은 사용할 수 없어요.', true);
        return;
      }

      requireConsentAndProfile(async (profile) => {
        try {
          await api.addComment({
            postId,
            authorClass: profile.className,
            authorName: profile.name,
            authorAvatar: profile.avatar,
            text,
          });
          await refreshAll();
          showToast('댓글을 게시했어요!');
        } catch (err) {
          showToast(err.message || '댓글 등록 실패', true);
        }
      });
    });

    // 게시물 신고 제출
    el('reportForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      requireConsentAndProfile(async (profile) => {
        const btn = el('submitReportBtn');
        btn.disabled = true;
        try {
          await api.reportPost({
            postId: el('reportPostId').value,
            reporterClass: profile.className,
            reporterName: profile.name,
            reason: el('reportReason').value,
            detail: el('reportDetail').value.trim(),
          });
          closeModal('reportModal');
          await refreshAll();
          showToast('선생님께 신고를 접수했어요. 확인 후 조치할게요.');
        } catch (err) {
          showToast(err.message || '신고 접수 실패', true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    // 문구 & 음악 투표
    el('phraseList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-vote-phrase]');
      if (!btn) return;
      const phraseId = btn.dataset.votePhrase;
      requireConsentAndProfile(async () => {
        try {
          const res = await api.togglePhraseVote(phraseId, state.clientId);
          const phrase = state.data.phrases.find((p) => p.id === phraseId);
          if (phrase && Array.isArray(res.votedBy)) {
            phrase.votedBy = res.votedBy;
            renderHero();
            renderPhrases();
            renderStudioDashboard();
          } else {
            await refreshAll();
          }
        } catch (err) {
          showToast(err.message || '투표 처리 실패', true);
        }
      });
    });

    el('songList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-vote-song]');
      if (!btn) return;
      const songId = btn.dataset.voteSong;
      requireConsentAndProfile(async () => {
        try {
          const res = await api.toggleSongVote(songId, state.clientId);
          const song = state.data.songs.find((s) => s.id === songId);
          if (song && Array.isArray(res.votedBy)) {
            song.votedBy = res.votedBy;
            renderHero();
            renderSongs();
            renderStudioDashboard();
          } else {
            await refreshAll();
          }
        } catch (err) {
          showToast(err.message || '투표 처리 실패', true);
        }
      });
    });

    // 관리자 기능
    el('copySummaryBtn').addEventListener('click', copyVoteSummary);

    el('adminSettingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = el('adminPinInput').value.trim();
      if (!pin) {
        showToast('관리자 PIN 번호를 입력해 주세요.', true);
        return;
      }
      try {
        await api.adminUpdateSettings(pin, {
          currentStage: Number(el('adminStageSelect').value),
          votingOpen: el('adminVotingOpen').value === 'true',
          notice: el('adminNoticeInput').value.trim(),
        });
        await refreshAll();
        closeModal('adminModal');
        showToast('제작 설정을 저장했어요!');
      } catch (err) {
        showToast(err.message || '설정 저장 실패', true);
      }
    });

    el('adminModal').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-admin-del-id]');
      if (!btn) return;
      const pin = el('adminPinInput').value.trim();
      if (!pin) {
        showToast('먼저 관리자 PIN 번호를 입력해 주세요.', true);
        return;
      }
      try {
        await api.adminDelete(pin, btn.dataset.adminDelType, btn.dataset.adminDelId);
        await refreshAll();
        renderAdminReportsList();
        renderAdminModerationList();
        showToast('항목을 삭제·숨김 처리했습니다.');
      } catch (err) {
        showToast(err.message || '삭제 실패', true);
      }
    });

    el('resetDemoBtn').addEventListener('click', () => {
      api.resetDemoData();
      refreshAll();
      renderAdminReportsList();
      renderAdminModerationList();
      showToast('미리보기 데이터를 초기 상태로 되돌렸어요.');
    });
  }

  function updatePhrasePreview() {
    const secLabel = getLabel(CONFIG.PHRASE_SECTIONS, el('phraseSection').value, '🌅 오프닝');
    const txt = el('phraseText').value.trim();
    el('previewSectionBadge').textContent = secLabel;
    el('previewPhraseText').textContent = txt
      ? `“${txt}”`
      : '여기에 입력한 문구가 영화 자막처럼 표시됩니다';
  }

  /* ── 부트스트랩 ─────────────────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', () => {
    populateStaticControls();
    initConsentAndProfile();
    bindEvents();
    refreshAll();
  });
})(window);
