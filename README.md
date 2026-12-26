# DailyTrolly — Python edition

The original grocery storefront is now served by a Python/Flask API with
SQLite-backed persistence. The responsive HTML/CSS/JavaScript storefront is
preserved and talks to the Python server over same-origin JSON endpoints.
Product catalogue, trolley, accounts, delivery addresses, orders, and
notifications persist in `dailytrolly.sqlite3`.

## Run locally

Install Python 3.10 or newer. On macOS, double-click
`Start_DailyTrolly.command`; it creates a virtual environment, installs Flask,
and starts the server. Keep the Terminal window open, then open
<http://127.0.0.1:5000>. To start it from Terminal, run
`python3 -m pip install -r requirements.txt` and then `python3 app.py`.

Do not open `index.html` directly. Cart and checkout actions require the
Python API, and the page explains how to start the server if opened as a file.

The database is created and seeded from the supplied 285-product catalogue on
first start. When the bundled catalogue changes, the product list and trolley
are replaced; accounts, addresses, and order history are kept. To use a
different database path, set `DAILYTROLLY_DATABASE`.
Set `DAILYTROLLY_SECRET_KEY` to a long random value to keep sign-in cookies
valid across restarts. `DAILYTROLLY_HOST` and `DAILYTROLLY_PORT` configure the
local server address.

## Included storefront features

- Product search, category and deal browsing, product details, variants, and
  quantity-aware trolley
- Demo mobile OTP sign-in, profile, saved addresses, COD checkout, order
  history, reorder, and notifications
- Admin product and order management, plus image upload
- SQLite persistence and server-side validation
- Bundled, workbook-linked product photos served locally; no external image
  host is needed to view the catalogue

Use the admin test mobile `9000000000` to view the demo admin dashboard. OTPs
are displayed by the app so the demo works without an SMS provider. This
authentication is for local demonstration only: connect a real SMS/OTP
provider and implement production-grade account, payment, deployment, and
operational security before exposing the app publicly. Payments are COD only.

## Tests

Run the API regression tests from this folder with
`python -m unittest discover -s tests -v`.

## Photos

Only the 28 photos linked in the supplied workbook are bundled with the
catalogue. Products without a workbook-linked photo use their category icon.
Products marked `Check` with a price are available; products marked
`Price missing` remain unavailable until priced. All rows are preserved in
the catalogue source.

`products_variants.csv` is the catalogue source. After editing it, rebuild the
bundled catalogue with `node scripts/build-catalog.js`.
