import { foodPhotos, heroPhoto, mealPhotoFor } from './food-images.js';

const el = (id) => document.getElementById(id);
const main = el('main');
const modal = el('modal');
const routes = [
  ['home', '홈', 'home'],
  ['shifts', '근무표', 'calendar'],
  ['meals', '맞춤 식단', 'bowl'],
  ['subscription', '구독', 'bag'],
  ['deliveries', '내 배송', 'truck'],
  ['profile', '마이페이지', 'person'],
];
const paths = {
  home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-2v4m10-4v4M3 11h18m-13 4h2m4 0h2m-8 3h2',
  bowl:'M3 12h18a9 9 0 0 1-6 8H9a9 9 0 0 1-6-8Zm2 9h14M8 8V4m4 4V2m4 6V4',
  bag:'M5 8h14l1 13H4zM9 9V6a3 3 0 0 1 6 0v3',
  truck:'M3 6h12v10H3zM15 9h4l3 4v3h-7M8 19a2 2 0 1 0 0 .01m11-.01a2 2 0 1 0 0 .01',
  person:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1',
  arrow:'M4 12h15m-6-6 6 6-6 6',
  chevron:'m9 6 6 6-6 6',
  moon:'M20 15A8 8 0 0 1 9 4a9 9 0 1 0 11 11Z',
  sunrise:'M3 18h18M5 14h14m-11 0a4 4 0 0 1 8 0M12 4v3M5 7l2 2m12-2-2 2M6 21h12',
  pin:'M19 9c0 5-7 11-7 11S5 14 5 9a7 7 0 1 1 14 0ZM12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  mic:'M9 9V5a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0Zm-4 0a7 7 0 0 0 14 0m-7 7v5m-4 0h8',
  close:'m6 6 12 12M18 6 6 18',
  plus:'M12 5v14M5 12h14',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-1v6m0-10v.1',
  check:'m5 12 5 5 9-10',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] ?? paths.info}"></path></svg>`;
