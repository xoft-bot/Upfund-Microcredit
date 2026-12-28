import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
OUT=Path('/tmp/browser/upfund-workflows');expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True);checks=0
  for case in ['none','expired','bad-loan','forbidden','collector']:
   ctx=await browser.new_context(viewport={'width':1280,'height':1800});calls=[];other=[]
   if case!='none':await ctx.add_init_script("if(location.hostname==='localhost'){window.__UPFUND_LOCAL__={baseUrl:'http://127.0.0.1:3100',getToken:async()=> 'synthetic-only-token'}}")
   page=await ctx.new_page()
   async def guard(route):
    url=route.request.url
    if url.startswith('http://127.0.0.1:3100/'):
     calls.append(url)
     if case=='expired':return await route.fulfill(status=401,json={'ok':False,'error':{'code':'UNAUTHENTICATED'}})
     if case=='forbidden' and '/session' not in url:return await route.fulfill(status=403,json={'ok':False,'error':{'code':'FORBIDDEN'}})
     d={'userId':'synthetic-staff','role':'collector' if case=='collector' else 'manager','branchId':'example-branch','permissions':[]} if '/session' in url else {'id':'loan-example','principalAmount':None,'outstandingPrincipal':None} if case=='bad-loan' else {'items':[],'total':0,'page':1,'pageSize':25}
     return await route.fulfill(status=200,json={'ok':True,'data':d})
    if url.startswith('http://localhost:8080/') or url.startswith('https://fonts.'):return await route.continue_()
    other.append(url);return await route.abort()
   await ctx.route('**/*',guard)
   try:
    await page.goto('http://localhost:8080/upfund?section='+('loans&id=loan-example' if case=='bad-loan' else 'payments'),wait_until='domcontentloaded')
    if case=='none':await expect(page.get_by_role('status')).to_contain_text('Not connected.');assert not calls;checks+=1
    elif case=='expired':await expect(page.get_by_role('alert')).to_contain_text('session has ended');assert all('/session' in c for c in calls);checks+=1
    elif case=='bad-loan':await expect(page.get_by_role('alert').filter(has_text='No figures were invented.')).to_have_count(2);await expect(page.get_by_text('UGX 0',exact=True)).not_to_be_visible();checks+=1
    elif case=='forbidden':await expect(page.get_by_role('alert')).to_contain_text('role does not allow');checks+=1
    else:await expect(page.get_by_text('Payments is limited to certain roles.')).to_be_visible();assert all('/payments' not in c for c in calls);checks+=1
    assert not other;checks+=1
   except Exception:print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'safety-failure.png'));raise
   await ctx.close()
  print(json.dumps({'safetyChecksPassed':checks,'databaseCalls':0,'syntheticOnly':True}));await browser.close()
asyncio.run(main())
