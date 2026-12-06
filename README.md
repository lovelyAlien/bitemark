# BiteMark

쌓아두고 안 보게 되는 학습용 북마크를 한 입씩 소화하게 만드는 프로젝트.

지금은 크롬 북마크 전체를 트리로 보고, 원하는 폴더나 링크를 골라 통계를 확인하고 JSON으로 내보내는 **크롬 확장 프로그램**이다.
앞으로 정기 다이제스트 발송과 정리(삭제·이동)까지 확장한다. 방향은 [docs/ROADMAP.md](docs/ROADMAP.md)에 있다.

## 구조

```
bitemark/
├── extension/          크롬 확장 프로그램 (Manifest V3, 빌드 없음)
│   ├── manifest.json
│   ├── background.js   툴바 아이콘 클릭 시 탐색기 탭 열기
│   ├── page.html/css/js 탐색기 화면
│   └── icons/          icon.svg 원본과 16/32/48/128 PNG
└── docs/
    └── ROADMAP.md      아이디어와 단계별 계획
```

## 실행

1. 크롬 주소창에 `chrome://extensions`를 입력한다.
2. 오른쪽 위 **개발자 모드**를 켠다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누르고 `extension/` 폴더를 선택한다.
4. 퍼즐 아이콘에서 BiteMark를 고정하고, 아이콘을 누르면 탐색기가 새 탭으로 열린다.

코드를 고친 뒤에는 `chrome://extensions`의 BiteMark 카드에서 새로고침(↻)을 누른다.

## 기능 (v0.1)

- 전체 북마크 트리. 폴더를 체크하면 하위 링크 전체가 선택되고, 일부만 선택하면 중간 상태로 표시된다.
- 제목·URL 검색과 검색 결과 일괄 선택
- 선택 항목 통계: 개수, 한 번도 안 연 링크, 90일 넘게 묵고 안 연 링크, 중복 URL, 추가 시점 분포, 많이 저장한 사이트, 가장 오래된 링크
- 선택 항목 JSON 내보내기
- 선택 상태는 `chrome.storage.local`에 저장된다.

북마크를 읽기만 하고 수정하거나 삭제하지 않는다.

## 권한

| 권한 | 용도 |
|---|---|
| `bookmarks` | 북마크 읽기 |
| `storage` | 선택 상태 저장 |

## 내보내기 형식

```json
{
  "exportedAt": "2026-12-01T08:45:00.000Z",
  "count": 7,
  "fullySelectedFolders": ["Bookmarks bar / 학습"],
  "bookmarks": [
    {
      "id": "8",
      "title": "Kafka 글 1",
      "url": "https://www.confluent.io/blog/post-1",
      "folderPath": "Bookmarks bar / 학습 / Kafka",
      "dateAdded": "2026-12-01T08:45:32.923Z",
      "dateLastUsed": null
    }
  ]
}
```

`dateLastUsed`는 북마크를 눌러서 연 기록만 반영되고 Chrome 114부터 기록된다. 주소창에 직접 입력해서 연 경우는 `null`일 수 있다.
