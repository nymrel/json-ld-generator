import {expect,test} from '@playwright/test';
const tool='/tools/json-ld-generator/';
const person={"@context":"https://schema.org","@type":"Person",name:"Synthetic person"};
const raw=JSON.stringify(person);
const wrap=s=>'<script type="application/ld+json">'+s+'</script>';
async function check(page,s){await page.locator('#checkInput').fill(s);await page.locator('#checkBtn').click();}
test.beforeEach(async({page})=>{await page.goto(tool);await page.locator('#modeCheckBtn').click()});
test('only exact single JSON-LD script or raw JSON; no silent partial script checking',async({page})=>{
 for(const invalid of [wrap(raw)+wrap('invalid'),'<script>'+raw+'</script>', '<script type="text/javascript">'+raw+'</script>', '<div>'+wrap(raw)+'</div>', wrap(raw)+'tail', '<script type="application/ld+json" src="https://example.invalid/a.js">'+raw+'</script>']){
  await check(page,invalid);await expect(page.locator('#outBody')).toContainText('Paste one JSON-LD script block or raw JSON');await expect(page.locator('#outBody .tag.ok')).toHaveCount(0);
 }
 for(const valid of [raw,wrap(raw), '<SCRIPT TYPE=\'application/ld+json\'>'+raw+'</SCRIPT>']){await check(page,valid);await expect(page.locator('#outBody')).toContainText('Valid JSON');await expect(page.locator('#outBody .tag.bad')).toHaveCount(0)}
});
test('exact known schema.org context, not spoofed substrings',async({page})=>{
 for(const ctx of ['https://schema.org.evil.invalid','https://evil.invalid/schema.org','https://schema.org@evil.invalid','https://schema.org/other',{'irrelevant':'https://schema.org'},[['https://schema.org']],['https://schema.org',null],null]){
  await check(page,JSON.stringify({...person,'@context':ctx}));await expect(page.locator('#outBody .tag.bad')).not.toHaveCount(0);
 }
 for(const ctx of ['https://schema.org/','http://schema.org',{'@vocab':'https://schema.org/'},['https://schema.org']]){
  await check(page,JSON.stringify({...person,'@context':ctx}));await expect(page.locator('#outBody .tag.bad')).toHaveCount(0);
 }
});
test('editing checked input invalidates old pass until new explicit check',async({page})=>{
 await check(page,raw);await expect(page.locator('#outBody .tag.ok')).not.toHaveCount(0);await page.locator('#checkInput').fill('{');await expect(page.locator('#outBody .tag.ok')).toHaveCount(0);await expect(page.locator('#outBody')).toContainText('Changed since last check');await page.locator('#checkBtn').click();await expect(page.locator('#outBody .tag.bad')).not.toHaveCount(0);
});
test('literal script text inside raw JSON remains raw JSON and is never executed',async({page})=>{
 const s=JSON.stringify({...person,name:'<script>alert(1)</script>'});await check(page,s);await expect(page.locator('#outBody .tag.bad')).toHaveCount(0);await expect(page.locator('#outBody')).toContainText('Valid JSON');
});

test('explicit null context does not inherit a graph context; invalid type cannot pass',async({page})=>{
 await page.locator('#checkInput').fill(raw);await expect(page.locator('#outBody')).not.toContainText('Changed since last check');
 await check(page,JSON.stringify({"@context":"https://schema.org","@graph":[{"@context":null,"@type":"Person",name:"Synthetic"}]}));
 await expect(page.locator('#outBody .tag.bad')).toHaveCount(1);
 for(const type of [[],{},["Person",null]," "]){
  await check(page,JSON.stringify({...person,"@type":type}));await expect(page.locator('#outBody .tag.bad')).toHaveCount(1);
 }
});

test('only a sole supported vocab mapping is recognized; remaps cannot look green',async({page})=>{
 const vocab={'@vocab':'https://schema.org/'};
 for(const ctx of [vocab,[vocab]]){
  await check(page,JSON.stringify({...person,'@context':ctx}));await expect(page.locator('#outBody .tag.bad')).toHaveCount(0);await expect(page.locator('#outBody .tag.warn')).toHaveCount(0);
 }
 for(const ctx of [{...vocab,Person:'https://other.invalid/Unknown'},{...vocab,name:null},[{...vocab,Person:'https://other.invalid/Unknown'}],{...vocab,'@base':'https://other.invalid/'},{...vocab,'@language':'en'}]){
  await check(page,JSON.stringify({...person,'@context':ctx}));await expect(page.locator('#outBody .tag.bad')).not.toHaveCount(0);await expect(page.locator('#outBody')).toContainText('term-remapping contexts');
 }
});
const graphChild={'@type':'Person',name:'Synthetic Rowan'};
const personGraph={'@context':'https://schema.org','@graph':[graphChild]};
test('graph container without a type inherits context; valid typed container is checked',async({page})=>{
 await check(page,JSON.stringify(personGraph));await expect(page.locator('#outBody .tag.bad')).toHaveCount(0);
 await check(page,JSON.stringify({...personGraph,'@type':'Person',name:'Synthetic parent'}));await expect(page.locator('#outBody .tag.bad')).toHaveCount(0);
});
for (const [label,types] of [['empty or null',['',null]],['false or zero',[false,0]],['invalid array or object',[[],{},['Person',' ']]]]) {
 test('explicit graph container type is evaluated: '+label,async({page})=>{
  for(const type of types)for(const children of [[graphChild],[]]){
   await check(page,JSON.stringify({...personGraph,'@type':type,'@graph':children}));await expect(page.locator('#outBody .tag.bad')).not.toHaveCount(0);await expect(page.locator('#outBody')).toContainText('Expected a nonempty type name');
  }
 });
}
