# API 가이드

## 1. 기준 문서

API 상세 명세는 OpenAPI를 기준으로 관리한다.

```text
docs/api/openapi.yaml
docs/api/slices/*.openapi.yaml
```

두 명세는 직접 수정하지 않는다. Controller와 요청/응답 DTO를 구현한 뒤 Springdoc 결과로 전체 명세와 slice를 함께 다시 만든다.

```bash
# 테스트 프로필의 임시 H2 DB로 백엔드를 실행해 생성
python3 scripts/generate_openapi.py

# 이미 실행 중인 백엔드를 이용해 생성
python3 scripts/generate_openapi.py --url http://localhost:8080/api-docs

# 프론트 TypeScript schema 갱신
cd frontend
npm run api:types
```

기본 생성 과정은 `openApiRun` Gradle task와 테스트 프로필의 메모리 H2 DB를 사용하며 로컬 PostgreSQL에 의존하지 않는다. `AUTH_ENABLED=false`로 임시 백엔드를 실행한다. 분할 스크립트는 모든 operation이 controller tag 기준으로 정확히 하나의 slice에 포함되는지 검사하며, 새 controller tag의 매핑이 없으면 실패한다.

CI에서는 `python3 scripts/generate_openapi.py --timeout 300`으로 실행한다. 최초 Gradle 의존성 다운로드·컴파일·Spring 기동을 같은 제한 시간에 포함하기 때문에 로컬 기본값인 120초보다 길게 둔다. 생성 실패와 계약 drift 검사는 그대로 유지한다.

전체 명세와 slice를 저장할 때 `properties` 키는 이름순으로 정렬한다. Springdoc 실행 환경에 따라 필드 탐색 순서가 달라도 동일한 생성 결과를 유지하며, 배열 순서와 필드 타입·제약조건은 변경하지 않는다. `api-contract` CI는 생성 순서 회귀 테스트와 명세·TypeScript 재생성 후 drift 검사를 수행한다.

프론트는 생성된 schema 중 API enum과 capability 타입을 사용한다. 전체 API client는 생성하지 않는다. `npm run check`는 `openapi.yaml`과 `shared/api/generated/openapi.d.ts`의 drift를 검사한다.

## 2. 주요 그룹

| 파일 | 역할 |
|---|---|
| `auth.openapi.yaml` | 로그인, 로그아웃, 현재 사용자, 농장 업무일자·시간대 조회 |
| `farm-structure.openapi.yaml` | 하우스, 물리 배드, 논리 구역, 난 묶음 조회 |
| `farm-status.openapi.yaml` | 농장 현황 맵, 선택 범위 조회, 대시보드 요약 |
| `orchid-command.openapi.yaml` | 난 묶음 생성, 분갈이 작업, 수정, 배치 |
| `orchid-mutation.openapi.yaml` | 난 묶음 Mutation 원장의 헤더, Entry 전후 상태와 관계 조회 |
| `inventory.openapi.yaml` | 품종 CRUD/삭제, 자재 CRUD/삭제, 입고 기록 생성/수정/포트작업/취소, 목록 페이지네이션 |
| `orchid-collection.openapi.yaml` | 난 묶음 사용자 그룹과 소속 관리 |
| `derived-orchid-group.openapi.yaml` | 품종·년생·화분 크기 기준 자동 그룹 조회 |
| `work.openapi.yaml` | 작업 유형과 등록·실행 capability metadata |
| `work-operation.openapi.yaml` | 범위별 작업 실행과 난 묶음 통합 이력 |
| `partner.openapi.yaml` | 거래처, 정산 설정 |
| `sales.openapi.yaml` | 판매 전표, 경매 판매 전표 |
| `ai.openapi.yaml` | AI 전표 추출 (조회 전용) |
| `analytics.openapi.yaml` | 판매·거래처·작업 분석 |
| `auction.openapi.yaml` | 경매 lot, 결과 입력, 상태 변경, 후속 처리·반환 도착, 수량 보정, 경매 대금, 수집 팩스 조회 |
| `payment.openapi.yaml` | 입금 확인, 거래처 잔액, 입금 이벤트 |

## 3. 판매/경매 API 규칙

전표는 기존 `id`로 식별하며 별도 `slipNumber`를 제공하지 않는다. 전표 목록과 수납 대상 검색의 숫자 검색어는 전표 ID와 일치 조회한다. 과거 생성 receipt의 `slipNumber`는 저장 원문을 보존하고 재전송 응답을 읽을 때만 제외한다. 기존 요청 키·입력 지문은 변경하지 않는다.

