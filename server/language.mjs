import { koreaDate, addDays, shiftDefaults, generateSchedule } from './schedule.mjs';

const BAMT_FOODS = ['닭고기', '생선', '연어', '소고기', '돼지고기', '두부', '대두', '달걀', '우유',
  '밀', '귀리', '견과류', '땅콩', '고등어', '새우', '갑각류', '참깨', '메밀', '단호박', '버섯'];
const BAMT_LANGUAGE_KINDS = ['night', 'day', 'evening', 'off'];
const BAMT_WEEKDAYS = [...'월화수목금토일'];
const BAMT_NATIVE_NUMBERS = {
  하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 엿새: 6, 이레: 7, 여드레: 8, 아흐레: 9, 열흘: 10,
  한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6,
  일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12,
  영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9
};
const BAMT_NUMBER_WORDS = Object.keys(BAMT_NATIVE_NUMBERS).sort((a, b) => b.length - a.length).join('|');
const bamtNumberPattern = preceding => '(?:(?<![' + preceding
  + '])\\d{1,2}(?!\\d)|[이삼사오육칠팔구]?십[일이삼사오육칠팔구]?|' + BAMT_NUMBER_WORDS + ')';
const BAMT_NUMBER = bamtNumberPattern('\\d:+-');
const BAMT_CLOCK_NUMBER = bamtNumberPattern('\\d:');
const BAMT_DURATION = '하루|이틀|사흘|나흘|닷새|엿새|이레|여드레|아흐레|열흘';
const BAMT_GROUP_DURATION = '(?:' + BAMT_DURATION + '|' + BAMT_NUMBER + '\\s*(?:일(?!곱|차|째)|번))';
const BAMT_NAMED_DURATION = '(?=\\s*(?:(?:은|는|을|를|로)\\s*)?' + BAMT_GROUP_DURATION + '|\\s*(?:[,.;!?]|$))';
const BAMT_LANGUAGE_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
const BAMT_KOR_START = /출근|출근길|들어가|입실|(?:일(?:을)?|근무(?:를)?|업무(?:를)?)\s*시작|시작\s*(?:시간|시각|은|이|해|하)/u;
const BAMT_KOR_END = /퇴근|나와|나오|끝나|끝내|마치|마쳐|종료|(?:일|근무)\s*끝/u;
const BAMT_OVERNIGHT = /(?:다음|이튿)\s*날|익일/u;
const BAMT_SHIFT_NAMES = {
  night: '야간|나이트|심야|철야|(?:일(?:을)?\\s*)?밤(?:을\\s*새우|샘|에|조|\\s*(?:근무|출근|일(?:하|해|한)?)|' + BAMT_NAMED_DURATION + ')',
  day: '주간|일근|데이|아침\\s*(?:조|근무)|낮(?:에|조|\\s*(?:근무|출근|일(?:하|해|한)?)|' + BAMT_NAMED_DURATION + ')',
  evening: '이브닝|석간|(?:오후|저녁)(?:\\s*(?:조|근무)|(?=\\s*(?:'
    + BAMT_GROUP_DURATION + '|(?:1[3-9]|2[0-3]):\\d{2}\\s*[~～–—-]|[은는을를,:]|$)))',
  off: '휴무|휴가|휴식|오프|비번|연차|연가|쉼|비는\\s*날|비어요|비어|쉬(?:는\\s*날|는|고|어|겠|게)?|쉴|쉰|쉽'
    + '|(?:일|출근)(?:은|을|이)?\\s*(?:안\\s*(?:하|해)|하지\\s*않)(?:는\\s*날)?',
  work: '출근|일하는\\s*날|일하|일해|일한|일을|근무'
};
const BAMT_KIND_WORD = Object.entries(BAMT_SHIFT_NAMES).map(([kind, aliases]) =>
  '(?<' + kind + '>' + aliases + ')').join('|');
const BAMT_KIND_SUFFIX = '(?:\\s*(?:근무|출근|일(?:하|해|한)?|조|반))?';
const BAMT_KIND_TOKEN = new RegExp(BAMT_KIND_WORD, 'gu');
const BAMT_CLOCK_HEADING = new RegExp('(?:' + BAMT_KIND_WORD + ')' + BAMT_KIND_SUFFIX
  + '\\s*(?:시간\\s*)?(?:은|는|:)', 'gu');
const BAMT_24_HOUR_RANGE = '(?<![\\d:])\\d{1,2}:\\d{2}\\s*[~～–—-]\\s*(?:(?:다음|이튿)\\s*날\\s*|익일\\s*)?\\d{1,2}:\\d{2}(?![\\d:])';
const BAMT_INLINE_CLOCK_HEADING = new RegExp('(?:' + BAMT_KIND_WORD + ')' + BAMT_KIND_SUFFIX + '\\s*'
  + '(?:' + BAMT_GROUP_DURATION + '\\s*)?(?<range>' + BAMT_24_HOUR_RANGE + ')', 'gu');
