// Real purchase and vehicle form routes; synthetic services, no production access.
// QA_TOOL_DIR=/path/to/node_modules CHROMIUM_PATH=/path/to/chromium node scripts/test-entrada-lote-ficha-browser.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { commercialFixtureData as f, getCommercialMockSource } from './visual-workflows-commercial-fixtures.mjs';
const toolDir=process.env.QA_TOOL_DIR || '/tmp/drive-qa/node_modules';
const {chromium}=await import(pathToFileURL(join(toolDir,'playwright-core/index.mjs')).href);
const out=await mkdtemp(join(tmpdir(),'drivecar-entrada-ficha-'));
const draft={...f.purchaseDraft,id:'00000000-0000-4000-8000-000000000090',veiculos:[],pagamentos:[],status:'RASCUNHO'};
const brand={id:f.vehicle.montadora_id,nome:'Marca Moto'};
const type={id:f.vehicle.tipo_veiculo_id,nome:'Motocicleta'};
const model={id:f.vehicle.modelo_id,nome:'Elétrica'};
const version={id:f.vehicle.versao_id,nome:'Standard',motorizacao:'Elétrica',combustivel:'Elétrico',transmissao:'Automática',ano_modelo:2026,ano_fabricacao:2026};
const form={...f.form,id:'00000000-0000-4000-8000-000000000091'};
const source=`
import React from 'react';import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import Purchase from './modules/pedidos-compra/PedidoCompraForm.page';
import StockForm from './modules/estoque/EstoqueForm.page';
import VehicleList from './modules/pedidos-compra/components/details/VeiculosPedidoList';
import { read } from 'fixture-lot';
window.__saved=[];
const Detail=()=> <VehicleList pedido={read()} onUnlink={()=>{}} isConcluido={false} intencaoLote={new URLSearchParams(location.search).get('tipo')==='lote'}/>;
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><BrowserRouter><Routes>
<Route path="/pedidos-compra/novo" element={<Purchase/>}/>
<Route path="/pedidos-compra/:pedidoId/adicionar-lote" element={<StockForm/>}/>
<Route path="/pedidos-compra/:pedidoId/adicionar-veiculo" element={<StockForm/>}/>
<Route path="/pedidos-compra/:pedidoId/veiculo/editar/:id" element={<StockForm/>}/>
<Route path="/pedidos-compra/:id" element={<Detail/>}/>
</Routes></BrowserRouter></QueryClientProvider>);
`;
const fixture=`export let order=${JSON.stringify(draft)};export const read=()=>structuredClone(order);
export const saveOrder=p=>{order={...order,...p,forma_pagamento:${JSON.stringify(form)},veiculos:[]};return read();};
export const getOrder=id=>{if(id==='blocked')return {...read(),veiculos:[${JSON.stringify(f.vehicle)}]};return read();};
export const saveVehicle=p=>{window.__saved.push(p);order.veiculos=[{...p,id:'00000000-0000-4000-8000-000000000092'}];return order.veiculos[0];};`;
await build({stdin:{resolveDir:process.cwd(),contents:source,loader:'tsx'},bundle:true,format:'esm',platform:'browser',outfile:join(out,'app.js'),logLevel:'silent',plugins:[{name:'synthetic',setup(b){
b.onResolve({filter:/^fixture-lot$/},()=>({path:'fixture-lot',namespace:'fixture'}));
b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:fixture,loader:'js'}));
b.onLoad({filter:/lib\/supabase\.ts$/},()=>({contents:'export const supabase={};',loader:'js'}));
b.onLoad({filter:/\.service\.ts$/},async args=>{
const file=args.path.split('/').at(-1);
const mocks={
'pedidos-compra.service.ts':"import {saveOrder,getOrder} from 'fixture-lot'; export const PedidosCompraService={save:async p=>saveOrder(p),getById:async id=>getOrder(id)};",
'estoque.service.ts':"import {saveVehicle,read} from 'fixture-lot';export const EstoqueService={save:async p=>saveVehicle(p),getById:async()=>read().veiculos[0]};",
'montadoras.service.ts':`export const MontadorasService={getAll:async()=>[${JSON.stringify(brand)}]};`,
'tipos-veiculos.service.ts':`export const TiposVeiculosService={getAll:async()=>[${JSON.stringify(type)}]};`,
'modelos.service.ts':`export const ModelosService={getByMontadoraAndTipo:async()=>[${JSON.stringify(model)}]};`,
'versoes.service.ts':`export const VersoesService={getByModelo:async()=>[${JSON.stringify(version)}]};`,
'formas-pagamento.service.ts':`export const FormasPagamentoService={getAll:async()=>[${JSON.stringify(form)}]};`,
'parceiros.service.ts':`export const ParceirosService={getAllForSelect:async()=>[${JSON.stringify(f.supplier)}]};`,
'empresa.service.ts':"export const EmpresaService={getCurrentOrganizationId:async()=>null};",
'socios.service.ts':`export const SociosService={getAll:async()=>[${JSON.stringify(f.owner)}]};`
};
if(mocks[file])return {loader:'ts',contents:mocks[file]};
const known=getCommercialMockSource(args.path);
if(known)return {loader:'ts',contents:known};
const exports=[...(await readFile(args.path,'utf8')).matchAll(/export\s+(?:const|class|function|async\s+function)\s+(\w+)/g)].map(m=>m[1]);
return {loader:'ts',contents:`const mock=new Proxy({}, {get:()=>async()=>[]});${exports.map(n=>`export const ${n}=mock;`).join('')}`};
});
}}]});
const js=await readFile(join(out,'app.js'));
const server=createServer((req,res)=>{if(req.url==='/app.js'){res.setHeader('Content-Type','application/javascript');res.end(js);}else{res.setHeader('Content-Type','text/html');res.end('<div id="root"></div><script type="module" src="/app.js"></script>');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox'],headless:true});
try {
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  await page.goto(origin+'/pedidos-compra/novo?tipo=lote');
  await page.getByText('Clique para selecionar...', {exact:true}).click();
  await page.getByText(f.supplier.nome,{exact:true}).click();
  await page.locator('select').filter({has:page.locator('option',{hasText:'PIX'})}).selectOption(form.id);
  await page.getByRole('button',{name:'Continuar para ficha do lote'}).click();
  await page.waitForURL('**/adicionar-lote');
  await page.getByRole('heading',{name:'Cadastrar lote de veículos'}).waitFor();
  assert.equal(await page.getByPlaceholder('ABC1D23').count(),0);
  assert.equal(await page.getByText('Chassi (17 Dígitos)',{exact:true}).count(),0);
  assert.equal(await page.getByText('Quilometragem (KM)',{exact:true}).count(),0);
  assert.equal(await page.getByRole('radio',{name:'Individual'}).count(),0);
  await page.getByRole('spinbutton',{name:'Quantidade de unidades'}).fill('6');
  await page.getByRole('textbox',{name:'Descrição do lote'}).fill('Lote de seis motos');
  await page.locator('select').filter({has:page.locator('option',{hasText:brand.nome})}).selectOption(brand.id);
  await page.locator('select').filter({has:page.locator('option',{hasText:type.nome})}).selectOption(type.id);
  await page.locator('select').filter({has:page.locator('option',{hasText:model.nome})}).selectOption(model.id);
  await page.locator('select').filter({has:page.locator('option',{hasText:version.nome})}).selectOption(version.id);
  await page.getByLabel('Custo total do lote').fill('3180000');
  await page.getByRole('button',{name:'Salvar ficha do lote'}).click();
  await page.waitForURL('**/pedidos-compra/*?tipo=lote');
  await page.getByText('Lote de seis motos',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Editar ficha do lote'}).click();
  await page.getByRole('heading',{name:'Editar ficha do lote'}).waitFor();
  assert.equal(await page.getByRole('spinbutton',{name:'Quantidade de unidades'}).inputValue(),'6');
  const [saved]=await page.evaluate(()=>window.__saved);
  assert.equal(saved.entrada_lote_quantidade,6);assert.equal(saved.entrada_lote_descricao,'Lote de seis motos');
  assert.equal(saved.placa,null);assert.equal(saved.chassi,null);assert.equal(saved.km,0);assert.equal(saved.valor_custo,31800);
  // A rota antiga preserva o modo explícito, e a rota individual continua disponível.
  await page.goto(origin+'/pedidos-compra/'+draft.id+'/adicionar-veiculo?tipo=lote');
  await page.getByRole('heading',{name:'Cadastrar lote de veículos'}).waitFor();
  assert.equal(await page.getByPlaceholder('ABC1D23').count(),0);
  await page.goto(origin+'/pedidos-compra/'+draft.id+'/adicionar-veiculo');
  await page.getByRole('heading',{name:'Adicionar Veículo'}).waitFor();
  await page.getByPlaceholder('ABC1D23').waitFor();
  await page.goto(origin+'/pedidos-compra/blocked/adicionar-lote');
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByRole('button',{name:'Salvar ficha do lote'}).isDisabled(),true);
  assert.equal(await page.getByPlaceholder('ABC1D23').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS pedido novo → ficha de lote → salvar quantidade e custo total; sem placa/chassi; rota legada; individual intacto; bloqueio seguro de lote incompatível.');
} finally {await browser.close();server.close();await rm(out,{recursive:true,force:true});}
