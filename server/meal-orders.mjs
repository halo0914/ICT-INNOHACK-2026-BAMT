import { addDays, koreaDate } from './schedule.mjs';
import { composeMeal, mealConditionDefaults, mealIntentPermits, mealPackCapacity, mealPartPermitted, mealPreferenceMatches, mealSafetyAllergens, updateMealExclusions } from './meal-design.mjs';

function modularFoodAvailable(food, areaId, preferences, usage, stockUnits) {
  return food?.available === true && food.areaIds?.includes(areaId)
    && Number.isFinite(food.stock) && Number.isFinite(stockUnits) && stockUnits > 0
    && food.stock + Number.EPSILON * food.stock >= (usage[food.id] ?? 0) + stockUnits
    && mealPartPermitted(food, preferences);
}

function modularCountParts(usage, design) {
  for (const food of design?.packing ?? []) {
    usage[food.foodId] = (usage[food.foodId] ?? 0) + (food.stockUnits ?? food.quantity ?? 1);
  }
}

function modularPreserve(design, foods, areaId, preferences, conditions, usage) {
  return design?.packing?.length && design.packing.every(item => {
    const food = foods.find(candidate => candidate.id === item.foodId);
    const savedPart = design.parts?.find(part => part.foodId === item.foodId);
    return modularFoodAvailable(food, areaId, preferences, usage, item.stockUnits ?? item.quantity ?? 1)
      && savedPart && mealIntentPermits(food, conditions, preferences) && mealIntentPermits(savedPart, conditions, preferences);
  });
}

export function assignModularOrders(schedule, account, catalog, refreshMenus, now) {
  const { areaId, preferences, mealDesign } = account.profile;
  const foods = catalog.foods ?? [];
  const allowed = { ...mealConditionDefaults(mealDesign.goal), ...mealDesign.conditions };
  const usage = Object.create(null), recent = [], recentMains = [];
  const existing = new Map(account.orders.map(order => [order.id, order]));
  const draft = !refreshMenus && account.profile.mealDraft?.revision === mealDesign.revision
    ? new Map((account.profile.mealDraft?.deliveries ?? []).map(order => [order.id, order])) : new Map();
  for (const order of existing.values()) {
    if (order.receipt?.areaId === areaId && (order.status === 'locked' || order.status === 'planned'
        && Date.parse(order.cutoffAt) <= now && Date.parse(order.receiveAt) > now)) {
      modularCountParts(usage, order.design);
    }
  }
  const planned = schedule.flatMap(work => work.deliveries).filter(slot => slot.receiveAt && slot.status === 'planned')
    .sort((a,b) => a.receiveAt.localeCompare(b.receiveAt) || a.id.localeCompare(b.id));
  const chosen = new Map();
  const storedOrder = id => existing.get(id) ?? draft.get(id);
  const mains = design => (design?.parts ?? []).filter(part => part.category === 'main' && !design.excludedIds?.includes(part.foodId))
    .map(part => part.foodId);
  let previousMains = [];
  const assign = (slot, index) => {
    const previous = existing.get(slot.id);
    if (previous && (['ready', 'locked', 'completed', 'skipped'].includes(previous.status)
        || previous.status === 'planned' && Date.parse(previous.cutoffAt) <= now)) {
      if (previous.status !== 'skipped') {
        previousMains = mains(previous.design);
        recentMains.push(...previousMains);
      }
      return { ...slot, mealId: previous.mealId, design: previous.design };
    }
    if (Date.parse(slot.cutoffAt) <= now) return { ...slot, status: 'unavailable', reason: '이 수령 시간의 변경 마감이 지났어요.' };
    const stored = storedOrder(slot.id);
    const oldDesign = stored?.design;
    const moved = stored?.receiveAt && stored.receiveAt !== slot.receiveAt;
    let design;
    if (!refreshMenus && !moved && oldDesign?.planRevision === mealDesign.revision
      && modularPreserve(oldDesign, foods, areaId, preferences, allowed, usage)) {
      design = oldDesign;
    } else {
      const removed = new Set(oldDesign?.excludedIds ?? []);
      const oldParts = oldDesign?.parts.filter(part => removed.has(part.foodId)) ?? [];
      const sideLimit = oldParts.some(part => part.category === 'side')
        ? oldDesign.parts.filter(part => part.category === 'side' && !removed.has(part.foodId)).length : undefined;
      const adjacent = planned[index + 1];
      design = composeMeal({
        foods: foods.filter(food => !removed.has(food.id)), areaId, preferences,
        goal: mealDesign.goal, conditions: mealDesign.conditions, usage, recent: recent.slice(-32), phase: slot.phase,
        recentMains:recentMains.slice(-7),
        adjacentMains:[...previousMains, ...(adjacent && !refreshMenus ? mains(storedOrder(adjacent.id)?.design) : [])],
        sideLimit, omitSoup: oldParts.some(part => part.category === 'soup')
      });
      if (design && removed.size) {
        design = { ...updateMealExclusions({ ...design, parts: [...design.parts, ...oldParts] }, [...removed]), customized: true };
      }
      if (design && mealDesign.revision !== undefined) design = { ...design, planRevision: mealDesign.revision };
    }
    if (!design) return { ...slot, status: 'unavailable', reason: '재료와 공급 조건을 모두 충족하는 조합을 만들지 못했어요.' };
    modularCountParts(usage, design);
    recent.push(...design.packing.map(part => part.foodId));
    previousMains = mains(design);
    recentMains.push(...previousMains);
    return { ...slot, mealId: null, design };
  };
  for (const [index, slot] of planned.entries()) chosen.set(slot.id, assign(slot,index));
  return schedule.map(work => ({ ...work, deliveries:work.deliveries.map(slot=>chosen.get(slot.id) ?? slot) }));
}

