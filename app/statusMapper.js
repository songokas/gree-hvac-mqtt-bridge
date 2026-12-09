'use strict'

const cmd = require('./commandEnums')

/**
 * Status properties published to MQTT: [state property, command definition, topic suffix]
 */
const PUBLISHED_PROPS = [
  ['temperature', cmd.temperature, '/temperature/get'],
  ['fanSpeed', cmd.fanSpeed, '/fanspeed/get'],
  ['swingHor', cmd.swingHor, '/swinghor/get'],
  ['swingVert', cmd.swingVert, '/swingvert/get'],
  ['power', cmd.power, '/power/get'],
  ['health', cmd.health, '/health/get'],
  ['powerSave', cmd.powerSave, '/powersave/get'],
  ['lights', cmd.lights, '/lights/get'],
  ['quiet', cmd.quiet, '/quiet/get'],
  ['blow', cmd.blow, '/blow/get'],
  ['air', cmd.air, '/air/get'],
  ['sleep', cmd.sleep, '/sleep/get'],
  ['turbo', cmd.turbo, '/turbo/get']
]

/**
 * Helper: get property key for value
 * @param {object} object
 * @param {*} value
 */
function getKeyByValue (object, value) {
  return Object.keys(object).find(key => object[key] === value)
}

/**
 * Translate a raw device value to its published name.
 * Never throws: unknown values are published raw, missing values return null.
 * @param {object} definition Command definition from commandEnums
 * @param {*} raw Raw value reported by the device
 * @returns {string|null}
 */
function translate (definition, raw) {
  if (raw === undefined || raw === null) {
    return null
  }

  if (!definition.value) {
    return String(raw)
  }

  const key = getKeyByValue(definition.value, raw)

  return key === undefined ? String(raw) : key
}

/**
 * Build the list of status updates to publish from device properties.
 * Properties the device did not report are skipped instead of aborting the whole update.
 * @param {object} props Device properties keyed by command code
 * @returns {Array<{prop: string, value: string, topic: string}>}
 */
function buildStatus (props) {
  const updates = []

  PUBLISHED_PROPS.forEach(([prop, definition, topic]) => {
    const value = translate(definition, props[definition.code])

    if (value !== null) {
      updates.push({ prop, value, topic })
    }
  })

  /**
   * Handle "off" mode status
   * Hass.io MQTT climate control doesn't support power commands through GUI,
   * so an additional pseudo mode is added
   */
  const power = props[cmd.power.code]
  const mode = power === cmd.power.value.on
    ? translate(cmd.mode, props[cmd.mode.code])
    : (power === undefined ? null : 'off')

  if (mode !== null) {
    updates.push({ prop: 'mode', value: mode, topic: '/mode/get' })
  }

  return updates
}

module.exports = { buildStatus, translate }
