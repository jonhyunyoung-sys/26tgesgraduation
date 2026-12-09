/**
 * 2026 6학년 졸업 영상 제작소 — API 클라이언트 & 이미지 압축
 * - Google Apps Script 웹앱(doGet/doPost) 연동
 * - CORS 프리플라이트 회피를 위해 POST는 Content-Type: text/plain;charset=utf-8 사용
 * - 백엔드 미배포/오프라인 시 자동으로 로컬 미리보기(Demo) 모드로 동작
 */
(function (global) {
  'use strict';

  const CONFIG = global.APP_CONFIG;

  const DEMO_SHOP = {
    'song-vote':{label:'음악 추가 투표권',cost:20,kind:'song'},
    'phrase-vote':{label:'문구 추가 투표권',cost:20,kind:'phrase'},
    'frame-sunset':{label:'노을 프로필 테두리',cost:30},
    'frame-ocean':{label:'바다 프로필 테두리',cost:30},
    'effect-sparkle':{label:'반짝이는 프로필',cost:40},
    'effect-confetti':{label:'축하 색종이 효과',cost:50},
  };

  function demoWallet(db) {
    const earned=(db.rewards || []).reduce((sum,r)=>sum+r.points,0);
    const purchases=db.purchases || [];
    const spent=purchases.reduce((sum,id)=>sum+(DEMO_SHOP[id]?.cost || 0),0);
    return {earned,balance:earned-spent,owned:[...new Set(purchases)],equipped:db.equipped || '',
      bonus:{song:purchases.filter(p=>p==='song-vote').length,phrase:purchases.filter(p=>p==='phrase-vote').length},
      shop:DEMO_SHOP};
  }

  function demoReward(db,event,points,cap) {
    db.rewards=db.rewards || [];
    const today=new Date().toISOString().slice(0,10),kind=event.split(':')[0];
    if (!db.rewards.some(r=>r.event===event) && db.rewards.filter(r=>r.day===today && r.event.startsWith(kind+':')).length<cap) {
      db.rewards.push({event,points,day:today});
    }
    window.dispatchEvent(new Event('activity-updated'));
  }

  function loadDemoDb() {
    try {
      const raw = sessionStorage.getItem(CONFIG.STORAGE_KEYS.DEMO_DB);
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
      sessionStorage.setItem(CONFIG.STORAGE_KEYS.DEMO_DB, JSON.stringify(db));
    } catch (_) {
      throw new Error('미리보기 저장 공간이 부족해요. 더 작은 파일을 골라 주세요.');
    }
  }

  function demoRooms(db) {
    return CONFIG.CLASSES.filter(c=>c!=='선생님').map(room => {
      const students = 24;
      const shares = db.posts.filter(p=>p.authorClass===room && p.imageUrl).length;
      const profile=JSON.parse(sessionStorage.getItem(CONFIG.STORAGE_KEYS.PROFILE) || '{}');
      return {room, students, shares, label:room,bio:'',avatarUrl:'',totalCoins:profile.className===room ? demoWallet(db).earned : 0,limit:Math.min(5,1+Math.floor(4*shares/students))};
    });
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
      this.mode = CONFIG.PRIVATE ? 'live' : 'demo'; // 'live' | 'demo' | 'connecting'
      this.lastError = '';
    }

    async request(path, payload) {
      const options = payload ? {method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)} : {};
      const res = await fetch(path, {...options, credentials: 'same-origin', cache: 'no-store'});
      const json = await res.json();
      if (!json.ok) {
        if (res.status === 401 && !['login','registerStudent','studentLogin'].includes(payload?.action)) window.dispatchEvent(new Event('studio-locked'));
        throw new Error(json.error || '요청을 처리하지 못했어요.');
      }
      if (Number.isInteger(json.previousRevision)) {
        window.dispatchEvent(new CustomEvent('studio-revision',{detail:json}));
      }
      if (payload && json.wallet) window.dispatchEvent(new Event('activity-updated'));
      return json;
    }

    async fetchAll() {
      if (CONFIG.PRIVATE) {
        const result = await this.request('/api/data');
        return {mode:'live', data:result.data};
      }
      const data = loadDemoDb();
      data.participation = demoRooms(data);
      data.wallet=demoWallet(data);
      const profile=JSON.parse(sessionStorage.getItem(CONFIG.STORAGE_KEYS.PROFILE) || '{}');
      const clientId=sessionStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID);
      for (const key of ['posts','comments','songs','phrases']) {
        data[key]=data[key].map(item=>item.authorClientId===clientId && profile.name ? {...item,authorName:profile.displayName || profile.name+'(연습 학생)',authorAvatarUrl:profile.avatarUrl,decoration:data.wallet.equipped} : item);
      }
      return {mode:'demo', data};
    }

    _postLive(payload) { return this.request('/api', payload); }

    async updateProfile(payload) {
      if (this.mode === 'live') return this._postLive({action:'updateProfile',...payload});
      const profile=JSON.parse(sessionStorage.getItem(CONFIG.STORAGE_KEYS.PROFILE) || '{}');
      Object.assign(profile,{name:payload.nickname,displayName:payload.nickname+'(연습 학생)'});
      sessionStorage.setItem(CONFIG.STORAGE_KEYS.PROFILE,JSON.stringify(profile));
      return {profile};
    }

    async updateClassProfile(payload) {
      if (this.mode !== 'live') throw new Error('담임교사 계정으로 제작실에 로그인해 주세요.');
      return this._postLive({action:'updateClassProfile',...payload});
    }

    async shopAction(action,product) {
      if (this.mode === 'live') return this._postLive({action,product});
      const db=loadDemoDb(), wallet=demoWallet(db), spec=wallet.shop[product];
      if (!spec) throw new Error('상품을 확인해 주세요.');
      if (action==='buyProduct' && (spec.kind || !wallet.owned.includes(product))) {
        if (wallet.balance<spec.cost) throw new Error('코인이 부족해요.');
        if (spec.kind && wallet.bonus[spec.kind]>=10) throw new Error('추가 투표권은 최대 10장이에요.');
        db.purchases=db.purchases || [];db.purchases.push(product);
      }
      if (!spec.kind) {
        if (!(db.purchases || []).includes(product)) throw new Error('먼저 구매해 주세요.');
        db.equipped=product;
      }
      saveDemoDb(db);return {wallet:demoWallet(db)};
    }

    async createPost(payload) {
      if (this.mode === 'live') {
        const {imageDataUrl, ...upload} = payload;
        return this._postLive({ action: 'createPost', ...upload });
      }
      const db = loadDemoDb();
      const post = {
        id: makeId('post'),
        authorClientId:sessionStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID),
        createdAt: new Date().toISOString(),
        authorClass: payload.authorClass,
        authorName: payload.authorName,
        authorAvatar: payload.authorAvatar || '🎬',
        category: payload.category || 'filming',
        section: payload.section || 'memory',
        format: payload.format || 'photo',
        visibility: payload.visibility || 'public',
        referenceTitle:payload.referenceTitle || '',
        referenceUrl:payload.referenceUrl || '',
        referenceVideoId:payload.referenceUrl?.match(/[?&]v=([A-Za-z0-9_-]{11})/)?.[1] || '',
        caption: payload.caption || '',
        imageUrl: payload.imageDataUrl || '',
        likedBy: [],
      };
      db.posts.unshift(post);
      if (post.format!=='reference') demoReward(db,'share:'+(payload.imageDataUrl || post.id),10,5);
      saveDemoDb(db);
      return { ok: true, post, participation:demoRooms(db) };
    }

    async toggleLike(postId, clientId, selected) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'toggleLike', postId, selected });
      }
      const db = loadDemoDb();
      const post = db.posts.find((p) => p.id === postId);
      if (!post) throw new Error('게시물을 찾을 수 없습니다.');
      const { list, active } = toggleInArray(post.likedBy, clientId);
      post.likedBy = list;
      if (active && post.authorClientId!==clientId) demoReward(db,'like:'+postId,1,10);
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
        authorClientId:sessionStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID),
        postId: payload.postId,
        createdAt: new Date().toISOString(),
        authorClass: payload.authorClass,
        authorName: payload.authorName,
        authorAvatar: payload.authorAvatar || '💬',
        text: payload.text,
      };
      db.comments.push(comment);
      if (db.posts.find(p=>p.id===payload.postId)?.authorClientId!==comment.authorClientId) demoReward(db,'comment:'+payload.postId,2,5);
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
        authorClientId:sessionStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID),
        createdAt: new Date().toISOString(),
        section: payload.section || 'opening',
        text: payload.text,
        authorClass: payload.authorClass,
        authorName: payload.authorName,
        votedBy: [],
      };
      db.phrases.unshift(phrase);
      saveDemoDb(db);
      return { ok: true, phrase };
    }

    async togglePhraseVote(phraseId, clientId, selected, room) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'togglePhraseVote', phraseId, selected });
      }
      const db = loadDemoDb();
      if (db.settings && db.settings.votingOpen === false) {
        throw new Error('현재 투표가 마감되었습니다.');
      }
      const phrase = db.phrases.find((p) => p.id === phraseId);
      if (!phrase) throw new Error('문구를 찾을 수 없습니다.');
      const limit = (demoRooms(db).find(r => r.room === room)?.limit || 1)+demoWallet(db).bonus.phrase;
      if (!phrase.votedBy.includes(clientId) && db.phrases.filter(x=>x.votedBy.includes(clientId)).length >= limit) throw new Error('사용할 수 있는 표를 모두 썼어요.');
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
        authorClientId:sessionStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID),
        createdAt: new Date().toISOString(),
        mood: payload.mood || 'emotional',
        title: payload.title,
        artist: payload.artist,
        reason: payload.reason || '',
        youtubeUrl: payload.youtubeUrl || '',
        authorClass: payload.authorClass,
        authorName: payload.authorName,
        votedBy: [],
      };
      db.songs.unshift(song);
      saveDemoDb(db);
      return { ok: true, song };
    }

    async toggleSongVote(songId, clientId, selected, room) {
      if (this.mode === 'live') {
        return this._postLive({ action: 'toggleSongVote', songId, selected });
      }
      const db = loadDemoDb();
      if (db.settings && db.settings.votingOpen === false) {
        throw new Error('현재 투표가 마감되었습니다.');
      }
      const song = db.songs.find((s) => s.id === songId);
      if (!song) throw new Error('음악을 찾을 수 없습니다.');
      const limit = (demoRooms(db).find(r => r.room === room)?.limit || 1)+demoWallet(db).bonus.song;
      if (!song.votedBy.includes(clientId) && db.songs.filter(x=>x.votedBy.includes(clientId)).length >= limit) throw new Error('사용할 수 있는 표를 모두 썼어요.');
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

    async updateAvatar(payload) {
      if (this.mode === 'live') {
        const { dataUrl, ...upload } = payload;
        return this._postLive({ action: 'updateAvatar', ...upload });
      }
      return { ok: true, avatarUrl: payload.clear ? '' : (payload.dataUrl || '') };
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
