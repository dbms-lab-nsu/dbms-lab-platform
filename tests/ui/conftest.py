import os

import pytest


@pytest.fixture(scope="session", params=[1440, 375, 390], ids=["desktop", "mobile-375", "mobile-390"])
def viewport_width(request):
    return request.param


@pytest.fixture(scope="session")
def browser_context_args(browser_context_args, viewport_width):
    return {
        **browser_context_args,
        "base_url": os.getenv("UI_BASE_URL", "http://localhost:3000"),
        "viewport": {
            "width": viewport_width,
            "height": 900 if viewport_width == 1440 else 844,
        },
        "is_mobile": viewport_width != 1440,
        "has_touch": viewport_width != 1440,
        "locale": "ru-RU",
        "color_scheme": "light",
    }
