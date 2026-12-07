/**
 * ============================================================================
 * 2026 6학년 졸업 영상 제작소 — Google Apps Script 백엔드 (Code.gs)
 * ============================================================================
 * [설치 방법]
 * 1. Google Apps Script 편집기에 이 파일 내용을 전체 붙여넣고 저장합니다.
 * 2. 상단 함수 선택 드롭다운에서 `setupInitialDatabase`를 선택하고 [실행]을 눌러
 *    Google Sheets 및 Google Drive 권한을 한 번 승인합니다.
 * 3. [배포] > [배포 관리]에서 기존 배포를 선택한 뒤, [수정(연필)] > 버전 [새 버전] >
 *    액세스 권한 [모든 사용자] > [배포]를 누르면 기존 배포 ID가 그대로 유지됩니다.
 */

const SHEET_NAMES = {
  POSTS: 'Posts',
  COMMENTS: 'Comments',
  PHRASES: 'Phrases',
  SONGS: 'Songs',
  SETTINGS: 'Settings',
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
};

const DEFAULT_SETTINGS = {
  currentStage: '1',
  votingOpen: 'true',
  notice: '우리 손으로 만드는 6학년 졸업 영상! 사진도 올리고 문구·노래에 투표해 주세요 🎬',
  adminPin: '2026',
};

/**
 * 최초 1회 실행용: 권한 승인 + 스프레드시트/드라이브 폴더/기본 후보 데이터 초기화
 */
function setupInitialDatabase() {
  const ss = getOrCreateSpreadsheet_();
  const folder = getOrCreatePhotoFolder_();
  ensureInitialized_(ss);
  Logger.log('초기화 완료! 스프레드시트 URL: ' + ss.getUrl());
  Logger.log('사진 저장 폴더 URL: ' + folder.getUrl());
  return {
    spreadsheetUrl: ss.getUrl(),
    folderUrl: folder.getUrl(),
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
      default:
        return jsonResponse_({ ok: false, error: '알 수 없는 action: ' + action });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

/* ── 핸들러 구현 ───────────────────────────────────────────────────────── */

function handleCreatePost_(ss, body) {
  const authorClass = sanitizeText_(body.authorClass, 20);
  const authorName = sanitizeText_(body.authorName, 20);
  const caption = sanitizeText_(body.caption, 400);
  if (!authorClass || !authorName || !caption) {
    return { ok: false, error: '반, 이름, 이야기를 모두 입력해 주세요.' };
  }

  let imageUrl = '';
  if (body.imageBase64) {
    imageUrl = saveImageToDrive_(
      body.imageBase64,
      body.imageMimeType || 'image/jpeg',
      body.imageFileName || 'photo.jpg'
    );
  }

  const post = {
    id: makeId_('post'),
    createdAt: new Date().toISOString(),
    authorClass,
    authorName,
    authorAvatar: sanitizeText_(body.authorAvatar, 8) || '🎬',
    category: sanitizeText_(body.category, 20) || 'filming',
    section: sanitizeText_(body.section, 20) || 'memory',
    caption,
    imageUrl,
    likedBy: [],
  };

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

  const comment = {
    id: makeId_('cmt'),
    postId,
    createdAt: new Date().toISOString(),
    authorClass,
    authorName,
    authorAvatar: sanitizeText_(body.authorAvatar, 8) || '💬',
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
  const voteColIndex = sheetName === SHEET_NAMES.PHRASES ? 6 : 9; // 0-based index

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
  }
  return { ok: true };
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
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200';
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

  // 기본 Settings 채우기
  const settingsSheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
  const currentSettings = readSettingsMap_(ss);
  Object.keys(DEFAULT_SETTINGS).forEach((k) => {
    if (currentSettings[k] === undefined) {
      settingsSheet.appendRow([k, DEFAULT_SETTINGS[k]]);
    }
  });

  // 문구 시트가 비어 있으면 추천 시작 문구 채우기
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

  // 음악 시트가 비어 있으면 추천 시작 곡 채우기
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
  const postsRows = ss.getSheetByName(SHEET_NAMES.POSTS).getDataRange().getValues();
  const commentsRows = ss.getSheetByName(SHEET_NAMES.COMMENTS).getDataRange().getValues();
  const phrasesRows = ss.getSheetByName(SHEET_NAMES.PHRASES).getDataRange().getValues();
  const songsRows = ss.getSheetByName(SHEET_NAMES.SONGS).getDataRange().getValues();

  const posts = postsRows.slice(1).map((r) => ({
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

  const comments = commentsRows.slice(1).map((r) => ({
    id: String(r[0]),
    postId: String(r[1]),
    createdAt: String(r[2]),
    authorClass: String(r[3]),
    authorName: String(r[4]),
    authorAvatar: String(r[5]),
    text: String(r[6]),
  }));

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

  return {
    posts,
    comments,
    phrases,
    songs,
    settings: readPublicSettings_(ss),
  };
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

function makeId_(prefix) {
  return prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}
