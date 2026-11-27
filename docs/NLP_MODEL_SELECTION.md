# BAMT V7 한국어 NLP 모델 선정

## 선택한 모델

`minishlab/potion-multilingual-128M`의 사전학습된 Model2Vec 가중치와 토크나이저에서 한국어 서비스에 필요한 행을 모아 배포한다. 원본 리비전은 `73908c3438cf03b6a01bcb9611d62b23d0726f08`이다. 원본 모델은 BGE-M3에서 증류되었으며 모델 카드에 MIT 라이선스가 명시되어 있다. 배포 자산에 Model2Vec MIT 고지문을 포함한다. [고정 리비전 모델 카드](https://huggingface.co/minishlab/potion-multilingual-128M/blob/73908c3438cf03b6a01bcb9611d62b23d0726f08/README.md), [Model2Vec 라이선스](https://github.com/MinishLab/model2vec/blob/main/LICENSE)

## 비교

| 후보 | 공개 가중치 및 라이선스 | BAMT 적용 판단 |
| --- | --- | --- |
| Xenova multilingual-e5-small | int8 ONNX 약 118 MB, q4 약 399 MB, 별도 토크나이저 약 17 MB. 원본 E5 MIT | 문맥을 반영하는 다국어 문장 모델이다. 양자화 가중치도 BAMT 첫 사용에 부과할 전송량이 컸다. [ONNX 파일 목록](https://huggingface.co/Xenova/multilingual-e5-small/tree/main/onnx), [토크나이저](https://huggingface.co/Xenova/multilingual-e5-small/tree/main), [원본 E5](https://huggingface.co/intfloat/multilingual-e5-small) |
| Dragonkue KoEn E5 Tiny ONNX | 공개 qint8_arm64 약 38.3 MB, 일반 ONNX 약 150 MB, Apache 2.0 | 한국어와 영어를 지원한다. 공개 양자화 변환본의 브라우저 호환성은 검증하지 않았다. [모델 카드와 파일 목록](https://huggingface.co/exp-models/dragonkue-KoEn-E5-Tiny-ONNX/tree/main/onnx) |
| KoBERT | 12층, 92M 미만 파라미터, Apache 2.0 | 한국어 사전학습 인코더다. 경량 브라우저 내보내기와 문장 분류용 임베딩 검증이 필요했다. [KoBERT 공식 저장소](https://github.com/SKTBrain/KoBERT) |
| `jhgan/ko-sbert-nli` | 한국어 Sentence BERT 체크포인트, 모델 카드에서 재배포 라이선스 미확인 | 한국어 문장 유사도 후보로 검토했다. BAMT 배포에 적합한 정적 파일 세트와 가중치 재배포 조건은 확인하지 못했다. [모델 카드](https://huggingface.co/jhgan/ko-sbert-nli) |
| Potion multilingual 128M 한국어 자산 | 3,619,843바이트, gzip 측정 3,088,659바이트, MIT | BAMT와 같은 출처에서 제공하며 별도 신경망 실행 패키지 없이 CPU 브라우저에서 재현 가능하다. 한국어 정확도는 BAMT의 분리된 평가 문장으로 확인한다. [원본 모델 카드](https://huggingface.co/minishlab/potion-multilingual-128M) |

후보별 크기와 제공 형태는 공식 배포 파일을 확인했다. BAMT 의도 분류와 지연 시간은 선택한 모델에서 측정했다. 후보 간 한국어 정확도 순위를 산정하지 않았다. Transformers.js와 ONNX Runtime Web은 문맥 모델을 실행할 때 사용할 수 있다. BAMT가 선택한 Model2Vec의 정적 가중치 조회와 벡터 정규화는 Web Worker의 JavaScript에서 처리한다. WebAssembly와 WebGPU 지원 여부는 서비스 사용 조건에 포함되지 않는다. [Transformers.js 공식 문서](https://huggingface.co/docs/transformers.js/index)

## 배포 자산과 추론

- `potion-ko-i8-73908c3.bin`은 원본 500,353개 토큰 중 한글·자모, 숫자와 문장부호, 자주 쓰이는 라틴 문자 토큰을 포함한 12,780개 행을 담는다. 언어 범위는 한국어 중심으로 좁혔다.
- 폭 256인 가중치 행은 대칭 int8과 행별 float32 스케일로 저장한다. 새로 학습한 파라미터는 없다. 원본 XLM-R Unigram 어휘 점수와 Metaspace 처리를 사용하고 브라우저에서 Unicode NFKC 정규화를 적용한다. 원본 전체 토크나이저와 어휘 범위가 다르다.
- Viterbi로 고른 서브워드의 가중치 벡터를 평균 풀링하고 L2 정규화한다. 입력 접두사는 사용하지 않는다. Model2Vec의 어휘 기반 임베딩에서는 부정과 문장 내 조건 순서를 별도 규칙으로 처리해야 한다. [Model2Vec 원본 추론 코드](https://github.com/MinishLab/model2vec/blob/main/model2vec/model.py)
- 모델은 첫 자연어 분석 시 고정된 BAMT 정적 URL에서 내려받는다. 이후 브라우저가 HTTP 캐시를, 같은 페이지에서 Worker가 메모리 내 모델을 재사용한다. 모델 요청에는 입력 문장이 포함되지 않는다. 공개 모델 저장소는 개발 자산 제작 시 사용한다.
- 파싱·초기화·추론 실패 또는 제한 시간 초과 시 호출부가 기존 분석기로 대체할 수 있다. 토큰 벡터와 분류 신호는 근무 시간, 알레르기, 주문 변경 권한 같은 최종 제약을 결정하지 않는다.

## 재현

Python 3.11 이상에서 다음 두 파일의 원본을 내려받은 디렉터리를 `python scripts/prepare-nlp-model.py <원본-디렉터리>`에 전달한다. 스크립트가 두 원본의 SHA-256을 검증하고 자산을 생성한다. [고정 리비전 토크나이저](https://huggingface.co/minishlab/potion-multilingual-128M/resolve/73908c3438cf03b6a01bcb9611d62b23d0726f08/tokenizer.json), [고정 리비전 가중치](https://huggingface.co/minishlab/potion-multilingual-128M/resolve/73908c3438cf03b6a01bcb9611d62b23d0726f08/model.safetensors)

| 파일 | SHA-256 |
| --- | --- |
| `tokenizer.json` | `19f1909063da3cfe3bd83a782381f040dccea475f4816de11116444a73e1b6a1` |
| `model.safetensors` | `14b5eb39cb4ce5666da8ad1f3dc6be4346e9b2d601c073302fa0a31bf7943397` |
| `potion-ko-i8-73908c3.bin` | `d547a73126fcb396b057a6a9c9e7880e8e5b58d6aa5c7f243981315b7bdea907` |

## 실행 측정

Windows 로컬 Chrome 158 시크릿에서 같은 출처 정책으로 추론을 실행했다. 두 프로필 모두 최초 1회 모델을 내려받았고 같은 프로필에서 페이지를 다시 열었을 때 모델 HTTP 요청이 재발생하지 않았다. 세 문장의 최초 벡터가 각각 256차원인지 확인했으며, 정규화 길이는 약 1.000이었다. 추론 대기 중에도 페이지의 16ms 타이머가 진행되었다.

정식 Hugging Face 토크나이저와 원본 float32 가중치로 별도 예문 6개의 벡터를 계산해 배포 자산과 대조했다. 한국어 중심 문장 5개의 코사인 유사도는 모두 0.99996 이상이었고, 한국어와 영어를 섞은 문장은 0.88627이었다. 이 값은 선택한 한국어 어휘 및 양자화의 변환 결과를 확인한 것으로, 의도 분류 정확도는 별도 평가에서 측정한다.

| 환경 | 첫 모듈·모델 로드와 추론 3건 | 캐시 사용 페이지 재시작 | 연속 일반 문장 평균 | 연속 복합 문장 평균 |
| --- | ---: | ---: | ---: | ---: |
| 데스크톱 Chrome | 264–302 ms | 325–1,215 ms | 0.36–1.32 ms | 0.44 ms |
| 390px Chrome 에뮬레이션, CPU 4배 감속 설정 | 323–571 ms | 205–281 ms | 0.60–1.03 ms | 0.89–1.67 ms |

환경별 두 차례에 걸쳐 일반·복합 추론을 각 25회씩 측정했다. 재시작 수치는 브라우저 초기화 편차를 포함하며 캐시의 전송 생략은 HTTP 요청 수로 확인했다. 위 시간에는 공개 사이트 전송 지연이 포함되지 않는다. Chrome DevTools가 보고한 Worker의 JavaScript 힙 사용량은 데스크톱 약 5.05 MB, 모바일 에뮬레이션 약 4.82 MB였으며 별도 버퍼 저장소는 두 환경에서 약 3.98 MB였다. 이 수치는 브라우저 전체 메모리나 실제 Android 및 iPhone 기기에서의 측정을 포함하지 않는다.
