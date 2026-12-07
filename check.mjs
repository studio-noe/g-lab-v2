// node check.mjs
// 엔진이 기준 배포 자료를 그대로 재현하는지 확인한다.
// 기준 랩이나 오프셋을 건드리면 여기서 먼저 깨진다.

import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { session, pace } from './calc.js';

const cur = JSON.parse(readFileSync('./plan.json', 'utf8'));

// 2026 하반기(8개 조) 기준 자료 재현. 보관 파일 plan.2026h2.json 이 있을 때만 돈다.
// 엔진을 고치면 지난 시즌 배포표가 그대로 나오는지 여기서 먼저 깨진다.
const OLD = './plan.2026h2.json';
if (existsSync(OLD)) legacy(JSON.parse(readFileSync(OLD, 'utf8')));
else console.log('건너뜀 / plan.2026h2.json 없음 (하반기 재현 검사)');

function legacy(plan) {
const f = plan.types['800+800바퀴'];

// 원본 자료: [총바퀴, 분할, 전반질주, 후반질주, 회복]
const actual = [
  [38, 24,  90,  88, 100],
  [34, 20,  94,  92, 104],
  [34, 20,  98,  96, 108],
  [34, 20, 102, 100, 112],
  [30, 20, 110, 108, 122],
  [30, 20, 122, 120, 135],
  [26, 16, 132, 130, 142],
  [22, 12, 145, 143, 155],
];

plan.groups.forEach((g, i) => {
  const s = session(g, i, f, plan.offsets);
  const [total, split, front, back, rec] = actual[i];
  assert.equal(s.laps, total, `${g.id} 총바퀴`);
  assert.equal(s.split, split, `${g.id} 분할`);
  assert.equal(s.rep, front, `${g.id} 전반 질주`);
  assert.equal(s.back, back, `${g.id} 후반 질주`);
  assert.equal(s.rec, rec, `${g.id} 회복`);
  // 질주 = 회복 + 1 이어야 마지막 회복 생략 구조가 맞는다
  assert.equal(s.reps, s.recs + 1, `${g.id} 질주/회복 횟수`);
  // 전반 바퀴수가 실제 분할점과 일치하는지
  assert.equal(s.fReps * 4, split, `${g.id} 전반 구성`);
});

// S조: 38바퀴 = 15.2km, 질주 10회
const s0 = session(plan.groups[0], 0, f, plan.offsets);
assert.equal(s0.km, 15.2);
assert.equal(s0.reps, 10);

// 362.5초는 정확히 .5 라 내린다 -> 6'02" (아래 P1015 가 16칸으로 고정한다)
assert.equal(pace(90), `3'45"`);
assert.equal(pace(145), `6'02"`);

// 주차의 훈련 이름은 조별표가 있거나, 적어도 단계 표에 등록돼 있어야 한다
plan.weeks.forEach(w => {
  assert.ok(plan.types[w.type] || w.type in plan.stageOf, `${w.n}주차 알 수 없는 타입: ${w.type}`);
  if (w.longType) assert.ok(plan.longTypes[w.longType], `${w.n}주차 알 수 없는 장거리: ${w.longType}`);
  assert.ok(w.long !== undefined, `${w.n}주차 일요일 내용 없음`);
});

// 단계 표의 값은 progression 안에 있어야 한다 (빈 문자열은 단계 없음)
Object.entries(plan.stageOf).forEach(([k, v]) =>
  assert.ok(v === '' || plan.progression.includes(v), `stageOf ${k} -> ${v} 가 progression 에 없다`));

// 정의만 해두고 안 쓰는 타입이 없어야 한다.
// 원본 배포표는 주차에서 빠져도 엔진 검증 기준으로 남긴다 (아래 재현 테스트가 쓴다).
const REF = ['2000+400', '3000+600'];
const usedTypes = new Set(plan.weeks.map(w => w.type));
Object.keys(plan.types).forEach(k =>
  assert.ok(usedTypes.has(k) || REF.includes(k), `쓰이지 않는 타입: ${k}`));

// 사다리형: 시퀀스에서 계산한 바퀴수가 배포표의 총 바퀴와 맞아야 한다
Object.entries(plan.types).filter(([, t]) => t.mode === 'ladder').forEach(([key, L]) => {
  plan.groups.forEach((g, i) => {
    const seq = L.seq[i].split('').map(Number);
    const sprint = seq.reduce((a, b) => a + b, 0);
    assert.equal(sprint + seq.length - 1, L.laps[i], `${key} ${g.id} 사다리 바퀴수`);
    assert.equal(L.reps[i].length, 4, `${key} ${g.id} 블록 랩타임 4개`);
    // 블록이 짧을수록 빨라야 한다
    L.reps[i].forEach((v, k) => { if (k) assert.ok(v < L.reps[i][k - 1], `${key} ${g.id} ${4 - k}바퀴가 더 느리다`); });
  });
});
// 배포표 회복 랩 (9/10 원본, 10/15 는 바퀴당 2초 빠른 판)
assert.deepEqual(plan.types['파틀렉'].rec, [102, 106, 112, 118, 124, 128, 134, 144], '9/10 사다리 회복 랩');
assert.deepEqual(plan.types['혼합변속주'].rec, [100, 104, 110, 116, 122, 126, 132, 148], '10/15 사다리 회복 랩');

// 10/15 배포표 환산 페이스 그대로 (질주 4/3/2/1바퀴 + 회복). pace() 가 버림이어야 맞는다
const P1015 = [
  ['3\'45"', '3\'42"', '3\'37"', '3\'30"', '4\'10"'],
  ['3\'55"', '3\'52"', '3\'47"', '3\'40"', '4\'20"'],
  ['4\'10"', '4\'07"', '4\'02"', '3\'55"', '4\'35"'],
  ['4\'25"', '4\'22"', '4\'17"', '4\'10"', '4\'50"'],
  ['4\'40"', '4\'37"', '4\'32"', '4\'25"', '5\'05"'],
  ['4\'50"', '4\'47"', '4\'42"', '4\'35"', '5\'15"'],
  ['5\'05"', '5\'02"', '4\'57"', '4\'50"', '5\'30"'],
  ['5\'45"', '5\'42"', '5\'37"', '5\'30"', '6\'10"'],
];
plan.groups.forEach((g, i) => {
  const t = plan.types['혼합변속주'];
  assert.deepEqual([...t.reps[i].map(pace), pace(t.rec[i])], P1015[i], `10/15 ${g.id} 환산 페이스`);
});

console.log('ok / 기준 자료 8개 조 재현 확인');

// 원본 표 재현 (2000+400, 3000+600)
[['2000+400', [[84,150,6],[92,160,5],[100,170,5],[108,180,5],[116,190,4],[124,200,4],[132,210,3],[140,220,3]]],
 ['3000+600', [[86,210,4],[96,240,4],[106,270,4],[116,300,3],[126,330,3],[136,360,3],[146,390,3],[156,420,2]]]
].forEach(([key, rows]) => {
  const t = plan.types[key];
  plan.groups.forEach((g, i) => {
    const s = session(g, i, t, plan.offsets);
    const [rep, rec, n] = rows[i];
    assert.equal(s.rep, rep, `${key} ${g.id} 질주`);
    assert.equal(s.rec, rec, `${key} ${g.id} 회복`);
    assert.equal(s.sets, n, `${key} ${g.id} 세트`);
  });
  // 질주와 회복이 등차인지
  const d = a => new Set(a.slice(1).map((v, j) => v - a[j]));
  assert.equal(d(t.reps).size, 1, `${key} 질주 등차 아님`);
  assert.equal(d(t.recSec).size, 1, `${key} 회복 등차 아님`);
});

// 19개 주차가 빠짐없이 1~19인지
assert.deepEqual(plan.weeks.map(w => w.n), [...Array(19)].map((_, i) => i + 1));

console.log('ok / 원본 표 2종 재현, 등차 확인, 19주차 연속성 확인');

// 9/23 2000+400: 전반/후반 세트 분할. 배포표의 총거리와 평균 페이스 (6조는 배포표 5:19, 계산 5:18)
const T = plan.types['2000+400분할'];
[[14, `3'54"`], [14, `4'03"`], [11.6, `4'17"`], [11.6, `4'29"`], [9.2, `4'53"`], [9.2, `5'06"`], [9.2, `5'18"`], [9.2, `5'37"`]]
  .forEach(([km, avg], i) => {
    const s = session(plan.groups[i], i, T, plan.offsets);
    assert.equal(s.km, km, `${plan.groups[i].id} 9/23 총거리`);
    assert.equal(pace(s.time / s.metres * 400), avg, `${plan.groups[i].id} 9/23 평균`);
  });
console.log('ok / 9/23 분할 표 재현');

// 10/01 3000+600: 배포표의 총거리와 평균 페이스.
// 6조 총거리는 배포표 13.8km 오기 (마지막 2000m 반영하면 12.8km), 7조는 평균 표기 없음
const H = plan.types['3000+600분할'];
[[17.4, `3'54"`], [17.4, `4'06"`], [16.4, `4'19"`], [13.8, `4'30"`],
 [13.8, `4'51"`], [13.8, `5'05"`], [12.8, `5'21"`], [10.4, null]]
  .forEach(([km, avg], i) => {
    const s = session(plan.groups[i], i, H, plan.offsets);
    assert.equal(s.km, km, `${plan.groups[i].id} 10/01 총거리`);
    if (avg) assert.equal(pace(s.time / s.metres * 400), avg, `${plan.groups[i].id} 10/01 평균`);
  });
// 7조만 제자리 휴식이라 회복 페이스가 없다
assert.equal(session(plan.groups[7], 7, H, plan.offsets).recPace, null, '7조 제자리 휴식');
assert.ok(session(plan.groups[6], 6, H, plan.offsets).recPace, '6조 회복 페이스');
console.log('ok / 10/01 3000+600 표 재현');

// 9/27 별무리: 배포표의 누적 바퀴와, 표기 평균이 구간 계산 평균과 3초 이내인지
const B = plan.longTypes['별무리경기장'];
const sec = v => +v.slice(0, -2) * 60 + +v.slice(-2);
[95, 95, 95, 95, 88, 88, 88, 88, 80, 80, 80].forEach((laps, i) => {
  const x = B.groups[i];
  const n = x.segs.reduce((a, [k]) => a + k, 0);
  assert.equal(n, laps, `${x.id} 총 바퀴`);
  const avg = x.segs.reduce((t, [k, v]) => t + k * sec(v), 0) / n;
  assert.ok(Math.abs(avg - sec(x.avg)) <= 3, `${x.id} 평균 ${x.avg} / 계산 ${Math.round(avg)}초`);
  // 빌드업이므로 구간은 뒤로 갈수록 빨라야 한다
  x.segs.forEach(([, v], k) => {
    if (k) assert.ok(sec(v) < sec(x.segs[k - 1][1]), `${x.id} ${k + 1}구간이 더 느리다`);
  });
});
console.log('ok / 9/27 별무리 구간 확인');
}