const BAMT_CLOCK_EXPRESSION = new RegExp('(?:(새벽|아침|오전|오후|저녁|밤|AM|PM)\\s*)?('
  + BAMT_CLOCK_NUMBER + ')(?:\\s*시(?!간|작)(?:\\s*(반)|\\s*(' + BAMT_NUMBER
  + ')\\s*분)?|:([0-9]{2})(?![0-9:]))', 'giu');
const BAMT_SLOT_BEFORE = new RegExp('(?:' + BAMT_KIND_WORD + ')' + BAMT_KIND_SUFFIX
  + '\\s*(?:은|는|을|를|로|으로|에는|만|할|하는\\s*날(?:이|은)?|일수(?:가)?)?\\s*$', 'u');
const BAMT_SLOT_AFTER = new RegExp('^\\s*(?:은|는|씩|간|동안|을|를|만)?\\s*(?:'
  + BAMT_KIND_WORD + ')' + BAMT_KIND_SUFFIX, 'u');
const BAMT_SLOT_COUNT = new RegExp('(' + BAMT_DURATION + ')|(' + BAMT_NUMBER
  + ')\\s*(?:일(?!곱|차|째)|(?<!이)번(?=\\s*(?:은|는|의|씩|\\s|야간|주간|휴무|출근|쉼|일하|$)))', 'gu');
