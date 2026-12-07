/**
 * 2026 6학년 졸업 영상 제작소 — API 클라이언트 & 이미지 압축
 * - Google Apps Script 웹앱(doGet/doPost) 연동
 * - CORS 프리플라이트 회피를 위해 POST는 Content-Type: text/plain;charset=utf-8 사용
 * - 백엔드 미배포/오프라인 시 자동으로 로컬 미리보기(Demo) 모드로 동작
 */
(function (global) {
  'use strict';

  const CONFIG = global.APP_CONFIG;

  function loadDemoDb() {
    try {
      const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.DEMO_DB);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.posts) && Array.isArray(parsed.phrases)) {
          return parsed;
        }
      }
    } catch (_) {
      // ignore storage parse error
    }
    const starter = global.DEMO_DATA.createStarterData();
    saveDemoDb(starter);
    return starter;
  }

  function saveDemoDb(db) {
    try {
      localStorage.setItem(CONFIG.STORAGE_KEYS.DEMO_DB, JSON.stringify(db));
    } catch (_) {
      // ignore quota error in demo mode
    }
  }

  function makeId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function toggleInArray(arr, value) {
    const list = Array.isArray(arr) ? arr.slice() : [];
    const idx = list.indexOf(value);
    if (idx >= 0) {
      list.splice(idx, 1);
      return { list, active: false };
    }
    list.push(value);
    return { list, active: true };
  }

  class ApiClient {
    constructor() {
      this.mode = 'connecting'; // 'live' | 'demo' | 'connecting'
      this.lastError = '';
    }

    async fetchAll() {
      const url = `${CONFIG.API_URL}?action=getAll&_t=${Date.now()}`;
      try {
        const res = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const text = await res.text();
        const json = JSON.parse(text);
        if (!json || !json.ok || !json.data) {
          throw new Error((json && json.error) || '응답 형식이 올바르지 않습니다.');
        }
        this.mode = 'live';
        this.lastError = '';
        return { mode: 'live', data: json.data };
      } catch (err) {
        this.mode = 'demo';
        this.lastError = err && err.message ? err.message : '연결 실패';
        return { mode: 'demo', data: loadDemoDb(), error: this.lastError };
      }
    }

    async reconnect() {
      this.mode = 'connecting';
      return this.fetchAll();
    }

    async _postLive(payload) {
      const res = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload),
        redirect: 'follow',
      });
      if (!res.ok) {
        throw new Error(`서버 오류 (HTTP ${res.status})`);
      }
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch (_) {
        throw new Error('Apps Script 응답이 JSON이 아닙니다. 배포 설정을 확인해 주세요.');
      }
      if (!json.ok) {
        throw new Error(json.error || '요청을 처리하지 못했습니다.');
      }
      return json;
    }

    async createPost(payload) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'createPost', ...payload });
      }
      const db = loadDemoDb();
      const post = {
        id: makeId('post'),
        createdAt: new Date().toISOString(),
        authorClass: payload.authorClass,
        authorName: payload.authorName,
        authorAvatar: payload.authorAvatar || '🎬',
        category: payload.category || 'filming',
        section: payload.section || 'memory',
        caption: payload.caption || '',
        imageUrl: payload.imageDataUrl || '',
        likedBy: [],
      };
      db.posts.unshift(post);
      saveDemoDb(db);
      return { ok: true, post };
    }

    async toggleLike(postId, clientId) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'toggleLike', postId, clientId });
      }
      const db = loadDemoDb();
      const post = db.posts.find((p) => p.id === postId);
      if (!post) throw new Error('게시물을 찾을 수 없습니다.');
      const { list, active } = toggleInArray(post.likedBy, clientId);
      post.likedBy = list;
      saveDemoDb(db);
      return { ok: true, liked: active, likedBy: list };
    }

    async addComment(payload) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'addComment', ...payload });
      }
      const db = loadDemoDb();
      const comment = {
        id: makeId('cmt'),
        postId: payload.postId,
        createdAt: new Date().toISOString(),
        authorClass: payload.authorClass,
        authorName: payload.authorName,
        authorAvatar: payload.authorAvatar || '💬',
        text: payload.text,
      };
      db.comments.push(comment);
      saveDemoDb(db);
      return { ok: true, comment };
    }

    async addPhrase(payload) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'addPhrase', ...payload });
      }
      const db = loadDemoDb();
      const phrase = {
        id: makeId('phr'),
        createdAt: new Date().toISOString(),
        section: payload.section || 'opening',
        text: payload.text,
        authorClass: payload.authorClass,
        authorName: payload.authorName,
        votedBy: payload.clientId ? [payload.clientId] : [],
      };
      db.phrases.unshift(phrase);
      saveDemoDb(db);
      return { ok: true, phrase };
    }

    async togglePhraseVote(phraseId, clientId) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'togglePhraseVote', phraseId, clientId });
      }
      const db = loadDemoDb();
      if (db.settings && db.settings.votingOpen === false) {
        throw new Error('현재 투표가 마감되었습니다.');
      }
      const phrase = db.phrases.find((p) => p.id === phraseId);
      if (!phrase) throw new Error('문구를 찾을 수 없습니다.');
      const { list, active } = toggleInArray(phrase.votedBy, clientId);
      phrase.votedBy = list;
      saveDemoDb(db);
      return { ok: true, voted: active, votedBy: list };
    }

    async addSong(payload) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'addSong', ...payload });
      }
      const db = loadDemoDb();
      const song = {
        id: makeId('song'),
        createdAt: new Date().toISOString(),
        mood: payload.mood || 'emotional',
        title: payload.title,
        artist: payload.artist,
        reason: payload.reason || '',
        youtubeUrl: payload.youtubeUrl || '',
        authorClass: payload.authorClass,
        authorName: payload.authorName,
        votedBy: payload.clientId ? [payload.clientId] : [],
      };
      db.songs.unshift(song);
      saveDemoDb(db);
      return { ok: true, song };
    }

    async toggleSongVote(songId, clientId) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'toggleSongVote', songId, clientId });
      }
      const db = loadDemoDb();
      if (db.settings && db.settings.votingOpen === false) {
        throw new Error('현재 투표가 마감되었습니다.');
      }
      const song = db.songs.find((s) => s.id === songId);
      if (!song) throw new Error('음악을 찾을 수 없습니다.');
      const { list, active } = toggleInArray(song.votedBy, clientId);
      song.votedBy = list;
      saveDemoDb(db);
      return { ok: true, voted: active, votedBy: list };
    }

    async adminDelete(pin, targetType, targetId) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'adminDelete', pin, targetType, targetId });
      }
      if (String(pin) !== CONFIG.DEFAULT_ADMIN_PIN) {
        throw new Error('관리자 PIN이 일치하지 않습니다.');
      }
      const db = loadDemoDb();
      if (targetType === 'post') {
        db.posts = db.posts.filter((p) => p.id !== targetId);
        db.comments = db.comments.filter((c) => c.postId !== targetId);
        if (Array.isArray(db.reports)) {
          db.reports = db.reports.filter((r) => r.postId !== targetId);
        }
      } else if (targetType === 'comment') {
        db.comments = db.comments.filter((c) => c.id !== targetId);
      } else if (targetType === 'phrase') {
        db.phrases = db.phrases.filter((p) => p.id !== targetId);
      } else if (targetType === 'song') {
        db.songs = db.songs.filter((s) => s.id !== targetId);
      } else {
        throw new Error('지원하지 않는 삭제 대상입니다.');
      }
      saveDemoDb(db);
      return { ok: true };
    }

    async recordConsent(payload) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'recordConsent', ...payload });
      }
      const db = loadDemoDb();
      db.consentCount = Number(db.consentCount || 0) + 1;
      saveDemoDb(db);
      return { ok: true, consentCount: db.consentCount };
    }

    async reportPost(payload) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'reportPost', ...payload });
      }
      const db = loadDemoDb();
      db.reports = Array.isArray(db.reports) ? db.reports : [];
      const report = {
        id: makeId('rep'),
        createdAt: new Date().toISOString(),
        postId: payload.postId,
        reporterClass: payload.reporterClass,
        reporterName: payload.reporterName,
        reason: payload.reason,
        detail: payload.detail || '',
      };
      db.reports.unshift(report);
      saveDemoDb(db);
      return { ok: true, report };
    }

    async adminUpdateSettings(pin, settings) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'adminUpdateSettings', pin, settings });
      }
      if (String(pin) !== CONFIG.DEFAULT_ADMIN_PIN) {
        throw new Error('관리자 PIN이 일치하지 않습니다.');
      }
      const db = loadDemoDb();
      db.settings = { ...db.settings, ...settings };
      saveDemoDb(db);
      return { ok: true, settings: db.settings };
    }

    resetDemoData() {
      const starter = global.DEMO_DATA.createStarterData();
      saveDemoDb(starter);
      return starter;
    }
  }

  /**
   * 이미지 파일을 브라우저에서 최대 maxSize px로 리사이즈 후 (선택한 필터 적용) JPEG Base64 반환
   */
  function compressImageFile(file, maxSize = 1080, quality = 0.8, cssFilter = 'none') {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('이미지 파일(JPG, PNG, WEBP 등)만 올릴 수 있어요.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('이미지를 읽는 중 오류가 발생했습니다.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('올바른 이미지 파일이 아닙니다.'));
        img.onload = () => {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;
          if (width > maxSize || height > maxSize) {
            if (width >= height) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            } else {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          if (cssFilter && cssFilter !== 'none' && 'filter' in ctx) {
            ctx.filter = cssFilter;
          }
          ctx.drawImage(img, 0, 0, width, height);
          if ('filter' in ctx) {
            ctx.filter = 'none';
          }

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const base64 = dataUrl.split(',')[1] || '';
          const safeName = (file.name || 'photo.jpg').replace(/\.[^.]+$/, '') + '.jpg';
          resolve({
            base64,
            mimeType: 'image/jpeg',
            dataUrl,
            fileName: safeName,
            width,
            height,
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  global.ApiClient = ApiClient;
  global.compressImageFile = compressImageFile;
})(window);
