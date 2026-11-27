const checkedOn = '2026-11-27';
const pexels = {
  kind: 'real', platform: 'Pexels', license: 'Pexels License', licenseUrl: 'https://www.pexels.com/license/',
  creditRequired: false
};
const imageGen = {
  kind: 'generated', platform: 'ImageGen', author: 'BAMT · OpenAI ImageGen',
  original: null, originalMedia: null, license: 'OpenAI 이용약관 · 생성 출력물',
  licenseUrl: 'https://openai.com/policies/terms-of-use/', creditRequired: false
};

function photo(id, recipe) {
  const folder = `/assets/food/${recipe.kind}/${id}-r2`;
  const hero = id === 'hero';
  return {
    id, mealId: hero ? null : id, checkedOn,
    commercialUse: true, editable: true, verifiedProduct: false, replaceWithOwnPhoto: true,
    edits: '비율 크롭, 크기 조절, WebP 변환',
    ...recipe,
    small: { path: `${folder}-${hero ? 720 : 480}.webp`, width: hero ? 720 : 480, height: hero ? 480 : 320 },
    large: { path: `${folder}-${hero ? 1200 : 960}.webp`, width: hero ? 1200 : 960, height: hero ? 960 : 640 }
  };
}

export const heroPhoto = photo('hero', {
  ...pexels, name: '메인 도시락', sourceTitle: 'Healthy Lunch Box with Rice and Vegetables',
  author: 'David Balbino', original: 'https://www.pexels.com/photo/healthy-lunch-box-with-rice-and-vegetables-32287751/',
  originalMedia: 'https://images.pexels.com/photos/32287751/pexels-photo-32287751.jpeg',
  alt: '투명한 도시락 용기에 담은 밥과 닭고기, 초록 채소',
  edits: '화면별 크롭, 밝기·채도 소폭 보정, 크기 조절과 WebP 변환'
});

export const foodPhotos = [heroPhoto,
  photo('chicken-tofu', {
    ...imageGen, name: '닭가슴살 두부 현미 덮밥', sourceTitle: '밤티 닭가슴살·두부 메뉴 콘셉트',
    alt: '현미밥, 구운 닭가슴살과 두부, 브로콜리를 담은 도시락의 생성 예시'
  }),
  photo('salmon-rice', {
    ...pexels, name: '구운 연어 현미 도시락', sourceTitle: 'Close up of Food in a Pan',
    author: 'Kantharos Sangsuwan', original: 'https://www.pexels.com/photo/close-up-of-food-in-a-pan-7531245/',
    originalMedia: 'https://images.pexels.com/photos/7531245/pexels-photo-7531245.jpeg',
    alt: '검은 그릇에 담긴 구운 연어와 밥, 당근과 브로콜리',
    edits: '비율 크롭, 양옆 여백 추가, 채도 소폭 보정, 크기 조절과 WebP 변환'
  }),
  photo('beef-veg', {
    ...pexels, name: '소고기 구이 채소 도시락', sourceTitle: 'Bowl with Rice, Broccoli and Meat',
    author: 'ROMAN ODINTSOV', original: 'https://www.pexels.com/photo/bowl-with-rice-broccoli-and-meat-5836630/',
    originalMedia: 'https://images.pexels.com/photos/5836630/pexels-photo-5836630.jpeg',
    alt: '밥 위에 소고기와 브로콜리를 담은 한 그릇',
    edits: '비율 크롭, 밝기·채도 소폭 보정, 크기 조절과 WebP 변환'
  }),
  photo('pumpkin-oat', {
    ...imageGen, name: '단호박 귀리 도시락', sourceTitle: '밤티 단호박·귀리 메뉴 콘셉트',
    alt: '검은 도시락 용기에 담은 익힌 귀리와 단호박, 호박씨의 생성 예시'
  }),
  photo('pollock-soup', {
    kind: 'real', platform: 'Wikimedia Commons', name: '황태 달걀 국밥', sourceTitle: 'Hwangtae-haejang-guk.jpg',
    author: 'Jinho Jung', original: 'https://commons.wikimedia.org/wiki/File:Hwangtae-haejang-guk.jpg',
    originalMedia: 'https://upload.wikimedia.org/wikipedia/commons/a/a4/Hwangtae-haejang-guk.jpg',
    license: 'CC BY-SA 2.0 Generic', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/',
    creditRequired: true, alt: '검은 뚝배기에 담긴 맑은 황태국과 달걀, 파',
    edits: '비율 크롭, 밝기·채도 소폭 보정, 크기 조절과 WebP 변환 · 파생본 CC BY-SA 2.0'
  }),
  photo('chicken-rice', {
    ...pexels, name: '닭가슴살 채소 현미밥', sourceTitle: 'Healthy Meal Prep with Chicken and Broccoli',
    author: 'IARA MELO', original: 'https://www.pexels.com/photo/healthy-meal-prep-with-chicken-and-broccoli-30635713/',
    originalMedia: 'https://images.pexels.com/photos/30635713/pexels-photo-30635713.jpeg',
    alt: '닭고기와 밥, 브로콜리를 담은 손에 든 한 끼 용기',
    edits: '비율 크롭, 채도 소폭 보정, 크기 조절과 WebP 변환'
  })
];

const byMealId = new Map(foodPhotos.filter(photo => photo.mealId).map(photo => [photo.mealId, photo]));
export const mealPhotoFor = id => byMealId.get(id);
