// 조별표 산출 엔진.
// 조마다 기준 랩타임(400m, 초) 하나만 있으면 나머지 강도는 오프셋으로 전부 나온다.
// float(+10)과 후반 가속(-2)은 기준 배포 자료에서 역산한 확정값이다.

export const pace = (lap, up) => {
  // 400m 랩 -> km 페이스. 배포표는 반올림하되 정확히 .5 면 내린다.
  // 89초 -> 222.5 -> 3'42" (내림), 9/23 평균 242.86 -> 4'03" (올림). 둘 다 이 식으로 맞는다.
  // 2026 동계 배포표는 .5 를 올린다 (101초 -> 252.5 -> 4'13"). 타입에 paceUp 을 두면 그쪽으로 간다.
  // up 은 true 일 때만 본다. reps.map(pace) 처럼 넘기면 둘째 인자로 인덱스가 들어온다.
  const s = up === true ? Math.floor(lap * 2.5 + 0.5) : Math.ceil(lap * 2.5 - 0.5);
  return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}"`;
};

const paceOf = pace;

export const clock = sec => {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const zones = (group, offsets) =>
  Object.fromEntries(Object.entries(offsets).map(([k, v]) => [k, group.lap + v]));

// 세트형: 질주 N회 + 회복 N-1회 (마지막 회복 생략)
function sets(group, i, type, offsets) {
  const rep = group.lap + offsets[type.zone] + (type.repAdd || 0);
  const rec = group.lap + type.recAdd;
  const n = type.sets[i];
  const metres = n * (type.rep + type.rec) - type.rec;

  return {
    rep, rec, sets: n, metres,
    time: n * (rep * type.rep / 400 + rec * type.rec / 400) - rec * type.rec / 400,
  };
}

// 바퀴형(파틀렉): 총 바퀴수를 주고 분할 지점부터 질주를 backFaster초 빠르게.
// 한 블록 = 질주 800m(2바퀴) + 회복 rec m. 800+800 은 4바퀴, 800+400 은 3바퀴다.
// 바퀴수가 블록으로 나누어떨어지지 않으면 마지막 회복이 생략된 것이다.
// reps/back/recs 배열이 있으면 배포표 값을 조 순서대로 그대로 쓴다 (2026 동계).
function laps(group, i, type) {
  const total = type.laps[i], split = type.split[i];
  const fixed = type.times && type.times[group.id];
  const front = type.reps ? type.reps[i] : fixed ? fixed.rep : group.lap;
  const back = type.back ? type.back[i] : fixed ? fixed.back : front - type.backFaster;
  const rec = type.recs ? type.recs[i] : fixed ? fixed.rec : group.lap + type.recAdd;

  const rl = type.rec / 400, B = 2 + rl;
  const reps = Math.ceil(total / B), recs = Math.floor(total / B);
  const fReps = Math.ceil(split / B), fRecs = Math.floor(split / B);
  const bReps = reps - fReps, bRecs = recs - fRecs;

  return {
    rep: front, back, rec, reps, recs, fReps, bReps, split,
    metres: total * 400,
    time: (fReps * front + bReps * back) * 2 + recs * rec * rl,   // 800m = 랩 x 2
  };
}

// 표형: 크루가 실제로 배포한 표를 그대로 쓴다. 회복은 페이스가 아니라 시간으로 주어진다.
// back/split 이 있으면 split 세트까지 rep, 그 뒤로는 back 랩으로 뛴다.
// last("2000m") 는 마지막 세트만 짧게 끊는 경우. 총거리와 소요에 그대로 반영한다.
// repM/recM 은 조마다 질주/회복 거리가 다를 때만 쓴다. recM 0 이면 제자리 휴식.
function table(i, type) {
  const rep = type.reps[i], rec = type.recSec[i], n = type.sets[i];
  const back = type.back ? type.back[i] : null, split = type.split ? type.split[i] : n;
  const last = type.last ? type.last[i] : '';
  const repM = type.repM ? type.repM[i] : type.rep;
  const recM = type.recM ? type.recM[i] : type.rec;
  const lastM = last ? parseInt(last, 10) : repM;
  // 마지막 세트는 따로 센다. 앞 n-1 세트만 split 로 전반/후반이 갈린다.
  const front = Math.min(split, n - 1), rear = Math.max(0, n - 1 - split);
  return {
    rep, rec, sets: n, recIsTime: true, back, split, last, repM, recM, lastM,
    metres: (n - 1) * (repM + recM) + lastM,
    time: type.time ? type.time[i] * 60
      : (front * rep + rear * (back || rep)) * repM / 400
        + (n > split ? (back || rep) : rep) * lastM / 400 + (n - 1) * rec,
  };
}

// 사다리형: 질주 블록 바퀴수가 4-3-2-1-2-3... 으로 오르내린다.
// 블록마다 회복 400m 1바퀴가 붙고 마지막 블록만 회복이 없다.
function ladder(i, type) {
  const seq = type.seq[i].split('').map(Number);
  const reps = type.reps[i];                 // [4바퀴랩, 3바퀴랩, 2바퀴랩, 1바퀴랩]
  const rec = type.rec[i];
  const lapOf = n => reps[4 - n];            // 4바퀴 -> reps[0], 1바퀴 -> reps[3]
  const sprintLaps = seq.reduce((a, b) => a + b, 0);
  const recLaps = seq.length - 1;
  return {
    seq, reps, rec, blocks: seq.length, sprintLaps, recLaps,
    rep: reps[0],                            // 대표값은 가장 긴 블록
    metres: (sprintLaps + recLaps) * 400,
    time: seq.reduce((a, n) => a + n * lapOf(n), 0) + recLaps * rec,
  };
}

export function session(group, i, type, offsets) {
  const r = type.mode === 'ladder' ? ladder(i, type)
          : type.mode === 'laps' ? laps(group, i, type)
          : type.mode === 'table' ? table(i, type)
          : sets(group, i, type, offsets);
  const pace = v => paceOf(v, type.paceUp);
  return {
    ...r,
    repPace: pace(r.rep),
    // 표형 회복은 거리가 0 이면 제자리 휴식이라 페이스가 없다
    recPace: r.recIsTime && type.mode !== 'ladder'
      ? (r.recM ? pace(r.rec * 400 / r.recM) : null) : pace(r.rec),
    backPace: r.back ? pace(r.back) : null,
    repTime: type.mode === 'ladder' ? clock(r.rep * 4) : clock(r.rep * (r.repM || type.rep) / 400),
    // 표형은 회복이 통째로 초 단위, 나머지는 랩타임 x 거리
    recTime: type.mode === 'ladder' ? clock(r.rec)
           : clock(r.recIsTime ? r.rec : r.rec * type.rec / 400),
    km: Math.round(r.metres / 100) / 10,
    laps: r.metres / 400,
    total: clock(r.time),
  };
}
