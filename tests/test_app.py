import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

import app as backend


class DailyTrollyAPITests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        backend.DATABASE = Path(self.temp_dir.name) / "test.sqlite3"
        self.client = backend.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_database_uses_wal_mode_for_better_reader_writer_locking(self):
        response = self.client.get("/api/products")
        self.assertEqual(response.status_code, 200)
        with closing(sqlite3.connect(backend.DATABASE, timeout=1)) as connection:
            mode = connection.execute("PRAGMA journal_mode").fetchone()[0]
        self.assertEqual(mode.lower(), "wal")

    def sign_in(self, client, mobile):
        response = client.post("/api/auth/request-otp", json={"mobile": mobile})
        self.assertEqual(response.status_code, 200)
        code = response.get_json()["dev_otp"]
        response = client.post(
            "/api/auth/verify-otp",
            json={"mobile": mobile, "otp": code},
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))

    def test_catalog_is_complete_and_uses_local_photos(self):
        response = self.client.get("/api/products")
        self.assertEqual(response.status_code, 200)
        active_products = response.get_json()["products"]
        catalog_products = backend.initial_state()["products"]
        self.assertEqual(len(catalog_products), 285)
        self.assertEqual(len(active_products), 181)
        self.assertEqual(sum(not p["is_active"] for p in catalog_products), 104)
        products_with_photos = [p for p in catalog_products if p["image_url"]]
        for product in products_with_photos:
            image_url = product["image_url"]
            self.assertTrue(image_url.startswith("/static/assets/images/"))
            self.assertTrue((backend.ROOT / image_url.lstrip("/")).is_file())
        boost = next(p for p in catalog_products if p["source_product_id"] == "KS0142")
        self.assertEqual(boost["image_url"], "/static/assets/images/products/teaandcoffee/boost_5.jpeg")
        response = self.client.get(boost["image_url"])
        self.assertEqual(response.status_code, 200)
        response.close()

        rice = next(p for p in catalog_products if p["source_product_id"] == "KS0001")
        self.assertEqual(
            [v["unit_label"] for v in rice["variants"]],
            ["50 g", "100 g", "200 g", "250 g", "500 g", "1 kg", "2 kg", "26 kg"],
        )
        self.assertEqual(
            next(v for v in rice["variants"] if v["unit_label"] == "500 g")["selling_price"],
            45,
        )
        atta = next(p for p in catalog_products if p["source_product_id"] == "KS0016")
        self.assertEqual([v["unit_label"] for v in atta["variants"]], ["1 kg", "2 kg", "5 kg"])
        self.assertFalse(any(v["unit_label"] == "50 g" for v in atta["variants"]))

    def test_selected_pack_size_is_added_with_catalog_price(self):
        product = next(p for p in backend.initial_state()["products"] if p["id"] == 1001)
        variant = next(v for v in product["variants"] if v["unit_label"] == "500 g")
        response = self.client.post("/api/trolley/items", json={
            "product_id": product["id"],
            "variant_id": variant["id"],
            "delta": 1,
        })
        self.assertEqual(response.status_code, 200)
        item = response.get_json()["items"][0]
        self.assertEqual(item["unit"], "500 g")
        self.assertEqual(item["selling_price"], variant["selling_price"])

    def test_priced_check_products_are_available_but_unpriced_products_are_not(self):
        catalog_products = backend.initial_state()["products"]
        checked = next(p for p in catalog_products if p["source_product_id"] == "KS0042")
        unpriced = next(p for p in catalog_products if p["source_product_id"] == "KS0084")
        self.assertEqual(checked["source_status"], "Check")
        self.assertEqual(unpriced["source_status"], "Price missing")
        self.assertTrue(checked["is_active"])
        self.assertFalse(unpriced["is_active"])
        self.assertEqual(unpriced["variants"], [])
        self.assertEqual(self.client.get(f"/api/products/{checked['id']}").status_code, 200)
        response = self.client.post("/api/trolley/items", json={
            "product_id": checked["id"],
            "delta": 1,
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get(f"/api/products/{unpriced['id']}").status_code, 404)
        response = self.client.post("/api/trolley/items", json={
            "product_id": unpriced["id"],
            "delta": 1,
        })
        self.assertEqual(response.status_code, 404)

    def test_catalog_update_replaces_old_products_and_clears_old_trolley(self):
        legacy = backend.initial_state()
        legacy["catalog_version"] = "previous-catalog-version"
        legacy["products"].append({"id": 9999, "sku": "OLD-PRODUCT"})
        legacy["trolley_items"] = [{
            "id": 1, "user_id": "guest:old", "product_id": 9999,
            "variant_id": None, "quantity": 2,
        }]
        legacy["users"] = [{"id": 1, "name": "Existing User"}]
        legacy["orders"] = [{"id": 1, "status": "Order Placed"}]
        with closing(sqlite3.connect(backend.DATABASE)) as connection:
            with connection:
                connection.execute(
                    "CREATE TABLE app_state "
                    "(id INTEGER PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL)"
                )
                connection.execute(
                    "INSERT INTO app_state VALUES (1, ?, '2026-01-01T00:00:00Z')",
                    (json.dumps(legacy),),
                )

        self.client.get("/api/products")
        with closing(sqlite3.connect(backend.DATABASE)) as connection:
            saved = json.loads(connection.execute(
                "SELECT payload FROM app_state WHERE id = 1"
            ).fetchone()[0])
        self.assertEqual(
            [p["id"] for p in saved["products"]],
            [p["id"] for p in backend.initial_state()["products"]],
        )
        self.assertNotIn(9999, [p["id"] for p in saved["products"]])
        self.assertEqual(saved["trolley_items"], [])
        self.assertEqual(saved["users"], legacy["users"])
        self.assertEqual(saved["orders"], legacy["orders"])
        lays = next(p for p in saved["products"] if p["source_product_id"] == "LY001")
        self.assertEqual(lays["name"], "Lay's Classic Salted")
        self.assertEqual(
            lays["image_url"],
            "/static/assets/images/products/LY001.jpg",
        )

    def test_guest_cart_sign_in_address_order_and_admin_access(self):
        response = self.client.post(
            "/api/trolley/items",
            json={"product_id": 1001, "delta": 2},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["item_count"], 2)

        self.sign_in(self.client, "9876543210")
        self.assertEqual(self.client.get("/api/trolley").get_json()["item_count"], 2)
        address = self.client.post("/api/addresses", json={
            "label": "Home",
            "full_name": "Test Shopper",
            "mobile": "9876543210",
            "house_no": "10",
            "street": "Market Road",
            "city": "Hyderabad",
            "state": "Telangana",
            "pincode": "500001",
            "is_default": True,
        })
        self.assertEqual(address.status_code, 200)
        order = self.client.post(
            "/api/orders",
            json={"address_id": address.get_json()["address"]["id"]},
        )
        self.assertEqual(order.status_code, 200, order.get_data(as_text=True))
        self.assertEqual(order.get_json()["order"]["status"], "Order Placed")
        self.assertEqual(len(self.client.get("/api/orders").get_json()["orders"]), 1)

        self.assertEqual(self.client.get("/api/admin/overview").status_code, 403)
        admin = backend.app.test_client()
        self.sign_in(admin, "9000000000")
        self.assertEqual(admin.get("/api/admin/overview").status_code, 200)


if __name__ == "__main__":
    unittest.main()
