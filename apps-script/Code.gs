/**
 * ============================================================================
 * 2026 6학년 졸업 영상 제작소 — Google Apps Script 백엔드 (Code.gs)
 * ============================================================================
 * [설치 및 패들렛 API 연동 방법]
 * 1. Google Apps Script 편집기에 이 파일 내용을 전체 붙여넣고 저장합니다.
 * 2. [프로젝트 설정] > [스크립트 속성]에 아래 속성을 추가합니다:
 *    - PADLET_API_KEY   : 선생님의 패들렛 API 키
 *    - PADLET_BOARD_ID  : s0266fhgd2uor9dsy0ek (미설정 시 기본 보드 ID 사용)
 * 3. 상단 함수 선택 드롭다운에서 `setupInitialDatabase`를 선택하고 [실행]을 눌러
 *    Google Sheets, Google Drive, 외부 API(UrlFetchApp) 권한을 한 번 승인합니다.
 * 4. [배포] > [배포 관리]에서 기존 배포를 선택한 뒤 [수정(연필)] > 버전 [새 버전] >
 *    액세스 권한 [모든 사용자] > [배포]를 누르면 기존 배포 ID가 그대로 유지됩니다.
 */

const PADLET_API_BASE = 'https://api.padlet.dev/v1';
const DEFAULT_PADLET_BOARD_ID = 's0266fhgd2uor9dsy0ek';

const SHEET_NAMES = {
  POSTS: 'Posts',
  COMMENTS: 'Comments',
  PHRASES: 'Phrases',
  SONGS: 'Songs',
  SETTINGS: 'Settings',
  POST_LIKES: 'PostLikes',
  HIDDEN_POSTS: 'HiddenPosts',
  CONSENT_LOGS: 'ConsentLogs',
  REPORTS: 'Reports',
};

const HEADERS = {
  Posts: [
    'id',
    'createdAt',
    'authorClass',
    'authorName',
    'authorAvatar',
    'category',
    'section',
    'caption',
    'imageUrl',
    'likedBy',
  ],
  Comments: [
    'id',
    'postId',
    'createdAt',
    'authorClass',
    'authorName',
    'authorAvatar',
    'text',
  ],
  Phrases: [
    'id',
    'createdAt',
    'section',
    'text',
    'authorClass',
    'authorName',
    'votedBy',
  ],
  Songs: [
    'id',
    'createdAt',
    'mood',
    'title',
    'artist',
    'reason',
    'youtubeUrl',
    'authorClass',
    'authorName',
    'votedBy',
  ],
  Settings: ['key', 'value'],
  PostLikes: ['postId', 'likedBy'],
  HiddenPosts: ['postId', 'hiddenAt'],
  ConsentLogs: ['id', 'agreedAt', 'clientId', 'authorClass', 'authorName', 'consentVersion'],
  Reports: ['id', 'createdAt', 'postId', 'reporterClass', 'reporterName', 'reason', 'detail'],
};

const BANNED_WORDS_GAS = [
  '시발', '씨발', 'ㅅㅂ', 'ㅆㅂ',
  '병신', 'ㅂㅅ', '지랄', 'ㅈㄹ',
  '개새끼', '새끼', '미친놈', '미친년',
  '존나', 'ㅈㄴ', '꺼져', '뒤져', '닥쳐',
  '찐따', '장애인', '느금마', '엠창',
];

const DEFAULT_SETTINGS = {
  currentStage: '1',
  votingOpen: 'true',
  notice: '퇴계초 6학년 졸업 영상 제작소 퇴계스타그램! 예의와 사진 동의를 지켜 즐겁게 참여해요 🎬',
  adminPin: '2026',
};

const CATEGORY_MAP_TO_LABEL = {
  filming: '🎬 촬영 현장',
  memory: '📷 추억 사진',
  editing: '✂️ 편집 중',
  message: '💌 한마디',
  ng: '🤣 NG·비하인드',
};

const SECTION_MAP_TO_LABEL = {
  opening: '🌅 오프닝',
  memory: '🎞️ 회상',
  event: '🎉 행사',
  interview: '🎤 인터뷰',
  ng: '🤣 NG',
  ending: '🎓 엔딩',
};

/**
 * 최초 1회 실행용: 권한 승인 + 스프레드시트/드라이브 폴더/기본 후보 데이터 초기화
 * PADLET_API_KEY가 등록되어 있으면 패들렛 보드 연결 테스트도 함께 수행합니다.
 */
function setupInitialDatabase() {
  const ss = getOrCreateSpreadsheet_();
  const folder = getOrCreatePhotoFolder_();
  ensureInitialized_(ss);

  const cfg = getPadletConfig_();
  let padletBoardTitle = '(미연결 - 스크립트 속성 PADLET_API_KEY 필요)';
  if (cfg.enabled) {
    const board = padletFetchBoard_(cfg);
    padletBoardTitle = board.padlet.boardTitle + ' (' + board.posts.length + '개 글)';
  }

  Logger.log('초기화 완료! 스프레드시트 URL: ' + ss.getUrl());
  Logger.log('사진 저장 폴더 URL: ' + folder.getUrl());
  Logger.log('패들렛 연동 상태: ' + padletBoardTitle);

  return {
    spreadsheetUrl: ss.getUrl(),
    folderUrl: folder.getUrl(),
    padletBoard: padletBoardTitle,
  };
}