const BAMT_CALENDAR_DAY = /(?<!\d)(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일/u;
const BAMT_RELATIVE_MONTH_DAY = /(?:이번|다음)\s*달\s*(\d{1,2})\s*일/u;
const BAMT_NEXT_YEAR = /(?:내년|다음\s*(?:해|연도|년))\s*$/u;
const BAMT_SLASH_DATE = /(?<![\d/])(?:(20\d{2})\/)?(\d{1,2})\/(\d{1,2})(?![\d/])/u;
const BAMT_DATED_EXPRESSION = /(?:이번|다음)\s*달\s*\d{1,2}\s*일|20\d{2}-\d{2}-\d{2}|(?:20\d{2}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일|(?<![\d/])(?:20\d{2}\/)?\d{1,2}\/\d{1,2}(?![\d/])|[월화수목금토일]요일|오늘|내일|모레|글피/gu;
const BAMT_SHIFT_CODE_KINDS = { 주:'day', 오:'evening', 야:'night', 비:'off', 휴:'off' };
const BAMT_SHIFT_CODE = /(?<![\p{L}\p{N}])([주오야비휴](?:[\s,/·-]*[주오야비휴])+)(?=(?:예요|에요|이?거나|로|을|를)?(?![\p{L}\p{N}]))/gu;
const BAMT_SHIFT_QUESTIONS = {
  repeat: '근무와 휴무가 어떤 순서로 며칠씩 반복되나요?',
  working_kind: '근무일은 주간, 야간, 오후 중 어떤 근무인가요?',
  times: '출근 시간과 퇴근 시간을 오전·오후 또는 24시간 기준으로 알려 주세요.',
  date: '근무를 변경할 날짜나 시작일을 알려 주세요.',
  conflict: '근무 일정에 서로 다른 조건이 있어요. 적용할 날짜와 시간을 한 가지씩 알려 주세요.',
  other: '근무 주기나 바꾸려는 날짜와 시간을 알려 주세요.'
};

function bamtKoreanNumber(value) {
  if (/^\d{1,2}$/u.test(value)) return Number(value);
  if (Object.hasOwn(BAMT_NATIVE_NUMBERS, value)) return BAMT_NATIVE_NUMBERS[value];
  const [tens, ones] = value.split('십');
  return 10 * (tens ? BAMT_NATIVE_NUMBERS[tens] : 1) + (ones ? BAMT_NATIVE_NUMBERS[ones] : 0);
}

function bamtLanguageDate(value) {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/u.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function bamtShiftCode(text) {
  const candidates = [...text.normalize('NFKC').matchAll(BAMT_SHIFT_CODE)];
  if (candidates.length > 1) return { error:'conflict' };
  if (!candidates.length) return {};
  const kinds = [...candidates[0][1]].filter(letter => Object.hasOwn(BAMT_SHIFT_CODE_KINDS, letter))
    .map(letter => BAMT_SHIFT_CODE_KINDS[letter]);
  return kinds.length > 30 ? { error:'repeat' } : { kinds };
}

export function bamtShiftClockMentioned(text) {
  return !text.matchAll(BAMT_CLOCK_EXPRESSION).next().done
    || /(?:시간|분)\s*(?:더|늦|일찍|앞|뒤)/u.test(text);
}

export function bamtKeepShiftTimes(text) {
  return /(?:기존|현재|원래|평소)(?:[\s의와과]*)(?:근무\s*)?(?:시간|시각)(?:은|는|을|를|과|이)?\s*(?:그대로|동일하게|똑같이|유지)/u.test(text)
    && !/(?:그대로|유지).{0,12}(?:지\s*말|안\s*(?:해|쓰|써)|싫|않)/u.test(text);
}

function bamtKoreanClocks(text) {
  text = text.replace(/밤\s*(?:12|열두)\s*시(?!간)/gu, '00시');
  const clocks = [...text.matchAll(BAMT_CLOCK_EXPRESSION)].map(match => {
    let hour = bamtKoreanNumber(match[2]);
    const marker = match[1]?.toUpperCase();
    const minute = match[3] ? 30 : match[4] ? bamtKoreanNumber(match[4]) : Number(match[5] || 0);
    const sane = hour >= (marker ? 1 : 0) && hour <= (marker ? 12 : 23) && minute < 60;
    if (marker) hour = hour % 12 + (['오후', '저녁', '밤', 'PM'].includes(marker) ? 12 : 0);
    return { at: match.index, until: match.index + match[0].length,
      unspecifiedPeriod: !marker && !match[5] && hour > 0 && hour < 13,
      time: sane ? String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0') : null };
  });
  if (!clocks.length) return {};
  if (clocks.length > 2 || clocks.some(entry => !entry.time)) return { error: 'times' };
  const overnight = BAMT_OVERNIGHT.test(text.slice(clocks[0].until));
  if (clocks.every(entry => entry.unspecifiedPeriod) && !BAMT_OVERNIGHT.test(text)) {
    return { error: 'times' };
  }
  if (clocks.length === 2) {
    const before = text.slice(0, clocks[0].at);
    const between = text.slice(clocks[0].until, clocks[1].at);
    const after = text.slice(clocks[1].until);
    if (!BAMT_KOR_START.test(text) && !BAMT_KOR_END.test(text)
        && !/(?:부터|에서).*?(?:까지|로)/u.test(between + after)
        && !/^\s*[~～–—-]\s*(?:(?:다음|이튿)\s*날|익일)?\s*$/u.test(between)) return { error: 'times' };
    const reverses = !BAMT_KOR_START.test(before) && !BAMT_KOR_END.test(after)
      && (BAMT_KOR_END.test(before) && BAMT_KOR_START.test(between + after)
        || BAMT_KOR_END.test(between) && BAMT_KOR_START.test(after));
    return { start: clocks[reverses ? 1 : 0].time, end: clocks[reverses ? 0 : 1].time, overnight };
  }
  const before = text.slice(0, clocks[0].at), after = text.slice(clocks[0].until);
  if (BAMT_KOR_END.test(after) && !BAMT_KOR_START.test(after)
      || BAMT_KOR_END.test(before) && !BAMT_KOR_START.test(before + after)) {
    return { end: clocks[0].time, overnight: overnight || BAMT_OVERNIGHT.test(before) };
  }
  return BAMT_KOR_START.test(before + after) ? { start: clocks[0].time } : { error: 'times' };
}

function bamtMatchedKind(match) {
  return match && Object.keys(match.groups).find(kind => match.groups[kind] !== undefined);
}

function bamtNamedClocks(text) {
  const headings = [...text.matchAll(BAMT_CLOCK_HEADING)];
  const byKind = {};
  for (const [index, heading] of headings.entries()) {
    const kind = bamtMatchedKind(heading);
    if (!BAMT_LANGUAGE_KINDS.includes(kind) || kind === 'off') continue;
    const clocks = bamtKoreanClocks(text.slice(heading.index + heading[0].length, headings[index + 1]?.index));
    if (clocks.error || byKind[kind] && (clocks.start || clocks.end)) return { error: 'times' };
    if (clocks.start || clocks.end) byKind[kind] = clocks;
  }
  for (const heading of text.matchAll(BAMT_INLINE_CLOCK_HEADING)) {
    const kind = bamtMatchedKind(heading);
    if (!BAMT_LANGUAGE_KINDS.includes(kind) || kind === 'off') continue;
    const clocks = bamtKoreanClocks(heading.groups.range);
    const prior = byKind[kind];
    if (clocks.error || prior && (prior.start !== clocks.start || prior.end !== clocks.end)) {
      return { error:'times' };
    }
    byKind[kind] = clocks;
  }
  return { byKind };
}

function bamtRepeatGroups(text) {
  const calendar = text.replace(BAMT_DATED_EXPRESSION, match => ' '.repeat(match.length))
    .replace(new RegExp(BAMT_24_HOUR_RANGE,'gu'), match => ' '.repeat(match.length))
    .replace(/(?:총|합쳐서|전체)\s*\d{1,2}\s*일(?:\s*(?:주기|사이클|로))/gu, match => ' '.repeat(match.length))
    // In a listed cycle, a standalone native number after a shift type is a duration.
    .replace(/((?:휴무|비번|야간|주간|밤일|낮일|오프)\s*)(하나|둘|셋|넷|다섯|여섯|일곱)(?=\s*(?:[,.;!?]|주간|야간|밤일|낮일|휴무|비번|$))/gu, '$1$2일');
  const durations = [...calendar.matchAll(BAMT_SLOT_COUNT)];
  if (durations.length > 30) return { groups: [], incomplete: true };
  const candidates = durations.map((item, index) => {
    const leftStart = index ? durations[index - 1].index + durations[index - 1][0].length : 0;
    const rightStart = item.index + item[0].length;
    const before = calendar.slice(leftStart, item.index);
    const after = calendar.slice(rightStart, durations[index + 1]?.index);
    const left = before.match(BAMT_SLOT_BEFORE);
    const right = after.match(BAMT_SLOT_AFTER);
    const matches = [[left,leftStart,8], [right,rightStart,/^\s*[은는]/u.test(after) ? 12 : 7]];
    return matches.flatMap(([match, offset, rank]) => {
      const kind = bamtMatchedKind(match);
      if (!kind) return [];
      const start = offset + match.index + match[0].indexOf(match.groups[kind]);
      return [{ kind, count: bamtKoreanNumber(item[1] || item[2]), start, rank: kind === 'work' ? 4 : rank }];
    });
  });
  // Each named work/rest segment can bind to at most one adjacent count.
  const memo = new Map();
  function assign(index, last) {
    if (index === candidates.length) return { groups: [], rank: 0 };
    const key = index + ':' + last;
    if (memo.has(key)) return memo.get(key);
    let best = assign(index + 1, last);
    for (const candidate of candidates[index]) {
      if (candidate.start <= last) continue;
      const tail = assign(index + 1, candidate.start);
      const rank = 20 + candidate.rank + tail.rank;
      if (rank > best.rank) best = { groups: [candidate, ...tail.groups], rank };
    }
    memo.set(key, best);
    return best;
  }
  const { groups } = assign(0, -1);
  return { groups, incomplete: groups.length > 0 && groups.length !== durations.length };
}

function bamtWeekDay(date) {
  return (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
}

function bamtKoreanDate(text, today, monday, recurring) {
  const explicit = text.match(/(?<!\d)(20\d{2}-\d{2}-\d{2})(?!\d)/u);
  if (explicit) return bamtLanguageDate(explicit[1]) ? explicit[1] : null;
  const monthDay = text.match(BAMT_RELATIVE_MONTH_DAY);
  if (monthDay) {
    const month = new Date(today + 'T00:00:00Z');
    month.setUTCMonth(month.getUTCMonth() + Number(monthDay[0].startsWith('다음')), 1);
    const date = month.toISOString().slice(0, 8) + monthDay[1].padStart(2, '0');
    return bamtLanguageDate(date) ? date : null;
  }
  const calendarDay = text.match(BAMT_CALENDAR_DAY) ?? text.match(BAMT_SLASH_DATE);
  if (calendarDay) {
    const year = Number(today.slice(0, 4)) + Number(BAMT_NEXT_YEAR.test(text.slice(0, calendarDay.index)));
    const date = [calendarDay[1] ?? year, calendarDay[2].padStart(2, '0'), calendarDay[3].padStart(2, '0')].join('-');
    return bamtLanguageDate(date) ? date : null;
  }
  const date = text.match(/(오늘|내일|모레|글피)(?=\s|[은는만부로이에,.;!?]|$)/u);
  if (date) return addDays(today, ['오늘', '내일', '모레', '글피'].indexOf(date[1]));
  const weekday = text.match(/(이번(?:\s*주)?|다음(?:\s*주)?)?\s*([월화수목금토일])요일/u);
  if (weekday && !recurring) {
    const index = BAMT_WEEKDAYS.indexOf(weekday[2]);
    const next = weekday[1]?.startsWith('다음') || !weekday[1] && index < bamtWeekDay(today);
    return addDays(monday, index + (next ? 7 : 0));
  }
  const week = text.match(/(이번|다음)\s*주\s*(?:부터|에\s*시작|가?\s*첫\s*(?:날|주))/u);
  if (week) return addDays(monday, week[1] === '다음' ? 7 : 0);
  return undefined;
}

export function bamtLanguageReference(pattern, kind) {
  const matching = pattern.cycle.filter(shift => shift.kind === kind);
  const times = new Set(matching.map(shift => shift.start + '-' + shift.end));
  if (times.size > 1) return null;
  return matching[0] ?? shiftDefaults[kind];
}

function bamtWeeklyKinds(text) {
  const weekday = text.match(/평일|주중/u);
  const weekend = text.match(/주말/u);
  if (weekday && weekend) {
    const section = (match, next) => text.slice(match.index + match[0].length, next.index > match.index ? next.index : undefined)
      .split(/[.!?;\n]/u, 1)[0];
    const kinds = segment => [...new Set([...segment.matchAll(BAMT_KIND_TOKEN)]
      .map(bamtMatchedKind).filter(kind => kind !== 'work'))];
    const ordinary = kinds(section(weekday, weekend)), rest = kinds(section(weekend, weekday));
    if (ordinary.length > 1 || rest.length > 1) return { error: 'conflict' };
    return { kinds: BAMT_WEEKDAYS.map((_, day) => day < 5
      ? ordinary[0] ?? 'work' : rest[0] ?? (ordinary[0] === 'off' ? 'work' : 'off')) };
  }
  const mask = predicate => ({ kinds: BAMT_WEEKDAYS.map((day, index) => predicate(day, index) ? 'work' : 'off') });
  if (/(?:평일|주중)\s*(?:에)?만/u.test(text)) return mask((_, day) => day < 5);
  if (/주말\s*(?:에)?만/u.test(text) && !/주말\s*(?:에)?만\s*(?:휴무|쉼|쉬)/u.test(text)) {
    return mask((_, day) => day >= 5);
  }
  const range = text.match(/(?:^|[\s,])([월화수목금토일])(?:요일)?\s*(?:부터|에서|~|–|-)\s*([월화수목금토일])(?:요일)?(?:\s*(?:까지만|까지|만))?(?=[\s,]|$)/u);
  if (range) {
    const first = BAMT_WEEKDAYS.indexOf(range[1]), last = BAMT_WEEKDAYS.indexOf(range[2]);
    return mask((_, day) => first <= last ? day >= first && day <= last : day >= first || day <= last);
  }
  if (!/나머지|그\s*외|매주|반복/u.test(text)) return null;
  const list = text.match(/(?:^|[\s,])((?:[월화수목금토일](?:요일)?[\s,·/와과]+){1,6}[월화수목금토일](?:요일)?)(?=\s*(?:만|은|는|에|에만|[,\s]))/u);
  if (!list) return null;
  const days = list[1].replace(/요일/gu, '').replace(/[\s,·/와과]+/gu, '');
  return mask(day => days.includes(day));
}

function bamtResolveShift(kind, clocks, reference) {
  if (kind === 'off') return { kind };
  const start = clocks.start ?? reference?.start, end = clocks.end ?? reference?.end;
  if (!BAMT_LANGUAGE_TIME.test(start ?? '') || !BAMT_LANGUAGE_TIME.test(end ?? '')
      || start === end || clocks.overnight === true && end > start) return null;
  return { kind, start, end };
}

function bamtLocalSchedule(text, account, now, hints = []) {
  const previous = account.pattern, today = koreaDate(now), monday = addDays(today, -bamtWeekDay(today));
  const issue = code => ({ pattern: {}, questionCodes: [code], requestType: 'clarify' });
  const preview = (pattern, requestType, reference = false) => ({ pattern, requestType, questionCodes: [], reference });
  if (/(?:^|\s)아마(?:도)?(?:\s|$)|(?:공지|통보|연락|확정).{0,12}(?:기다리고|기다려|아직)/u.test(text)) return issue('conflict');
  if (/아니면|또는|혹은|둘\s*중|미정|정해지지|(?:할|될|일)\s*수도\s*있|모르겠|잘\s*모르|결정\s*못|아직.{0,14}(?:몰라|모르|못\s*정)|만약|어떻게\s*(?:돼|되)|(?:잡으|바꾸|쉬|하)면\s*(?:안\s*(?:돼|되)|어때)|(?:쓰|바꾸|하)면\s*(?:어때|괜찮)|(?:바뀔|달라질|변경될)\s*것\s*같|(?:인지|일지).{0,20}(?:몰라|모르)|(?:할|갈|쉴|뺄|바꿀)\s*수\s*있(?:나|을까|는지|겠)|(?:근무|휴무|쉬는\s*날|일하는\s*날)(?:인|이)(?:가요|야|가)\s*\?$/u.test(text)) {
    return issue('conflict');
  }
  const uncertainty = /(?:는지|인지|건지).{0,40}(?:는지|인지|건지).{0,24}(?:확인|헷갈|몰라|모르|미정)/u.test(text)
    || /아직.{0,32}(?:답|회신|연락|통보|결과).{0,16}(?:못\s*받|안\s*(?:왔|받)|없|기다)/u.test(text);
  if (uncertainty) return issue('conflict');
  const cycleDenial = text.search(/아니라|아니고|아닌|아니에요|아니야/u);
  if (cycleDenial >= 0 && bamtRepeatGroups(text.slice(0, cycleDenial)).groups.length) return issue('conflict');
  const action = text.replace(/(?:원래|기존에?)[^.!?]*?(?:이었는데|였는데|인데|지만)/gu, '')
    .replace(/(?:주간|야간|휴무|휴가|연차|비번|쉬는\s*날)(?:\s*근무)?(?:가|이|은|는)?\s*(?:아니라|아니고|아닌|아니에요|아니야)\s*/gu, '')
    .replace(/(?:휴무|연차|휴가)(?:을|를|는|은)?\s*(?:취소|철회)(?:하고|하고서|해서)?|쉬지\s*않(?:고|아요|을래)/gu, '');
  const weekly = bamtWeeklyKinds(action);
  if (weekly?.error) return issue(weekly.error);
  const { byKind, error: namedClockError } = bamtNamedClocks(action);
  if (namedClockError) return issue(namedClockError);
  const scopedClocks = Object.keys(byKind).length > 0;
  const clocks = scopedClocks ? {} : bamtKoreanClocks(action);
  if (clocks.error) return issue(clocks.error);
  const anchor = bamtKoreanDate(text, today, monday, Boolean(weekly));
  if (anchor === null) return issue('date');
  const knownKinds = [...new Set(previous.cycle.map(shift => shift.kind).filter(kind => kind !== 'off'))];
  const inferredClockKind = clocks.start && clocks.end && (clocks.end < clocks.start ? 'night' : 'day');
  const explicitKinds = [...new Set([...action.matchAll(BAMT_KIND_TOKEN)]
    .map(bamtMatchedKind).filter(kind => ['night', 'day', 'evening'].includes(kind)))];
  const hintedKinds = hints.filter(kind => kind === 'day' || kind === 'night');
  const hintedKind = explicitKinds.length === 0 && hintedKinds.length === 1 ? hintedKinds[0] : null;
  const inferredKind = explicitKinds.length === 1 ? explicitKinds[0] : inferredClockKind
    || hintedKind || (knownKinds.length === 1 ? knownKinds[0] : null);
  const written = bamtShiftCode(action);
  if (written.error || written.kinds && weekly) return issue(written.error ?? 'conflict');
  const words = weekly ? { groups: [] } : bamtRepeatGroups(action);
  if (written.kinds && words.groups.length) {
    const counted = words.groups.flatMap(({kind,count}) => Array.from({length:count}, () => kind === 'work' ? inferredKind : kind));
    if (counted.join() !== written.kinds.join()) return issue('conflict');
  }
  const linked = written.kinds ? { groups:written.kinds.map(kind => ({kind,count:1})) } : words;
  if (linked.incomplete) return issue('repeat');
  const dateOnly = anchor && /(?:오늘|내일|모레|글피|[월화수목금토일]요일|\d+\s*일|\d{1,2}\/\d{1,2})\s*만/u.test(action);
  if (dateOnly && linked.groups.length > 1) return issue('conflict');
  const starts = /(?:(?:이번|다음)\s*달\s*\d{1,2}\s*일|오늘|내일|모레|글피|20\d{2}-\d{2}-\d{2}|\d+\s*월\s*\d+\s*일|\d{1,2}\/\d{1,2}|이번\s*주|다음\s*주|[월화수목금토일]요일)\s*부터|(?:주기|근무표|교대)[^.!?]{0,24}시작|첫\s*날|주\s*에\s*시작/u.test(action)
    || Boolean(anchor && linked.groups.length > 1 && !dateOnly);

  if (anchor && !starts && !weekly) {
    const dates = action.match(BAMT_DATED_EXPRESSION) ?? [];
    if (dates.length > 1) return issue('date');
    const existingDay = generateSchedule({ pattern: previous, profile: {}, fromDate: anchor, days: 1, now })[0];
    const existing = existingDay.kind === 'off' ? null : {
      kind: existingDay.kind, start: bamtKoreaClock(existingDay.startAt), end: bamtKoreaClock(existingDay.endAt)
    };
    if (/원래대로|되돌려|복원/u.test(action)) return preview({ overrides: { [anchor]: null } }, 'modify');
    const explicitDayOff = /휴무|휴가|쉬(?:는|어|고|게|자)|쉴|쉼|쉽|연[차가]|비번|오프|출근(?:은|이|을|도)?\s*(?:없|하지\s*않|안\s*(?:해|하|함)|빼)|(?:회사|직장|일터)(?:에는|에|은|는|을|를)?\s*(?:안\s*가|안\s*나가|가지\s*않)|회사(?:에|는)?\s*못\s*가/u.test(action);
    const hintedDayOff = hints.includes('off') && /비워/u.test(action);
    const simultaneousWork = explicitKinds.length > 0 && /둘\s*다|동시에/u.test(action);
    if (explicitDayOff && (clocks.start || clocks.end || scopedClocks || simultaneousWork)) return issue('conflict');
    if ((explicitDayOff || hintedDayOff) && !clocks.start && !clocks.end) {
      return preview({ overrides: { [anchor]: { kind: 'off' } } }, 'modify');
    }
    const relative = action.match(new RegExp('(' + BAMT_NUMBER + ')\\s*(시간|분)\\s*(?:을|를)?\\s*(?:더\\s*)?'
      + '(늦게|늦춰|늦어|늦출|뒤로|미뤄|일찍|앞당겨|당겨|앞으로|빨리)', 'u'));
    if (relative && (BAMT_KOR_END.test(action) || BAMT_KOR_START.test(action))) {
      if (!existing) return issue('times');
      const amount = bamtKoreanNumber(relative[1]) * (relative[2] === '시간' ? 60 : 1);
      const late = /^(?:늦|뒤|미뤄)/u.test(relative[3]);
      const field = BAMT_KOR_END.test(action) ? 'end' : 'start';
      const [hour, minute] = existing[field].split(':').map(Number);
      const prior = hour * 60 + minute + (field === 'end' && existing.end < existing.start ? 1440 : 0);
      const next = prior + (late ? 1 : -1) * amount;
      if (next < 0 || next >= (field === 'end' ? 2880 : 1440) || amount >= 1440) return issue('times');
      const adjusted = String(Math.floor(next % 1440 / 60)).padStart(2, '0') + ':' + String(next % 60).padStart(2, '0');
      const override = bamtResolveShift(existing.kind, {
        [field]: adjusted, ...(field === 'end' && { overnight: next >= 1440 })
      }, existing);
      if (!override || field === 'end' && (override.end < override.start) !== (next >= 1440)) return issue('times');
      return preview({ overrides: { [anchor]: override } }, 'modify');
    }
    const attends = /(?:출근|근무|일)(?:은|는|을|를|도)?\s*(?:해야|하겠|하러|하게|하기로|할게|할래|할\s*거|하자|해(?:요|[.?!]|$)|하(?:는\s*날로|기로))|출근일로|근무일로/u.test(action);
    if (clocks.start || clocks.end || scopedClocks || explicitKinds.length || attends) {
      if (explicitKinds.length > 1) return issue('conflict');
      const kind = explicitKinds[0] ?? existing?.kind ?? inferredKind;
      if (!kind) return issue('working_kind');
      const reference = existing?.kind === kind ? existing
        : bamtKeepShiftTimes(action) ? bamtLanguageReference(previous, kind) : shiftDefaults[kind];
      const timing = byKind[kind] ?? clocks;
      const shift = bamtResolveShift(kind, timing, reference);
      return shift ? preview({ overrides: { [anchor]: shift } }, 'modify', !timing.start || !timing.end) : issue('times');
    }
    return issue('date');
  }

  const daily = /매일|휴무\s*없이/u.test(action);
  if (daily && explicitKinds.length > 1) return issue('conflict');
  const groups = weekly ? weekly.kinds.map(kind => ({ count: 1, kind })) : linked.groups;
  if (daily && !groups.length && inferredKind) groups.push({ kind:inferredKind, count:1 });
  if (groups.length && (groups.length > 1 || groups.some(group => group.kind !== 'off') && daily)) {
    const length = groups.reduce((sum, group) => sum + group.count, 0);
    if (length < 1 || length > 30 || groups.some(group => group.count < 1)) return issue('repeat');
    if (groups.some(group => group.kind === 'work') && !inferredKind) return issue('working_kind');
    const kinds = groups.map(group => group.kind === 'work' ? inferredKind : group.kind);
    const combinedKinds = new Set(kinds.filter(kind => kind !== 'off'));
    if (!combinedKinds.size && !written.kinds) return issue('repeat');
    if (combinedKinds.size > 1 && (clocks.start || clocks.end) || Object.keys(byKind).some(kind => !combinedKinds.has(kind))) {
      return issue('times');
    }
    const keepExistingTimes = bamtKeepShiftTimes(action);
    const cycle = groups.flatMap((group, index) => {
      const kind = kinds[index];
      const timing = byKind[kind] ?? (combinedKinds.size === 1 ? clocks : {});
      const reference = keepExistingTimes ? bamtLanguageReference(previous, kind) : shiftDefaults[kind];
      const shift = bamtResolveShift(kind, timing, reference);
      return Array.from({ length: group.count }, () => shift);
    });
    if (cycle.some(shift => !shift)) return issue('times');
    const startDate = anchor ?? (weekly ? monday : undefined);
    const reference = [...combinedKinds].some(kind => {
      const timing = byKind[kind] ?? clocks;
      return !timing.start || !timing.end;
    });
    return preview({ templateId: 'custom', cycle, ...(startDate && { startDate }) }, 'create', reference);
  }
  if (scopedClocks) {
    if (Object.keys(byKind).some(kind => !knownKinds.includes(kind))) return issue('working_kind');
    const cycle = previous.cycle.map(shift => byKind[shift.kind] ? bamtResolveShift(shift.kind, byKind[shift.kind], shift) : shift);
    return cycle.some(shift => !shift) ? issue('times')
      : preview({ templateId: 'custom', cycle, ...(anchor && { startDate: anchor }) }, 'modify');
  }
  if (clocks.start || clocks.end) {
    const kind = explicitKinds[0] ?? (knownKinds.includes(hintedKind) ? hintedKind : null)
      ?? (knownKinds.length === 1 ? knownKinds[0] : null);
    if (!kind || !knownKinds.includes(kind)) return issue('working_kind');
    const cycle = previous.cycle.map(shift => shift.kind === kind ? bamtResolveShift(kind, clocks, shift) : shift);
    return cycle.some(shift => !shift) ? issue('times')
      : preview({ templateId: 'custom', cycle, ...(anchor && { startDate: anchor }) }, 'modify', !clocks.start || !clocks.end);
  }
  if (starts && anchor && !groups.length && /시작|첫\s*날|기준일/u.test(action)) {
    if (explicitKinds.length && (explicitKinds.length > 1 || explicitKinds[0] !== previous.cycle[0].kind)) return issue('repeat');
    return preview({ startDate: anchor }, 'modify');
  }
  return issue(groups.length || /교대|주기|반복/u.test(text) ? 'repeat' : 'other');
}

function bamtKoreaClock(iso) {
  return new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(11, 16);
}

function bamtLegacyLanguagePreferences(text, account) {
  const preferences = {};
  for (const food of BAMT_FOODS) {
    const marker = food + '(?:은|는|이|가|을|를)?\\s*(?:좀\\s*)?';
    const key = [
      ['allergens', '알레르기|알러지'], ['avoids','빼|싫|제외|못\\s*먹'], ['likes','좋아|선호']
    ].find(([, phrase]) => new RegExp(marker + '(?:' + phrase + ')', 'u').test(text))?.[0];
    if (key) preferences[key] = [...new Set([...(preferences[key] ?? account.profile.preferences[key] ?? []), food])];
  }
  if (/가벼운|적은\s*양/u.test(text)) preferences.portion = 'light';
  if (/고단백|단백질\s*(?:중심|많|위주)/u.test(text)) preferences.protein = 'high';
  if (/저염|싱겁게|나트륨\s*(?:적|낮)/u.test(text)) preferences.sodium = 'low';
  return preferences;
}

export function parseLocally(text, account, now, hints) {
  text = text.normalize('NFKC').trim().replace(/([월화수목금토일])(?:요{1,2}일|욜)/gu, '$1요일');
  const { questionCodes, ...result } = bamtLocalSchedule(text, account, now, hints);
  return {
    ...result,
    questions: questionCodes.map(code => BAMT_SHIFT_QUESTIONS[code]),
    profile: { preferences: bamtLegacyLanguagePreferences(text, account) }
  };
}

export function parseBamtInput(text, account, now, hints) {
  const baseline = parseLocally(text, account, now);
  const draft = hints?.length ? parseLocally(text, account, now, hints) : baseline;
  const hybrid = JSON.stringify(draft.pattern) !== JSON.stringify(baseline.pattern);
  return {
    ...draft,
    provider: hybrid ? 'hybrid' : 'local',
    modelStatus: hybrid ? 'hybrid' : 'rules',
    note: draft.reference ? '시간을 생략한 항목에는 기준 시간을 넣었어요. 저장 전에 확인해 주세요.' : undefined
  };
}
