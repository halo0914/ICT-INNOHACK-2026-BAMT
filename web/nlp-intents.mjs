import { BAMT_NLP_LABELS } from './nlp-contract.mjs';

// Author-created prototypes kept separate from the held-out evaluation utterances.
export const ANCHORS = {
  meal: {
    light: [
      '늦은 끼니라 속이 편한 메뉴로 부탁해요.', '한 끼를 깔끔하고 가뿐하게 먹고 싶어.',
      '요즘 푸짐한 한 상보다는 간단한 끼니가 당겨요.', '오랜만에 소화에 부담 없는 도시락이면 좋겠어요.',
      '밥을 먹고 금방 누울 예정이라 헤비한 구성은 부담돼.', '씹어 넘기기 편하고 무겁지 않은 게 좋아.',
    ],
    protein: [
      '근육을 쓰는 훈련을 한 다음 먹는 한 끼를 원해요.', '보디빌딩 중이라 단백질 반찬을 든든히 챙기고 싶어요.',
      '고기나 달걀 같은 단백질 비중이 높은 식단이 좋아.', '웨이트 세션 끝나고 먹으려고 해.',
      '헬스장 가는 날에는 단백질을 넉넉히 챙기고 싶어.', '운동 회복 식사로 단백질 반찬 위주로 부탁해요.',
    ],
    'no-fried': [
      '기름이 많이 밴 튀김 대신 구운 걸로 주세요.', '기름진 반찬을 덜어 주세요.',
      '바삭하게 튀긴 음식은 안 당기고 찜이 좋겠어.', '전이나 튀김처럼 기름을 쓴 반찬 없이 먹고 싶다.',
      '오늘은 튀긴 음식보다 찐 요리 위주로 담아 줘.', '기름이 흥건한 음식은 피하겠습니다.',
    ],
    mild: [
      '혀가 얼얼해지는 매운 고추 양념은 제외해 주세요.', '매운맛 없는 반찬으로 부탁드려요.',
      '입안이 얼얼한 소스는 피하고 싶다.', '얼큰한 맛 대신 순한 간이 좋아.',
      '자극 강한 매운 양념을 못 먹어요.', '고춧가루 때문에 맵게 만든 메뉴는 별로야.',
    ],
    small: [
      '한 그릇 다 먹기는 많아요. 작은 양으로 주세요.', '조금만 담아 줘, 몇 입이면 돼.',
      '끼니 양을 평소보다 줄여 먹으려 해요.', '반 그릇 정도 소식하고 싶어요.',
      '한 끼 분량이 적었으면 좋겠어.', '양이 많으면 다 못 먹어서 소량으로 주세요.',
    ],
    balanced: [
      '평소처럼 골고루 담은 보통 도시락을 원해요.', '원하는 조건이 따로 없고 기본 메뉴면 돼.',
      '아무 반찬이나 괜찮아요.', '오늘은 특별한 선호가 없어요.',
      '늘 먹던 보통 구성으로 준비해 주세요.', '음식에 대해 지정할 조건이 없어요.',
    ],
    diet: [
      '옷 허리 치수를 낮추려고 칼로리를 낮춘 식사를 찾고 있어요.',
      '체중계 숫자를 내리는 중이라 열량 조절이 필요해요.',
      '먹는 건 든든하되 감량용으로 조리한 도시락이면 좋겠습니다.',
      '요즘 컷팅 기간이라 체지방을 덜어내는 식사를 원합니다.',
      '살이 쪄서 에너지 섭취를 낮추고 채소와 단백질을 먹으려고 해.',
      '몸무게 감량하는 동안 먹는 도시락 한 끼를 짜줘.',
    ],
    bulk: [
      '체격을 키우는 기간이라 평소보다 밥과 단백질 음식이 더 많이 필요합니다.',
      '몸무게를 불리고 싶어서 탄수화물과 단백질을 둘 다 많이 먹고 있어요.',
      '중량을 늘리는 운동 계획에 맞게 칼로리 있는 끼니를 든든하게 부탁해.',
      '몸집을 더 키우려고 고열량 식사로 양을 충분히 채우고 싶어.',
      '근육을 키우는 증량용 도시락이라 밥과 메인을 모두 넉넉히 주세요.',
      '체중을 올리려고 꾸준히 푸짐한 한 끼를 챙기는 중입니다.',
    ],
  },
  shift: {
    day: [
      '해가 떠 있는 동안 일하는 조입니다.', '오전부터 오후까지 현장에 있어요.',
      '저녁 이전에 근무가 끝나는 낮 조예요.', '낮 시간대만 출근하는 조에 들어가.',
      '해가 지기 전에 일을 마치고 집에 갑니다.', '아침에 출근해 오후에 돌아오는 업무 형태예요.',
    ],
    night: [
      '해가 지고 나서 일해서 해 뜨기 전까지 근무하는 조예요.', '자정을 건너는 근무조로 들어갔어.',
      '밤새 현장에 있다가 이튿날 아침에 퇴근해요.', '저녁부터 새벽까지 회사에 있는 조야.',
      '어두워진 뒤 출근해서 다음 날 밝을 때 마치는 근무예요.', '낮에는 쉬고 밤사이 일하는 형태입니다.',
    ],
    off: [
      '이 날은 출근하지 않고 비워 둘래.', '이 날은 일을 쉬는 날로 변경해 주세요.',
      '회사에 안 가는 비번입니다.', '일정표에서 빠지는 휴무 시간으로 해 주세요.',
      '그날은 쉬고 다른 날에 일합니다.', '휴가를 써서 이날은 근무를 안 합니다.',
    ],
    repeat: [
      '근무일과 비번이 같은 순서로 되풀이돼요.', '일정한 주기로 근무와 휴식이 돌아옵니다.',
      '일한 다음 쉰 뒤 자꾸 같은 차례로 돌아가는 교대 근무예요.', '근무조를 일정 간격으로 주기적으로 반복해요.',
      '며칠 근무한 뒤 며칠 비번이고 그 순서가 계속됩니다.', '반복하는 근무 패턴을 만들어 주세요.',
    ],
    hours: [
      '업무를 시작하고 마치는 시간을 바꾸려고 해요.', '회사에 들어가는 시각과 나오는 시각을 변경해 줘.',
      '출근 시각에 맞춰 퇴근 시각도 정하고 싶어요.', '근무가 시작되는 시점과 마무리 시점을 등록합니다.',
      '교대는 시간을 고치려는 거고 근무일은 그대로예요.', '끝나는 시간을 조금 앞당기려 합니다.',
    ],
    exception: [
      '전체 주기는 그대로 두고 그날 하루만 바뀌었어.', '특정 날짜 일정만 일회성으로 수정할게요.',
      '다음 주 특정 요일은 평소 근무표의 예외로 처리해 주세요.', '해당 날짜의 근무 기록만 한 번 바로잡아 줘.',
      '늘 하던 방식은 그대로고 이번에 한해서 시간을 고쳐요.', '그 날만 다른 시각으로 변경합니다.',
    ],
    unclear: [
      '어떤 요일이나 몇 시인지 아직 정하지 못했어요.', '근무 사정이 어떻게 될지 모릅니다.',
      '내 교대 방식이 잘 기억나지 않아요.', '바꿀 날짜와 시간을 다시 확인해야 돼.',
      '오늘 날씨가 참 좋군요.', '그냥 아직 일정을 결정하지 않았어요.',
    ],
  },
};

