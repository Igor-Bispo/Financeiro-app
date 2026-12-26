import { describe,it,expect } from 'vitest';
import { FAB } from '../src/js/ui/FAB.js';
// Print do Igor Bispo em 2026-12-26: depois de arrastar o +, o menu
// abria fora da tela. Menu tem que ficar inteiro na viewport sempre.
function setup(w,h,side,yRatio){
  document.body.innerHTML=''; localStorage.clear();
  localStorage.setItem('servo-fab-pos',JSON.stringify({side,yRatio}));
  Object.defineProperty(window,'innerWidth',{value:w,configurable:true});
  Object.defineProperty(window,'innerHeight',{value:h,configurable:true});
  const el=FAB(); document.body.appendChild(el);
  const btn=el.querySelector('#fab-main'), menu=el.querySelector('#fab-actions');
  const cx=parseFloat(el.style.left), cy=parseFloat(el.style.top);
  btn.getBoundingClientRect=()=>({left:cx,top:cy,right:cx+56,bottom:cy+56,width:56,height:56});
  Object.defineProperty(menu,'offsetWidth',{value:220,configurable:true});
  Object.defineProperty(menu,'offsetHeight',{value:384,configurable:true});
  btn.click();
  return menu;
}
describe('menu do + inteiro na tela',()=>{
  for(const [w,h] of [[390,844],[360,740]])
   for(const side of ['left','right'])
    for(const yRatio of [0,0.5,1])
     it(`${w}x${h} ${side} y=${yRatio}`,()=>{
       const menu=setup(w,h,side,yRatio);
       const x=parseFloat(menu.style.left), y=parseFloat(menu.style.top);
       expect(x).toBeGreaterThanOrEqual(8); expect(x+220).toBeLessThanOrEqual(w-8);
       expect(y).toBeGreaterThanOrEqual(8); expect(y+384).toBeLessThanOrEqual(h-66);
       expect(menu.querySelectorAll('button').length).toBe(7);
     });
});
