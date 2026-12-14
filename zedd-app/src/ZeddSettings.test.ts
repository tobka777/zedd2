import * as assert from 'assert'
import { deserialize, serialize } from 'serializr'

import { ZeddSettings } from './ZeddSettings'

describe('ZeddSettings', () => {
  describe('togglePinned', () => {
    it('pins the window and goes back to the vertical bar when unpinned', () => {
      const settings = new ZeddSettings()
      settings.keepHovering = 'vertical'

      settings.togglePinned()
      assert.strictEqual(settings.pinned, true)
      assert.strictEqual(settings.keepHovering, false)

      settings.togglePinned()
      assert.strictEqual(settings.pinned, false)
      assert.strictEqual(settings.keepHovering, 'vertical')
    })

    it('unpins to the horizontal bar if the window never had a bar', () => {
      const settings = new ZeddSettings()
      assert.strictEqual(settings.pinned, true)

      settings.togglePinned()
      assert.strictEqual(settings.keepHovering, true)
    })

    it('keeps the mode to go back to in the saved settings', () => {
      const settings = new ZeddSettings()
      settings.keepHovering = 'vertical'
      settings.togglePinned()

      const read = deserialize(ZeddSettings, JSON.parse(JSON.stringify(serialize(settings))))
      read.togglePinned()
      assert.strictEqual(read.keepHovering, 'vertical')
    })
  })
})