// ---- 2026 동계 (11개 조) ----
// 배포표(G-LAB 인터벌 훈련표 PDF)를 그대로 옮겨 적은 값. [총바퀴, 1R바퀴, 1R질주, 페이스, 회복, 페이스, 2R질주, 페이스]
const P = v => `${String(v).slice(0, -2)}'${String(v).slice(-2)}"`;
const WINTER = {
  '800+400변속': [
    [35, 18,  88, 340,  98, 405,  86, 335], [35, 18,  92, 350, 102, 415,  90, 345],
    [32, 15,  96, 400, 106, 425,  94, 355], [32, 15, 101, 413, 110, 435,  98, 405],
    [30, 15, 106, 425, 116, 450, 103, 418], [30, 15, 111, 438, 121, 503, 108, 430],
    [26, 12, 116, 450, 126, 515, 113, 443], [26, 12, 122, 505, 132, 530, 118, 455],
    [26, 12, 130, 525, 140, 550, 124, 510], [26, 12, 136, 540, 146, 605, 132, 530],
    [23, 12, 140, 550, 150, 615, 138, 545]],
  '800+400변속 강도업': [
    [35, 18,  86, 335,  96, 400,  84, 330], [35, 18,  90, 345, 100, 410,  88, 340],
    [32, 15,  94, 355, 104, 420,  92, 350], [32, 15,  98, 405, 108, 430,  96, 400],
    [30, 15, 103, 418, 113, 443, 101, 413], [30, 15, 108, 430, 118, 455, 106, 425],
    [26, 12, 113, 443, 123, 508, 111, 438], [26, 12, 118, 455, 128, 520, 116, 450],
    [26, 12, 124, 510, 134, 535, 122, 505], [26, 12, 132, 530, 142, 555, 130, 525],
    [23, 12, 138, 545, 148, 610, 136, 540]],
  // 44분 조 2R 회복은 배포표에 113초로 적혀 있다. 1R 112초(4'40")와 달라 오기로 보고 112초로 둔다.
  '800+800변속': [
    [38, 24,  86, 335,  96, 400,  84, 330], [38, 24,  90, 345, 100, 410,  88, 340],
    [34, 20,  94, 355, 104, 420,  92, 350], [34, 20,  98, 405, 108, 430,  96, 400],
    [34, 20, 102, 415, 112, 440, 100, 410], [30, 20, 107, 428, 118, 455, 105, 423],
    [30, 20, 112, 440, 123, 508, 110, 435], [26, 16, 118, 455, 128, 520, 116, 450],
    [26, 16, 124, 510, 134, 535, 122, 505], [22, 16, 132, 530, 142, 555, 130, 525],
    [22, 16, 138, 545, 148, 610, 136, 540]],
};
assert.equal(cur.groups.length, 11, '동계 조 수');
assert.deepEqual(cur.groups.map(g => g.tenK),
  [35, 37, 39, 42, 44, 46, 48, 50, 52, 60, 65].map(m => `${m}분 이내`), '동계 조 배정 기준');