`POST /api/sales-slips`의 재전송에는 `Idempotency-Key` header와 입력을 그대로 유지한다. 일반·경매 생성 모두 같은 키의 최초 응답을 `201`로 재조회하며, 입력 변경은 `409 / SALES_CREATE_REQUEST_KEY_CONFLICT`다. JSON 필드 순서는 비교에 영향이 없지만 품목·배분 배열 순서와 null/명시 기본값은 구분한다. 생성 namespace 전체에서 유일한 키를 사용하며 UUID를 권장한다. 키의 길이·validation은 Sales slice와 Controller를 기준으로 확인한다. 키 생략 호출은 수납을 함께 기록하지 않는 호환용이며 재전송 때 신규 전표가 추가된다. 일반 판매 생성의 최초 수납을 함께 기록할 때는 키가 필수다. 수납을 생략한 과거 지문은 유지하고, 최초 수납을 포함한 요청은 금액·날짜·방법도 같은 키의 입력 일치 검사에 포함한다.

응답 유실·오류 뒤에는 키를 바꾸지 않는다. 서버 rollback 뒤에는 같은 키로 수정된 입력을 다시 접수할 수 있지만, 앞선 성공이 있으면 입력 변경을 거절한다. 최초 응답은 생성 당시 snapshot이며 현재 상태·업무 가능 여부는 상세로 다시 확인한다. 생성 키는 수정·상태 변경·입금 키와 독립적이다.

일반 판매 전표:

- `salesType = DIRECT`
- `partnerId` 필수
- `items` 필수
- `auctionShipmentId` 사용 안 함
- `salesStatus = 작성중 | 출고 완료`; 취소는 생성이 아니라 상태 변경 API로 처리

경매 판매 전표:

- `salesType = AUCTION`
- `partnerId`는 `AUCTION_HOUSE` 거래처여야 함
- `items` 필수
- `salesStatus = 작성중 | 출하 완료`
- `작성중` 저장 시에는 allocation 예약만 반영
- `출하 완료` 시 `AuctionShipment`, `AuctionShipmentLot` 생성
- `auctionShipmentId`는 생성 요청에서 사용하지 않음

전표 상세의 allocation은 예약 반영 전 `creationSnapshot`과 출고·출하 재고 차감 전 `outboundSnapshot`을 제공한다. 작성중은 출고 스냅샷이 없고, 완료 전표는 두 시점의 값을 현재 난 묶음 정보와 독립적으로 반환한다. `MIGRATED_CURRENT_STATE`는 migration 시점의 현재 값으로 복원된 기존 자료라는 의미다.

즉, 현재 기준 경매 흐름은 `기존 출하 기록 선택 후 전표 생성`이 아니라 `전표를 먼저 저장하고 출하 완료 시 출하 기록과 lot 생성`이다.

프론트 입력 기본 날짜는 공개 `GET /api/auth/context`의 `businessDate`를 사용한다.
응답 `timeZone`은 현재 `Asia/Seoul`이며 브라우저의 `Date#toISOString()` 날짜를 업무일자로 사용하지 않는다.

수집 팩스 결과는 `GET /api/auction-results/groups`와 `GET /api/auction-results/rows`에서 조회한다. 목록은 필터에 맞는 경매일·경매장 묶음의 전체 건수를 반환한다. 목록과 상세는 독립적으로 페이지를 이동하며, 경매번호 검색은 문자열의 정확한 일치를 사용한다. 화면은 주기 수집으로 로컬에 저장된 행을 읽는다. 전용 연결 미설정 시 `sourceConfigured=false`를 반환한다.

`GET /api/auction-results/{id}`는 원본·비교용 값·현재 lot 후보, 묶음 매칭 근거 또는 검토 사유와 확정 가능 여부를 반환한다. 이후 수집 경매 이력이 있어도 날짜별 수량 검증을 통과한 판매 LOT는 수동 확정 후보에 포함한다. 이후 경매가 존재하는 과거 유찰 후보는 검토용으로 노출한다. `/corrections`는 관측 버전과 정정 사유를, `/confirm`은 관측 버전·정정 ID·lot별 수량을 받는다. 변경된 관측 또는 정정 ID로 확정하면 `409 / COLLECTED_RESULT_CHANGED`, 현재 가능 수량을 초과하면 `409 / COLLECTED_RESULT_CAPACITY_CHANGED`를 반환한다.

결과 상세는 결과와 후보 LOT의 원문 규격을 보존하며 비교용 정규화 규격을 함께 제공한다. 인증된 `GET /api/auction-results/{id}/source-image`는 수집 결과의 원본 TIFF를 현재 행의 페이지에서 열고 PNG로 반환한다. 페이지를 지정해 문서의 다른 쪽을 볼 수 있다. 원본 저장소가 연결되지 않았거나 원본이 없으면 `404`를 반환한다.

