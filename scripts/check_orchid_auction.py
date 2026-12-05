"""Check whether public aT data confirms an orchid auction on a given date."""

import argparse
import json
from datetime import date
from urllib.parse import urlencode
from urllib.request import Request, urlopen


AT_URL = "https://flower.at.or.kr"
STATISTICS_PAGE = "/haa00_new/haa00_new.do"
STATISTICS_PATH = "/haa00_new/selectMultiAuctionList.json"
REALTIME_PAGE = "/real/real2.do"
REALTIME_PATH = "/real/getRealData1.json"
ORCHID_CODE = "3"
MARKET_CODES = {
    "고양": "7368200686",
    "부산": "1508500020",
    "양재": "0000000001",
    "음성": "3848200087",
}


def fetch_rows(path, page, params):
    request = Request(
        AT_URL + path,
        data=urlencode(params).encode(),
        headers={
            "Accept": "application/json, text/javascript, */*; q=0.01",
            "Accept-Language": "ko-KR,ko;q=0.9",
            "Origin": AT_URL,
            "Referer": AT_URL + page,
            "User-Agent": "Mozilla/5.0",
            "X-Requested-With": "XMLHttpRequest",
        },
    )
    with urlopen(request, timeout=10) as response:
        payload = json.load(response)
    rows = payload.get("list") if isinstance(payload, dict) else None
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise ValueError(f"{path}: unexpected aT response")
    return rows


def check_auction(market, auction_date):
    market_code = MARKET_CODES[market]
    date_text = auction_date.isoformat()
    result = {
        "market": market,
        "date": date_text,
        "status": "unconfirmed",
        "source": None,
        "trade_quantity": None,
    }
    grid_params = {"rows": 15, "page": 1, "sidx": "", "sord": "asc"}
    statistics = fetch_rows(
        STATISTICS_PATH,
        STATISTICS_PAGE,
        {
            **grid_params,
            "type": "day",
            "gubn[]": "1",
            "searchStrDate": date_text,
            "searchEndDate": date_text,
            "flower[]": ORCHID_CODE,
            "market[]": market_code,
        },
    )
    # The statistics grid includes subtotal rows without a date or market.
    quantity = sum(
        row["TOTQTY"]
        for row in statistics
        if row.get("DANCD") == "0"
        and row.get("SALEDATE") == date_text
        and row.get("CMPCD") == market_code
        and row.get("FLOWERGUBN") == ORCHID_CODE
        and isinstance(row.get("TOTQTY"), int)
        and row["TOTQTY"] > 0
    )
    if quantity:
        return dict(result, status="confirmed", source=STATISTICS_PATH, trade_quantity=quantity)

    if market == "고양":
        return result

    compact_date = auction_date.strftime("%Y%m%d")
    realtime = fetch_rows(
        REALTIME_PATH,
        REALTIME_PAGE,
        {
            **grid_params,
            "cmpCd": market_code,
            "flowerCd": ORCHID_CODE,
            "searchSaleDate": compact_date,
            "itemCd": "",
            "itemCd2": "",
            "sido": "",
        },
    )
    if any(
        row.get("SALEDATE") == compact_date
        and row.get("CMPCD") == market_code
        and row.get("MEJANG") == ORCHID_CODE
        and isinstance(row.get("QTY"), int)
        and row["QTY"] > 0
        and isinstance(row.get("COST"), int)
        and row["COST"] > 0
        for row in realtime
    ):
        return dict(result, status="confirmed", source=REALTIME_PATH)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("date", type=date.fromisoformat, metavar="YYYY-MM-DD")
    parser.add_argument("--market", choices=MARKET_CODES, help="defaults to all four markets")
    args = parser.parse_args()

    markets = [args.market] if args.market else MARKET_CODES
    results = []
    exit_code = 0
    for market in markets:
        try:
            results.append(check_auction(market, args.date))
        except (OSError, ValueError) as error:
            results.append(
                {
                    "market": market,
                    "date": args.date.isoformat(),
                    "status": "lookup_failed",
                    "error": str(error),
                }
            )
            exit_code = 1

    print(json.dumps(results, ensure_ascii=False, indent=2))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