const shiftNames = {night:'야간', day:'주간', evening:'오후', off:'휴무'};
const orderNames = {
  scheduled:'예정', planned:'예정', pending:'예정', preview:'미확정', proposed:'미확정', eligible:'미확정',
  confirmed:'확정', locked:'변경 마감', ready:'수령 가능', completed:'완료', delivered:'완료', skipped:'건너뜀',
  cancelled:'취소', canceled:'취소', unavailable:'확인 필요', blocked:'확인 필요', paused:'일시정지',
};
const subNames = {active:'이용 중', paused:'일시정지', cancelled:'해지됨'};
const cancelStatuses = ['skipped','cancelled','canceled'];
const completeStatuses = ['completed','delivered'];
const foodCategories = {rice:'밥류',main:'메인 요리',side:'반찬류',soup:'국 및 기타'};
const likedFoods = ['닭고기','소고기','돼지고기','생선','두부','달걀','채소'];
const commonAllergens = ['달걀','우유','대두','밀','땅콩','견과류','새우','고등어'];
const stateExamples = [
  ['야간근무로 피곤해요','요즘 야간근무 때문에 많이 피곤해요.'],
  ['가볍게 먹고 싶어요','퇴근하면 입맛이 별로 없어서 가볍게 먹고 싶어요.'],
  ['운동하고 있어요','운동하고 있어서 단백질을 충분히 먹고 싶어요.'],
];
const nutrientRows = [['열량','kcal','kcal'],['단백질','protein','g'],['탄수화물','carbs','g'],['지방','fat','g'],['당류','sugar','g'],['나트륨','sodium','mg']];
const appState = {
  route: routeFromHash(), catalog: null, account: null, token:'', loading:true, error:'',
  days:30, selectedDate:'', parseDraft:null, patternDraft:null, planId:'',
  consent:false, recording:null, transcript:'', voiceMessage:'', voiceError:false,
  activeModal:null, pending:false, noticeTimeout:0, analytics:null, analyticsError:'', quote:null, foodCategory:'rice',
};
const money = new Intl.NumberFormat('ko-KR');
const kstDate = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'short'});
const kstClock = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false});
const kstISO = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const list = (value) => Array.isArray(value) ? value : [];
const splitList = (value) => [...new Set(String(value ?? '').split(/[,;\n]/u).map((s) => s.trim()).filter(Boolean))];
const dateObj = (value) => { if (!value) return null; const d = new Date(value); return Number.isFinite(+d) ? d : null; };
const dateLabel = (value) => dateObj(value) ? kstDate.format(dateObj(value)) : '확인 필요';
const clockLabel = (value) => dateObj(value) ? kstClock.format(dateObj(value)) : '시간 미정';
const dateAndClock = (value) => dateObj(value) ? `${dateLabel(value)} ${clockLabel(value)}` : '시간 미정';
const dayKey = (value) => dateObj(value) ? kstISO.format(dateObj(value)) : '';
const tomorrow = (date) => new Date(Date.parse(date) + 86_400_000).toISOString().slice(0,10);
const phaseGroup = (value) => /^(before|pre|pre[-_]?shift|pre[-_]?work)$/i.test(value ?? '') ? 'before' : 'after';
const phaseLabel = (value) => phaseGroup(value) === 'before' ? '출근 전' : '퇴근 후';
const statusName = (status) => orderNames[status] ?? '확인 필요';
const priceLabel = (value) => Number.isFinite(value) ? `${money.format(value)}원` : '가격 확인 필요';
const deliveryTime = (value) => value?.receiveAt ?? value?.targetAt;
const account = () => appState.account ?? {};
const profile = () => account().profile ?? {};
const meals = () => list(appState.catalog?.meals);
const foods = () => list(appState.catalog?.foods);
const orders = () => list(account().orders);
const mealById = (id) => meals().find((m) => m.id === id);
const foodById = (id) => foods().find(food => food.id === id);
const weekly = () => list(account().weekly);
const includedParts = design => list(design?.parts).filter(part => !list(design?.excludedIds).includes(part.foodId));
const areas = () => list(appState.catalog?.areas);
const areaById = (id) => areas().find((area) => area.id === id);
const profileArea = () => areaById(profile().areaId);
const receiptOf = order => order.receipt ?? profile();
const receiptLabel = order => {
  const receipt = receiptOf(order);
  const area = areaById(receipt.areaId);
  const pickup = list(area?.pickups).find(item => item.id === receipt.pickupId);
  return [area?.name, receipt.mode === 'pickup' ? (pickup?.name || '거점 픽업') : '자택 수령'].filter(Boolean).join(' · ');
};
const plans = () => list(appState.catalog?.plans);
const subscription = () => account().subscription;
const isSubscribed = () => ['active','paused'].includes(subscription()?.status);
const supportedArea = (area) => Boolean(area?.eligible ?? area?.supported);
const htmlLabel = (value) => typeof value === 'object' && value !== null ? value.name ?? value.label ?? '' : value;
const sourceName = (value) => typeof value === 'object' && value !== null ? value.name ?? value.title ?? '출처 확인 필요' : value ?? '출처 확인 필요';
const userSafeLink = (value) => typeof value === 'string' && /^https:\/\/[a-z0-9.-]+(?:[/:?#]|$)/i.test(value) ? value : '';
const statusControl = (label, action, attrs = '', kind = 'outline') =>
  `<button class="button button--${kind} button--small" type="button" data-action="${action}" ${attrs}>${label}</button>`;
const link = (label, route, style = 'primary') =>
  `<a class="button button--${style}" href="#${route}">${label} ${icon('arrow')}</a>`;
const notice = (label, type = '') => `<p class="notice ${type ? `notice--${type}` : ''}">${icon(type === 'success' ? 'check' : 'info')}<span>${escape(label)}</span></p>`;
const select = (name, pairs, value, attrs = '') => `<select name="${name}" ${attrs}>${pairs.map(([key,label]) => `<option value="${escape(key)}" ${String(key) === String(value) ? 'selected' : ''}>${escape(label)}</option>`).join('')}</select>`;
const field = (label, control, hint = '') => `<label class="field"><span>${escape(label)}</span>${control}${hint ? `<small>${escape(hint)}</small>` : ''}</label>`;
const textField = (name, value, attrs = '') => `<input name="${name}" value="${escape(value)}" ${attrs}>`;
const empty = (title, message, action = '') => `<div class="empty"><h3>${escape(title)}</h3><p>${escape(message)}</p>${action}</div>`;
const errorField = () => '<p class="inline-error" data-form-error role="alert"></p>';
const pageHead = (title, description) => `<header class="page-head"><h1>${escape(title)}</h1><p>${escape(description)}</p></header>`;
const navLinks = (mobile = false) => routes.map(([id,label,glyph]) => `<a href="#${id}" ${appState.route === id ? 'aria-current="page"' : ''}>${mobile ? icon(glyph) : ''}<span>${escape(label)}</span></a>`).join('');
const wordmark = () => '<a class="brand" href="#home" aria-label="밤티 홈"><span class="brand-mark" aria-hidden="true">밤티<span>.</span></span><span class="brand-latin" aria-hidden="true">BAMT</span></a>';

function renderChrome() {
  el('site-header').innerHTML = `<div class="shell header-inner">${wordmark()}<nav class="top-nav" aria-label="주 메뉴">${navLinks()}</nav>
    <a class="button button--primary button--small header-cta" href="#${isSubscribed() ? 'deliveries' : 'shifts'}">${isSubscribed() ? '다음 배송' : '배송 준비하기'} ${icon('arrow')}</a></div>`;
  el('mobile-nav').innerHTML = navLinks(true);
  el('site-footer').innerHTML = `<div class="shell footer-inner">${wordmark()}<p>밤티는 ICT INNOHACK 시연 서비스입니다. 주문·결제·배송은 시뮬레이션입니다.</p>${statusControl('사진 출처', 'photo-credits', '', 'plain')}</div>`;
}

function photoLabel(photo) {
  if (photo?.verifiedProduct) return '실제 상품 사진';
  if (photo?.kind === 'real') return '실제 음식 예시';
  if (photo?.kind === 'generated') return 'AI 생성 예시';
  return '사진 준비 중';
}
function foodFigure(photo, surface) {
  const hero = surface === 'hero';
  const large = surface === 'detail';
  const classes = hero ? 'hero-photo' : 'meal-photo' + (large ? ' meal-photo--large' : '');
  const caption = `<figcaption class="photo-note">${photoLabel(photo)}</figcaption>`;
  if (!photo?.large) return `<figure class="food-asset ${classes}" data-photo-missing>${caption}</figure>`;
  const { small, large: wide } = photo;
  const source = hero && small.path !== wide.path ? `<source media="(max-width: 760px)" srcset="${escape(small.path)}" width="${small.width}" height="${small.height}">` : '';
  const sizes = large ? '(max-width: 670px) 90vw, 590px' : '(max-width: 460px) 91vw, (max-width: 760px) 46vw, 375px';
  const imageSet = hero || small.path === wide.path ? '' : ` srcset="${escape(small.path)} ${small.width}w, ${escape(wide.path)} ${wide.width}w" sizes="${sizes}"`;
  return `<figure class="food-asset ${classes}" data-food-id="${escape(photo.id)}">
    <picture class="food-visual">${source}<img data-food-photo src="${escape(hero || large ? wide.path : small.path)}"${imageSet} width="${wide.width}" height="${wide.height}" alt="${escape(photo.alt)}" decoding="async" ${hero ? 'fetchpriority="high"' : large ? 'loading="eager"' : 'loading="lazy"'}></picture>
    ${caption}
  </figure>`;
}
function mealFigure(meal, large = false) {
  return foodFigure(mealPhotoFor(meal.id), large ? 'detail' : 'card');
}
function showPhotoCredits() {
  const credits = foodPhotos.map(photo => {
    const source = userSafeLink(photo.original);
    const license = userSafeLink(photo.licenseUrl);
    const out = (url, label) => `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`;
    return `<li><strong>${escape(photo.name)}</strong><p>${escape(photo.sourceTitle)} · ${escape(photo.author)}</p><p>${source ? out(source, photo.platform + ' 원본') : escape(photo.platform)} · ${license ? out(license, photo.license) : escape(photo.license)}</p><p>${escape(photo.edits)}</p></li>`;
  });
  openModal('음식 사진 출처', `<ul class="photo-credits">${credits.join('')}</ul>`, {type:'credits'});
}
function componentPhoto(id) {
  const photo = foodById(id)?.image;
  return typeof photo === 'string' && /^\/assets\/components\/[a-z0-9-]+\.webp$/.test(photo) ? photo : '';
}
function componentThumb(id) {
  const src = componentPhoto(id);
  return src ? `<img data-component-thumb src="${escape(src)}" width="160" height="160" loading="lazy" alt="">` : '';
}
function componentCard(food) {
  const image = componentPhoto(food.id);
  return `<article class="meal-card component-card">
    <figure class="food-asset meal-photo" ${image ? '' : 'data-photo-missing'}>
      ${image ? `<picture class="food-visual"><img data-food-photo src="${escape(image)}" width="320" height="320" loading="lazy" alt="${escape(food.name)} 구성 예시"></picture>` : ''}
      <figcaption class="photo-note">${image ? 'AI 생성 예시' : '사진 준비 중'}</figcaption>
    </figure>
    <div class="meal-body">
      <h3>${escape(food.name)}</h3>
      <p>${escape(Number.isFinite(food.servingGrams) ? '1회 ' + food.servingGrams + 'g' : '완조리 음식')}</p>
      ${statusControl('자세히 보기','component-detail',`data-id="${escape(food.id)}" aria-label="${escape(food.name)} 자세히 보기"`,'plain')}
    </div></article>`;
}
function componentCatalog() {
  const catalog = foods();
  const categories = Object.entries(foodCategories).filter(([key]) => catalog.some(item => item.category === key));
  const selected = categories.some(([key]) => key === appState.foodCategory) ? appState.foodCategory : categories[0]?.[0];
  return `<section id="component-menu" class="home-section" aria-labelledby="component-menu-title">
    <header class="section-heading"><div><h2 id="component-menu-title">전체 메뉴</h2><p>도시락을 구성하는 완조리 음식이에요.</p></div></header>
    ${categories.length ? `<div class="button-row menu-categories" role="group" aria-label="음식 분류">${categories.map(([key,label]) =>
      statusControl(label,'food-category',`data-id="${escape(key)}" aria-pressed="${key === selected}"`)).join('')}</div>
      <div class="meal-grid">${catalog.filter(food => food.category === selected).map(componentCard).join('')}</div>`
      : empty('음식 목록을 불러올 수 없어요', '잠시 후 다시 시도해 주세요.', statusControl('다시 연결','retry'))}
  </section>`;
}
function orderMealTitle(order) {
  if (order.design) {
    const parts = includedParts(order.design);
    const mainPart = parts.find(part => part.category === 'main');
    if (mainPart) return mainPart.name + ' 도시락';
    if (parts.length) return '맞춤 도시락';
  }
  return mealById(order.mealId)?.name ?? '식단 확인 필요';
}
function designTrigger(order, label = '자세히 보기') {
  return statusControl(label,'design-detail',`data-id="${escape(order.id)}" aria-label="${escape(dateAndClock(deliveryTime(order)))} ${escape(label)}"`,'plain');
}
function weekDelivery(order) {
  const past = cancelStatuses.includes(order.status);
  const parts = includedParts(order.design);
  const saved = orders().some(item => item.id === order.id);
  const title = order.design || (saved && order.mealId) ? orderMealTitle(order) : '';
  const partsText = parts.map(part => part.name).join(' · ');
  const reason = typeof order.reason === 'string' ? order.reason : order.reason?.message;
  return `<div class="weekly-receipt">
    <div class="weekly-time">${deliveryTime(order) ? `<time datetime="${escape(deliveryTime(order))}">${escape(clockLabel(deliveryTime(order)))}</time>` : ''}
      <span>${escape(order.preview ? '미확정' : statusName(order.status))}</span></div>
    ${past ? '<p class="hint">이 건은 배송되지 않아요.</p>' : ''}
    ${title ? `<strong>${escape(title)}</strong>` : (past ? '' : `<p class="hint">${escape(reason || '수령 일정에 맞춰 식단을 준비해요.')}</p>`)}
    ${order.mealSafetyNote ? notice(order.mealSafetyNote,'alert') : ''}
    ${parts.length && !past ? `<div class="meal-thumbnails" aria-hidden="true">${parts.slice(0,4).map(part => componentThumb(part.foodId)).join('')}</div><p class="weekly-components">${escape(partsText)}</p>` : ''}
    ${order.design ? designTrigger(order) : (saved && order.mealId ? statusControl('자세히 보기','meal-detail',`data-id="${escape(order.mealId)}"`,'plain') : '')}
  </div>`;
}
function weeklyMeals({showAction = true} = {}) {
  const days = weekly();
  const design = profile().mealDesign;
  const analysis = design?.provider === 'openai' ? 'AI로 분석했어요.' : '입력 내용을 규칙으로 분석했어요.';
  return `<section id="weekly-meals" class="home-section" aria-labelledby="weekly-title">
    <header class="section-heading weekly-heading">
      <div><h2 id="weekly-title" tabindex="-1">앞으로 일주일 식단</h2><p>교대근무표를 기준으로 받을 식단이에요.</p></div>
      ${showAction ? link(design ? '상태 다시 입력' : '내 식단 구성하기', 'meals', 'outline') : ''}
    </header>
    ${design?.note ? notice(`${analysis} ${design.note}`) : ''}
    ${days.length ? `<ol class="weekly-grid">
      ${days.map(day => `<li class="weekly-date" data-week-date="${escape(day.date)}" data-week-status="${escape(day.status)}">
        <h3><time datetime="${escape(day.date)}">${escape(dateLabel(day.date))}</time></h3>
        ${list(day.deliveries).length ? list(day.deliveries).map(weekDelivery).join('') : `<p class="hint">${day.kind === 'off' ? '휴무 · 배송 없음' : '예정된 배송 없음'}</p>`}
      </li>`).join('')}
    </ol>` : `<div class="panel">${empty('표시할 배송 일정이 없어요', '교대근무표와 수령 조건을 확인해 주세요.', link('근무표 확인','shifts','outline'))}</div>`}
  </section>`;
}
function nextOrder() {
  return orders().filter((row) => ['planned','confirmed','scheduled','locked'].includes(row.status) && dateObj(deliveryTime(row)) && +dateObj(deliveryTime(row)) >= Date.now())
    .sort((a,b) => Date.parse(deliveryTime(a)) - Date.parse(deliveryTime(b)))[0];
}
function homeView() {
  const next = nextOrder();
  const active = isSubscribed();
  return `<div class="shell home-wrap">
    <section class="home-hero ${active ? 'is-active' : ''}">
      <div class="hero-copy">
        <div class="hero-eyebrow">${icon('sunrise')} ${escape(active ? '나의 밤티 배송' : '야간·교대근무자를 위한 완조리 도시락')}</div>
        ${active && next ? `<h1><span>${escape(dateLabel(deliveryTime(next)))}</span><span>${escape(clockLabel(deliveryTime(next)))} 수령</span></h1>
          <p>${escape(orderMealTitle(next))} · ${escape(profileArea()?.name ?? '등록된 생활권')}</p>${link('다음 배송 확인', 'deliveries', 'light')}` :
          `<h1><span>당신의 퇴근 시간에</span><span>맞춘 한 끼.</span></h1><p>상태를 알려주면 밤티가 도시락을 구성하고 교대근무에 맞춰 배송을 준비해요.</p>${link('내 식단 구성하기', 'meals', 'light')}`}
      </div>
      ${foodFigure(heroPhoto, 'hero')}
    </section>
    <section class="home-guide" aria-label="이용 순서">
      <div class="guide-step">${icon('calendar')}<div><strong>근무표 등록</strong><small>교대 주기와 퇴근시간 설정</small></div></div>
      <div class="guide-step">${icon('bowl')}<div><strong>상태 알려주기</strong><small>밥과 메인, 반찬을 자동으로 구성</small></div></div>
      <div class="guide-step">${icon('truck')}<div><strong>귀가에 맞춰 수령</strong><small>부산 강서·사하 시범 배송권역</small></div></div>
    </section>
    ${weeklyMeals()}
    ${componentCatalog()}
  </div>`;
}

function cycleRow(entry, index, length) {
  const row = entry ?? {};
  const rowName = `${index + 1}일차`;
  const kind = row.kind ?? 'off';
  return `<li class="cycle-row ${kind === 'off' ? 'is-off' : ''}" data-cycle-row>
    <span class="cycle-label">${rowName}</span>
    ${select('cycleKind', Object.entries(shiftNames), kind, `aria-label="${rowName} 근무 종류" data-control="cycle-kind"`)}
    ${textField('cycleStart', row.start ?? '', `type="time" aria-label="${rowName} 출근시간" ${kind === 'off' ? 'disabled' : 'required'}`)}
    ${textField('cycleEnd', row.end ?? '', `type="time" aria-label="${rowName} 퇴근시간" ${kind === 'off' ? 'disabled' : 'required'}`)}
    ${statusControl(icon('close'), 'cycle-remove', `data-index="${index}" aria-label="${rowName} 삭제" ${length <= 1 ? 'disabled' : ''}`, 'plain')}
  </li>`;
}
function phaseDaysControl() {
  return `<div class="segmented" aria-label="조회 기간">
    ${[14,30].map((days) => `<button type="button" data-action="days" data-id="${days}" aria-pressed="${days === appState.days}">${days}일</button>`).join('')}
  </div>`;
}
function calendarCells(rows, deliveryOnly = false) {
  const valid = list(rows).filter((row) => dateObj(row.workDate));
  const weekDays = ['일','월','화','수','목','금','토'];
  const days = new Map(valid.map((row) => [row.workDate, {...row, arrivals:[]}]));
  if (!days.size) return empty('표시할 일정이 없어요', '근무 시작일과 주기를 저장해 주세요.');
  const deliveries = deliveryOnly ? orders() : valid.flatMap((row) => list(row.deliveries));
  const boundary = tomorrow(valid.at(-1).workDate);
  for (const order of deliveries) {
    const receiveDay = dayKey(deliveryTime(order));
    if (deliveryOnly && receiveDay === boundary && !days.has(boundary)) days.set(boundary,{workDate:boundary,kind:'off',arrivals:[]});
    const day = days.get(receiveDay);
    if (day) day.arrivals.push(order);
  }
  const pad = dateObj(valid[0].workDate).getUTCDay();
  const cells = [...days.values()].map((row) => {
    const status = row.arrivals.some((order) => completeStatuses.includes(order.status)) ? 'complete' :
      row.arrivals.some((order) => deliveryTime(order) && !cancelStatuses.includes(order.status)) ? 'delivery' :
      row.arrivals.some((order) => cancelStatuses.includes(order.status)) ? 'cancel' : '';
    const label = deliveryOnly ? ({complete:'완료', delivery:'배송', cancel:'취소'}[status] ?? shiftNames[row.kind] ?? '휴무') : shiftNames[row.kind] ?? '휴무';
    const yearMonthDay = row.workDate.slice(8,10);
    const style = deliveryOnly && status ? status : row.kind;
    const pressed = row.workDate === appState.selectedDate;
    const content = `<b>${escape(Number(yearMonthDay))}</b><small>${escape(label)}</small>`;
    return `<button type="button" class="cal-cell cal-cell--${escape(style)}" data-action="${deliveryOnly ? 'delivery-day' : 'shift-day'}" data-id="${escape(row.workDate)}" aria-label="${escape(dateLabel(row.workDate))} ${escape(label)} 상세" aria-pressed="${pressed}">${content}</button>`;
  });
  return `<div class="calendar" aria-label="${deliveryOnly ? '배송' : '근무'} 캘린더">
    ${weekDays.map((day) => `<span class="weekday">${day}</span>`).join('')}
    ${Array.from({length:pad}, () => '<span class="cal-cell" aria-hidden="true"></span>').join('')}${cells.join('')}</div>`;
}
function shiftCalendar() {
  const rows = list(account().schedule);
  return `<section class="panel flow" aria-label="근무 일정 미리보기">
    <div class="shift-tools"><h2>예정 근무</h2>${phaseDaysControl()}</div>
    <div class="cal-labels"><span style="--swatch:#ece4f2">야간</span><span style="--swatch:#e9eee0">주간·오후</span><span style="--swatch:#fffcf6">휴무</span></div>
    ${calendarCells(rows)}
    <p class="hint">날짜를 선택하면 해당 날의 시작·종료 시간을 확인하거나 근무를 변경할 수 있어요. 야간 근무의 배송일은 실제 퇴근일로 계산합니다.</p>
  </section>`;
}
function shiftsView() {
  const saved = account().pattern ?? {};
  const draft = appState.patternDraft ?? saved;
  const templates = list(appState.catalog?.templates);
  const cycle = list(draft.cycle).length ? list(draft.cycle) : [{kind:'night',start:'19:00',end:'07:00'}];
  return `<div class="shell page">${pageHead('교대근무표', '근무 주기와 실제 퇴근시간을 저장하면 14일 또는 30일 일정이 계산돼요.')}
    <div class="content-grid">
      <div class="flow">
        <section class="panel panel--accent">
          <h2>말하거나 글로 입력하기</h2>
          <form id="parse-form" class="form-grid">
            ${field('근무표 또는 식사 선호', `<textarea name="text" id="natural-input" rows="2" maxlength="350" placeholder="야간근무 4일 하고 이틀 쉬어. 저녁 7시에 출근해.">${escape(appState.transcript)}</textarea>`)}
            ${appState.catalog?.aiAvailable ? '<label class="checkbox-row"><input type="checkbox" name="modelConsent"><span>입력한 문장을 OpenAI에 보내 언어 분석을 추가로 요청합니다.</span></label><p class="hint">기본 분석은 밤티에서 처리합니다. 개인 식별정보 또는 의료정보를 적지 마세요.</p>' : ''}
            <p id="voice-status" class="${appState.voiceError ? 'inline-error' : 'hint'}" role="status">${escape(appState.voiceMessage)}</p>
            ${errorField()}
            <div class="shift-tools">${statusControl(`${icon('mic')} 음성 입력`, 'voice', 'aria-describedby="voice-status"')} <button type="submit" class="button button--primary button--small">설정 미리보기</button></div>
          </form>
        </section>
        <section class="panel">
          <h2>근무 주기</h2>
          <form id="pattern-form" class="form-grid">
            <div class="form-grid form-grid--two">
              ${field('근무 유형', select('templateId', templates.length ? templates.map((t) => [t.id,t.name]) : [['custom','직접 설정']], draft.templateId, 'data-control="template"'))}
              ${field('주기를 시작하는 날', textField('startDate', draft.startDate || kstISO.format(new Date()), 'type="date" required'))}
            </div>
            <p class="hint">템플릿의 근무 시간은 예시입니다. 실제 사업장 시간에 맞게 각 날을 수정하세요.</p>
            <ol class="cycle-list">${cycle.map((row,index) => cycleRow(row,index,cycle.length)).join('')}</ol>
            <div>${statusControl(`${icon('plus')} 주기에 하루 추가`, 'cycle-add', cycle.length >= 30 ? 'disabled' : '', 'plain')}</div>
            ${errorField()}
            <div class="form-actions"><button class="button button--primary" type="submit">근무표 저장</button></div>
          </form>
        </section>
      </div>
      <div class="flow">${shiftCalendar()}
        <section class="panel panel--quiet"><h2>수령 시간에 반영하는 정보</h2><p class="hint">통근 시간과 수면 예정 시간은 수령 설정에서 바꿀 수 있어요.</p><a class="text-link" href="#subscription">수령 설정 ${icon('chevron')}</a></section>
      </div>
    </div></div>`;
}

function ingredientChips(name, values, selected = []) {
  return values.map(value => `<label class="food-chip"><input type="checkbox" name="${name}" value="${escape(value)}" ${selected.includes(value) ? 'checked' : ''}><span>${escape(value)}</span></label>`).join('');
}
function preferenceFields(preferences = profile().preferences ?? {}) {
  const likes = list(preferences.likes).map(htmlLabel).filter(Boolean);
  const allergens = list(preferences.allergens).map(htmlLabel).filter(Boolean);
  const allergyStatus = preferences.allergyStatus ?? (allergens.length ? 'specified' : 'unset');
  const custom = allergens.filter(item => !commonAllergens.includes(item)).join(', ');
  return `<fieldset class="fieldset design-field">
      <legend>좋아하는 식재료 <span class="hint">선택</span></legend>
      <div class="food-chips">${ingredientChips('likes', [...new Set([...likedFoods, ...likes])], likes)}</div>
    </fieldset>
    <fieldset class="fieldset design-field">
      <legend>알레르기 유발 식재료</legend>
      <div class="food-chips">
        ${[['unset','아직 설정 안 함'],['none','없음'],['specified','있음']].map(([id,label]) => `<label class="food-chip"><input type="radio" name="allergyStatus" value="${id}" data-control="allergy-status" ${allergyStatus === id ? 'checked' : ''}><span>${label}</span></label>`).join('')}
      </div>
      <div class="flow allergy-fields" data-allergy-fields ${allergyStatus === 'specified' ? '' : 'hidden'}>
        <div class="food-chips" role="group" aria-label="알레르기 식재료 선택">${ingredientChips('allergens',commonAllergens,allergens)}</div>
        ${field('직접 입력',textField('allergenCustom',custom,'placeholder="예: 메밀, 참깨" maxlength="180"'),'쉼표로 나눠 여러 재료를 입력할 수 있어요.')}
      </div>
      <p class="hint">알려주신 원재료를 제외해요. 제조 과정의 교차접촉은 확인되지 않았어요.</p>
    </fieldset>`;
}
function mealsView() {
  return `<div class="shell page">${pageHead('나에게 맞는 식단', '상태를 알려주면 밥, 메인 요리, 반찬을 조합해요.')}
    <section class="panel design-panel">
      <form id="meal-design-form" class="form-grid">
        <div class="design-field">
          ${field('요즘 몸 상태는 어떠신가요?',`<textarea id="meal-state-input" name="stateText" rows="4" maxlength="350" aria-describedby="meal-state-hint" placeholder="요즘 운동을 해서 단백질을 충분히 먹고 싶어요."></textarea>`)}
          <div class="food-chips" role="group" aria-label="상태 예시">${stateExamples.map(([label],index) => statusControl(label,'meal-state-example',`data-id="${index}"`)).join('')}</div>
          <div class="shift-tools">${statusControl(`${icon('mic')} 음성 입력`, 'voice', 'aria-describedby="voice-status"')}</div>
          <p id="voice-status" class="hint" role="status"></p>
          <p class="hint" id="meal-state-hint">식사에 필요한 내용만 적어 주세요. 입력 문장은 저장하지 않아요.</p>
          ${appState.catalog?.aiAvailable ? '<label class="checkbox-row"><input type="checkbox" name="modelConsent"><span>입력한 문장의 분석에 외부 AI 사용을 허용합니다.</span></label>' : ''}
        </div>
        ${preferenceFields()}
        ${errorField()}
        <div class="form-actions"><button class="button button--primary" type="submit" ${appState.account ? '' : 'disabled'}>내 식단 구성하기</button></div>
      </form>
    </section>
    ${weeklyMeals({showAction:false})}
  </div>`;
}

const modeFields = (area, mode, selected) => {
  const options = list(area?.pickups);
  if (mode !== 'pickup') return '';
  if (!options.length) return notice('이 권역에서 확인된 픽업 후보지가 없어요. 자택 배송 가능 권역을 확인해 주세요.', 'alert');
  return `${field('픽업 후보지', select('pickupId', [['','후보지 선택'],...options.map((pick) => [pick.id,pick.name])], selected, 'required data-control="pickup"'))}
    ${mapView(options, selected)}
    <p class="hint">후보지의 위치를 표시한 도식입니다. 실제 설치 위치나 냉장 보관·운영 상태는 확인되지 않았습니다.</p>`;
};
function mapView(pickups, selected) {
  const mapped = pickups.map((item, index) => ({...item, index, coordinate:item.coordinate ?? [item.lat,item.lon]}))
    .filter(({coordinate:[lat,lon]}) => Number.isFinite(lat) && Number.isFinite(lon));
  if (!mapped.length) return '';
  const lat = mapped.map((m) => m.coordinate[0]), lon = mapped.map((m) => m.coordinate[1]);
  const top = Math.max(...lat), bottom = Math.min(...lat), left = Math.min(...lon), right = Math.max(...lon);
  const pins = mapped.map((p) => {
    const y = top === bottom ? 50 : 22 + 56 * (top - p.coordinate[0]) / (top - bottom);
    const x = left === right ? 50 : 13 + 74 * (p.coordinate[1] - left) / (right - left);
    return `<button type="button" class="map-pin" style="--x:${x}%;--y:${y}%" aria-label="${escape(p.name)} 픽업 후보 선택" aria-pressed="${p.id === selected}" data-action="map-pin" data-id="${escape(p.id)}">${p.index + 1}</button>`;
  });
  return `<div class="map" aria-label="픽업 후보의 상대 위치">${pins.join('')}</div>`;
}
function windowLabel(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length === 2) return value.join(' ~ ');
  if (value?.start && value?.end) return `${value.start} ~ ${value.end}`;
  return '운영 시간 미확인';
}
function areaFeedback(area) {
  if (!area) return notice('생활권을 선택해 주세요.');
  if (!supportedArea(area)) return notice(`${area.name}은 현재 자택 배송 시범 권역 밖이에요.`, 'alert');
  return notice(`${area.name} 자택 배송 시뮬레이션 가능 · 퇴근 수령 ${windowLabel(area.window)}${area.preWindow ? ` · 출근 수령 ${windowLabel(area.preWindow)}` : ''}`, 'success');
}
function profileFields() {
  const p = profile();
  const area = profileArea();
  const mode = p.mode === 'pickup' ? 'pickup' : 'home';
  return `<div class="form-grid form-grid--two">
    ${field('거주 생활권', select('areaId', [['','선택해 주세요'],...areas().map((a) => [a.id,a.name])], p.areaId, 'required data-control="area"'))}
    ${field('수령 방법', select('mode', [['home','자택 앞 수령'],['pickup','픽업 후보 이용']],mode, 'data-control="receive-mode"'))}
  </div>
  <div data-area-feedback>${areaFeedback(area)}</div>
  <div class="form-grid" data-pickup-fields>${modeFields(area, mode, p.pickupId)}</div>
  <div class="form-grid form-grid--three">
    ${field('퇴근 후 통근', textField('commuteMinutes',p.commuteMinutes ?? 30,'type="number" min="0" max="180" required inputmode="numeric"'),'분 단위')}
    ${field('희망 수령시간 이후', textField('receiveAfter',p.receiveAfter,'type="time"'),'선택 · 한국 시간')}
    ${field('예정 수면시간', textField('sleepAt',p.sleepAt,'type="time"'),'선택 · 한국 시간')}
  </div>
  <p class="hint">시연에 필요한 생활권과 시간만 저장합니다. 상세 주소와 의료정보는 입력하지 마세요.</p>`;
}
function selectedPlan() { return appState.planId || subscription()?.planId || plans()[0]?.id || ''; }
function quotePreview() {
  const plan = selectedPlan();
  if (appState.quote?.planId !== plan) return '<p class="hint" role="status">선택한 상품의 수령 횟수를 계산하고 있어요.</p>';
  if (appState.quote.error) return notice(appState.quote.error);
  const schedule = list(appState.quote.schedule);
  const choices = schedule.flatMap((row) => list(row.deliveries));
  const postCount = choices.filter((row) => phaseGroup(row.phase) === 'after' && deliveryTime(row) && row.status !== 'unavailable').length;
  const preCount = choices.filter((row) => phaseGroup(row.phase) === 'before' && deliveryTime(row) && row.status !== 'unavailable').length;
  const next = choices.filter(row => deliveryTime(row) && row.status !== 'unavailable')
    .sort((left, right) => Date.parse(deliveryTime(left)) - Date.parse(deliveryTime(right)))[0];
  const formatted = next ? dateAndClock(deliveryTime(next)) : '확인 필요';
  return `<dl class="meta-list">
    <div><dt>예정 근무</dt><dd>${escape(schedule.filter((r) => r.kind !== 'off').length)}일 / ${escape(appState.days)}일</dd></div>
    <div><dt>퇴근 후 수령 가능</dt><dd>${escape(postCount)}회</dd></div>
    ${plan === 'both' ? `<div><dt>출근 전 수령 가능</dt><dd>${escape(preCount)}회</dd></div>` : ''}
    <div><dt>첫 수령 후보</dt><dd>${escape(formatted)}</dd></div>
  </dl>`;
}
function subscriptionView() {
  const rows = plans();
  const selected = selectedPlan();
  const current = subscription();
  return `<div class="shell page">${pageHead('구독과 수령', '내 생활권과 퇴근 시간을 기준으로 수령 가능 일정을 확인해요.')}
    <div class="content-grid">
      <div class="flow"><section class="panel">
        <h2>수령 정보</h2>
        <form class="form-grid" id="receiving-form">${profileFields()}${errorField()}<div class="form-actions"><button class="button button--primary" type="submit">수령 설정 저장</button></div></form>
      </section>
      <section class="panel panel--quiet">
        <h2>배송권역과 공급망</h2>
        <p class="hint">공공데이터에서 확인한 산업단지와 생활권을 시범 배송권역에 사용합니다. 공급사 및 픽업 장소는 후보로만 표시합니다.</p>
        <div class="button-row"><a class="text-link" href="#analytics">권역·배송 시뮬레이션 ${icon('chevron')}</a></div>
      </section></div>
      <div class="flow">
        <section class="panel"><h2>수령 일정 미리보기</h2><div id="quote-preview">${quotePreview()}</div><a class="text-link" href="#shifts">근무표 확인 ${icon('chevron')}</a></section>
        <section class="panel panel--accent"><h2>구독 상품</h2>
          ${current && current.status !== 'cancelled' ? notice(`현재 ${subNames[current.status] ?? '이용 중'} · ${plans().find((p) => p.id === current.planId)?.name ?? '밤티 구독'}`, 'success') : ''}
          ${rows.length ? `<form id="subscription-form" class="form-grid">
            <fieldset class="fieldset"><legend class="sr-only">구독 상품</legend><div class="plan-list">
              ${rows.map((plan) => `<label class="plan"><input type="radio" name="planId" value="${escape(plan.id)}" ${plan.id === selected ? 'checked' : ''} required><span><strong>${escape(plan.name)}</strong><small class="hint">${list(plan.phases).map(phaseLabel).map(escape).join(' · ')}</small></span><strong class="price">월 ${escape(priceLabel(plan.price))}</strong></label>`).join('')}
            </div></fieldset>
            <p class="hint">월 가격은 시연용 가설입니다. 근무 변경이나 건너뛰기에 따른 과금·환불은 발생하지 않습니다.</p>
            <label class="checkbox-row"><input name="consent" type="checkbox" required ${appState.consent ? 'checked' : ''}><span>시연용 구독 조건과 모의 결제를 확인했습니다.</span></label>
            ${errorField()}<div class="form-actions"><button class="button button--primary" type="submit" ${isSubscribed() ? 'disabled' : ''}>모의 결제로 구독하기</button></div>
          </form>` : empty('구독 상품을 불러오지 못했어요', '다시 연결한 후 신청해 주세요.', statusControl('다시 연결', 'retry'))}
          ${isSubscribed() ? '<a class="text-link" href="#profile">구독 상태 관리</a>' : ''}
        </section>
      </div>
    </div></div>`;
}

function canEditOrder(order) {
  return ['planned','confirmed','scheduled'].includes(order.status) && (!order.cutoffAt || Date.parse(order.cutoffAt) > Date.now());
}
function orderRow(order) {
  const ready = order.status === 'ready';
  const editable = canEditOrder(order);
  const undo = order.status === 'skipped' && (!order.cutoffAt || Date.parse(order.cutoffAt) > Date.now());
  const id = escape(order.id);
  const reason = typeof order.reason === 'string' ? order.reason : order.reason?.message;
  return `<li class="del-row"><span class="del-mark">${escape(statusName(order.status))}</span>
    <div><h3>${escape(deliveryTime(order) ? orderMealTitle(order) : '수령 불가')}</h3>
      <p class="hint">${escape(phaseLabel(order.phase))} · ${escape(dateAndClock(deliveryTime(order)))} · ${escape(receiptLabel(order))}${order.cutoffAt ? ` · 변경 마감 ${escape(dateAndClock(order.cutoffAt))}` : ''}</p>
      ${reason ? `<p class="hint">${escape(reason)}</p>` : ''}
      ${order.mealSafetyNote ? notice(order.mealSafetyNote,'alert') : ''}
      ${order.design || editable || undo || ready ? `<div class="button-row">
        ${order.design ? designTrigger(order,'구성 보기') : (editable ? statusControl('메뉴 변경','order-modal',`data-id="${id}" data-order-action="change"`) : '')}
        ${editable ? statusControl('건너뛰기','order-modal',`data-id="${id}" data-order-action="skip"`,'plain') : ''}
        ${undo ? statusControl('배송 복구','order-modal',`data-id="${id}" data-order-action="restore"`) : ''}
        ${ready ? statusControl(receiptOf(order).mode === 'pickup' ? '픽업 확인' : '수령 확인', 'order-modal', `data-id="${id}" data-order-action="complete"`) : ''}
      </div>` : ''}
    </div></li>`;
}
function deliveryView() {
  const upcoming = nextOrder();
  const records = orders();
  const date = appState.selectedDate;
  const visible = date ? records.filter((row) => dayKey(deliveryTime(row)) === date || (!deliveryTime(row) && row.workDate === date)) : records;
  return `<div class="shell page">${pageHead('내 배송', '수령 시각, 메뉴와 주문 상태를 확인하세요. 시연용 일정입니다.')}
    <div class="content-grid">
      <div class="flow">
        ${upcoming ? `<section class="panel delivery-spotlight">${icon('truck')}<div><h2>다음 수령 · ${escape(dateAndClock(deliveryTime(upcoming)))}</h2><p>${escape(orderMealTitle(upcoming))} · ${escape(receiptLabel(upcoming))}</p></div></section>` : `<section class="panel">${empty('예정된 배송이 없어요', '근무표를 저장하고 모의 구독을 시작하면 수령 일정이 표시돼요.', link(isSubscribed() ? '수령 설정 확인' : '구독 확인','subscription','outline'))}</section>`}
        <section class="panel flow">
          <div class="shift-tools"><h2>배송 캘린더</h2>${phaseDaysControl()}</div>
          <div class="cal-labels"><span style="--swatch:#f6e0cd">배송</span><span style="--swatch:#e9eee0">완료</span><span style="--swatch:#eee9e6">취소</span><span style="--swatch:#ece4f2">야간</span></div>
          ${calendarCells(account().schedule,true)}
        </section>
      </div>
      <section class="panel">
        <div class="shift-tools"><h2>${date ? escape(dateLabel(date)) : '주문 내역'}</h2>${date ? statusControl('전체 보기','show-all','','plain') : ''}</div>
        ${visible.length ? `<ul class="delivery-list">${visible.map(orderRow).join('')}</ul>` : empty('이 기간에 주문이 없어요','캘린더의 다른 날을 선택하거나 수령 설정을 확인해 주세요.')}
      </section>
    </div>
  </div>`;
}
function profileView() {
  const p = profile();
  const s = subscription();
  const plan = plans().find((entry) => entry.id === s?.planId);
  const preferred = list(p.preferences?.likes).map(htmlLabel).join(', ');
  return `<div class="shell page">${pageHead('마이페이지','내 생활권, 근무표, 식사 선호와 구독을 관리해요.')}
  <div class="content-grid"><div class="flow">
    <section class="panel"><h2>내 생활권</h2><dl class="meta-list"><div><dt>생활권</dt><dd>${escape(profileArea()?.name ?? '미등록')}</dd></div><div><dt>수령 방식</dt><dd>${p.mode === 'pickup' ? '픽업 후보' : '자택 앞 수령'}</dd></div><div><dt>통근 시간</dt><dd>${escape(p.commuteMinutes ?? 0)}분</dd></div><div><dt>수면 예정</dt><dd>${escape(p.sleepAt || '미등록')}</dd></div></dl><a class="text-link" href="#subscription">생활권 수정 ${icon('chevron')}</a></section>
    <section class="panel"><h2>내 설정</h2><dl class="meta-list"><div><dt>근무 주기</dt><dd>${escape(list(account().pattern?.cycle).length)}일</dd></div><div><dt>좋아하는 재료</dt><dd>${escape(preferred || '미등록')}</dd></div></dl><div class="button-row"><a class="text-link" href="#shifts">근무표 수정 ${icon('chevron')}</a><a class="text-link" href="#meals">식사 선호 수정 ${icon('chevron')}</a></div></section>
  </div>
  <section class="panel panel--accent">
    <h2>구독 관리</h2>
    ${s ? `<dl class="meta-list"><div><dt>구독 상태</dt><dd>${escape(subNames[s.status] ?? '확인 필요')}</dd></div><div><dt>상품</dt><dd>${escape(plan?.name ?? '밤티 구독')}</dd></div><div><dt>시연 구독료</dt><dd>${escape(priceLabel(s.amount ?? plan?.price))}</dd></div></dl>
    <div class="button-row">${s.status === 'active' ? statusControl('일시정지','sub-state','data-id="paused"') : ''}${s.status === 'paused' ? statusControl('구독 재개','sub-state','data-id="active"') : ''}${s.status !== 'cancelled' ? statusControl('구독 해지','sub-state','data-id="cancelled"','plain') : link('구독 상품 보기','subscription','outline')}</div>` : empty('구독한 상품이 없어요','수령 일정을 확인하고 모의 구독을 시작할 수 있어요.',link('구독 시작','subscription','outline'))}
    <p class="hint">요금이 청구되지 않습니다. 마감이 지난 주문은 변경이 제한될 수 있어요.</p>
  </section></div></div>`;
}
function dispatchInputs() {
  const eligible = areas().filter((area) => supportedArea(area) && Array.isArray(area.coordinate));
  if (!eligible.length) return '';
  const today = kstISO.format(new Date());
  const day = tomorrow(today);
  const first = eligible[0].coordinate;
  const second = eligible.at(-1).coordinate;
  const stops = [[first[0] + .006, first[1] + .004, '07:20'], [first[0] + .009, first[1] + .006, '07:35'], [second[0], second[1], '07:45']];
  const coords = (name, value, axis) => textField(name,Number(value.toFixed(6)),`type="number" min="${axis === 'lat' ? -90 : -180}" max="${axis === 'lat' ? 90 : 180}" step="any" required inputmode="decimal"`);
  return `<form id="dispatch-form" class="form-grid">
    <div class="form-grid form-grid--two">
      ${field('모의 출발 위도',coords('originLat',first[0] + .02,'lat'))}${field('모의 출발 경도',coords('originLon',first[1] - .025,'lon'))}
    </div>
    ${field('모의 수령일',textField('date',day,'type="date" required'))}
    ${stops.map(([lat,lon,time], index) => `<fieldset class="fieldset"><legend>모의 주문 ${index + 1}</legend><div class="form-grid form-grid--three">
      ${field('위도',coords(`lat${index}`,lat,'lat'))}${field('경도',coords(`lon${index}`,lon,'lon'))}${field('수령 시각',textField(`time${index}`,time,'type="time" required'))}
    </div></fieldset>`).join('')}
    ${errorField()}<div class="form-actions"><button class="button button--primary" type="submit">이 조건으로 계산</button></div>
  </form>`;
}

function analyticsView() {
  const info = appState.analytics;
  const region = info?.region;
  const candidates = list(region?.suppliers ?? region?.candidates ?? region?.supplierCandidates);
  const parks = list(region?.complexes ?? region?.industrialComplexes);
  const route = info?.dispatch;
  const independent = route?.individualKm ?? route?.baselineKm;
  const combined = route?.consolidatedKm ?? route?.combinedKm ?? route?.optimizedKm;
  const groups = list(route?.groups ?? route?.clusters);
  const dist = (value) => Number.isFinite(value) ? `${value.toFixed(1)} km` : '미확인';
  return `<div class="shell page">${pageHead('시범 권역 · 배송 분석','생활권 정보와 모의 주문을 사용하는 운영 검증 화면입니다.')}
    <div class="content-grid">
    <section class="panel flow"><h2>${escape(profileArea()?.name ?? '현재 생활권')}</h2>${areaFeedback(profileArea())}
      ${candidates.length ? `<h3>공개 데이터의 공급 후보</h3><ul>${candidates.map((item) => `<li>${escape(htmlLabel(item))}</li>`).join('')}</ul><p class="hint">공급 계약과 생산량은 확인되지 않았습니다.</p>` : '<p class="hint">이 생활권의 공개 공급 후보가 표시되지 않습니다.</p>'}
      ${parks.length ? `<h3>산업단지</h3><ul>${parks.map((item) => `<li>${escape(htmlLabel(item))}</li>`).join('')}</ul>` : ''}
      <a class="text-link" href="#subscription">수령 설정 ${icon('chevron')}</a>
    </section>
    <section class="panel flow"><h2>공동 배송 시뮬레이션</h2><p class="hint">합성 주문과 직선거리 기반 추정입니다. 실배송 시간과 비용은 별도 검증이 필요합니다.</p>
      ${appState.analyticsError ? notice(appState.analyticsError,'alert') : ''}
      ${route ? `<dl class="meta-list"><div><dt>개별 배송</dt><dd>${escape(dist(independent))}</dd></div><div><dt>묶음 배송</dt><dd>${escape(dist(combined))}</dd></div><div><dt>예상 거리 차이</dt><dd>${Number.isFinite(route.reductionPercent) ? escape(route.reductionPercent) + '% 감소' : '미확인'}</dd></div><div><dt>동일 조건의 공동 배송 묶음</dt><dd>${escape(groups.length)}개</dd></div></dl>` : '<p class="hint">공동 배송 계산을 연결하고 있어요.</p>'}
      ${list(route?.demands).length ? `<h3>권역별 모의 수요</h3><ul>${list(route.demands).map((item) => `<li>${escape(item.name)} · ${escape(item.count)}건</li>`).join('')}</ul>` : ''}
      <details><summary>모의 주문 직접 입력하기</summary><p class="hint">시연에는 가상 좌표만 넣어 주세요. 입력은 배송이나 주문을 생성하지 않습니다.</p>${dispatchInputs()}</details>
      <div>${statusControl('기본값 다시 계산','analytics-retry')}</div>
    </section></div></div>`;
}

function mealDetail(meal) {
  const photo = mealPhotoFor(meal.id);
  const components = list(meal.ingredients).map(htmlLabel).filter(Boolean);
  const triggers = list(meal.allergens).map(htmlLabel).filter(Boolean);
  const stock = typeof meal.stock === 'number' ? `${meal.stock}개 · 시연 재고` : meal.stock === false ? '품절' : '확인 필요';
  const facts = meal.nutrition ?? {};
  const rows = [['총중량','weight','g'],['열량','kcal','kcal'],['탄수화물','carbs','g'],['단백질','protein','g'],['지방','fat','g'],['당류','sugar','g'],['나트륨','sodium','mg']];
  const source = sourceName(meal.source);
  const url = userSafeLink(meal.nutritionReference?.url ?? meal.source?.url);
  openModal(meal.name, `<div class="detail-stack">
    ${mealFigure(meal,true)}
    ${photo?.verifiedProduct ? '' : '<p class="hint photo-context">메뉴 참고 이미지입니다. 실제 상품이 출시되면 구성과 양이 달라질 수 있습니다.</p>'}
    <p>${escape(meal.description ?? '')}</p>
    <dl class="meta-list">
      <div><dt>가격</dt><dd>${escape(priceLabel(meal.price))} · 시연가</dd></div>
      <div><dt>종류</dt><dd>1인분 완조리 도시락</dd></div>
      <div><dt>제조</dt><dd>${escape(meal.manufacturer ?? '시연용 · 미확정')}</dd></div>
      <div><dt>유통</dt><dd>${escape(stock)}</dd></div>
      <div><dt>주요 재료</dt><dd>${escape(components.join(', ') || '확인 필요')}</dd></div>
      <div><dt>표시 대상 알레르기 유발 재료</dt><dd>${escape(triggers.join(', ') || '확인 필요')}</dd></div>
      <div><dt>보관</dt><dd>${escape(meal.storage ?? '확인 필요')}</dd></div>
      <div><dt>소비기한</dt><dd>${escape(meal.expiry ?? meal.shelfLife ?? '실물 확인 필요')}</dd></div>
      <div><dt class="heating-label">가열</dt><dd>${escape(meal.heating ?? '실물 안내 확인 필요')}</dd></div>
    </dl>
    <h3>공개 영양 참고값</h3>
    <dl class="nutrition-grid">${rows.map(([name,key,unit]) => `<div><dt>${escape(name)}</dt><dd>${Number.isFinite(facts[key]) ? `${escape(facts[key])} ${unit}` : '미확인'}</dd></div>`).join('')}</dl>
    <p class="hint">${url ? `<a class="text-link" target="_blank" rel="noopener noreferrer" href="${escape(url)}">${escape(source)} ${icon('chevron')}</a>` : escape(source)}</p>
    ${notice('시연 메뉴의 영양 수치는 유사 식품 참조값을 표시할 수 있습니다. 상용 상품의 영양 라벨과 교차접촉 여부는 확인되지 않았습니다.')}
  </div>`,{type:'details'});
}
function nutrientSummary(nutrition) {
  return `<dl class="nutrition-grid meal-nutrition">
    ${nutrientRows.map(([label,key,unit]) => `<div><dt>${label}</dt><dd data-nutrient="${key}">${Number.isFinite(nutrition?.[key]) ? `${escape(nutrition[key])} ${unit}` : '미확인'}</dd></div>`).join('')}
  </dl>`;
}
function componentDetail(food) {
  const source = userSafeLink(food.source?.url);
  const image = componentPhoto(food.id);
  const ingredients = list(food.ingredients).map(htmlLabel).filter(Boolean).join(', ');
  const allergens = list(food.allergens).map(htmlLabel).filter(Boolean).join(', ');
  openModal(food.name,`<div class="detail-stack">
    <figure class="food-asset meal-photo component-detail-photo" ${image ? '' : 'data-photo-missing'}>
      ${image ? `<picture class="food-visual"><img data-food-photo src="${escape(image)}" width="320" height="320" alt="${escape(food.name)} 구성 예시"></picture>` : ''}
      <figcaption class="photo-note">${image ? 'AI 생성 예시' : '사진 준비 중'}</figcaption>
    </figure>
    ${food.description ? `<p>${escape(food.description)}</p>` : ''}
    <dl class="meta-list">
      <div><dt>분류</dt><dd>${escape(foodCategories[food.category] ?? '완조리 음식')}</dd></div>
      <div><dt>제공량</dt><dd>${escape(Number.isFinite(food.servingGrams) ? food.servingGrams + 'g' : '확인 필요')}</dd></div>
      <div><dt>원재료</dt><dd>${escape(ingredients || '확인 필요')}</dd></div>
      <div><dt>알레르기</dt><dd>${escape(allergens || (food.ingredientsComplete ? '시연 원재료 목록에 해당 성분 없음' : '원재료 정보 확인 필요'))}</dd></div>
      <div><dt>보관</dt><dd>${escape(food.storage || '확인 필요')}</dd></div>
      <div><dt class="heating-label">가열</dt><dd>${escape(food.heating || '실물 안내 확인 필요')}</dd></div>
    </dl>
    <h3>1회 제공량 기준 영양</h3>
    ${nutrientSummary(food.nutrition)}
    <p class="hint">${escape(food.nutritionBasis || '시연 음식의 영양 참고값입니다.')}</p>
    <p class="hint">${source ? `<a class="text-link" href="${escape(source)}" target="_blank" rel="noopener noreferrer">${escape(sourceName(food.source))} ${icon('chevron')}</a>` : escape(sourceName(food.source))}</p>
    ${notice('시연용 음식입니다. 실제 제품의 알레르기 정보와 제조 과정의 교차접촉은 확인되지 않았습니다.')}
  </div>`,{type:'component'});
}
function findDesignOrder(id) {
  return orders().find(order => order.id === id) ?? weekly().flatMap(day => list(day.deliveries)).find(order => order.id === id);
}
function designDetailBody(order) {
  const design = order.design;
  const excluded = new Set(list(design.excludedIds));
  const saved = orders().some(item => item.id === order.id);
  const editable = saved && order.status === 'planned' && canEditOrder(order);
  const source = list(design.reasons).filter(reason => typeof reason === 'string').slice(0,2);
  const visibility = saved ? (editable ? '이 배송 건에만 변경이 적용돼요. 구독 요금은 그대로예요.' : '배송 상태상 지금은 구성을 변경할 수 없어요.')
    : '구독을 시작하면 변경 마감 전까지 구성을 변경할 수 있어요.';
  return `<div class="detail-stack" data-design-content>
    <div><p class="hint">${escape(dateAndClock(deliveryTime(order)))} · ${escape(order.preview ? '미확정' : statusName(order.status))}</p>
      <p class="hint">${escape(visibility)}</p></div>
    ${source.length ? `<p>${escape(source.join(' '))}</p>` : ''}
    ${order.mealSafetyNote ? notice(order.mealSafetyNote,'alert') : ''}
    <ul class="design-part-list" aria-label="배송 도시락 구성">${list(design.parts).map(part => {
      const wasExcluded = excluded.has(part.foodId);
      const removable = part.category === 'side' || part.category === 'soup';
      const label = wasExcluded ? '다시 담기' : '빼기';
      const sub = [foodCategories[part.category],Number.isFinite(part.servingGrams) ? part.servingGrams + 'g' : '',wasExcluded ? '제외됨' : ''].filter(Boolean).join(' · ');
      return `<li data-food-id="${escape(part.foodId)}" ${wasExcluded ? 'data-excluded' : ''}>
        <div class="design-part-thumb" aria-hidden="true">${componentThumb(part.foodId)}</div>
        <div><strong>${escape(part.name)}</strong><small>${escape(sub)}</small></div>
        ${editable && removable ? statusControl(label,wasExcluded ? 'restore-food' : 'exclude-food',`data-id="${escape(part.foodId)}" aria-label="${escape(part.name)} ${label}"`,'outline') : ''}
      </li>`;
    }).join('')}</ul>
    <p class="inline-error" data-design-error role="alert"></p>
    <h3>최종 구성 영양</h3>
    ${nutrientSummary(design.totals)}
    <p class="hint">구성 음식의 영양 참고값을 합산했어요. 일부 음식의 자료가 없으면 해당 값은 미확인으로 표시해요.</p>
    ${design.riskNote ? notice(design.riskNote,'alert') : ''}
  </div>`;
}
function showDesignDetail(id) {
  const order = findDesignOrder(id);
  if (order?.design) openModal('도시락 구성',designDetailBody(order),{type:'meal-design',id});
}
async function changeDesignPart(button, foodId, action) {
  const context = appState.activeModal;
  if (appState.pending || context?.type !== 'meal-design') return;
  const body = modal.querySelector('[data-design-content]');
  const error = body?.querySelector('[data-design-error]');
  if (error) error.textContent = '';
  appState.pending = true;
  button.disabled = true;
  body?.setAttribute('aria-busy','true');
  try {
    const response = await api(`/orders/${encodeURIComponent(context.id)}`,{method:'PATCH',body:{action,foodId}});
    const updated = response.account ?? response;
    if (Array.isArray(updated.orders)) appState.account = updated;
    else await refreshAccount();
    render();
    if (!modal.open || appState.activeModal !== context) return;
    const order = findDesignOrder(context.id);
    if (!order?.design) { modal.close(); return; }
    const scroll = modal.scrollTop;
    body.outerHTML = designDetailBody(order);
    modal.scrollTop = scroll;
    context.trigger = [...main.querySelectorAll('[data-action=design-detail]')].find(item => item.dataset.id === context.id);
    [...modal.querySelectorAll('[data-action=exclude-food],[data-action=restore-food]')].find(item => item.dataset.id === foodId)?.focus({preventScroll:true});
    notify(action === 'exclude-food' ? '이 배송에서 음식을 뺐어요.' : '이 배송에 음식을 다시 담았어요.');
  } catch (problem) {
    if (error?.isConnected) error.textContent = problem.message;
    else notify(problem.message);
  } finally {
    appState.pending = false;
    if (button.isConnected) button.disabled = false;
    body?.removeAttribute('aria-busy');
  }
}
function previewParsed(value) {
  const found = value.pattern ?? {};
  const stored = currentPatternDraft();
  const shiftCycle = list(found.cycle).length ? found.cycle : stored.cycle;
  const includeShift = Object.keys(found).length > 0;
  const parsedPrefs = value.profile?.preferences ?? {};
  const includePrefs = Array.isArray(parsedPrefs.likes) || Array.isArray(parsedPrefs.allergens);
  const currentPrefs = profile().preferences ?? {};
  const shownPrefs = {
    ...currentPrefs,
    likes: [...new Set([...list(currentPrefs.likes), ...list(parsedPrefs.likes)])],
    allergens: [...new Set([...list(currentPrefs.allergens), ...list(parsedPrefs.allergens)])],
    allergyStatus: list(parsedPrefs.allergens).length ? 'specified' : currentPrefs.allergyStatus
  };
  if (!includeShift && !includePrefs) throw Error(value.note || '인식한 설정이 없어요. 시간을 숫자로 입력하거나 항목을 한 번에 하나씩 말해 보세요.');
  openModal('입력한 설정 확인', `<form id="parse-modal" class="form-grid">
    ${value.note ? notice(value.note) : ''}
    ${includeShift ? `<fieldset class="fieldset"><legend>근무표</legend>
      ${field('주기를 시작하는 날',textField('startDate',found.startDate ?? stored.startDate,'type="date" required'))}
      ${list(found.cycle).length ? `<ol class="cycle-list" style="margin-top:9px">${shiftCycle.map((row,index) => cycleRow(row,index,1)).join('')}</ol>` : ''}
      ${Object.entries(found.overrides ?? {}).map(([date, override]) => `<label class="checkbox-row"><input name="keepOverride" type="checkbox" value="${escape(date)}" checked><span>${escape(dateLabel(date))} · ${escape(shiftNames[override?.kind] ?? '근무표 복원')}${override?.start ? ` ${escape(override.start)}–${escape(override.end)}` : ''}</span></label>`).join('')}
    </fieldset>` : ''}
    ${includePrefs ? `<div class="form-grid" data-parsed-preferences>${preferenceFields(shownPrefs)}</div>` : ''}
    <p class="hint">근무 시작·종료와 식재료를 확인한 다음 저장하세요.</p>
    ${errorField()}<div class="form-actions"><button class="button button--outline" type="button" data-action="dialog-close">취소</button><button class="button button--primary" type="submit">확인하고 저장</button></div>
  </form>`,{type:'parse',result:value});
}
function showShiftDay(date) {
  const row = list(account().schedule).find((day) => day.workDate === date);
  if (!row) return;
  const kind = row.kind;
  const savedOverride = account().pattern?.overrides?.[date];
  const initial = {start:savedOverride?.start ?? (row.startAt ? clockLabel(row.startAt) : '19:00'),end:savedOverride?.end ?? (row.endAt ? clockLabel(row.endAt) : '07:00')};
  openModal(dateLabel(date), `<form id="shift-exception-form" class="form-grid">
    ${notice(kind === 'off' ? '저장된 일정 · 휴무' : `저장된 일정 · ${shiftNames[kind] ?? ''} ${clockLabel(row.startAt)} 시작 · ${dateAndClock(row.endAt)} 종료`)}
    ${field('이 날짜의 근무',select('kind',[...Object.entries(shiftNames),['default','기본 주기로 되돌리기']],kind,'data-control="exception-kind"'))}
    <div class="form-grid form-grid--two" data-exception-times ${kind === 'off' ? 'hidden' : ''}>
      ${field('출근시간',textField('start',initial.start,'type="time"'))}
      ${field('퇴근시간',textField('end',initial.end,'type="time"'))}
    </div>
    <p class="hint">변경 가능한 주문은 업데이트됩니다. 변경 마감이 지난 주문은 상세 내역을 확인해 주세요.</p>
    ${errorField()}<div class="form-actions"><button type="submit" class="button button--primary">이 날짜만 변경</button></div>
  </form>`,{type:'exception',date});
}
async function showOrderModal(id, action, trigger) {
  const order = orders().find((entry) => entry.id === id);
  if (!order) return;
  const labels = {change:'메뉴 변경',skip:'배송 건너뛰기',restore:'예정 배송 복구',complete:receiptOf(order).mode === 'pickup' ? '모의 픽업 완료' : '모의 수령 완료'};
  if (!labels[action]) return;
  let menu = [];
  if (action === 'change') {
    trigger.disabled = true;
    try {
      const {recommendations} = await api(`/account?days=${appState.days}&phase=${phaseGroup(order.phase) === 'before' ? 'pre' : 'post'}`);
      const allowed = new Set(list(recommendations).map((entry) => entry.mealId));
      menu = meals().filter((meal) => allowed.has(meal.id) && meal.id !== order.mealId);
    } catch (error) { notify(error.message); return; }
    finally { trigger.disabled = false; }
    if (!trigger.isConnected || modal.open) return;
  }
  const names = menu.map((meal) => [meal.id,`${meal.name}${Number.isFinite(meal.price) ? ` · ${priceLabel(meal.price)}` : ''}`]);
  openModal(labels[action], `<form id="order-form" class="form-grid">
    <p>${escape(dateAndClock(deliveryTime(order)))} · ${escape(orderMealTitle(order))}</p>
    ${action === 'change' ? (names.length ? field('새 메뉴',select('mealId', [['','메뉴 선택'],...names], '', 'required')) : notice('현재 재고와 식사 선호에 맞는 다른 메뉴가 없어요.','alert')) : ''}
    ${notice(action === 'complete' ? '시뮬레이션 상태만 업데이트합니다.' : '이번 수령 일정에만 반영합니다. 시연 중 결제 및 환불은 발생하지 않아요.')}
    ${errorField()}<div class="form-actions"><button type="submit" class="button button--primary" ${action === 'change' && !names.length ? 'disabled' : ''}>${escape(labels[action])}</button></div>
  </form>`,{type:'order',id,action});
}
function showSubscriptionState(next) {
  const intent = {paused:'구독 일시정지',active:'구독 재개',cancelled:'구독 해지'};
  if (!intent[next]) return;
  const descriptions = {
    paused:'변경 가능한 예정 배송에 일시정지가 반영됩니다.',
    active:'현재 근무표와 수령 설정을 바탕으로 새 배송 일정을 계산합니다.',
    cancelled:'구독을 종료합니다. 마감이 지난 주문은 배송 화면에서 상태를 확인해 주세요.',
  };
  openModal(intent[next], `<form id="sub-status-form" class="form-grid">${notice(descriptions[next])}${errorField()}
    <div class="form-actions"><button class="button button--outline" type="button" data-action="dialog-close">닫기</button><button class="button button--primary" type="submit">${intent[next]}</button></div>
  </form>`,{type:'subscription-state',next});
}
function openModal(title, content, context) {
  const trigger = document.activeElement;
  if (modal.open) modal.close();
  appState.activeModal = {...context, trigger};
  modal.innerHTML = `<header class="dialog-head"><h2 id="modal-title">${escape(title)}</h2>
    <button type="button" class="button button--plain button--small dialog-close" data-action="dialog-close" aria-label="닫기">${icon('close')}</button></header>${content}`;
  modal.showModal();
}
modal.addEventListener('close', () => {
  if (modal.open) return;
  const trigger = appState.activeModal?.trigger;
  appState.activeModal = null;
  if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll:true});
});

