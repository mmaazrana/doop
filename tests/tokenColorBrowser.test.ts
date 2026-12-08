import { describe, expect, it } from 'vitest'
import { findBrowserPath } from '../server/screenshot'
import { pagePerTest } from './browser'
import { openCanvasPage } from './canvasPageFixture'

describe.skipIf(!findBrowserPath())('editing a color token from the Tokens tab', () => {
  const pages = pagePerTest()

  it('changes opacity in the picker and saves the edited value from the modal', async () => {
    const page = await pages.open()
    await page.setViewport({ width: 1440, height: 900 })
    await openCanvasPage(page, [], '', {
      tokens: [
        { name: '--brand', type: 'color', value: 'var(--ink)', order: 0, updatedAt: 0, updatedBy: 'Tester' },
        { name: '--ink', type: 'color', value: '#123456', order: 1, updatedAt: 0, updatedBy: 'Tester' },
      ],
      tokenThemes: ['dark'],
    })
    await page.click('[role="tab"][title="Tokens"]')
    await page.click('button::-p-text(brand)')
    const swatch = 'button[aria-label="Pick colour"]'
    await page.focus('input[aria-label="Value"]')
    await page.keyboard.down('Shift')
    await page.keyboard.press('Tab')
    await page.keyboard.up('Shift')
    await page.waitForFunction((selector) => document.activeElement?.matches(selector), {}, swatch)
    await page.keyboard.press('Space')
    await page.waitForSelector('input[aria-label="Hex"]', { visible: true })
    await page.keyboard.press('Escape')
    await page.waitForFunction((selector) => document.activeElement?.matches(selector), {}, swatch)
    const field = 'input[placeholder="same as default"]'
    await page.click(field)
    expect(await page.$eval(field, (el) => el.value)).toBe('')
    expect(await page.$eval('input[aria-label="Hex"]', (el) => el.value)).toBe('123456')
    await page.keyboard.type('#1')
    expect(await page.$eval('input[aria-label="Hex"]', (el) => el.value)).toBe('123456')
    const opacity = 'input[aria-label="Opacity"]'
    await page.click(opacity, { count: 3 })
    await page.keyboard.type('50')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await page.waitForSelector(opacity, { hidden: true })
    await page.waitForFunction((selector) => document.activeElement?.matches(selector), {}, field)
    expect(await page.$eval(field, (el) => el.value)).toBe('rgba(18, 52, 86, 0.5)')
    const saved = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/tokens/--brand'))
    await page.click('button::-p-text(Save)')
    expect(JSON.parse((await saved).postData()!)).toEqual({ themes: { dark: 'rgba(18, 52, 86, 0.5)' } })
  })
})