const thresholds = { meal: 0.39, shift: 0.39 };
const QUIET_MARGIN = 0.038;
const anchorOrder = Object.fromEntries(Object.entries(BAMT_NLP_LABELS).map(([domain, labels]) =>
  [domain, labels.flatMap(label => ANCHORS[domain][label].map(text => ({ label, text })))]));
const referenceCache = new WeakMap();

function cosine(a, b) {
  if (!a?.length || a.length !== b?.length) return 0;
  let dot = 0, left = 0, right = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    left += a[i] * a[i];
    right += b[i] * b[i];
  }
  return left && right ? dot / Math.sqrt(left * right) : 0;
}

export async function buildAnchorVectors(domain, embedTexts) {
  const cached = referenceCache.get(embedTexts) ?? new Map();
  referenceCache.set(embedTexts, cached);
  if (!cached.has(domain)) {
    const build = embedTexts(anchorOrder[domain].map(item => item.text));
    cached.set(domain, build);
    build.catch(() => cached.delete(domain));
  }
  return cached.get(domain);
}

function fragments(text, domain) {
  const divider = domain === 'meal'
    ? /[.!?。;,\n]+|지만|인데|하되|으면서|(?:고|는데)\s+(?=(?:퇴근|오늘|매운|기름|너무|단백질|밥|생선|반찬|튀김|칼로리))/u
    : /[.!?。;\n]+|지만|(?:고|는데)\s+(?=(?:퇴근|오늘|매운|기름|너무|단백질|밥|생선|반찬))/u;
  const parts = text.split(divider)
    .map(part => part.trim()).filter(part => part.length > 3);
  return [...new Set([text, ...parts.slice(0, 4)])];
}

function rankedLabels(vector, domain, references) {
  const scores = new Map(BAMT_NLP_LABELS[domain].map(label => [label, []]));
  for (const [index, anchor] of anchorOrder[domain].entries()) scores.get(anchor.label).push(cosine(vector, references[index]));
  return [...scores].map(([label, values]) => {
    const [best, second] = values.sort((a, b) => b - a);
    return { label, score: best * .8 + second * .2 };
  }).sort((a, b) => b.score - a.score);
}

export async function classifyText(text, domain, embedTexts, anchorVectors) {
  if (!Object.hasOwn(BAMT_NLP_LABELS, domain)) throw new TypeError('Invalid semantic domain');
  const normalized = String(text ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim().slice(0, 400);
  if (!normalized) return { version: 1, domain, labels: [] };
  const parts = fragments(normalized,domain);
  const refs = anchorVectors?.length === anchorOrder[domain].length ? anchorVectors : await buildAnchorVectors(domain, embedTexts);
  const vectors = await embedTexts(parts);
  const labels = new Set();
  for (const [index, vector] of vectors.entries()) {
    const [best, next] = rankedLabels(vector, domain, refs);
    const purpose = ['diet','bulk'].includes(best.label);
    if (best.score < thresholds[domain] + (purpose ? .07 : 0)
      || best.score - next.score < QUIET_MARGIN + (purpose ? .022 : 0)) continue;
    labels.add(best.label);
    // Related meal intents can coexist. Opposite shift kinds need separate explicit periods.
    if (domain === 'meal' && next.score >= thresholds.meal + .13 && best.score - next.score <= .07
        && !['balanced','diet','bulk'].includes(next.label) && best.label !== 'balanced'
        && (index === 0 || parts.length < 3)) labels.add(next.label);
  }
  if (labels.size > 1) labels.delete(domain === 'meal' ? 'balanced' : 'unclear');
  if (domain === 'shift' && labels.has('day') && labels.has('night')) {
    labels.delete('day');
    labels.delete('night');
  }
  return { version: 1, domain, labels: [...labels] };
}
