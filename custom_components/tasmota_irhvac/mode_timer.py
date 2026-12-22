"""Persistent, one-shot mode timers, executed by Home Assistant."""

import asyncio
from datetime import timedelta
import logging

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)


class ModeTimer:
    """Own one pending mode change per climate entity."""

    def __init__(self, entity):
        self._lock = asyncio.Lock()
        self.entity = entity
        self.pending = None
        self._generation = 0
        self._cancel = None
        self._store = Store(entity.hass, 1, f"tasmota_irhvac.timer.{entity.entity_id}")

    async def async_restore(self):
        """Restore future timers; do not replay actions missed while HA was off."""
        saved = await self._store.async_load()
        if not saved:
            return
        when = dt_util.parse_datetime(saved.get("ends_at", ""))
        if (when is None or when.tzinfo is None or when <= dt_util.utcnow()
                or saved.get("hvac_mode") != "off"
                or "off" not in self.entity.hvac_modes
                or saved.get("run_mode", "off") not in self.entity.hvac_modes):
            await self._store.async_save(None)
            return
        self.pending = saved
        self._arm(when)

    async def async_start(self, hvac_mode, minutes):
        """Start a mode now and schedule Off; Off only schedules shutdown."""
        if hvac_mode not in self.entity.hvac_modes or "off" not in self.entity.hvac_modes:
            raise HomeAssistantError(f"Unsupported HVAC mode: {hvac_mode}")
        if hvac_mode != "off" and not self.entity.available:
            raise HomeAssistantError("Climate entity is unavailable")
        async with self._lock:
            when = dt_util.utcnow() + timedelta(minutes=minutes)
            pending = {"hvac_mode": "off", "run_mode": hvac_mode, "ends_at": when.isoformat()}
            await self._store.async_save(pending)
            self.close()
            self.pending = pending
            self._arm(when)
            self.entity.async_write_ha_state()
            if hvac_mode != "off":
                try:
                    await self.entity.async_set_hvac_mode(hvac_mode)
                except Exception as err:
                    # A failed send may already have reached the AC. Keep its off deadline.
                    raise HomeAssistantError(
                        "Could not confirm the mode change; the off timer remains scheduled"
                    ) from err
                finally:
                    self.entity.async_write_ha_state()

    def _arm(self, when):
        pending = self.pending
        generation = self._generation

        async def finished(_now):
            async with self._lock:
                # A replacement/cancellation may already have invalidated this callback.
                if self.pending is not pending or generation != self._generation:
                    return
                self._cancel = None
                self.pending = None
                try:
                    await self._store.async_save(None)
                except Exception:
                    # A storage failure must not prevent the promised shutdown.
                    _LOGGER.exception("Could not clear mode timer storage for %s", self.entity.entity_id)
                try:
                    if not self.entity.available:
                        raise HomeAssistantError("Climate entity is unavailable")
                    await self.entity.async_set_hvac_mode(pending["hvac_mode"])
                except Exception:  # Report once; never retry a possibly sent IR command.
                    _LOGGER.exception("Mode timer failed for %s", self.entity.entity_id)
                finally:
                    self.entity.async_write_ha_state()

        self._cancel = async_track_point_in_utc_time(self.entity.hass, finished, when)

    async def async_cancel(self):
        """Cancel without changing the current climate mode."""
        async with self._lock:
            await self._store.async_save(None)
            self.close()
            self.pending = None
            self.entity.async_write_ha_state()

    def close(self):
        """Remove the listener, preserving storage for reload/restart."""
        self._generation += 1
        if self._cancel is not None:
            self._cancel()
            self._cancel = None