/**
 * 선택 helper: 편집기에서 스크립트 속성을 코드로 저장하고 싶을 때 인자를 넣어 실행하세요.
 * (보안상 실제 API 키는 코드에 저장하지 마세요!)
 */
function setPadletProperties(apiKey, boardId) {
  const props = PropertiesService.getScriptProperties();
  if (apiKey) props.setProperty('PADLET_API_KEY', String(apiKey).trim());
  if (boardId) props.setProperty('PADLET_BOARD_ID', String(boardId).trim());
  return {
    hasApiKey: Boolean(props.getProperty('PADLET_API_KEY')),
    boardId: props.getProperty('PADLET_BOARD_ID') || DEFAULT_PADLET_BOARD_ID,
  };
}

/* ── HTTP 엔트리포인트 ─────────────────────────────────────────────────── */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'getAll';
    if (action === 'getAll') {
      const ss = getOrCreateSpreadsheet_();
      ensureInitialized_(ss);
      return jsonResponse_({
        ok: true,
        data: readAllData_(ss),
        serverTime: new Date().toISOString(),
      });
    }
    return jsonResponse_({ ok: false, error: '지원하지 않는 GET 요청입니다.' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(rawBody);
    const action = body.action;
    if (!action) {
      return jsonResponse_({ ok: false, error: 'action 값이 필요합니다.' });
    }

    const ss = getOrCreateSpreadsheet_();
    ensureInitialized_(ss);

    switch (action) {
      case 'createPost':
        return jsonResponse_(handleCreatePost_(ss, body));
      case 'toggleLike':
        return jsonResponse_(handleToggleLike_(ss, body));
      case 'addComment':
        return jsonResponse_(handleAddComment_(ss, body));
      case 'addPhrase':
        return jsonResponse_(handleAddPhrase_(ss, body));
      case 'togglePhraseVote':
        return jsonResponse_(handleToggleVote_(ss, SHEET_NAMES.PHRASES, body.phraseId, body.clientId));
      case 'addSong':
        return jsonResponse_(handleAddSong_(ss, body));
      case 'toggleSongVote':
        return jsonResponse_(handleToggleVote_(ss, SHEET_NAMES.SONGS, body.songId, body.clientId));
      case 'adminDelete':
        return jsonResponse_(handleAdminDelete_(ss, body));
      case 'adminUpdateSettings':
        return jsonResponse_(handleAdminUpdateSettings_(ss, body));
      case 'recordConsent':
        return jsonResponse_(handleRecordConsent_(ss, body));
      case 'reportPost':
        return jsonResponse_(handleReportPost_(ss, body));
      default:
        return jsonResponse_({ ok: false, error: '알 수 없는 action: ' + action });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

/* ── 패들렛 Public API v1 연동 ─────────────────────────────────────────── */

function getPadletConfig_() {
  const props = PropertiesService.getScriptProperties();
  const apiKey = String(props.getProperty('PADLET_API_KEY') || '').trim();
  const boardId = String(props.getProperty('PADLET_BOARD_ID') || DEFAULT_PADLET_BOARD_ID).trim();
  return {
    enabled: Boolean(apiKey && boardId),
    apiKey,
    boardId,
  };
}

function padletRequest_(cfg, method, path, payload) {
  const url = PADLET_API_BASE + path;
  const options = {
    method,
    muteHttpExceptions: true,
    headers: {
      'X-Api-Key': cfg.apiKey,
      Accept: 'application/vnd.api+json',
    },
  };
  if (payload !== undefined) {
    options.contentType = 'application/vnd.api+json';
    options.payload = JSON.stringify(payload);
  }
  const res = UrlFetchApp.fetch(url, options);
  const code = res.getResponseCode();
  const text = res.getContentText();
  let json = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch (_) {
    json = null;
  }
  if (code < 200 || code >= 300) {
    const errMsg =
      (json && json.errors && json.errors[0] && (json.errors[0].detail || json.errors[0].title)) ||
      text ||
      'HTTP ' + code;
    throw new Error('Padlet API 오류 (' + code + '): ' + errMsg);
  }
  return json || {};
}

function padletFetchBoard_(cfg) {
  const json = padletRequest_(
    cfg,
    'GET',
    '/boards/' + encodeURIComponent(cfg.boardId) + '?include=posts,sections,comments'
  );
  const boardAttr = (json.data && json.data.attributes) || {};
  const webUrl = boardAttr.webUrl || {};
  const included = Array.isArray(json.included) ? json.included : [];

  const posts = [];
  const comments = [];

  included.forEach((item) => {
    if (!item || !item.type) return;

    if (item.type === 'post') {
      const attr = item.attributes || {};
      const content = attr.content || {};
      const subject = String(content.subject || '').trim();
      const rawBody = content.bodyHtml || content.body || '';
      const bodyText = stripHtml_(rawBody);
      const attachment = content.attachment || null;
      const imageUrl = pickPadletAttachmentImage_(attachment);
      const parsed = parsePadletSubject_(subject, attr.author);

      let caption = bodyText;
      if (!parsed.fromApp && subject) {
        caption = bodyText ? subject + '\n' + bodyText : subject;
      }

      posts.push({
        id: String(item.id),
        createdAt: String(attr.createdAt || new Date().toISOString()),
        authorClass: parsed.authorClass,
        authorName: parsed.authorName,
        authorAvatar: parsed.authorAvatar,
        category: parsed.category,
        section: parsed.section,
        caption: caption || (attachment && attachment.caption) || '',
        imageUrl,
        likedBy: [],
        padletUrl: (attr.webUrl && attr.webUrl.live) || '',
        source: 'padlet',
      });
    } else if (item.type === 'comment') {
      const attr = item.attributes || {};
      const relPost =
        item.relationships &&
        item.relationships.post &&
        item.relationships.post.data &&
        item.relationships.post.data.id;
      if (!relPost) return;

      const rawText = String(attr.content || stripHtml_(attr.htmlContent || '')).trim();
      const parsedCmt = parsePadletCommentText_(rawText);
      comments.push({
        id: String(item.id),
        postId: String(relPost),
        createdAt: String(attr.createdAt || new Date().toISOString()),
        authorClass: parsedCmt.authorClass,
        authorName: parsedCmt.authorName,
        authorAvatar: '💬',
        text: parsedCmt.text,
      });
    }
  });

  return {
    padlet: {
      enabled: true,
      boardId: cfg.boardId,
      boardTitle: String(boardAttr.title || '우리의 졸업영상 만들기'),
      liveUrl: String(webUrl.live || 'https://padlet.com/TGES/padlet-' + cfg.boardId),
      qrCodeUrl: String(webUrl.qrCode || ''),
    },
    posts,
    comments,
  };
}

function padletCreatePost_(cfg, postInput, imageUrl) {
  const content = {
    subject: buildPadletSubject_(postInput),
    body: postInput.caption,
  };
  if (imageUrl) {
    content.attachment = {
      url: imageUrl,
      caption: postInput.authorClass + ' ' + postInput.authorName,
    };
  }
  const payload = {
    data: {
      type: 'post',
      attributes: {
        content,
      },
    },
  };
  const res = padletRequest_(
    cfg,
    'POST',
    '/boards/' + encodeURIComponent(cfg.boardId) + '/posts',
    payload
  );
  return res.data || null;
}

function padletCreateComment_(cfg, postId, commentInput) {
  const html =
    '<p><strong>[' +
    escapeHtmlGas_(commentInput.authorClass + ' ' + commentInput.authorName) +
    ']</strong> ' +
    escapeHtmlGas_(commentInput.text) +
    '</p>';
  const payload = {
    data: {
      type: 'comment',
      attributes: {
        htmlContent: html,
      },
    },
  };
  const res = padletRequest_(
    cfg,
    'POST',
    '/posts/' + encodeURIComponent(postId) + '/comments',
    payload
  );
  return res.data || null;
}

function padletSendLikeReaction_(cfg, postId) {
  try {
    padletRequest_(cfg, 'POST', '/posts/' + encodeURIComponent(postId) + '/reactions', {
      data: {
        type: 'reaction',
        attributes: {
          reactionType: 'like',
          value: 1,
        },
      },
    });
  } catch (_) {
    // Padlet 계정의 중복 반응(422 등)은 무시하고 PostLikes 시트의 학생별 좋아요를 유지합니다.
  }
}

function buildPadletSubject_(postInput) {
  const catLabel = CATEGORY_MAP_TO_LABEL[postInput.category] || '📸 소식';
  const secLabel = SECTION_MAP_TO_LABEL[postInput.section] || '🎞️ 회상';
  return (
    '[' +
    postInput.authorClass +
    ' ' +
    postInput.authorName +
    '] ' +
    catLabel +
    ' · ' +
    secLabel
  );
}

function parsePadletSubject_(subject, authorObj) {
  // 형식 예: "[6-2 김하늘] 🎬 촬영 현장 · 🎤 인터뷰"
  const m = subject.match(/^\[([^\s\]]+)\s+([^\]]+)\]\s*(.*)$/);
  if (m) {
    const rest = m[3] || '';
    return {
      fromApp: true,
      authorClass: m[1],
      authorName: m[2],
      authorAvatar: findAvatarEmoji_(rest) || '🎬',
      category: matchIdFromLabel_(CATEGORY_MAP_TO_LABEL, rest, 'filming'),
      section: matchIdFromLabel_(SECTION_MAP_TO_LABEL, rest, 'memory'),
    };
  }
  const fallbackName =
    (authorObj && (authorObj.fullName || authorObj.shortName || authorObj.username)) ||
    '패들렛 친구';
  return {
    fromApp: false,
    authorClass: '패들렛',
    authorName: String(fallbackName),
    authorAvatar: '📌',
    category: 'memory',
    section: 'memory',
  };
}

function parsePadletCommentText_(rawText) {
  const m = rawText.match(/^\[([^\s\]]+)\s+([^\]]+)\]\s*(.+)$/);
  if (m) {
    return {
      authorClass: m[1],
      authorName: m[2],
      text: m[3].trim(),
    };
  }
  return {
    authorClass: '패들렛',
    authorName: '친구',
    text: rawText,
  };
}

