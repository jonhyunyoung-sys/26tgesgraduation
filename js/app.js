/**
 * 퇴계스타그램 — 퇴계초 6학년 졸업 영상 제작소 프론트엔드 메인 앱 로직
 */
(function (global) {
  'use strict';

  const CONFIG = global.APP_CONFIG;
  const api = new global.ApiClient();

  const pendingChoices = new Set();
  let viewRevision = 0;
  let fileRevision = 0;
  let videoObjectUrl = '';
  let storyIndex = 0;
  const state = {
    mode: 'connecting',
    activeTab: 'home',
    feedFilter: 'all',
    feedAudience: 'all',
    feedQuery: '',
    feedFormat: 'all',
    feedSort: 'newest',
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
      settings: { votingOpen: true, notice: '' },
    },
    rawImageFile: null,
    selectedFilter: 'none',
    pendingImage: null,
    pendingAvatar: null, // { base64, mimeType, dataUrl, fileName }
    pendingAvatarClear: false,
    pendingClassPhoto: null,
    clearClassPhoto: false,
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
    if (/^\/(?:media|avatar|class-avatar)\/[a-f0-9]{24}$/.test(trimmed)) return trimmed;
    if (
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://') ||
      (!CONFIG.PRIVATE && /^data:video\/(mp4|webm);base64,/.test(trimmed)) ||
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
    let cid = sessionStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID);
    if (!cid) {
      cid = `stu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(CONFIG.STORAGE_KEYS.CLIENT_ID, cid);
    }
    state.clientId = cid;

    try {
      const rawProf = sessionStorage.getItem(CONFIG.STORAGE_KEYS.PROFILE);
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
      const rawConsent = sessionStorage.getItem(CONFIG.STORAGE_KEYS.CONSENT);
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

    if (CONFIG.PAGES_PREVIEW) {
      el('pagesHomeLink').classList.remove('hidden');
    } else if (!state.consent) {
      openConsentModal(true);
    }
  }

  function hasValidConsent() {
    return Boolean(state.consent && state.consent.version === CONFIG.CONSENT_VERSION);
  }

  function saveProfile(profile) {
    state.profile = profile;
    if (!CONFIG.PRIVATE) sessionStorage.setItem(CONFIG.STORAGE_KEYS.PROFILE, JSON.stringify(profile));
    renderProfileButton();
  }

  function saveConsent(consentData) {
    state.consent = consentData;
    if (!CONFIG.PRIVATE) sessionStorage.setItem(CONFIG.STORAGE_KEYS.CONSENT, JSON.stringify(consentData));
  }

  function renderAvatarMarkup(avatarUrl, fallbackEmoji) {
    const safeAvatar = safeUrl(avatarUrl);
    if (safeAvatar) {
      return `<img class="avatar-photo-img" src="${escapeHtml(safeAvatar)}" alt="프로필 사진" loading="lazy" />`;
    }
    return escapeHtml(fallbackEmoji || '📸');
  }

  function renderProfileButton() {
    const avatarEl = el('staffPassAvatar');
    const labelEl = el('staffPassLabel');
    if (state.profile) {
      avatarEl.innerHTML = renderAvatarMarkup(state.profile.avatarUrl, state.profile.avatar || '📸');
      labelEl.textContent = `${state.profile.className} ${state.profile.displayName || state.profile.name}`;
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
    if (id === 'postModal') clearPendingImage();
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
    const nameVal = (state.profile && state.profile.name) || (CONFIG.PAGES_PREVIEW ? '연습 스태프' : '');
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

  function updateProfileAvatarPreview() {
    const previewEl = el('profileAvatarPreview');
    const clearBtn = el('clearAvatarPhotoBtn');
    const selectedEmojiBtn = el('avatarPicker').querySelector('.avatar-option.selected');
    const emoji = (selectedEmojiBtn && selectedEmojiBtn.dataset.avatar) ||
      (state.profile && state.profile.avatar) ||
      CONFIG.AVATARS[0];

    if (state.pendingAvatar && state.pendingAvatar.dataUrl) {
      previewEl.innerHTML = renderAvatarMarkup(state.pendingAvatar.dataUrl, emoji);
      clearBtn.classList.remove('hidden');
      return;
    }
    if (!state.pendingAvatarClear && state.profile && safeUrl(state.profile.avatarUrl)) {
      previewEl.innerHTML = renderAvatarMarkup(state.profile.avatarUrl, emoji);
      clearBtn.classList.remove('hidden');
      return;
    }
    previewEl.textContent = emoji;
    clearBtn.classList.add('hidden');
  }

  function openProfileModal() {
    const classSel = el('profileClass');
    const nameInput = el('profileName');
    const selectedAvatar = (state.profile && state.profile.avatar) || CONFIG.AVATARS[0];

    state.pendingAvatar = null;
    state.pendingAvatarClear = false;
    if (el('avatarFileInput')) el('avatarFileInput').value = '';

    classSel.value = (state.profile && state.profile.className) || CONFIG.CLASSES[0];
    nameInput.value = (state.profile && state.profile.name) || '';

    el('avatarPicker').innerHTML = CONFIG.AVATARS.map(
      (av) =>
        `<button type="button" class="avatar-option${av === selectedAvatar ? ' selected' : ''}" data-avatar="${escapeHtml(av)}">${escapeHtml(av)}</button>`
    ).join('');

    updateProfileAvatarPreview();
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
      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`)
      .join('');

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
    const revision = ++viewRevision;
    let result;
    try { result = await api.fetchAll(); }
    catch (err) { showToast(err.message, true); return; }
    if (revision !== viewRevision || pendingChoices.size) return;
    state.mode = result.mode;
    state.data = normalizeData(result.data);
    if (result.data.profile) saveProfile({...state.profile, ...result.data.profile});
    setConnectionBadge(result.mode);
    renderAll();
  }

  function normalizeData(raw) {
    const d = raw || {};
    return {
      participation: d.participation || [],
      rosterClasses: d.rosterClasses,
      wallet: d.wallet || {balance:0,earned:0,bonus:{song:0,phrase:0},owned:[],shop:{}},
      revision: d.revision,
      posts: Array.isArray(d.posts) ? d.posts : [],
      comments: Array.isArray(d.comments) ? d.comments : [],
      phrases: Array.isArray(d.phrases) ? d.phrases : [],
      songs: Array.isArray(d.songs) ? d.songs : [],
      reports: Array.isArray(d.reports) ? d.reports : [],
      consentCount: Number(d.consentCount || 0),
      settings: {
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
    renderRankings();
    renderHomeVoteSpotlight();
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
      phrases.reduce((acc, p) => acc + count(p), 0) +
      songs.reduce((acc, s) => acc + count(s), 0);
    el('statVotesCount').textContent = totalVotes;

    const open = settings.votingOpen !== false;
    [el('phraseVotingStatus'), el('songVotingStatus'), el('homeVotingStatus')].forEach((pill) => {
      if (!pill) return;
      pill.className = `voting-pill ${open ? 'is-open' : 'is-closed'}`;
      pill.textContent = open ? '투표 진행 중' : '투표 마감됨';
    });

    renderBudgets();
  }

  function renderHomeVoteSpotlight() {
    const topSongsEl = el('homeTopSongs');
    const topPhrasesEl = el('homeTopPhrases');
    const budgetEl = el('homeVoteBudget');
    const footerEl = el('homeClassBoost');
    if (!topSongsEl || !topPhrasesEl) return;

    const row = myRoom();
    if (budgetEl) {
      budgetEl.textContent = `🎵 음악 남은 표 ${remaining('song')}/${voteLimit('song')} · 💬 문구 남은 표 ${remaining('phrase')}/${voteLimit('phrase')}`;
    }

    const medals = ['🥇', '🥈', '🥉'];
    const songs = (state.data.songs || []).slice().sort((a, b) => count(b) - count(a)).slice(0, 3);
    const maxSongVotes = Math.max(1, ...songs.map((s) => count(s)));

    topSongsEl.innerHTML = songs.length
      ? songs
          .map((song, idx) => {
            const votes = count(song);
            const pct = Math.round((votes / maxSongVotes) * 100);
            const isVoted = mine(song);
            return `
            <div class="spotlight-row" data-jump-tab="music" role="button" tabindex="0">
              <div class="spotlight-row-top">
                <div class="spotlight-rank-name">
                  <span class="spotlight-medal">${medals[idx] || `${idx + 1}.`}</span>
                  <span class="spotlight-item-title">${escapeHtml(song.title)}</span>
                </div>
                <span class="spotlight-votes-pill">${isVoted ? '✅ ' : ''}${votes}표</span>
              </div>
              <div class="spotlight-item-sub">${escapeHtml(song.artist)} · ${escapeHtml(getLabel(CONFIG.SONG_MOODS, song.mood, '🎵 음악'))}</div>
              <div class="vote-progress-track"><div class="vote-progress-fill" style="width:${pct}%"></div></div>
            </div>`;
          })
          .join('')
      : '<div class="spotlight-empty">아직 추천된 음악이 없어요.</div>';

    const phrases = (state.data.phrases || []).slice().sort((a, b) => count(b) - count(a)).slice(0, 3);
    const maxPhraseVotes = Math.max(1, ...phrases.map((p) => count(p)));

    topPhrasesEl.innerHTML = phrases.length
      ? phrases
          .map((phrase, idx) => {
            const votes = count(phrase);
            const pct = Math.round((votes / maxPhraseVotes) * 100);
            const isVoted = mine(phrase);
            return `
            <div class="spotlight-row" data-jump-tab="phrases" role="button" tabindex="0">
              <div class="spotlight-row-top">
                <div class="spotlight-rank-name">
                  <span class="spotlight-medal">${medals[idx] || `${idx + 1}.`}</span>
                  <span class="spotlight-item-title">“${escapeHtml(phrase.text)}”</span>
                </div>
                <span class="spotlight-votes-pill">${isVoted ? '✅ ' : ''}${votes}표</span>
              </div>
              <div class="spotlight-item-sub">${escapeHtml(getLabel(CONFIG.PHRASE_SECTIONS, phrase.section, '✨ 자막'))} · [${escapeHtml(phrase.authorClass)}] ${escapeHtml(phrase.authorName)}</div>
              <div class="vote-progress-track"><div class="vote-progress-fill" style="width:${pct}%"></div></div>
            </div>`;
          })
          .join('')
      : '<div class="spotlight-empty">아직 제안된 문구가 없어요.</div>';

    if (footerEl) {
      const totalVotes =
        (state.data.phrases || []).reduce((acc, p) => acc + count(p), 0) +
        (state.data.songs || []).reduce((acc, s) => acc + count(s), 0);
      footerEl.innerHTML = `
        <span>지금까지 총 <strong>${totalVotes}표</strong>가 모였어요! 사진·스토리를 올릴수록 우리 반 투표권이 최대 5표까지 늘어나요.</span>
        <button type="button" class="spotlight-more-btn" data-jump-tab="studio">반별 참여 순위 보기 →</button>`;
    }
  }

  function myRoom() {
    return state.data.participation?.find(row => row.room === state.profile?.className);
  }

  function voteLimit(kind) {
    return (myRoom()?.limit || 1) + (state.data.wallet?.bonus?.[kind] || 0);
  }

  function renderRankings() {
    const classes = (state.data.rosterClasses || state.data.participation || []).slice().sort((a,b)=>b.shares/b.students-a.shares/a.students);
    el('rosterSummary').textContent=classes.length+'개 반 · 학생 '+classes.reduce((sum,room)=>sum+room.students,0)+'명';
    let lastScore=-1,rank=0;
    el('classRanking').innerHTML=classes.slice(0,5).map((room,index)=>{
      const score=room.students ? room.shares/room.students : 0;
      if (score!==lastScore) rank=index+1;
      lastScore=score;
      const crown=score>0 && rank<=3 ? '<span class="rank-crown crown-'+rank+'" aria-label="'+rank+'등 왕관">♛</span>' : '<span class="class-position">'+(score>0 ? rank : '—')+'</span>';
      return `<article class="class-leader-row"><div class="class-rank-mark">${crown}</div><div class="class-rank-avatar">${renderAvatarMarkup(room.avatarUrl,room.room)}</div><div class="class-rank-name"><strong>${escapeHtml(room.label || room.room)}</strong><small>${escapeHtml(room.room)}${room.bio ? ' · '+escapeHtml(room.bio) : ''}</small></div><b class="class-rank-stats">${Math.round(score*100)}% <span>/</span> ${Number(room.totalCoins || 0).toLocaleString()}<small> 코인</small></b></article>`;
    }).join('');
    el('editClassProfileBtn').classList.toggle('hidden',!CONFIG.PRIVATE || state.profile?.role!=='teacher');
    const wallet=state.data.wallet;
    el('coinBalance').textContent=(wallet?.balance || 0)+' 코인';
    const equipped=wallet?.equipped || '';
    el('staffPassAvatar').className=equipped;
    el('coinShop').innerHTML=Object.entries(wallet?.shop || {}).map(([id,product])=>{
      const owned=wallet.owned.includes(id) && !product.kind;
      const active=equipped===id;
      return `<article class="shop-card"><span class="shop-icon ${escapeHtml(id)}">${product.kind ? '＋1' : '✦'}</span><strong>${escapeHtml(product.label)}</strong><span>${product.cost} 코인</span><button type="button" class="btn-outline-sm" data-product="${escapeHtml(id)}" data-shop-action="${owned ? 'equipProduct' : 'buyProduct'}" ${active || (!owned && wallet.balance<product.cost) ? 'disabled' : ''}>${active ? '사용 중' : owned ? '적용하기' : '구매하기'}</button></article>`;
    }).join('');
  }

  function count(item) { return item.count ?? item.votedBy?.length ?? item.likedBy?.length ?? 0; }
  function mine(item) { return item.mine ?? (item.votedBy || item.likedBy || []).includes(state.clientId); }
  function remaining(kind) {
    return Math.max(0, voteLimit(kind) - state.data[kind+'s'].filter(mine).length);
  }
  const classMissions = [
    {section:'opening',format:'photo',title:'우리 교실의 첫 장면',prompt:'교실 문, 시간표, 칠판 중 하나를 찍어 오프닝을 만들어 주세요.'},
    {section:'memory',format:'story',title:'추억이 남은 물건',prompt:'오래 쓴 필통이나 알림장을 세로로 찍고 한 줄 사연을 적어 주세요.'},
    {section:'event',format:'photo',title:'가장 크게 웃은 날',prompt:'우리 반 행사에서 함께 나누고 싶은 장면을 골라 주세요.'},
    {section:'interview',format:'short',title:'미래의 나에게 한마디',prompt:'얼굴 대신 손이나 공책을 찍어도 좋아요. 10초 인사를 남겨 주세요.'},
    {section:'ng',format:'short',title:'촬영장의 웃음소리',prompt:'함께 찍은 친구의 동의를 받고 짧은 비하인드를 올려 주세요.'},
    {section:'ending',format:'story',title:'우리 반의 마지막 컷',prompt:'빈 교실이나 운동장에 남기고 싶은 작별 인사를 적어 주세요.'}
  ];
  function currentMission() {
    const posts=state.data.posts.filter(p=>p.authorClass===state.profile?.className && p.imageUrl);
    const completed=classMissions.filter(m=>posts.some(p=>p.section===m.section && p.format===m.format));
    const next=classMissions.find(m=>!completed.includes(m));
    return {completed:completed.length,next};
  }
  function renderMission() {
    const {completed,next}=currentMission();
    el('missionProgress').textContent='우리 반 촬영 미션 · '+completed+' / '+classMissions.length;
    el('missionTitle').textContent=next ? next.title : '우리 반의 여섯 장면이 모였어요!';
    el('missionPrompt').textContent=next ? next.prompt : '제작 현황에서 완성된 장면과 투표 결과를 확인하세요.';
    el('missionShare').textContent=next ? '미션 참여' : '제작 현황';
  }
  function renderBudgets() {
    renderMission();
    const row = myRoom();
    for (const kind of ['song','phrase']) {
      el(kind+'Budget').textContent = '내 남은 표 ' + remaining(kind) + ' / ' + voteLimit(kind);
    }
    if (!row) {
      el('classMission').textContent = '반 미션 · 사진, 스토리, 쇼츠를 모아 주세요.';
      return;
    }
    const next = Math.ceil(row.students * row.limit / 4) - row.shares;
    const roomLabel = row.room.endsWith('반') ? row.room : row.room + '반';
    el('classMission').textContent = roomLabel + ' · ' + row.shares + '건 공유 · ' +
      (row.limit === 5 ? '최고 단계 달성! 부문별 5표' : '다음 투표권까지 ' + next + '건');
  }

  /* ── 탭 전환 & 아이패드 좌우 스와이프 ────────────────────────────────────── */
  const TAB_ORDER = ['feed', 'home', 'phrases', 'music', 'studio'];

  function switchTab(tabName, direction = '') {
    if (!TAB_ORDER.includes(tabName)) return;
    state.activeTab = tabName;
    document.body.dataset.tab=tabName;
    document.querySelectorAll('.tab-btn, .mobile-nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      const active = panel.id === `tab-${tabName}`;
      panel.classList.remove('panel-slide-left', 'panel-slide-right');
      panel.classList.toggle('active', active);
      panel.classList.toggle('hidden', !active);
      if (active && direction) {
        void panel.offsetWidth;
        panel.classList.add(direction === 'left' ? 'panel-slide-left' : 'panel-slide-right');
      }
    });
  }

  function setupSwipeNavigation() {
    const swipeSurface = document.querySelector('.app-main');
    if (!swipeSurface) return;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;

    const blockedTarget = (target) =>
      !target ||
      Boolean(
        target.closest(
          '.ig-story-bar, .feed-category-filters, .chip-scroll, .photo-filter-bar, .hashtag-bar, input, textarea, select, video, button, a'
        )
      );

    swipeSurface.addEventListener(
      'touchstart',
      (e) => {
        if (
          e.touches.length !== 1 ||
          state.consentLocked ||
          document.querySelector('.modal-backdrop:not(.hidden)') ||
          !el('loginScreen').classList.contains('hidden') ||
          blockedTarget(e.target)
        ) {
          tracking = false;
          return;
        }
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startTime = Date.now();
        tracking = true;
      },
      { passive: true }
    );

    swipeSurface.addEventListener(
      'touchend',
      (e) => {
        if (!tracking || !e.changedTouches || !e.changedTouches.length) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        const elapsed = Date.now() - startTime;
        if (elapsed > 800 || Math.abs(dx) < 56 || Math.abs(dx) <= Math.abs(dy) * 1.45) {
          return;
        }
        const curIdx = TAB_ORDER.indexOf(state.activeTab);
        if (dx < 0 && curIdx < TAB_ORDER.length - 1) {
          switchTab(TAB_ORDER[curIdx + 1], 'left');
        } else if (dx > 0 && curIdx > 0) {
          switchTab(TAB_ORDER[curIdx - 1], 'right');
        }
      },
      { passive: true }
    );

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (
        state.consentLocked ||
        document.querySelector('.modal-backdrop:not(.hidden)') ||
        !el('loginScreen').classList.contains('hidden') ||
        document.activeElement?.matches('input, textarea, select')
      ) {
        return;
      }
      const curIdx = TAB_ORDER.indexOf(state.activeTab);
      if (e.key === 'ArrowRight' && curIdx < TAB_ORDER.length - 1) {
        switchTab(TAB_ORDER[curIdx + 1], 'left');
      } else if (e.key === 'ArrowLeft' && curIdx > 0) {
        switchTab(TAB_ORDER[curIdx - 1], 'right');
      }
    });
  }

  /* ── 탭 1: 퇴계스타그램 스토리 바 & 피드 ────────────────────────────────── */
  function renderStoryBar() {
    document.querySelectorAll('[data-feed-audience]').forEach(button=>{
      const active=button.dataset.feedAudience===state.feedAudience;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',String(active));
    });
    const hints={all:'전체 공개 자료와 우리 반 자료를 함께 볼 수 있어요.',others:'다른 반이 6학년 제작실에 전체 공개한 자료예요.',class:'우리 반의 전체 공개 자료와 우리 반만 공유한 자료예요.'};
    el('feedAudienceHelp').textContent=hints[state.feedAudience];
    const addStory = `
      <button type="button" class="ig-story-item is-add" data-story-action="add">
        <div class="ig-story-ring"><div class="ig-story-inner">＋</div></div>
        <span class="ig-story-label">자료 추가</span>
      </button>`;

    el('feedCategoryFilters').innerHTML=CONFIG.POST_CATEGORIES.map(cat=>`<button type="button" class="feed-category-chip ${state.feedFilter===cat.id ? 'active' : ''}" data-feed-filter="${escapeHtml(cat.id)}" aria-pressed="${state.feedFilter===cat.id}">${escapeHtml(cat.label)}</button>`).join('');

    const stories = storyPosts().map((p,i)=>`<button type="button" class="ig-story-item" data-story-index="${i}">
      <span class="ig-story-ring"><span class="ig-story-inner"><img loading="lazy" src="${escapeHtml(safeUrl(p.imageUrl))}" alt=""></span></span>
      <span class="ig-story-label">${escapeHtml(p.authorName)}</span></button>`).join('');
    el('storyBar').innerHTML = addStory + stories;
  }

  function storyPosts() {
    return audiencePosts().filter(p=>p.format==='story').sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,12);
  }

  function audiencePosts() {
    return state.data.posts.filter(post=>{
      const sameClass=post.authorClass===state.profile?.className;
      const publicPost=(post.visibility || 'public')==='public';
      if (state.feedAudience==='others') return !sameClass && publicPost;
      if (state.feedAudience==='class') return sameClass;
      return publicPost || sameClass;
    });
  }

  function showStory(index) {
    const stories=storyPosts();
    const post=stories[index];
    if (!post) return;
    storyIndex=index;
    el('storyTitle').textContent=post.authorClass+' · '+post.authorName;
    el('storyPhoto').src=safeUrl(post.imageUrl);
    el('storyCaption').textContent=post.caption;
    el('storyCounter').textContent=(index+1)+' / '+stories.length;
    el('prevStory').disabled=index===0;
    el('nextStory').disabled=index===stories.length-1;
    openModal('storyModal');
  }

  function referenceCard(post) {
    const id=post.referenceVideoId || '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return '';
    const link='https://www.youtube.com/watch?v='+id;
    return `<a class="reference-video-card" href="${link}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(post.referenceTitle)} · YouTube에서 보기"><div class="reference-video-cover"><span class="reference-tag">졸업 영상 참고</span><span class="reference-play" aria-hidden="true">▶</span><h3>${escapeHtml(post.referenceTitle)}</h3><span class="reference-open">YouTube에서 원본 보기 ↗</span></div><div class="reference-source">${escapeHtml(post.referenceCreator || 'YouTube 공개 영상')}<span>원본 영상으로 이동</span></div></a>`;
  }

  function renderFeed() {
    const grid = el('feedGrid');
    const empty = el('feedEmpty');
    const query=state.feedQuery.normalize('NFKC').toLocaleLowerCase().trim();
    const list = audiencePosts()
      .filter((p) => state.feedFilter === 'all' || p.category === state.feedFilter)
      .filter(p=>state.feedFormat==='all' || p.format===state.feedFormat)
      .filter(p=>!query || [p.caption,p.authorName,p.authorClass,p.referenceTitle,p.referenceCreator].join(' ').normalize('NFKC').toLocaleLowerCase().includes(query))
      .slice()
      .sort((a,b)=>state.feedSort==='popular' ? count(b)-count(a) || new Date(b.createdAt)-new Date(a.createdAt) : state.feedSort==='oldest' ? new Date(a.createdAt)-new Date(b.createdAt) : new Date(b.createdAt)-new Date(a.createdAt));
    el('feedResultCount').textContent=list.length+'개 게시물';
    el('clearFeedSearch').classList.toggle('hidden',!state.feedQuery);

    if (list.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    const commentsByPost = new Map();
    for (const comment of state.data.comments) {
      if (!commentsByPost.has(comment.postId)) commentsByPost.set(comment.postId,[]);
      commentsByPost.get(comment.postId).push(comment);
    }
    grid.innerHTML = list
      .map((post) => {
        const isLiked = mine(post);
        const postComments = commentsByPost.get(post.id) || [];
        const imgSrc = safeUrl(post.imageUrl);
        const driveId = extractDriveFileId(imgSrc);
        const catLabel = getLabel(CONFIG.POST_CATEGORIES, post.category, '📸 소식');

        return `
        <article class="ig-post-card format-${escapeHtml(post.format || 'photo')}" data-post-id="${escapeHtml(post.id)}">
          <div class="ig-post-header">
            <div class="ig-author-left">
              <div class="ig-avatar-ring ${escapeHtml(post.decoration || '')}">
                <div class="ig-avatar-inner">${renderAvatarMarkup(post.authorAvatarUrl, post.authorAvatar || '📸')}</div>
              </div>
              <div class="ig-author-meta">
                <div class="ig-author-name">
                  <span class="class-pill">${escapeHtml(post.authorClass)}</span>
                  <span>${escapeHtml(post.authorName)}</span>
                </div>
                <div class="ig-post-sub"><span class="post-visibility ${post.visibility==='class' ? 'is-class' : ''}">${post.visibility==='class' ? '우리 반만' : '전체 공개'}</span> · ${({photo:'사진', story:'스토리',short:'쇼츠',reference:'참고 영상'})[post.format] || '사진'} · ${escapeHtml(catLabel)}</div>
              </div>
            </div>
            <div class="ig-header-right">
              <span class="ig-time-ago">${escapeHtml(formatRelativeTime(post.createdAt))}</span>
              <button type="button" class="ig-report-btn" data-report-post="${escapeHtml(post.id)}" title="부적절한 글 신고하기" aria-label="신고하기">•••</button>
            </div>
          </div>

          ${
            post.format === 'reference' ? referenceCard(post) : post.format === 'short' && imgSrc
              ? `<video class="feed-short" controls playsinline preload="metadata" src="${escapeHtml(imgSrc)}"></video>`
              : imgSrc
              ? `<div class="ig-photo-stage" data-dbltap-like="${escapeHtml(post.id)}">
                  <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(post.authorName)}의 퇴계스타그램 사진" loading="lazy" data-drive-id="${escapeHtml(driveId)}" />
                  <div class="ig-heart-burst" id="burst-${escapeHtml(post.id)}">❤️</div>
                  <button type="button" class="ig-zoom-btn" data-lightbox-post="${escapeHtml(post.id)}" aria-label="사진 크게 보기"><svg class="ui-icon" aria-hidden="true"><use href="#ui-camera"></use></svg><span>사진 보기</span></button>
                </div>`
              : ''
          }

          <div class="ig-action-bar">
            <button type="button" class="ig-icon-action" data-like-post="${escapeHtml(post.id)}" aria-label="좋아요" aria-pressed="${isLiked}">
              <svg aria-hidden="true" class="ui-icon ${isLiked ? 'filled-heart' : ''}"><use href="#ui-heart"></use></svg>
            </button>
            <button type="button" class="ig-icon-action" data-focus-comment="${escapeHtml(post.id)}" aria-label="댓글 달기">
              <svg class="ui-icon" aria-hidden="true"><use href="#ui-comment"></use></svg>
              <span class="action-count">${postComments.length}</span>
            </button>
            ${
              safeUrl(post.padletUrl)
                ? `<a class="post-padlet-link" href="${escapeHtml(safeUrl(post.padletUrl))}" target="_blank" rel="noopener noreferrer">📌 패들렛 ↗</a>`
                : ''
            }
          </div>

          <div class="ig-likes-line">좋아요 ${count(post)}개</div>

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
                        <span class="comment-avatar-mini">${renderAvatarMarkup(c.authorAvatarUrl, c.authorAvatar || '💬')}</span>
                        <div>
                          <span class="ig-comment-author">${escapeHtml(c.authorClass)} ${escapeHtml(c.authorName)}</span>
                          <span>${escapeHtml(c.text)}</span>
                        </div>
                      </div>`
                    )
                    .join('')}
                </div>`
              : ''
          }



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
        `<button type="button" class="filter-chip${state.phraseFilter === sec.id ? ' active' : ''}" aria-pressed="${state.phraseFilter === sec.id}" data-phrase-filter="${escapeHtml(sec.id)}">${escapeHtml(sec.label)}</button>`
    ).join('');
  }

  function renderPhrases() {
    const container = el('phraseList');
    const empty = el('phraseEmpty');
    const votingOpen = state.data.settings.votingOpen !== false;

    const list = state.data.phrases
      .filter((p) => state.phraseFilter === 'all' || p.section === state.phraseFilter)
      .slice()
      .sort((a, b) => count(b) - count(a));

    if (list.length === 0) {
      container.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    const maxVotes = Math.max(1, ...list.map((p) => count(p)));

    container.innerHTML = list
      .map((phrase) => {
        const votes = count(phrase);
        const isVoted = mine(phrase);
        const pct = Math.round((votes / maxVotes) * 100);
        const secLabel = CONFIG.PHRASE_SECTIONS.find(section=>section.id===phrase.section)?.label || '자막';
        const rankText = votes ? (1 + list.filter(item => count(item) > votes).length) + '위' : '투표 대기';

        return `
        <article class="phrase-card${isVoted ? ' is-selected' : ''}">
          <div class="ballot-card-meta"><span class="ballot-type"><svg class="ui-icon" aria-hidden="true"><use href="#ui-comment"></use></svg>${escapeHtml(secLabel)}</span><span class="ballot-rank">${rankText}</span></div>
          <div class="phrase-preview"><span class="phrase-quote-mark" aria-hidden="true">“</span><p>${escapeHtml(phrase.text)}</p></div>
          <div class="vote-bar-wrap"><div class="vote-progress-track"><div class="vote-progress-fill" style="width:${pct}%"></div></div><div class="vote-card-footer"><span class="proposer-meta">${escapeHtml(phrase.authorClass)} · ${escapeHtml(phrase.authorName)}</span><button type="button" class="vote-btn${isVoted ? ' is-voted' : ''}" aria-pressed="${isVoted}" data-vote-phrase="${escapeHtml(phrase.id)}" ${votingOpen ? '' : 'disabled'}><span>${isVoted ? '✓ 선택됨' : '선택하기'}</span><strong>${votes}표</strong></button></div></div>
        </article>`;
      })
      .join('');
  }

  /* ── 탭 3: 배경음악 투표 ───────────────────────────────────────────────── */
  function renderSongFilters() {
    el('songFilters').innerHTML = CONFIG.SONG_MOODS.map(
      (m) =>
        `<button type="button" class="filter-chip${state.songFilter === m.id ? ' active' : ''}" aria-pressed="${state.songFilter === m.id}" data-song-filter="${escapeHtml(m.id)}">${escapeHtml(m.label)}</button>`
    ).join('');
  }

  function renderSongs() {
    const container = el('songList');
    const empty = el('songEmpty');
    const votingOpen = state.data.settings.votingOpen !== false;

    const list = state.data.songs
      .filter((s) => state.songFilter === 'all' || s.mood === state.songFilter)
      .slice()
      .sort((a, b) => count(b) - count(a));

    if (list.length === 0) {
      container.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    const maxVotes = Math.max(1, ...list.map((s) => count(s)));

    container.innerHTML = list
      .map((song) => {
        const votes = count(song);
        const isVoted = mine(song);
        const pct = Math.round((votes / maxVotes) * 100);
        const moodLabel = CONFIG.SONG_MOODS.find(mood=>mood.id===song.mood)?.label || '음악';
        const rankText = votes ? (1 + list.filter(item => count(item) > votes).length) + '위' : '투표 대기';
        const ytSafe =
          safeUrl(song.youtubeUrl) ||
          `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.artist} ${song.title}`)}`;

        return `
        <article class="song-card${isVoted ? ' is-selected' : ''}">
          <div class="ballot-card-meta"><span class="ballot-type"><svg class="ui-icon" aria-hidden="true"><use href="#ui-music"></use></svg>${escapeHtml(moodLabel)}</span><span class="ballot-rank">${rankText}</span></div>
          <div class="song-top"><div class="song-artwork" aria-hidden="true"><svg class="ui-icon"><use href="#ui-music"></use></svg></div><div class="song-info"><h3 class="song-title">${escapeHtml(song.title)}</h3><div class="song-artist">${escapeHtml(song.artist)}</div></div></div>
          ${song.reason ? `<p class="song-reason">${escapeHtml(song.reason)}</p>` : ''}
          <div class="song-links"><a class="yt-listen-btn" href="${escapeHtml(ytSafe)}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">▶</span> 미리듣기<span aria-hidden="true">↗</span></a></div>
          <div class="vote-bar-wrap"><div class="vote-progress-track"><div class="vote-progress-fill" style="width:${pct}%"></div></div><div class="vote-card-footer"><span class="proposer-meta">${escapeHtml(song.authorClass)} · ${escapeHtml(song.authorName)}</span><button type="button" class="vote-btn${isVoted ? ' is-voted' : ''}" aria-pressed="${isVoted}" data-vote-song="${escapeHtml(song.id)}" ${votingOpen ? '' : 'disabled'}><span>${isVoted ? '✓ 선택됨' : '선택하기'}</span><strong>${votes}표</strong></button></div></div>
        </article>`;
      })
      .join('');
  }

  /* ── 탭 4: 제작 현황 ────────────────────────────────────────────────────── */
  function topBySection(items, key, val) {
    const filtered = items
      .filter((x) => x[key] === val)
      .slice()
      .sort((a, b) => count(b) - count(a));
    return filtered[0] && count(filtered[0]) ? filtered[0] : null;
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
        main: topOpening ? `“${topOpening.text}”` : '첫 표를 기다리고 있어요',
        sub: topOpening ? `${count(topOpening)}표 · ${topOpening.authorClass} ${topOpening.authorName}` : '',
      },
      {
        label: '🎉 엔딩 1위 문구',
        main: topEnding ? `“${topEnding.text}”` : '첫 표를 기다리고 있어요',
        sub: topEnding ? `${count(topEnding)}표 · ${topEnding.authorClass} ${topEnding.authorName}` : '',
      },
      {
        label: '💧 감동·회상 1위 음악',
        main: topEmotional ? `${topEmotional.artist} - ${topEmotional.title}` : '첫 표를 기다리고 있어요',
        sub: topEmotional ? `${count(topEmotional)}표 획득` : '',
      },
      {
        label: '🎉 신남·하이라이트 1위 음악',
        main: topUpbeat ? `${topUpbeat.artist} - ${topUpbeat.title}` : '첫 표를 기다리고 있어요',
        sub: topUpbeat ? `${count(topUpbeat)}표 획득` : '',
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
          <span>${escapeHtml(sec.label)}</span>
          <span>${cnt}건</span>
        </div>
        <div class="vote-progress-track">
          <div class="vote-progress-fill" style="width:${pct}%"></div>
        </div>
      </div>`;
    }).join('');

    el('classParticipationList').innerHTML=el('classRanking').innerHTML;
  }

  /* ── 관리자 모달 ────────────────────────────────────────────────────────── */
  async function openAdminModal() {
    if (CONFIG.PRIVATE) {
      try { Object.assign(state.data, await api.request('/api', {action:'adminReports'})); }
      catch (err) { showToast(err.message,true); return; }
    }
    const { settings, consentCount } = state.data;
    el('adminVotingOpen').value = settings.votingOpen !== false ? 'true' : 'false';
    el('adminNoticeInput').value = settings.notice || '';
    el('adminConsentSummary').textContent = `사전 동의서 서명 완료 학생 수: ${consentCount}건`;
    el('adminSettingsForm').classList.toggle('hidden', CONFIG.PRIVATE && !state.profile?.admin);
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
          <span class="mod-item-text">[${escapeHtml(r.reason)}] ${escapeHtml(r.reporterClass)} ${escapeHtml(r.reporterName)} ${r.reporterSeat ? '(' + Number(r.reporterSeat) + '번)' : ''} 신고 → ${escapeHtml(targetLabel)} ${escapeHtml(r.detail || '')}</span>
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
        label: `[문구] ${p.text} (${count(p)}표)`,
      })),
      ...state.data.songs.map((s) => ({
        type: 'song',
        id: s.id,
        label: `[음악] ${s.artist} - ${s.title} (${count(s)}표)`,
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
      .sort((a, b) => count(b) - count(a))
      .slice(0, 5);
    const topSongs = state.data.songs
      .slice()
      .sort((a, b) => count(b) - count(a))
      .slice(0, 5);

    const lines = [
      `[${CONFIG.SITE_TITLE} 투표 요약]`,
      '',
      '💬 인기 졸업 문구 TOP 5',
      ...topPhrases.map((p, i) => `${i + 1}. "${p.text}" (${count(p)}표)`),
      '',
      '🎵 인기 배경음악 TOP 5',
      ...topSongs.map((s, i) => `${i + 1}. ${s.artist} - ${s.title} (${count(s)}표)`),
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
      el('referenceFormatOption').hidden=!state.profile?.admin;
      el('referenceFormatOption').disabled=!state.profile?.admin;
      el('postVisibilityHelp').textContent='우리 반만 공유한 자료는 같은 반 친구와 교사가 볼 수 있어요.';
      el('composerIdentity').innerHTML='<span class="composer-avatar">'+renderAvatarMarkup(state.profile.avatarUrl,state.profile.avatar || '🎬')+'</span><div><strong>'+escapeHtml(state.profile.displayName || state.profile.name)+'</strong><small>'+escapeHtml(state.profile.className)+'</small></div>';
      el('composerReferenceTitle').textContent='함께 볼 영상을 소개해 주세요';
      configureMedia();
      openModal('postModal');
    });
  }

  function configureMedia() {
    clearPendingImage();
    const reference=el('postFormat').value==='reference';
    el('postVisibility').disabled=reference;
    if (reference) {
      el('postVisibility').value='public';
      el('postVisibilityHelp').textContent='관리자 참고 영상은 로그인한 6학년 제작실에 전체 공개됩니다.';
    } else {
      el('postVisibilityHelp').textContent=el('postVisibility').value==='class' ? '우리 반만 공유한 자료는 같은 반 친구와 교사가 볼 수 있어요.' : '로그인한 6학년 친구들과 교사가 볼 수 있어요.';
    }
    el('postMediaFields').classList.toggle('hidden',reference);
    el('referenceFields').classList.toggle('hidden',!reference);
    el('composerReferencePreview').classList.toggle('hidden',!reference);
    el('referenceTitle').required=reference;
    el('referenceUrl').required=reference;
    const short=el('postFormat').value==='short';
    el('postImageInput').accept=short ? 'video/mp4,video/webm' : 'image/*';
    el('mediaHelp').textContent=short ? '쇼츠 고르기 · 60초, 12MB 이내' : '공유할 사진 고르기';
  }

  function videoPayload(file) {
    return new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onerror=()=>reject(new Error('영상을 읽을 수 없어요.'));
      reader.onload=()=>{
        const dataUrl=reader.result;
        resolve({base64:dataUrl.slice(dataUrl.indexOf(',')+1),mimeType:file.type,dataUrl});
      };
      reader.readAsDataURL(file);
    });
  }

  function clearPendingImage() {
    fileRevision++;
    if (videoObjectUrl) URL.revokeObjectURL(videoObjectUrl);
    videoObjectUrl='';
    el('videoPreview').pause();
    el('videoPreview').removeAttribute('src');
    el('videoPreview').classList.add('hidden');
    el('photoPreviewImg').classList.remove('hidden');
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

  async function changeChoice(kind, id) {
    if (pendingChoices.has(kind)) return;
    const item = state.data[kind+'s'].find(x=>x.id===id);
    if (!item) return;
    const selected = !mine(item);
    const old = {count:item.count, mine:item.mine};
    if (kind !== 'post' && selected && !remaining(kind)) {
      showToast('이 부문의 표를 모두 썼어요. 선택한 표를 취소하면 다시 고를 수 있어요.',true);
      return;
    }
    const paint = () => {
      if (kind === 'post') {
        const card = document.querySelector('.ig-post-card[data-post-id="'+CSS.escape(id)+'"]');
        if (card) {
          card.querySelector('.ig-likes-line').textContent='좋아요 '+count(item)+'개';
          card.querySelector('[data-like-post]').setAttribute('aria-pressed',String(mine(item)));
          card.querySelector('[data-like-post] svg').classList.toggle('filled-heart',mine(item));
        }
        return;
      }
      renderHero();
      renderHomeVoteSpotlight();
      if (kind === 'song') renderSongs(); else renderPhrases();
      renderStudioDashboard();
    };
    pendingChoices.add(kind);
    viewRevision++;
    item.count = count(item) + (selected ? 1 : -1);
    item.mine = selected;
    paint();
    try {
      const method = {song:'toggleSongVote',phrase:'togglePhraseVote',post:'toggleLike'}[kind];
      const result = await api[method](id, state.clientId, selected, state.profile.className);
      item.count = result.count ?? (result.votedBy || result.likedBy).length;
      item.mine = result.mine ?? (result.voted ?? result.liked);
    } catch (err) {
      Object.assign(item,old);
      showToast(err.message,true);
    } finally {
      pendingChoices.delete(kind);
      paint();
    }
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
    const post=state.data.posts.find(p=>p.id===postId);
    if (!post || (showBurst && mine(post))) return;
    await changeChoice('post', postId);
  }

  /* ── 이벤트 바인딩 ──────────────────────────────────────────────────────── */
  function bindEvents() {
    el('referenceTitle').addEventListener('input',()=>{el('composerReferenceTitle').textContent=el('referenceTitle').value || '함께 볼 영상을 소개해 주세요';});
    el('feedSearch').addEventListener('input',()=>{state.feedQuery=el('feedSearch').value;renderFeed();});
    el('clearFeedSearch').addEventListener('click',()=>{state.feedQuery='';el('feedSearch').value='';renderFeed();el('feedSearch').focus();});
    el('feedFormatFilter').addEventListener('change',()=>{state.feedFormat=el('feedFormatFilter').value;renderFeed();});
    el('feedSort').addEventListener('change',()=>{state.feedSort=el('feedSort').value;renderFeed();});
    el('feedAudienceTabs').addEventListener('click',e=>{
      const button=e.target.closest('[data-feed-audience]');
      if (!button) return;
      state.feedAudience=button.dataset.feedAudience;
      renderStoryBar();renderFeed();
    });
    el('postVisibility').addEventListener('change',()=>{
      el('postVisibilityHelp').textContent=el('postVisibility').value==='class' ? '우리 반만 공유한 자료는 같은 반 친구와 교사가 볼 수 있어요.' : '로그인한 6학년 친구들과 교사가 볼 수 있어요.';
    });
    el('editClassProfileBtn').addEventListener('click',()=>{
      const room=myRoom();
      if (!room || state.profile?.role!=='teacher') return;
      state.pendingClassPhoto=null;
      state.clearClassPhoto=false;
      el('classPhotoInput').value='';
      el('classProfileRoom').textContent=room.room+' 담임교사 · 학급 이름과 사진을 순위에 표시합니다.';
      el('classProfileLabel').value=room.label || room.room;
      el('classProfileBio').value=room.bio || '';
      el('classPhotoPreview').innerHTML=renderAvatarMarkup(room.avatarUrl,room.room);
      el('classProfileError').textContent='';
      closeModal('profileModal');
      openModal('classProfileModal');
    });
    el('classPhotoInput').addEventListener('change',async e=>{
      const file=e.target.files?.[0];
      if (!file) return;
      const submit=el('classProfileForm').querySelector('[type=submit]');
      submit.disabled=true;
      state.pendingClassPhoto=null;
      try {
        state.pendingClassPhoto=await global.compressImageFile(file,360,.86,'none');
        state.clearClassPhoto=false;
        el('classPhotoPreview').innerHTML=renderAvatarMarkup(state.pendingClassPhoto.dataUrl,'🏫');
        el('classProfileError').textContent='';
      } catch(error) { el('classProfileError').textContent=error.message; }
      finally { submit.disabled=false; }
    });
    el('clearClassPhoto').addEventListener('click',()=>{
      state.pendingClassPhoto=null;state.clearClassPhoto=true;
      el('classPhotoInput').value='';el('classPhotoPreview').textContent='🏫';
    });
    el('classProfileForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const submit=e.target.querySelector('[type=submit]');
      submit.disabled=true;
      try {
        await api.updateClassProfile({room:state.profile.className,label:el('classProfileLabel').value.trim(),bio:el('classProfileBio').value.trim(),clearPhoto:state.clearClassPhoto,imageBase64:state.pendingClassPhoto?.base64 || ''});
        closeModal('classProfileModal');await refreshAll();showToast('학급 프로필을 저장했어요!');
      } catch(error) { el('classProfileError').textContent=error.message; }
      finally { submit.disabled=false; }
    });
    window.addEventListener('activity-updated',()=>setTimeout(()=>refreshAll(),150));
    el('coinShop').addEventListener('click', async e=>{
      const button=e.target.closest('[data-product]');
      if (!button) return;
      button.disabled=true;
      try {
        await api.shopAction(button.dataset.shopAction,button.dataset.product);
        await refreshAll();
        showToast('코인 작업실에 반영했어요!');
      } catch (error) { showToast(error.message,true); }
      finally { button.disabled=false; }
    });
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
    el('missionShare').addEventListener('click',()=>{
      const {next}=currentMission();
      if (!next) { switchTab('studio'); return; }
      requireConsentAndProfile(()=>{
        handleOpenNewPost();
        el('postFormat').value=next.format;
        el('postSection').value=next.section;
        configureMedia();
      });
    });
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

      el('consentSubmitBtn').disabled = true;
      try {
        await api.recordConsent({items:boxes.map(b=>b.dataset.consentId), consentVersion:CONFIG.CONSENT_VERSION});
      } catch (err) {
        updateConsentFormState();
        showToast(err.message,true);
        return;
      }
      saveProfile({ ...state.profile, className, name, avatar });
      saveConsent({
        version: CONFIG.CONSENT_VERSION,
        agreedAt: new Date().toISOString(),
        className,
        name,
      });

      state.consentLocked = false;
      closeModal('consentModal');
      showToast('🎉 약속에 동의해 주어 고마워요! 퇴계스타그램을 시작합니다!');

      await refreshAll();

      if (state.pendingAction) {
        const cb = state.pendingAction;
        state.pendingAction = null;
        cb(state.profile);
      }
    });

    // 스태프 아바타/내부 사진 선택 & 프로필 저장
    el('pickAvatarPhotoBtn').addEventListener('click', () => {
      el('avatarFileInput').click();
    });

    el('avatarFileInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const compressed = await global.compressImageFile(file, 360, 0.86, 'none');
        state.pendingAvatar = compressed;
        state.pendingAvatarClear = false;
        updateProfileAvatarPreview();
      } catch (err) {
        showToast(err.message || '프로필 사진을 불러오지 못했어요.', true);
      }
    });

    el('clearAvatarPhotoBtn').addEventListener('click', () => {
      state.pendingAvatar = null;
      state.pendingAvatarClear = true;
      el('avatarFileInput').value = '';
      updateProfileAvatarPreview();
    });

    el('avatarPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('.avatar-option');
      if (!btn) return;
      el('avatarPicker')
        .querySelectorAll('.avatar-option')
        .forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      updateProfileAvatarPreview();
    });

    el('profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const className = el('profileClass').value;
      const name = el('profileName').value.trim();
      const selected = el('avatarPicker').querySelector('.avatar-option.selected');
      const avatar = selected ? selected.dataset.avatar : CONFIG.AVATARS[0];
      if (!name) {
        showToast('이름을 입력해 주세요!', true);
        return;
      }

      const submitBtn = e.target.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      let avatarUrl = (state.profile && state.profile.avatarUrl) || '';

      try {
        const updated = await api.updateProfile({nickname:name});
        if (updated.profile) saveProfile({...state.profile,...updated.profile});
        if (state.pendingAvatar) {
          const res = await api.updateAvatar({
            imageBase64: state.pendingAvatar.base64,
            dataUrl: state.pendingAvatar.dataUrl,
          });
          avatarUrl = res.avatarUrl || '';
        } else if (state.pendingAvatarClear) {
          await api.updateAvatar({ clear: true });
          avatarUrl = '';
        }
      } catch (err) {
        if (submitBtn) submitBtn.disabled = false;
        showToast(err.message || '프로필 사진 저장에 실패했어요.', true);
        return;
      }

      if (submitBtn) submitBtn.disabled = false;
      saveProfile({ ...state.profile, className, name, avatar, avatarUrl });
      closeModal('profileModal');
      if (CONFIG.PRIVATE || state.pendingAvatar || state.pendingAvatarClear) {
        await refreshAll();
      } else {
        renderAll();
      }
      showToast(`${className} ${name} 프로필이 저장되었어요!`);
      if (state.pendingAction) {
        const cb = state.pendingAction;
        state.pendingAction = null;
        cb(state.profile);
      }
    });

    // 메인 투표 현황 보드 빠른 이동
    el('homeVoteSpotlight').addEventListener('click', (e) => {
      const jump = e.target.closest('[data-jump-tab]');
      if (!jump) return;
      switchTab(jump.dataset.jumpTab, 'left');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    el('homeVoteSpotlight').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const jump = e.target.closest('[data-jump-tab]');
      if (!jump) return;
      e.preventDefault();
      switchTab(jump.dataset.jumpTab, 'left');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    setupSwipeNavigation();

    // 스토리 하이라이트 바 클릭
    el('prevStory').addEventListener('click',()=>showStory(storyIndex-1));
    el('nextStory').addEventListener('click',()=>showStory(storyIndex+1));
    el('feedDiscovery').addEventListener('click', (e) => {
      const story=e.target.closest('[data-story-index]');
      if (story) { showStory(Number(story.dataset.storyIndex)); return; }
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
    el('postFormat').addEventListener('change',configureMedia);
    el('photoDropzone').addEventListener('click', (e) => {
      if (e.target.closest('#removePhotoBtn,video,input')) return;
      el('postImageInput').click();
    });

    el('postImageInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      clearPendingImage();
      const selectedRevision = fileRevision;
      try {
        if (el('postFormat').value === 'short') {
          if (!['video/mp4','video/webm'].includes(file.type) || file.size > 12*1024*1024) throw new Error('12MB 이하의 MP4 또는 WebM 영상을 골라 주세요.');
          videoObjectUrl=URL.createObjectURL(file);
          el('videoPreview').src=videoObjectUrl;
          el('videoPreview').classList.remove('hidden');
          el('photoPreviewImg').classList.add('hidden');
          el('photoPlaceholder').classList.add('hidden');
          el('photoPreviewWrap').classList.remove('hidden');
          state.rawImageFile=file;
          return;
        }
        const preview = await global.compressImageFile(file, 1080, 0.82, 'none');
        if (selectedRevision !== fileRevision) return;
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
          if (el('postFormat').value!=='reference' && !state.rawImageFile) throw new Error('공유할 사진이나 쇼츠를 먼저 골라 주세요.');
          if (el('postFormat').value === 'short') {
            const duration=el('videoPreview').duration;
            if (!Number.isFinite(duration) || duration>60.05) throw new Error('재생 가능한 60초 이하 영상을 선택해 주세요.');
            imagePayload=await videoPayload(state.rawImageFile);
          } else if (state.selectedFilter !== 'none') {
            const found = CONFIG.PHOTO_FILTERS.find((f) => f.id === state.selectedFilter);
            imagePayload = await global.compressImageFile(
              state.rawImageFile,
              1080,
              0.8,
              found ? found.css : 'none'
            );
          }

          const result = await api.createPost({
            referenceUrl:el('referenceUrl').value.trim(),
            referenceTitle:el('referenceTitle').value.trim(),
            visibility: el('postVisibility').value,
            format: el('postFormat').value,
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
          viewRevision++;
          state.data.posts.unshift(result.post);
          state.data.participation=result.participation;
          renderAll();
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
          const result=await api.addPhrase({
            section: el('phraseSection').value,
            text,
            authorClass: profile.className,
            authorName: profile.name,
            clientId: state.clientId,
          });
          closeModal('phraseModal');
          viewRevision++;
          state.data.phrases.unshift(result.phrase);
          renderAll();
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
          const result=await api.addSong({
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
          viewRevision++;
          state.data.songs.unshift(result.song);
          renderAll();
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
      if (form.dataset.pending) return;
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
          form.dataset.pending='1';
          const result = await api.addComment({
            postId,
            authorClass: profile.className,
            authorName: profile.name,
            authorAvatar: profile.avatar,
            text,
          });
          viewRevision++;
          state.data.comments.push(result.comment);
          renderFeed();
          showToast('댓글을 게시했어요!');
        } catch (err) {
          showToast(err.message || '댓글 등록 실패', true);
        } finally { delete form.dataset.pending; }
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
          showToast('선생님께 신고를 접수했어요. 확인 후 조치할게요.');
        } catch (err) {
          showToast(err.message || '신고 접수 실패', true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    // 문구 & 음악 투표
    for (const kind of ['phrase','song']) {
      el(kind+'List').addEventListener('click',e=>{
        const button = e.target.closest('[data-vote-'+kind+']');
        if (button) requireConsentAndProfile(()=>changeChoice(kind,button.getAttribute('data-vote-'+kind)));
      });
    }

    // 관리자 기능
    el('copySummaryBtn').addEventListener('click', copyVoteSummary);

    el('adminSettingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = el('adminPinInput').value.trim();
      if (!CONFIG.PRIVATE && !pin) {
        showToast('관리자 PIN 번호를 입력해 주세요.', true);
        return;
      }
      try {
        const result = await api.adminUpdateSettings(pin, {
          votingOpen: el('adminVotingOpen').value === 'true',
          notice: el('adminNoticeInput').value.trim(),
        });
        state.data.settings = result.settings;
        viewRevision++;
        renderAll();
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
      if (!CONFIG.PRIVATE && !pin) {
        showToast('먼저 관리자 PIN 번호를 입력해 주세요.', true);
        return;
      }
      try {
        await api.adminDelete(pin, btn.dataset.adminDelType, btn.dataset.adminDelId);
        await refreshAll();
        if (CONFIG.PRIVATE) await openAdminModal();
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

  async function startPrivate() {
    document.body.classList.add('private-mode');
    const screen = el('loginScreen');
    let accessMode='register';
    el('studentClass').innerHTML='<option value="">학급 선택</option>'+Array.from({length:9},(_,i)=>`<option value="6-${i+1}">6학년 ${i+1}반</option>`).join('');
    el('studentSeat').innerHTML='<option value="">번호 선택</option>'+Array.from({length:25},(_,i)=>`<option value="${i+1}">${i+1}번</option>`).join('');
    el('studentConsentItems').innerHTML=CONFIG.CONSENT_ITEMS.map(item=>`<label class="access-consent"><input type="checkbox" data-student-consent="${escapeHtml(item.id)}"><span><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.desc)}</small></span></label>`).join('');
    el('studentConsentItems').addEventListener('change',()=>{
      el('studentTermsCount').textContent=el('studentConsentItems').querySelectorAll('input:checked').length+' / 5';
    });
    document.querySelectorAll('[data-access-mode]').forEach(button=>button.addEventListener('click',()=>{
      accessMode=button.dataset.accessMode;
      document.querySelectorAll('[data-access-mode]').forEach(item=>{item.classList.toggle('active',item===button);item.setAttribute('aria-pressed',String(item===button));});
      el('studentAccessForm').classList.toggle('hidden',accessMode==='staff');
      el('loginForm').classList.toggle('hidden',accessMode!=='staff');
      document.querySelectorAll('.registration-only').forEach(item=>{
        item.classList.toggle('hidden',accessMode!=='register');
        item.querySelectorAll('input').forEach(input=>input.disabled=accessMode!=='register');
      });
      el('studentPin').autocomplete=accessMode==='register' ? 'new-password' : 'current-password';
      el('studentAccessBtn').textContent=accessMode==='register' ? '등록하고 시작하기' : '로그인';
      el('accessIntro').textContent=accessMode==='register' ? '처음 한 번 등록하면 이 기기에서 계속 로그인할 수 있어요.' : accessMode==='student' ? '학급·출석번호와 설정한 4자리 비밀번호로 로그인하세요.' : '교사 접속 카드나 예시 계정으로 로그인하세요.';
      el('studentAccessError').textContent='';el('loginError').textContent='';
    }));
    const login = async profile => {
      state.profile = {...profile,avatar:profile.admin ? '🛡️' : profile.teacher ? '🎓' : '🎬'};
      for (const id of ['consentClass','profileClass']) {
        const field = el(id);
        if (!Array.from(field.options).some(option=>option.value===profile.className)) {
          field.add(new Option(profile.className,profile.className));
        }
      }
      state.consent = profile.agreed ? {version:CONFIG.CONSENT_VERSION} : null;
      el('adminBtn').classList.toggle('hidden',!(profile.admin || profile.teacher));
      screen.classList.add('hidden');
      document.body.classList.remove('await-login');
      el('logoutBtn').classList.remove('hidden');
      renderProfileButton();
      if (!profile.agreed) openConsentModal(true);
      else await refreshAll();
    };
    const lock = () => {
      if (state.profile) { location.reload(); return; }
      screen.classList.remove('hidden');
      document.body.classList.add('await-login');
    };
    ['profileClass','consentClass','consentName'].forEach(id=>el(id).disabled=true);
    window.addEventListener('studio-locked',lock);
    window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
    window.addEventListener('studio-revision',({detail})=>{
      if (state.data.revision === detail.previousRevision) state.data.revision=detail.revision;
    });
    el('studentAccessForm').addEventListener('submit',async e=>{
      e.preventDefault();
      el('studentAccessError').textContent='';
      const registration=accessMode==='register';
      const items=Array.from(el('studentConsentItems').querySelectorAll('input:checked'),input=>input.dataset.studentConsent);
      if (registration && items.length!==CONFIG.CONSENT_ITEMS.length) {
        el('studentTerms').open=true;
        el('studentAccessError').textContent='이용 약속과 사진 활용 동의 5개 항목을 모두 확인해 주세요.';
        return;
      }
      const button=el('studentAccessBtn');button.disabled=true;
      try {
        const result=await api.request('/api',{action:registration ? 'registerStudent' : 'studentLogin',className:el('studentClass').value,seat:Number(el('studentSeat').value),pin:el('studentPin').value,realName:el('studentName').value,nickname:el('studentNickname').value,items,consentVersion:CONFIG.CONSENT_VERSION});
        el('studentAccessForm').reset();
        await login(result.profile);
      } catch(error) {el('studentAccessError').textContent=error.message;}
      finally {button.disabled=false;}
    });
    el('loginForm').addEventListener('paste', e => {
      if (e.target !== el('loginId') && e.target !== el('loginCode')) return;
      const card = e.clipboardData?.getData('text/plain').trim();
      const pair = card?.match(/^((?:[AEST]-[0-9a-f]{8})|E-TEST)\s+([A-Z2-7]{16}|[0-9]{4}|test1234)$/i);
      if (!pair) return;
      e.preventDefault();
      el('loginId').value = pair[1];
      el('loginCode').value = pair[2];
      el('loginError').textContent = '';
      el('loginBtn').focus();
    });
    el('loginForm').addEventListener('submit',async e=>{
      e.preventDefault();
      el('loginBtn').disabled=true;
      el('loginError').textContent='';
      try {
        const result=await api.request('/api',{action:'login',login:el('loginId').value,password:el('loginCode').value});
        el('loginForm').reset();
        await login(result.profile);
      } catch (err) { el('loginError').textContent=err.message; }
      finally { el('loginBtn').disabled=false; }
    });
    el('logoutBtn').addEventListener('click',async ()=>{
      try { await api.request('/api',{action:'logout'}); location.reload(); }
      catch (err) { showToast(err.message,true); }
    });
    try { await login((await api.request('/api/session')).profile); }
    catch (_) { lock(); }
    const sync = async () => {
      if (!hasValidConsent() || document.hidden || el('loginScreen').classList.contains('hidden')===false ||
          document.querySelector('.modal-backdrop:not(.hidden)') || pendingChoices.size ||
          document.activeElement?.matches('input,textarea,select') ||
          Array.from(document.querySelectorAll('video')).some(v=>!v.paused)) return;
      try {
        const {revision}=await api.request('/api/revision');
        if (revision!==state.data.revision) await refreshAll();
      } catch (_) { /* The refresh button retries a disconnected classroom server. */ }
    };
    window.addEventListener('focus',sync);
    setInterval(sync,15000);
  }

  /* ── 부트스트랩 ─────────────────────────────────────────────────────────── */
  document.addEventListener('DOMContentLoaded', () => {
    document.body.dataset.tab=state.activeTab;
    populateStaticControls();
    bindEvents();
    if (CONFIG.PRIVATE) {
      startPrivate();
    } else {
      initConsentAndProfile();
      refreshAll();
    }
  });
})(window);
