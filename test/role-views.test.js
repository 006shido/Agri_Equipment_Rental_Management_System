import React from 'react';
import {renderToString} from 'react-dom/server';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';

test('customer requests, staff operations and admin equipment actions have distinct labels and records',async()=>{
 const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
 try{
  const {default:View}=await vite.ssrLoadModule('/src/DatabaseView.tsx');
  const db={equipment:[{id:'E1',name:'Test tractor',type:'Tractor',status:'Available'},{id:'T1',name:'Test pump',type:'Small Tools',status:'Available'}],bookings:[{id:'B1',equipmentId:'E1',type:'Tractor',start:'2026-12-20',end:'2026-12-21',rate:1000,status:'Completed'}],invoices:[{id:'I1',total:2000,paid:500,status:'Partially paid'}],farmers:[{id:'F1'}],tools:[{id:'TO1',equipmentId:'T1',status:'Checked out',rate:300,start:'2026-12-20',due:'2026-12-21'}],jobs:[],maintenance:[],tariffs:{Tractor:1000,'Small Tools':300}};
  const render=(role,page)=>renderToString(React.createElement(View,{db,role,page,navigate:()=>{},reload:async()=>{}}));
  let html=render('admin','Equipment');assert.doesNotMatch(html,/>Request rental<\/button>/);assert.match(html,/>View details<\/button>/);
  html=render('customer','Equipment');assert.equal((html.match(/>Request rental<\/button>/g)||[]).length,1);
  html=render('staff','Overview');assert.match(html,/Active field jobs/);assert.doesNotMatch(html,/Invoiced revenue|Outstanding dues/);
  html=render('customer','Rentals');assert.match(html,/Test pump/);assert.match(html,/Your invoices/);assert.doesNotMatch(html,/>Requested<\/button>/);
 }finally{await vite.close()}
});