export function modularAllergyWarning(order, foods, preferences) {
  if (!['locked', 'ready'].includes(order.status) || !mealSafetyAllergens(preferences).length) return null;
  const legacy = order.mealId && foods.find(food => food.id === order.mealId);
  const parts = order.design
    ? order.design.parts.filter(part => !order.design.excludedIds.includes(part.foodId))
    : [legacy && { ...legacy, ingredientsComplete: legacy.allergensKnown === true }];
  if (parts.every(part => mealPartPermitted(part, { ...preferences, avoids: [] }))) return null;
  return '확정된 식단에 새로 등록한 알레르기 성분이 있거나 원재료 확인이 필요해요. 이미 마감된 구성이라 식품 원재료를 확인하기 전에는 드시지 마세요.';
}

export function modularWeeklyPlan(forecast, orders, now, contracted) {
  const today = koreaDate(now);
  const deliveries = new Map();
  const result = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index);
    const kind = forecast.find(work => work.workDate === date)?.kind ?? null;
    return { date, kind, status: kind === 'off' ? 'off' : 'none', deliveries: [] };
  });
  for (const work of forecast) {
    for (const order of work.deliveries) {
      const mark = order.receiveAt ?? order.requestedAt ?? (order.phase === 'pre' ? work.startAt : work.endAt);
      const date = order.receiveDate ?? (mark && koreaDate(mark));
      if (!date) continue;
      if (contracted && order.status === 'planned' && !orders.some(saved => saved.id === order.id)) continue;
      deliveries.set(order.id, { ...order, date, preview: order.status === 'planned' });
    }
  }
  for (const order of orders) {
    if (!order.receiveAt) continue;
    const candidate = deliveries.get(order.id);
    if (order.status === 'cancelled' && (candidate?.status === 'unavailable' || !contracted && candidate?.status === 'planned')) continue;
    const { design, mealId, ...rest } = order;
    const showMeal = !['cancelled', 'skipped'].includes(order.status);
    deliveries.set(order.id, { ...rest, ...(showMeal && { design, mealId }), date: koreaDate(order.receiveAt), preview: false });
  }
  for (const order of deliveries.values()) {
    const row = result.find(day => day.date === order.date);
    if (row) row.deliveries.push(order);
  }
  for (const day of result) {
    day.deliveries.sort((a, b) => String(a.receiveAt).localeCompare(String(b.receiveAt)));
    if (day.deliveries.length) {
      const active = day.deliveries.find(order => order.preview || ['locked', 'ready', 'planned', 'completed'].includes(order.status));
      day.status = active?.status ?? day.deliveries[0].status;
    }
  }
  return result;
}

const upcomingMeals = week => week.flatMap(day => day.deliveries)
  .filter(slot => slot.status === 'planned' && slot.design);