function routeFromHash() {
  const value = location.hash.slice(1);
  return value === 'analytics' || routes.some(([id]) => id === value) ? value : 'home';
}
function render({focus = false} = {}) {
  renderChrome();
  const views = {
    home:homeView, shifts:shiftsView, meals:mealsView, subscription:subscriptionView,
    deliveries:deliveryView, profile:profileView, analytics:analyticsView,
  };
  if (appState.error && appState.catalog && ['home','meals'].includes(appState.route)) {
    main.innerHTML = `<section class="shell">${notice(appState.error)}${statusControl('다시 시도','retry')}</section>${views[appState.route]()}`;
  } else if (appState.error) {
    main.innerHTML = `<section class="shell loading">${pageHead('밤티를 연결하지 못했어요',appState.error)}
      ${statusControl('다시 시도','retry','','primary')}</section>`;
  } else if (appState.loading) {
    main.innerHTML = '<section class="shell loading" aria-busy="true"><span class="brand-mark" aria-hidden="true">밤티<span>.</span></span><h1>퇴근 시간에 맞춘 한 끼</h1><p role="status">밤티를 연결하고 있어요.</p></section>';
  } else {
    main.innerHTML = (views[appState.route] ?? homeView)();
  }
  const routeTitle = routes.find(([id]) => id === appState.route)?.[1];
  document.title = appState.route === 'home' ? '밤티 BAMT — 당신의 퇴근 시간에 맞춘 한 끼' : `${routeTitle ?? '배송 분석'} | 밤티`;
  if (focus) main.focus({preventScroll:true});
}
function notify(message) {
  const item = el('status');
  window.clearTimeout(appState.noticeTimeout);
  item.textContent = message;
  appState.noticeTimeout = window.setTimeout(() => { item.textContent = ''; },4800);
}
function sayVoice(message,error = false) {
  if (appState.route === 'shifts') {
    appState.voiceMessage = message;
    appState.voiceError = error;
  }
  const item = el('voice-status');
  if (item) {
    item.className = error ? 'inline-error' : 'hint';
    item.textContent = message;
  }
}
function startVoice() {
  if (appState.recording) {
    try { appState.recording.stop(); } catch { /* Browser may already be stopping. */ }
    return;
  }
  const API = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!API) { sayVoice('이 브라우저는 음성 인식을 지원하지 않아요. 위 입력칸에 글로 적어 주세요.',true); return; }
  if (!window.isSecureContext) { sayVoice('음성 인식에는 HTTPS 연결이 필요해요. 글로 입력할 수 있어요.',true); return; }
  const route = appState.route;
  const mealState = route === 'meals';
  const recorder = new API();
  recorder.lang = 'ko-KR';
  recorder.interimResults = true;
  recorder.continuous = false;
  let heard = '';
  let problem = false;
  appState.recording = recorder;
  const button = main.querySelector('[data-action="voice"]');
  if (button) { button.innerHTML = `${icon('mic')} 음성 중지`; button.setAttribute('aria-pressed','true'); }
  sayVoice('마이크 연결을 기다리는 중이에요.');
  recorder.onstart = () => {
    if (appState.recording === recorder) sayVoice(mealState ? '듣고 있어요. 식사에 필요한 내용을 말해 주세요.' : '듣고 있어요. 근무시간이나 식사 선호를 말해 주세요.');
  };
  recorder.onresult = (event) => {
    if (appState.recording !== recorder) return;
    heard = Array.from(event.results, (result) => result[0]?.transcript ?? '').join(' ').trim().slice(0,350);
    if (heard) sayVoice(heard);
  };
  recorder.onerror = ({error}) => {
    if (appState.recording !== recorder) return;
    problem = true;
    sayVoice(error === 'not-allowed' || error === 'service-not-allowed' ? '마이크 권한을 열거나 글로 입력해 주세요.' :
      error === 'no-speech' ? '말소리가 들리지 않았어요. 다시 시도하거나 글로 입력해 주세요.' : '음성 인식을 마치지 못했어요. 글로 입력할 수 있어요.',true);
  };
  recorder.onend = () => {
    if (appState.recording !== recorder) return;
    appState.recording = null;
    const active = main.querySelector('[data-action="voice"]');
    if (active) { active.innerHTML = `${icon('mic')} 음성 입력`; active.setAttribute('aria-pressed','false'); }
    if (problem || appState.route !== route) return;
    if (!heard) { sayVoice('말소리가 들리지 않았어요. 글로 입력할 수 있어요.',true); return; }
    if (!mealState) appState.transcript = heard;
    const input = el(mealState ? 'meal-state-input' : 'natural-input');
    if (input) { input.value = heard; input.focus({preventScroll:true}); }
    sayVoice(mealState ? '받아 적은 내용을 확인하거나 수정한 뒤 내 식단 구성하기를 눌러 주세요.' : '음성으로 입력한 글을 확인하거나 수정한 뒤, 설정 미리보기를 눌러 주세요.');
  };
  try { recorder.start(); }
  catch {
    appState.recording = null;
    if (button) { button.innerHTML = `${icon('mic')} 음성 입력`; button.setAttribute('aria-pressed','false'); }
    sayVoice('마이크를 시작하지 못했어요. 위 입력칸에 글로 적어 주세요.',true);
  }
}
function showVoicePermission() {
  if (appState.recording || !window.isSecureContext || !(window.SpeechRecognition ?? window.webkitSpeechRecognition)) { startVoice(); return; }
  openModal('음성 입력', `<form id="voice-form" class="form-grid">
    ${notice('브라우저의 음성 인식 기능으로 문장을 받아 적어요. 이름, 연락처와 상세 주소는 말하지 마세요.')}
    <div class="form-actions"><button class="button button--outline" type="button" data-action="dialog-close">글로 입력</button><button class="button button--primary" type="submit">마이크 켜기</button></div>
  </form>`,{type:'voice'});
}
async function api(path, {method='GET', body, authenticated = true} = {}) {
  const headers = new Headers({Accept:'application/json'});
  if (body !== undefined) headers.set('Content-Type','application/json');
  if (authenticated && appState.token) headers.set('Authorization',`Bearer ${appState.token}`);
  let response;
  try { response = await fetch(`/api${path}`,{method,headers,body:body === undefined ? undefined : JSON.stringify(body)}); }
  catch { throw Error('서버에 연결할 수 없어요. 네트워크를 확인하고 다시 시도해 주세요.'); }
  const value = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = value.error?.message ?? (typeof value.error === 'string' ? value.error : value.message);
    const error = Error(message || (response.status === 503 ? '저장소에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.' : '요청을 저장하지 못했어요. 입력을 확인해 주세요.'));
    error.status = response.status;
    throw error;
  }
  return value;
}
function cachedSession() {
  try { return localStorage.getItem('bamt.session') || ''; } catch { return ''; }
}
async function freshSession() {
  const session = await api('/sessions',{method:'POST',body:{},authenticated:false});
  if (typeof session.token !== 'string') throw Error('새 시연 세션을 만들 수 없어요.');
  appState.token = session.token;
  try { localStorage.setItem('bamt.session',session.token); } catch { /* Browser-only session stays usable. */ }
}
async function refreshAccount() {
  const days = appState.days;
  const result = await api(`/account?days=${days}`);
  if (days === appState.days) appState.account = result.account ?? result;
}
async function loadQuote() {
  const planId = selectedPlan(), days = appState.days;
  if (!planId || !appState.account) return;
  const preview = el('quote-preview');
  if (preview) { appState.quote = null; preview.innerHTML = quotePreview(); }
  let result;
  try { result = await api(`/quote?planId=${encodeURIComponent(planId)}&days=${days}`); }
  catch (error) { result = { planId, error: error.message }; }
  if (planId !== selectedPlan() || days !== appState.days) return;
  appState.quote = result;
  if (el('quote-preview')) el('quote-preview').innerHTML = quotePreview();
}
async function bootstrap() {
  if (appState.pending) return;
  appState.loading = true;
  appState.error = '';
  render();
  const pendingCatalog = api('/catalog',{authenticated:false});
  try {
    const setup = async () => {
      appState.token = cachedSession();
      if (!appState.token) await freshSession();
      try { await refreshAccount(); }
      catch (error) {
        if (error.status !== 401) throw error;
        await freshSession();
        await refreshAccount();
      }
    };
    const [catalog, session] = await Promise.allSettled([pendingCatalog,setup()]);
    if (catalog.status === 'fulfilled') appState.catalog = catalog.value;
    if (catalog.status === 'rejected') throw catalog.reason;
    if (session.status === 'rejected') throw session.reason;
  } catch(error) { appState.error = error.message; }
  finally {
    appState.loading = false;
    render();
    if (!appState.error && appState.route === 'analytics') void loadAnalytics();
    if (!appState.error && appState.route === 'subscription') void loadQuote();
  }
}
function valueObject(form) {
  return Object.fromEntries(new FormData(form));
}
function pullDesignPreferences(form) {
  const values = new FormData(form);
  const allergyStatus = values.get('allergyStatus') ?? 'unset';
  const allergens = allergyStatus === 'specified'
    ? [...new Set([...values.getAll('allergens'), ...splitList(values.get('allergenCustom'))])] : [];
  if (allergyStatus === 'specified' && !allergens.length) throw Error('알레르기 식재료를 선택하거나 직접 입력해 주세요.');
  return { likes: values.getAll('likes'), allergens, allergyStatus };
}
function pullCycle(form) {
  return [...form.querySelectorAll('[data-cycle-row]')].map((row) => {
    const kind = row.querySelector('[name=cycleKind]').value;
    return kind === 'off' ? {kind} : {kind,start:row.querySelector('[name=cycleStart]').value,end:row.querySelector('[name=cycleEnd]').value};
  });
}
function currentPatternDraft() {
  const saved = account().pattern ?? {};
  const draft = appState.patternDraft ?? saved;
  const form = el('pattern-form');
  if (!form) return draft;
  const data = valueObject(form);
  return {...draft,templateId:data.templateId ?? 'custom',startDate:data.startDate,cycle:pullCycle(form)};
}
function updatePickupMode(form) {
  if (!form) return;
  const data = valueObject(form);
  const area = areaById(data.areaId);
  const group = form.querySelector('[data-pickup-fields]');
  if (group) group.innerHTML = modeFields(area,data.mode,data.pickupId ?? '');
  const section = form.querySelector('[data-area-feedback]');
  if (section) section.innerHTML = areaFeedback(area);
}
async function loadAnalytics() {
  appState.analyticsError = '';
  const area = profile().areaId;
  const [region,dispatch] = await Promise.allSettled([area ? api(`/regions/${encodeURIComponent(area)}`) : Promise.resolve(null),api('/dispatch')]);
  appState.analytics = {region:region.status === 'fulfilled' ? region.value : null,dispatch:dispatch.status === 'fulfilled' ? dispatch.value : null};
  if (dispatch.status === 'rejected') appState.analyticsError = dispatch.reason.message;
  else if (region.status === 'rejected') appState.analyticsError = region.reason.message;
  if (appState.route === 'analytics') render();
}

