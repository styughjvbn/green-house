CREATE TABLE auction_matching_rules (
    version bigint PRIMARY KEY CHECK (version > 0),
    rules jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'object')
);

INSERT INTO auction_matching_rules (version, rules) VALUES (1, '{
  "version": 1,
  "varietyAliases": {"온시알로하":"알로하","핑크레이디1":"핑크레이디","지고베타디움":"지고베타","기타":"혼합"},
  "printedNamesAllowMemo": ["CA15","럭키","핑크레이디","핑크러브","레니마커스","덴","연","혼합","해피송","미니퍼플","아리송","알로하","트리포라레이디","지고베타"],
  "genusAliases": {"온시디움1":"온시디움"},
  "memoAliases": [
    {"market":"음성","genus":"온시디움","source":"레이디","varieties":["트리포라레이디"]},
    {"market":"음성","genus":"카틀레야","source":"레이디","varieties":["핑크레이디"]},
    {"market":"음성","genus":null,"source":"퍼플","varieties":["미니퍼플"]},
    {"market":"음성","genus":"온시디움","source":"퍼플","varieties":[]},
    {"market":"음성","genus":"카틀레야","source":"아리송,핑크","varieties":["핑크러브","미니퍼플","아리송","핑크러브·미니퍼플·아리송"]}
  ],
  "markets": [
    {"market":"음성","inheritMemo":true,"readMemoVariety":true,"maxRounds":6,
     "gradeOrder":["QUALITY","GRADE","MEMO"],"ignoredPrintedGrades":["특","특상"]},
    {"market":"유통(양재)","inheritMemo":false,"readMemoVariety":false,"maxRounds":6,
     "gradeOrder":["VARIETY_SUFFIX","QUALITY","GRADE","MEMO"],"ignoredPrintedGrades":[]}
  ]
}'::jsonb);