function pickPadletAttachmentImage_(attachment) {
  if (!attachment) return '';
  const url = String(attachment.url || '').trim();
  const preview = String(attachment.previewImageUrl || '').trim();
  if (url && (url.indexOf('lh3.googleusercontent.com') >= 0 || /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(url))) {
    return url;
  }
  if (preview) return preview;
  if (url && url.indexOf('padlet') >= 0) return url;
  return '';
}

function findAvatarEmoji_(text) {
  if (text.indexOf('촬영') >= 0) return '🎬';
  if (text.indexOf('추억') >= 0) return '📸';
  if (text.indexOf('편집') >= 0) return '✂️';
  if (text.indexOf('한마디') >= 0) return '💌';
  if (text.indexOf('NG') >= 0) return '🤣';
  return '🎬';
}

function matchIdFromLabel_(mapObj, text, fallbackId) {
  const keys = Object.keys(mapObj);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const cleanLabel = mapObj[k].replace(/^[^\s]+\s+/, '');
    if (text.indexOf(cleanLabel) >= 0) return k;
  }
  return fallbackId;
}

/* ── 핸들러 구현 ───────────────────────────────────────────────────────── */

function handleCreatePost_(ss, body) {
  const authorClass = sanitizeText_(body.authorClass, 20);
  const authorName = sanitizeText_(body.authorName, 20);
  const caption = sanitizeText_(body.caption, 400);
  if (!authorClass || !authorName || !caption) {
    return { ok: false, error: '반, 이름, 이야기를 모두 입력해 주세요.' };
  }
  if (containsBannedWord_(caption)) {
    return { ok: false, error: '친구에게 상처가 될 수 있는 비방·욕설 표현은 등록할 수 없습니다.' };
  }

  let imageUrl = '';
  if (body.imageBase64) {
    imageUrl = saveImageToDrive_(
      body.imageBase64,
      body.imageMimeType || 'image/jpeg',
      body.imageFileName || 'photo.jpg'
    );
  }

  const postInput = {
    authorClass,
    authorName,
    authorAvatar: sanitizeText_(body.authorAvatar, 8) || '🎬',
    category: sanitizeText_(body.category, 20) || 'filming',
    section: sanitizeText_(body.section, 20) || 'memory',
    caption,
  };

  let postId = makeId_('post');
  let createdAt = new Date().toISOString();
  let padletUrl = '';

  const cfg = getPadletConfig_();
  if (cfg.enabled) {
    const createdPadlet = padletCreatePost_(cfg, postInput, imageUrl);
    if (createdPadlet && createdPadlet.id) {
      postId = String(createdPadlet.id);
      if (createdPadlet.attributes) {
        if (createdPadlet.attributes.createdAt) {
          createdAt = String(createdPadlet.attributes.createdAt);
        }
        if (createdPadlet.attributes.webUrl && createdPadlet.attributes.webUrl.live) {
          padletUrl = String(createdPadlet.attributes.webUrl.live);
        }
      }
    }
  }

  const post = {
    id: postId,
    createdAt,
    authorClass: postInput.authorClass,
    authorName: postInput.authorName,
    authorAvatar: postInput.authorAvatar,
    category: postInput.category,
    section: postInput.section,
    caption: postInput.caption,
    imageUrl,
    likedBy: [],
    padletUrl,
  };

  // Sheets에도 백업 기록 저장
  const sheet = ss.getSheetByName(SHEET_NAMES.POSTS);
  sheet.appendRow([
    post.id,
    post.createdAt,
    post.authorClass,
    post.authorName,
    post.authorAvatar,
    post.category,
    post.section,
    post.caption,
    post.imageUrl,
    JSON.stringify(post.likedBy),
  ]);

  return { ok: true, post };
}

