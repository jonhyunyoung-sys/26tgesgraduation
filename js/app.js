/**
 * 2026 6학년 졸업 영상 제작소 — 프론트엔드 메인 앱 로직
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
    data: {
      posts: [],
      comments: [],
      phrases: [],
      songs: [],
      padlet: { enabled: false, boardId: CONFIG.PADLET_BOARD_ID, liveUrl: CONFIG.PADLET_BOARD_URL },
      settings: { currentStage: 1, votingOpen: true, notice: '' },
    },
    expandedComments: new Set(),
    pendingImage: null, // { base64, mimeType, dataUrl, fileName }
    pendingAction: null,
  };

  /* ── 유틸리티 & 보안 (XSS 방지) ─────────────────────────────────────────── */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
    return `${d.getMonth() + 1}.${d.getDate()}`;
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
    }, 2800);
  }

  /* ── 클라이언트 ID & 스태프 프로필 ─────────────────────────────────────── */
  function initClientIdentity() {
    let cid = localStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID);
    if (!cid) {
      cid = `stu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(CONFIG.STORAGE_KEYS.CLIENT_ID, cid);
    }
    state.clientId = cid;

    try {
      const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.PROFILE);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.name && parsed.className) {
          state.profile = parsed;
        }
      }
    } catch (_) {
      state.profile = null;
    }
    renderProfileButton();
  }

  function saveProfile(profile) {
    state.profile = profile;
    localStorage.setItem(CONFIG.STORAGE_KEYS.PROFILE, JSON.stringify(profile));
    renderProfileButton();
  }

  function renderProfileButton() {
    const avatarEl = el('staffPassAvatar');
    const labelEl = el('staffPassLabel');
    if (state.profile) {
      avatarEl.textContent = state.profile.avatar || '🎬';
      labelEl.textContent = `${state.profile.className} ${state.profile.name}`;
    } else {
      avatarEl.textContent = '👤';
      labelEl.textContent = '스태프 등록';
    }
  }

  function requireProfile(callback) {
    if (state.profile && state.profile.name) {
      callback(state.profile);
      return;
    }
    state.pendingAction = callback;
    openProfileModal();
    showToast('먼저 반과 이름을 등록해 주세요!');
  }

  /* ── 모달 제어 ──────────────────────────────────────────────────────────── */
  function openModal(id) {
    const modal = el(id);
    if (modal) modal.classList.remove('hidden');
  }

  function closeModal(id) {
    const modal = el(id);
    if (modal) modal.classList.add('hidden');
  }

  function openProfileModal() {
    const classSel = el('profileClass');
    const nameInput = el('profileName');
    const selectedAvatar = (state.profile && state.profile.avatar) || CONFIG.AVATARS[0];

    classSel.value = (state.profile && state.profile.className) || CONFIG.CLASSES[0];
    nameInput.value = (state.profile && state.profile.name) || '';

    const picker = el('avatarPicker');
    picker.innerHTML = CONFIG.AVATARS.map(
      (av) =>
        `<button type="button" class="avatar-option${av === selectedAvatar ? ' selected' : ''}" data-avatar="${escapeHtml(av)}">${escapeHtml(av)}</button>`
    ).join('');

    openModal('profileModal');
    setTimeout(() => nameInput.focus(), 50);
  }

  /* ── 초기 셀렉트/필터 옵션 채우기 ──────────────────────────────────────── */
  function populateStaticControls() {
    el('siteTitle').textContent = CONFIG.SITE_TITLE;
    el('siteSubtitle').textContent = CONFIG.SITE_SUBTITLE;

    el('profileClass').innerHTML = CONFIG.CLASSES.map(
      (c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
    ).join('');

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
          '우리 손으로 만드는 6학년 졸업 영상! 사진도 올리고 문구·노래에 투표해 주세요 🎬',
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
    renderFeedFilters();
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
      const boardHref = safeUrl(padlet.liveUrl) || CONFIG.PADLET_BOARD_URL;
      pBtn.href = boardHref;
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

  /* ── 탭 1: 제작 피드 ───────────────────────────────────────────────────── */
  function renderFeedFilters() {
    el('feedFilters').innerHTML = CONFIG.POST_CATEGORIES.map(
      (cat) =>
        `<button type="button" class="filter-chip${state.feedFilter === cat.id ? ' active' : ''}" data-feed-filter="${escapeHtml(cat.id)}">${escapeHtml(cat.emoji)} ${escapeHtml(cat.label)}</button>`
    ).join('');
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
        const showComments = state.expandedComments.has(post.id) || postComments.length > 0;
        const imgSrc = safeUrl(post.imageUrl);
        const driveId = extractDriveFileId(imgSrc);
        const catLabel = getLabel(CONFIG.POST_CATEGORIES, post.category, '📸 소식');
        const secLabel = getLabel(CONFIG.VIDEO_SECTIONS, post.section, '');

        return `
        <article class="post-card" data-post-id="${escapeHtml(post.id)}">
          <div class="post-head">
            <div class="post-author">
              <div class="avatar-circle">${escapeHtml(post.authorAvatar || '🎬')}</div>
              <div class="author-meta">
                <div class="author-name-line">
                  <span class="class-pill">${escapeHtml(post.authorClass)}</span>
                  <span>${escapeHtml(post.authorName)}</span>
                </div>
                <div class="post-time">${escapeHtml(formatRelativeTime(post.createdAt))}</div>
              </div>
            </div>
            <div class="post-tags">
              <span class="tag-badge">${escapeHtml(catLabel)}</span>
              ${secLabel ? `<span class="tag-badge is-section">${escapeHtml(secLabel)}</span>` : ''}
            </div>
          </div>

          ${
            imgSrc
              ? `<div class="post-photo-wrap" data-lightbox-post="${escapeHtml(post.id)}">
                  <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(post.authorName)}의 졸업 영상 사진" loading="lazy" data-drive-id="${escapeHtml(driveId)}" />
                </div>`
              : ''
          }

          <div class="post-body">
            <p class="post-caption">${escapeHtml(post.caption)}</p>
          </div>

          <div class="post-actions">
            <button type="button" class="like-btn${isLiked ? ' is-liked' : ''}" data-like-post="${escapeHtml(post.id)}">
              <span>${isLiked ? '❤️' : '🤍'}</span>
              <span>응원해요 ${likedBy.length}</span>
            </button>
            <button type="button" class="comment-toggle-btn" data-toggle-comments="${escapeHtml(post.id)}">
              <span>💬</span>
              <span>댓글 ${postComments.length}</span>
            </button>
            ${
              safeUrl(post.padletUrl)
                ? `<a class="post-padlet-link" href="${escapeHtml(safeUrl(post.padletUrl))}" target="_blank" rel="noopener noreferrer">📌 패들렛 ↗</a>`
                : ''
            }
          </div>

          <div class="post-comments-box${showComments ? '' : ' hidden'}" id="comments-box-${escapeHtml(post.id)}">
            ${
              postComments.length > 0
                ? `<div class="comment-list">
                    ${postComments
                      .map(
                        (c) => `<div class="comment-item">
                          <span class="comment-author">${escapeHtml(c.authorAvatar || '💬')} [${escapeHtml(c.authorClass)}] ${escapeHtml(c.authorName)}</span>
                          <span>${escapeHtml(c.text)}</span>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
            <form class="comment-form" data-comment-form="${escapeHtml(post.id)}">
              <input type="text" class="comment-input" maxlength="120" placeholder="응원이나 한마디 남기기..." required />
              <button type="submit" class="comment-submit">등록</button>
            </form>
          </div>
        </article>`;
      })
      .join('');

    // Google Drive 이미지 썸네일 실패 시 대체 URL 적용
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
            <span class="cinema-sub">2026 6학년 졸업 기념 영상</span>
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

  /* ── 탭 4: 제작 현황 & 실시간 1위 조합 ─────────────────────────────────── */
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

  /* ── 관리자 모달 렌더링 & 요약 복사 ────────────────────────────────────── */
  function openAdminModal() {
    const { settings } = state.data;
    el('adminStageSelect').value = String(settings.currentStage || 1);
    el('adminVotingOpen').value = settings.votingOpen !== false ? 'true' : 'false';
    el('adminNoticeInput').value = settings.notice || '';
    el('resetDemoBtn').classList.toggle('hidden', state.mode !== 'demo');

    renderAdminModerationList();
    openModal('adminModal');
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

  /* ── 이벤트 바인딩 ──────────────────────────────────────────────────────── */
  function bindEvents() {
    // 상단 연결 배지 & 재연결
    el('connectionBadge').addEventListener('click', refreshAll);
    el('retryConnectBtn').addEventListener('click', refreshAll);
    el('refreshFeedBtn').addEventListener('click', async () => {
      await refreshAll();
      showToast('피드를 새로고침했어요!');
    });

    // 스태프 등록 & 관리자 버튼
    el('staffPassBtn').addEventListener('click', openProfileModal);
    el('adminBtn').addEventListener('click', openAdminModal);

    // 탭 전환 (데스크톱 & 모바일)
    document.querySelectorAll('.tab-btn, .mobile-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // 모달 닫기
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // 스태프 아바타 선택 & 저장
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
      showToast(`${className} ${name} 스태프 등록 완료!`);
      if (state.pendingAction) {
        const cb = state.pendingAction;
        state.pendingAction = null;
        cb(state.profile);
      }
    });

    // 새 글 모달 열기 & 이미지 첨부
    el('openNewPostBtn').addEventListener('click', () => {
      requireProfile(() => {
        el('postForm').reset();
        clearPendingImage();
        openModal('postModal');
      });
    });

    el('photoDropzone').addEventListener('click', (e) => {
      if (e.target.closest('#removePhotoBtn')) return;
      el('postImageInput').click();
    });

    el('postImageInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const compressed = await global.compressImageFile(file);
        state.pendingImage = compressed;
        el('photoPreviewImg').src = compressed.dataUrl;
        el('photoPlaceholder').classList.add('hidden');
        el('photoPreviewWrap').classList.remove('hidden');
      } catch (err) {
        showToast(err.message || '사진을 불러오지 못했습니다.', true);
      }
    });

    el('removePhotoBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      clearPendingImage();
    });

    el('postForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      requireProfile(async (profile) => {
        const btn = el('submitPostBtn');
        btn.disabled = true;
        btn.textContent = '올리는 중...';
        try {
          await api.createPost({
            authorClass: profile.className,
            authorName: profile.name,
            authorAvatar: profile.avatar,
            category: el('postCategory').value,
            section: el('postSection').value,
            caption: el('postCaption').value.trim(),
            imageBase64: state.pendingImage ? state.pendingImage.base64 : '',
            imageMimeType: state.pendingImage ? state.pendingImage.mimeType : '',
            imageFileName: state.pendingImage ? state.pendingImage.fileName : '',
            imageDataUrl: state.pendingImage ? state.pendingImage.dataUrl : '',
          });
          closeModal('postModal');
          clearPendingImage();
          await refreshAll();
          showToast('제작 피드에 소식을 올렸어요! 🎉');
        } catch (err) {
          showToast(err.message || '올리기에 실패했습니다.', true);
        } finally {
          btn.disabled = false;
          btn.textContent = '피드에 올리기';
        }
      });
    });

    // 문구 제안 모달 & 실시간 미리보기
    el('openNewPhraseBtn').addEventListener('click', () => {
      requireProfile(() => {
        el('phraseForm').reset();
        updatePhrasePreview();
        openModal('phraseModal');
      });
    });

    el('phraseSection').addEventListener('change', updatePhrasePreview);
    el('phraseText').addEventListener('input', updatePhrasePreview);

    el('phraseForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      requireProfile(async (profile) => {
        const btn = el('submitPhraseBtn');
        btn.disabled = true;
        try {
          await api.addPhrase({
            section: el('phraseSection').value,
            text: el('phraseText').value.trim(),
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
      requireProfile(() => {
        el('songForm').reset();
        openModal('songModal');
      });
    });

    el('songForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      requireProfile(async (profile) => {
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

    // 필터 위임
    el('feedFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-feed-filter]');
      if (!btn) return;
      state.feedFilter = btn.dataset.feedFilter;
      renderFeedFilters();
      renderFeed();
    });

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

    // 피드 내 좋아요 / 댓글 토글 / 라이트박스
    el('feedGrid').addEventListener('click', async (e) => {
      const likeBtn = e.target.closest('[data-like-post]');
      if (likeBtn) {
        const postId = likeBtn.dataset.likePost;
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
        return;
      }

      const toggleBtn = e.target.closest('[data-toggle-comments]');
      if (toggleBtn) {
        const postId = toggleBtn.dataset.toggleComments;
        const box = el(`comments-box-${postId}`);
        if (box) {
          box.classList.toggle('hidden');
          if (!box.classList.contains('hidden')) {
            state.expandedComments.add(postId);
          } else {
            state.expandedComments.delete(postId);
          }
        }
        return;
      }

      const photoWrap = e.target.closest('[data-lightbox-post]');
      if (photoWrap) {
        const post = state.data.posts.find((p) => p.id === photoWrap.dataset.lightboxPost);
        if (post && safeUrl(post.imageUrl)) {
          el('lightboxImg').src = safeUrl(post.imageUrl);
          el('lightboxMeta').textContent = `${post.authorAvatar || '🎬'} [${post.authorClass}] ${post.authorName} · ${formatRelativeTime(post.createdAt)}`;
          el('lightboxCaption').textContent = post.caption || '';
          openModal('lightboxModal');
        }
      }
    });

    // 피드 댓글 작성
    el('feedGrid').addEventListener('submit', async (e) => {
      const form = e.target.closest('[data-comment-form]');
      if (!form) return;
      e.preventDefault();
      const postId = form.dataset.commentForm;
      const input = form.querySelector('.comment-input');
      const text = input.value.trim();
      if (!text) return;

      requireProfile(async (profile) => {
        try {
          state.expandedComments.add(postId);
          await api.addComment({
            postId,
            authorClass: profile.className,
            authorName: profile.name,
            authorAvatar: profile.avatar,
            text,
          });
          await refreshAll();
          showToast('댓글을 남겼어요!');
        } catch (err) {
          showToast(err.message || '댓글 등록 실패', true);
        }
      });
    });

    // 문구 & 음악 투표
    el('phraseList').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-vote-phrase]');
      if (!btn) return;
      const phraseId = btn.dataset.votePhrase;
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

    el('songList').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-vote-song]');
      if (!btn) return;
      const songId = btn.dataset.voteSong;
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

    el('adminModerationList').addEventListener('click', async (e) => {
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
        renderAdminModerationList();
        showToast('항목을 삭제했습니다.');
      } catch (err) {
        showToast(err.message || '삭제 실패', true);
      }
    });

    el('resetDemoBtn').addEventListener('click', () => {
      api.resetDemoData();
      refreshAll();
      renderAdminModerationList();
      showToast('미리보기 데이터를 초기 상태로 되돌렸어요.');
    });
  }

  function clearPendingImage() {
    state.pendingImage = null;
    el('postImageInput').value = '';
    el('photoPreviewImg').src = '';
    el('photoPreviewWrap').classList.add('hidden');
    el('photoPlaceholder').classList.remove('hidden');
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
    initClientIdentity();
    bindEvents();
    refreshAll();
  });
})(window);