Object.entries(WINTER).forEach(([key, rows]) => {
  const t = cur.types[key];
  assert.ok(t, `타입 없음: ${key}`);
  const B = 2 + t.rec / 400;
  cur.groups.forEach((g, i) => {
    const s = session(g, i, t, cur.offsets);
    const [total, r1, rep, repP, rec, recP, back, backP] = rows[i];
    assert.equal(s.laps, total, `${key} ${g.id} 총바퀴`);
    assert.equal(s.split, r1, `${key} ${g.id} 1R 바퀴`);
    assert.equal(s.rep, rep, `${key} ${g.id} 1R 질주`);
    assert.equal(s.repPace, P(repP), `${key} ${g.id} 1R 페이스`);
    assert.equal(s.rec, rec, `${key} ${g.id} 회복`);
    assert.equal(s.recPace, P(recP), `${key} ${g.id} 회복 페이스`);
    assert.equal(s.back, back, `${key} ${g.id} 2R 질주`);
    assert.equal(s.backPace, P(backP), `${key} ${g.id} 2R 페이스`);
    // 질주 2바퀴 + 회복 바퀴를 다 더하면 총 바퀴가 나와야 한다
    assert.equal(s.reps * 2 + s.recs * (B - 2), total, `${key} ${g.id} 블록 합`);
    assert.equal(r1 % B, 0, `${key} ${g.id} 1R 은 블록 단위로 끝난다`);
  });
});
cur.weeks.forEach((w, i) => {
  assert.equal(w.n, i + 1, '동계 주차 연속');
  assert.ok(cur.types[w.type] || w.type in cur.stageOf, `${w.n}주차 알 수 없는 타입: ${w.type}`);
  if (cur.types[w.type]) assert.ok(cur.progression.includes(cur.stageOf[w.type]), `${w.n}주차 단계`);
  assert.equal(new Date(w.thu + 'T00:00:00Z').getUTCDay(), 3, `${w.n}주차 훈련일은 수요일`);
});
const used = new Set(cur.weeks.map(w => w.type));
Object.keys(cur.types).forEach(k => assert.ok(used.has(k), `쓰이지 않는 타입: ${k}`));
console.log('ok / 2026 동계 배포표 3종 11개 조 재현 확인');