function handleToggleLike_(ss, body) {
  const postId = sanitizeText_(body.postId, 60);
  const clientId = sanitizeText_(body.clientId, 60);
  if (!postId || !clientId) {
    return { ok: false, error: 'postId와 clientId가 필요합니다.' };
  }

  const cfg = getPadletConfig_();
  if (cfg.enabled) {
    const res = togglePostLikeInSheet_(ss, postId, clientId);
    if (res.liked) {
      padletSendLikeReaction_(cfg, postId);
    }
    return { ok: true, liked: res.liked, likedBy: res.likedBy };
  }

  const sheet = ss.getSheetByName(SHEET_NAMES.POSTS);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === postId) {
      const likedBy = parseJsonArray_(rows[i][9]);
      const idx = likedBy.indexOf(clientId);
      let liked = false;
      if (idx >= 0) {
        likedBy.splice(idx, 1);
      } else {
        likedBy.push(clientId);
        liked = true;
      }
      sheet.getRange(i + 1, 10).setValue(JSON.stringify(likedBy));
      return { ok: true, liked, likedBy };
    }
  }
  return { ok: false, error: '게시물을 찾을 수 없습니다.' };
}

function handleAddComment_(ss, body) {
  const postId = sanitizeText_(body.postId, 60);
  const authorClass = sanitizeText_(body.authorClass, 20);
  const authorName = sanitizeText_(body.authorName, 20);
  const text = sanitizeText_(body.text, 160);
  if (!postId || !authorClass || !authorName || !text) {
    return { ok: false, error: '댓글 내용을 입력해 주세요.' };
  }
  if (containsBannedWord_(text)) {
    return { ok: false, error: '친구에게 상처가 될 수 있는 비방·욕설 표현은 등록할 수 없습니다.' };
  }

  const commentInput = {
    postId,
    authorClass,
    authorName,
    authorAvatar: sanitizeText_(body.authorAvatar, 8) || '💬',
    text,
  };

  let commentId = makeId_('cmt');
  let createdAt = new Date().toISOString();

  const cfg = getPadletConfig_();
  if (cfg.enabled) {
    const createdPadlet = padletCreateComment_(cfg, postId, commentInput);
    if (createdPadlet && createdPadlet.id) {
      commentId = String(createdPadlet.id);
      if (createdPadlet.attributes && createdPadlet.attributes.createdAt) {
        createdAt = String(createdPadlet.attributes.createdAt);
      }
    }
  }

  const comment = {
    id: commentId,
    postId,
    createdAt,
    authorClass,
    authorName,
    authorAvatar: commentInput.authorAvatar,
    text,
  };

  ss.getSheetByName(SHEET_NAMES.COMMENTS).appendRow([
    comment.id,
    comment.postId,
    comment.createdAt,
    comment.authorClass,
    comment.authorName,
    comment.authorAvatar,
    comment.text,
  ]);

  return { ok: true, comment };
}

