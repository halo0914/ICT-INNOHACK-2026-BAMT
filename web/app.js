import { foodPhotos, heroPhoto, mealPhotoFor } from './food-images.js';
import { analyzeNlp } from './nlp-client.mjs';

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
const commonAllergens = ['달걀','우유','대두','밀','땅콩','견과류','새우','고등어'];
const stateExamples = [
  ['다이어트','요즘 다이어트를 하고 있어요.'],
  ['벌크업','벌크업 중이라 든든하게 먹고 싶어요.'],
  ['단백질','단백질은 충분히 챙기고 싶어요.'],
  ['맵지 않게','매운 음식은 빼주세요.'],
];
const nutrientRows = [['열량','kcal','kcal'],['단백질','protein','g'],['탄수화물','carbs','g'],['지방','fat','g'],['당류','sugar','g'],['나트륨','sodium','mg'],['식이섬유','fiber','g']];
const appState = {
  route: routeFromHash(), catalog: null, account: null, token:'', loading:true, error:'',
  days:30, selectedDate:'', patternDraft:null, planId:'', calendarMonth:'', calendar:null, calendarRequest:0,
  consent:false, recording:null, transcript:'', voiceMessage:'', voiceError:false,
  activeModal:null, pending:false, noticeTimeout:0, analytics:null, analyticsRequest:0, analyticsError:'', quote:null, quoteRequest:0, accountRequest:0,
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
// Korean particle by the final syllable: josa('사상구','은','는') → '사상구는' (V10 L1).
const josa = (word, withFinal, withoutFinal) => {
  const text = String(word ?? ''); const code = text.charCodeAt(text.length - 1) - 0xac00;
  return text + (code >= 0 && code <= 11171 && code % 28 ? withFinal : withoutFinal);
};
const dateAndClock = (value) => dateObj(value) ? `${dateLabel(value)} ${clockLabel(value)}` : '시간 미정';
// A locked delivery whose time no longer matches the saved shift (V10 H1).
const conflictNote = (order) => order.scheduleConflict ? notice(order.scheduleConflict.expectedAt
  ? `변경 마감된 배송이라 기존 시간 ${clockLabel(order.receiveAt)}에 도착해요. 바뀐 근무 기준으로는 ${clockLabel(order.scheduleConflict.expectedAt)}부터 받을 수 있어요.`
  : `변경 마감된 배송이라 기존 시간 ${clockLabel(order.receiveAt)}에 도착해요. ${order.scheduleConflict.reason ?? ''}`,'alert') : '';
const conflictWarning = (conflicts) => {
  const rows = conflicts.map(item => `${dateLabel(item.receiveAt)} ${phaseLabel(item.phase)}: 기존 배송 ${clockLabel(item.receiveAt)} · ${item.expectedAt ? '변경된 귀가 ' + clockLabel(item.expectedAt) : '바뀐 근무에서는 수령 일정 없음'} · 변경 마감`);
  return `근무표는 변경할 수 있지만, 이미 변경 마감된 배송 ${conflicts.length}건은 기존 시간에 도착할 예정이에요. ${rows.join(' / ')}. 그래도 저장하려면 저장을 한 번 더 눌러 주세요.`;
};
const dayKey = (value) => dateObj(value) ? kstISO.format(dateObj(value)) : '';
const tomorrow = (date) => new Date(Date.parse(date) + 86_400_000).toISOString().slice(0,10);
const phaseGroup = (value) => /^(before|pre|pre[-_]?shift|pre[-_]?work)$/i.test(value ?? '') ? 'before' : 'after';
const phaseLabel = (value) => phaseGroup(value) === 'before' ? '출근 전' : '퇴근 후';
const statusName = (status) => orderNames[status] ?? '확인 필요';
// Display rounding only (V10 L8): weights, kcal and mg as whole numbers, other nutrients to one decimal.
const amountLabel = (value, unit, key = '') => {
  const whole = key === 'weight' || unit === 'kcal' || unit === 'mg';
  return `${money.format(whole ? Math.round(value) : Math.round(value * 10) / 10)}${unit === 'g' && !key ? 'g' : ' ' + unit}`;
};
const priceLabel = (value) => Number.isFinite(value) ? `${money.format(value)}원` : '가격 확인 필요';
const deliveryTime = (value) => value?.receiveAt ?? value?.targetAt;
const receiveNotice = value => value?.lateSimulation ? ' · 심야 배송 시연' : '';
const account = () => appState.account ?? {};
const profile = () => account().profile ?? {};
const meals = () => list(appState.catalog?.meals);
const orders = () => list(account().orders);
const mealById = (id) => meals().find((m) => m.id === id);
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
  return [area?.name, receipt.mode === 'pickup' ? (pickup?.name || '직접 픽업') : (order.receipt?.deliveryAddress?.label || '맞춤 배송')].filter(Boolean).join(' · ');
};
const addressText = address => [address?.base,address?.detail].filter(Boolean).join(' ');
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
// One-time choice for external AI analysis. The choice stays in this browser; requests carry it as modelConsent.
const aiConsentKey = 'bamt.aiConsent';
function aiConsent() {
  try { return localStorage.getItem(aiConsentKey) ?? appState.aiConsent ?? ''; } catch { return appState.aiConsent ?? ''; }
}
function setAiConsent(value) {
  appState.aiConsent = value;
  try { localStorage.setItem(aiConsentKey, value); } catch { /* Choice stays for this page. */ }
}
const aiConsentBlock = (shift = false) => {
  if (!appState.catalog?.aiAvailable) return '';
  const [topic, object] = shift ? ['입력한 문장과 현재 근무 주기는','입력한 문장과 현재 근무 주기를'] : ['입력한 문장은','입력한 문장을'];
  const choice = aiConsent();
  if (choice === 'yes') return `<p class="hint ai-consent" data-shift="${shift}">${topic} AI 분석을 위해 외부 AI 서비스(Anthropic)로 전송돼요. ${statusControl('AI 분석 끄기','ai-consent','data-id="no"','plain')}</p>`;
  if (choice === 'no') return `<p class="hint ai-consent" data-shift="${shift}">기본 분석을 사용하고 있어요. ${statusControl('AI 분석 사용하기','ai-consent','data-id="yes"','plain')}</p>`;
  return `<div class="ai-consent" data-shift="${shift}" role="group" aria-label="AI 분석 사용 여부">
    <p class="hint">더 정확하게 이해하도록 ${object} 외부 AI 서비스(Anthropic)로 보내 분석할까요? 연락처나 주소로 보이는 문장은 보내지 않아요. 한 번만 선택하면 돼요.</p>
    <div class="food-chips">${statusControl('동의하고 AI 분석 사용','ai-consent','data-id="yes"','primary')}${statusControl('기본 분석만 사용','ai-consent','data-id="no"')}</div></div>`;
};
const aiFallbackNotice = 'AI 분석 연결이 원활하지 않아 기본 분석으로 처리했어요.';
const pageHead = (title, description) => `<header class="page-head"><h1>${escape(title)}</h1>${description ? `<p>${escape(description)}</p>` : ''}</header>`;
const navLinks = (mobile = false) => routes.map(([id,label,glyph]) => `<a href="#${id}" ${appState.route === id ? 'aria-current="page"' : ''}>${mobile ? icon(glyph) : ''}<span>${escape(label)}</span></a>`).join('');
const wordmark = () => '<a class="brand" href="#home" aria-label="밤티 홈"><span class="brand-mark" aria-hidden="true">밤티<span>.</span></span><span class="brand-latin" aria-hidden="true">BAMT</span></a>';

function renderChrome() {
  el('site-header').innerHTML = `<div class="shell header-inner">${wordmark()}<nav class="top-nav" aria-label="주 메뉴">${navLinks()}</nav>
    <a class="button button--primary button--small header-cta" href="#${isSubscribed() ? 'deliveries' : 'shifts'}">${isSubscribed() ? '다음 배송' : '배송 준비하기'} ${icon('arrow')}</a></div>`;
  el('mobile-nav').innerHTML = navLinks(true);
  el('site-footer').innerHTML = `<div class="shell footer-inner">${wordmark()}<p>체험 서비스 · 실제 결제와 배송은 없어요.</p><a class="text-link" href="#analytics">배송 분석 (합성 주문 실험)</a>${statusControl('사진 출처', 'photo-credits', '', 'plain')}</div>`;
}

