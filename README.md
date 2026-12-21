[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg?style=for-the-badge)](https://github.com/custom-components/hacs)
# Tasmota-IRHVAC
Home Assistant platform for controlling IR Air Conditioners via Tasmota IRHVAC command and compatible hardware

This is my new platform, that can **control hunderds of Air Conditioners**, out of the box, via **Tasmota IR transceivers**. It is based on the latest ***“tasmota-ircustom.bin” v8.1*** (tested successfully with Tasmota-ir v10.0.0). Currently it **works on Home Assistant 0.94 (may be some newer too) and from 0.103.x right to the latest 0.110.0 at this time** (Tested successfully with Home Assistant 2021.12.2)
The schematics to make such Tasmota IR Transceiver is shown on the picture. I recommend not to put this 100ohm resistor that is marked with light blue X. If you’re planning to power the board with microUSB and you have pin named *VU* connect the IRLED to it instead of *VIN*.

![image1](/images/schematics.jpeg)

Tasmota configuration looks like this:

![image2](/images/tasmota_config.jpeg)

After configuration open Tasmota console, point your AC remote to the IR receiver and press the button for turning the AC on.

If everything in the above steps is made right, you should see a line like this (example with Fujitsu Air Conditioner):

```javacript
{'IrReceived': {'Protocol': 'FUJITSU_AC', 'Bits': 128, 'Data': '0x0x1463001010FE09304013003008002025', 'Repeat': 0, 'IRHVAC': {'Vendor': 'FUJITSU_AC', 'Model': 1, 'Power': 'On', 'Mode': 'fan_only', 'Celsius': 'On', 'Temp': 20, 'FanSpeed': 'Auto', 'SwingV': 'Off', 'SwingH': 'Off', 'Quiet': 'Off', 'Turbo': 'Off', 'Econo': 'Off', 'Light': 'Off', 'Filter': 'Off', 'Clean': 'Off', 'Beep': 'Off', 'Sleep': -1}}}
```

If vendor is not *‘Unknown’* and you see the *‘IRHVAC’* key, containing information, you can be sure that it will work for you.

Next step is to download the files from this repo, get the folder named *"tasmota_irhvac"* and place it in your *"custom_components"* folder.
Reastart Home Assistant!
After restart add the config from *"configuration.yaml"* in your *"configuration.yaml"* file, but don’t save it yet, because you’ll need to replace all values with your speciffic AC values.
Using your remote and the IR Transceiver do the following steps to find your AC values that you have to fill in. You can find these values by looking in the console for them. They will appear in the ‘IrReceived’ JSON line (mentioned earlier).
Cycle trough all of your AC modes and write them in supported_modes. I have left some possible values commented.

Cycle trough your fan speeds and and write them down in supported_fan_speeds

If your AC doesnt support horizontal swinging remove *-"horizontal"* and *-"both"* from *supported_swing_list*

Enter your *hvac_model*

Change the *“min_temp”* and *“max_temp”* values with your AC min and max temp.
*target_temp* is the initial target temp. 26 is default value and if you don’t want to change it, you can just remove the line.
*away_temp* is the temp that will be set in away mode. If you don’t want to change it or you don’t need it you can remove that line.
You can also remove all lines that doesn’t need to be changed and are marked with “optional”.
Change the *name* with the desired name.
After you finish with the config, save it and restart Home Assistant. Once restarted you can add in LovelaceUI a new *thermostat card* and select the newly integrated AC.

This is a pic of 2 of my Tasmota IR transceivers, that I have mounted under my ACs so when using the ACs remote they have direct visual and update the state in Home Assistant (yes, it can do that too).

![image2](/images/multisensors.jpeg)

As an addition you can add these 2 scripts from *scripts.yaml* in your *scripts.yaml* and use them to send all kind of HEX IR codes and RAW IR codes, by just naming your multisensors using room name (lowercase) and the word “Multisensor”. Like *“kitchenMultisensor”* or *“livingroomMultisensor”*.

```yaml
ir_code:
  sequence:
  - data_template:
      payload: '{"Protocol":"{{ protocol }}","Bits": {{ bits }},"Data": 0x{{ data }}}'
      topic: 'cmnd/{{ room }}Multisensor/irsend'
    service: mqtt.publish
ir_raw:
  sequence:
  - data_template:
      payload: '0, {{ data }}'
      topic: 'cmnd/{{ room }}Multisensor/irsend'
    service: mqtt.publish
```

You can then use these scripts, for the exmple, in a *button card*. Create a new card, put inside it the content of the *card_configuration.yaml*, change *bits:*, *data:*, *protocol:* and *room:* with your desired values and test it. :)

