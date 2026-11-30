from __future__ import annotations

import os
from datetime import date, timedelta
from io import BytesIO
from urllib.parse import urlencode, urlsplit

import httpx
import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from matplotlib.ticker import MaxNLocator

API_BASE = os.getenv("SNAPKART_API_URL", "").rstrip("/")
origins = [item.strip().rstrip("/") for item in os.getenv("CORS_ORIGIN", "").split(",") if item.strip()]
if not origins:
    raise RuntimeError("CORS_ORIGIN must contain the exact HTTPS frontend origin")
for origin in origins:
    parsed_origin = urlsplit(origin)
    local_dev = parsed_origin.hostname in {"localhost", "127.0.0.1"} and parsed_origin.scheme == "http"
    if (not parsed_origin.scheme or not parsed_origin.netloc or parsed_origin.path not in {"", "/"}
            or parsed_origin.query or parsed_origin.fragment or parsed_origin.username or parsed_origin.password
            or (parsed_origin.scheme != "https" and not local_dev)):
        raise RuntimeError("CORS_ORIGIN must contain exact origins; production origins must use HTTPS")

app = FastAPI(title="SnapKart chart renderer", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["Authorization", "Content-Type"],
)

TERRACOTTA, PEACH, SAND = "#B85F43", "#E9A886", "#D7C1B7"
GRID, INK, MUTED = "#E9E2DE", "#261914", "#756B67"


@app.get("/health")
async def health():
    return {"ok": True, "renderer": "matplotlib"}


def require_api_config(authorization: str | None) -> str:
    if not API_BASE:
        raise HTTPException(status_code=503, detail="Chart data API is not configured")
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Sign in to view admin charts")
    return authorization


async def api_json(path: str, authorization: str):
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0)) as client:
            response = await client.get(f"{API_BASE}{path}", headers={"Authorization": authorization})
    except httpx.TimeoutException as error:
        raise HTTPException(status_code=504, detail="SnapKart data API timed out") from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="SnapKart data API is unavailable") from error
    if response.status_code >= 400:
        raise HTTPException(status_code=response.status_code, detail="Could not load authorized chart data")
    return response.json()


def valid_range(from_value: str, to_value: str) -> tuple[date, date]:
    try:
        start, end = date.fromisoformat(from_value), date.fromisoformat(to_value)
    except ValueError as error:
        raise HTTPException(status_code=400, detail="Dates must use YYYY-MM-DD format") from error
    if start > end or (end - start).days > 366:
        raise HTTPException(status_code=400, detail="Choose a valid date range of at most 367 days")
    return start, end


def png_response(figure) -> Response:
    buffer = BytesIO()
    figure.savefig(buffer, format="png", dpi=165, bbox_inches="tight", facecolor="white")
    plt.close(figure)
    return Response(content=buffer.getvalue(), media_type="image/png", headers={
        "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff"
    })


def style_axis(axis):
    axis.set_facecolor("white")
    axis.spines[["top", "right", "left"]].set_visible(False)
    axis.spines["bottom"].set_color(GRID)
    axis.tick_params(axis="y", length=0, colors=MUTED, labelsize=10, pad=8)
    axis.tick_params(axis="x", length=0, colors=MUTED, labelsize=9, pad=8)
    axis.grid(axis="y", color=GRID, linewidth=0.8)
    axis.set_axisbelow(True)