`GET /api/auction-lots/{id}/matching-context`는 진입 LOT의 출하일을 기준으로 같은 경매장의 전표 그룹, 경매 결과 그룹, 저장된 배분을 조회한다. 출하 전표는 출하일 전후 한 달, 경매 결과는 출하일부터 한 달 뒤까지 조회한다. `POST /api/auction-lots/{id}/matching-context/confirm`은 같은 기준 범위 안에서 선택한 단일 LOT와 복수 결과의 관측·정정 버전을 받는다. 선택 행의 전량을 경매일 순으로 한 트랜잭션에서 배분한다. 이미 같은 LOT에 전량 배분된 같은 관측은 재전송 시 다시 기록하지 않는다. 기존 `/api/auction-results/{id}/confirm`은 한 결과의 여러 LOT 배분에서 사용한다.

통합 경매 대사는 `GET /api/auction-matching/entry`에 `lotId` 또는 `resultId` 하나를 보내 경매장과 진입 기준일을 확인한다. `GET /api/auction-matching/shipments`와 `GET /api/auction-matching/results`는 `marketId`와 `anchor`, `direction`으로 최대 10개 묶음을 조회한다. `anchor`는 날짜와 묶음 키를 슬래시로 잇는다. 이전·다음 조회는 범위의 첫·마지막 키를 제외하고 이어서 읽는다. 반대편 범위와 관계없이 불러온 행의 저장된 연결과 상대 날짜를 반환한다. `POST /api/auction-matching/confirm`은 작업 대상 LOT와 결과의 관측·정정 버전으로 확정한다. 같은 경매장·출하일과 실제 경매일 간격·현재 가능 수량을 기존 방식으로 검증한다.

`POST /api/auction-results/auto-match`는 음성·양재의 미확정 결과를 경매장별로 계산한다. 사람 검토가 필요한 행은 검토 사유를 저장해 목록 필터에 반영하고, 그 외 단일 LOT 배분이 결정된 행을 확정한다. 행별로 현재 관측·정정 버전과 lot 수량을 검증한다. 응답의 검토 필요 건수는 이번 실행에서 검토로 분류한 미연결 행의 수다. 재실행하면 아직 미연결인 행을 계산한다.

`GET /api/auction-results/auto-match/preview`는 연결 예정 건수, 검토 예정 건수, 적용 규칙 버전을 반환한다. `POST /api/auction-results/auto-match`에 미리보기의 `rulesVersion`을 보내면 규칙 변경 시 `409 / AUCTION_MATCHING_RULES_CHANGED`로 응답한다. 관리자 설정의 `GET`·`PUT /api/auction-matching-rules`로 새 규칙 버전을 관리한다. 수정 시 읽어온 버전을 보내며 다른 수정이 먼저 반영됐으면 같은 충돌 코드를 반환한다.

`POST /api/auction-lots/{id}/results/{lineId}/confirm-failure`는 화면에서 본 유찰 추정 수량을 받아 현재 LOT 상세를 반환한다. 대사 결과로 수량이 줄거나 추정이 취소됐으면 `409 / AUCTION_INFERRED_FAILURE_CHANGED`로 응답한다. 같은 수량으로 다시 확인하면 최초 확인 이력을 유지한다.

경매 결과 입력:

- `POST /api/auction-lots/{id}/results`
- `attemptStatus`는 `SOLD`, `PARTIALLY_SOLD`, `FAILED`, `RETURN_INFERRED`
- `SOLD`, `PARTIALLY_SOLD`는 `resultLines` 필요
- `FAILED`, `RETURN_INFERRED`는 서버가 대기 수량 기준 결과 행을 자동 생성

경매 결과 입력·반환 확인의 재전송은 같은 lot·endpoint의 `idempotencyKey`와 입력을 그대로 보낸다. 같은 키·같은 입력은 최초 처리 응답을 반환하고, 다른 입력은 `409 / AUCTION_REQUEST_KEY_CONFLICT`로 거절한다. 전량 처리 후에도 원래 요청을 재전송할 수 있다. 실제 다음 경매·추가 반환에는 새 키를 사용한다. 응답 유실 뒤 입력을 바꿔 새 키로 전송하기 전에는 현재 상세와 이전 처리 결과를 확인해야 한다. 최초 응답은 당시 상태이므로 후속 업무가 있으면 상세를 다시 조회한다.

경매 lot의 직접 수량 보정은 응답 capability를 기준으로 표시하고 서버가 잠금 후 재검증한다. 경매 결과·반환 확인 뒤 실제 수량 변경은 `409 / AUCTION_QUANTITY_ADJUSTMENT_LOCKED`다. V39 이전 이력·Receipt에 없는 수량 snapshot이나 capability는 현재 lot 값으로 추정하지 않으며, replay 후 현재 판단에는 상세를 다시 조회한다.

수동 입금 확인:

