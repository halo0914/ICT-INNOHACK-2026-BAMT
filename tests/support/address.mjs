// Synthetic delivery address for test guests. Since V10 (H4) a home-delivery subscription needs a registered
// address, so test helpers register this one before subscribing when the guest is on home delivery without one.
export const testAddress = { label: '시연 숙소', base: '부산 강서구 시연로 1', detail: '101호', instructions: '' };
// Tests exercising receipt-dependent behavior explicitly opt into a schedule.
export const linkedReceiptProfile = { deliveryAddress:testAddress,
  receiptSchedule:{ mode:'linked', postOffsetMinutes:35, preOffsetMinutes:30 } };
export const linkedPattern = { templateId:'fixed-night' };

// `get` reads the account profile; `patch` saves a profile change. Both use the caller's own request helper.
export async function ensureTestAddress(get, patch) {
  const profile = await get();
  if (profile && profile.mode !== 'pickup' && !profile.deliveryAddress) await patch({ deliveryAddress: testAddress });
}
