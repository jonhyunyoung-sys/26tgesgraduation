/**
 * 퇴계스타그램 — 퇴계초 6학년 졸업 영상 제작소 전역 설정
 */
(function (global) {
  'use strict';

  const DEPLOYMENT_ID =
    'AKfycbxGaJUi2rUxthqsErryTP3h-dfIWJxMOU8pVjiqP__lI9AjpOJjtc_vL9VXBRB5mAzMdi';

  const APP_CONFIG = {
    DEPLOYMENT_ID,
    API_URL: `https://script.google.com/macros/s/${DEPLOYMENT_ID}/exec`,
    SITE_TITLE: '퇴계스타그램',
    SITE_SUBTITLE: '퇴계초 6학년 졸업 영상 제작소',
    SCHOOL_NAME: '퇴계초등학교',
    PADLET_BOARD_ID: 's0266fhgd2uor9dsy0ek',
    PADLET_BOARD_URL: 'https://padlet.com/TGES/padlet-s0266fhgd2uor9dsy0ek',

    CONSENT_VERSION: '2026-toegye-v1',

    CONSENT_ITEMS: [
      {
        id: 'no_abuse',
        title: '1. 타인 비방 및 욕설 금지',
        desc: '친구나 선생님을 놀리거나 비방하는 말, 욕설·비속어를 절대 쓰지 않겠습니다.',
      },
      {
        id: 'no_rumor',
        title: '2. 저격글 및 허위사실 유포 금지',
        desc: '특정 친구를 겨냥하는 저격글, 따돌림을 유도하는 글, 사실이 아닌 거짓 소문을 올리지 않겠습니다.',
      },
      {
        id: 'no_impersonation',
        title: '3. 타인 사진 도용 및 무단 게시 금지',
        desc: '다른 사람의 사진을 도용하거나, 당사자 허락 없이 얼굴이 나온 사진·창피한 사진을 올리지 않겠습니다.',
      },
      {
        id: 'photo_consent',
        title: '4. 사진 공유 및 졸업 영상 활용 동의',
        desc: '내가 올리는 사진·문구·댓글이 퇴계초 6학년 친구들 및 선생님과 공유되고 2026 졸업식 영상 제작에 사용되는 것에 동의합니다. (함께 찍힌 친구의 동의도 확인했습니다.)',
      },
      {
        id: 'privacy_moderation',
        title: '5. 개인정보 보호 및 관리자 조치 동의',
        desc: '전화번호·집 주소 등 개인정보를 올리지 않으며, 약속을 어긴 글은 선생님이 사전 통보 없이 삭제·숨김 처리할 수 있음에 동의합니다.',
      },
    ],

    PHOTO_FILTERS: [
      { id: 'none', label: '원본', css: 'none' },
      { id: 'warm', label: '따뜻함', css: 'sepia(0.18) saturate(1.22) brightness(1.04)' },
      { id: 'vintage', label: '추억필름', css: 'contrast(1.08) sepia(0.32) brightness(0.98)' },
      { id: 'vivid', label: '선명하게', css: 'contrast(1.15) saturate(1.32)' },
      { id: 'mono', label: '흑백감성', css: 'grayscale(1) contrast(1.1)' },
    ],

    QUICK_HASHTAGS: [
      '#퇴계스타그램',
      '#6학년추억',
      '#졸업영상',
      '#촬영현장',
      '#우리반최고',
      '#NG대방출',
    ],

    REPORT_REASONS: [
      '비방·욕설 표현',
      '저격글·허위사실 유포',
      '타인 사진 도용·동의 없음',
      '개인정보 노출',
      '기타 부적절한 내용',
    ],

    // 1차 클라이언트 비속어/비방 필터 (선생님 관리자 모드에서도 즉시 삭제·숨김 가능)
    BANNED_WORDS: [
      '시발', '씨발', 'ㅅㅂ', 'ㅆㅂ',
      '병신', 'ㅂㅅ', '지랄', 'ㅈㄹ',
      '개새끼', '새끼', '미친놈', '미친년',
      '존나', 'ㅈㄴ', '꺼져', '뒤져', '닥쳐',
      '찐따', '장애인', '느금마', '엠창',
    ],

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
      CONSENT: 'grad26_consent_v1',
    },

    DEFAULT_ADMIN_PIN: '2026',
  };

  global.APP_CONFIG = Object.freeze(APP_CONFIG);
})(window);