function handleAddPhrase_(ss, body) {
  const text = sanitizeText_(body.text, 80);
  const authorClass = sanitizeText_(body.authorClass, 20);
  const authorName = sanitizeText_(body.authorName, 20);
  const clientId = sanitizeText_(body.clientId, 60);
  if (!text || !authorClass || !authorName) {
    return { ok: false, error: '문구와 작성자 정보를 입력해 주세요.' };
  }
  if (containsBannedWord_(text)) {
    return { ok: false, error: '친구에게 상처가 될 수 있는 비방·욕설 표현은 등록할 수 없습니다.' };
  }

  const votedBy = clientId ? [clientId] : [];
  const phrase = {
    id: makeId_('phr'),
    createdAt: new Date().toISOString(),
    section: sanitizeText_(body.section, 20) || 'opening',
    text,
    authorClass,
    authorName,
    votedBy,
  };

  ss.getSheetByName(SHEET_NAMES.PHRASES).appendRow([
    phrase.id,
    phrase.createdAt,
    phrase.section,
    phrase.text,
    phrase.authorClass,
    phrase.authorName,
    JSON.stringify(phrase.votedBy),
  ]);

  return { ok: true, phrase };
}

function handleAddSong_(ss, body) {
  const title = sanitizeText_(body.title, 60);
  const artist = sanitizeText_(body.artist, 50);
  const authorClass = sanitizeText_(body.authorClass, 20);
  const authorName = sanitizeText_(body.authorName, 20);
  const clientId = sanitizeText_(body.clientId, 60);
  if (!title || !artist || !authorClass || !authorName) {
    return { ok: false, error: '노래 제목, 가수, 작성자 정보를 입력해 주세요.' };
  }

  const votedBy = clientId ? [clientId] : [];
  const song = {
    id: makeId_('song'),
    createdAt: new Date().toISOString(),
    mood: sanitizeText_(body.mood, 20) || 'emotional',
    title,
    artist,
    reason: sanitizeText_(body.reason, 200),
    youtubeUrl: sanitizeUrl_(body.youtubeUrl),
    authorClass,
    authorName,
    votedBy,
  };

  ss.getSheetByName(SHEET_NAMES.SONGS).appendRow([
    song.id,
    song.createdAt,
    song.mood,
    song.title,
    song.artist,
    song.reason,
    song.youtubeUrl,
    song.authorClass,
    song.authorName,
    JSON.stringify(song.votedBy),
  ]);

  return { ok: true, song };
}

function handleToggleVote_(ss, sheetName, itemId, rawClientId) {
  const settings = readSettingsMap_(ss);
  if (settings.votingOpen === 'false') {
    return { ok: false, error: '현재 투표가 마감되었습니다.' };
  }

  const targetId = sanitizeText_(itemId, 60);
  const clientId = sanitizeText_(rawClientId, 60);
  if (!targetId || !clientId) {
    return { ok: false, error: '투표 대상 ID와 사용자 ID가 필요합니다.' };
  }

  const sheet = ss.getSheetByName(sheetName);
  const rows = sheet.getDataRange().getValues();
  const voteColIndex = sheetName === SHEET_NAMES.PHRASES ? 6 : 9;

  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === targetId) {
      const votedBy = parseJsonArray_(rows[i][voteColIndex]);
      const idx = votedBy.indexOf(clientId);
      let voted = false;
      if (idx >= 0) {
        votedBy.splice(idx, 1);
      } else {
        votedBy.push(clientId);
        voted = true;
      }
      sheet.getRange(i + 1, voteColIndex + 1).setValue(JSON.stringify(votedBy));
      return { ok: true, voted, votedBy };
    }
  }
  return { ok: false, error: '대상을 찾을 수 없습니다.' };
}