- 일반 판매 전표와 경매 대금 입금 요청은 대상별 `idempotencyKey`가 필수다.
- 받은 전액을 원본 수납으로 기록하고 대상 잔액까지만 배분한다. 초과액은 같은 거래처의 미배분 잔액으로 남는다. 잔액이 0원인 대상의 새 요청은 거절한다.
- 같은 키·금액·입금일 재요청은 중복 입금으로 처리하지 않는다.
- 같은 대상·키를 다른 금액 또는 입금일에 재사용하면 `409 / IDEMPOTENCY_KEY_REUSED`를 반환한다. 기존 `400 / VALIDATION_ERROR`에서 변경된 계약이다. 외부 소비자는 status/code 분기를 함께 갱신한다. 키 충돌을 받으면 기존 입금 결과를 확인하고 실제 추가 입금에만 새 키를 사용한다.

경매 대금 조회는 `/api/auction-proceeds/page`와 단건 경로를 사용한다. 제공 금액과 미확인 잔액의 null을 유지하고 입금 가능 여부는 서버 capability로 판단한다. 원본 결과 참조·실제 입금은 대금 계약을 따르며 기존 정산 ID를 새 대금 ID로 사용하지 않는다. 파생 정산 조회·재계산·입금 경로는 제거했다.

입금 이력은 `/api/partner-payment-events/page`를 사용한다. 입금만 표시할 때는 이벤트 유형을 서버 필터로 지정해야 페이지 총건수와 내용이 일치한다. 유형을 생략하면 연결 이벤트를 포함한 전체 원장을 조회한다. 기존 `/api/partner-payment-events`는 최신 500개 이벤트로 제한된 호환 경로다.

거래처 관리 목록은 `/api/business-partners/page`, 선택지는 `/api/business-partners/options`를 사용한다. 선택지 검색·필터도 서버 페이지 조회 전에 적용한다. 검색 결과 밖의 선택값은 `/api/business-partners/{partnerId}/option`으로 표시하며 비활성 여부를 함께 확인한다. 기존 `/api/business-partners`는 활성 거래처 최대 500건의 호환 목록이다.

## 4. 공통 응답

성공:

```json
{
  "data": {},
  "message": null
}
```