async function mutate(path, method, body, success, close = false) {
  await api(path,{method,body});
  if (close && modal.open) modal.close();
  try { await refreshAccount(); }
  catch (error) {
    appState.error = error.message;
    notify('요청은 접수됐어요. 최신 상태를 다시 불러와 주세요.');
    render();
    return;
  }
  appState.patternDraft = null;
  render();
  if (appState.route === 'subscription') void loadQuote();
  if (success) notify(success);
}
async function submit(event) {
  const form = event.target;
  const accepted = ['pattern-form','parse-form','meal-design-form','receiving-form','subscription-form','voice-form','parse-modal','shift-exception-form','order-form','sub-status-form','dispatch-form'];
  if (!(form instanceof HTMLFormElement) || !accepted.includes(form.id)) return;
  event.preventDefault();
  if (appState.pending) return;
  if (form.id === 'voice-form') { modal.close(); startVoice(); return; }
  const error = form.querySelector('[data-form-error]');
  const data = valueObject(form);
  const current = appState.activeModal;
  if (error) error.textContent = '';
  appState.pending = true;
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    if (form.id === 'pattern-form') {
      const pattern = currentPatternDraft();
      await mutate('/account','PATCH',{pattern},'근무 및 수령 일정을 갱신했어요.');
    } else if (form.id === 'parse-form') {
      const text = String(data.text ?? '').trim();
      if (!text) throw Error('근무시간 또는 식사 선호를 먼저 입력해 주세요.');
      appState.transcript = text;
      const result = await api('/parse',{method:'POST',body:{text,consent:data.modelConsent === 'on'}});
      previewParsed(result);
    } else if (form.id === 'meal-design-form') {
      const payload = {...pullDesignPreferences(form), stateText:String(data.stateText ?? '').trim(), modelConsent:data.modelConsent === 'on'};
      await mutate('/meal-design','POST',payload,'저장한 조건으로 도시락을 구성했어요.');
      const heading = appState.route === 'meals' ? el('weekly-title') : null;
      heading?.focus({preventScroll:true});
      heading?.scrollIntoView({block:'start'});
    } else if (form.id === 'receiving-form') {
      if (!data.areaId) throw Error('거주 생활권을 선택해 주세요.');
      if (data.mode === 'pickup' && !data.pickupId) throw Error('픽업 후보지를 선택하거나 자택 수령으로 바꿔 주세요.');
      const receiving = {
        areaId:data.areaId, mode:data.mode, pickupId:data.mode === 'pickup' ? data.pickupId : '',
        commuteMinutes:Number(data.commuteMinutes), receiveAfter:data.receiveAfter, sleepAt:data.sleepAt,
      };
      await mutate('/account','PATCH',{profile:receiving},'수령 조건과 예정 일정을 갱신했어요.');
    } else if (form.id === 'subscription-form') {
      if (!data.consent) throw Error('시연용 구독 조건을 먼저 확인해 주세요.');
      if (!data.planId) throw Error('구독 상품을 선택해 주세요.');
      appState.planId = data.planId;
      appState.consent = true;
      await mutate('/subscription','POST',{planId:data.planId,useMealDesign:true},'모의 결제가 끝났어요. 내 배송을 확인해 보세요.');
    } else if (form.id === 'parse-modal' && current?.type === 'parse') {
      const found = current.result;
      const payload = {};
      if (Object.keys(found.pattern ?? {}).length > 0) {
        const pattern = {...found.pattern,startDate:data.startDate};
        if (list(found.pattern.cycle).length) pattern.cycle = pullCycle(form);
        if (found.pattern.overrides) {
          const keep = new FormData(form).getAll('keepOverride');
          pattern.overrides = Object.fromEntries(keep.map((date) => [date,found.pattern.overrides[date]]));
        }
        payload.pattern = pattern;
      }
      if (form.querySelector('[data-parsed-preferences]')) payload.profile = {preferences:pullDesignPreferences(form)};
      await mutate('/account','PATCH',payload,'확인한 내용을 반영했어요.',true);
    } else if (form.id === 'shift-exception-form' && current?.type === 'exception') {
      const change = data.kind === 'default' ? null : data.kind === 'off' ? {kind:'off'} : {kind:data.kind,start:data.start,end:data.end};
      await mutate('/account','PATCH',{pattern:{overrides:{[current.date]:change}}},'선택한 날짜의 근무와 예정 배송을 갱신했어요.',true);
    } else if (form.id === 'order-form' && current?.type === 'order') {
      const payload = current.action === 'change' ? {action:current.action,mealId:data.mealId} : {action:current.action};
      await mutate(`/orders/${encodeURIComponent(current.id)}`,'PATCH',payload,'배송 정보를 저장했어요.',true);
    } else if (form.id === 'sub-status-form' && current?.type === 'subscription-state') {
      await mutate('/subscription','PATCH',{status:current.next},'구독 상태를 저장했어요.',true);
    } else if (form.id === 'dispatch-form') {
      const origin = [Number(data.originLat),Number(data.originLon)];
      const orders = [0,1,2].map((index) => ({
        id:'sample-' + (index + 1), coordinate:[Number(data['lat' + index]),Number(data['lon' + index])],
        receiveAt:data.date + 'T' + data['time' + index] + ':00+09:00'
      }));
      const result = await api('/dispatch',{method:'POST',body:{origin,orders}});
      appState.analyticsError = '';
      appState.analytics = {...appState.analytics,dispatch:result};
      render();
      notify('입력한 조건의 모의 배송 거리를 계산했어요.');
    }
  } catch (problem) {
    if (error?.isConnected) error.textContent = problem.message;
    else notify(problem.message);
  } finally {
    appState.pending = false;
    if (button?.isConnected) button.disabled = false;
  }
}
function chooseRoute() {
  const route = routeFromHash();
  if (route === appState.route) return;
  if (modal.open) modal.close();
  if (appState.recording) {
    try { appState.recording.abort(); } catch { /* Browser may already be stopping. */ }
    appState.recording = null;
  }
  if (appState.route === 'shifts') appState.patternDraft = currentPatternDraft();
  appState.route = route;
  appState.selectedDate = '';
  render({focus:true});
  window.scrollTo({top:0,left:0,behavior:'instant'});
  if (route === 'analytics' && appState.account) void loadAnalytics();
  if (route === 'subscription' && appState.account) void loadQuote();
}
function chooseScheduleDays(button, next) {
  if (appState.pending || appState.days === next) return;
  if (appState.route === 'shifts') appState.patternDraft = currentPatternDraft();
  appState.days = next;
  appState.selectedDate = '';
  button.disabled = true;
  void refreshAccount().catch((error) => notify(error.message)).finally(() => render());
}
function changeField(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const form = target.closest('form');
  if (target.name === 'planId') {
    appState.planId = target.value;
    void loadQuote();
  }
  if (target.name === 'consent') appState.consent = target.checked;
  switch (target.dataset.control) {
    case 'allergy-status': {
      const values = form?.querySelector('[data-allergy-fields]');
      if (values) values.hidden = target.value !== 'specified';
      break;
    }
    case 'template': {
      const template = list(appState.catalog?.templates).find((item) => item.id === target.value);
      const draft = currentPatternDraft();
      appState.patternDraft = {...draft,templateId:target.value,cycle:template?.cycle ?? draft.cycle};
      render();
      el('pattern-form')?.querySelector('[name=templateId]')?.focus();
      break;
    }
    case 'cycle-kind': {
      const row = target.closest('[data-cycle-row]');
      const off = target.value === 'off';
      row.classList.toggle('is-off',off);
      const defaultTimes = {night:['19:00','07:00'],day:['07:00','19:00'],evening:['15:00','23:00']};
      for (const [index,input] of [...row.querySelectorAll('input[type=time]')].entries()) {
        input.disabled = off;
        input.required = !off;
        if (!off && !input.value) input.value = defaultTimes[target.value]?.[index] ?? '';
      }
      break;
    }
    case 'exception-kind': {
      const times = form.querySelector('[data-exception-times]');
      if (times) times.hidden = target.value === 'off' || target.value === 'default';
      break;
    }
    case 'area':
    case 'receive-mode':
    case 'pickup':
      updatePickupMode(form);
      if (target.dataset.control === 'pickup') form.querySelector('[data-control=pickup]')?.focus();
      break;
  }
}
function onClick(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const {action,id,index,orderAction} = button.dataset;
  switch(action) {
    case 'retry': void bootstrap(); break;
    case 'meal-detail': {
      const item = mealById(id);
      if (item) mealDetail(item);
      break;
    }
    case 'food-category': {
      if (appState.foodCategory === id) break;
      appState.foodCategory = id;
      el('component-menu').outerHTML = componentCatalog();
      el('component-menu').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      break;
    }
    case 'component-detail': {
      const item = foodById(id);
      if (item) componentDetail(item);
      break;
    }
    case 'design-detail': showDesignDetail(id); break;
    case 'exclude-food':
    case 'restore-food': void changeDesignPart(button,id,action); break;
    case 'meal-state-example': {
      const input = el('meal-state-input');
      const example = stateExamples[Number(id)];
      if (input && example) {
        input.value = example[1];
        input.focus();
      }
      break;
    }
    case 'photo-credits': showPhotoCredits(); break;
    case 'cycle-add':
    case 'cycle-remove': {
      const draft = currentPatternDraft();
      const next = action === 'cycle-add' ? [...draft.cycle,{kind:'off'}] : draft.cycle.filter((_,i) => i !== Number(index));
      if (!next.length || next.length > 30) return;
      appState.patternDraft = {...draft,cycle:next};
      render();
      const rows = el('pattern-form')?.querySelectorAll('[data-cycle-row]');
      rows?.[action === 'cycle-add' ? next.length - 1 : Math.min(Number(index),next.length - 1)]?.querySelector('select')?.focus();
      break;
    }
    case 'days': chooseScheduleDays(button,Number(id)); break;
    case 'shift-day': showShiftDay(id); break;
    case 'delivery-day': appState.selectedDate = id; render(); main.querySelector('[data-action=show-all]')?.focus({preventScroll:true}); break;
    case 'show-all': appState.selectedDate = ''; render(); break;
    case 'voice': showVoicePermission(); break;
    case 'dialog-close': modal.close(); break;
    case 'order-modal': void showOrderModal(id,orderAction,button); break;
    case 'sub-state': showSubscriptionState(id); break;
    case 'map-pin': {
      const form = button.closest('form');
      const field = form?.querySelector('[data-control=pickup]');
      if (field) { field.value = id; updatePickupMode(form); form.querySelector('[data-control=pickup]')?.focus({preventScroll:true}); }
      break;
    }
    case 'analytics-retry': void loadAnalytics(); break;
  }
}
document.addEventListener('submit',submit);
document.addEventListener('change',changeField);
document.addEventListener('error', event => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  if (image.hasAttribute('data-component-thumb')) { image.hidden = true; return; }
  if (!image.hasAttribute('data-food-photo')) return;
  const figure = image.closest('.food-asset');
  if (!figure || figure.hasAttribute('data-photo-missing')) return;
  figure.setAttribute('data-photo-missing', '');
  figure.querySelector('picture')?.remove();
  figure.querySelector('figcaption').textContent = '음식 사진을 불러오지 못했습니다';
}, true);
document.addEventListener('click',onClick);
document.addEventListener('input',(event) => {
  if (event.target.id === 'natural-input') appState.transcript = event.target.value;
});
window.addEventListener('hashchange',chooseRoute);
void bootstrap();
