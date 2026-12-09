#!/usr/bin/env node
'use strict'

const mqtt = require('mqtt')
const commands = require('./app/commandEnums')
const { buildStatus } = require('./app/statusMapper')
const argv = require('minimist')(process.argv.slice(2), {
  string: ['hvac-host', 'mqtt-broker-url', 'mqtt-topic-prefix', 'mqtt-username', 'mqtt-password'],
  '--': true
})

/**
 * Connect to device
 */
const mqttTopicPrefix = argv['mqtt-topic-prefix']

const deviceState = {
  temperature: null,
  fanSpeed: null,
  swingHor: null,
  swingVert: null,
  power: null,
  health: null,
  powerSave: null,
  lights: null,
  quiet: null,
  blow: null,
  air: null,
  sleep: null,
  turbo: null,
  mode: null
}

/**
 * Check if incoming device setting differs from last state and publish change if yes
 * @param {string} stateProp State property to be updated/compared with
 * @param {string} newValue New incoming device state value
 * @param {string} mqttTopic Topic (without prefix) to send with new value
 */
const publishIfChanged = function (stateProp, newValue, mqttTopic) {
  const pubmqttOptions = {
    retain: argv['mqtt-retain'] ? argv['mqtt-retain'] === 'true' : false
  }

  if (newValue === deviceState[stateProp]) {
    return
  }

  deviceState[stateProp] = newValue
  client.publish(mqttTopicPrefix + mqttTopic, newValue, pubmqttOptions, (err) => {
    if (err) {
      // Forget the value so it is published again on the next status update
      console.error('[MQTT] Publish to %s failed: %s', mqttTopic, err.message)
      deviceState[stateProp] = null
    }
  })
}

const deviceOptions = {
  host: argv['hvac-host'],
  onStatus: (deviceModel) => {
    buildStatus(deviceModel.props).forEach(({ prop, value, topic }) => {
      publishIfChanged(prop, value, topic)
    })
  },
  onUpdate: (deviceModel) => {
    console.log('[UDP] Status updated on %s', deviceModel.name)
  },
  onConnected: (deviceModel) => {
    client.subscribe(mqttTopicPrefix + '/temperature/set')
    client.subscribe(mqttTopicPrefix + '/mode/set')
    client.subscribe(mqttTopicPrefix + '/fanspeed/set')
    client.subscribe(mqttTopicPrefix + '/swinghor/set')
    client.subscribe(mqttTopicPrefix + '/swingvert/set')
    client.subscribe(mqttTopicPrefix + '/power/set')
    client.subscribe(mqttTopicPrefix + '/health/set')
    client.subscribe(mqttTopicPrefix + '/powersave/set')
    client.subscribe(mqttTopicPrefix + '/lights/set')
    client.subscribe(mqttTopicPrefix + '/quiet/set')
    client.subscribe(mqttTopicPrefix + '/blow/set')
    client.subscribe(mqttTopicPrefix + '/air/set')
    client.subscribe(mqttTopicPrefix + '/sleep/set')
    client.subscribe(mqttTopicPrefix + '/turbo/set')
  }
}

let hvac

/**
 * Connect to MQTT broker
 */

const mqttOptions = {}
let authLog = ''
// Prefer the environment: command line arguments are visible to every user in the process list
const mqttPassword = process.env.MQTT_PASSWORD || argv['mqtt-password']

if (argv['mqtt-username'] && mqttPassword) {
  mqttOptions.username = argv['mqtt-username']
  mqttOptions.password = mqttPassword
  authLog = ' as "' + mqttOptions.username + '"'
}
console.log('[MQTT] Connecting to ' + argv['mqtt-broker-url'] + authLog + '...')
const client = mqtt.connect(argv['mqtt-broker-url'], mqttOptions)

client.on('reconnect', () => {
  console.log('[MQTT] Reconnecting to ' + argv['mqtt-broker-url'] + authLog + '...')
})

client.stream.on('error', e => {
  console.error('[MQTT] Error:', e)
})

client.on('close', () => {
  console.log('[MQTT] Disconnected')
})

client.on('connect', () => {
  console.log('[MQTT] Connected to broker')

  if (hvac) {
    // Reconnect: keep the existing device connection, just republish the full state
    Object.keys(deviceState).forEach(prop => { deviceState[prop] = null })
    return
  }

  hvac = require('./app/deviceFactory').connect(deviceOptions)
})

client.on('message', (topic, message) => {
  message = message.toString()
  console.log('[MQTT] Message "%s" received for %s', message, topic)

  switch (topic) {
    case mqttTopicPrefix + '/temperature/set':
      hvac.setTemp(parseInt(message))
      return
    case mqttTopicPrefix + '/mode/set':
      if (message === 'off') {
        // Power off when "off" mode
        hvac.setPower(commands.power.value.off)
      } else {
        // Power on and set mode if other than 'off'
        if (hvac.device.props[commands.power.code] === commands.power.value.off) {
          hvac.setPower(commands.power.value.on)
        }
        hvac.setMode(commands.mode.value[message])
      }
      return
    case mqttTopicPrefix + '/fanspeed/set':
      hvac.setFanSpeed(commands.fanSpeed.value[message])
      return
    case mqttTopicPrefix + '/swinghor/set':
      hvac.setSwingHor(commands.swingHor.value[message])
      return
    case mqttTopicPrefix + '/swingvert/set':
      hvac.setSwingVert(commands.swingVert.value[message])
      return
    case mqttTopicPrefix + '/power/set':
      hvac.setPower(parseInt(message))
      return
    case mqttTopicPrefix + '/health/set':
      hvac.setHealthMode(parseInt(message))
      return
    case mqttTopicPrefix + '/powersave/set':
      hvac.setPowerSave(parseInt(message))
      return
    case mqttTopicPrefix + '/lights/set':
      hvac.setLights(parseInt(message))
      return
    case mqttTopicPrefix + '/quiet/set':
      hvac.setQuietMode(parseInt(message))
      return
    case mqttTopicPrefix + '/blow/set':
      hvac.setBlow(parseInt(message))
      return
    case mqttTopicPrefix + '/air/set':
      hvac.setAir(parseInt(message))
      return
    case mqttTopicPrefix + '/sleep/set':
      hvac.setSleepMode(parseInt(message))
      return
    case mqttTopicPrefix + '/turbo/set':
      hvac.setTurbo(parseInt(message))
      return
  }
  console.log('[MQTT] No handler for topic %s', topic)
})