// ---- 2026 동계 장거리 (배포표를 열 그대로 옮긴 cols 형) ----
const gid = new Set(cur.groups.map(g => g.id));
cur.weeks.forEach(w => {
  if (!w.sun) return;
  assert.equal(new Date(w.sun + 'T00:00:00Z').getUTCDay(), 6, `${w.n}주차 장거리는 토요일`);
  const lt = cur.longTypes[w.longType];
  assert.ok(lt, `${w.n}주차 알 수 없는 장거리: ${w.longType}`);
  assert.ok(Array.isArray(lt.intro), `${w.longType} intro`);
  if (!lt.cols) { assert.equal(lt.groups.length, 0, `${w.longType} 표 없는 훈련`); return; }
  lt.groups.forEach(x => {
    assert.ok(gid.has(x.id), `${w.longType} 모르는 조: ${x.id}`);
    assert.equal(x.cells.length, lt.cols.length, `${w.longType} ${x.id} 열 수`);
  });
});
const usedLong = new Set(cur.weeks.map(w => w.longType));
Object.keys(cur.longTypes).forEach(k => assert.ok(usedLong.has(k), `쓰이지 않는 장거리: ${k}`));
// 배포표 표본값. 조 수: 업힐은 7조까지 9개, 나머지는 8조까지 10개
const LT = cur.longTypes, row = (k, id) => LT[k].groups.find(x => x.id === id).cells;
assert.equal(LT['하늘공원업힐'].groups.length, 9);
['2K파틀렉', '트랙빌드업', '10K지속주', '10K지속주+1', '대구마 대체', '20K MP', '10K MP']
  .forEach(k => assert.equal(LT[k].groups.length, 10, `${k} 조 수`));