function modularNutrition(slots) {
  if (!slots.length) return null;
  const totals = { count:slots.length };
  for (const nutrient of ['kcal','protein','carbs','weight']) {
    const values = slots.map(slot => slot.design.totals?.[nutrient]);
    totals[nutrient] = values.every(Number.isFinite)
      ? Math.round(values.reduce((sum,value) => sum + value,0) / slots.length * 10) / 10 : null;
  }
  return totals;
}

export function modularPreferenceResults(designs, preferredFoods = []) {
  return preferredFoods.map(food => {
    const count = designs.filter(design => design.parts.some(part => !design.excludedIds?.includes(part.foodId)
      && mealPreferenceMatches(part,food))).length;
    return { food, matched:count > 0, count };
  });
}

export function modularPlanSummary(week, account, previousWeek) {
  const slots = week.flatMap(day => day.deliveries);
  const current = upcomingMeals(week);
  const fixed = slots.filter(slot => ['locked','ready','completed'].includes(slot.status)).length;
  const unavailable = slots.filter(slot => slot.status === 'unavailable').length;
  const signature = slot => JSON.stringify(slot.design?.packing.map(food => [food.foodId, food.grams]));
  const previous = new Map((previousWeek ?? []).flatMap(day => day.deliveries).map(slot => [slot.id, signature(slot)]));
  const changed = previousWeek ? current.filter(slot => signature(slot) !== previous.get(slot.id)).length : null;
  const status = account.subscription?.status === 'paused' ? 'paused'
    : current.length ? changed === 0 ? 'unchanged' : 'planned'
      : fixed ? 'locked' : unavailable ? 'unavailable' : 'no_schedule';
  const plan = account.profile.mealDesign;
  const accepted = current.filter(slot => slot.design.planRevision === plan?.revision && slot.design.goal === plan?.goal);
  const preferenceResults = modularPreferenceResults(accepted.map(slot=>slot.design), plan?.conditions?.preferredIngredients);
  const applied = plan?.appliedAt && accepted.length && status !== 'paused' ? {
    ...mealConditionDefaults(plan.goal), ...plan.conditions, goal:plan.goal, provider:plan.provider,
    preferredIngredients:preferenceResults.filter(result=>result.matched).map(result=>result.food),
  } : null;
  return { status, editable:current.length, fixed, unavailable, changed, applied, preferenceResults,
    nutrition:{ before:previousWeek ? modularNutrition(upcomingMeals(previousWeek)) : null, after:modularNutrition(current) } };
}

export function modularChoiceError(order, account, catalog, foodId) {
  const food = (catalog.foods ?? []).find(item => item.id === foodId);
  const snapshot = order.design.parts.find(item => item.foodId === foodId);
  const usage = Object.create(null);
  for (const item of account.orders) {
    if (item.id !== order.id && ['planned', 'locked'].includes(item.status) && item.receipt?.areaId === order.receipt?.areaId) {
      modularCountParts(usage, item.design);
    }
  }
  if (!snapshot || !modularFoodAvailable(food, order.receipt?.areaId ?? account.profile.areaId,
    account.profile.preferences, usage, snapshot.stockUnits ?? 1) || !mealPartPermitted(snapshot,account.profile.preferences)) {
    return '현재 재료 또는 알레르기·공급 조건에 맞지 않아 다시 담을 수 없어요.';
  }
  const plan = account.profile.mealDesign;
  const conditions = { ...mealConditionDefaults(plan?.goal), ...plan?.conditions };
  if (!mealIntentPermits(food, conditions, account.profile.preferences)
    || !mealIntentPermits(snapshot, conditions, account.profile.preferences)) {
    return '현재 식단 조건에 맞지 않아 다시 담을 수 없어요.';
  }
  const active = order.design.parts.filter(part => !order.design.excludedIds.includes(part.foodId));
  if (food.category === 'side' && active.filter(part => part.category === 'side').length >= 4) return '반찬을 하나 뺀 다음 다시 담아 주세요.';
  if (food.category === 'soup' && active.some(part => part.category === 'soup')) return '다른 국을 뺀 다음 다시 담아 주세요.';
  if (order.design.version >= 3
    && active.reduce((total, part) => total + part.servingGrams, snapshot.servingGrams) > mealPackCapacity) {
    return '도시락 포장 중량을 넘겨 다시 담을 수 없어요.';
  }
  const budget = Number(account.profile.preferences.budget);
  if (budget > 0 && active.reduce((total, part) => total + part.price, snapshot.price) > budget) return '저장된 식단 예산을 초과해 다시 담을 수 없어요.';
  return null;
}