@app.get("/admin/charts/sales.png")
async def sales_chart(
    from_date: str = Query(alias="from"),
    to_date: str = Query(alias="to"),
    interval: str = Query(default="day", pattern="^(day|week|month)$"),
    metric: str = Query(default="units", pattern="^(units|revenue)$"),
    currency: str = Query(default="INR", min_length=3, max_length=3),
    authorization: str | None = Header(default=None),
):
    auth = require_api_config(authorization)
    start, end = valid_range(from_date, to_date)
    path = "/admin/analytics/sales?" + urlencode({
        "from": start.isoformat(), "to": end.isoformat(), "interval": interval
    })
    data = await api_json(path, auth)
    rows = [row for row in data.get("items", []) if row.get("currency") == currency]
    if interval == "day":
        by_date = {row["date"]: row for row in rows}
        labels = [(start + timedelta(days=i)).isoformat() for i in range((end-start).days + 1)]
        rows = [by_date.get(label, {"date": label, "unitsSold": 0, "netSalesMinor": 0}) for label in labels]
    else:
        rows.sort(key=lambda row: row.get("date", ""))

    values = [max(0, float(row.get("unitsSold", 0) or 0)) if metric == "units"
              else max(0, float(row.get("netSalesMinor", 0) or 0) / 100) for row in rows]
    labels = [row.get("date", "") for row in rows]
    fig, axis = plt.subplots(figsize=(13, 4.4), layout="constrained")
    fig.patch.set_facecolor("white")
    style_axis(axis)
    fig.suptitle("Units sold" if metric == "units" else f"Net sales ({currency})",
                 x=0.08, ha="left", color=INK, fontsize=16, fontweight="bold")
    if not rows or not any(values):
        axis.text(0.5, 0.55, "No paid sales in this period", transform=axis.transAxes,
                  ha="center", va="center", color=MUTED, fontsize=12)
        axis.set_ylim(0, 1)
        axis.set_yticks([0])
        axis.set_xticks([])
        axis.set_ylabel("Units" if metric == "units" else currency, color=MUTED, fontsize=9)
        return png_response(fig)

    x_values = list(range(len(rows)))
    axis.plot(x_values, values, color=TERRACOTTA, linewidth=2.8, marker="o", markersize=5.5,
              markerfacecolor="white", markeredgewidth=2, zorder=4)
    axis.fill_between(x_values, values, 0, color=PEACH, alpha=0.22, zorder=2)
    axis.set_ylim(bottom=0)
    axis.yaxis.set_major_locator(MaxNLocator(nbins=5, integer=metric == "units", min_n_ticks=2))
    if metric == "revenue":
        symbol = "₹" if currency == "INR" else f"{currency} "
        axis.yaxis.set_major_formatter(lambda value, _: f"{symbol}{value:,.0f}")
    axis.set_ylabel("Units" if metric == "units" else currency, color=MUTED, fontsize=9, labelpad=10)
    axis.set_xlabel("Date" if interval == "day" else "Reporting period", color=MUTED, fontsize=10, labelpad=10)
    stride = max(1, (len(labels) + 9) // 10)
    ticks = [i for i in range(len(labels)) if i % stride == 0 or i == len(labels)-1]
    axis.set_xticks(ticks)
    axis.set_xticklabels([labels[i][5:] if len(labels[i]) >= 10 else labels[i] for i in ticks])
    if len(ticks) > 7:
        axis.tick_params(axis="x", labelrotation=35)
    if len(values) <= 14:
        for i, value in enumerate(values):
            if value > 0:
                axis.annotate(f"{value:,.0f}", (i, value), xytext=(0, 5), textcoords="offset points",
                              ha="center", color=INK, fontsize=8, fontweight="bold")
    return png_response(fig)


@app.get("/admin/charts/demand.png")
async def demand_chart(
    from_date: str = Query(alias="from"),
    to_date: str = Query(alias="to"),
    limit: int = Query(default=8, ge=1, le=12),
    authorization: str | None = Header(default=None),
):
    auth = require_api_config(authorization)
    start, end = valid_range(from_date, to_date)
    path = "/admin/analytics/demand?" + urlencode({
        "from": f"{start.isoformat()}T00:00:00.000Z",
        "to": f"{end.isoformat()}T23:59:59.999Z", "limit": limit
    })
    rows = (await api_json(path, auth)).get("items", [])[:limit]
    fig, axis = plt.subplots(figsize=(10, max(3.6, 0.48*len(rows)+1.4)), layout="constrained")
    fig.patch.set_facecolor("white")
    style_axis(axis)
    fig.suptitle("Product demand signals", x=0.08, ha="left", color=INK, fontsize=16, fontweight="bold")
    if not rows:
        axis.text(0.5, 0.55, "No product activity in this period", transform=axis.transAxes,
                  ha="center", va="center", color=MUTED, fontsize=12)
        axis.set_axis_off()
        return png_response(fig)
    names = [str(row.get("product", {}).get("name", "Product"))[:34] for row in rows][::-1]
    bought = [max(0, int(row.get("purchasedUnits", 0) or 0)) for row in rows][::-1]
    carts = [max(0, int(row.get("cartAdds", 0) or 0)) for row in rows][::-1]
    scans = [max(0, int(row.get("scans", 0) or 0)) for row in rows][::-1]
    y, height = list(range(len(names))), 0.22
    purchased_bars = axis.barh([v-height for v in y], bought, height=height, color=TERRACOTTA, label="Purchased")
    cart_bars = axis.barh(y, carts, height=height, color=PEACH, label="Cart adds")
    scan_bars = axis.barh([v+height for v in y], scans, height=height, color=SAND, label="Scans")
    axis.set_yticks(y, names)
    axis.tick_params(axis="y", length=0, colors=INK, labelsize=10, pad=8)
    axis.xaxis.set_major_locator(MaxNLocator(nbins=5, integer=True))
    axis.set_xlabel("Recorded events / units", color=MUTED, fontsize=9, labelpad=8)
    axis.legend(loc="upper right", frameon=False, ncol=3, fontsize=9)
    for bars in (purchased_bars, cart_bars, scan_bars):
        axis.bar_label(bars, fmt="%d", padding=3, fontsize=8, color=INK)
    max_signal = max([*bought, *carts, *scans], default=0)
    axis.set_xlim(0, max(1, max_signal * 1.2))
    return png_response(fig)


@app.get("/admin/charts/stock.png")
async def stock_chart(
    low_stock_at: int = Query(default=5, alias="lowStockAt", ge=0, le=1000000),
    authorization: str | None = Header(default=None),
):
    auth = require_api_config(authorization)
    data = await api_json(f"/admin/inventory/summary?lowStockAt={low_stock_at}", auth)
    rows = sorted(data.get("categories", []), key=lambda row: int(row.get("units", 0) or 0))
    fig, axis = plt.subplots(figsize=(9, max(2.7, 0.42*len(rows)+1.2)), layout="constrained")
    fig.patch.set_facecolor("white")
    style_axis(axis)
    fig.suptitle("Remaining stock by category", x=0.08, ha="left", color=INK, fontsize=16, fontweight="bold")
    if not rows:
        axis.text(0.5, 0.55, "No active products in inventory", transform=axis.transAxes,
                  ha="center", va="center", color=MUTED, fontsize=12)
        axis.set_axis_off()
        return png_response(fig)
    labels = [str(row.get("category") or "Uncategorized")[:32] for row in rows]
    units = [max(0, int(row.get("units", 0) or 0)) for row in rows]
    axis.barh(labels, units, color=TERRACOTTA, height=0.62, zorder=3)
    axis.set_xlabel("Units remaining", color=MUTED, fontsize=10, labelpad=8)
    axis.xaxis.set_major_locator(MaxNLocator(nbins=5, integer=True))
    axis.set_xlim(left=0)
    for index, (row, value) in enumerate(zip(rows, units)):
        products = int(row.get("productCount", 0) or 0)
        axis.annotate(f"{value:,} units · {products} products", (value, index), xytext=(6, 0),
                      textcoords="offset points", va="center", color=INK, fontsize=9)
    return png_response(fig)