function foodFigure(photo, surface) {
  const hero = surface === 'hero';
  const large = surface === 'detail';
  const classes = hero ? 'hero-photo' : 'meal-photo' + (large ? ' meal-photo--large' : '');
  if (!photo?.large) return `<figure class="food-asset ${classes}" data-photo-missing><figcaption class="photo-note">사진 준비 중</figcaption></figure>`;
  const { small, large: wide } = photo;
  const source = hero && small.path !== wide.path ? `<source media="(max-width: 760px)" srcset="${escape(small.path)}" width="${small.width}" height="${small.height}">` : '';
  const sizes = large ? '(max-width: 670px) 90vw, 590px' : '(max-width: 460px) 91vw, (max-width: 760px) 46vw, 375px';
  const imageSet = hero || small.path === wide.path ? '' : ` srcset="${escape(small.path)} ${small.width}w, ${escape(wide.path)} ${wide.width}w" sizes="${sizes}"`;
  return `<figure class="food-asset ${classes}" data-food-id="${escape(photo.id)}">
    <picture class="food-visual">${source}<img data-food-photo src="${escape(hero || large ? wide.path : small.path)}"${imageSet} width="${wide.width}" height="${wide.height}" alt="${escape(photo.alt)}" decoding="async" ${hero ? 'fetchpriority="high"' : large ? 'loading="eager"' : 'loading="lazy"'}></picture>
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
    return `<li><strong>${escape(photo.name)}</strong><p>${escape(photo.sourceTitle)} · ${escape(photo.author)}</p><p>${source ? out(source, photo.platform + ' 원본') : escape(photo.platform)} · ${license ? out(license, photo.license) : escape(photo.license)}</p><p>${escape(photo.kind === 'generated' ? 'AI로 생성한 메뉴 연출 이미지입니다.' : '실제 음식 참고 사진입니다.')}</p></li>`;
  });
  openModal('음식 사진 출처', `<ul class="photo-credits">${credits.join('')}</ul>
    <a class="text-link" href="/assets/fonts/NanumSquare-OFL.txt">나눔스퀘어 글꼴 라이선스</a>`, {type:'credits'});
}
function menuCard(meal) {
  return `<article class="meal-card menu-card" data-menu-id="${escape(meal.id)}">
    ${mealFigure(meal)}
    <div class="meal-body">
      <h3>${escape(meal.name)}</h3>
      <p>${escape(meal.description ?? '')}</p>
      <div class="menu-card-bottom">
        ${Number.isFinite(meal.price) ? `<strong class="menu-price" aria-label="메뉴 예시 참고 가격 ${escape(priceLabel(meal.price))}"><small>참고 가격</small> ${escape(priceLabel(meal.price))}</strong>` : ''}
        ${statusControl('자세히 보기','meal-detail',`data-id="${escape(meal.id)}" aria-label="${escape(meal.name)} 자세히 보기"`,'plain')}
      </div>
    </div></article>`;
}
function menuCatalog() {
  const catalog = meals();
  return `<section id="menu" class="home-section" aria-labelledby="menu-title">
    <header class="section-heading"><h2 id="menu-title">메뉴 예시</h2></header>
    <p class="hint">구성 예시와 참고 가격이에요. 실제 도시락은 내 근무·식단 조건과 알레르기에 맞춰 ${escape(list(appState.catalog?.foods).length || '등록된')}가지 음식으로 구성되고, 구독료로 결제돼요.</p>
    ${catalog.length ? `<div class="meal-grid">${catalog.map(menuCard).join('')}</div>`
      : empty('메뉴를 불러오지 못했어요', '잠시 후 다시 시도해 주세요.', statusControl('다시 연결','retry'))}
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
  const nutrition = order.design?.totals ?? mealById(order.mealId)?.nutrition;
  const numbers = [
    Number.isFinite(nutrition?.kcal) && amountLabel(nutrition.kcal,'kcal'),
    Number.isFinite(nutrition?.protein) && `단백질 ${amountLabel(nutrition.protein,'g','protein')}`,
  ].filter(Boolean).join(' · ');
  const reason = typeof order.reason === 'string' ? order.reason : order.reason?.message;
  return `<div class="weekly-receipt">
    <div class="weekly-time">${deliveryTime(order) ? `<time datetime="${escape(deliveryTime(order))}">${escape(clockLabel(deliveryTime(order)))}</time>` : ''}
      <span>${escape((order.preview ? '미확정' : statusName(order.status)) + receiveNotice(order))}</span></div>
    ${title ? `<strong>${escape(title)}</strong>` : (!past && order.status === 'unavailable' && reason ? `<p class="hint">${escape(reason)}</p>` : '')}
    ${order.mealSafetyNote ? notice(order.mealSafetyNote,'alert') : ''}${conflictNote(order)}
    ${parts.length && !past ? `<p class="weekly-components">${escape(partsText)}</p>` : ''}
    ${title && numbers && !past ? `<p class="weekly-nutrition">${escape(numbers)}</p>` : ''}
    ${order.design ? designTrigger(order) : (saved && order.mealId ? statusControl('자세히 보기','meal-detail',`data-id="${escape(order.mealId)}"`,'plain') : '')}
  </div>`;
}

function mealPlanNotice(view) {
  const summary = view.mealPlanSummary;
  if (!summary) return '';
  if (summary.status === 'paused') return '구독 일시정지 중이에요. 예정 배송 식단은 구독을 재개하면 확인할 수 있어요.';
  if (summary.status === 'locked') return '이번 주는 마감된 주문만 있어요. 새 조건은 변경 가능한 다음 식단에 적용돼요.';
  if (summary.status === 'unavailable') return '이번 주에 식단을 구성할 수 있는 배송이 없어요. 수령 시간과 식단 조건을 확인해 주세요.';
  if (summary.status === 'no_schedule') return '이번 주에 배송 일정이 없어요. 근무표와 수령 시간을 확인해 주세요.';
  if (summary.status === 'unchanged') return '이번 주에는 같은 조합이 선택됐어요.';
  return '';
}

function weeklyMeals({showAction = true} = {}) {
  const days = weekly();
  const design = profile().mealDesign;
  const feedback = design && mealPlanNotice(account());
  return `<section id="weekly-meals" class="home-section" aria-labelledby="weekly-title">
    <header class="section-heading weekly-heading">
      <h2 id="weekly-title" tabindex="-1">앞으로 일주일 식단</h2>
      ${showAction ? link(design ? '식단 요청 변경' : '내 식단 구성하기', 'meals', 'outline') : ''}
    </header>
    ${feedback ? `<p class="hint weekly-feedback">${escape(feedback)}</p>` : ''}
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
        <div class="hero-eyebrow">${icon('sunrise')} ${escape(active ? '나의 밤티 수령' : '야간·교대근무자를 위한 완조리 도시락')}</div>
        ${active && next ? `<h1><span>${escape(dateLabel(deliveryTime(next)))}</span><span>${escape(clockLabel(deliveryTime(next)))} 수령</span></h1>
          <p>${escape(orderMealTitle(next))} · ${escape(receiptLabel(next) + receiveNotice(next))}</p>${link('다음 배송 확인', 'deliveries', 'light')}` :
          `<h1><span>당신의 퇴근 시간에</span><span>맞춘 한 끼.</span></h1>${link('내 식단 구성하기', 'meals', 'light')}`}
      </div>
      ${foodFigure(heroPhoto, 'hero')}
    </section>
    ${weeklyMeals()}
    ${menuCatalog()}
  </div>`;
}

const overnight = (start, end) => Boolean(start && end && end <= start);

