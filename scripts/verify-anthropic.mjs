import { BAMT_CLAUDE_MODEL, bamtClaudeExtract, bamtClaudeMeal, bamtClaudeModelAccess, bamtClaudeShift, bamtClaudeShiftContext } from '../server/claude.mjs';
import { parseHybridMealIntent } from '../server/meal-design.mjs';
import { parseBamtInput } from '../server/language.mjs';
import { templates } from '../server/schedule.mjs';

const access = await bamtClaudeModelAccess(process.env);
console.log(JSON.stringify({ endpoint:'GET /v1/models/{model_id}', requestedModel:BAMT_CLAUDE_MODEL, ...access }));
if (!access.ok) {
  process.exitCode = 1;
} else if (process.argv.includes('--messages')) {
  const now = Date.parse('2026-11-27T06:30:00Z');
  const account = { pattern:{startDate:'2026-11-27',cycle:templates[0].cycle,overrides:{}}, profile:{preferences:{}} };
  const mealText = '체중을 줄이되 단백질은 충분히 챙기고 생선은 빼 주세요.';
  const shiftText = '야간 2일하고 5일 휴무야. 오후 7시에 출근해 다음 날 오전 7시에 퇴근해.';
  const meal = await bamtClaudeExtract(process.env,'meal',mealText);
  const shift = await bamtClaudeExtract(process.env,'shift',shiftText,bamtClaudeShiftContext(account,now));
  const diet = meal.ok && bamtClaudeMeal(meal.value,mealText,parseHybridMealIntent(mealText),[]);
  const draft = shift.ok && bamtClaudeShift(shift.value,shiftText,parseBamtInput(shiftText,account,now),account);
  const passedMeal = diet?.goal === 'diet' && diet.conditions.protein === 'high' && diet.conditions.avoidIngredients.includes('생선');
  const passedShift = draft?.pattern.cycle?.map(day=>day.kind).join() === 'night,night,off,off,off,off,off'
    && draft.pattern.cycle[0].start === '19:00' && draft.pattern.cycle[0].end === '07:00';
  console.log(JSON.stringify({endpoint:'POST /v1/messages', structuredMeal:passedMeal, structuredShift:passedShift,
    ...(meal.code && {mealError:meal.code}), ...(shift.code && {shiftError:shift.code})}));
  if (!passedMeal || !passedShift) process.exitCode = 1;
}
