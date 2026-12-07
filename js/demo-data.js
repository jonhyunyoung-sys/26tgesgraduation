/**
 * 퇴계스타그램 — 초기/미리보기 데모 데이터
 * Apps Script 백엔드 연결 전에도 모든 기능을 즉시 체험할 수 있도록 로컬 데이터를 제공합니다.
 */
(function (global) {
  'use strict';

  function makeSvgPolaroid(bg1, bg2, emoji, title, subtitle) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="800" height="800" fill="url(#g)"/>
      <circle cx="670" cy="130" r="115" fill="rgba(255,255,255,0.18)"/>
      <circle cx="130" cy="670" r="150" fill="rgba(255,255,255,0.14)"/>
      <text x="400" y="340" font-size="148" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
      <text x="400" y="495" font-family="sans-serif" font-size="40" font-weight="700" fill="#ffffff" text-anchor="middle">${title}</text>
      <text x="400" y="552" font-family="sans-serif" font-size="25" fill="rgba(255,255,255,0.92)" text-anchor="middle">${subtitle}</text>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function createStarterData() {
    const now = Date.now();
    const hour = 3600 * 1000;

    return {
      posts: [
        {
          id: 'post_demo_1',
          createdAt: new Date(now - 2 * hour).toISOString(),
          authorClass: '6-2',
          authorName: '김하늘',
          authorAvatar: '🎬',
          category: 'filming',
          section: 'interview',
          caption:
            '점심시간에 복도에서 6학년 인터뷰 1차 촬영 완료! 카메라 앞에 서니까 다들 갑자기 어색해져서 엄청 웃었어요 🤣 #퇴계스타그램 #촬영현장 #우리반최고',
          imageUrl: makeSvgPolaroid('#f09433', '#dc2743', '🎥', '퇴계초 복도 인터뷰 첫 촬영!', '6학년 2반 촬영팀 · REC 🔴'),
          likedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e'],
        },
        {
          id: 'post_demo_2',
          createdAt: new Date(now - 6 * hour).toISOString(),
          authorClass: '6-1',
          authorName: '이준서',
          authorAvatar: '📸',
          category: 'memory',
          section: 'memory',
          caption:
            '1학년 입학식 때 퇴계초 정문 앞에서 찍었던 사진 발견!! 지금이랑 키 차이가 두 배네요 ㅋㅋ 같은 자리에서 졸업 사진도 똑같은 포즈로 찍자! #6학년추억 #졸업영상',
          imageUrl: makeSvgPolaroid('#4F8EF7', '#833AB4', '🏫', '1학년 입학식 vs 지금', '같은 장소, 같은 포즈 도전!'),
          likedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_f', 'demo_g', 'demo_h', 'demo_i'],
        },
        {
          id: 'post_demo_3',
          createdAt: new Date(now - 14 * hour).toISOString(),
          authorClass: '6-4',
          authorName: '박서연',
          authorAvatar: '🌟',
          category: 'ng',
          section: 'ng',
          caption:
            '선생님 축하 인사 찍다가 문이 삐걱거려서 3번 연속 NG 났어요 ㅋㅋㅋ 엔딩 뒤에 NG 모음 꼭 넣읍시다! #NG대방출 #퇴계스타그램',
          imageUrl: makeSvgPolaroid('#833AB4', '#E1306C', '🤣', '대폭소 NG 비하인드', '스태프들도 웃음 참기 실패'),
          likedBy: ['demo_a', 'demo_c', 'demo_d'],
        },
        {
          id: 'post_demo_4',
          createdAt: new Date(now - 24 * hour).toISOString(),
          authorClass: '선생님',
          authorName: '담임선생님',
          authorAvatar: '🎓',
          category: 'message',
          section: 'opening',
          caption:
            '퇴계초 6학년 친구들이 직접 문구도 고르고 노래도 뽑아 만드는 퇴계스타그램! 예쁘고 따뜻한 추억 사진 많이 올려주세요 💛 #퇴계스타그램 #졸업영상',
          imageUrl: makeSvgPolaroid('#16a37f', '#3b82f6', '✨', '2026 퇴계스타그램 오픈', '여러분의 아이디어가 졸업 영화가 됩니다'),
          likedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e', 'demo_f'],
        },
      ],

      comments: [
        {
          id: 'cmt_demo_1',
          postId: 'post_demo_1',
          createdAt: new Date(now - 1.5 * hour).toISOString(),
          authorClass: '6-3',
          authorName: '최민지',
          authorAvatar: '🐰',
          text: '우와 벌써 찍었구나! 우리 반도 내일 음악실에서 찍기로 했어요 🔥',
        },
        {
          id: 'cmt_demo_2',
          postId: 'post_demo_2',
          createdAt: new Date(now - 4 * hour).toISOString(),
          authorClass: '6-1',
          authorName: '정우진',
          authorAvatar: '🦊',
          text: '헐 그때 가방이 사람보다 컸던 거 기억난다 ㅋㅋㅋㅋ',
        },
        {
          id: 'cmt_demo_3',
          postId: 'post_demo_3',
          createdAt: new Date(now - 10 * hour).toISOString(),
          authorClass: '6-5',
          authorName: '한지우',
          authorAvatar: '🐥',
          text: 'NG 모음 무조건 찬성!! 30초는 꼭 넣어야 해용',
        },
      ],

      phrases: [
        {
          id: 'phr_demo_1',
          createdAt: new Date(now - 20 * hour).toISOString(),
          section: 'opening',
          text: '2021년 봄, 작은 발걸음으로 시작된 우리의 이야기',
          authorClass: '6-1',
          authorName: '이준서',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e', 'demo_f', 'demo_g'],
        },
        {
          id: 'phr_demo_2',
          createdAt: new Date(now - 18 * hour).toISOString(),
          section: 'memory',
          text: '키는 자랐고, 마음은 더 자랐습니다',
          authorClass: '6-2',
          authorName: '김하늘',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e'],
        },
        {
          id: 'phr_demo_3',
          createdAt: new Date(now - 16 * hour).toISOString(),
          section: 'memory',
          text: '함께 웃고, 함께 울었던 우리의 2,190일',
          authorClass: '6-3',
          authorName: '최민지',
          votedBy: ['demo_b', 'demo_c', 'demo_d', 'demo_e', 'demo_f', 'demo_h'],
        },
        {
          id: 'phr_demo_4',
          createdAt: new Date(now - 12 * hour).toISOString(),
          section: 'thanks',
          text: '고맙다는 말, 이제야 전합니다',
          authorClass: '6-4',
          authorName: '박서연',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d'],
        },
        {
          id: 'phr_demo_5',
          createdAt: new Date(now - 9 * hour).toISOString(),
          section: 'ending',
          text: '끝이 아닌, 새로운 시작 — 너희의 내일을 응원해!',
          authorClass: '6-5',
          authorName: '한지우',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e', 'demo_f', 'demo_g', 'demo_h'],
        },
        {
          id: 'phr_demo_6',
          createdAt: new Date(now - 5 * hour).toISOString(),
          section: 'ending',
          text: '안녕, 나의 초등학교! 우리는 영원한 친구',
          authorClass: '6-6',
          authorName: '강도윤',
          votedBy: ['demo_a', 'demo_c', 'demo_e'],
        },
      ],

      songs: [
        {
          id: 'song_demo_1',
          createdAt: new Date(now - 22 * hour).toISOString(),
          mood: 'emotional',
          title: '이젠 안녕',
          artist: '015B',
          reason: '가사가 졸업식이랑 너무 잘 어울리고, 엔딩 크레딧 올라갈 때 나오면 진짜 울컥할 것 같아요.',
          youtubeUrl: 'https://www.youtube.com/results?search_query=015B+%EC%9D%B4%EC%A0%A0+%EC%95%88%EB%85%95',
          authorClass: '6-2',
          authorName: '김하늘',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e', 'demo_f', 'demo_g', 'demo_h'],
        },
        {
          id: 'song_demo_2',
          createdAt: new Date(now - 19 * hour).toISOString(),
          mood: 'emotional',
          title: '걱정말아요 그대',
          artist: '이적',
          reason: '중학교 가서도 걱정하지 말자는 따뜻한 느낌이라 1~6학년 회상 사진 나올 때 딱이에요!',
          youtubeUrl: 'https://www.youtube.com/results?search_query=%EC%9D%B4%EC%A0%81+%EA%B1%B1%EC%A0%95%EB%A7%90%EC%95%84%EC%9A%94+%EA%B7%B8%EB%8C%80',
          authorClass: '6-1',
          authorName: '이준서',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e', 'demo_f'],
        },
        {
          id: 'song_demo_3',
          createdAt: new Date(now - 15 * hour).toISOString(),
          mood: 'emotional',
          title: '나는 반딧불',
          artist: '황가람',
          reason: '요즘 다들 좋아하는 노래고, 우리 각자가 빛나는 존재라는 뜻이 좋아서 추천해요 ✨',
          youtubeUrl: 'https://www.youtube.com/results?search_query=%ED%99%A9%EA%B0%80%EB%9E%8C+%EB%82%98%EB%8A%94+%EB%B0%98%EB%94%94%EB%B6%88',
          authorClass: '6-4',
          authorName: '박서연',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e', 'demo_g', 'demo_h'],
        },
        {
          id: 'song_demo_4',
          createdAt: new Date(now - 11 * hour).toISOString(),
          mood: 'upbeat',
          title: '말하는 대로',
          artist: '처진달팽이',
          reason: '운동회나 수학여행 사진, NG 장면 나올 때 신나고 희망찬 분위기로 최고예요!',
          youtubeUrl: 'https://www.youtube.com/results?search_query=%EC%B2%98%EC%A7%84%EB%8B%AC%ED%8C%BD%EC%9D%B4+%EB%A7%90%ED%95%98%EB%8A%94+%EB%8C%80%EB%A1%9C',
          authorClass: '6-3',
          authorName: '최민지',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e'],
        },
        {
          id: 'song_demo_5',
          createdAt: new Date(now - 8 * hour).toISOString(),
          mood: 'upbeat',
          title: '그대에게',
          artist: '무한궤도',
          reason: '인트로 나오자마자 박수 치게 되는 응원가 느낌! 체육대회 하이라이트에 넣고 싶어요.',
          youtubeUrl: 'https://www.youtube.com/results?search_query=%EB%AC%B4%ED%95%9C%EA%B6%A4%EB%8F%84+%EA%B7%B8%EB%8C%80%EC%97%90%EA%B2%8C',
          authorClass: '6-5',
          authorName: '한지우',
          votedBy: ['demo_b', 'demo_d', 'demo_f'],
        },
        {
          id: 'song_demo_6',
          createdAt: new Date(now - 4 * hour).toISOString(),
          mood: 'ending',
          title: '졸업식 노래 (우리가 직접 부른 버전)',
          artist: '6학년 전체 합창',
          reason: '마지막에 우리 목소리로 직접 부른 노래가 나오면 평생 기억에 남을 것 같아요 🎓',
          youtubeUrl: 'https://www.youtube.com/results?search_query=%EC%B4%88%EB%93%B1%ED%95%99%EA%B5%90+%EC%A1%B8%EC%97%85%EC%8B%9D+%EB%85%B8%EB%9E%98',
          authorClass: '선생님',
          authorName: '담임선생님',
          votedBy: ['demo_a', 'demo_b', 'demo_c', 'demo_d', 'demo_e', 'demo_f', 'demo_i'],
        },
      ],

      reports: [],
      consentCount: 12,

      settings: {
        currentStage: 1,
        votingOpen: true,
        notice: '퇴계초 6학년 졸업 영상 제작소 퇴계스타그램! 예의와 사진 동의를 지켜 즐겁게 참여해요 🎬',
      },
    };
  }

  global.DEMO_DATA = {
    createStarterData,
  };
})(window);
