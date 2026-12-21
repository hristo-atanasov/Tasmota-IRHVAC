"""The Tasmota Irhvac climate component."""

from pathlib import Path

from homeassistant.components.http import StaticPathConfig


async def async_setup(hass, config):
    """Expose the optional bundled Lovelace card."""
    await hass.http.async_register_static_paths([
        StaticPathConfig(
            "/tasmota_irhvac/tasmota-irhvac-card.js",
            str(Path(__file__).parent / "frontend" / "tasmota-irhvac-card.js"),
            False,
        )
    ])
    return True
