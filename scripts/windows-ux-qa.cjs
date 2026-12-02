const { chromium } = require('playwright-core')
const fs = require('node:fs')
const os = require('node:os')
const assert = require('node:assert/strict')
const base = process.env.QA_ORIGIN || 'http://127.0.0.1:49170'
const report = { commit: 'ff6d609b90e867b1946011d5d28b3cfa02605646', os: os.version(), release: os.release(), cases: [] }
fs.mkdirSync('evidence', { recursive: true })
const frame = html => ({ id:'f', canvasId:'c', pageId:'first', name:'Design review', x:24, y:30, width:500, height:360, html, createdAt:0, updatedAt:0, updatedBy:'Designer' })
async function open(page, name, theme) {
  await page.goto(base + '/tests/fixtures/' + name + '.html')
  await page.waitForFunction(name => !!window[name + 'Harness'],name)
  await page.evaluate(dark => document.documentElement.classList.toggle('dark',dark),theme === 'dark')
}
async function panel(page, theme, html, selector) {
  await open(page,'elementPanel',theme)
  let saved=frame(html)
  await page.route('**/api/frames/f',r=>{
    if(r.request().method()==='PATCH') saved={...saved,...r.request().postDataJSON()}
    console.log('Frame save',r.request().method(),saved.html.match(/data-doop-on="[^"]+"/)?.[0])
    return r.fulfill({json:saved})
  })
  await page.evaluate(f => elementPanelHarness.seed(f),saved)
  await page.frameLocator('iframe').locator(selector).waitFor()
  await page.evaluate(s => elementPanelHarness.select(s),selector)
}
async function photo(loc, name) {
  await loc.screenshot({path:'evidence/'+name+'.png',animations:'disabled'})
}
async function comment(page, theme) {
  await open(page,'rulers',theme)
  await page.evaluate(f => {
    rulersHarness.seed({id:'c',name:'QA',frames:[f],pages:[{id:'first',name:'Main'}],createdAt:0,updatedAt:0})
    const root={id:'root',canvasId:'c',frameId:'f',x:30,y:30,snippet:'',from:'Designer',text:'Can you check the draft?',at:0}
    rulersHarness.comments([root,...Array.from({length:8},(_,i)=>({...root,id:'reply-'+i,parentId:'root',text:'Design feedback item '+(i+1),at:i+1}))])
    rulersHarness.viewport({x:40,y:480,zoom:1})
  },frame('<body>Layout review</body>'))
  await page.locator('[title^="Designer:"]').click()
  const card=page.locator('[data-comment-popover]'), field=card.locator('textarea')
  const height=()=>field.evaluate(el=>({visible:el.clientHeight,total:el.scrollHeight,border:parseFloat(getComputedStyle(el).borderTopWidth)}))
  const lines=n=>Array.from({length:n},(_,i)=>'Draft line '+(i+1)).join('\n')
  const initial=await height()
  await field.fill(lines(10))
  await page.waitForFunction(h=>document.querySelector('textarea').clientHeight>h,initial.visible)
  const ten=await height()
  assert(ten.total<=ten.visible+1 && ten.border>0)
  await field.fill(lines(17))
  const full=await height()
  console.log('Draft dimensions', {initial,ten,full})
  assert(full.visible>=ten.visible && full.total>full.visible)
  await field.fill(lines(24))
  assert.equal((await height()).visible,full.visible)
  assert(await field.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop>0}))
  const reply=card.getByRole('button',{name:'Reply',exact:true})
  await reply.click({trial:true})
  const bounds=await card.boundingBox()
  assert(bounds.y>=0 && bounds.y+bounds.height<=page.viewportSize().height+1)
  await photo(card,'07-'+theme)
  await field.fill('Short reply')
  await page.waitForFunction(h=>document.querySelector('textarea').clientHeight<h,ten.visible)
  await reply.click()
  await page.waitForFunction(()=>document.querySelector('textarea')?.value==='')
  return {initial,ten,seventeen:full}
}
async function newComment(page,theme) {
  await open(page,'rulers',theme)
  await page.evaluate(()=>rulersHarness.seed({id:'c',name:'Comment placement',frames:[],pages:[{id:'first',name:'Main'}],createdAt:0,updatedAt:0}))
  await page.keyboard.press('c')
  await page.mouse.click(610,650)
  const field=page.getByPlaceholder('Leave a comment here…')
  await field.fill(Array.from({length:12},(_,i)=>'Draft line '+(i+1)).join('\n'))
  const post=page.getByRole('button',{name:'Post',exact:true})
  await page.waitForFunction(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent==='Post'); if(!b)return false;const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})
  const box=await post.boundingBox()
  await photo(field.locator('xpath=../..'),'new-comment-'+theme)
  const submitted=page.waitForRequest(r=>r.method()==='POST' && r.url().endsWith('/comments'))
  await post.click()
  assert((await submitted).postDataJSON().text.endsWith('Draft line 12'))
  return {post:box,viewport:page.viewportSize()}
}
async function fonts(page, theme) {
  await panel(page,theme,'<style>@font-face{font-family:"Editorial Serif";src:local("Georgia")}h1{font-family:"Editorial Serif",serif}</style><h1 id="title">Typography</h1>','#title')
  const trigger=page.getByRole('combobox',{name:'Font family'})
  await trigger.focus()
  await page.keyboard.press('ArrowDown')
  const search=page.getByRole('combobox',{name:'Search fonts',exact:true})
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Search fonts')
  const sample=page.getByRole('option',{name:'Editorial Serif',exact:true}).first()
  await sample.locator('[style*="mask-image"]').waitFor()
  const menu=page.locator('[data-slot="popover-content"]')
  await photo(menu,'12-'+theme)
  const group=menu.locator('[cmdk-group-heading]').first()
  const colors=await group.evaluate(el=>({caption:getComputedStyle(el).color,menu:getComputedStyle(el.closest('[data-slot="popover-content"]')).backgroundColor}))
  const luminance=rgb=>rgb.match(/\d+/g).map(Number).reduce((sum,v,i)=>{
    const c=v/255
    return sum+[0.2126,0.7152,0.0722][i]*(c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4)
  },0)
  const [low,high]=[colors.caption,colors.menu].map(luminance).sort((a,b)=>a-b)
  colors.contrast=(high+0.05)/(low+0.05)
  assert(colors.contrast>=4.5)
  await search.fill('Lora')
  await menu.getByRole('option',{name:'Lora',exact:true}).waitFor()
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>document.querySelector('[aria-label="Font family"]')?.textContent==='Lora')
  await trigger.focus()
  await page.keyboard.press('ArrowUp')
  await search.waitFor()
  await page.keyboard.press('Escape')
  await menu.waitFor({state:'hidden'})
  assert.deepEqual(await page.evaluate(()=>elementPanelHarness.picked()),['#title'])
  return colors
}
async function selects(page,theme) {
  await panel(page,theme,'<img id="photo" style="width:240px;height:140px;object-fit:fill" src="/logo.png" data-doop-on="click" data-doop-action="back">','#photo')
  await page.getByRole('button',{name:'Image fill',exact:true}).click()
  const trigger=page.getByRole('combobox',{name:'Image sizing'})
  await trigger.click()
  const list=page.getByRole('listbox')
  await list.getByRole('option',{name:'Stretch',exact:true}).waitFor()
  const colors=await list.evaluate(el=>({background:getComputedStyle(el).backgroundColor,text:getComputedStyle(el).color}))
  await photo(list,'13-design-'+theme)
  await page.keyboard.press('Escape')
  await list.waitFor({state:'hidden'})
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Image sizing')
  assert.deepEqual(await page.evaluate(()=>elementPanelHarness.picked()),['#photo'])
  await trigger.click()
  await list.getByRole('option',{name:'Fit',exact:true}).click()
  await page.waitForFunction(()=>document.querySelector('[aria-label="Image sizing"]')?.textContent==='Fit')
  await page.keyboard.press('Escape')
  await page.getByRole('tab',{name:'Prototype'}).click()
  const interaction=page.getByRole('combobox',{name:'Trigger 1'})
  await interaction.click()
  await list.getByRole('option',{name:'On key',exact:true}).waitFor()
  await photo(list,'13-prototype-'+theme)
  await list.getByRole('option',{name:'On key',exact:true}).click()
  console.log('Prototype after choosing On key',await interaction.textContent(),await page.evaluate(()=>elementPanelHarness.picked()))
  await page.waitForFunction(()=>document.querySelector('[aria-label="Trigger 1"]')?.textContent==='On key')
  return colors
}
;(async()=>{
  for(let i=0;i<100;i++) {
    try {if((await fetch(base+'/tests/fixtures/rulers.html')).ok) break} catch {}
    await new Promise(resolve=>setTimeout(resolve,250))
  }
  assert((await fetch(base+'/tests/fixtures/rulers.html')).ok)
  const browser=await chromium.launch({channel:process.env.QA_BROWSER || 'msedge',headless:false})
  report.browser=browser.version()
  try {
    for(const theme of ['dark','light']) for(const [id,check] of [['7',comment],['new-comment',newComment],['12',fonts],['13',selects]]) {
      const page=await browser.newPage({viewport:{width:1180,height:840},deviceScaleFactor:1.5,colorScheme:theme})
      page.setDefaultTimeout(10000)
      await page.route('**/api/**',r=>r.fulfill({json:r.request().method()==='GET'?[]:{}}))
      const result={id,theme,pass:false}
      try {result.details=await check(page,theme); result.pass=true}
      catch(e) {result.error=e.stack || String(e); await page.screenshot({path:'evidence/error-'+id+'-'+theme+'.png'}).catch(()=>{})}
      finally {report.cases.push(result); console.log(JSON.stringify(result));await page.close()}
    }
  } finally {await browser.close(); fs.writeFileSync('evidence/results.json',JSON.stringify(report,null,2))}
  if(report.cases.some(c=>!c.pass))process.exitCode=1
})().catch(e=>{console.error(e);process.exitCode=1})
