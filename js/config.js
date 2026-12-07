/**
 * 2026 6학년 졸업 영상 제작소 — 전역 설정
 */
(function (global) {
  'use strict';

  const DEPLOYMENT_ID =
    'AKfycbxGaJUi2rUxthqsErryTP3h-dfIWJxMOU8pVjiqP__lI9AjpOJjtc_vL9VXBRB5mAzMdi';

  const APP_CONFIG = {
    DEPLOYMENT_ID,
    API_URL: `https://script.google.com/macros/s/${DEPLOYMENT_ID}/exec`,
    SITE_TITLE: '2026 6학년 졸업 영상 제작소',
    SITE_SUBTITLE: '우리가 직접 만드는 마지막 영화 🎬',
    SCHOOL_NAME: '태강삼육초등학교',
    PADLET_BOARD_ID: 's0266fhgd2uor9dsy0ek',
    PADLET_BOARD_URL: 'https://padlet.com/TGES/padlet-s0266fhgd2uor9dsy0ek',

    CLASSES: ['6-1', '6-2', '6-3', '6-4', '6-5', '6-6', '6-7', '6-8', '선생님'],

    AVATARS: ['🎬', '📸', '🎵', '🦊', '🐱', '🐶', '🐼', '🐰', '🦁', '🐥', '🌟', '🎓'],

    POST_CATEGORIES: [
      { id: 'all', label: '전체', emoji: '✨' },
      { id: 'filming', label: '촬영 현장', emoji: '🎬' },
      { id: 'memory', label: '추억 사진', emoji: '📷' },
      { id: 'editing', label: '편집 중', emoji: '✂️' },
      { id: 'message', label: '한마디', emoji: '💌' },
      { id: 'ng', label: 'NG·비하인드', emoji: '🤣' },
    ],

    VIDEO_SECTIONS: [
      { id: 'opening', label: '오프닝', emoji: '🌅' },
      { id: 'memory', label: '회상', emoji: '🎞️' },
      { id: 'event', label: '행사', emoji: '🎉' },
      { id: 'interview', label: '인터뷰', emoji: '🎤' },
      { id: 'ng', label: 'NG', emoji: '🤣' },
      { id: 'ending', label: '엔딩', emoji: '🎓' },
    ],

    PHRASE_SECTIONS: [
      { id: 'all', label: '전체', emoji: '✨' },
      { id: 'opening', label: '오프닝', emoji: '🌅' },
      { id: 'memory', label: '회상', emoji: '🎞️' },
      { id: 'thanks', label: '감사', emoji: '💌' },
      { id: 'ending', label: '엔딩', emoji: '🎉' },
    ],

    SONG_MOODS: [
      { id: 'all', label: '전체', emoji: '✨' },
      { id: 'emotional', label: '감동·회상', emoji: '💧' },
      { id: 'upbeat', label: '신남·하이라이트', emoji: '🎉' },
      { id: 'ending', label: '오프닝·엔딩', emoji: '🌅' },
    ],

    STAGES: [
      { id: 1, title: '1. 문구·음악 투표', desc: '졸업 영상의 자막과 BGM 고르기' },
      { id: 2, title: '2. 추억 사진 모으기', desc: '1~6학년 사진 & 친구들 모습 올리기' },
      { id: 3, title: '3. 인터뷰·현장 촬영', desc: '우리 반 인터뷰와 비하인드 찍기' },
      { id: 4, title: '4. 영상 편집', desc: '모아진 사진·영상 하나로 엮기' },
      { id: 5, title: '5. 시사회·졸업식 상영', desc: '완성된 우리들의 영화 함께 보기' },
    ],

    STORAGE_KEYS: {
      PROFILE: 'grad26_staff_profile_v1',
      CLIENT_ID: 'grad26_client_id_v1',
      DEMO_DB: 'grad26_demo_db_v1',
    },

    DEFAULT_ADMIN_PIN: '2026',
  };

  global.APP_CONFIG = Object.freeze(APP_CONFIG);
})(window);
