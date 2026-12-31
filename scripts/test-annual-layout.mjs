import assert from 'node:assert/strict'
import {createServer} from 'vite'

// Run the production components against synthetic data only.
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const server=await createServer({
  server:{host:'127.0.0.1',port:0,hmr:false},
  plugins:[{
    name:'annual-layout-fixture',enforce:'pre',
    transformIndexHtml:{order:'pre',handler:html=>html.replace('/src/main.tsx','/scripts/annual-layout.jsx')},
    load(id){ if(id.endsWith('/auth/auth-context.tsx'))return 'export const useAuth=()=>window.mockAuth' },
  }],
})
const browser=await chromium.launch({channel:'chrome'})
try {
  await server.listen()
  const {origin}=new URL(server.resolvedUrls.local[0])
  const page=await browser.newPage({locale:'zh-TW',serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(30000)
  const errors=[]
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    return url.origin===origin&&!url.pathname.startsWith('/api/')?route.continue():route.abort()
  })
  const frame=page.locator('.annual-matrix-frame')
  const button=name=>page.getByRole('button',{name,exact:true}).first()
  for(const width of [320,390,640,641,960,1280,1440]){
    const height=width===320?640:844
    await page.setViewportSize({width,height})
    await page.goto(origin)
    let baseline, ticketAction
    const main={'總覽':'海外連結','機票':'管理航班','費用':'帳務摘要'}
    for(const tab of [...Object.keys(main),'schedule','report','itinerary','review','missing']){
      const auxiliary=!(tab in main)
      if(auxiliary)await page.goto(origin+'/?'+tab)
      else if(tab!=='總覽')await button(tab).click()
      if(tab==='missing')await button('補件與例外').click()
      if(tab==='機票'){
        const trigger=button('管理航班')
        await button('匯出名單').waitFor()
        assert.ok(await trigger.isVisible(),width+' flight management before ticket list')
        const before=await trigger.boundingBox()
        assert.ok(before.x<(await button('匯出名單').boundingBox()).x)
        if(width<=640)assert.equal(before.width,44)
        assert.equal(await trigger.locator('span.annual-tool-label').isVisible(),width>640)
        await trigger.focus()
        await trigger.evaluate(el=>el.addEventListener('click',()=>window.openedAt=performance.now(),{once:true}))
        await page.keyboard.press('Enter')
        const dialog=page.getByRole('dialog',{name:'管理航班'})
        await dialog.waitFor()
        const elapsed=await dialog.evaluate(()=>Math.round(performance.now()-window.openedAt))
        console.log(width,'flight drawer ms',elapsed)
        assert.equal(await dialog.count(),1)
        assert.equal(await dialog.getByText('新增航班').count(),0)
        const capture=state=>process.env.ANNUAL_SCREENSHOTS&&[390,1280].includes(width)&&page.screenshot({path:process.env.ANNUAL_SCREENSHOTS+'/'+width+'-flight-'+state+'.png'})
        await capture('loading')
        await page.evaluate(()=>window.releaseFlights())
        await dialog.getByText('CI124',{exact:true}).waitFor()
        assert.equal(await dialog.getByRole('button',{name:'管理 CI124'}).count(),0)
        assert.doesNotMatch(await dialog.innerText(),/共 0 人/)
        await capture('settings')
        await page.evaluate(()=>window.releaseList())
        await dialog.getByRole('button',{name:'管理 CI124'}).waitFor()
        await capture('ready')
        assert.deepEqual(await page.evaluate(()=>window.ticketReads.sort()),['flightSettings','list'])
        await page.keyboard.press('Escape')
        await dialog.waitFor({state:'hidden'})
        await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='管理航班')
        assert.deepEqual(await trigger.boundingBox(),before)
      }
      if(!auxiliary)await button(main[tab]).waitFor()
      const size=tab==='review'?10:20
      await frame.locator('tbody tr').nth(size-1).waitFor()
      if(!auxiliary){
        const offset=await frame.locator('.hhc-data-table-frame__body').evaluate(el=>el.scrollLeft)
        assert.equal(offset,0,width+' '+tab+' should open at the first column')
        const names=frame.locator('tbody .annual-name')
        assert.equal(await names.first().locator('small').isVisible(),width>640,tab+' unique code')
        assert.ok(await names.nth(2).locator('small').isVisible(),tab+' same name on another page')
        if(width<=640){
          const cell=await names.nth(1).evaluate(el=>[el.parentElement.offsetWidth,el.offsetHeight])
          assert.deepEqual(cell,[72,44],tab+' four-character name')
          assert.equal((await frame.locator('thead').boundingBox()).height,45,tab+' mobile header')
          assert.equal((await frame.locator('footer').boundingBox()).height,49,tab+' mobile footer')
          const tabs=await page.locator('.annual-tabs').evaluate(el=>[...el.children].map(b=>b.offsetWidth))
          assert.ok(Math.min(...tabs)>=44&&Math.max(...tabs)-Math.min(...tabs)<=1,tab+' equal tap areas')
        }
      }
      if(tab==='機票'||tab==='費用'){
        const context=width+' '+tab
        const action=await frame.evaluate(el=>{
          const header=[...el.querySelectorAll('thead th')].find(th=>th.textContent==='操作')
          if(!header)return null
          const cell=el.querySelector('tbody tr').cells[header.cellIndex]
          const button=cell.querySelector('button')
          const box=cell.getBoundingClientRect(), body=el.getBoundingClientRect()
          const css=getComputedStyle(button)
          return {last:!header.nextElementSibling, index:header.cellIndex, sticky:getComputedStyle(cell).position==='sticky',
            width:Math.round(box.width),right:Math.round(body.right-box.right),size:Math.round(button.getBoundingClientRect().height),
            align:getComputedStyle(cell).textAlign,style:[css.backgroundColor,css.borderStyle,css.fontSize,css.fontWeight],
            buttonRight:Math.round(body.right-button.getBoundingClientRect().right),label:button.textContent}
        })
        assert.ok(action,context+' operation column')
        assert.equal(action.align,'end',context)
        if(tab==='機票')ticketAction=action
        else{
          assert.equal(action.label,'登記收款',context)
          assert.deepEqual(action.style,ticketAction.style,context+' row button appearance')
        }
        if(width>=960){
          assert.ok(action.last&&action.sticky&&Math.abs(action.right)<=2,context+' pinned at right')
          assert.equal(action.width,ticketAction.width,context+' shared operation width')
          assert.equal(action.buttonRight,ticketAction.buttonRight,context+' button right edge')
        }else{
          assert.ok(action.size>=44,context+' tap target')
          if(tab==='費用')assert.ok(action.index===2&&action.buttonRight>=0,context+' visible next to balance')
          else {
            const body=frame.locator('.hhc-data-table-frame__body')
            await body.evaluate(el=>el.scrollLeft=el.scrollWidth)
            const row=frame.locator('tbody tr').first()
            const pinned=await row.locator('td').nth(1).boundingBox()
            const start=await row.getByRole('button',{name:'登記機票'}).boundingBox()
            assert.ok(start.x>=pinned.x+pinned.width&&start.x+start.width<=width,context+' reachable past pinned name')
          }
        }
      }
      const info=await frame.evaluate(async el=>{
        await document.fonts.ready
        const settle=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
        await settle()
        const box=e=>{
          const {x,y,width,height}=e.getBoundingClientRect()
          return [x,y,width,height].map(Math.round)
        }
        const body=el.querySelector('.hhc-data-table-frame__body')
        const heading=el.querySelector('thead th')
        const [left,top]=box(heading)
        const first=el.querySelector('tbody tr > :first-child')
        const firstLeft=box(first)[0]
        const toolbar=document.querySelector('.annual-table-toolbar')
        const layout={
          actions:Array.from(toolbar?.querySelectorAll('.annual-ops button')??[],box),
          filter:toolbar?.querySelector('.annual-refine')&&box(toolbar.querySelector('.annual-refine')),
          body:box(body),footer:box(el.querySelector('.hhc-pagination-bar')),
          header:box(heading)[3],rows:Array.from(el.querySelectorAll('tbody tr'),row=>box(row)[3]),
        }
        body.scrollTop=150
        body.scrollLeft=140
        await settle()
        // A caption scrolls away before the header reaches the top of the frame.
        const pinned=Math.max(box(body)[1]+body.clientTop,top-body.scrollTop)
        return {layout,sticky:box(first)[0]===firstLeft&&box(heading)[0]===left&&Math.abs(box(heading)[1]-pinned)<=1,
          fits:body.scrollHeight<=body.clientHeight,scrollX:body.scrollLeft,scrollY:body.scrollTop,overflow:document.documentElement.scrollWidth-innerWidth}
      })
      const context=width+' '+tab
      const {layout}=info
      assert.equal(info.overflow,0,context)
      assert.ok(info.sticky,context+' sticky header and first column')
      assert.ok(info.scrollY>0||(tab==='review'&&info.fits),context+' vertical scroll')
      if(width<=390)assert.ok(info.scrollX>0,context+' horizontal scroll')
      assert.ok(layout.footer[1]+layout.footer[3]<=height,context+' pagination')
      if(!auxiliary){
        assert.equal(layout.actions.length,3,context)
        baseline??=layout
        assert.deepEqual(layout,baseline,context)
      }
      const jump=frame.getByLabel('跳至頁碼')
      if(tab==='費用'){
        await jump.selectOption('2')
        const body=frame.locator('.hhc-data-table-frame__body')
        await body.evaluate(el=>{el.scrollTop=135;el.scrollLeft=80})
        const position=()=>body.evaluate(el=>[el.clientHeight,el.scrollTop,el.scrollLeft])
        const before=await position()
        assert.ok(before[1]>0,context+' second page scrolled')
        await button('帳務摘要').click()
        const dialog=page.getByRole('dialog',{name:'帳務摘要'})
        await dialog.waitFor()
        const rect=await dialog.boundingBox()
        assert.ok(Math.abs(rect.x+rect.width-width)<=2,context+' right drawer')
        assert.ok(width<=640?rect.x<=1:rect.x>1,context+' mobile full screen')
        await dialog.locator('.fee-history>summary').click()
        assert.equal(await dialog.getByText(/發布|通知|提醒/).count(),0,context+' internal settlement only')
        assert.equal(await dialog.locator('footer').getByRole('button',{name:/查看未結清/}).count(),1,context+' direct settlement')
        const footer=await dialog.locator('footer').boundingBox()
        assert.ok(footer&&Math.abs(footer.y+footer.height-height)<=2,context+' pinned summary action')
        assert.deepEqual(await position(),before,context+' unchanged table under drawer')
        await page.keyboard.press('Escape')
        await dialog.waitFor({state:'hidden'})
        assert.deepEqual(await position(),before,context+' restored table')
        assert.equal(await jump.inputValue(),'2',context+' preserved page')
        await frame.getByRole('button',{name:'登記收款'}).first().click()
        const cash=page.getByRole('dialog',{name:'登記收款'})
        await cash.waitFor()
        assert.equal(await cash.getByLabel('本筆金額（元）').inputValue(),'4000',context)
        assert.equal(await cash.locator('[name=ref]').count(),0,context+' no reference field')
        assert.doesNotMatch(await cash.innerText(),/交易碼|進階設定|T-\d+/,context)
        const confirm=cash.getByRole('button',{name:'確認收款'})
        const initial=await confirm.boundingBox()
        assert.ok(initial.height>=44&&Math.abs(initial.y+initial.height-height)<=22,context+' pinned confirmation')
        await cash.getByRole('radio',{name:'現金'}).check()
        assert.deepEqual(await confirm.boundingBox(),initial,context+' stable footer after choosing method')
        assert.ok(await cash.evaluate(el=>[el,...el.querySelectorAll('form,fieldset')].every(e=>e.scrollWidth<=e.clientWidth+1)),context+' no cash form overflow')
        await page.keyboard.press('Escape')
        await cash.waitFor({state:'hidden'})
        assert.equal(await jump.inputValue(),'2',context+' page after cancelling payment')
        await button('登記費用').click()
        assert.deepEqual(await page.getByRole('menuitem').allTextContents(),['設定團費','登記預收款'],context)
        await page.keyboard.press('Escape')
        await button('更多').click()
        await page.getByRole('menuitem',{name:'沖銷錯帳'}).click()
        const reversal=page.getByRole('dialog',{name:'沖銷錯帳'})
        await reversal.getByLabel('原交易').selectOption('T-0001')
        await reversal.getByText('NT$ 4,200',{exact:true}).waitFor()
        const reverse=reversal.getByRole('button',{name:'確認沖銷'})
        assert.ok(await reverse.isDisabled(),context+' requires explicit confirmation')
        await reversal.getByLabel('沖銷原因').selectOption('mistake')
        await reversal.getByRole('checkbox').check()
        assert.ok(await reverse.isEnabled(),context)
        const bottom=await reverse.boundingBox()
        assert.ok(bottom.height>=44&&Math.abs(bottom.y+bottom.height-height)<=22,context+' pinned reversal')
        assert.ok(await reversal.evaluate(el=>[el,...el.querySelectorAll('form,fieldset')].every(e=>e.scrollWidth<=e.clientWidth+1)),context+' no reversal overflow')
        await page.keyboard.press('Escape')
        await reversal.waitFor({state:'hidden'})
        assert.equal(await jump.inputValue(),'2',context+' page after cancelling reversal')
      }
      await jump.selectOption(String(Math.ceil(41/size)))
      await frame.locator('tbody tr').nth(1).waitFor({state:'detached'})
      await frame.locator('tbody tr').first().waitFor()
      assert.equal(await frame.locator('tbody tr').count(),1,context)
      await jump.selectOption('1')
    }
    if([390,1280].includes(width)){
      await page.goto(origin+'/?recovery')
      await button('機票').click()
      await button('管理航班').click()
      const dialog=page.getByRole('dialog',{name:'管理航班'})
      await page.evaluate(()=>window.releaseFlights())
      await dialog.getByText('人數待載入').waitFor()
      await page.evaluate(()=>window.releaseList())
      await dialog.getByRole('button',{name:'管理 CI124'}).waitFor()
      assert.deepEqual(await page.evaluate(()=>window.ticketReads.sort()),['flightSettings','list','list'])
      if(process.env.ANNUAL_SCREENSHOTS)await page.screenshot({path:process.env.ANNUAL_SCREENSHOTS+'/'+width+'-flight-recovered.png'})
    }
    console.log(width,'passed')
  }
  for(const [width,mode] of [[1280,'late'],[320,'late'],[390,'late-empty'],[390,'late-denied']]){
    await page.setViewportSize({width,height:width===320?640:844})
    await page.goto(origin+'?'+mode)
    await button('更多').click()
    const item=page.getByRole('menuitem',{name:'補報名',exact:true})
    await page.getByRole('menu').waitFor()
    if(mode==='late-denied'){
      assert.equal(await item.count(),0)
      continue
    }
    await item.click()
    const drawer=page.getByRole('dialog',{name:'補報名',exact:true})
    await drawer.getByText('此狀態目前沒有紀錄。').waitFor()
    assert.equal(await page.locator('.hhc-modal--drawer-right').evaluate(el=>el.offsetWidth),Math.min(width,480))
    await button('開放補報名').click()
    await drawer.getByLabel('會員電子郵件').fill('example@example.test')
    await page.keyboard.press('Escape')
    await drawer.waitFor({state:'hidden'})
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='更多')
    if(mode==='late'){
      await button('更多').click()
      await page.getByRole('menuitem',{name:'設定',exact:true}).click()
      const settings=page.getByRole('dialog',{name:'設定',exact:true})
      await settings.waitFor()
      assert.equal(await settings.getByText(/補報名/).count(),0)
    }
  }
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  server.httpServer?.closeAllConnections()
  await server.close()
}