function handleAdminDelete_(ss, body) {
  if (!verifyAdminPin_(ss, body.pin)) {
    return { ok: false, error: '관리자 PIN이 일치하지 않습니다.' };
  }
  const targetType = body.targetType;
  const targetId = sanitizeText_(body.targetId, 60);
  if (!targetId) {
    return { ok: false, error: '삭제할 ID가 필요합니다.' };
  }

  const map = {
    post: SHEET_NAMES.POSTS,
    comment: SHEET_NAMES.COMMENTS,
    phrase: SHEET_NAMES.PHRASES,
    song: SHEET_NAMES.SONGS,
  };
  const sheetName = map[targetType];
  if (!sheetName) {
    return { ok: false, error: '지원하지 않는 삭제 대상입니다.' };
  }

  deleteRowsByColValue_(ss.getSheetByName(sheetName), 0, targetId);
  if (targetType === 'post') {
    deleteRowsByColValue_(ss.getSheetByName(SHEET_NAMES.COMMENTS), 1, targetId);
    deleteRowsByColValue_(ss.getSheetByName(SHEET_NAMES.REPORTS), 2, targetId);
    // 패들렛 API에는 삭제 엔드포인트가 없어 웹앱 피드에서 숨김 처리합니다.
    const hiddenSheet = ss.getSheetByName(SHEET_NAMES.HIDDEN_POSTS);
    hiddenSheet.appendRow([targetId, new Date().toISOString()]);
  }
  return { ok: true };
}

function handleRecordConsent_(ss, body) {
  const clientId = sanitizeText_(body.clientId, 60);
  const authorClass = sanitizeText_(body.authorClass, 20);
  const authorName = sanitizeText_(body.authorName, 20);
  const consentVersion = sanitizeText_(body.consentVersion, 40) || '2026-toegye-v1';
  if (!clientId || !authorClass || !authorName) {
    return { ok: false, error: '동의자 정보가 누락되었습니다.' };
  }
  const sheet = ss.getSheetByName(SHEET_NAMES.CONSENT_LOGS);
  sheet.appendRow([
    makeId_('cns'),
    new Date().toISOString(),
    clientId,
    authorClass,
    authorName,
    consentVersion,
  ]);
  return { ok: true, consentCount: Math.max(0, sheet.getLastRow() - 1) };
}

function handleReportPost_(ss, body) {
  const postId = sanitizeText_(body.postId, 60);
  const reporterClass = sanitizeText_(body.reporterClass, 20);
  const reporterName = sanitizeText_(body.reporterName, 20);
  const reason = sanitizeText_(body.reason, 80);
  const detail = sanitizeText_(body.detail, 240);
  if (!postId || !reporterClass || !reporterName || !reason) {
    return { ok: false, error: '신고 사유와 신고자 정보를 입력해 주세요.' };
  }
  const report = {
    id: makeId_('rep'),
    createdAt: new Date().toISOString(),
    postId,
    reporterClass,
    reporterName,
    reason,
    detail,
  };
  ss.getSheetByName(SHEET_NAMES.REPORTS).appendRow([
    report.id,
    report.createdAt,
    report.postId,
    report.reporterClass,
    report.reporterName,
    report.reason,
    report.detail,
  ]);
  return { ok: true, report };
}

function handleAdminUpdateSettings_(ss, body) {
  if (!verifyAdminPin_(ss, body.pin)) {
    return { ok: false, error: '관리자 PIN이 일치하지 않습니다.' };
  }
  const next = body.settings || {};
  const sheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);

  if (next.currentStage !== undefined) {
    upsertSetting_(sheet, 'currentStage', String(Number(next.currentStage) || 1));
  }
  if (next.votingOpen !== undefined) {
    upsertSetting_(sheet, 'votingOpen', next.votingOpen ? 'true' : 'false');
  }
  if (next.notice !== undefined) {
    upsertSetting_(sheet, 'notice', sanitizeText_(next.notice, 140));
  }
  return { ok: true, settings: readPublicSettings_(ss) };
}

/* ── 스프레드시트 & 드라이브 헬퍼 ──────────────────────────────────────── */

function getOrCreateSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;

  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('SPREADSHEET_ID');
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (_) {
      // recreate if deleted
    }
  }
  const ss = SpreadsheetApp.create('2026_졸업영상_제작소_DB');
  props.setProperty('SPREADSHEET_ID', ss.getId());
  return ss;
}

function getOrCreatePhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('DRIVE_FOLDER_ID');
  if (savedId) {
    try {
      return DriveApp.getFolderById(savedId);
    } catch (_) {
      // recreate if deleted
    }
  }
  const folder = DriveApp.createFolder('2026_졸업영상_사진');
  props.setProperty('DRIVE_FOLDER_ID', folder.getId());
  return folder;
}

function saveImageToDrive_(base64Data, mimeType, fileName) {
  const folder = getOrCreatePhotoFolder_();
  const bytes = Utilities.base64Decode(base64Data);
  const blob = Utilities.newBlob(bytes, mimeType || 'image/jpeg', fileName || 'photo.jpg');
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  // Padlet 첨부 링크와 웹앱 <img> 모두에서 바로 이미지를 인식하도록 직접 이미지 URL 반환
  return 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w1200';
}

