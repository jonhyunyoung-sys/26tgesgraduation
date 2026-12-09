/**
 * 퇴계스타그램 — 초기/미리보기 데모 데이터
 * Apps Script 백엔드 연결 전에도 모든 기능을 즉시 체험할 수 있도록 로컬 데이터를 제공합니다.
 */
(function (global) {
  'use strict';

  function createStarterData() {
    const now = Date.now();
    const hour = 3600 * 1000;

    return {
      posts: global.GRADUATION_REFERENCES.map((video,index)=>({
        id:'reference_'+video.videoId,createdAt:new Date(now-index*hour).toISOString(),
        authorClass:'관리자',authorName:'관리자',authorAvatar:'🎓',category:'editing',section:'memory',
        format:'reference',visibility:'public',imageUrl:'',referenceVideoId:video.videoId,
        referenceTitle:video.title,referenceCreator:video.creator,
        referenceUrl:'https://www.youtube.com/watch?v='+video.videoId,caption:video.caption,likedBy:[]
      })),
      comments: [],

      phrases: global.BALLOTS.phrase.map((row,i)=>({...row,id:'phr_demo_'+i,authorClass:'제작진',authorName:'졸업영상팀',votedBy:[]})),
      songs: global.BALLOTS.song.map((row,i)=>({...row,id:'song_demo_'+i,authorClass:'제작진',authorName:'졸업영상팀',votedBy:[]})),
      settings: {
        votingOpen: true,
        notice: '퇴계초 6학년 졸업 영상 제작소 퇴계스타그램! 예의와 사진 동의를 지켜 즐겁게 참여해요 🎬',
      },
    };
  }

  global.DEMO_DATA = {
    createStarterData,
  };
})(window);