```yaml
cards:
  - cards:
      - action: service
        color: white
        icon: 'mdi:power'
        name: Turn On Audio HEX
        service:
          action: ir_code
          data:
            bits: 12
            data: A80
            protocol: SONY
            room: kitchen
          domain: script
        style:
          - color: white
          - background: green
          - '--disabled-text-color': white
        type: 'custom:button-card'
      - action: service
        color: white
        icon: 'mdi:power'
        name: Turn Off Audio HEX
        service:
          action: ir_code
          data:
            bits: 12
            data: E85
            protocol: SONY
            room: kitchen
          domain: script
        style:
          - color: white
          - background: red
          - '--disabled-text-color': white
        type: 'custom:button-card'
      - action: service
        color: white
        icon: 'mdi:power'
        name: Test AC Raw
        service:
          action: ir_raw
          data:
            data: >-
              3290, 1602,  424, 390,  424, 390,  424, 1232,  398, 390,  424,
              1212,  420, 390,  424, 390,  424, 390,  424, 1232,  398, 1234, 
              398, 390,  424, 390,  426, 390,  424, 1232,  400, 1230,  398,
              392,  424, 390,  426, 390,  426, 390,  424, 390,  424, 390,  424,
              390,  424, 392,  424, 390,  424, 392,  424, 390,  424, 390,  424,
              390,  424, 1232,  398, 390,  424, 390,  426, 390,  424, 390,  424,
              392,  424, 390,  424, 392,  426, 1230,  400, 390,  424, 390,  426,
              390,  424, 390,  424, 1232,  400, 1232,  398, 1232,  398, 1232, 
              400, 1232,  398, 1232,  400, 1232,  400, 1232,  400, 390,  426,
              390,  424, 1206,  424, 390,  424, 390,  424, 392,  424, 390,  424,
              392,  424, 390,  426, 390,  424, 390,  424, 1230,  402, 1230, 
              402, 390,  424, 390,  424, 1230,  402, 390,  424, 390,  424, 390, 
              424, 390,  424, 390,  426, 390,  424, 1230,  402, 1228,  402,
              390,  424, 390,  424, 390,  426, 390,  424, 390,  426, 390,  424,
              390,  424, 390,  426, 390,  426, 390,  424, 390,  424, 390,  426,
              390,  424, 390,  424, 392,  426, 390,  424, 390,  424, 392,  424,
              390,  424, 390,  424, 390,  424, 390,  424, 390,  424, 390,  424,
              390,  424, 390,  426, 390,  426, 390,  424, 390,  424, 392,  424,
              390,  424, 390,  424, 390,  424, 390,  424, 392,  424, 390,  424,
              390,  424, 390,  426, 390,  424, 392,  424, 390,  424, 392,  424,
              390,  424, 390,  424, 1228,  404, 388,  424, 390,  424, 392,  424,
              1228,  404, 1228,  402, 1228,  402, 390,  426, 1228,  402, 390, 
              424, 390,  424
            room: bedroom
          domain: script
        style:
          - color: white
          - background: blue
          - '--disabled-text-color': white
        type: 'custom:button-card'
    type: vertical-stack
type: vertical-stack
```

More info about parts needed and discussion about it: [IN THIS HA COMMUNITY THREAD](https://community.home-assistant.io/t/tasmota-mqtt-irhvac-controler/162915/31)

## Optional thermostat card with mode timers

The bundled card keeps temperature, fan, and swing controls together with the HVAC
mode buttons. Tap a mode to select it immediately. **Hold a mode for 550 ms** to
open its timer modal: power schedules **Off**, the water drop schedules **Dry**, and the
snowflake schedules **Cool**. Right-click or focus a mode and press **Shift+Enter**
(or Shift+Space) to open the same controls. Escape closes the timer modal.

Choose 1, 5, 10, 15, 30, or 60 minutes, or enter a whole number from 1 to 1440,
then press **Start timer**. The centered modal dims the dashboard and keeps
keyboard focus inside it. Escape, the close button, or clicking the backdrop closes
it. Opening the modal does not change the current mode.
There is one pending timer per AC; starting another replaces it. The active timer
appears inside the card and can be reopened to cancel it. The card keeps its normal size while the modal is open.

1. Install/update this integration and restart Home Assistant.
2. In dashboard Resources, add `/tasmota_irhvac/tasmota-irhvac-card.js` as a
   **JavaScript module**. When updating the card, append a version query string
   (for example `?v=2`) and reload the dashboard.
3. Add a manual card:

   ```yaml
   type: custom:tasmota-irhvac-card
   entity: climate.living_room_ac
   name: Living room AC
   ```

Timers execute in **Home Assistant**, so the dashboard can be closed. Future
deadlines are restored after a restart. Deadlines missed while Home Assistant was
stopped are discarded rather than replayed. An unavailable device or failed IR
send is logged once and is not retried. Successful sending cannot confirm that an
IR-only AC physically received the command. Manual mode changes leave a pending
timer intact; cancel it explicitly if it is no longer wanted.

The timer services are `tasmota_irhvac.schedule_mode` (`entity_id`, `hvac_mode`,
`minutes`) and `tasmota_irhvac.cancel_mode_timer` (`entity_id`). The climate entity's
`mode_timer` attribute contains the pending mode and UTC `ends_at` timestamp, or
`null` when idle. These services do not use the AC protocol's vendor-specific
`Sleep` setting.

### Screenshots

Rendered using Home Assistant's actual thermostat component with a sample climate
entity and mocked service calls; these screenshots do not operate a real AC.

| Off timer | Dry timer | Cool timer |
| --- | --- | --- |
| ![Power long press opens Off timer](images/mode-timers/off-timer.png) | ![Water drop long press opens Dry timer](images/mode-timers/dry-timer.png) | ![Snowflake long press opens Cool timer](images/mode-timers/cool-timer.png) |

![Off timer modal on a narrow mobile screen](images/mode-timers/mobile-off-timer.png)

![An active mode timer inside the card](images/mode-timers/active-timer.png)

### Testing timers

In a Python environment with Home Assistant installed, run
`python -m unittest discover -s tests -v`. Tests mock storage, the scheduler, and
climate commands; they do not connect to MQTT or control hardware.

For frontend verification: tap each supported icon; hold each icon and verify no
immediate mode command is sent; test preset/custom durations, replacement,
cancellation, Shift+Enter, Escape, invalid duration, unavailable entities, and
service errors. Dragging more than 10 pixels cancels a pending hold so scrolling
does not open the timer.