function ensureInitialized_(ss) {
  Object.keys(HEADERS).forEach((name) => {
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.appendRow(HEADERS[name]);
    } else if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS[name]);
    }
  });

  const settingsSheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
  const currentSettings = readSettingsMap_(ss);
  Object.keys(DEFAULT_SETTINGS).forEach((k) => {
    if (currentSettings[k] === undefined) {
      settingsSheet.appendRow([k, DEFAULT_SETTINGS[k]]);
    }
  });

  const phraseSheet = ss.getSheetByName(SHEET_NAMES.PHRASES);
  if (phraseSheet.getLastRow() <= 1) {
    const nowIso = new Date().toISOString();
    const starters = [
      ['phr_init_1', nowIso, 'opening', '2021년 봄, 작은 발걸음으로 시작된 우리의 이야기', '선생님', '제작진', '[]'],
      ['phr_init_2', nowIso, 'memory', '키는 자랐고, 마음은 더 자랐습니다', '선생님', '제작진', '[]'],
      ['phr_init_3', nowIso, 'memory', '함께 웃고, 함께 울었던 우리의 2,190일', '선생님', '제작진', '[]'],
      ['phr_init_4', nowIso, 'thanks', '고맙다는 말, 이제야 전합니다', '선생님', '제작진', '[]'],
      ['phr_init_5', nowIso, 'ending', '끝이 아닌, 새로운 시작 — 너희의 내일을 응원해!', '선생님', '제작진', '[]'],
      ['phr_init_6', nowIso, 'ending', '안녕, 나의 초등학교! 우리는 영원한 친구', '선생님', '제작진', '[]'],
    ];
    starters.forEach((row) => phraseSheet.appendRow(row));
  }

  const songSheet = ss.getSheetByName(SHEET_NAMES.SONGS);
  if (songSheet.getLastRow() <= 1) {
    const nowIso = new Date().toISOString();
    const starterSongs = [
      ['song_init_1', nowIso, 'emotional', '이젠 안녕', '015B', '졸업식 엔딩에 빠질 수 없는 감동 명곡', '', '선생님', '제작진', '[]'],
      ['song_init_2', nowIso, 'emotional', '걱정말아요 그대', '이적', '1~6학년 회상 장면과 잘 어울리는 따뜻한 곡', '', '선생님', '제작진', '[]'],
      ['song_init_3', nowIso, 'emotional', '나는 반딧불', '황가람', '우리 모두가 반짝이는 존재라는 응원의 메시지', '', '선생님', '제작진', '[]'],
      ['song_init_4', nowIso, 'upbeat', '말하는 대로', '처진달팽이', '운동회·체험학습·NG 장면에 어울리는 밝은 곡', '', '선생님', '제작진', '[]'],
      ['song_init_5', nowIso, 'upbeat', '그대에게', '무한궤도', '신나는 행사 하이라이트용 응원가', '', '선생님', '제작진', '[]'],
      ['song_init_6', nowIso, 'ending', '졸업식 노래 (6학년 합창)', '우리 모두', '우리가 직접 불러서 넣으면 더욱 특별해요', '', '선생님', '제작진', '[]'],
    ];
    starterSongs.forEach((row) => songSheet.appendRow(row));
  }
}

function readAllData_(ss) {
  const phrasesRows = ss.getSheetByName(SHEET_NAMES.PHRASES).getDataRange().getValues();
  const songsRows = ss.getSheetByName(SHEET_NAMES.SONGS).getDataRange().getValues();

  const phrases = phrasesRows.slice(1).map((r) => ({
    id: String(r[0]),
    createdAt: String(r[1]),
    section: String(r[2]),
    text: String(r[3]),
    authorClass: String(r[4]),
    authorName: String(r[5]),
    votedBy: parseJsonArray_(r[6]),
  }));

  const songs = songsRows.slice(1).map((r) => ({
    id: String(r[0]),
    createdAt: String(r[1]),
    mood: String(r[2]),
    title: String(r[3]),
    artist: String(r[4]),
    reason: String(r[5]),
    youtubeUrl: String(r[6]),
    authorClass: String(r[7]),
    authorName: String(r[8]),
    votedBy: parseJsonArray_(r[9]),
  }));

  const cfg = getPadletConfig_();
  let posts = null;
  let comments = null;
  let padlet = {
    enabled: false,
    boardId: cfg.boardId,
    boardTitle: '우리의 졸업영상 만들기',
    liveUrl: 'https://padlet.com/TGES/padlet-' + cfg.boardId,
    qrCodeUrl: '',
  };

  if (cfg.enabled) {
    try {
      const boardData = padletFetchBoard_(cfg);
      const likesMap = readPostLikesMap_(ss);
      const hiddenSet = readHiddenPostSet_(ss);

      posts = boardData.posts
        .filter((p) => !hiddenSet[p.id])
        .map((p) => {
          p.likedBy = likesMap[p.id] || [];
          return p;
        });
      comments = boardData.comments.filter((c) => !hiddenSet[c.postId]);
      padlet = boardData.padlet;
    } catch (err) {
      padlet.error = String(err && err.message ? err.message : err);
    }
  }

  if (posts === null) {
    const postsRows = ss.getSheetByName(SHEET_NAMES.POSTS).getDataRange().getValues();
    const commentsRows = ss.getSheetByName(SHEET_NAMES.COMMENTS).getDataRange().getValues();
    posts = postsRows.slice(1).map((r) => ({
      id: String(r[0]),
      createdAt: String(r[1]),
      authorClass: String(r[2]),
      authorName: String(r[3]),
      authorAvatar: String(r[4]),
      category: String(r[5]),
      section: String(r[6]),
      caption: String(r[7]),
      imageUrl: String(r[8]),
      likedBy: parseJsonArray_(r[9]),
    }));
    comments = commentsRows.slice(1).map((r) => ({
      id: String(r[0]),
      postId: String(r[1]),
      createdAt: String(r[2]),
      authorClass: String(r[3]),
      authorName: String(r[4]),
      authorAvatar: String(r[5]),
      text: String(r[6]),
    }));
  }

  const consentSheet = ss.getSheetByName(SHEET_NAMES.CONSENT_LOGS);
  const consentCount = Math.max(0, consentSheet.getLastRow() - 1);
  const reportsRows = ss.getSheetByName(SHEET_NAMES.REPORTS).getDataRange().getValues();
  const reports = reportsRows.slice(1).map((r) => ({
    id: String(r[0]),
    createdAt: String(r[1]),
    postId: String(r[2]),
    reporterClass: String(r[3]),
    reporterName: String(r[4]),
    reason: String(r[5]),
    detail: String(r[6]),
  }));

  return {
    posts,
    comments,
    phrases,
    songs,
    padlet,
    reports,
    consentCount,
    settings: readPublicSettings_(ss),
  };
}

