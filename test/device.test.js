'use strict'

const test = require('node:test')
const { afterEach } = test
const assert = require('node:assert')
const EventEmitter = require('node:events')

const encryption = require('../app/encryptionService')()
const { connect } = require('../app/deviceFactory')
const { buildStatus } = require('../app/statusMapper')

const DEVICE_KEY = '0123456789abcdef'
const RINFO = { address: '192.168.2.118', port: 7000 }

class FakeSocket extends EventEmitter {
  constructor () {
    super()
    this.sent = []
  }

  bind (cb) { cb() }
  setBroadcast () {}
  send (buf) { this.sent.push(JSON.parse(buf.toString())) }
}

/** Build a UDP packet the way the device would send it */
function packet (body, key) {
  return Buffer.from(JSON.stringify({ cid: 'x', pack: encryption.encrypt(body, key) }))
}

const devices = []

afterEach(() => devices.forEach(d => {
  clearInterval(d.statusTimer)
  d.pendingCommands.forEach(p => clearTimeout(p.timer))
}))

/** Create a Device that completed the handshake and binding */
function boundDevice (options = {}) {
  const socket = new FakeSocket()
  const device = connect({ host: '192.168.2.118', socket, ...options })

  devices.push(device)

  socket.emit('message', packet({ t: 'dev', mac: 'abc', name: 'unit' }), RINFO)
  socket.emit('message', packet({ t: 'bindok', key: DEVICE_KEY }), RINFO)

  return { socket, device }
}

test('undecryptable packet does not throw', () => {
  const { socket } = boundDevice()

  // Encrypted with a key that is neither the device key nor the generic key
  const bad = packet({ t: 'dat', cols: [], dat: [] }, 'fedcba9876543210')

  assert.doesNotThrow(() => socket.emit('message', bad, RINFO))
  assert.doesNotThrow(() => socket.emit('message', Buffer.from('not json'), RINFO))
})

test('repeated bindok keeps a single status timer', () => {
  const { socket, device } = boundDevice()
  const first = device.statusTimer

  socket.emit('message', packet({ t: 'bindok', key: DEVICE_KEY }), RINFO)

  assert.notStrictEqual(device.statusTimer, first)
})

test('each device owns its socket listeners', () => {
  const a = new FakeSocket()
  const b = new FakeSocket()

  devices.push(connect({ host: '1.1.1.1', socket: a }))
  devices.push(connect({ host: '2.2.2.2', socket: b }))

  assert.strictEqual(a.listenerCount('message'), 1)
  assert.strictEqual(b.listenerCount('message'), 1)
})

test('status update is delivered to onStatus', () => {
  let received = null
  const { socket } = boundDevice({ onStatus: d => { received = d.props } })

  socket.emit('message', packet({ t: 'dat', cols: ['Pow', 'SetTem'], dat: [1, 22] }, DEVICE_KEY), RINFO)

  assert.deepStrictEqual(received, { Pow: 1, SetTem: 22 })
})

/** Commands sent to the device so far (ignores status polls) */
const commandsSent = socket => socket.sent.filter(m => m.t === 'pack').length

test('unanswered command is resent with backoff, then given up', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { socket, device } = boundDevice()
  const before = commandsSent(socket)

  device.setPower(true)
  assert.strictEqual(commandsSent(socket) - before, 1)

  t.mock.timers.tick(499)
  assert.strictEqual(commandsSent(socket) - before, 1)
  t.mock.timers.tick(1)
  assert.strictEqual(commandsSent(socket) - before, 2)

  t.mock.timers.tick(1000)
  assert.strictEqual(commandsSent(socket) - before, 3)
  t.mock.timers.tick(2000)
  assert.strictEqual(commandsSent(socket) - before, 4)

  // Retries are exhausted: nothing more is sent and nothing stays pending
  t.mock.timers.tick(10000)
  assert.strictEqual(commandsSent(socket) - before, 4)
  assert.strictEqual(device.pendingCommands.size, 0)
})

test('response cancels the retry of its own command', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { socket, device } = boundDevice()

  device.setPower(true)
  const sent = commandsSent(socket)
  socket.emit('message', packet({ t: 'res', opt: ['Pow'], p: [1] }, DEVICE_KEY), RINFO)
  t.mock.timers.tick(10000)

  assert.strictEqual(commandsSent(socket), sent)
  assert.strictEqual(device.pendingCommands.size, 0)
})

test('response for one command does not cancel another', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { socket, device } = boundDevice()

  device.setPower(true)
  device.setMode(1)
  const sent = commandsSent(socket)

  // Only the power command is confirmed
  socket.emit('message', packet({ t: 'res', opt: ['Pow'], p: [1] }, DEVICE_KEY), RINFO)
  t.mock.timers.tick(500)

  assert.strictEqual(commandsSent(socket), sent + 1)
  assert.deepStrictEqual([...device.pendingCommands.keys()], ['Mod'])
})

test('newer command for the same option replaces the older one', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { socket, device } = boundDevice()

  device.setTemp(20)
  device.setTemp(25)
  const sent = commandsSent(socket)
  t.mock.timers.tick(500)

  // Only the latest value is resent, the stale one must never overwrite it
  const resent = socket.sent.filter(m => m.t === 'pack').slice(sent)

  assert.strictEqual(resent.length, 1)
  assert.deepStrictEqual(encryption.decrypt(resent[0], DEVICE_KEY).p, [0, 25])
  assert.strictEqual(device.pendingCommands.size, 1)
})

test('buildStatus tolerates unknown and missing values', () => {
  const updates = buildStatus({ Pow: 1, Mod: 1, SetTem: 24, Quiet: 9, Air: 42 })
  const byProp = Object.fromEntries(updates.map(u => [u.prop, u.value]))

  assert.strictEqual(byProp.quiet, '9')
  assert.strictEqual(byProp.air, '42')
  assert.strictEqual(byProp.mode, 'cool')
  assert.strictEqual(byProp.temperature, '24')
  assert.strictEqual(byProp.health, undefined)
})

test('buildStatus reports off mode when power is off', () => {
  const updates = buildStatus({ Pow: 0, Mod: 1 })

  assert.strictEqual(updates.find(u => u.prop === 'mode').value, 'off')
})
