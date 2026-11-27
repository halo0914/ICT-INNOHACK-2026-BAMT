const originalImageGen = {
  kind: 'generated',
  platform: 'ImageGen',
  author: 'BAMT · OpenAI ImageGen',
  original: null,
  originalMedia: null,
  license: 'OpenAI 이용약관 · 생성 출력물',
  licenseUrl: 'https://openai.com/policies/terms-of-use/',
  checkedOn: '2026-11-27',
  commercialUse: true,
  editable: true,
  creditRequired: false,
  verifiedProduct: false,
  replaceWithOwnPhoto: true,
  edits: 'BAMT 최초 시연 커밋의 JPEG를 원본 바이트 그대로 복원'
};

function originalPhoto(id, mealId, file, name, alt) {
  const variant = { path: '/assets/' + file + '.jpg', width: 1536, height: 1024 };
  return { ...originalImageGen, id, mealId, name, sourceTitle: 'BAMT 초기 음식 콘셉트', alt,
    small: variant, large: variant };
}

export const heroPhoto = originalPhoto('hero', null, 'hero', '메인 도시락', '짙은 접시에 담은 밥과 구운 닭고기, 채소의 메뉴 예시');

export const foodPhotos = [
  heroPhoto,
  originalPhoto('chicken-tofu', 'chicken-tofu', 'chicken', '닭가슴살 두부 현미 덮밥', '밥과 구운 닭고기·두부·채소를 담은 메뉴 예시'),
  originalPhoto('salmon-rice', 'salmon-rice', 'salmon', '구운 연어 현미 도시락', '구운 연어와 밥, 채소가 담긴 접시의 메뉴 예시'),
  originalPhoto('beef-veg', 'beef-veg', 'beef', '소고기 구이 채소 도시락', '소고기와 밥, 채소를 나누어 담은 메뉴 예시'),
  originalPhoto('pumpkin-oat', 'pumpkin-oat', 'pumpkin', '단호박 귀리 도시락', '단호박과 귀리를 담은 그릇의 메뉴 예시'),
  originalPhoto('pollock-soup', 'pollock-soup', 'soup', '황태 달걀 국밥', '밝은 그릇에 담은 황태국 메뉴 예시'),
  originalPhoto('chicken-rice', 'chicken-rice', 'hero', '닭가슴살 채소 현미밥', '밥과 구운 닭고기, 채소가 담긴 메뉴 예시')
];

const byMealId = new Map(foodPhotos.filter(photo => photo.mealId).map(photo => [photo.mealId, photo]));
export const mealPhotoFor = id => byMealId.get(id);