function readPostLikesMap_(ss) {
  const sheet = ss.getSheetByName(SHEET_NAMES.POST_LIKES);
  const rows = sheet.getDataRange().getValues();
  const map = {};
  for (let i = 1; i < rows.length; i++) {
    const pid = String(rows[i][0] || '').trim();
    if (pid) map[pid] = parseJsonArray_(rows[i][1]);
  }
  return map;
}

function togglePostLikeInSheet_(ss, postId, clientId) {
  const sheet = ss.getSheetByName(SHEET_NAMES.POST_LIKES);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === postId) {
      const likedBy = parseJsonArray_(rows[i][1]);
      const idx = likedBy.indexOf(clientId);
      let liked = false;
      if (idx >= 0) {
        likedBy.splice(idx, 1);
      } else {
        likedBy.push(clientId);
        liked = true;
      }
      sheet.getRange(i + 1, 2).setValue(JSON.stringify(likedBy));
      return { liked, likedBy };
    }
  }
  const initial = [clientId];
  sheet.appendRow([postId, JSON.stringify(initial)]);
  return { liked: true, likedBy: initial };
}

function readHiddenPostSet_(ss) {
  const sheet = ss.getSheetByName(SHEET_NAMES.HIDDEN_POSTS);
  const rows = sheet.getDataRange().getValues();
  const set = {};
  for (let i = 1; i < rows.length; i++) {
    const pid = String(rows[i][0] || '').trim();
    if (pid) set[pid] = true;
  }
  return set;
}

function readSettingsMap_(ss) {
  const rows = ss.getSheetByName(SHEET_NAMES.SETTINGS).getDataRange().getValues();
  const map = {};
  for (let i = 1; i < rows.length; i++) {
    const k = String(rows[i][0] || '').trim();
    if (k) map[k] = String(rows[i][1] ?? '');
  }
  return map;
}

function readPublicSettings_(ss) {
  const map = readSettingsMap_(ss);
  return {
    currentStage: Number(map.currentStage || 1),
    votingOpen: map.votingOpen !== 'false',
    notice: map.notice || DEFAULT_SETTINGS.notice,
  };
}

function verifyAdminPin_(ss, rawPin) {
  const map = readSettingsMap_(ss);
  const expected = String(map.adminPin || DEFAULT_SETTINGS.adminPin);
  return String(rawPin || '').trim() === expected;
}

function upsertSetting_(sheet, key, value) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value]);
}

function deleteRowsByColValue_(sheet, colIndex, matchValue) {
  const rows = sheet.getDataRange().getValues();
  for (let i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][colIndex]) === matchValue) {
      sheet.deleteRow(i + 1);
    }
  }
}

/* ── 유틸리티 ──────────────────────────────────────────────────────────── */

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function parseJsonArray_(val) {
  if (Array.isArray(val)) return val;
  try {
    const parsed = JSON.parse(String(val || '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function sanitizeText_(val, maxLen) {
  return String(val ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen || 200);
}

function sanitizeUrl_(val) {
  const s = String(val ?? '').trim().slice(0, 300);
  if (!s) return '';
  if (s.indexOf('https://') === 0 || s.indexOf('http://') === 0) {
    return s;
  }
  return '';
}

function stripHtml_(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtmlGas_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function containsBannedWord_(text) {
  const normalized = String(text || '').toLowerCase().replace(/\s+/g, '');
  for (let i = 0; i < BANNED_WORDS_GAS.length; i++) {
    if (normalized.indexOf(BANNED_WORDS_GAS[i]) >= 0) {
      return true;
    }
  }
  return false;
}

function makeId_(prefix) {
  return prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}