에러:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "요청 값이 올바르지 않습니다.",
    "details": []
  }
}
```

프론트엔드 공통 `requestApi`는 실패를 `ApiError`로 변환하며 HTTP status, `error.code`, `error.details`를 그대로 보존한다. 화면 메시지만 필요한 경우 `getApiErrorMessage`를 사용하고, 업무 분기는 문자열 메시지가 아닌 status와 code를 기준으로 한다.

오류 선택 기준은 다음과 같다.

- 필수 값·형식·범위 오류는 `400 / VALIDATION_ERROR`다. 입금의 초과금액 등 기존 업무 검증도 이 계약을 유지한다.
- 같은 처리 범위·멱등 키에 다른 입력을 보낸 요청은 `409`다. Work·보정·실사·수동 입금은 `IDEMPOTENCY_KEY_REUSED`를 사용하며 판매/입고 생성·경매의 기존 도메인별 충돌 code도 유지한다. 서로 다른 대상/경로에서 키가 같다는 이유만으로 충돌시키지 않는다.
- 새 업무의 현재 상태 충돌은 명시적인 도메인 code를 가진 `409`로 구별한다. 기존 업무의 모든 `IllegalArgumentException`을 일괄 변환하지 않는다. DB 잠금/버전 충돌은 `409 / CONCURRENT_MODIFICATION`, 제약 위반은 `409 / DATA_INTEGRITY_CONFLICT`이며 입력 비교로 확인한 키 충돌과 구분한다.
- 난 묶음 생성 취소(`DELETE /api/orchid-groups/{id}`)가 연결 데이터로 막히면 `409 / ORCHID_GROUP_LINKED_TO_ACTIVE_WORK`(취소되지 않은 작업) 또는 `409 / ORCHID_GROUP_IN_USE_{INBOUND|WORK_OPERATION|SALES}`(사용처별)를 반환한다. 기존 `409 / CONFLICT`에서 code만 구체화됐다.
- 처리 중 예상하지 못한 서버 오류는 `500 / INTERNAL_ERROR`이며 같은 `ErrorResponse` 형식을 사용한다. 클라이언트는 결과 미확정으로 보고 멱등 키가 있는 요청은 같은 키·입력으로 재전송한다. 인증·인가와 Spring MVC 표준 오류(404·405·415 등)는 기존 status를 유지한다.

## 5. 변경 체크리스트

- Controller 요청/응답 DTO
- Service 트랜잭션 경계
- Entity 관계와 DB 반영
- 프론트 요청 payload
- `python3 scripts/generate_openapi.py` 실행
- seed 데이터 영향

난 묶음 관리 화면은 `GET /api/farm-status/orchid-management/bed-order`로 전체 다이 순서만 한 번 조회하고, `GET /api/farm-status/orchid-management`에서는 현재 viewport의 상세 데이터만 조회한다. 두 초기 요청은 서로 독립적이므로 병렬 실행한다.

## 6. 신규 작업 실행 API 범위

기간 작업 실행 API는 난 묶음 범위의 일반 기록형 작업과 자리 이동·분갈이·분주·합식·폐기 계획, 입고 기록 범위의 포트 작업 계획을 지원한다. 대상 미리보기, 생성, 기간·상태·범위별 목록, 상세, 대상별 진행·실행·건너뛰기, 작업 시작·일시중지·재개·취소·완료, 난 묶음 통합 이력을 제공한다.

작업과 대상 응답의 `availableActions`는 현재 상태, 미완료 대상, 전용 workflow, 남은 수량을 반영한 서버 판정값이다. 프론트는 버튼 문구와 dialog를 action에 매핑하고 상태 enum으로 가능 여부를 재구성하지 않는다. 실행 API는 요청 시점에 규칙을 다시 검증한다.

`GET /api/work-operations`의 `view=MANAGEMENT`는 계획·진행 중·일시중지 작업과 농장 기준 오늘 상태가 변경된 작업을 반환한다. `view=ALL` 또는 생략은 상태와 관계없이 전체 작업을 반환한다.

작업 목록과 캘린더 응답은 `WorkOperationSummaryResponse`를 사용한다. 진행률과 전체 작업 `availableActions`는 포함하지만 대상 배열은 포함하지 않는다. 사용자가 작업을 선택하면 `GET /api/work-operations/{workOperationId}`로 `WorkOperationResponse`를 조회해 대상별 상태와 action을 표시한다.

`PATCH /api/work-operations/{workOperationId}/title`은 상태와 관계없이 작업명을 수정한다. 작업명은 공백일 수 없고 최대 150자이며 앞뒤 공백은 제거한다.

`GET /api/work-operations/{workOperationId}/relations?kind=CREATION_BATCH|LINKED`는 배지를 선택했을 때만 생성 묶음 또는 명시적으로 연관된 작업 묶음 요약을 반환한다. `LINKED`는 부모와 자식 중 어느 작업을 기준으로 조회해도 같은 묶음 전체를 반환한다. 전체 목록의 필터·정렬·페이지는 변경하지 않는다.

대상 미리보기와 작업 생성 요청에서 `sourceScopeType = DERIVED_GROUP`이면 `sourceDerivedGroupKey`를 사용한다. 이는 품종·년생·화분 크기로 만든 자동 그룹의 복합 식별자이며, `sourceScopeType`의 문자열 표현이나 저장된 범위 Entity의 ID가 아니다. 작업 목록의 `sourceScopeType`·`sourceScopeId`는 저장된 작업 원본 범위를 필터링하고, 작업 이력의 `historyScopeType`·`historyScopeId`는 현재 조회할 농장 구조 또는 난 묶음 범위를 지정한다.

`GET /api/work-operations/{workOperationId}/details`는 완료 작업 화면용 정형 상세를 반환한다. `fields`는 작업 유형별 입력값을 표시용 키·라벨·값으로 변환하고, `executions`는 `WorkAppliedEffect`에 보존된 모든 실행 회차를 원본 투입·결과 난 묶음·수량/상태 변화·손실·위치 필드로 변환한다. `corrections`는 보정 사유와 난 묶음별 수량·상태 전후값을 시간순으로 반환한다. 클라이언트는 저장된 `details`, `commandDetails`, `resultDetails` JSON 키를 직접 해석하지 않는다. 과거 기록에 저장되지 않은 값은 응답에서 `null` 또는 빈 목록으로 유지한다.

`GET /api/work-operations/{workOperationId}/graph`는 `detail=WORK|MUTATION|LINEAGE`, `depth`,
`maxNodes`로 작업 중심 관계 그래프를 반환한다. 기본 `WORK`는 생성 출처와 명시적 작업 선후 관계만
포함하고, `MUTATION`은 직접 효과의 상태 revision, `LINEAGE`는 depth 범위의 연결 상태 체인을 추가한다.
동일 Receipt에서 생성된 형제 작업은 포함하지 않는다. 작업 상세는 `MUTATION` 응답을 투입·잔류·결과
난 묶음 흐름으로 변환하며, `LINEAGE`는 개발용 Mutation 테스트에서만 사용한다. 응답은 내부 Receipt
key와 사용자 멱등 키를 노출하지 않는다.

`GET /api/work-operations/{workOperationId}/void-eligibility`는 완료된 구조 변경의 원본 Mutation,
SOURCE/RESULT와 무효화 차단 사유를 반환한다. `POST /api/work-operations/{workOperationId}/void`는 실행
시 조건을 다시 검증하고 원본 상태 복원과 결과 생성을 함께 보상한다. 성공한 작업은 `VOIDED`가 되며
응답의 `voidedAt`, `voidReason`, `voidMutationId`로 보상 기록을 추적한다.

`POST /api/orchid-groups/{orchidGroupId}/reconciliations`는 현장에서 확인한 수량·상태·논리 구역·배치를
현재 상태로 반영한다. 별도 `RECONCILIATION` 작업과 Mutation이 생성되고 전후 snapshot과 사유가 작업
효과에 보존된다.

대상 완료와 구조 변경 실행에는 `completedDate`를 전달하고, 전체 작업 완료에도 완료 요청 본문의 `completedDate`를 전달한다. 화면 기본값은 농장 기준 오늘이며 오늘 이전 날짜로 수정할 수 있다. 포트 작업은 `pottingDate`를 대상과 전체 작업의 완료일로 함께 사용한다. 기존 호출 호환을 위해 일반 대상·전체 완료에서 날짜를 생략하면 농장 기준 오늘로 처리한다.

`POST /api/work-operations/record`는 농장 전체, 동, 물리 배드, 논리 구역, 난 묶음 범위의 기록형 작업을 대상 스냅샷과 함께 즉시 완료한다. 직접 자리 이동도 완료된 `WorkOperation`과 작업 효과로 기록하며 모든 작업 이력 API는 `WorkOperation` 계약을 사용한다.

일반 계획 생성의 `POST /api/work-operations`와 `/api/work-operations/batch`, 일반 완료 기록의 `/api/work-operations/record`는 선택형 `Idempotency-Key` header를 지원한다. 세 경로의 키 범위는 독립적이므로 재전송은 경로·키·입력을 그대로 유지한다. 같은 요청은 최초 응답을 `201`로 반환하고 다른 입력은 `409 / IDEMPOTENCY_KEY_REUSED`다. Work의 기존 지문 규칙대로 JSON object 순서와 숫자 소수 자릿수는 정규화하고 배열 순서·문자열·null/명시값은 구분한다. 키는 기존 Work 규칙대로 앞뒤 공백 제거 후 1~100자이며 빈/공백/초과 길이는 `400 / VALIDATION_ERROR`다. 키 생략 생성은 재전송 중복 방어 대상이 아니다.

일반 생성의 replay는 최초 대상·진행 상태·capability를 보존하며 현재 유형 비활성화나 작업명·상태·취소를 반영한 최신 상세가 아니다. 이후 업무 판단에는 현재 상세를 조회한다. 기존 실행·구조 변경·포트 Receipt는 저장한 작업 ID의 현재 상세를 반환하는 계약을 유지한다. 응답 유실·오류 뒤에는 키를 임의 변경하지 않으며 rollback 뒤에는 같은 키로 입력을 수정해 접수할 수 있다. 일반 등록 화면의 계획/완료 기록 키는 별도로 유지하고 성공 응답 확인 직후 해제한다.

구조 변경 작업 기록은 유형별 전체 결과 요청을 사용한다.

- `POST /api/work-operations/structure-change-records`: 분갈이·분주·합식의 전체 원본과 N:M 결과를 즉시 완료
- `POST /api/work-operations/structure-change-records/batch`: 혼합 품종 원본을 품종별 기록 요청으로 묶어 한 트랜잭션에서 완료
- `POST /api/work-operations/discard-records`: 선택한 모든 난 묶음의 폐기 수량·사유를 품종별 완료 작업 목록으로 생성
- `POST /api/work-operations/inbound-potting-records`: 선택한 모든 입고 기록의 포트 결과를 품종별 완료 작업으로 저장

각 경로는 작업 aggregate 생성과 효과 적용을 하나의 트랜잭션으로 처리한다. 결과 검증이 실패하면 중간 계획을 남기지 않는다. 자리 이동·분갈이·분주·합식·폐기는 여러 품종이 포함되면 품종별 개별 작업으로 생성한다.

`GET /api/work-history?historyScopeType={historyScopeType}&historyScopeId={historyScopeId}&page={page}&size={size}`는 `HOUSE`, `PHYSICAL_BED`, `BED_ZONE`, `ORCHID_GROUP` 범위의 직접·전파 이력을 서버에서 통합해 페이지로 반환한다. `page`는 0부터 시작하고 `size`는 기본 20, 최대 100이다. 동일 작업은 한 번만 반환하며 최신 작업일과 작업 ID 역순으로 정렬한다. 요약 화면은 첫 페이지 일부만 사용하고 난 묶음 상세는 10건 단위로 페이지를 전환한다. 기존 난 묶음별 전체 이력 경로는 호환용으로 유지한다.

신규 입고 등록은 입고 기록 대상을 가진 완료 상태의 `WorkOperation`을 생성한다.

`POST /api/inbound-records`의 재전송에는 `Idempotency-Key` header와 입력을 그대로 유지한다. 모든 입고 유형에서 같은 키·입력은 최초 응답을 `201`로 반환하고, 다른 입력은 `409 / INBOUND_CREATE_REQUEST_KEY_CONFLICT`다. JSON property 순서는 비교에 영향이 없지만 null/명시값과 배치 좌표의 소수 자릿수는 구분한다. 키의 길이·validation은 Inventory slice와 Controller를 기준으로 확인한다. 판매 생성과 namespace가 독립적이며 각 입고 생성에는 UUID를 권장한다. 키 생략 호출은 재전송 중복 방어 대상이 아니다.

응답 유실·오류 뒤에는 키를 바꾸지 않는다. rollback 뒤에는 같은 키로 수정된 입력을 접수할 수 있지만 앞선 성공이 있으면 거절한다. 생성 재조회는 현재 수정·취소·포트 상태를 반영한 상세가 아니라 최초 응답이므로 이후 업무 판단은 현재 상세에서 확인한다. 생성 키는 수정·취소·포트 실행 키와 독립적이다.

자리 이동·분갈이·분주·합식·입고 포트 작업은 계획 생성 시 대상을 스냅샷으로 확정하되 위치나 구조를 변경하지 않는다. 자리 이동·분갈이·분주·합식 실행 회차는 `POST /api/work-operations/{workOperationId}/structure-change-executions`에서 같은 품종의 계획 대상 일부와 원본별 투입 수량을 하나의 풀로 합친 뒤 복수 결과를 생성하고 누적 작업 수량을 갱신한다. 결과 요청은 직접 원본 ID를 받지 않으며 기존 `sourceOrchidGroupIds` 입력은 호환상 무시한다. `attributeSourceOrchidGroupId`는 기존 결과 속성 상속 기준만 전달하며 수량 배분이나 직접 계보를 뜻하지 않는다. 기존 단일 대상 분갈이·분주 요청은 내부 변환 후 같은 N:M 실행 코어를 사용하고, 기존 합식 완료 API는 이전 클라이언트 호환용이다.

`GET /api/orchid-groups/{orchidGroupId}/lineage`의 `transformations`는 저장된 실행 회차별 원본 목록·결과 목록·총 투입·총 결과·손실을 반환한다. `sources`와 `results`는 단일 원본 및 기존 직접 계보 호환 필드다.

분갈이·분주·합식 실행에서 원본 일부만 작업하면서 기존 배치의 뒤쪽 자리를 재사용하려면 `sources`의 `releasedStartPosition`, `releasedEndPosition`에 원본에서 비울 연속 구간을 전달한다. 비울 구간은 현재 원본 배치의 끝과 맞닿아야 하며, 서버는 원본 배치를 앞쪽 잔여 구간으로 줄인 뒤 해당 자리에 결과 난 묶음을 생성한다. 두 필드를 생략하면 원본 배치 범위는 수량이 줄어도 유지된다.

입고 포트 작업의 미완료 대상은 입고 기록을 최신 정보의 기준으로 사용한다. 작업 실행 시 최신 입고 정보를 대상 스냅샷으로 확정하며, 완료된 작업은 이후 입고 기록이 수정되어도 실행 시점 정보를 유지한다. 입고 기록을 조회할 수 없으면 기존 대상 스냅샷을 표시한다.

유리병 모종 입고는 포트 예정일 유무와 관계없이 `POTTING_PENDING`으로 관리하고, 임시 보관 위치는 `tempLocation`으로 표현한다. 포트 작업 계획에 포함되면 `POTTING_IN_PROGRESS`로 전환하고, 포트 작업을 취소하거나 대상을 건너뛰면 `POTTING_PENDING`으로 복귀한다. 결과 난 묶음이 없는 입고 기록을 취소하면 연결된 입고 작업과 아직 실행되지 않은 포트 작업 대상도 같은 트랜잭션에서 취소한다.

입고 수정은 난 묶음 생성·배치 완료 전에만 허용한다. `InboundRecordResponse.editable`은 서버가 판정한 수정 가능 여부이며, 화면은 상태 조합을 다시 추론하지 않고 이 값을 사용한다. 취소된 입고는 물리 삭제하지 않으며, 상태 조건이 없는 전체 목록에도 포함한다. `status=CANCELED`를 지정하면 취소 이력만 조회한다.

입고 화면의 포트 작업 실행·취소 동작은 `InboundRecordResponse.availableActions`를 기준으로 표시한다. `EXECUTE_POTTING`은 활성 생성 묶음이 없는 미취소 유리병 모종 입고에만 제공한다. `VOID_POTTING`은 `POST /api/inbound-records/{inboundRecordId}/potting-void`로 포트 작업의 생성 Mutation을 보상하고 유리병 모종 입고를 `POTTING_PENDING`으로 되돌린다. `CANCEL`은 기존 입고 취소 API를 사용하며, 즉시 배치 입고는 입고 생성 Mutation을 보상하고, 배치 완료 유리병 모종은 포트 작업을 먼저 보상한 뒤 입고를 `CANCELED`로 전환한다. 같은 포트 작업에 여러 입고가 포함되면 일부 대상만 실행된 상태에서도 보상은 작업 전체에 적용되며 미실행 대상도 닫는다. 포트 취소의 같은 멱등 키·사유 재요청은 다시 실행하지 않으며, 이후 새로 실행한 포트 작업에도 영향을 주지 않는다. 같은 키의 사유 변경은 `409`로 거부한다. 생성 결과에 후속 작업·판매·다른 외부 참조가 있으면 취소하지 않는다.

즉시 배치 입고의 난 묶음 속성은 입고 최상위 필드가 아닌 `placement`에 전달한다. 입고 응답의 `createdOrchidGroups`는 `OrchidGroup.inboundRecord`로 연결된 결과를 반환하며, 실제 수량·화분·년생·배치 위치는 이 결과를 기준으로 확인한다. 유리병 모종의 `pottingDate`는 입고 컬럼이 아니라 결과 난 묶음 생성 Mutation의 `effectiveBusinessDate`에서 파생하며, 생성 이력이 `BASELINE`만 있는 과거 묶음은 날짜를 추정하지 않는다.

입고 관리 화면의 즉시 실행은 `POST /api/work-operations/inbound-potting-executions`를 사용한다. 같은 입고 기록이 활성 포트 작업 계획에 포함되어 있으면 해당 계획의 대상을 실행하고, 계획이 없을 때만 단일 대상 `WorkOperation`을 새로 생성한다. 다중 대상 계획은 실행한 대상만 완료하고 나머지 대상을 유지한다. 요청의 `results`에 결과별 수량·화분·년생·배치 위치를 전달하며 한 번의 포트 작업으로 여러 난 묶음을 생성할 수 있다. 기존 `POST /api/inbound-records/{inboundRecordId}/potting`은 호환 응답인 `InboundRecordResponse`를 유지하면서 내부적으로 같은 실행기를 사용한다.

분갈이·분주·합식·포트 작업 하나에는 한 품종의 대상만 포함할 수 있다. 작업 등록 화면에서 여러 품종을 함께 선택하면 품종별 작업으로 자동 분리하고, 여러 작업이 생성될 때는 작업명에 품종명을 덧붙인다. API에 혼합 품종 대상을 직접 전달하면 요청을 거부한다.

폐기는 대상별 완료 요청의 `resultDetails.discardQuantity`만큼 현재 가용 수량에서 차감한다. 일부 폐기는 기존 상태와 잔여 수량을 유지하고, 전량 폐기는 수량 0과 `폐기` 상태로 전환한다. 입력한 폐기 수량과 관계없이 해당 난 묶음의 폐기 처리는 한 번의 대상 실행으로 완료된다.

완료된 구조 변경 작업의 보정은 `POST/GET /api/work-operations/{workOperationId}/corrections`로 실행·조회한다. 생성 요청의 `workDate`는 원본 작업일 보정값으로 사용하며 날짜만 변경하는 보정도 허용한다. `orchidGroupAdjustments`에는 원본 작업이 만든 결과 난 묶음만 지정할 수 있다. `cancelResultCreation=true`는 결과 난 묶음 하나를 수량 0과 `생성 취소` 상태로 전환하며 수량·상태 또는 작업일 보정과 한 요청에 섞을 수 없다. 보정은 원본 작업의 감사 이벤트로 반환하며 독립 작업을 생성하지 않는다. 상세와 보정 조회는 같은 정형 이벤트 계약을 사용한다. 날짜만 보정할 때는 난 묶음 조정 목록을 비울 수 있다. 작업 목록·캘린더의 보정 유무 조건은 실제 서버 페이지 조회에 적용한다. 후속 운영 데이터가 연결된 결과와 예약 수량을 침해하는 변경은 거부한다.

## AI 전표 추출

`POST /api/ai/slips/extract`는 multipart `image`로 JPEG/PNG를 받아 입력 후보를 반환한다. 저장 API가 아니며 원문·매칭 ID·금액 검산 경고를 검토한 뒤 기존 전표 생성 API를 호출한다. 내부 `/internal/ai/tools/*`는 프론트 계약이 아니며 실행별 임시 토큰이 필요하다. 동시 실행 제한·설정 누락·타임아웃·결과 오류는 안정적인 `AI_*` 코드로 구분한다.