function cycleRow(entry, index, length, preview = false) {
  const row = entry ?? {};
  const rowName = `${index + 1}일차`;
  const kind = row.kind ?? 'off';
  return `<li class="cycle-row ${kind === 'off' ? 'is-off' : ''} ${preview ? 'cycle-row--preview' : ''}" data-cycle-row>
    <span class="cycle-label">${rowName}</span>
    <label class="field cycle-kind"><span>근무 구분</span>${select('cycleKind', Object.entries(shiftNames), kind, `aria-label="${rowName} 근무 구분" data-control="cycle-kind"`)}</label>
    <label class="field cycle-time"><span>출근 시간</span>${textField('cycleStart', row.start ?? '', `type="time" aria-label="${rowName} 출근 시간" ${kind === 'off' ? 'disabled' : 'required'}`)}</label>
    <label class="field cycle-time"><span>퇴근 시간 <small data-next-day ${overnight(row.start,row.end) ? '' : 'hidden'}>다음 날</small></span>${textField('cycleEnd', row.end ?? '', `type="time" aria-label="${rowName} 퇴근 시간" ${kind === 'off' ? 'disabled' : 'required'}`)}</label>
    ${preview ? '' : statusControl(icon('close'), 'cycle-remove', `data-index="${index}" aria-label="${rowName} 삭제" ${length <= 1 ? 'disabled' : ''}`, 'plain')}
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
  // The shift calendar shows each shift's own delivery on that shift; the delivery calendar files by arrival day.
  if (!deliveryOnly) for (const day of days.values()) day.arrivals = list(day.deliveries);
  const deliveries = deliveryOnly ? orders() : [];
  const boundary = tomorrow(valid.at(-1).workDate);
  for (const order of deliveries) {
    const receiveDay = dayKey(deliveryTime(order));
    if (deliveryOnly && receiveDay === boundary && !days.has(boundary)) days.set(boundary,{workDate:boundary,kind:'off',arrivals:[]});
    const day = days.get(receiveDay);
    if (day) day.arrivals.push(order);
  }
  const pad = dateObj(valid[0].workDate).getUTCDay();
  const today = dayKey(new Date());
  const overrides = account()?.pattern?.overrides ?? {};
  const cells = [...days.values()].map((row) => {
    const status = row.arrivals.some((order) => completeStatuses.includes(order.status)) ? 'complete' :
      row.arrivals.some((order) => deliveryTime(order) && !cancelStatuses.includes(order.status)) ? 'delivery' :
      row.arrivals.some((order) => cancelStatuses.includes(order.status)) ? 'cancel' : '';
    const shift = row.beforeStart ? '미설정' : shiftNames[row.kind] ?? '휴무';
    // A day changed from the repeating cycle shows its own times (V10 M4).
    const changed = Object.hasOwn(overrides, row.workDate);
    const times = changed && row.kind !== 'off' && row.startAt && row.endAt ? `${clockLabel(row.startAt)}–${clockLabel(row.endAt)}` : '';
    // Work and delivery are shown together so a delivery never hides the shift (V10 L10).
    const arrival = row.arrivals.filter((order) => deliveryTime(order) && !cancelStatuses.includes(order.status))
      .sort((a,b) => Date.parse(deliveryTime(a)) - Date.parse(deliveryTime(b)))[0];
    const nextMorning = arrival && dayKey(deliveryTime(arrival)) !== row.workDate ? '다음 날 ' : '';
    const deliveryText = status === 'complete' ? '수령 완료' : arrival ? `배송 ${clockLabel(deliveryTime(arrival))}` : status === 'cancel' ? '배송 취소' : '';
    const deliveryLabel = deliveryText && nextMorning ? deliveryText.replace('배송 ', '배송 ' + nextMorning) : deliveryText;
    const yearMonthDay = row.workDate.slice(8,10);
    const style = deliveryOnly && status ? status : row.beforeStart ? 'unset' : row.kind;
    const pressed = row.workDate === appState.selectedDate;
    const nextDay = row.endAt && dayKey(row.endAt) !== row.workDate;
    const nextLabel = nextDay ? ' · 다음 날 퇴근' : '';
    const label = [shift + (changed ? ' · 변경' : ''), times, deliveryLabel].filter(Boolean).join(' · ');
    const content = `<b>${escape(Number(yearMonthDay))}</b><small>${escape(shift)}${changed ? '<span class="cal-changed" aria-hidden="true">*</span>' : ''}</small>`
      + (times ? `<small class="cal-times">${escape(times)}</small>` : '')
      + (deliveryText ? `<small class="cal-delivery">${escape(deliveryText)}</small>` : '');
    return `<button type="button" class="cal-cell cal-cell--${escape(style)}${changed ? ' cal-cell--changed' : ''}" data-action="${deliveryOnly ? 'delivery-day' : 'shift-day'}" data-id="${escape(row.workDate)}" aria-label="${escape(dateLabel(row.workDate) + ' ' + label + nextLabel)} 상세" ${row.workDate === today ? 'aria-current="date"' : ''} aria-pressed="${pressed}">${content}</button>`;
  });
  return `<div class="calendar" aria-label="${deliveryOnly ? '배송' : '근무'} 캘린더">
    ${weekDays.map((day) => `<span class="weekday">${day}</span>`).join('')}
    ${Array.from({length:pad}, () => '<span class="cal-cell" aria-hidden="true"></span>').join('')}${cells.join('')}</div>`;
}
const currentMonth = () => dayKey(new Date()).slice(0,7);
function adjacentMonth(month, step) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + step);
  return date.toISOString().slice(0,7);
}
function shiftCalendarBody() {
  const month = appState.calendarMonth || currentMonth();
  const calendar = appState.calendar?.month === month ? appState.calendar : null;
  const [year, monthNumber] = month.split('-').map(Number);
  return `<div class="calendar-heading">
    ${statusControl('‹','calendar-prev','aria-label="이전 달"','plain')}
    <h3 data-calendar-month aria-live="polite">${year}년 ${monthNumber}월</h3>
    ${statusControl('›','calendar-next','aria-label="다음 달"','plain')}
  </div>
  <div class="cal-labels"><span style="--swatch:#ece4f2">야간</span><span style="--swatch:#e9eee0">주간·오후</span><span style="--swatch:#fffcf6">휴무</span></div>
  <div data-calendar-dates>${shiftCalendarDates(calendar)}</div>`;
}
function shiftCalendarDates(calendar) {
  if (!calendar) return '<p class="hint" role="status">근무 일정을 불러오고 있어요.</p>';
  if (calendar.error) return `${notice(calendar.error,'alert')}${statusControl('다시 불러오기','calendar-retry')}`;
  return calendarCells(calendar.rows);
}
function shiftCalendar() {
  return `<section class="panel flow" aria-label="근무 일정 미리보기">
    <h2>예정 근무</h2>
    <div class="flow" data-shift-calendar>${shiftCalendarBody()}</div>
  </section>`;
}
function shiftsView() {
  const saved = account().pattern ?? {};
  const draft = appState.patternDraft ?? saved;
  const templates = list(appState.catalog?.templates);
  const cycle = list(draft.cycle).length ? list(draft.cycle) : [{kind:'night',start:'19:00',end:'07:00'}];
  return `<div class="shell page">${pageHead('교대근무표')}
    <div class="content-grid">
      <div class="flow">
        <section class="panel panel--accent">
          <h2>말하거나 글로 입력</h2>
          <form id="parse-form" class="form-grid">
            ${field('근무 일정', `<textarea name="text" id="natural-input" rows="2" maxlength="350" placeholder="야간 4일 근무하고 2일 쉬어요.">${escape(appState.transcript)}</textarea>`)}
            <p id="voice-status" class="${appState.voiceError ? 'inline-error' : 'hint'}" role="status">${escape(appState.voiceMessage || voiceUnavailable())}</p>
            ${aiConsentBlock(true)}
            ${errorField()}
            <div class="shift-tools">${voiceControl()} <button type="submit" class="button button--primary button--small">근무표 미리보기</button></div>
          </form>
        </section>
        <section class="panel">
          <h2>근무 주기</h2>
          <form id="pattern-form" class="form-grid">
            <p class="hint">근무 유형은 대표 예시예요. 사업장마다 다르니 아래에서 근무일·휴무일과 시간을 확인하고 바꿔 주세요. 심야 출근도 시간을 직접 넣으면 돼요.</p>
            <p class="hint">근무가 바뀌면 변경 마감 전 배송만 새 시간으로 옮겨져요. 마감된 배송은 기존 시간에 도착해요.</p>
            <div class="form-grid form-grid--two">
              ${field('근무 유형', select('templateId', templates.length ? templates.map((t) => [t.id,t.name]) : [['custom','직접 설정']], draft.templateId, 'data-control="template"'))}
              ${field('시작일', textField('startDate', draft.startDate || kstISO.format(new Date()), 'type="date" required'))}
            </div>
            <ol class="cycle-list">${cycle.map((row,index) => cycleRow(row,index,cycle.length)).join('')}</ol>
            <div>${statusControl(`${icon('plus')} 주기에 하루 추가`, 'cycle-add', cycle.length >= 30 ? 'disabled' : '', 'plain')}</div>
            ${errorField()}
            <div class="form-actions"><button class="button button--primary" type="submit">근무표 저장</button></div>
          </form>
        </section>
      </div>
      <div class="flow">${shiftCalendar()}
        <a class="text-link" href="#subscription">수령 설정 ${icon('chevron')}</a>
      </div>
    </div></div>`;
}

function ingredientChips(name, values, selected = []) {
  return values.map(value => `<label class="food-chip"><input type="checkbox" name="${name}" value="${escape(value)}" ${selected.includes(value) ? 'checked' : ''}><span>${escape(value)}</span></label>`).join('');
}
function allergyFields(preferences = profile().preferences ?? {}) {
  const allergens = list(preferences.allergens).map(htmlLabel).filter(Boolean);
  const allergyStatus = preferences.allergyStatus ?? (allergens.length ? 'specified' : 'unset');
  const custom = allergens.filter(item => !commonAllergens.includes(item)).join(', ');
  return `<fieldset class="fieldset design-field">
      <legend>알레르기 유발 식재료</legend>
      <div class="food-chips">
        ${[['unset','아직 설정 안 함'],['none','없음'],['specified','있음']].map(([id,label]) => `<label class="food-chip"><input type="radio" name="allergyStatus" value="${id}" data-control="allergy-status" ${allergyStatus === id ? 'checked' : ''}><span>${label}</span></label>`).join('')}
      </div>
      <div class="flow allergy-fields" data-allergy-fields ${allergyStatus === 'specified' ? '' : 'hidden'}>
        <div class="food-chips" role="group" aria-label="알레르기 식재료 선택">${ingredientChips('allergens',commonAllergens,allergens)}</div>
        ${field('직접 입력',textField('allergenCustom',custom,'placeholder="예: 메밀, 참깨" maxlength="180"'),'쉼표로 나눠 여러 재료를 입력할 수 있어요.')}
      </div>
      ${allergyStatus === 'specified' ? '<p class="hint">제조 과정의 교차접촉 여부는 미확인입니다.</p>' : ''}
    </fieldset>`;
}
function nutritionComparison(nutrition) {
  const before = nutrition?.before;
  const after = nutrition?.after;
  if (!after?.count) return '';
  const reliable = [...nutrientRows.slice(0,3),['식사 중량','weight','g']]
    .filter(([,key]) => Number.isFinite(after[key]));
  if (!reliable.length) return '';
  const differentCount = before?.count && before.count !== after.count;
  const number = (value, unit, key) => amountLabel(value, unit, key);
  return `<div data-nutrition-summary>
    <p class="hint">배송 예정 ${before?.count && !differentCount ? '식단 변경 전후' : '현재 식단'} · 한 끼 평균 참고값${differentCount ? ` · 현재 ${escape(after.count)}건` : ''}</p>
    <dl class="nutrition-grid meal-comparison">${reliable.map(([label,key,unit]) => `<div><dt>평균 ${label}</dt>
      <dd>${!differentCount && Number.isFinite(before?.[key]) ? `<small aria-label="변경 전">${escape(number(before[key],unit,key))} →</small>` : ''}<strong aria-label="현재">${escape(number(after[key],unit,key))}</strong></dd>
    </div>`).join('')}</dl>
  </div>`;
}
function mealApplication() {
  const summary = account().mealPlanSummary;
  const applied = summary?.applied;
  const feedback = profile().mealDesign && mealPlanNotice(account());
  if (!applied && !feedback) return '';
  const headings = {diet:'다이어트',bulk:'벌크업',light:'가벼운',protein:'고단백',mild:'담백한'};
  const title = applied && headings[applied.goal];
  const tags = applied ? [...new Set([
    applied.energy === 'low' && '열량 조절',
    applied.portion === 'large' && '식사량 증가',
    applied.portion === 'small' && '식사량 조절',
    applied.carbs === 'high' && '탄수화물 강화',
    applied.protein === 'high' && '고단백',
    applied.spice === 'mild' && '매운 음식 제외',
    applied.avoidFried && '튀김 제외',
    ...list(applied.avoidIngredients).map(value => value + ' 제외'),
  ].filter(Boolean))] : [];
  const source = {anthropic:'AI 분석으로 적용했어요',claude:'AI 분석으로 적용했어요',hybrid:'기본 분석으로 적용했어요',local:'기본 분석으로 적용했어요'}[applied?.provider];
  return `<section id="meal-application" class="panel meal-application" aria-labelledby="meal-application-title">
    <h2 id="meal-application-title" tabindex="-1">${applied ? `${title ? escape(title) + ' ' : ''}맞춤 식단이 적용됐어요` : '식단 적용 상태'}</h2>
    ${source ? `<p class="hint">${escape(source)}</p>` : ''}
    ${tags.length ? `<ul class="application-tags" aria-label="적용된 식단 조건">${tags.map(tag => `<li>${escape(tag)}</li>`).join('')}</ul>` : ''}
    ${feedback ? `<p class="hint">${escape(feedback)}</p>` : ''}
    ${applied && summary.unavailable > 0 ? `<p class="hint">일정 ${escape(summary.unavailable)}건은 배송 또는 식단 조건을 확인해 주세요.</p>` : ''}
    ${applied ? nutritionComparison(summary.nutrition) : ''}
  </section>`;
}
function mealsView() {
  return `<div class="shell page">${pageHead('나에게 맞는 식단')}
    <section class="panel design-panel">
      <form id="meal-design-form" class="form-grid">
        <div class="design-field">
          ${field('어떤 식단을 원하시나요?',`<textarea id="meal-state-input" name="stateText" rows="4" maxlength="350" aria-describedby="meal-state-hint" placeholder="다이어트 중인데 단백질은 충분히 챙기고 싶어요."></textarea>`)}
          <div class="food-chips" role="group" aria-label="식단 요청 예시">${stateExamples.map(([label],index) => statusControl(label,'meal-state-example',`data-id="${index}"`)).join('')}</div>
          <div class="shift-tools">${voiceControl()}</div>
          <p id="voice-status" class="hint" role="status">${escape(voiceUnavailable())}</p>
          <p class="hint" id="meal-state-hint">입력 문장은 저장하지 않아요. 이름, 주소, 연락처는 빼 주세요.</p>
          ${aiConsentBlock()}
        </div>
        ${allergyFields()}
        ${errorField()}
        <div class="form-actions">${profile().mealDesign ? statusControl('기본 식단으로', 'meal-state-reset', '', 'plain') : ''}<button class="button button--primary" type="submit" ${appState.account ? '' : 'disabled'}>내 식단 구성하기</button></div>
      </form>
      <p id="meal-stage" class="hint" role="status"></p>
    </section>
    ${mealApplication()}
    ${weeklyMeals({showAction:false})}
  </div>`;
}

const modeFields = (area, mode, selected) => {
  const options = list(area?.pickups);
  if (mode !== 'pickup') return '';
  if (!options.length) return notice('이 권역에 등록된 픽업 후보지가 없어요. 맞춤 배송을 선택해 주세요.', 'alert');
  const pick = options.find(item => item.id === selected);
  const discount = appState.catalog?.pickupDiscount;
  return `${field('픽업 후보지', select('pickupId', [['','후보지 선택'],...options.map((item) => [item.id,item.name])], selected, 'required data-control="pickup"'))}
    ${discount > 0 ? `<p class="hint">직접 픽업을 선택하면 월 구독료에서 ${escape(priceLabel(discount))}을 할인해요. 수령할 때마다가 아니라 한 달에 한 번 적용돼요.</p>` : ''}
    ${pick ? pickupDetails(area, pick) : ''}`;
};
function pickupDetails(area, pickup) {
  const [lat, lon] = Array.isArray(pickup.coordinate) ? pickup.coordinate : [];
  const mapped = Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180;
  const external = `https://map.kakao.com/link/map/${encodeURIComponent(pickup.name)},${lat},${lon}`;
  const isSaved = profile().mode === 'pickup' && profile().areaId === area.id && profile().pickupId === pickup.id;
  const next = isSaved && firstQuoteDelivery();
  return `<div class="pickup-details">
    <h3>${escape(pickup.name)} <small class="hint">시연용 픽업 후보지</small></h3>
    <dl class="meta-list">
      <div><dt>위치 참고 주소</dt><dd>${escape(pickup.address || '도로명 주소 확인 중')}</dd></div>
      <div><dt>시연 수령 시간</dt><dd>${escape(windowLabel(pickup.window))}</dd></div>
      <div><dt>첫 수령 예정</dt><dd data-pickup-receive ${isSaved ? 'data-saved' : ''}>${next ? escape(dateAndClock(deliveryTime(next))) : (isSaved ? '수령 일정 확인 중' : '수령 설정을 저장해 주세요')}</dd></div>
    </dl>
    ${mapped ? `<a class="pickup-map-link" href="${escape(external)}" target="_blank" rel="noopener noreferrer">
      ${icon('pin')}<span><strong>카카오맵에서 위치 확인</strong><small>공개 정류장 좌표 · ${lat.toFixed(6)}, ${lon.toFixed(6)}</small></span>${icon('chevron')}
    </a>` : '<p class="hint">이 후보지의 지도 위치를 확인할 수 없어요.</p>'}
    <p class="hint">${escape(pickup.instructions || '시연용 픽업 후보지예요. 실제 제휴와 냉장 보관 설비는 확인되지 않았어요.')}</p>
  </div>`;
}
function windowLabel(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length === 2) return value.join(' ~ ');
  if (value?.start && value?.end) return `${value.start} ~ ${value.end}`;
  return '운영 시간 미확인';
}
// The notice follows the chosen receiving method (V10 L3).
function areaFeedback(area, mode = profile().mode) {
  if (!area) return notice('생활권을 선택해 주세요.');
  if (!supportedArea(area)) return notice(`${josa(area.name,'은','는')} 현재 배송 시범 권역 밖이에요.`, 'alert');
  if (mode === 'pickup') return notice(`${area.name} 직접 픽업 시연 가능 · 수령 시간은 픽업 후보지마다 달라요. 아래에서 후보지를 확인해 주세요.`, 'success');
  return notice(`${area.name} 맞춤 배송 시연 가능 · 퇴근 수령 ${windowLabel(area.window)}${area.preWindow ? ` · 출근 수령 ${windowLabel(area.preWindow)}` : ''}`, 'success');
}
function profileFields() {
  const p = profile();
  const area = profileArea();
  const mode = p.mode === 'pickup' ? 'pickup' : 'home';
  const address = p.deliveryAddress;
  return `<div class="form-grid form-grid--two">
    ${field('거주 생활권', select('areaId', [['','선택해 주세요'],...areas().map((a) => [a.id,a.name])], p.areaId, 'required data-control="area"'))}
    ${field('수령 방법', select('mode', [['home','맞춤 배송'],['pickup','직접 픽업']],mode, 'data-control="receive-mode"'))}
  </div>
  <div data-area-feedback>${areaFeedback(area, mode)}</div>
  <fieldset class="fieldset address-fields" data-address-fields ${mode === 'pickup' ? 'hidden disabled' : ''}>
    <legend>배송지</legend>
    <p class="hint">시연 중에는 가상 주소나 공개 장소를 사용해 주세요.</p>
    <div class="form-grid">
      ${field('배송지 명칭',textField('addressLabel',address?.label,'maxlength="24" placeholder="집 또는 직장" autocomplete="off"'))}
      ${field('기본 주소',textField('addressBase',address?.base,'maxlength="120" autocomplete="address-line1"'))}
      ${field('상세 주소',textField('addressDetail',address?.detail,'maxlength="120" autocomplete="address-line2"'))}
      ${field('배송 요청사항',`<textarea name="addressInstructions" rows="2" maxlength="240">${escape(address?.instructions)}</textarea>`)}
    </div>
  </fieldset>
  <div class="form-grid" data-pickup-fields>${modeFields(area, mode, p.pickupId)}</div>
  <div class="form-grid form-grid--three">
    ${field('퇴근 후 통근', textField('commuteMinutes',p.commuteMinutes ?? 30,'type="number" min="0" max="180" required inputmode="numeric"'),'분 단위')}
    ${field('희망 수령시간 이후', textField('receiveAfter',p.receiveAfter,'type="time"'),'선택 · 한국 시간')}
    ${field('예정 수면시간', textField('sleepAt',p.sleepAt,'type="time"'),'선택 · 한국 시간')}
  </div>
  `;
}
function selectedPlan() { return appState.planId || subscription()?.planId || plans()[0]?.id || ''; }
function firstQuoteDelivery() {
  return list(appState.quote?.schedule).flatMap(row => list(row.deliveries))
    .filter(row => deliveryTime(row) && row.status !== 'unavailable')
    .sort((left,right) => Date.parse(deliveryTime(left)) - Date.parse(deliveryTime(right)))[0];
}
function quotePreview() {
  const plan = selectedPlan();
  if (appState.quote?.planId !== plan) return '<p class="hint" role="status">선택한 상품의 수령 횟수를 계산하고 있어요.</p>';
  if (appState.quote.error) return notice(appState.quote.error);
  const schedule = list(appState.quote.schedule);
  const choices = schedule.flatMap((row) => list(row.deliveries));
  const postCount = choices.filter((row) => phaseGroup(row.phase) === 'after' && deliveryTime(row) && row.status !== 'unavailable').length;
  const preCount = choices.filter((row) => phaseGroup(row.phase) === 'before' && deliveryTime(row) && row.status !== 'unavailable').length;
  const next = firstQuoteDelivery();
  const formatted = next ? dateAndClock(deliveryTime(next)) + receiveNotice(next) : '확인 필요';
  const pricing = appState.quote.blocked ? null : appState.quote.pricing;
  return `${appState.quote.blocked ? notice(appState.quote.blocked.message) : ''}<dl class="meta-list">
    <div><dt>예정 근무</dt><dd>${escape(schedule.filter((r) => !r.carryover && r.kind !== 'off').length)}일 / ${escape(appState.days)}일</dd></div>
    <div><dt>퇴근 후 수령 가능</dt><dd>${escape(postCount)}회</dd></div>
    ${plan === 'both' ? `<div><dt>출근 전 수령 가능</dt><dd>${escape(preCount)}회</dd></div>` : ''}
    <div><dt>첫 수령 후보</dt><dd>${escape(formatted)}</dd></div>
    ${pricing?.pickupDiscount > 0 ? `<div><dt>직접 픽업 할인 (월 1회)</dt><dd>−${escape(priceLabel(pricing.pickupDiscount))}</dd></div>` : ''}
    ${Number.isFinite(pricing?.amount) ? `<div data-quote-total><dt>모의 결제 금액 (월)</dt><dd>${escape(priceLabel(pricing.amount))}</dd></div>` : ''}
    ${pricing && Number.isFinite(appState.quote.perReceipt) ? `<div><dt>수령 1회당 구독 단가</dt><dd>약 ${escape(priceLabel(appState.quote.perReceipt))}</dd></div>` : ''}
  </dl>${Number.isFinite(pricing?.amount) ? `<p class="hint">시연용 구독 가격이에요. 월 구독료는 수령 횟수와 관계없이 같고, 회당 단가는 월 구독료를 예정 수령 ${escape(appState.quote.planned)}회로 나눈 참고값이에요. 메뉴 예시의 참고 가격과는 달라요.</p>` : ''}`;
}
// Subscribing waits for a quote of the selected plan with at least one receivable delivery.
function subscribeBlocked() {
  const quote = appState.quote;
  return isSubscribed() || quote?.planId !== selectedPlan() || Boolean(quote.error || quote.blocked);
}
function subscriptionView() {
  const rows = plans();
  const selected = selectedPlan();
  const current = subscription();
  return `<div class="shell page">${pageHead('구독과 수령')}
    <div class="content-grid">
      <div class="flow"><section class="panel">
        <h2>수령 정보</h2>
        <form class="form-grid" id="receiving-form">${profileFields()}${errorField()}<div class="form-actions"><button class="button button--primary" type="submit">수령 설정 저장</button></div></form>
      </section>
      <section class="panel panel--quiet">
        <h2>배송권역과 공급망</h2>
        <div class="button-row"><a class="text-link" href="#analytics">권역·배송 시뮬레이션 ${icon('chevron')}</a></div>
      </section></div>
      <div class="flow">
        <section class="panel"><h2>수령 일정 미리보기</h2><div id="quote-preview">${quotePreview()}</div><a class="text-link" href="#shifts">근무표 확인 ${icon('chevron')}</a></section>
        <section class="panel panel--accent"><h2>구독 상품</h2>
          ${current && current.status !== 'cancelled' ? notice(`현재 ${subNames[current.status] ?? '이용 중'} · ${plans().find((p) => p.id === current.planId)?.name ?? '밤티 구독'}`, 'success') : ''}
          ${isSubscribed() && Number.isFinite(current?.amount) ? `<dl class="meta-list">
            <div><dt>기존 모의 결제</dt><dd>${escape(priceLabel(current.amount))}</dd></div>
            ${current.pickupDiscount > 0 ? `<div><dt>기존 픽업 할인</dt><dd>−${escape(priceLabel(current.pickupDiscount))}</dd></div>` : ''}
            ${Number.isFinite(current.nextPricing?.amount) && current.nextPricing.amount !== current.amount ? `<div><dt>다음 모의 결제 예상</dt><dd>${escape(priceLabel(current.nextPricing.amount))}</dd></div>` : ''}
          </dl>` : ''}
          ${rows.length ? `<form id="subscription-form" class="form-grid">
            <fieldset class="fieldset"><legend class="sr-only">구독 상품</legend><div class="plan-list">
              ${rows.map((plan) => `<label class="plan"><input type="radio" name="planId" value="${escape(plan.id)}" ${plan.id === selected ? 'checked' : ''} required><span><strong>${escape(plan.name)}</strong><small class="hint">${list(plan.phases).map(phaseLabel).map(escape).join(' · ')}</small></span><strong class="price">월 ${escape(priceLabel(plan.price))}</strong></label>`).join('')}
            </div></fieldset>
            <label class="checkbox-row"><input name="consent" type="checkbox" required ${appState.consent ? 'checked' : ''}><span>모의 결제이며 실제 요금이 청구되지 않습니다.</span></label>
            ${errorField()}<div class="form-actions"><button class="button button--primary" type="submit" ${subscribeBlocked() ? 'disabled' : ''}>모의 결제로 구독하기</button></div>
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
  const receipt = receiptOf(order);
  const pickup = list(areaById(receipt.areaId)?.pickups).find(item => item.id === receipt.pickupId);
  const address = order.receipt?.deliveryAddress;
  const location = receipt.mode === 'pickup' ? pickup?.address : addressText(address);
  return `<li class="del-row"><span class="del-mark">${escape(statusName(order.status))}</span>
    <div><h3>${escape(deliveryTime(order) ? orderMealTitle(order) : '수령 불가')}</h3>
      <p class="hint">${escape(phaseLabel(order.phase))} · ${escape(dateAndClock(deliveryTime(order)))} · ${escape(receiptLabel(order) + receiveNotice(order))}${order.cutoffAt ? ` · 변경 마감 ${escape(dateAndClock(order.cutoffAt))}` : ''}</p>
      ${location ? `<p class="hint" data-receipt-location>${escape(location)}</p>` : ''}
      ${receipt.mode !== 'pickup' && address?.instructions ? `<p class="hint">${escape(address.instructions)}</p>` : ''}
      ${reason ? `<p class="hint">${escape(reason)}</p>` : ''}
      ${order.mealSafetyNote ? notice(order.mealSafetyNote,'alert') : ''}${conflictNote(order)}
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
  return `<div class="shell page">${pageHead('내 배송')}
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
// Receipt counts for the current subscription and what skipping or pausing means for the fee (V10 M7).
// No settlement policy exists yet, so nothing beyond "the mock fee does not change" is promised.
function subscriptionCounts(s) {
  const since = Date.parse(s.startedAt ?? '') || 0;
  const mine = list(orders()).filter(order => !deliveryTime(order) || Date.parse(deliveryTime(order)) >= since);
  const count = statuses => mine.filter(order => statuses.includes(order.status)).length;
  const completed = count(completeStatuses), skipped = count(['skipped']), cancelled = count(['cancelled','canceled']);
  const remaining = count(['planned','locked','ready','confirmed','scheduled']);
  const paused = s.status === 'paused'
    ? notice('일시정지 중이에요. 변경 마감 전 배송은 멈췄고, 이미 마감된 배송은 예정대로 도착해요. 다시 받으려면 구독 재개를 눌러 주세요.') : '';
  return `<dl class="meta-list">
      <div><dt>수령 예정 전체</dt><dd>${escape(completed + remaining + skipped + cancelled)}회</dd></div>
      <div><dt>수령 완료</dt><dd>${escape(completed)}회</dd></div>
      <div><dt>남은 예정</dt><dd>${escape(remaining)}회</dd></div>
      <div><dt>건너뜀</dt><dd>${escape(skipped)}회</dd></div>
      <div><dt>취소</dt><dd>${escape(cancelled)}회</dd></div>
    </dl>${paused}
    <p class="hint">모의 구독이라 건너뛰거나 일시정지해도 구독료는 바뀌지 않아요. 이월·환불 같은 실제 정산 정책은 아직 정해지지 않았어요.</p>`;
}
function profileView() {
  const p = profile();
  const s = subscription();
  const plan = plans().find((entry) => entry.id === s?.planId);
  return `<div class="shell page">${pageHead('마이페이지')}
  <div class="content-grid"><div class="flow">
    <section class="panel"><h2>내 생활권</h2><dl class="meta-list"><div><dt>생활권</dt><dd>${escape(profileArea()?.name ?? '미등록')}</dd></div><div><dt>수령 방식</dt><dd>${p.mode === 'pickup' ? '직접 픽업' : '맞춤 배송'}</dd></div><div><dt>배송지</dt><dd>${p.deliveryAddress ? escape([p.deliveryAddress.label,addressText(p.deliveryAddress)].filter(Boolean).join(' · ')) : '미등록'}</dd></div><div><dt>통근 시간</dt><dd>${escape(p.commuteMinutes ?? 0)}분</dd></div><div><dt>수면 예정</dt><dd>${escape(p.sleepAt || '미등록')}</dd></div></dl><a class="text-link" href="#subscription">배송지와 수령 설정 수정 ${icon('chevron')}</a></section>
    <section class="panel"><h2>내 설정</h2><dl class="meta-list"><div><dt>근무 주기</dt><dd>${escape(list(account().pattern?.cycle).length)}일</dd></div></dl><div class="button-row"><a class="text-link" href="#shifts">근무표 수정 ${icon('chevron')}</a><a class="text-link" href="#meals">맞춤 식단 ${icon('chevron')}</a><a class="text-link" href="#analytics">배송 분석 ${icon('chevron')}</a></div></section>
  </div>
  <section class="panel panel--accent">
    <h2>구독 관리</h2>
    ${s ? `<dl class="meta-list"><div><dt>구독 상태</dt><dd>${escape(subNames[s.status] ?? '확인 필요')}</dd></div><div><dt>상품</dt><dd>${escape(plan?.name ?? '밤티 구독')}</dd></div><div><dt>구독료</dt><dd>${escape(priceLabel(s.amount ?? plan?.price))}</dd></div></dl>
    ${subscriptionCounts(s)}
    <div class="button-row">${s.status === 'active' ? statusControl('일시정지','sub-state','data-id="paused"') : ''}${s.status === 'paused' ? statusControl('구독 재개','sub-state','data-id="active"') : ''}${s.status !== 'cancelled' ? statusControl('구독 해지','sub-state','data-id="cancelled"','plain') : link('구독 상품 보기','subscription','outline')}</div>` : empty('구독한 상품이 없어요','수령 일정을 확인하고 모의 구독을 시작할 수 있어요.',link('구독 시작','subscription','outline'))}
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

function analyticsRegionDetails() {
  const info = appState.analytics;
  const region = info?.region;
  const candidates = list(region?.suppliers ?? region?.candidates ?? region?.supplierCandidates);
  const parks = list(region?.complexes ?? region?.industrialComplexes);
  return `${candidates.length ? `<h3>공개 데이터의 공급 후보</h3><ul>${candidates.map((item) => `<li>${escape(htmlLabel(item))}</li>`).join('')}</ul><p class="hint">공급 계약과 생산량은 확인되지 않았습니다.</p>` : '<p class="hint">이 생활권의 공개 공급 후보가 표시되지 않습니다.</p>'}
      ${parks.length ? `<h3>산업단지</h3><ul>${parks.map((item) => `<li>${escape(htmlLabel(item))}</li>`).join('')}</ul>` : ''}`;
}
function analyticsResults() {
  const info = appState.analytics;
  const route = info?.dispatch;
  const independent = route?.individualKm ?? route?.baselineKm;
  const combined = route?.consolidatedKm ?? route?.combinedKm ?? route?.optimizedKm;
  const groups = list(route?.groups ?? route?.clusters);
  const dist = (value) => Number.isFinite(value) ? `${value.toFixed(1)} km` : '미확인';
  return `${appState.analyticsError ? notice(appState.analyticsError,'alert') : ''}
      ${route ? `<dl class="meta-list"><div><dt>개별 배송</dt><dd>${escape(dist(independent))}</dd></div><div><dt>묶음 배송</dt><dd>${escape(dist(combined))}</dd></div><div><dt>예상 거리 차이</dt><dd>${Number.isFinite(route.reductionPercent) ? escape(route.reductionPercent) + '% 감소' : '미확인'}</dd></div><div><dt>동일 조건의 공동 배송 묶음</dt><dd>${escape(groups.length)}개</dd></div></dl>` : '<p class="hint">공동 배송 계산을 연결하고 있어요.</p>'}
      ${list(route?.demands).length ? `<h3>권역별 모의 수요</h3><ul>${list(route.demands).map((item) => `<li>${escape(item.name)} · ${escape(item.count)}건</li>`).join('')}</ul>` : ''}`;
}
function updateAnalyticsPanels() {
  const region = main.querySelector("[data-analytics-region]");
  const results = main.querySelector("[data-analytics-results]");
  if (region) region.innerHTML = analyticsRegionDetails();
  if (results) results.innerHTML = analyticsResults();
}
function analyticsView() {
  return `<div class="shell page">${pageHead('시범 권역 · 배송 분석','생활권 정보와 모의 주문을 사용하는 운영 검증 화면입니다.')}
    <div class="content-grid">
    <section class="panel flow"><h2>${escape(profileArea()?.name ?? '현재 생활권')}</h2>${areaFeedback(profileArea())}
      <div data-analytics-region>${analyticsRegionDetails()}</div>
      <a class="text-link" href="#subscription">수령 설정 ${icon('chevron')}</a>
    </section>
    <section class="panel flow"><h2>공동 배송 시뮬레이션</h2><p class="hint">실제 구독 주문이 아니라 합성 주문으로 계산한 직선거리 실험이에요. 실제 도로 거리, 배송 비용, 운행 시간 감소를 뜻하지 않아요.</p>
      <div data-analytics-results>${analyticsResults()}</div>
      <details><summary>모의 주문 직접 입력하기</summary><p class="hint">가상 좌표를 입력해 주세요.</p>${dispatchInputs()}</details>
      <div>${statusControl('기본값 다시 계산','analytics-retry')}</div>
    </section></div></div>`;
}

function mealDetail(meal) {
  const components = list(meal.ingredients).map(htmlLabel).filter(Boolean);
  const triggers = list(meal.allergens).map(htmlLabel).filter(Boolean);
  const facts = meal.nutrition ?? {};
  const rows = [['총중량','weight','g'],['열량','kcal','kcal'],['탄수화물','carbs','g'],['단백질','protein','g'],['지방','fat','g'],['당류','sugar','g'],['나트륨','sodium','mg']];
  const source = sourceName(meal.source);
  const url = userSafeLink(meal.nutritionReference?.url ?? meal.source?.url);
  const mine = list(profile().preferences?.allergens);
  const clash = mine.filter(item => triggers.includes(item) || components.some(part => part.includes(item)));
  const unsure = mine.length && !clash.length && (!triggers.length || meal.ingredientsComplete === false);
  const verified = rows.some(([,key]) => Number.isFinite(facts[key]));
  openModal(meal.name, `<div class="detail-stack">
    ${notice('메뉴 예시예요. 실제 도시락은 내 조건에 맞춰 구성돼서 이 메뉴와 다를 수 있어요.')}
    ${clash.length ? notice(`등록한 알레르기(${clash.join(', ')})와 겹치는 재료가 있어요.`,'alert') : unsure ? notice('원재료 정보가 확실하지 않아 등록한 알레르기와 겹치는지 확인이 필요해요.','alert') : ''}
    ${mealFigure(meal,true)}
    <p>${escape(meal.description ?? '')}</p>
    <dl class="meta-list">
      <div><dt>메뉴 예시 참고 가격</dt><dd>${escape(priceLabel(meal.price))}</dd></div>
      <div><dt>주요 재료</dt><dd>${escape(components.join(', ') || '확인 필요')}</dd></div>
      <div><dt>표시 대상 알레르기 유발 재료</dt><dd>${escape(triggers.join(', ') || '확인 필요')}</dd></div>
      <div><dt>보관</dt><dd>${escape(meal.storage ?? '확인 필요')}</dd></div>
      <div><dt>소비기한</dt><dd>${escape(meal.expiry ?? meal.shelfLife ?? '실물 확인 필요')}</dd></div>
      <div><dt class="heating-label">가열</dt><dd>${escape(meal.heating ?? '실물 안내 확인 필요')}</dd></div>
    </dl>
    <h3>공개 영양 참고값</h3>
    ${verified ? `<dl class="nutrition-grid">${rows.filter(([,key]) => Number.isFinite(facts[key])).map(([name,key,unit]) => `<div><dt>${escape(name)}</dt><dd>${escape(facts[key])} ${unit}</dd></div>`).join('')}</dl>` : '<p class="hint">확인된 영양정보가 없어 표시하지 않아요.</p>'}
    <p class="hint">${url ? `<a class="text-link" target="_blank" rel="noopener noreferrer" href="${escape(url)}">${escape(source)} ${icon('chevron')}</a>` : escape(source)}</p>
    <p class="hint">알레르기 교차접촉 여부는 미확인입니다.</p>
  </div>`,{type:'details'});
}
function nutrientSummary(nutrition, includeWeight = false) {
  const rows = includeWeight ? [...nutrientRows, ['총중량', 'weight', 'g']] : nutrientRows;
  return `<dl class="nutrition-grid meal-nutrition">
    ${rows.map(([label,key,unit]) => `<div><dt>${label}</dt><dd data-nutrient="${key}">${Number.isFinite(nutrition?.[key]) ? escape(amountLabel(nutrition[key],unit,key)) : '미확인'}</dd></div>`).join('')}
  </dl>`;
}
function removedNote(design, excluded) {
  const removed = list(design.parts).filter(part => excluded.has(part.foodId));
  if (!removed.length) return '';
  const grams = removed.reduce((sum, part) => sum + (Number(part.servingGrams) || 0), 0);
  const kcal = removed.every(part => Number.isFinite(part.nutrition?.kcal)) ? removed.reduce((sum, part) => sum + part.nutrition.kcal, 0) : null;
  return notice(`반찬 ${removed.length}개를 빼서 도시락이 줄었어요 (−${amountLabel(grams,'g','weight')}${kcal !== null ? `, −${amountLabel(kcal,'kcal')}` : ''}). 대체 반찬은 자동으로 넣지 않아요. 아래 영양 참고값은 뺀 뒤의 값이에요.`);
}
function findDesignOrder(id) {
  return orders().find(order => order.id === id) ?? weekly().flatMap(day => list(day.deliveries)).find(order => order.id === id);
}
function designDetailBody(order) {
  const design = order.design;
  const excluded = new Set(list(design.excludedIds));
  const saved = orders().some(item => item.id === order.id);
  const editable = saved && order.status === 'planned' && canEditOrder(order);
  return `<div class="detail-stack" data-design-content>
    <div><p class="hint">${escape(dateAndClock(deliveryTime(order)))} · ${escape(order.preview ? '미확정' : statusName(order.status))}</p>
      ${editable ? '<p class="hint">이 배송 건에만 적용됩니다.</p>' : ''}</div>
    ${order.mealSafetyNote ? notice(order.mealSafetyNote,'alert') : ''}${conflictNote(order)}
    <ul class="design-part-list" aria-label="배송 도시락 구성">${list(design.parts).map(part => {
      const wasExcluded = excluded.has(part.foodId);
      const removable = part.category === 'side' || (wasExcluded && part.category === 'soup');
      const label = wasExcluded ? '다시 담기' : '빼기';
      const sub = [foodCategories[part.category],Number.isFinite(part.servingGrams) ? amountLabel(part.servingGrams,'g','weight') : '',wasExcluded ? '제외됨' : ''].filter(Boolean).join(' · ');
      return `<li data-food-id="${escape(part.foodId)}" ${wasExcluded ? 'data-excluded' : ''}>
        <div><strong>${escape(part.name)}</strong><small>${escape(sub)}</small></div>
        ${editable && removable ? statusControl(label,wasExcluded ? 'restore-food' : 'exclude-food',`data-id="${escape(part.foodId)}" aria-label="${escape(part.name)} ${label}"`,'outline') : ''}
      </li>`;
    }).join('')}</ul>
    <p class="inline-error" data-design-error role="alert"></p>
    ${removedNote(design, excluded)}
    <h3>영양 참고값</h3>
    ${nutrientSummary(design.totals, true)}
    ${design.riskNote ? '<p class="hint">알레르기 교차접촉 여부는 미확인입니다.</p>' : ''}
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
    const response = await api(`/orders/${encodeURIComponent(context.id)}?days=${appState.days}`,{method:'PATCH',body:{action,foodId}});
    const updated = response.account ?? response;
    if (Array.isArray(updated.orders)) useAccount(updated);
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
  if (!Object.keys(found).length) throw Error(list(value.questions).join(' ') || '근무 일정을 찾지 못했어요. 근무일과 휴무일, 또는 시간을 넣어 주세요.');
  openModal('근무표 미리보기', `<form id="parse-modal" class="form-grid">
    ${value.note ? `<p class="hint">${escape(value.note)}</p>` : ''}
    ${(found.startDate || found.cycle) ? field('시작일',textField('startDate',found.startDate ?? stored.startDate,'type="date" required')) : ''}
    ${list(found.cycle).length ? `<ol class="cycle-list">${found.cycle.map((row,index) => cycleRow(row,index,found.cycle.length,true)).join('')}</ol>` : ''}
    ${Object.entries(found.overrides ?? {}).map(([date, override]) => `<label class="checkbox-row"><input name="keepOverride" type="checkbox" value="${escape(date)}" checked><span>${escape(dateLabel(date))} · ${escape(shiftNames[override?.kind] ?? '근무표 복원')}${override?.start ? ` ${escape(override.start)}–${escape(override.end)}` : ''}</span></label>`).join('')}
    ${errorField()}<div class="form-actions"><button class="button button--outline" type="button" data-action="dialog-close">취소</button><button class="button button--primary" type="submit">확인하고 저장</button></div>
  </form>`,{type:'parse',pattern:found});
}
function showShiftDay(date) {
  const row = list(appState.calendar?.rows).find((day) => day.workDate === date);
  if (!row) return;
  const kind = row.kind;
  const savedOverride = account().pattern?.overrides?.[date];
  const initial = {start:savedOverride?.start ?? (row.startAt ? clockLabel(row.startAt) : '19:00'),end:savedOverride?.end ?? (row.endAt ? clockLabel(row.endAt) : '07:00')};
  const deliveries = list(row.deliveries).filter(item => deliveryTime(item));
  openModal(dateLabel(date), `<form id="shift-exception-form" class="form-grid">
    ${notice(kind === 'off' ? '저장된 일정 · 휴무' : `저장된 일정 · ${shiftNames[kind] ?? ''} ${clockLabel(row.startAt)} 시작 · ${dateAndClock(row.endAt)} 종료`)}
    ${deliveries.length ? `<dl class="meta-list">
      ${deliveries.map(item => `<div><dt>${escape(phaseLabel(item.phase))} 수령</dt><dd>${escape(dateAndClock(deliveryTime(item)) + receiveNotice(item))}</dd></div>`).join('')}
    </dl>` : ''}
    ${field('이 날짜의 근무',select('kind',[...Object.entries(shiftNames),['default','기본 주기로 되돌리기']],kind,'data-control="exception-kind"'))}
    <div class="form-grid form-grid--two" data-exception-times ${kind === 'off' ? 'hidden' : ''}>
      ${field('출근 시간',textField('start',initial.start,'type="time"'))}
      ${field('퇴근 시간',textField('end',initial.end,'type="time"'))}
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
    ${action === 'complete' ? '' : '<p class="hint">이번 수령 일정에만 적용됩니다.</p>'}
    ${errorField()}<div class="form-actions"><button type="submit" class="button button--primary" ${action === 'change' && !names.length ? 'disabled' : ''}>${escape(labels[action])}</button></div>
  </form>`,{type:'order',id,action});
}
function showSubscriptionState(next) {
  const intent = {paused:'구독 일시정지',active:'구독 재개',cancelled:'구독 해지'};
  if (!intent[next]) return;
  const descriptions = {
    paused:'변경 마감 전 배송만 멈춰요. 이미 마감된 배송은 예정대로 도착해요. 모의 구독이라 구독료는 바뀌지 않아요.',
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
const speechRecognition = () => window.SpeechRecognition ?? window.webkitSpeechRecognition;
function voiceUnavailable() {
  if (!speechRecognition()) return '이 브라우저에서는 음성 입력을 지원하지 않아요. 글로 입력해 주세요.';
  if (!window.isSecureContext) return '음성 입력에는 HTTPS 연결이 필요해요. 글로 입력해 주세요.';
  return '';
}
const voiceControl = () => statusControl(`${icon('mic')} 말하기`, 'voice',
  `aria-describedby="voice-status" aria-pressed="false" ${voiceUnavailable() ? 'disabled' : ''}`);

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
  const unavailable = voiceUnavailable();
  if (unavailable) { sayVoice(unavailable,true); return; }
  const API = speechRecognition();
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
    if (appState.recording === recorder) sayVoice(mealState ? '듣고 있어요. 식사에 필요한 내용을 말해 주세요.' : '듣고 있어요. 근무 일정을 말해 주세요.');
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
    if (active) { active.innerHTML = `${icon('mic')} 말하기`; active.setAttribute('aria-pressed','false'); }
    if (problem || appState.route !== route) return;
    if (!heard) { sayVoice('말소리가 들리지 않았어요. 글로 입력할 수 있어요.',true); return; }
    if (!mealState) appState.transcript = heard;
    const input = el(mealState ? 'meal-state-input' : 'natural-input');
    if (input) { input.value = heard; input.focus({preventScroll:true}); }
    sayVoice(mealState ? '문장을 확인한 뒤 식단을 구성해 주세요.' : '문장을 확인한 뒤 근무표 미리보기를 눌러 주세요.');
  };
  try { recorder.start(); }
  catch {
    appState.recording = null;
    if (button) { button.innerHTML = `${icon('mic')} 말하기`; button.setAttribute('aria-pressed','false'); }
    sayVoice('마이크를 시작하지 못했어요. 위 입력칸에 글로 적어 주세요.',true);
  }
}
function showVoicePermission() {
  if (appState.recording || voiceUnavailable()) { startVoice(); return; }
  openModal('음성 입력', `<form id="voice-form" class="form-grid">
    <p>음성 인식은 브라우저 제공사의 서비스를 사용할 수 있어요. 이름이나 연락처는 말하지 마세요.</p>
    <div class="form-actions"><button class="button button--outline" type="button" data-action="dialog-close">글로 입력</button><button class="button button--primary" type="submit">마이크 켜기</button></div>
  </form>`,{type:'voice'});
}
async function api(path, {method='GET', body, authenticated = true} = {}) {
  const headers = new Headers({Accept:'application/json'});
  if (body !== undefined) headers.set('Content-Type','application/json');
  if (authenticated && appState.token) headers.set('Authorization',`Bearer ${appState.token}`);
  const controller = new AbortController();
  const deadline = window.setTimeout(() => controller.abort(),20000);
  let response, value;
  try {
    response = await fetch(`/api${path}`,{method,headers,signal:controller.signal,body:body === undefined ? undefined : JSON.stringify(body)});
    value = await response.json().catch(() => null);
    if (controller.signal.aborted) throw Error('Timed out');
  } catch {
    if (controller.signal.aborted) throw Error('서버 응답이 늦어요. 저장 여부를 다시 확인해 주세요.');
    throw Error('서버에 연결할 수 없어요. 네트워크를 확인하고 다시 시도해 주세요.');
  } finally {
    window.clearTimeout(deadline);
  }
  if (!response.ok) {
    const message = value?.error?.message ?? (typeof value?.error === 'string' ? value.error : value?.message);
    const error = Error(message || (response.status === 503 ? '저장소에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.' : '요청을 저장하지 못했어요. 입력을 확인해 주세요.'));
    error.status = response.status;
    error.code = value?.error?.code;
    throw error;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) {
    throw Error('서버 응답을 확인할 수 없어요. 저장 여부를 다시 확인해 주세요.');
  }
  return value;
}
// AI analysis is the default path for users who agreed once; the local analyzer runs only without consent or after an AI failure.
async function apiWithNlp(path, body, text, domain) {
  const stage = domain === 'meal' ? el('meal-stage') : null;
  let fallback = false;
  if (text && aiConsent() === 'yes' && appState.catalog?.aiAvailable) {
    if (stage) stage.textContent = 'AI로 요청을 분석하고 식단을 다시 구성하고 있어요.';
    try {
      return {value:await api(path,{method:'POST',body:{...body,modelConsent:true}}), fallback};
    } catch (error) {
      if (error.code !== 'local_analysis_needed') throw error;
      fallback = true;
      if (stage) stage.textContent = 'AI 분석 연결이 원활하지 않아 기본 분석으로 처리하고 있어요.';
    }
  } else if (stage) {
    stage.textContent = '식단 요청을 분석하고 있어요.';
  }
  const nlp = await analyzeNlp(text,domain);
  if (stage && !fallback) stage.textContent = nlp
    ? '입력을 분석했어요. 식단 적용 조건을 확인하고 있어요.'
    : '요청 조건을 확인해 일주일 식단을 다시 구성하고 있어요.';
  return {value:await api(path,{method:'POST',body:{...body,nlp}}), fallback};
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
function useAccount(value) {
  appState.accountRequest++;
  appState.account = value.account ?? value;
}
async function refreshAccount() {
  const days = appState.days;
  const request = ++appState.accountRequest;
  const result = await api(`/account?days=${days}`);
  if (request === appState.accountRequest && days === appState.days) useAccount(result);
}
async function loadCalendar(month = appState.calendarMonth || currentMonth(), focusAction) {
  const request = ++appState.calendarRequest;
  appState.calendarMonth = month;
  appState.calendar = null;
  const panel = main.querySelector('[data-shift-calendar]');
  if (panel) {
    panel.innerHTML = shiftCalendarBody();
    if (focusAction) panel.querySelector(`[data-action="${focusAction}"]`)?.focus({preventScroll:true});
  }
  let calendar;
  try { calendar = await api(`/calendar?month=${encodeURIComponent(month)}`); }
  catch (error) { calendar = {month,error:error.message}; }
  if (request !== appState.calendarRequest) return;
  appState.calendar = calendar;
  const dates = main.querySelector('[data-calendar-dates]');
  if (dates) dates.innerHTML = shiftCalendarDates(calendar);
}
async function loadQuote() {
  const planId = selectedPlan(), days = appState.days;
  if (!planId || !appState.account) return;
  const preview = el('quote-preview');
  const request = ++appState.quoteRequest;
  if (preview) { appState.quote = null; preview.innerHTML = quotePreview(); }
  const waiting = el('subscription-form')?.querySelector('button[type=submit]');
  if (waiting) waiting.disabled = true;
  let result;
  try { result = await api(`/quote?planId=${encodeURIComponent(planId)}&days=${days}&useMealDesign=true`); }
  catch (error) { result = { planId, error: error.message }; }
  if (request !== appState.quoteRequest || planId !== selectedPlan() || days !== appState.days) return;
  appState.quote = result;
  if (el('quote-preview')) el('quote-preview').innerHTML = quotePreview();
  const subscribe = el('subscription-form')?.querySelector('button[type=submit]');
  if (subscribe) subscribe.disabled = subscribeBlocked();
  const receive = main.querySelector('[data-pickup-receive][data-saved]');
  if (receive) {
    const next = firstQuoteDelivery();
    receive.textContent = next ? dateAndClock(deliveryTime(next)) : (result.error ? '수령 일정을 확인하지 못했어요' : '이 조건에 맞는 시연 수령 일정 없음');
  }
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
    if (!appState.error && appState.route === 'shifts') void loadCalendar();
  }
}
function valueObject(form) {
  return Object.fromEntries(new FormData(form));
}
function pullAllergyPreferences(form) {
  const values = new FormData(form);
  const allergyStatus = values.get('allergyStatus') ?? 'unset';
  const allergens = allergyStatus === 'specified'
    ? [...new Set([...values.getAll('allergens'), ...splitList(values.get('allergenCustom'))])] : [];
  if (allergyStatus === 'specified' && !allergens.length) throw Error('알레르기 식재료를 선택하거나 직접 입력해 주세요.');
  return { allergens, allergyStatus };
}
function pullCycle(form) {
  return [...form.querySelectorAll('[data-cycle-row]')].map((row) => {
    const kind = row.querySelector('[name=cycleKind]').value;
    return kind === 'off' ? {kind} : {kind,start:row.querySelector('[name=cycleStart]').value,end:row.querySelector('[name=cycleEnd]').value};
  });
}
function updateCycleDayMark(row) {
  const mark = row.querySelector('[data-next-day]');
  mark.hidden = !overnight(row.querySelector('[name=cycleStart]').value, row.querySelector('[name=cycleEnd]').value);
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
  const addressFields = form.querySelector('[data-address-fields]');
  if (addressFields) addressFields.hidden = addressFields.disabled = data.mode === 'pickup';
  const section = form.querySelector('[data-area-feedback]');
  if (section) section.innerHTML = areaFeedback(area, data.mode);
}
async function loadAnalytics() {
  const request = ++appState.analyticsRequest;
  const area = profile().areaId;
  const [region,dispatch] = await Promise.allSettled([area ? api(`/regions/${encodeURIComponent(area)}`) : Promise.resolve(null),api('/dispatch')]);
  if (request !== appState.analyticsRequest || area !== profile().areaId) return;
  appState.analyticsError = '';
  appState.analytics = {region:region.status === 'fulfilled' ? region.value : null,dispatch:dispatch.status === 'fulfilled' ? dispatch.value : null};
  if (dispatch.status === 'rejected') appState.analyticsError = dispatch.reason.message;
  else if (region.status === 'rejected') appState.analyticsError = region.reason.message;
  updateAnalyticsPanels();
}

async function mutate(path, method, body, success, close = false) {
  const dialog = close ? appState.activeModal : null;
  if (body?.pattern) {
    // Before a shift change is saved, show any locked delivery it would conflict with; a second save confirms.
    const key = JSON.stringify(body.pattern);
    if (appState.conflictAck !== key) {
      const {conflicts} = await api('/pattern-check',{method:'POST',body:{pattern:body.pattern}});
      if (list(conflicts).length) {
        appState.conflictAck = key;
        throw Error(conflictWarning(conflicts));
      }
    }
    appState.conflictAck = '';
  }
  const savesCycle = Boolean(body?.pattern?.cycle || body?.pattern?.startDate);
  const draftAtStart = savesCycle ? currentPatternDraft() : null;
  const view = await api(`${path}?days=${appState.days}`,{method,body});
  const visibleDraft = el('pattern-form') ? currentPatternDraft() : appState.patternDraft;
  const draftChanged = savesCycle && JSON.stringify(visibleDraft) !== JSON.stringify(draftAtStart);
  useAccount(view);
  if (dialog && modal.open && appState.activeModal === dialog) modal.close();
  if (appState.route === 'subscription') appState.quote = null;
  appState.patternDraft = visibleDraft && (!savesCycle || draftChanged)
    ? {...visibleDraft,overrides:account().pattern?.overrides ?? {}} : null;
  render();
  if (appState.route === 'subscription') void loadQuote();
  if (appState.route === 'shifts') void loadCalendar();
  const conflicted = body?.pattern ? list(view.orders).filter(order => order.scheduleConflict).length : 0;
  if (success) notify(conflicted ? `근무표를 저장했어요. 변경 마감 전 배송만 새 근무에 맞췄고, 마감된 배송 ${conflicted}건은 기존 시간에 도착해요.` : success);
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
  const button = event.submitter ?? form.querySelector('button[type=submit]');
  const originalLabel = button?.textContent;
  if (button) button.disabled = true;
  if (['meal-design-form','parse-form'].includes(form.id)) {
    form.setAttribute('aria-busy','true');
    if (button) button.textContent = form.id === 'meal-design-form' ? '식단 구성 중…' : '근무표 확인 중…';
  }
  try {
    if (form.id === 'pattern-form') {
      const pattern = currentPatternDraft();
      await mutate('/account','PATCH',{pattern},'근무 및 수령 일정을 갱신했어요.');
    } else if (form.id === 'parse-form') {
      const text = String(data.text ?? '').trim();
      if (!text) throw Error('근무 일정을 먼저 입력해 주세요.');
      appState.transcript = text;
      const {value:result, fallback} = await apiWithNlp('/parse',{text},text,'shift');
      if (appState.route === 'shifts') previewParsed(result);
      if (fallback) notify(aiFallbackNotice);
    } else if (form.id === 'meal-design-form') {
      const stateText = String(data.stateText ?? '').trim();
      const reset = form.dataset.reset === 'true';
      delete form.dataset.reset;
      const payload = {...pullAllergyPreferences(form), stateText, expectedRevision:profile().mealDesign?.revision ?? 0, ...(reset && {reset:true})};
      const {value:view, fallback} = await apiWithNlp(`/meal-design?days=${appState.days}`,payload,stateText,'meal');
      useAccount(view);
      render();
      const summary = view.mealPlanSummary;
      const message = summary?.changed ? `일주일 식단 ${summary.changed}건을 바꿨어요.` : mealPlanNotice(view) || '식단을 확인했어요.';
      notify(fallback ? `${aiFallbackNotice} ${message}` : message);
      const heading = appState.route === 'meals' ? (el('meal-application-title') ?? el('weekly-title')) : null;
      heading?.focus({preventScroll:true});
      heading?.scrollIntoView({block:'start'});
    } else if (form.id === 'receiving-form') {
      if (!data.areaId) throw Error('거주 생활권을 선택해 주세요.');
      if (data.mode === 'pickup' && !data.pickupId) throw Error('픽업 후보지를 선택하거나 맞춤 배송으로 바꿔 주세요.');
      const receiving = {
        areaId:data.areaId, mode:data.mode, pickupId:data.mode === 'pickup' ? data.pickupId : '',
        commuteMinutes:Number(data.commuteMinutes), receiveAfter:data.receiveAfter, sleepAt:data.sleepAt,
      };
      if (data.mode === 'home') {
        const {addressLabel:label,addressBase:base,addressDetail:detail,addressInstructions:instructions} = data;
        const address = {label:label.trim(),base:base.trim(),detail:detail.trim(),instructions:instructions.trim()};
        if (Object.values(address).some(Boolean)) {
          if (!address.label || !address.base) throw Error('배송지 명칭과 기본 주소를 함께 입력해 주세요.');
          receiving.deliveryAddress = address;
        } else if (profile().deliveryAddress) {
          receiving.deliveryAddress = null;
        }
      }
      await mutate('/account','PATCH',{profile:receiving},'수령 조건과 예정 일정을 갱신했어요.');
    } else if (form.id === 'subscription-form') {
      if (!data.consent) throw Error('모의 결제 안내를 확인해 주세요.');
      if (!data.planId) throw Error('구독 상품을 선택해 주세요.');
      appState.planId = data.planId;
      appState.consent = true;
      await mutate('/subscription','POST',{planId:data.planId,useMealDesign:true},'모의 결제가 끝났어요. 내 배송을 확인해 보세요.');
    } else if (form.id === 'parse-modal' && current?.type === 'parse') {
      const pattern = {...current.pattern};
      if (data.startDate) pattern.startDate = data.startDate;
      if (list(pattern.cycle).length) pattern.cycle = pullCycle(form);
      if (pattern.overrides) {
        const keep = new FormData(form).getAll('keepOverride');
        pattern.overrides = Object.fromEntries(keep.map((date) => [date,pattern.overrides[date]]));
      }
      await mutate('/account','PATCH',{pattern},'근무표를 저장했어요.',true);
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
      const request = ++appState.analyticsRequest;
      const result = await api('/dispatch',{method:'POST',body:{origin,orders}});
      if (request === appState.analyticsRequest) {
        appState.analyticsError = '';
        appState.analytics = {...appState.analytics,dispatch:result};
        updateAnalyticsPanels();
        notify('입력한 조건의 모의 배송 거리를 계산했어요.');
      }
    }
  } catch (problem) {
    if (error?.isConnected) error.textContent = problem.message;
    else notify(problem.message);
  } finally {
    appState.pending = false;
    if (form.isConnected && form.id === 'meal-design-form') el('meal-stage').textContent = '';
    form.removeAttribute('aria-busy');
    if (button?.isConnected) {
      button.disabled = false;
      button.textContent = originalLabel;
    }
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
  // Entering the shift page starts from the current month (V10 L4).
  if (route === 'shifts') { appState.calendarMonth = ''; appState.calendar = null; }
  render({focus:true});
  window.scrollTo({top:0,left:0,behavior:'instant'});
  if (route === 'analytics' && appState.account) void loadAnalytics();
  if (route === 'subscription' && appState.account) void loadQuote();
  if (route === 'shifts' && appState.account) void loadCalendar();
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
      updateCycleDayMark(row);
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
  if (target.closest('a.skip-link[href="#main"]')) {
    event.preventDefault();
    main.focus();
    return;
  }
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
    case 'design-detail': showDesignDetail(id); break;
    case 'exclude-food':
    case 'restore-food': void changeDesignPart(button,id,action); break;
    case 'meal-state-example': {
      const input = el('meal-state-input');
      const example = stateExamples[Number(id)];
      if (input && example) {
        // Quick choices add to what is already typed. Diet and bulk-up replace each other.
        const rival = {0:1, 1:0}[Number(id)];
        let text = input.value.trim();
        if (rival !== undefined) text = text.replace(stateExamples[rival][1], '').trim();
        if (!text.includes(example[1])) text = text ? `${text} ${example[1]}` : example[1];
        input.value = text;
        input.focus();
      }
      break;
    }
    case 'meal-state-reset': {
      const form = el('meal-design-form');
      el('meal-state-input').value = '';
      form.dataset.reset = 'true';
      form.requestSubmit(form.querySelector('button[type=submit]'));
      break;
    }
    case 'photo-credits': showPhotoCredits(); break;
    case 'ai-consent': {
      setAiConsent(id === 'yes' ? 'yes' : 'no');
      // Replace only the consent blocks so text typed into the form stays.
      main.querySelectorAll('.ai-consent').forEach(node => { node.outerHTML = aiConsentBlock(node.dataset.shift === 'true'); });
      main.querySelector('.ai-consent button')?.focus({preventScroll:true});
      notify(id === 'yes' ? '이제부터 AI 분석을 사용해요.' : '기본 분석을 사용해요.');
      break;
    }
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
    case 'calendar-prev':
    case 'calendar-next': {
      const month = appState.calendarMonth || currentMonth();
      void loadCalendar(adjacentMonth(month,action === 'calendar-prev' ? -1 : 1), action);
      break;
    }
    case 'calendar-retry': void loadCalendar(); break;
    case 'shift-day': showShiftDay(id); break;
    case 'delivery-day': appState.selectedDate = id; render(); main.querySelector('[data-action=show-all]')?.focus({preventScroll:true}); break;
    case 'show-all': appState.selectedDate = ''; render(); break;
    case 'voice': showVoicePermission(); break;
    case 'dialog-close': modal.close(); break;
    case 'order-modal': void showOrderModal(id,orderAction,button); break;
    case 'sub-state': showSubscriptionState(id); break;
    case 'analytics-retry': void loadAnalytics(); break;
  }
}
document.addEventListener('submit',submit);
document.addEventListener('change',changeField);
document.addEventListener('error', event => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  if (!image.hasAttribute('data-food-photo')) return;
  const figure = image.closest('.food-asset');
  if (!figure || figure.hasAttribute('data-photo-missing')) return;
  figure.setAttribute('data-photo-missing', '');
  figure.querySelector('picture')?.remove();
  const caption = document.createElement('figcaption');
  caption.className = 'photo-note';
  caption.textContent = '사진 준비 중';
  figure.append(caption);
}, true);
document.addEventListener('click',onClick);
document.addEventListener('input',(event) => {
  const input = event.target;
  if (input.id === 'natural-input') appState.transcript = input.value;
  if (input.name === 'cycleStart' || input.name === 'cycleEnd') updateCycleDayMark(input.closest('[data-cycle-row]'));
});
window.addEventListener('hashchange',chooseRoute);
void bootstrap();
