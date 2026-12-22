"""Run with python -m unittest discover -s tests in a Home Assistant environment."""
import importlib.util
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, MagicMock, patch

# Load directly: no MQTT connection or integration setup is needed.
_spec = importlib.util.spec_from_file_location(
    'mode_timer', Path(__file__).resolve().parents[1] /
    'custom_components/tasmota_irhvac/mode_timer.py')
module = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(module)
NOW = datetime(2026, 1, 1, tzinfo=timezone.utc)


class ModeTimerTests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.entity = MagicMock(entity_id='climate.test', hvac_modes=['off', 'cool', 'dry'], available=True)
        self.entity.async_set_hvac_mode = AsyncMock()
        self.store = MagicMock(async_load=AsyncMock(return_value=None), async_save=AsyncMock())
        self.callbacks = []
        self.cancel = MagicMock()
        def track(hass, callback, when):
            self.callbacks.append((callback, when))
            return self.cancel
        for name, value in [('Store', MagicMock(return_value=self.store)),
                            ('async_track_point_in_utc_time', track)]:
            p = patch.object(module, name, value)
            p.start()
            self.addCleanup(p.stop)
        p = patch.object(module.dt_util, 'utcnow', return_value=NOW)
        p.start()
        self.addCleanup(p.stop)
        self.timer = module.ModeTimer(self.entity)

    async def test_run_starts_now_and_turns_off_once(self):
        await self.timer.async_start('dry', 15)
        self.entity.async_set_hvac_mode.assert_awaited_once_with('dry')
        self.entity.async_set_hvac_mode.reset_mock()
        callback, when = self.callbacks[-1]
        self.assertEqual(when, NOW + timedelta(minutes=15))
        await callback(when)
        await callback(when)
        self.entity.async_set_hvac_mode.assert_awaited_once_with('off')
        self.assertIsNone(self.timer.pending)
        self.store.async_save.assert_awaited_with(None)

    async def test_cancel_invalidates_queued_callback(self):
        await self.timer.async_start('off', 5)
        callback, when = self.callbacks[-1]
        await self.timer.async_cancel()
        await callback(when)
        self.entity.async_set_hvac_mode.assert_not_awaited()
        self.cancel.assert_called_once()

    async def test_replace_invalidates_old_callback(self):
        await self.timer.async_start('off', 5)
        old_callback, when = self.callbacks[-1]
        await self.timer.async_start('cool', 10)
        self.entity.async_set_hvac_mode.assert_awaited_once_with('cool')
        self.entity.async_set_hvac_mode.reset_mock()
        await old_callback(when)
        self.entity.async_set_hvac_mode.assert_not_awaited()
        await self.callbacks[-1][0](when)
        self.entity.async_set_hvac_mode.assert_awaited_once_with('off')

    async def test_unsupported_mode_preserves_timer(self):
        await self.timer.async_start('off', 5)
        previous = self.timer.pending
        with self.assertRaises(module.HomeAssistantError):
            await self.timer.async_start('heat', 5)
        self.assertIs(self.timer.pending, previous)
        self.cancel.assert_not_called()

    async def test_future_timer_restored_without_command(self):
        saved = {'hvac_mode': 'off', 'run_mode': 'cool', 'ends_at': (NOW + timedelta(hours=1)).isoformat()}
        self.store.async_load.return_value = saved
        await self.timer.async_restore()
        self.assertEqual(self.timer.pending, saved)
        self.assertEqual(len(self.callbacks), 1)
        self.entity.async_set_hvac_mode.assert_not_awaited()

    async def test_expired_and_invalid_timers_discarded(self):
        for saved in [
            {'hvac_mode': 'off', 'ends_at': NOW.isoformat()},
            {'hvac_mode': 'heat', 'ends_at': (NOW + timedelta(hours=1)).isoformat()},
            {'hvac_mode': 'off', 'ends_at': 'invalid'},
            {'hvac_mode': 'cool', 'ends_at': (NOW + timedelta(hours=1)).isoformat()},
            {'hvac_mode': 'off', 'ends_at': '2026-01-02T00:00:00'},
        ]:
            self.store.async_load.return_value = saved
            await self.timer.async_restore()
            self.assertIsNone(self.timer.pending)
        self.assertFalse(self.callbacks)

    async def test_unavailable_entity_is_not_retried(self):
        await self.timer.async_start('off', 1)
        self.entity.available = False
        with self.assertLogs(module._LOGGER, level='ERROR'):
            await self.callbacks[-1][0](NOW)
        self.entity.async_set_hvac_mode.assert_not_awaited()
        self.assertIsNone(self.timer.pending)

    async def test_send_failure_clears_timer(self):
        await self.timer.async_start('off', 1)
        self.entity.async_set_hvac_mode.side_effect = module.HomeAssistantError('MQTT down')
        with self.assertLogs(module._LOGGER, level='ERROR'):
            await self.callbacks[-1][0](NOW)
        self.assertIsNone(self.timer.pending)
        self.store.async_save.assert_awaited_with(None)

    async def test_unload_invalidates_queued_callback(self):
        await self.timer.async_start('off', 5)
        callback, when = self.callbacks[-1]
        saved = self.timer.pending
        self.timer.close()
        await callback(when)
        self.entity.async_set_hvac_mode.assert_not_awaited()
        self.assertIs(self.timer.pending, saved)

    async def test_off_timer_does_not_change_mode_until_expiry(self):
        await self.timer.async_start('off', 30)
        self.entity.async_set_hvac_mode.assert_not_awaited()
        await self.callbacks[-1][0](NOW)
        self.entity.async_set_hvac_mode.assert_awaited_once_with('off')

    async def test_cancel_run_keeps_current_mode(self):
        await self.timer.async_start('cool', 30)
        callback, when = self.callbacks[-1]
        await self.timer.async_cancel()
        await callback(when)
        self.entity.async_set_hvac_mode.assert_awaited_once_with('cool')

    async def test_unavailable_run_preserves_existing_timer(self):
        await self.timer.async_start('off', 30)
        previous = self.timer.pending
        self.entity.available = False
        with self.assertRaises(module.HomeAssistantError):
            await self.timer.async_start('cool', 10)
        self.assertIs(self.timer.pending, previous)
        self.entity.async_set_hvac_mode.assert_not_awaited()

    async def test_storage_failure_does_not_start_ac(self):
        self.store.async_save.side_effect = OSError('disk full')
        with self.assertRaises(OSError):
            await self.timer.async_start('cool', 10)
        self.entity.async_set_hvac_mode.assert_not_awaited()
        self.assertIsNone(self.timer.pending)

    async def test_start_send_failure_retains_off_deadline(self):
        self.entity.async_set_hvac_mode.side_effect = module.HomeAssistantError('MQTT down')
        with self.assertRaisesRegex(module.HomeAssistantError, 'off timer remains scheduled'):
            await self.timer.async_start('cool', 10)
        self.assertEqual(self.timer.pending['hvac_mode'], 'off')
        self.entity.async_set_hvac_mode.side_effect = None
        self.entity.async_set_hvac_mode.reset_mock()
        await self.callbacks[-1][0](NOW)
        self.entity.async_set_hvac_mode.assert_awaited_once_with('off')

    async def test_expiry_storage_failure_still_turns_off(self):
        await self.timer.async_start('off', 1)
        self.store.async_save.side_effect = OSError('disk full')
        with self.assertLogs(module._LOGGER, level='ERROR'):
            await self.callbacks[-1][0](NOW)
        self.entity.async_set_hvac_mode.assert_awaited_once_with('off')
        self.assertIsNone(self.timer.pending)