assert.deepEqual(row('하늘공원업힐', 'Ss조'), [['2:39', `MP 3'46"`], ['64회', '4Set'], '47초 / 70~75초', '45초 / 70~75초']);
assert.deepEqual(row('하늘공원업힐', '7조'), [['4:15', `MP 6'03"`], ['56회', '4Set'], '60초 / 85~90초', '62초 / 85~90초']);
assert.deepEqual(row('2K파틀렉', '7조').slice(1),
  [['12Set', '24km'], `6'10" ↔ 5'30"`, [`6'00" ↔ 5'30"`, '(11Set)'], [`5'55" ↔ 5'25"`, '(12Set)']]);
assert.deepEqual(row('2K파틀렉', '2조').slice(1), [['15Set', '30km'], `5'15" ↔ 4'45"`, [`5'05" ↔ 4'35"`, ''], [`4'45" ↔ 4'15"`, '']]);
assert.deepEqual(row('트랙빌드업', '3조').slice(1), ['32km', `5'10"~5'20"`, `5'00"~5'10"`, `4'55"~5'05"`, `4'45"~4'50"`]);
assert.deepEqual(row('트랙빌드업', '8조').slice(1), ['28km', `7'00"~7'10"`, `6'50"~7'00"`, `6'40"~6'50"`, '']);
assert.deepEqual(row('10K지속주', 'S조').slice(1), ['35km', `4'05"`, `4'05"`, `4'05"`, `4'00"`]);
assert.deepEqual(row('10K지속주+1', '6조').slice(1), ['29km', `5'45"`, `5'45"`, `5'45"`, '']);
assert.deepEqual(row('20K MP', '8조').slice(1), ['20km', `6'30"`, `6'25"`]);
assert.deepEqual(row('10K MP', '4조').slice(1), ['10km', `5'00"`]);
console.log('ok / 2026 동계 장거리 11주차 구조와 표본값 확인');

