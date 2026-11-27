const priorities = [
  ['쇼핑몰 캡처로 구매 후보 보관', '상품 사진을 보다가 고민되면 캡처 한 장으로 시작해요. 구매 후보는 내 옷과 구분해 보관하고, 구매한 뒤에만 내 옷장으로 옮겨요.'],
  ['오전 수업과 저녁 소개팅을 한 벌로', '갈아입기 어려운 날에는 두 일정을 함께 입력해요. 오래 걸어도 편한 신발과 하의를 기준으로, 저녁까지 어울리는 조합을 골라요.'],
  ['내 옷과 구매 후보 나란히 비교', '같은 모델과 포즈에서 바지와 신발을 고정하고 고민 중인 옷 한 벌만 바꿔 봐요. 이미 가진 옷을 입기로 하는 것도 비교 결과로 남겨요.'],
  ['걷는 시간에 맞는 겉옷', '간단한 날씨 정보에 저녁 야외 이동 시간을 더해요. 일교차가 큰 날에는 낮에 벗어서 들고 다닐 수 있는 겉옷을 제안해요.'],
  ['추가 구매 없이 입을 수 있는 조합', '구매 후보가 지금 가진 옷과 만드는 조합을 보여줘요. 다른 옷을 더 사야 완성되는 조합은 따로 표시해요.']
];
const upcoming = [
  ['옷 한두 벌로 첫 비교 시작', '옷장 전체를 등록하기 전에 자주 입는 바지나 신발로 먼저 비교해요. 샘플을 쓸 때는 실제 보유한 옷과 구분해 표시해요.'],
  ['평소보다 얼마나 차려입을지 선택', '같은 소개팅도 평소처럼 가고 싶은 날과 한 단계 단정하게 입고 싶은 날이 있어요. 익숙한 옷을 살리고 바꿀 부분을 골라요.'],
  ['내 옷과 상품 실측 비교', '원본 상품 사진을 확대하고, 확인된 실측이 있으면 잘 맞는 내 옷과 총장·어깨너비 차이를 비교해요. 수치가 없으면 미확인으로 표시해요.'],
  ['오늘 입기 어려운 옷만 교체', '세탁 중인 바지나 오래 걸으면 불편한 신발을 추천에서 잠시 빼요. 마음에 든 나머지 옷은 그대로 유지해요.'],
  ['입어본 뒤 다음 추천에 반영', '수업부터 저녁 약속까지 실제로 입었는지, 추웠거나 너무 차려입은 느낌이었는지 짧게 남겨 다음 추천에 반영해요.']
];
export function updatesView() {
  const actions=['<button class="btn" data-nav="candidates">구매 후보 열기</button>','<button class="btn" data-action="open-day-plan">두 일정 입력하기</button>','<button class="btn" data-nav="candidates">비교할 후보 고르기</button>','<button class="btn" data-action="walk">도보 시간으로 추천받기</button>','<button class="btn" data-action="combos">내 옷 조합 보기</button>'];
  const cards=priorities.map(([title,body],i)=>'<article><h3>'+title+'</h3><p>'+body+'</p>'+actions[i]+'</article>').join('');
  const list = upcoming.map(([title, body]) => '<details><summary>'+title+'</summary><p>'+body+'</p></details>').join('');
  return '<section class="updates-page"><header><h1 tabindex="-1">업데이트 계획</h1><p>지금 사용할 수 있는 기능과 다음 업데이트를 확인하세요.</p></header>'+
    '<section><h2>지금 사용할 수 있는 기능 <small>'+priorities.length+'가지</small></h2><div class="update-cards">'+cards+'</div></section>'+
    '<section><h2>이후 추가할 기능 <small>'+upcoming.length+'가지</small></h2><div class="update-list">'+list+'</div></section>'+
    '<section><h2>화면별 사용 방법</h2><dl class="update-changes">'+
    '<div><dt>오늘</dt><dd>‘두 일정에 한 벌’에서 두 약속의 시간과 종류를 정하고 한 벌을 추천받아요. ‘걷는 시간에 맞는 겉옷’에서는 출발 시각과 걷는 시간을 선택해요.</dd></div>'+
    '<div><dt>옷장</dt><dd>쇼핑몰에서 가져온 상품은 구매 후보로 저장해요. ‘추가 구매 없이 입을 수 있는 조합’에서 내 옷만 쓰거나 후보 한 벌을 포함해 확인해요. 비교 뒤에는 ‘기존 옷 입기’, ‘후보 보관’, ‘구매했어요’ 중 하나를 선택해요.</dd></div>'+
    '<div><dt>피팅 화면</dt><dd>두 착장의 모델·배경·화면 배율을 맞춰요. 앞·옆·뒤를 누르면 두 모델이 함께 돌아가고, 바꿔 입힌 옷 이름을 표시해요.</dd></div></dl></section>'+
    '<section class="update-note"><h2>피팅 이용 방식</h2><p>상품 사진 비교와 두 일정 추천은 무료예요. 비교에서 AI 피팅을 선택하면 표시된 건수만큼 사이트 API 크레딧을 써요. 같은 조건으로 저장된 결과는 다시 열어볼 수 있어요.</p></section></section>';
}
